import React from "react";
import { interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import {
  shapeTokens,
  TEMPO_FONT_FAMILY,
  type ExpressiveFeel,
  type TempoColorRoles,
} from "../design/tokens";
import { expressiveSpring } from "../motion/expressiveSpring";
import { beatImpulse } from "../motion/beatGrid";

export interface KineticCaptionProps {
  eyebrow?: string;
  headline: string;
  subtitle?: string;
  scheme: TempoColorRoles;
  feel?: ExpressiveFeel;
  bpm?: number;
  startFrame?: number;
  align?: "left" | "center";
  headlineSize?: number;
  subtitleSize?: number;
  maxWidth?: number;
}

export const KineticCaption: React.FC<KineticCaptionProps> = ({
  eyebrow,
  headline,
  subtitle,
  scheme,
  feel = "EXPRESSIVE",
  bpm = 96,
  startFrame = 0,
  align = "center",
  headlineSize = 78,
  subtitleSize = 32,
  maxWidth = 920,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const shapes = shapeTokens(feel);

  const pillProgress = expressiveSpring({
    frame,
    fps,
    delay: startFrame,
    token: "fastSpatial",
    feel,
  });

  const titleProgress = expressiveSpring({
    frame,
    fps,
    delay: startFrame + Math.round(fps * 0.08),
    token: "spatial",
    feel,
  });

  const subProgress = expressiveSpring({
    frame,
    fps,
    delay: startFrame + Math.round(fps * 0.18),
    token: "slowSpatial",
    feel,
  });

  const pulse = beatImpulse(frame, { bpm, fps }, { everyNBeats: 2, feel });
  const words = headline.split(" ");

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: align === "center" ? "center" : "flex-start",
        textAlign: align,
        maxWidth,
        fontFamily: TEMPO_FONT_FAMILY,
        gap: 20,
      }}
    >
      {eyebrow ? (
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 10,
            padding: "10px 24px",
            borderRadius: shapes.pill,
            backgroundColor: scheme.primaryContainer,
            color: scheme.onPrimaryContainer,
            fontSize: 24,
            fontWeight: 700,
            letterSpacing: "0.06em",
            textTransform: "uppercase",
            opacity: interpolate(pillProgress, [0, 1], [0, 1]),
            transform: `translateY(${interpolate(pillProgress, [0, 1], [24, 0])}px) scale(${
              interpolate(pillProgress, [0, 1], [0.88, 1]) + pulse * 0.025
            })`,
          }}
        >
          <span
            style={{
              width: 10,
              height: 10,
              borderRadius: 999,
              backgroundColor: scheme.primary,
            }}
          />
          {eyebrow}
        </div>
      ) : null}

      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: align === "center" ? "center" : "flex-start",
          columnGap: 18,
          rowGap: 6,
          fontSize: headlineSize,
          fontWeight: 800,
          lineHeight: 1.05,
          letterSpacing: "-0.03em",
          color: scheme.onSurface,
        }}
      >
        {words.map((word, idx) => {
          const wordSpring = expressiveSpring({
            frame,
            fps,
            delay: startFrame + Math.round(fps * 0.06) + idx * Math.max(1, Math.round(fps * 0.035)),
            token: "spatial",
            feel,
          });
          return (
            <span
              key={`${word}-${idx}`}
              style={{
                display: "inline-block",
                opacity: interpolate(wordSpring, [0, 0.7], [0, 1], {
                  extrapolateLeft: "clamp",
                  extrapolateRight: "clamp",
                }),
                transform: `translateY(${interpolate(wordSpring, [0, 1], [44, 0])}px)`,
              }}
            >
              {word}
            </span>
          );
        })}
      </div>

      {subtitle ? (
        <div
          style={{
            fontSize: subtitleSize,
            fontWeight: 500,
            lineHeight: 1.38,
            color: scheme.onSurfaceVariant,
            maxWidth: maxWidth - 60,
            opacity: interpolate(subProgress, [0, 1], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            }),
            transform: `translateY(${interpolate(subProgress, [0, 1], [26, 0])}px)`,
          }}
        >
          {subtitle}
        </div>
      ) : null}
    </div>
  );
};
