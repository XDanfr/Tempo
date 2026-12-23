import fs from "node:fs";
import path from "node:path";
import { writeCaptionDraft } from "./caption";
import { type CapturedAsset, captureManifestAssets } from "./capture";
import { renderCarouselSlides } from "./carouselRenderer";
import { type CampaignManifest, loadManifestFile } from "./manifest";
import { DEFAULT_OUTPUT_DIR, WEB_DIST_DIR } from "./paths";
import { renderReelVideo } from "./reelRenderer";
import type { StudioThemeMode, StudioThemePreset } from "./theme";

export interface RenderCampaignOptions {
  outputDir?: string;
  audioPath?: string;
  skipCarousel?: boolean;
  skipReel?: boolean;
  themeOverride?: StudioThemePreset;
  modeOverride?: StudioThemeMode;
  webDistDir?: string;
  concurrency?: number;
  onLog?: (message: string) => void;
}

export interface RenderCampaignResult {
  manifestId: string;
  outputDir: string;
  captures: CapturedAsset[];
  carouselSlides: string[];
  reelPath: string | null;
  captionPath: string;
}

export function validateManifestFile(manifestPath: string): {
  valid: true;
  manifest: CampaignManifest;
} {
  const manifest = loadManifestFile(manifestPath);
  return { valid: true, manifest };
}

export async function renderCampaign(
  manifestOrPath: string | CampaignManifest,
  options: RenderCampaignOptions = {},
): Promise<RenderCampaignResult> {
  const log = options.onLog ?? (() => undefined);
  const loaded =
    typeof manifestOrPath === "string" ? loadManifestFile(manifestOrPath) : manifestOrPath;

  const manifest: CampaignManifest = {
    ...loaded,
    theme: options.themeOverride ?? loaded.theme,
    mode: options.modeOverride ?? loaded.mode,
  };

  const outDir = path.resolve(options.outputDir ?? path.join(DEFAULT_OUTPUT_DIR, manifest.id));
  const capturesDir = path.join(outDir, "captures");
  const carouselDir = path.join(outDir, "carousel");
  const reelDir = path.join(outDir, "reel");
  fs.mkdirSync(outDir, { recursive: true });

  log(`Capturing ${manifest.captures.length} source view(s) for "${manifest.title}"...`);
  const capturesMap = await captureManifestAssets(manifest, capturesDir, {
    webDistDir: options.webDistDir ?? WEB_DIST_DIR,
  });

  let carouselSlides: string[] = [];
  if (!options.skipCarousel && manifest.carousel?.enabled) {
    log(`Rendering ${manifest.carousel.slides.length} 4:5 (1080x1350) slide(s)...`);
    carouselSlides = await renderCarouselSlides(manifest, capturesMap, carouselDir);
  }

  let reelPath: string | null = null;
  if (!options.skipReel && manifest.reel?.enabled) {
    const modeLabel = options.audioPath ?? manifest.reel.audio ? "with custom audio" : "silent beat-paced";
    log(`Rendering 9:16 (1080x1920) Remotion Reel (${modeLabel}) at ${manifest.reel.bpm} BPM...`);
    reelPath = await renderReelVideo(manifest, capturesMap, reelDir, {
      audioPath: options.audioPath,
      concurrency: options.concurrency,
    });
  }

  const captionPath = writeCaptionDraft(manifest, outDir);
  log(`Caption draft written to ${captionPath}`);

  return {
    manifestId: manifest.id,
    outputDir: outDir,
    captures: Array.from(capturesMap.values()),
    carouselSlides,
    reelPath,
    captionPath,
  };
}
