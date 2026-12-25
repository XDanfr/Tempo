import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { chromium } from "playwright";
import { buildPlaywrightLaunchOptions } from "./browser";
import {
  type AndroidPreviewCaptureSpec,
  type AndroidShowcaseCaptureSpec,
  type CampaignManifest,
  type CaptureSpec,
  type StaticFileCaptureSpec,
  VIEWPORT_DIMENSIONS,
  type WebCaptureSpec,
} from "./manifest";
import {
  ANDROID_COMPOSE_PREVIEW_DIR,
  ANDROID_SHOWCASE_SCRIPT,
  REPO_ROOT,
  WEB_DIST_DIR,
} from "./paths";

export interface CaptureDefaults {
  demoVariant: "university" | "work";
  theme: CampaignManifest["theme"];
  mode: CampaignManifest["mode"];
  blockStyle: CampaignManifest["blockStyle"];
  feel: CampaignManifest["feel"];
  fixedTime: string;
}

export interface CapturedAsset {
  id: string;
  source: CaptureSpec["source"];
  filePath: string;
  viewport?: "mobile" | "desktop";
}

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
  ".ogg": "audio/ogg",
  ".webmanifest": "application/manifest+json",
};

export interface StaticServerHandle {
  url: string;
  close: () => Promise<void>;
}

/**
 * Starts a lightweight localhost HTTP server with SPA fallback for serving web/dist
 * or temporary asset directories during Playwright and Remotion rendering.
 */
