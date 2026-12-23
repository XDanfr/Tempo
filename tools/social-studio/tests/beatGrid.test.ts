import { describe, expect, it } from "vitest";
import { beatPulseAtFrame, computeBeatGrid, framesPerBeat } from "../src/beatGrid";

describe("BPM beat-grid timing", () => {
  it("computes exact framesPerBeat for standard BPM and FPS", () => {
    expect(framesPerBeat(120, 30)).toBe(15);
    expect(framesPerBeat(100, 30)).toBe(18);
    expect(() => framesPerBeat(0, 30)).toThrow();
  });

  it("builds contiguous, non-overlapping beat-synced scene frame ranges", () => {
    const grid = computeBeatGrid(
      [
        { id: "hook", beats: 4 },
        { id: "feature", beats: 6 },
        { id: "outro" },
      ],
      120,
      30,
      4,
    );

    expect(grid.totalBeats).toBe(14);
    expect(grid.totalDurationInFrames).toBe(210);
    expect(grid.totalDurationSeconds).toBeCloseTo(7.0, 5);

    expect(grid.scenes[0]).toMatchObject({ startFrame: 0, durationInFrames: 60, endFrame: 60 });
    expect(grid.scenes[1]).toMatchObject({ startFrame: 60, durationInFrames: 90, endFrame: 150 });
    expect(grid.scenes[2]).toMatchObject({ startFrame: 150, durationInFrames: 60, endFrame: 210 });
  });

  it("decays beat pulse cleanly from 1.0 on the downbeat toward 0", () => {
    const downbeat = beatPulseAtFrame(0, 120, 30);
    const midBeat = beatPulseAtFrame(7, 120, 30);
    const nextDownbeat = beatPulseAtFrame(15, 120, 30);

    expect(downbeat).toBeCloseTo(1, 5);
    expect(midBeat).toBeLessThan(0.2);
    expect(midBeat).toBeGreaterThan(0);
    expect(nextDownbeat).toBeCloseTo(1, 5);
  });
});
