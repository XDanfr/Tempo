import React, { useState } from "react";
import { Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import {
  shapeTokens,
  TEMPO_FONT_FAMILY,
  type ExpressiveFeel,
  type TempoColorRoles,
} from "../design/tokens";
import { expressiveSpring } from "../motion/expressiveSpring";
import { beatImpulse } from "../motion/beatGrid";
import type { DeviceKind } from "../schemas/campaign";

export interface DeviceFrameProps {
  device: DeviceKind;
  scheme: TempoColorRoles;
  capturePath?: string;
  fallbackTitle?: string;
  fallbackSubtitle?: string;
  feel?: ExpressiveFeel;
  bpm?: number;
  startFrame?: number;
  width?: number;
  height?: number;
  tiltDeg?: number;
  animate?: boolean;
}

const DEVICE_LABELS: Record<DeviceKind, string> = {
  android: "Android · Material 3 Expressive",
  ios: "iOS · Tempo Web PWA",
  pc: "PC · tempo.xdan.cc",
};

/**
 * Floating spring-animated device frame for Android, iOS, and PC captures.
 * Renders real captured PNGs from `public/captures/...` and gracefully falls back
 * to an expressive Material 3 screen card if a capture asset is not yet generated.
 */
export const DeviceFrame: React.FC<DeviceFrameProps> = ({
  device,
  scheme,
  capturePath,
  fallbackTitle = "Tempo",
  fallbackSubtitle = "The social timetable",
  feel = "EXPRESSIVE",
  bpm = 96,
  startFrame = 0,
  width,
  height,
  tiltDeg = 0,
  animate = true,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const [imageFailed, setImageFailed] = useState(false);
  const shapes = shapeTokens(feel);

  const entrance = animate
    ? expressiveSpring({
        frame,
        fps,
        delay: startFrame,
        token: "slowSpatial",
        feel,
      })
    : 1;

  const pulse = animate ? beatImpulse(frame, { bpm, fps }, { everyNBeats: 2, feel }) : 0;
  const floatY = animate ? Math.sin((frame / fps) * 1.9) * 8 : 0;

  const frameWidth = width ?? (device === "pc" ? 900 : 470);
  const frameHeight = height ?? (device === "pc" ? 590 : 940);
  const bezelRadius = device === "pc" ? shapes.lg : device === "ios" ? 58 : 48;
  const innerRadius = device === "pc" ? 16 : device === "ios" ? 44 : 36;

  const resolvedImg =
    capturePath && !imageFailed
      ? capturePath.startsWith("http://") ||
        capturePath.startsWith("https://") ||
        capturePath.startsWith("data:")
        ? capturePath
        : staticFile(capturePath.replace(/^\/+/, ""))
      : null;

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 18,
        opacity: interpolate(entrance, [0, 0.7], [0, 1], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        }),
        transform: `translateY(${interpolate(entrance, [0, 1], [90, 0]) + floatY}px) rotate(${
          interpolate(entrance, [0, 1], [tiltDeg * 1.6, tiltDeg])
        }deg) scale(${interpolate(entrance, [0, 1], [0.9, 1]) + pulse * 0.012})`,
        fontFamily: TEMPO_FONT_FAMILY,
      }}
    >
      <div
        style={{
          width: frameWidth,
          height: frameHeight,
          borderRadius: bezelRadius,
          padding: device === "pc" ? 14 : 14,
          background: `linear-gradient(145deg, ${scheme.surfaceContainerHighest}, ${scheme.surfaceContainerLowest})`,
          border: `3px solid ${scheme.outlineVariant}`,
          boxShadow: `0 34px 90px rgba(0, 0, 0, 0.45), 0 0 0 1px ${scheme.primary}22`,
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          position: "relative",
        }}
      >
        {device === "pc" ? (
          <div
            style={{
              height: 36,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "0 14px 10px",
              color: scheme.onSurfaceVariant,
              fontSize: 16,
              fontWeight: 600,
            }}
          >
            <div style={{ display: "flex", gap: 8 }}>
              <span style={{ width: 12, height: 12, borderRadius: 999, backgroundColor: "#ff5f57" }} />
              <span style={{ width: 12, height: 12, borderRadius: 999, backgroundColor: "#febc2e" }} />
              <span style={{ width: 12, height: 12, borderRadius: 999, backgroundColor: "#28c840" }} />
            </div>
            <div
              style={{
                padding: "4px 18px",
                borderRadius: 999,
                backgroundColor: scheme.surfaceContainerHigh,
                color: scheme.onSurface,
                fontSize: 15,
              }}
            >
              tempo.xdan.cc
            </div>
            <div style={{ width: 48 }} />
          </div>
        ) : null}

        {device !== "pc" ? (
          <div
            style={{
              height: device === "ios" ? 30 : 22,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              paddingBottom: 6,
            }}
          >
            {device === "ios" ? (
              <div
                style={{
                  width: 96,
                  height: 20,
                  borderRadius: 999,
                  backgroundColor: "#0b0d0b",
                }}
              />
            ) : (
              <div
                style={{
                  width: 14,
                  height: 14,
                  borderRadius: 999,
                  backgroundColor: "#0c0f0c",
                  border: "2px solid rgba(255,255,255,0.14)",
                }}
              />
            )}
          </div>
        ) : null}

        <div
          style={{
            flex: 1,
            width: "100%",
            borderRadius: innerRadius,
            overflow: "hidden",
            backgroundColor: scheme.surface,
            position: "relative",
          }}
        >
          {resolvedImg ? (
            <Img
              src={resolvedImg}
              maxRetries={0}
              onError={() => setImageFailed(true)}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                objectPosition: "top center",
                display: "block",
              }}
            />
          ) : (
            <div
              style={{
                width: "100%",
                height: "100%",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                padding: 36,
                background: `radial-gradient(circle at 20% 15%, ${scheme.primaryContainer}88, ${scheme.surface} 70%)`,
                color: scheme.onSurface,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span
                  style={{
                    padding: "8px 16px",
                    borderRadius: shapes.pill,
                    backgroundColor: scheme.primaryContainer,
                    color: scheme.onPrimaryContainer,
                    fontSize: 18,
                    fontWeight: 700,
                  }}
                >
                  {device.toUpperCase()}
                </span>
                <span style={{ fontSize: 18, fontWeight: 700, color: scheme.onSurfaceVariant }}>
                  10:25
                </span>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <div style={{ fontSize: 42, fontWeight: 800, letterSpacing: "-0.02em" }}>
                  {fallbackTitle}
                </div>
                <div style={{ fontSize: 24, color: scheme.onSurfaceVariant, lineHeight: 1.35 }}>
                  {fallbackSubtitle}
                </div>
              </div>

              <div
                style={{
                  display: "flex",
                  gap: 12,
                }}
              >
                <div
                  style={{
                    flex: 1,
                    height: 64,
                    borderRadius: shapes.md,
                    backgroundColor: scheme.primaryContainer,
                  }}
                />
                <div
                  style={{
                    flex: 1,
                    height: 64,
                    borderRadius: shapes.md,
                    backgroundColor: scheme.tertiaryContainer,
                  }}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      <div
        style={{
          padding: "8px 20px",
          borderRadius: shapes.pill,
          backgroundColor: `${scheme.surfaceContainerHigh}DD`,
          border: `1px solid ${scheme.outlineVariant}`,
          color: scheme.onSurfaceVariant,
          fontSize: 20,
          fontWeight: 600,
        }}
      >
        {DEVICE_LABELS[device]}
      </div>
    </div>
  );
};
