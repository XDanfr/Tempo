import { expressiveSpring } from "./expressiveSpring";
import type { ExpressiveFeel } from "../design/tokens";

export interface BeatGridConfig {
  bpm: number;
  fps: number;
  offsetFrames?: number;
  beatsPerBar?: number;
}

export interface BeatPosition {
  beatIndex: number;
  barIndex: number;
  beatInBar: number;
  framesSinceBeat: number;
  beatProgress: number;
  isDownbeat: boolean;
}

/** Exact number of frames per single beat at the configured BPM and FPS. */
export function framesPerBeat(bpm: number, fps: number): number {
  if (bpm <= 0 || fps <= 0) {
    throw new Error(`BPM (${bpm}) and FPS (${fps}) must be positive numbers.`);
  }
  return (60 / bpm) * fps;
}

/** Converts a 0-indexed musical beat to an integer frame number. */
export function beatToFrame(beat: number, bpm: number, fps: number, offsetFrames = 0): number {
  return Math.round(offsetFrames + beat * framesPerBeat(bpm, fps));
}

/** Converts a 0-indexed musical bar to an integer frame number. */
export function barToFrame(
  bar: number,
  bpm: number,
  fps: number,
  beatsPerBar = 4,
  offsetFrames = 0,
): number {
  return beatToFrame(bar * beatsPerBar, bpm, fps, offsetFrames);
}

/** Computes current beat, bar, and normalized progress within the active beat. */
export function getBeatPosition(frame: number, config: BeatGridConfig): BeatPosition {
  const { bpm, fps, offsetFrames = 0, beatsPerBar = 4 } = config;
  const fpb = framesPerBeat(bpm, fps);
  const relative = Math.max(0, frame - offsetFrames);
  const exactBeat = relative / fpb;
  const beatIndex = Math.floor(exactBeat);
  const beatProgress = exactBeat - beatIndex;
  const framesSinceBeat = relative - beatIndex * fpb;
  const barIndex = Math.floor(beatIndex / beatsPerBar);
  const beatInBar = beatIndex % beatsPerBar;

  return {
    beatIndex,
    barIndex,
    beatInBar,
    framesSinceBeat,
    beatProgress,
    isDownbeat: beatInBar === 0,
  };
}

/**
 * Returns a spring-shaped rhythmic impulse in [0, 1] that spikes at each beat
 * interval (or every `everyNBeats` beats) and settles smoothly without requiring audio.
 */
export function beatImpulse(
  frame: number,
  config: BeatGridConfig,
  options?: {
    everyNBeats?: number;
    feel?: ExpressiveFeel;
    decayBeats?: number;
  },
): number {
  const everyNBeats = options?.everyNBeats ?? 1;
  const feel = options?.feel ?? "EXPRESSIVE";
  const decayBeats = options?.decayBeats ?? 0.65;
  const fpb = framesPerBeat(config.bpm, config.fps);
  const cycleFrames = fpb * everyNBeats;
  const relative = frame - (config.offsetFrames ?? 0);
  if (relative < 0) return 0;

  const localFrame = relative % cycleFrames;
  const attack = expressiveSpring({
    frame: localFrame,
    fps: config.fps,
    token: "fastSpatial",
    feel,
  });
  const decayDuration = Math.max(1, fpb * decayBeats);
  const decay = Math.max(0, 1 - localFrame / decayDuration);
  return Math.max(0, Math.min(1, attack * decay));
}
