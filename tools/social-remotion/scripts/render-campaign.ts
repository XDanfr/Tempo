import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const studioRoot = path.resolve(__dirname, "..");

export interface RenderCliOptions {
  outDir: string;
  fps: 30 | 60;
  nonInteractive: boolean;
  musicFlag?: "yes" | "no";
  musicSrc?: string;
  bpm?: number;
  composition: "all" | "release" | "spotlight" | "carousel";
  releaseCampaign: string;
  spotlightCampaign: string;
  carouselCampaign: string;
  showBeatGrid: boolean;
}

export function parseRenderArgs(argv: string[]): RenderCliOptions {
  const opts: RenderCliOptions = {
    outDir: path.join(studioRoot, "out"),
    fps: 30,
    nonInteractive: false,
    composition: "all",
    releaseCampaign: path.join(studioRoot, "campaigns", "v0.8.2-release.json"),
    spotlightCampaign: path.join(studioRoot, "campaigns", "feature-chat-pins.json"),
    carouselCampaign: path.join(studioRoot, "campaigns", "carousel-v0.8.2.json"),
    showBeatGrid: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--non-interactive" || arg === "-y") {
      opts.nonInteractive = true;
    } else if (arg === "--no-music") {
      opts.musicFlag = "no";
    } else if (arg === "--music" && argv[i + 1]) {
      opts.musicFlag = "yes";
      opts.musicSrc = argv[++i];
    } else if (arg === "--bpm" && argv[i + 1]) {
      opts.bpm = Number(argv[++i]);
    } else if (arg === "--fps" && argv[i + 1]) {
      const parsed = Number(argv[++i]);
      opts.fps = parsed === 60 ? 60 : 30;
    } else if (arg === "--out" && argv[i + 1]) {
      opts.outDir = path.resolve(argv[++i]);
    } else if (arg === "--composition" && argv[i + 1]) {
      const val = argv[++i];
      if (val === "all" || val === "release" || val === "spotlight" || val === "carousel") {
        opts.composition = val;
      }
    } else if (arg === "--release-campaign" && argv[i + 1]) {
      opts.releaseCampaign = path.resolve(argv[++i]);
    } else if (arg === "--spotlight-campaign" && argv[i + 1]) {
      opts.spotlightCampaign = path.resolve(argv[++i]);
    } else if (arg === "--carousel-campaign" && argv[i + 1]) {
      opts.carouselCampaign = path.resolve(argv[++i]);
    } else if (arg === "--show-beat-grid") {
      opts.showBeatGrid = true;
    }
  }

  return opts;
}

export interface MusicChoice {
  enabled: boolean;
  src: string;
  bpm?: number;
}

export async function resolveMusicChoice(
  opts: RenderCliOptions,
  io?: {
    ask: (question: string) => Promise<string>;
  },
): Promise<MusicChoice> {
  if (opts.musicFlag === "no") {
    return { enabled: false, src: "", bpm: opts.bpm };
  }
  if (opts.musicFlag === "yes" && opts.musicSrc) {
    return { enabled: true, src: opts.musicSrc, bpm: opts.bpm };
  }
  if (opts.nonInteractive || (!io && !process.stdin.isTTY)) {
    return { enabled: false, src: "", bpm: opts.bpm };
  }

  const rl = io
    ? null
    : readline.createInterface({ input: process.stdin, output: process.stdout });
  const ask = io?.ask ?? ((question: string) => rl!.question(question));

  try {
    const answer = (
      await ask("Do you want to attach a music track? (y/N — default is silent beat-paced motion): ")
    )
      .trim()
      .toLowerCase();

    if (answer !== "y" && answer !== "yes") {
      return { enabled: false, src: "", bpm: opts.bpm };
    }

    const src = (
      await ask("Audio track path (relative to public/ or https:// URL): ")
    ).trim();
    if (!src) {
      return { enabled: false, src: "", bpm: opts.bpm };
    }

    const bpmInput = (
      await ask(`Target BPM for beat-grid cuts (press Enter for ${opts.bpm ?? 96}): `)
    ).trim();
    const parsedBpm = bpmInput ? Number(bpmInput) : opts.bpm;

    return {
      enabled: true,
      src,
      bpm: parsedBpm && Number.isFinite(parsedBpm) && parsedBpm >= 60 ? parsedBpm : opts.bpm,
    };
  } finally {
    rl?.close();
  }
}

