import React from "react";
import { Audio, interpolate, staticFile, useVideoConfig } from "remotion";
import type { AudioTrackConfig } from "../schemas/campaign";

export interface OptionalAudioTrackProps {
  audio?: AudioTrackConfig;
}

/**
 * Renders an optional audio track when explicitly enabled and supplied.
 * Silent beat-paced motion is the default when no audio file is attached.
 */
export const OptionalAudioTrack: React.FC<OptionalAudioTrackProps> = ({ audio }) => {
  const { fps, durationInFrames } = useVideoConfig();

  if (!audio?.enabled || !audio.src.trim()) {
    return null;
  }

  const resolvedSrc =
    audio.src.startsWith("http://") ||
    audio.src.startsWith("https://") ||
    audio.src.startsWith("data:")
      ? audio.src
      : staticFile(audio.src.replace(/^\/+/, ""));

  const fadeFrames = Math.min(Math.round(fps * 0.8), Math.floor(durationInFrames / 4));
  const startFrom = Math.round((audio.startFromSeconds ?? 0) * fps);
  const maxVol = audio.volume ?? 0.75;

  return (
    <Audio
      src={resolvedSrc}
      startFrom={startFrom}
      volume={(f) => {
        const fadeIn = interpolate(f, [0, fadeFrames], [0, maxVol], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        });
        const fadeOut = interpolate(
          f,
          [Math.max(0, durationInFrames - fadeFrames), durationInFrames],
          [maxVol, 0],
          {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          },
        );
        return Math.min(fadeIn, fadeOut);
      }}
    />
  );
};
