import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import { computeBeatGrid } from "./beatGrid";
import { resolveChromiumExecutablePath } from "./browser";
import { type CapturedAsset, startStaticServer } from "./capture";
import type { CampaignManifest } from "./manifest";
import { OUTFIT_FONT_PATH, STUDIO_ROOT, WEB_DIST_DIR } from "./paths";
import type { ResolvedReelScene, TempoReelProps } from "./remotion/types";
import { resolveStudioTheme } from "./theme";

export interface RenderReelOptions {
  audioPath?: string;
  concurrency?: number;
  onProgress?: (progress: number) => void;
}

export async function renderReelVideo(
  manifest: CampaignManifest,
  captures: Map<string, CapturedAsset>,
  outputDir: string,
  options: RenderReelOptions = {},
): Promise<string | null> {
  if (!manifest.reel || !manifest.reel.enabled) {
    return null;
  }

  const reel = manifest.reel;
  fs.mkdirSync(outputDir, { recursive: true });

  // Stage font, capture PNGs, and optional audio in a temp dir served over localhost HTTP
  const stageDir = fs.mkdtempSync(path.join(os.tmpdir(), "tempo-social-reel-"));
  const server = await startStaticServer(stageDir, { spaFallback: false });
  let webServer: Awaited<ReturnType<typeof startStaticServer>> | undefined;

  try {
    const isReleaseTrailer = manifest.id === "release-0-8-2";
    if (isReleaseTrailer) {
      const webStage = path.join(stageDir, "tempo-web");
      fs.cpSync(WEB_DIST_DIR, webStage, { recursive: true });
      const indexPath = path.join(webStage, "index.html");
      const bridge = fs.readFileSync(path.join(STUDIO_ROOT, "src/remotion/trailer-web-bridge.js"), "utf8");
      const html = fs.readFileSync(indexPath, "utf8").replace("<head>", `<head><script>${bridge}</script>`);
      fs.writeFileSync(indexPath, html);
      webServer = await startStaticServer(webStage);
    }
    const stagedFont = path.join(stageDir, "outfit-variable.woff2");
    fs.copyFileSync(OUTFIT_FONT_PATH, stagedFont);
    const fontUrl = `${server.url}/outfit-variable.woff2`;

    const captureUrlMap = new Map<string, string>();
    for (const [id, asset] of captures.entries()) {
      const ext = path.extname(asset.filePath) || ".png";
      const fileName = `cap-${id}${ext}`;
      fs.copyFileSync(asset.filePath, path.join(stageDir, fileName));
      captureUrlMap.set(id, `${server.url}/${fileName}`);
    }

    let audioUrl: string | undefined;
    const effectiveAudio = options.audioPath ?? reel.audio;
    if (effectiveAudio) {
      const resolvedAudio = path.resolve(effectiveAudio);
      if (!fs.existsSync(resolvedAudio)) {
        throw new Error(`Audio file not found: ${resolvedAudio}`);
      }
      const audioExt = path.extname(resolvedAudio) || ".mp3";
      const audioName = `track${audioExt}`;
      fs.copyFileSync(resolvedAudio, path.join(stageDir, audioName));
      audioUrl = `${server.url}/${audioName}`;
    }

    const captureSpecMap = new Map(manifest.captures.map((cap) => [cap.id, cap]));
    const beatGrid = computeBeatGrid(reel.scenes, reel.bpm, reel.fps, reel.beatsPerScene);
    const resolvedScenes: ResolvedReelScene[] = reel.scenes.map((scene, idx) => {
      const timing = beatGrid.scenes[idx];
      const primaryCap = scene.captureId ? captureSpecMap.get(scene.captureId) : undefined;
      const secondaryCap = scene.secondaryCaptureId
        ? captureSpecMap.get(scene.secondaryCaptureId)
        : undefined;
      const liveView =
        scene.liveView ??
        (primaryCap?.source === "web" && !primaryCap.showIosInstallHint ? primaryCap.view : undefined);
      const secondaryLiveView =
        scene.secondaryLiveView ??
        (secondaryCap?.source === "web" && !secondaryCap.showIosInstallHint
          ? secondaryCap.view
          : undefined);
      const hideCheckInButton = scene.hideCheckInButton ?? scene.deviceFrame === "android";
      const layers = (scene.layers ?? [])
        .map((layer) => {
          const imageUrl = captureUrlMap.get(layer.captureId);
          if (!imageUrl) return null;
          return {
            captureId: layer.captureId,
            imageUrl,
            position: layer.position,
            width: layer.width,
            offsetX: layer.offsetX,
            offsetY: layer.offsetY,
            rotation: layer.rotation,
            label: layer.label,
            elevation: layer.elevation,
            style: layer.style,
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null);
      return {
        id: scene.id,
        kind: scene.kind,
        eyebrow: scene.eyebrow,
        headline: scene.headline,
        subtitle: scene.subtitle,
        badge: scene.badge,
        quote: scene.quote,
        cta: scene.cta,
        deviceFrame: scene.deviceFrame,
        primaryImageUrl: scene.captureId ? captureUrlMap.get(scene.captureId) : undefined,
        secondaryImageUrl: scene.secondaryCaptureId ? captureUrlMap.get(scene.secondaryCaptureId) : undefined,
        liveView,
        secondaryLiveView,
        hideCheckInButton,
        layers,
        morph: scene.morph ?? "none",
        widgetShowcase: scene.widgetShowcase,
        theme: resolveStudioTheme(scene.theme ?? manifest.theme, scene.mode ?? manifest.mode, manifest.feel),
        startFrame: timing.startFrame,
        durationInFrames: timing.durationInFrames,
      };
    });

    const inputProps: TempoReelProps = {
      title: manifest.title,
      version: manifest.version,
      brandHandle: manifest.brandHandle,
      fontUrl,
      audioUrl,
      webUrl: webServer?.url,
      safeMargins: reel.safeMargins,
      beatGrid,
      scenes: resolvedScenes,
    };

    const entryPoint = path.join(STUDIO_ROOT, "src", "remotion", "index.ts");
    const browserExecutable = resolveChromiumExecutablePath() ?? null;

    const serveUrl = await bundle({
      entryPoint,
      webpackOverride: (config) => ({
        ...config,
        resolve: {
          ...config.resolve,
          alias: {
            ...(config.resolve?.alias ?? {}),
            "/fonts/outfit-variable.woff2": OUTFIT_FONT_PATH,
          },
        },
      }),
    });

    const composition = await selectComposition({
      serveUrl,
      id: isReleaseTrailer ? "Tempo082Trailer" : "TempoReel",
      inputProps,
      browserExecutable,
      chromiumOptions: {
        disableWebSecurity: true,
        gl: "angle",
      },
    });

    const outputPath = path.join(outputDir, `${manifest.id}-reel.mp4`);
    await renderMedia({
      composition,
      serveUrl,
      codec: "h264",
      pixelFormat: "yuv420p",
      outputLocation: outputPath,
      inputProps,
      muted: !audioUrl,
      browserExecutable,
      concurrency: options.concurrency ?? (Number(process.env.REMOTION_CONCURRENCY) || 2),
      chromiumOptions: {
        disableWebSecurity: true,
        gl: "angle",
      },
      onProgress: options.onProgress
        ? ({ progress }) => options.onProgress?.(progress)
        : undefined,
    });

    return outputPath;
  } finally {
    await webServer?.close();
    await server.close();
    fs.rmSync(stageDir, { recursive: true, force: true });
  }
}
