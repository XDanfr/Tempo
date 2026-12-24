export interface BeatSceneTiming {
  sceneId: string;
  index: number;
  startBeat: number;
  beats: number;
  startFrame: number;
  durationInFrames: number;
  endFrame: number;
}

export interface BeatGrid {
  bpm: number;
  fps: number;
  framesPerBeat: number;
  totalBeats: number;
  totalDurationInFrames: number;
  totalDurationSeconds: number;
  scenes: BeatSceneTiming[];
}

export function framesPerBeat(bpm: number, fps: number): number {
  if (bpm <= 0 || fps <= 0) {
    throw new Error(`BPM (${bpm}) and FPS (${fps}) must be positive numbers`);
  }
  return (60 / bpm) * fps;
}

export function computeBeatGrid(
  scenes: Array<{ id: string; beats?: number }>,
  bpm: number,
  fps: number,
  defaultBeatsPerScene = 4,
): BeatGrid {
  const fpb = framesPerBeat(bpm, fps);
  const timings: BeatSceneTiming[] = [];
  let cursorBeat = 0;

  for (let i = 0; i < scenes.length; i++) {
    const scene = scenes[i];
    const beats = scene.beats ?? defaultBeatsPerScene;
    const startFrame = Math.round(cursorBeat * fpb);
    const nextBeat = cursorBeat + beats;
    const endFrame = Math.max(startFrame + 1, Math.round(nextBeat * fpb));
    timings.push({
      sceneId: scene.id,
      index: i,
      startBeat: cursorBeat,
      beats,
      startFrame,
      durationInFrames: endFrame - startFrame,
      endFrame,
    });
    cursorBeat = nextBeat;
  }

  const totalDurationInFrames = timings.length > 0 ? timings[timings.length - 1].endFrame : Math.round(fpb);
  return {
    bpm,
    fps,
    framesPerBeat: fpb,
    totalBeats: cursorBeat,
    totalDurationInFrames,
    totalDurationSeconds: totalDurationInFrames / fps,
    scenes: timings,
  };
}

/**
 * Returns a normalized 0..1 pulse peaking sharply on each beat and decaying smoothly.
 */
export function beatPulseAtFrame(frame: number, bpm: number, fps: number): number {
  const fpb = framesPerBeat(bpm, fps);
  const beatPosition = ((frame % fpb) + fpb) % fpb;
  const normalized = beatPosition / fpb;
  return Math.exp(-5.5 * normalized);
}