export async function startStaticServer(
  rootDir: string,
  opts: { spaFallback?: boolean } = {},
): Promise<StaticServerHandle> {
  const spaFallback = opts.spaFallback ?? true;
  const resolvedRoot = path.resolve(rootDir);

  const server = http.createServer((req, res) => {
    const rawUrl = req.url ?? "/";
    const pathname = decodeURIComponent(rawUrl.split("?")[0] || "/");
    const safeRelative = path.normalize(pathname).replace(/^(\.\.(\/|\\|$))+/, "");
    let targetPath = path.join(resolvedRoot, safeRelative === "/" ? "index.html" : safeRelative);

    if (!fs.existsSync(targetPath) || fs.statSync(targetPath).isDirectory()) {
      const nestedIndex = path.join(targetPath, "index.html");
      if (fs.existsSync(nestedIndex)) {
        targetPath = nestedIndex;
      } else if (spaFallback) {
        targetPath = path.join(resolvedRoot, "index.html");
      } else {
        res.writeHead(404);
        res.end("Not found");
        return;
      }
    }

    const ext = path.extname(targetPath).toLowerCase();
    const contentType = MIME_TYPES[ext] ?? "application/octet-stream";
    res.writeHead(200, {
      "Content-Type": contentType,
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
    });
    fs.createReadStream(targetPath).pipe(res);
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });

  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Failed to resolve static server port");
  }

  return {
    url: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

export function routePathForWebView(view: WebCaptureSpec["view"]): string {
  switch (view) {
    case "now":
      return "/";
    case "timetable-day":
    case "timetable-week":
      return "/timetable";
    case "meetups":
      return "/meetups";
    case "chat":
      return "/meetups/showcase_studio_squad";
    case "groups":
      return "/friends";
    case "compare":
      return "/compare";
  }
}

export function buildDemoUrl(
  baseUrl: string,
  spec: Partial<WebCaptureSpec> & Pick<WebCaptureSpec, "view">,
  defaults: CaptureDefaults,
): string {
  const route = routePathForWebView(spec.view);
  const url = new URL(route, baseUrl);
  url.searchParams.set("demo", spec.demoVariant ?? defaults.demoVariant);
  url.searchParams.set("theme", (spec.theme ?? defaults.theme).toLowerCase());
  url.searchParams.set("mode", (spec.mode ?? defaults.mode).toLowerCase());
  url.searchParams.set("style", (spec.blockStyle ?? defaults.blockStyle).toLowerCase());
  url.searchParams.set("feel", (spec.feel ?? defaults.feel).toLowerCase());
  url.searchParams.set("fixedTime", spec.fixedTime ?? defaults.fixedTime);
  return url.toString();
}

export async function captureWebSpecs(
  specs: WebCaptureSpec[],
  defaults: CaptureDefaults,
  outputDir: string,
  webDistDir: string = WEB_DIST_DIR,
): Promise<Map<string, CapturedAsset>> {
  const results = new Map<string, CapturedAsset>();
  if (specs.length === 0) return results;

  if (!fs.existsSync(path.join(webDistDir, "index.html"))) {
    throw new Error(
      `Built Tempo Web bundle not found at ${webDistDir}. Run "npm run build" in web/ before capturing.`,
    );
  }

  fs.mkdirSync(outputDir, { recursive: true });
  const server = await startStaticServer(webDistDir, { spaFallback: true });
  const browser = await chromium.launch(buildPlaywrightLaunchOptions());

  try {
    for (const spec of specs) {
      const dims = VIEWPORT_DIMENSIONS[spec.viewport];
      const mode = (spec.mode ?? defaults.mode).toLowerCase() as "dark" | "light";
      const showIosHint = Boolean(spec.showIosInstallHint);
      const context = await browser.newContext({
        viewport: dims,
        deviceScaleFactor: 2,
        colorScheme: mode,
        reducedMotion: "reduce",
        ...(showIosHint
          ? {
              userAgent:
                "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1",
              hasTouch: true,
              isMobile: true,
            }
          : {}),
      });
      const page = await context.newPage();

      // Suppress service worker registration & install banners during deterministic capture
      // unless showIosInstallHint is explicitly enabled for iOS Safari showcase frames.
      await page.addInitScript((keepIosHint: boolean) => {
        try {
          if (keepIosHint) {
            localStorage.removeItem("tempo-ios-hint-dismissed");
          } else {
            localStorage.setItem("tempo-ios-hint-dismissed", "1");
          }
          localStorage.setItem("tempo-install-banner-dismissed", "1");
        } catch {
          // ignore storage errors
        }
      }, showIosHint);

      const targetUrl = buildDemoUrl(server.url, spec, defaults);
      await page.goto(targetUrl, { waitUntil: "networkidle" });
      await page.evaluate(() => document.fonts.ready);

      // Wait for Tempo shell to finish loading
      await page.waitForSelector("main, .tempo-bento-card, .tempo-shell", { timeout: 10_000 }).catch(() => undefined);

      if (spec.view === "timetable-week") {
        const weekBtn = page.getByRole("tab", { name: /week/i }).or(page.getByRole("button", { name: /^week$/i }));
        if ((await weekBtn.count()) > 0) {
          await weekBtn.first().click();
          await page.waitForTimeout(200);
        }
      }

      if (spec.waitMs > 0) {
        await page.waitForTimeout(spec.waitMs);
      }

      const filePath = path.join(outputDir, `${spec.id}.png`);
      if (spec.selector) {
        await page.waitForSelector(spec.selector, { timeout: 10_000 });
        const locator = page.locator(spec.selector).nth(spec.selectorIndex ?? 0);
        await locator.scrollIntoViewIfNeeded();
        if (spec.padding > 0) {
          const box = await locator.boundingBox();
          if (!box) {
            throw new Error(`Could not resolve bounding box for selector "${spec.selector}" in capture "${spec.id}"`);
          }
          const pad = spec.padding;
          const x = Math.max(0, box.x - pad);
          const y = Math.max(0, box.y - pad);
          const maxW = Math.max(1, dims.width - x);
          const maxH = Math.max(1, dims.height - y);
          await page.screenshot({
            path: filePath,
            type: "png",
            clip: {
              x,
              y,
              width: Math.min(maxW, box.width + pad * 2),
              height: Math.min(maxH, box.height + pad * 2),
            },
            omitBackground: spec.transparentBackground,
          });
        } else {
          await locator.screenshot({
            path: filePath,
            type: "png",
            omitBackground: spec.transparentBackground,
          });
        }
      } else if (spec.clip) {
        await page.screenshot({
          path: filePath,
          type: "png",
          clip: spec.clip,
          omitBackground: spec.transparentBackground,
        });
      } else {
        await page.screenshot({
          path: filePath,
          type: "png",
          omitBackground: spec.transparentBackground,
        });
      }
      await context.close();

      results.set(spec.id, {
        id: spec.id,
        source: "web",
        filePath,
        viewport: spec.viewport,
      });
    }
  } finally {
    await browser.close();
    await server.close();
  }

  return results;
}

export function ingestAndroidShowcaseSpecs(
  specs: AndroidShowcaseCaptureSpec[],
  defaults: CaptureDefaults,
  outputDir: string,
  scriptPath: string = ANDROID_SHOWCASE_SCRIPT,
): Map<string, CapturedAsset> {
  const results = new Map<string, CapturedAsset>();
  if (specs.length === 0) return results;

  fs.mkdirSync(outputDir, { recursive: true });
  const executedDirs = new Set<string>();

  for (const spec of specs) {
    const targetDir = path.resolve(spec.capturesDir ?? path.join(outputDir, "android-showcase"));
    if (spec.runScript && !executedDirs.has(targetDir)) {
      if (!fs.existsSync(scriptPath)) {
        throw new Error(`Android showcase capture script not found at ${scriptPath}`);
      }
      const theme = spec.theme ?? defaults.theme;
      const dark = (spec.mode ?? defaults.mode) === "DARK" ? "true" : "false";
      const fixedTime = spec.fixedTime ?? defaults.fixedTime;
      const args = ["--out", targetDir, "--theme", theme, "--dark", dark, "--time", fixedTime];
      if (spec.serial) {
        args.push("--serial", spec.serial);
      }
      execFileSync("bash", [scriptPath, ...args], { stdio: "inherit" });
      executedDirs.add(targetDir);
    }

    const srcFile = path.join(targetDir, `${spec.destination}.png`);
    if (!fs.existsSync(srcFile)) {
      throw new Error(
        `Android showcase screenshot not found at ${srcFile}. Run scripts/capture-showcase.sh or set runScript: true.`,
      );
    }
    const destFile = path.join(outputDir, `${spec.id}.png`);
    fs.copyFileSync(srcFile, destFile);
    results.set(spec.id, {
      id: spec.id,
      source: "android-showcase",
      filePath: destFile,
      viewport: "mobile",
    });
  }

  return results;
}

export function ingestAndroidPreviewSpecs(
  specs: AndroidPreviewCaptureSpec[],
  outputDir: string,
  defaultPreviewDir: string = ANDROID_COMPOSE_PREVIEW_DIR,
): Map<string, CapturedAsset> {
  const results = new Map<string, CapturedAsset>();
  if (specs.length === 0) return results;

  fs.mkdirSync(outputDir, { recursive: true });

  for (const spec of specs) {
    const dir = path.resolve(spec.previewDir ?? defaultPreviewDir);
    const srcFile = path.join(dir, spec.previewFile);
    if (!fs.existsSync(srcFile)) {
      throw new Error(
        `Android Robolectric compose preview PNG not found at ${srcFile}. Run "./gradlew :app:testDebugUnitTest --tests cc.xdan.tempo.ui.FriendsPreviewRenderTest" to generate it.`,
      );
    }
    const destFile = path.join(outputDir, `${spec.id}.png`);
    fs.copyFileSync(srcFile, destFile);
    results.set(spec.id, {
      id: spec.id,
      source: "android-preview",
      filePath: destFile,
      viewport: "mobile",
    });
  }

  return results;
}

export function ingestStaticFileSpecs(
  specs: StaticFileCaptureSpec[],
  outputDir: string,
  repoRoot: string = REPO_ROOT,
): Map<string, CapturedAsset> {
  const results = new Map<string, CapturedAsset>();
  if (specs.length === 0) return results;

  fs.mkdirSync(outputDir, { recursive: true });

  for (const spec of specs) {
    const srcFile = path.isAbsolute(spec.filePath)
      ? spec.filePath
      : path.resolve(repoRoot, spec.filePath);
    if (!fs.existsSync(srcFile)) {
      throw new Error(`Static capture asset not found at ${srcFile} (spec "${spec.id}")`);
    }
    const ext = path.extname(srcFile) || ".png";
    const destFile = path.join(outputDir, `${spec.id}${ext}`);
    fs.copyFileSync(srcFile, destFile);
    results.set(spec.id, {
      id: spec.id,
      source: "static",
      filePath: destFile,
      viewport: spec.viewport,
    });
  }

  return results;
}

export async function captureManifestAssets(
  manifest: CampaignManifest,
  outputDir: string,
  opts: { webDistDir?: string } = {},
): Promise<Map<string, CapturedAsset>> {
  const defaults: CaptureDefaults = {
    demoVariant: manifest.demoVariant,
    theme: manifest.theme,
    mode: manifest.mode,
    blockStyle: manifest.blockStyle,
    feel: manifest.feel,
    fixedTime: manifest.fixedTime,
  };

  const webSpecs = manifest.captures.filter((c): c is WebCaptureSpec => c.source === "web");
  const androidShowcaseSpecs = manifest.captures.filter(
    (c): c is AndroidShowcaseCaptureSpec => c.source === "android-showcase",
  );
  const androidPreviewSpecs = manifest.captures.filter(
    (c): c is AndroidPreviewCaptureSpec => c.source === "android-preview",
  );
  const staticFileSpecs = manifest.captures.filter(
    (c): c is StaticFileCaptureSpec => c.source === "static",
  );

  const merged = new Map<string, CapturedAsset>();
  const webMap = await captureWebSpecs(webSpecs, defaults, outputDir, opts.webDistDir);
  for (const [k, v] of webMap) merged.set(k, v);

  const showcaseMap = ingestAndroidShowcaseSpecs(androidShowcaseSpecs, defaults, outputDir);
  for (const [k, v] of showcaseMap) merged.set(k, v);

  const previewMap = ingestAndroidPreviewSpecs(androidPreviewSpecs, outputDir);
  for (const [k, v] of previewMap) merged.set(k, v);

  const staticMap = ingestStaticFileSpecs(staticFileSpecs, outputDir);
  for (const [k, v] of staticMap) merged.set(k, v);

  return merged;
}
