import React from "react";
import { M3eButton } from "@m3e/react/button";
import { interpolate, spring } from "remotion";
import {
  CheckIcon,
  CircularProgressRing,
  FlameIcon,
  ScallopedBadge,
} from "../../../../web/src/components/Icons";
import { SubjectIconSvg } from "../../../../web/src/components/SubjectIconSvg";
import {
  argbToHex,
  SUBJECT_COLOURS,
  subjectForeground,
} from "../../../../web/src/design/theme";
import { lerpHexColor, resolveMotionTokens } from "../motionTokens";
import type { StudioTheme } from "../themeTokens";

export interface MorphingNowCardProps {
  localFrame: number;
  durationInFrames: number;
  fps: number;
  pulse: number;
  theme: StudioTheme;
  width?: number;
  /** Hide the Web-only "Check in" button when framing Android-style views */
  hideCheckInButton?: boolean;
}

const CONFETTI_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315];

/**
 * Live Remotion motion-graphics component built directly from Tempo Web's real
 * `Icons.tsx` (`CircularProgressRing`, `ScallopedBadge`, `CheckIcon`, `FlameIcon`),
 * `SubjectIconSvg.tsx`, and `design/theme.ts` Oklab color interpolation.
 *
 * Smoothly morphs an active `Now` class card into a checked-in / "Done" state:
 * - Circular countdown ring & linear progress pill fill to 100%
 * - Tactile M3E press & spring overshoot
 * - Corner radius morphs (`28px -> 38px`) & surface Oklab-shifts to tonal container
 * - Progress ring morphs into Tempo's 9-lobe `ScallopedBadge` + `CheckIcon` pop
 * - Streak badge increments (`12 -> 13 day streak`) with rolling numerals & flame pulse
 */
