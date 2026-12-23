import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const studioRoot = path.resolve(__dirname, "..");
const repoRoot = path.resolve(studioRoot, "..", "..");
const distDir = path.join(repoRoot, "web", "dist");
const outDir = path.join(studioRoot, "public", "captures", "web");

const FIXED_TIME = "2026-10-14T10:25:00";

interface CaptureTarget {
  name: string;
  route: string;
  theme: string;
  mode: "dark" | "light";
  viewport: { width: number; height: number };
  deviceScaleFactor: number;
  kind: "mobile" | "desktop";
}

const TARGETS: CaptureTarget[] = [
  {
    name: "mobile-now-forest-dark.png",
    route: "/",
    theme: "forest",
    mode: "dark",
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    kind: "mobile",
  },
  {
    name: "mobile-timetable-ocean-dark.png",
    route: "/timetable",
    theme: "ocean",
    mode: "dark",
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    kind: "mobile",
  },
  {
    name: "mobile-meetups-forest-dark.png",
    route: "/meetups",
    theme: "forest",
    mode: "dark",
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    kind: "mobile",
  },
  {
    name: "mobile-friends-violet-dark.png",
    route: "/friends",
    theme: "violet",
    mode: "dark",
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    kind: "mobile",
  },
  {
    name: "desktop-now-forest-dark.png",
    route: "/",
    theme: "forest",
    mode: "dark",
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
    kind: "desktop",
  },
  {
    name: "desktop-timetable-ocean-light.png",
    route: "/timetable",
    theme: "ocean",
    mode: "light",
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
    kind: "desktop",
  },
  {
    name: "desktop-friends-forest-dark.png",
    route: "/friends",
    theme: "forest",
    mode: "dark",
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
    kind: "desktop",
  },
];

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".woff2": "font/woff2",
  ".webmanifest": "application/manifest+json",
};

function startStaticServer(root: string): Promise<{ server: http.Server; baseUrl: string }> {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const reqUrl = new URL(req.url ?? "/", "http://127.0.0.1");
      const safePath = path.normalize(reqUrl.pathname).replace(/^(\.\.[/\\])+/, "");
      let filePath = path.join(root, safePath === "/" ? "index.html" : safePath);

      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(root, "index.html");
      }

      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, {
        "Content-Type": MIME_TYPES[ext] ?? "application/octet-stream",
        "Cache-Control": "no-store",
      });
      fs.createReadStream(filePath).pipe(res);
    });

    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        reject(new Error("Failed to bind static server"));
        return;
      }
      resolve({ server, baseUrl: `http://127.0.0.1:${address.port}` });
    });
  });
}

function resolveChromiumExecutable(): string | undefined {
  if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH) {
    return process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  }
  const systemCandidates = [
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ];
  for (const candidate of systemCandidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

async function main(): Promise<void> {
  if (!fs.existsSync(path.join(distDir, "index.html"))) {
    throw new Error(
      `web/dist/index.html not found at ${distDir}. Run 'cd web && npm run build' first.`,
    );
  }

  fs.mkdirSync(outDir, { recursive: true });
  const { server, baseUrl } = await startStaticServer(distDir);
  const executablePath = resolveChromiumExecutable();

  console.log(`Serving web/dist at ${baseUrl}`);
  if (executablePath) {
    console.log(`Using Chromium executable: ${executablePath}`);
  }

  const browser = await chromium.launch({
    headless: true,
    executablePath,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
  });

  const manifest: Array<CaptureTarget & { path: string; fixedTime: string }> = [];

  try {
    for (const target of TARGETS) {
      const context = await browser.newContext({
        viewport: target.viewport,
        deviceScaleFactor: target.deviceScaleFactor,
        colorScheme: target.mode,
        serviceWorkers: "block",
      });
      const page = await context.newPage();

      const query = new URLSearchParams({
        demo: "university",
        theme: target.theme,
        mode: target.mode,
        feel: "expressive",
        fixedTime: FIXED_TIME,
      });

      const url = `${baseUrl}${target.route}?${query.toString()}`;
      await page.goto(url, { waitUntil: "networkidle", timeout: 30_000 });
      await page.evaluate(async () => {
        if ("fonts" in document) {
          await document.fonts.ready;
        }
      });
      await page.waitForTimeout(450);

      // Dismiss any transient What's New modal if present so hero UI is unobstructed
      const closeBtn = page.locator("button[aria-label='Close'], button:has-text('Got it')").first();
      if (await closeBtn.isVisible().catch(() => false)) {
        await closeBtn.click().catch(() => undefined);
        await page.waitForTimeout(250);
      }

      const filePath = path.join(outDir, target.name);
      await page.screenshot({ path: filePath, type: "png" });
      await context.close();

      manifest.push({
        ...target,
        path: `captures/web/${target.name}`,
        fixedTime: FIXED_TIME,
      });
      console.log(`Captured ${path.relative(studioRoot, filePath)}`);
    }

    const manifestPath = path.join(outDir, "manifest.json");
    fs.writeFileSync(
      manifestPath,
      JSON.stringify({ generatedAt: new Date().toISOString(), fixedTime: FIXED_TIME, captures: manifest }, null, 2) + "\n",
      "utf-8",
    );
    console.log(`Wrote capture manifest -> ${path.relative(studioRoot, manifestPath)}`);
  } finally {
    await browser.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
