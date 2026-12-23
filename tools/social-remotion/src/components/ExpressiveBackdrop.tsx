import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { TEMPO_FONT_FAMILY, type TempoColorRoles } from "../design/tokens";
import { beatImpulse } from "../motion/beatGrid";

export interface ExpressiveBackdropProps {
  scheme: TempoColorRoles;
  bpm?: number;
  children: React.ReactNode;
}

/**
 * Material 3 Expressive ambient background with gentle organic tonal blobs
 * tinted by the active theme preset's primary and tertiary container roles.
 */
export const ExpressiveBackdrop: React.FC<ExpressiveBackdropProps> = ({
  scheme,
  bpm = 96,
  children,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pulse = beatImpulse(frame, { bpm, fps }, { everyNBeats: 4 });
  const drift = Math.sin((frame / fps) * 0.8) * 32;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: scheme.background,
        color: scheme.onBackground,
        fontFamily: TEMPO_FONT_FAMILY,
        overflow: "hidden",
      }}
    >
      <div
        style={{
          position: "absolute",
          top: -220 + drift,
          right: -180,
          width: 760,
          height: 760,
          borderRadius: 999,
          background: `radial-gradient(circle, ${scheme.primaryContainer}B8 0%, transparent 70%)`,
          transform: `scale(${1 + pulse * 0.06})`,
          pointerEvents: "none",
        }}
      />
      <div
        style={{
          position: "absolute",
          bottom: -260 - drift,
          left: -180,
          width: 820,
          height: 820,
          borderRadius: 999,
          background: `radial-gradient(circle, ${scheme.tertiaryContainer}99 0%, transparent 72%)`,
          transform: `scale(${1 + pulse * 0.04})`,
          pointerEvents: "none",
        }}
      />
      <div
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
        }}
      >
        {children}
      </div>
    </AbsoluteFill>
  );
};