function resolveBrowserFlag(): string[] {
  if (process.env.REMOTION_BROWSER_EXECUTABLE) {
    return ["--browser-executable", process.env.REMOTION_BROWSER_EXECUTABLE];
  }
  if (fs.existsSync("/usr/bin/google-chrome")) {
    return ["--browser-executable", "/usr/bin/google-chrome"];
  }
  return [];
}

function runRemotion(args: string[]): void {
  const bin = path.join(studioRoot, "node_modules", ".bin", "remotion");
  const fullArgs = [...args, ...resolveBrowserFlag()];
  console.log(`\n> remotion ${fullArgs.join(" ")}`);
  const res = spawnSync(bin, fullArgs, {
    cwd: studioRoot,
    stdio: "inherit",
    env: process.env,
  });
  if (res.status !== 0) {
    throw new Error(`remotion ${args[0]} failed with exit code ${res.status ?? 1}`);
  }
}

function writePropsTemp(props: Record<string, unknown>, name: string, outDir: string): string {
  const tmpDir = path.join(outDir, ".props");
  fs.mkdirSync(tmpDir, { recursive: true });
  const filePath = path.join(tmpDir, `${name}.json`);
  fs.writeFileSync(filePath, JSON.stringify(props, null, 2), "utf-8");
  return filePath;
}

async function main(): Promise<void> {
  const opts = parseRenderArgs(process.argv.slice(2));
  const music = await resolveMusicChoice(opts);

  console.log(
    music.enabled
      ? `Audio enabled: ${music.src}${music.bpm ? ` @ ${music.bpm} BPM` : ""}`
      : "Rendering silent beat-paced motion (no audio track attached).",
  );

  fs.mkdirSync(opts.outDir, { recursive: true });

  const applyOverrides = (raw: Record<string, unknown>) => ({
    ...raw,
    ...(music.bpm ? { bpm: music.bpm } : {}),
    showBeatGrid: opts.showBeatGrid,
    audio: {
      enabled: music.enabled,
      src: music.src,
      volume: 0.75,
      startFromSeconds: 0,
    },
  });

  if (opts.composition === "all" || opts.composition === "release") {
    const raw = JSON.parse(fs.readFileSync(opts.releaseCampaign, "utf-8")) as Record<string, unknown>;
    const propsFile = writePropsTemp(applyOverrides(raw), "release-reel", opts.outDir);
    const compId = opts.fps === 60 ? "ReleaseReel60" : "ReleaseReel";
    const outFile = path.join(opts.outDir, `tempo-release-reel-${opts.fps}fps.mp4`);
    runRemotion(["render", "src/index.ts", compId, outFile, "--props", propsFile]);
  }

  if (opts.composition === "all" || opts.composition === "spotlight") {
    const raw = JSON.parse(fs.readFileSync(opts.spotlightCampaign, "utf-8")) as Record<string, unknown>;
    const propsFile = writePropsTemp(applyOverrides(raw), "feature-spotlight", opts.outDir);
    const compId = opts.fps === 60 ? "FeatureSpotlightReel60" : "FeatureSpotlightReel";
    const outFile = path.join(opts.outDir, `tempo-spotlight-reel-${opts.fps}fps.mp4`);
    runRemotion(["render", "src/index.ts", compId, outFile, "--props", propsFile]);
  }

  if (opts.composition === "all" || opts.composition === "carousel") {
    const raw = JSON.parse(fs.readFileSync(opts.carouselCampaign, "utf-8")) as {
      slides: Array<{ id: string }>;
    };
    const carouselDir = path.join(opts.outDir, "carousel");
    fs.mkdirSync(carouselDir, { recursive: true });

    for (let i = 0; i < raw.slides.length; i++) {
      const slideId = raw.slides[i]?.id ?? `slide-${i + 1}`;
      const outFile = path.join(
        carouselDir,
        `${String(i + 1).padStart(2, "0")}-${slideId}.png`,
      );
      runRemotion([
        "still",
        "src/index.ts",
        "CarouselSlide",
        outFile,
        "--frame",
        String(i),
        "--props",
        opts.carouselCampaign,
      ]);
    }
  }

  console.log(`\nAll requested exports written to ${opts.outDir}`);
}

const isEntrypoint =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
