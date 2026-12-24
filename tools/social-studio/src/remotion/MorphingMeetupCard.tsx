import React from "react";
import { M3eButton } from "@m3e/react/button";
import { interpolate, spring } from "remotion";
import {
  CheckIcon,
  FriendAvatarStack,
  LocationPinIcon,
  LockIcon,
} from "../../../../web/src/components/Icons";
import { lerpHexColor, resolveMotionTokens } from "../motionTokens";
import type { StudioTheme } from "../themeTokens";

export interface MorphingMeetupCardProps {
  localFrame: number;
  durationInFrames: number;
  fps: number;
  pulse: number;
  theme: StudioTheme;
  width?: number;
}

/**
 * Live Remotion motion-graphics component built directly from Tempo Web's real
 * `LocationPinIcon`, `LockIcon`, `CheckIcon`, and `FriendAvatarStack`.
 *
 * Smoothly morphs a Meet-up Pin card from an open invite into a confirmed RSVP:
 * - Surface Oklab-shifts from `surfaceContainerHigh` to `tertiaryContainer`
 * - Corner radius morphs (`26px -> 36px`)
 * - Avatar stack expands (`Nadia, Samira` -> `Nadia, Samira, Leo`) and count rolls `2 -> 3 going`
 * - Action pill morphs from `RSVP` to `Going` with popping checkmark
 */
export const MorphingMeetupCard: React.FC<MorphingMeetupCardProps> = ({
  localFrame,
  durationInFrames,
  fps,
  pulse,
  theme,
  width = 470,
}) => {
  const { roles, dark, feel } = theme;
  const motion = resolveMotionTokens(feel);

  const morphTriggerFrame = Math.round(durationInFrames * 0.4);

  const enter = spring({
    frame: Math.max(0, localFrame - 5),
    fps,
    config: motion.spatial,
  });

  const morphEffects = spring({
    frame: Math.max(0, localFrame - morphTriggerFrame),
    fps,
    config: motion.effects,
  });

  const rsvpPop = spring({
    frame: Math.max(0, localFrame - (morphTriggerFrame + 2)),
    fps,
    config: motion.fastSpatial,
  });

  const pressDip = interpolate(
    localFrame,
    [morphTriggerFrame - 4, morphTriggerFrame - 1, morphTriggerFrame + 4],
    [1, 0.968, 1],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );

  const cardBg = lerpHexColor(roles.surfaceContainerHigh, roles.tertiaryContainer, morphEffects);
  const cardFg = lerpHexColor(roles.onSurface, roles.onTertiaryContainer, morphEffects);
  const cardSubFg = lerpHexColor(roles.onSurfaceVariant, roles.onTertiaryContainer, morphEffects * 0.78);
  const cardRadius = interpolate(morphEffects, [0, 1], [26, 36]);

  const pillBg = lerpHexColor(roles.primary, roles.onTertiaryContainer, morphEffects);
  const pillFg = lerpHexColor(roles.onPrimary, roles.tertiaryContainer, morphEffects);

  const scale = interpolate(enter, [0, 1], [0.88, 1]) * pressDip * (1 + pulse * 0.012);
  const translateY = interpolate(enter, [0, 1], [48, 0]) - pulse * 3;

  const shadow = dark
    ? "0 28px 66px rgba(0, 0, 0, 0.56), 0 8px 22px rgba(0, 0, 0, 0.34)"
    : "0 24px 56px rgba(15, 24, 18, 0.2), 0 8px 18px rgba(15, 24, 18, 0.1)";

  const names = morphEffects < 0.45 ? ["Nadia", "Samira"] : ["Nadia", "Samira", "Leo"];

  return (
    <div
      style={{
        width,
        borderRadius: cardRadius,
        background: cardBg,
        color: cardFg,
        padding: "22px 24px",
        boxShadow: shadow,
        border: `1.5px solid ${lerpHexColor(roles.outlineVariant, roles.tertiary, morphEffects)}`,
        transform: `translateY(${translateY}px) scale(${scale})`,
        opacity: enter,
        display: "flex",
        flexDirection: "column",
        gap: 14,
      }}
    >
      {/* Top encrypted pill + pin icon */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 7,
            padding: "6px 14px",
            borderRadius: 9999,
            background: lerpHexColor(roles.primaryContainer, roles.surfaceContainerLow, morphEffects),
            color: lerpHexColor(roles.onPrimaryContainer, roles.onSurface, morphEffects),
            fontSize: 14,
            fontWeight: 600,
          }}
        >
          <LockIcon size={15} />
          <span>Encrypted pin · Studio Squad</span>
        </div>

        <span
          style={{
            width: 40,
            height: 40,
            borderRadius: 999,
            background: lerpHexColor(roles.secondaryContainer, roles.primary, morphEffects),
            color: lerpHexColor(roles.onSecondaryContainer, roles.onPrimary, morphEffects),
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            transform: `scale(${1 + pulse * 0.1})`,
          }}
        >
          <LocationPinIcon size={20} filled />
        </span>
      </div>

      {/* Location title & time */}
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <div style={{ fontSize: 25, fontWeight: 800, letterSpacing: "-0.02em", lineHeight: 1.15 }}>
          Campus Coffee Lab
        </div>
        <div style={{ fontSize: 15, fontWeight: 500, color: cardSubFg }}>
          Today · 12:30 – 13:45 · Shared free window
        </div>
      </div>

      {/* Bottom row: FriendAvatarStack + rolling count + morphing RSVP -> Going pill */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          paddingTop: 6,
          borderTop: `1px solid ${roles.outlineVariant}`,
        }}
      >
        <div style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
          <FriendAvatarStack names={names} maxVisible={3} />
          <span style={{ fontSize: 15, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
            {morphEffects < 0.45 ? "2 going" : "3 going"}
          </span>
        </div>

        <div
          style={{
            display: "inline-flex",
            transform: `scale(${pressDip * (1 + Math.sin(Math.min(1, rsvpPop) * Math.PI) * 0.08)})`,
            ["--md-sys-color-primary" as string]: pillBg,
            ["--md-sys-color-on-primary" as string]: pillFg,
            ["--md-sys-color-secondary-container" as string]: pillBg,
            ["--md-sys-color-on-secondary-container" as string]: pillFg,
          }}
        >
          <M3eButton
            variant={morphEffects < 0.45 ? "filled" : "tonal"}
            shape={morphEffects < 0.45 ? "square" : "rounded"}
            size="small"
            style={{ fontWeight: 700, fontSize: 15 }}
          >
            {morphEffects >= 0.45 && (
              <span slot="icon" style={{ display: "inline-flex", transform: `scale(${Math.max(0.2, rsvpPop)})` }}>
                <CheckIcon size={16} />
              </span>
            )}
            {morphEffects < 0.45 ? "RSVP" : "Going"}
          </M3eButton>
        </div>
      </div>
    </div>
  );
};
