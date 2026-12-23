import React from "react";
import { interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import {
  argbToHex,
  hexToArgb,
  shapeTokens,
  SUBJECT_COLOURS,
  subjectForeground,
  subjectOutline,
  TEMPO_FONT_FAMILY,
  type ExpressiveFeel,
  type TempoColorRoles,
} from "../design/tokens";
import { expressiveSpring } from "../motion/expressiveSpring";
import { beatImpulse } from "../motion/beatGrid";
import type { TimetableCardItem } from "../schemas/campaign";

export interface TimetableCardRevealProps {
  cards: ReadonlyArray<TimetableCardItem>;
  scheme: TempoColorRoles;
  feel?: ExpressiveFeel;
  bpm?: number;
  startFrame?: number;
  compact?: boolean;
}

/**
 * Spring-animated stack of Material 3 Expressive timetable session cards
 * using authentic SUBJECT_COLOURS, contrast-checked foregrounds, and Outfit typography.
 */
export const TimetableCardReveal: React.FC<TimetableCardRevealProps> = ({
  cards,
  scheme,
  feel = "EXPRESSIVE",
  bpm = 96,
  startFrame = 0,
  compact = false,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const shapes = shapeTokens(feel);
  const surfaceArgb = hexToArgb(scheme.surfaceContainerLow);

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: compact ? 16 : 22,
        width: "100%",
        fontFamily: TEMPO_FONT_FAMILY,
      }}
    >
      {cards.map((card, index) => {
        const subject = SUBJECT_COLOURS[card.colourIndex % SUBJECT_COLOURS.length];
        const cardDelay = startFrame + index * Math.round(fps * 0.14);
        const progress = expressiveSpring({
          frame,
          fps,
          delay: cardDelay,
          token: "spatial",
          feel,
        });
        const pulse = beatImpulse(
          frame,
          { bpm, fps, offsetFrames: cardDelay },
          { everyNBeats: 4, feel },
        );
        const fillHex = argbToHex(subject.argb);
        const fgHex = subjectForeground(subject.argb);
        const accentOutline = subjectOutline(subject.argb, surfaceArgb);
        const isHeroCard = index === 0;

        return (
          <div
            key={`${card.title}-${index}`}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: compact ? "20px 24px" : "26px 30px",
              borderRadius: isHeroCard ? shapes.xl : shapes.lg,
              backgroundColor: isHeroCard ? fillHex : scheme.surfaceContainerHigh,
              border: isHeroCard
                ? `2px solid ${fillHex}`
                : `2px solid ${scheme.outlineVariant}`,
              boxShadow: isHeroCard
                ? "0 20px 44px rgba(0, 0, 0, 0.28)"
                : "0 10px 26px rgba(0, 0, 0, 0.18)",
              opacity: interpolate(progress, [0, 0.65], [0, 1], {
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
              }),
              transform: `translateY(${interpolate(progress, [0, 1], [68, 0])}px) scale(${
                interpolate(progress, [0, 1], [0.92, 1]) + (isHeroCard ? pulse * 0.018 : 0)
              })`,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 20, minWidth: 0 }}>
              <div
                style={{
                  width: compact ? 12 : 14,
                  height: compact ? 52 : 64,
                  borderRadius: shapes.pill,
                  backgroundColor: isHeroCard ? fgHex : accentOutline,
                  opacity: isHeroCard ? 0.35 : 1,
                  flexShrink: 0,
                }}
              />
              <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
                <div
                  style={{
                    fontSize: compact ? 26 : 30,
                    fontWeight: 800,
                    letterSpacing: "-0.02em",
                    color: isHeroCard ? fgHex : scheme.onSurface,
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {card.title}
                </div>
                <div
                  style={{
                    fontSize: compact ? 20 : 22,
                    fontWeight: 500,
                    color: isHeroCard ? fgHex : scheme.onSurfaceVariant,
                    opacity: isHeroCard ? 0.85 : 1,
                  }}
                >
                  {card.subtitle} · {card.room}
                </div>
              </div>
            </div>

            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "flex-end",
                gap: 8,
                flexShrink: 0,
                marginLeft: 18,
              }}
            >
              <div
                style={{
                  fontSize: compact ? 20 : 22,
                  fontWeight: 700,
                  fontVariantNumeric: "tabular-nums",
                  color: isHeroCard ? fgHex : scheme.onSurface,
                }}
              >
                {card.timeRange}
              </div>
              {card.badge ? (
                <div
                  style={{
                    padding: "5px 14px",
                    borderRadius: shapes.pill,
                    backgroundColor: isHeroCard ? `${fgHex}1F` : scheme.primaryContainer,
                    color: isHeroCard ? fgHex : scheme.onPrimaryContainer,
                    fontSize: 16,
                    fontWeight: 700,
                    letterSpacing: "0.03em",
                  }}
                >
                  {card.badge}
                </div>
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
};
