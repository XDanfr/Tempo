#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { captureManifestAssets } from "./capture";
import { loadManifestFile, ThemeModeSchema, ThemePresetSchema } from "./manifest";
import { startMcpStdioServer } from "./mcp";
import { renderCampaign, validateManifestFile } from "./pipeline";
import type { StudioThemeMode, StudioThemePreset } from "./theme";

export interface ParsedCliArgs {
  command: "render" | "validate" | "capture" | "mcp" | "help";
  manifestPath?: string;
  outDir?: string;
  audioPath?: string;
  nonInteractive: boolean;
  skipCarousel: boolean;
  skipReel: boolean;
  theme?: StudioThemePreset;
  mode?: StudioThemeMode;
}

export function parseCliArgs(argv: string[]): ParsedCliArgs {
  const args = [...argv];
  const rawCmd = args.shift();
  const command =
    rawCmd === "render" || rawCmd === "validate" || rawCmd === "capture" || rawCmd === "mcp"
      ? rawCmd
      : "help";

  let manifestPath: string | undefined;
  let outDir: string | undefined;
  let audioPath: string | undefined;
  let nonInteractive = Boolean(process.env.CI) || !process.stdin.isTTY;
  let skipCarousel = false;
  let skipReel = false;
  let theme: StudioThemePreset | undefined;
  let mode: StudioThemeMode | undefined;

  for (let i = 0; i < args.length; i++) {
    const token = args[i];
    switch (token) {
      case "-o":
      case "--out":
        outDir = args[++i];
        break;
      case "--audio":
        audioPath = args[++i];
        break;
      case "--non-interactive":
      case "--headless":
      case "--ci":
        nonInteractive = true;
        break;
      case "--skip-carousel":
        skipCarousel = true;
        break;
      case "--skip-reel":
        skipReel = true;
        break;
      case "--theme":
        theme = ThemePresetSchema.parse(args[++i]?.toUpperCase());
        break;
      case "--mode":
        mode = ThemeModeSchema.parse(args[++i]?.toUpperCase());
        break;
      case "-h":
      case "--help":
        return {
          command: "help",
          nonInteractive: true,
          skipCarousel: false,
          skipReel: false,
        };
      default:
        if (!token.startsWith("-") && !manifestPath) {
          manifestPath = token;
        }
        break;
    }
  }

  return {
    command,
    manifestPath,
    outDir,
    audioPath,
    nonInteractive,
    skipCarousel,
    skipReel,
    theme,
    mode,
  };
}

function printHelp(): void {
  console.log(`Tempo Social Studio — Repeatable Instagram Asset Pipeline

Usage:
  tempo-social render <manifest.yaml|json> [options]
  tempo-social validate <manifest.yaml|json>
  tempo-social capture <manifest.yaml|json> [-o <dir>]
  tempo-social mcp

Options:
  -o, --out <dir>         Output directory (defaults to tools/social-studio/out/<manifest-id>)
  --audio <path>          Optional audio track for the 9:16 Remotion Reel
  --theme <PRESET>        Override theme preset (FOREST|OCEAN|AMBER|RED|VIOLET|ROSE)
  --mode <DARK|LIGHT>     Override dark/light mode
  --skip-carousel         Skip rendering 4:5 (1080x1350) PNG slides
  --skip-reel             Skip rendering 9:16 (1080x1920) Remotion MP4 Reel
  --non-interactive       Disable interactive prompts (default in CI/headless mode)
  -h, --help              Show this help message
`);
}

async function promptForAudioTrack(): Promise<string | undefined> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = (
      await rl.question("Include a background music/audio track for the 9:16 Reel? (y/N): ")
    )
      .trim()
      .toLowerCase();
    if (answer !== "y" && answer !== "yes") {
      console.log("Proceeding with silent beat-paced Reel.");
      return undefined;
    }
    const audioInput = (await rl.question("Path to audio file (.mp3/.wav/.m4a): ")).trim();
    if (!audioInput) {
      console.log("No audio path entered — proceeding with silent beat-paced Reel.");
      return undefined;
    }
    const resolved = path.resolve(audioInput);
    if (!fs.existsSync(resolved)) {
      throw new Error(`Audio file not found: ${resolved}`);
    }
    return resolved;
  } finally {
    rl.close();
  }
}

async function main(): Promise<void> {
  const parsed = parseCliArgs(process.argv.slice(2));

  if (parsed.command === "help") {
    printHelp();
    return;
  }

  if (parsed.command === "mcp") {
    startMcpStdioServer();
    return;
  }

  if (!parsed.manifestPath) {
    console.error("Error: a path to a JSON or YAML manifest file is required.");
    printHelp();
    process.exitCode = 1;
    return;
  }

  if (parsed.command === "validate") {
    const { manifest } = validateManifestFile(parsed.manifestPath);
    console.log(
      `✓ Valid manifest "${manifest.id}" (${manifest.theme}/${manifest.mode}): ${manifest.captures.length} captures, ${manifest.carousel?.slides.length ?? 0} slides, ${manifest.reel?.scenes.length ?? 0} reel scenes.`,
    );
    return;
  }

  if (parsed.command === "capture") {
    const manifest = loadManifestFile(parsed.manifestPath);
    const outDir = path.resolve(parsed.outDir ?? path.join("out", manifest.id, "captures"));
    const assets = await captureManifestAssets(manifest, outDir);
    console.log(`✓ Captured ${assets.size} view(s) into ${outDir}`);
    return;
  }

  if (parsed.command === "render") {
    const manifest = loadManifestFile(parsed.manifestPath);
    let audioPath = parsed.audioPath ?? manifest.reel?.audio;

    if (!parsed.skipReel && manifest.reel?.enabled && !audioPath && !parsed.nonInteractive) {
      audioPath = await promptForAudioTrack();
    }

    const result = await renderCampaign(manifest, {
      outputDir: parsed.outDir,
      audioPath,
      skipCarousel: parsed.skipCarousel,
      skipReel: parsed.skipReel,
      themeOverride: parsed.theme,
      modeOverride: parsed.mode,
      onLog: (msg) => console.log(`[social-studio] ${msg}`),
    });

    console.log(`\n✓ Render complete: ${result.outputDir}`);
    console.log(`  - Captures: ${result.captures.length}`);
    console.log(`  - 4:5 Carousel slides: ${result.carouselSlides.length}`);
    console.log(`  - 9:16 Reel: ${result.reelPath ?? "skipped"}`);
    console.log(`  - Caption draft: ${result.captionPath}`);
  }
}

const isEntrypoint =
  process.argv[1] &&
  (process.argv[1].endsWith("cli.ts") || process.argv[1].endsWith("cli.js") || process.argv[1].endsWith("tempo-social"));

if (isEntrypoint) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  });
}
