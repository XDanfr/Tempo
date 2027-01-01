import React from "react";
import { Composition } from "remotion";
import { computeBeatGrid } from "../beatGrid";
import { resolveStudioTheme } from "../themeTokens";
import { Tempo082Trailer } from "./Tempo082Trailer";
import { TempoReel } from "./TempoReel";
import type { TempoReelProps } from "./types";

const INSTAGRAM_REEL_WIDTH = 1080;
const INSTAGRAM_REEL_HEIGHT = 1920;

const defaultTheme = resolveStudioTheme("FOREST", "DARK", "EXPRESSIVE");
const defaultBeatGrid = computeBeatGrid([{ id: "intro", beats: 4 }], 112, 30, 4);

const DEFAULT_REEL_PROPS: TempoReelProps = {
  title: "Tempo Release",
  brandHandle: "@axis.eco",
  fontUrl: "",
  safeMargins: { horizontal: 84, vertical: 108 },
  beatGrid: defaultBeatGrid,
  scenes: [
    {
      id: "intro",
      kind: "intro",
      eyebrow: "Tempo",
      headline: "Your week, in rhythm.",
      subtitle: "Material 3 Expressive timetables across Android, iOS & Web.",
      deviceFrame: "none",
      layers: [],
      morph: "none",
      theme: defaultTheme,
      startFrame: 0,
      durationInFrames: defaultBeatGrid.totalDurationInFrames,
    },
  ],
};

export const RemotionRoot: React.FC = () => {
  return (
    <>
    <Composition
      id="TempoReel"
      component={TempoReel as React.FC<Record<string, unknown>>}
      durationInFrames={defaultBeatGrid.totalDurationInFrames}
      fps={30}
      width={INSTAGRAM_REEL_WIDTH}
      height={INSTAGRAM_REEL_HEIGHT}
      defaultProps={DEFAULT_REEL_PROPS}
      calculateMetadata={({ props }) => {
        const typed = props as TempoReelProps;
        return {
          durationInFrames: Math.max(1, typed.beatGrid.totalDurationInFrames),
          fps: typed.beatGrid.fps,
          width: INSTAGRAM_REEL_WIDTH,
          height: INSTAGRAM_REEL_HEIGHT,
        };
      }}
    />
    <Composition
      id="Tempo082Trailer"
      component={Tempo082Trailer as React.FC<Record<string, unknown>>}
      durationInFrames={defaultBeatGrid.totalDurationInFrames}
      fps={30}
      width={INSTAGRAM_REEL_WIDTH}
      height={INSTAGRAM_REEL_HEIGHT}
      defaultProps={DEFAULT_REEL_PROPS}
      calculateMetadata={({ props }) => ({ durationInFrames: Math.max(1, (props as TempoReelProps).beatGrid.totalDurationInFrames), fps: (props as TempoReelProps).beatGrid.fps })}
    />
    </>
  );
};
