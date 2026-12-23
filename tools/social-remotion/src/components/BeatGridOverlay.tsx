import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { TEMPO_FONT_FAMILY, type TempoColorRoles } from "../design/tokens";
import { beatImpulse, getBeatPosition } from "../motion/beatGrid";

export interface BeatGridOverlayProps {
  visible: boolean;
  bpm: number;
  scheme: TempoColorRoles;
  beatsPerBar?: number;
}

/**
 * Interactive beat-grid HUD for Remotion Studio.
 * Disabled by default in final exports; toggle `showBeatGrid` in Studio to inspect
 * bar/beat alignment and spring impulses without attaching an audio track.
 */
export const BeatGridOverlay: React.FC<BeatGridOverlayProps> = ({
  visible,
  bpm,
  scheme,
  beatsPerBar = 4,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  if (!visible) return null;

  const pos = getBeatPosition(frame, { bpm, fps, beatsPerBar });
  const impulse = beatImpulse(frame, { bpm, fps, beatsPerBar });

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        pointerEvents: "none",
        zIndex: 99,
        fontFamily: TEMPO_FONT_FAMILY,
      }}
    >
      <div
        style={{
          position: "absolute",
          top: 32,
          right: 32,
          display: "flex",
          alignItems: "center",
          gap: 14,
          padding: "12px 20px",
          borderRadius: 999,
          backgroundColor: `${scheme.surfaceContainerHighest}E6`,
          border: `2px solid ${pos.isDownbeat ? scheme.primary : scheme.outlineVariant}`,
          color: scheme.onSurface,
          boxShadow: "0 10px 30px rgba(0,0,0,0.28)",
        }}
      >
        <div
          style={{
            width: 14,
            height: 14,
            borderRadius: 999,
            backgroundColor: pos.isDownbeat ? scheme.primary : scheme.tertiary,
            transform: `scale(${1 + impulse * 0.45})`,
          }}
        />
        <span style={{ fontSize: 22, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
          BAR {pos.barIndex + 1} · BEAT {pos.beatInBar + 1}/{beatsPerBar}
        </span>
        <span
          style={{
            fontSize: 18,
            fontWeight: 600,
            color: scheme.onSurfaceVariant,
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {bpm} BPM · {fps}fps
        </span>
      </div>

      <div
        style={{
          position: "absolute",
          left: 48,
          right: 48,
          bottom: 28,
          display: "flex",
          gap: 10,
        }}
      >
        {Array.from({ length: beatsPerBar }).map((_, idx) => {
          const active = idx === pos.beatInBar;
          return (
            <div
              key={idx}
              style={{
                flex: 1,
                height: active ? 10 : 6,
                borderRadius: 999,
                backgroundColor: active ? scheme.primary : `${scheme.outlineVariant}88`,
                opacity: active ? 0.95 : 0.45,
              }}
            />
          );
        })}
      </div>
    </div>
  );
};