export const MorphingNowCard: React.FC<MorphingNowCardProps> = ({
  localFrame,
  durationInFrames,
  fps,
  pulse,
  theme,
  width = 500,
  hideCheckInButton = false,
}) => {
  const { roles, dark, feel } = theme;
  const motion = resolveMotionTokens(feel);

  // Trigger the check-in morph ~40% into the scene so viewers clearly see Before -> During -> After
  const morphTriggerFrame = Math.round(durationInFrames * 0.38);

  // Entrance spring
  const enter = spring({
    frame: Math.max(0, localFrame - 4),
    fps,
    config: motion.spatial,
  });

  // Main state morph progress (0 = active Now class, 1 = checked-in / Done)
  const morphSpring = spring({
    frame: Math.max(0, localFrame - morphTriggerFrame),
    fps,
    config: motion.spatial,
  });
  const morphClamped = Math.max(0, Math.min(1, morphSpring));

  // Crisp non-overshooting effects curve for color/opacity/corner morph
  const morphEffects = spring({
    frame: Math.max(0, localFrame - morphTriggerFrame),
    fps,
    config: motion.effects,
  });

  // Fast spatial overshoot for the scalloped checkmark pop & streak roll
  const badgePop = spring({
    frame: Math.max(0, localFrame - (morphTriggerFrame + 2)),
    fps,
    config: motion.fastSpatial,
  });

  const streakRoll = spring({
    frame: Math.max(0, localFrame - (morphTriggerFrame + 6)),
    fps,
    config: motion.fastSpatial,
  });

  // Tactile press dip right before morphTriggerFrame, then spring lift
  const pressDip = interpolate(
    localFrame,
    [morphTriggerFrame - 5, morphTriggerFrame - 1, morphTriggerFrame + 4],
    [1, 0.962, 1],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );

  // Live ticking class progress before check-in (0.48 -> 1.0)
  const classProgress = interpolate(
    localFrame,
    [0, morphTriggerFrame],
    [0.48, 1],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );
  const minutesLeft = Math.max(0, Math.round(interpolate(classProgress, [0.48, 1], [35, 0])));

  // Real Tempo Forest subject color (#b7f397) morphing via Oklab to M3E primaryContainer
  const subjectArgb = SUBJECT_COLOURS[0].argb;
  const activeBg = argbToHex(subjectArgb);
  const activeFg = subjectForeground(subjectArgb);
  const doneBg = dark ? roles.primaryContainer : roles.tertiaryContainer;
  const doneFg = dark ? roles.onPrimaryContainer : roles.onTertiaryContainer;

  const cardBg = lerpHexColor(activeBg, doneBg, morphEffects);
  const cardFg = lerpHexColor(activeFg, doneFg, morphEffects);
  const cardRadius = interpolate(morphEffects, [0, 1], [28, 38]);

  const cardScale =
    interpolate(enter, [0, 1], [0.88, 1]) * pressDip * (1 + pulse * 0.012);
  const cardTranslateY = interpolate(enter, [0, 1], [54, 0]) - pulse * 3.5;

  const activeDialOpacity = interpolate(morphEffects, [0, 0.45], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const activeDialScale = interpolate(morphEffects, [0, 0.5], [1, 0.65], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const doneBadgeScale = interpolate(badgePop, [0, 1], [0.2, 1]);
  const doneBadgeRotate = interpolate(badgePop, [0, 1], [-32, 0]);

  const pillBg = lerpHexColor(
    dark ? "rgba(23, 33, 22, 0.14)" : "rgba(23, 33, 22, 0.12)",
    roles.primary,
    0, // handled below with hex colors for exact Oklab interpolation
  );
  void pillBg;
  const actionPillBg = lerpHexColor(
    activeFg,
    roles.primary,
    morphEffects,
  );
  const actionPillFg = lerpHexColor(
    activeBg,
    roles.onPrimary,
    morphEffects,
  );

  const streakPillBg = lerpHexColor(
    roles.surfaceContainerHigh,
    roles.tertiaryContainer,
    morphEffects,
  );
  const streakPillFg = lerpHexColor(
    roles.onSurface,
    roles.onTertiaryContainer,
    morphEffects,
  );

  // Subtle M3E confetti burst dots around the scalloped badge during morph
  const burstProgress = interpolate(
    localFrame,
    [morphTriggerFrame + 1, morphTriggerFrame + 22],
    [0, 1],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );
  const burstOpacity = interpolate(burstProgress, [0, 0.25, 1], [0, 0.95, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const shadow = dark
    ? "0 30px 70px rgba(0, 0, 0, 0.56), 0 8px 24px rgba(0, 0, 0, 0.34)"
    : "0 26px 60px rgba(15, 24, 18, 0.22), 0 8px 20px rgba(15, 24, 18, 0.1)";

  return (
    <div
      style={{
        width,
        borderRadius: cardRadius,
        background: cardBg,
        color: cardFg,
        padding: "24px 26px 22px",
        boxShadow: shadow,
        border: `1.5px solid ${morphEffects > 0.5 ? roles.primary : "rgba(23, 33, 22, 0.14)"}`,
        transform: `translateY(${cardTranslateY}px) scale(${cardScale})`,
        opacity: enter,
        display: "flex",
        flexDirection: "column",
        gap: 16,
        position: "relative",
        overflow: "visible",
      }}
    >
      {/* Top row: real Tempo NowCard layout + morphing CircularProgressRing -> ScallopedBadge */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 18,
        }}
      >
        <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 6 }}>
          {/* Eyebrow */}
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 7,
              fontSize: 15,
              fontWeight: 700,
              letterSpacing: "0.01em",
              opacity: 0.88,
            }}
          >
            {morphEffects < 0.5 ? (
              <>
                <SubjectIconSvg icon="CODE" size={17} />
                <span>Now · Live class</span>
              </>
            ) : (
              <>
                <CheckIcon size={17} />
                <span>Checked in</span>
              </>
            )}
          </div>

          {/* Morphing title */}
          <div style={{ position: "relative", minHeight: 36 }}>
            <div
              style={{
                fontSize: 28,
                fontWeight: 800,
                letterSpacing: "-0.025em",
                lineHeight: 1.12,
                opacity: 1 - morphEffects,
                transform: `translateY(${interpolate(morphEffects, [0, 1], [0, -10])}px)`,
                position: morphEffects > 0.5 ? "absolute" : "relative",
                inset: 0,
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              CS 201 — Algorithms
            </div>
            <div
              style={{
                fontSize: 28,
                fontWeight: 800,
                letterSpacing: "-0.025em",
                lineHeight: 1.12,
                opacity: morphEffects,
                transform: `translateY(${interpolate(morphEffects, [0, 1], [10, 0])}px)`,
                position: morphEffects <= 0.5 ? "absolute" : "relative",
                inset: 0,
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              Done for this block
            </div>
          </div>

          {/* Detail line */}
          <div style={{ fontSize: 16, fontWeight: 500, opacity: 0.86 }}>
            {morphEffects < 0.5
              ? "Gates 104 · Until 11:00"
              : "Up next · DES 110 at 11:20"}
          </div>
        </div>

        {/* Right Dial: CircularProgressRing smoothly morphing into ScallopedBadge + CheckIcon */}
        <div
          style={{
            position: "relative",
            width: 92,
            height: 92,
            flexShrink: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {/* Active countdown ring */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              opacity: activeDialOpacity,
              transform: `scale(${activeDialScale}) rotate(${interpolate(morphEffects, [0, 1], [0, 35])}deg)`,
            }}
          >
            <CircularProgressRing
              progress={classProgress}
              size={88}
              stroke={6}
              phase={localFrame * 0.14}
            >
              <span
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  lineHeight: 1.08,
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                <span style={{ fontSize: 18, fontWeight: 800 }}>{minutesLeft}m</span>
                <span style={{ fontSize: 12, fontWeight: 600, opacity: 0.78 }}>left</span>
              </span>
            </CircularProgressRing>
          </div>

          {/* Checked-in ScallopedBadge + CheckIcon pop */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              opacity: morphClamped,
              transform: `scale(${doneBadgeScale * (1 + pulse * 0.04)}) rotate(${doneBadgeRotate}deg)`,
            }}
          >
            <ScallopedBadge
              size={84}
              lobes={9}
              fill={roles.primary}
              color={roles.onPrimary}
            >
              <CheckIcon size={36} />
            </ScallopedBadge>
          </div>

          {/* Radiating M3E confetti dots on check-in */}
          {burstOpacity > 0.01 &&
            CONFETTI_ANGLES.map((deg, idx) => {
              const rad = (deg * Math.PI) / 180;
              const dist = interpolate(burstProgress, [0, 1], [24, 58]);
              const dotSize = idx % 2 === 0 ? 8 : 6;
              const dotColor = idx % 2 === 0 ? roles.primary : roles.tertiary;
              return (
                <span
                  key={deg}
                  style={{
                    position: "absolute",
                    left: "50%",
                    top: "50%",
                    width: dotSize,
                    height: dotSize,
                    borderRadius: 999,
                    background: dotColor,
                    opacity: burstOpacity,
                    transform: `translate(-50%, -50%) translate(${Math.cos(rad) * dist}px, ${Math.sin(rad) * dist}px) scale(${1 - burstProgress * 0.4})`,
                  }}
                />
              );
            })}
        </div>
      </div>

      {/* Linear progress pill that fills and morphs height/fill */}
      <div
        style={{
          width: "100%",
          height: interpolate(morphEffects, [0, 1], [10, 6]),
          borderRadius: 999,
          background: dark ? "rgba(255, 255, 255, 0.14)" : "rgba(23, 33, 22, 0.14)",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            width: `${Math.min(100, Math.round(classProgress * 100))}%`,
            height: "100%",
            borderRadius: 999,
            background: lerpHexColor(activeFg, roles.primary, morphEffects),
          }}
        />
      </div>

      {/* Bottom bar: rolling streak counter + morphing Check in -> Checked in pill */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        {/* Streak pill with rolling 12 -> 13 counter */}
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            padding: "8px 16px",
            borderRadius: 9999,
            background: streakPillBg,
            color: streakPillFg,
            fontSize: 16,
            fontWeight: 700,
            fontVariantNumeric: "tabular-nums",
            transform: `scale(${1 + Math.sin(Math.min(1, streakRoll) * Math.PI) * 0.08})`,
          }}
        >
          <span
            style={{
              display: "inline-flex",
              color: roles.primary,
              transform: `scale(${1 + pulse * 0.18})`,
            }}
          >
            <FlameIcon size={19} />
          </span>
          <span
            style={{
              position: "relative",
              display: "inline-block",
              height: 22,
              width: 24,
              overflow: "hidden",
              verticalAlign: "middle",
            }}
          >
            <span
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                textAlign: "center",
                transform: `translateY(${interpolate(streakRoll, [0, 1], [0, -24])}px)`,
                opacity: interpolate(streakRoll, [0, 0.6], [1, 0], {
                  extrapolateLeft: "clamp",
                  extrapolateRight: "clamp",
                }),
              }}
            >
              12
            </span>
            <span
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                textAlign: "center",
                transform: `translateY(${interpolate(streakRoll, [0, 1], [24, 0])}px)`,
                opacity: interpolate(streakRoll, [0.3, 1], [0, 1], {
                  extrapolateLeft: "clamp",
                  extrapolateRight: "clamp",
                }),
              }}
            >
              13
            </span>
          </span>
          <span>day streak</span>
        </div>

        {/* Morphing real @m3e/react M3eButton: Check in -> Checked in (hidden in Android framing mode) */}
        {!hideCheckInButton && (
          <div
            style={{
              display: "inline-flex",
              transform: `scale(${pressDip * (1 + Math.sin(Math.min(1, badgePop) * Math.PI) * 0.06)})`,
              ["--md-sys-color-primary" as string]: actionPillBg,
              ["--md-sys-color-on-primary" as string]: actionPillFg,
              ["--md-sys-color-secondary-container" as string]: actionPillBg,
              ["--md-sys-color-on-secondary-container" as string]: actionPillFg,
            }}
          >
            <M3eButton
              variant={morphEffects < 0.45 ? "tonal" : "filled"}
              shape={morphEffects < 0.45 ? "square" : "rounded"}
              size="small"
              style={{ fontWeight: 700, fontSize: 15 }}
            >
              {morphEffects >= 0.45 && (
                <span
                  slot="icon"
                  style={{
                    display: "inline-flex",
                    transform: `scale(${Math.max(0.2, badgePop)})`,
                  }}
                >
                  <CheckIcon size={17} />
                </span>
              )}
              {morphEffects < 0.45 ? "Check in" : "Checked in"}
            </M3eButton>
          </div>
        )}
      </div>
    </div>
  );
};
