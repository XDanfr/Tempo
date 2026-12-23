import React from "react";
import {
  AbsoluteFill,
  Audio,
  Img,
  interpolate,
  Sequence,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { beatPulseAtFrame } from "../beatGrid";
import {
  buildExpressiveBackgroundShapes,
  getExpressiveShapePath,
} from "../expressiveShapes";
import { formatPresetLabel } from "../themeTokens";
import type { ResolvedFloatingLayer, ResolvedReelScene, TempoReelProps } from "./types";

const EXPRESSIVE_SPRING = {
  damping: 14,
  stiffness: 145,
  mass: 0.9,
};

const SceneDeviceFrame: React.FC<{
  imageUrl: string;
  frameType: ResolvedReelScene["deviceFrame"];
  theme: ResolvedReelScene["theme"];
  height?: number;
  style?: React.CSSProperties;
}> = ({ imageUrl, frameType, theme, height, style }) => {
  const { roles, shapes, dark } = theme;
  const bezelBg = dark ? "#171c18" : "#1f2421";
  const bezelBorder = dark ? "rgba(255, 255, 255, 0.14)" : "rgba(18, 26, 20, 0.16)";
  const deviceShadow = dark
    ? "0 30px 72px rgba(0, 0, 0, 0.5), 0 6px 20px rgba(0, 0, 0, 0.3)"
    : "0 26px 60px rgba(15, 24, 18, 0.2), 0 6px 18px rgba(15, 24, 18, 0.09)";

  if (frameType === "none") {
    return (
      <div
        style={{
          borderRadius: shapes.lg,
          overflow: "hidden",
          border: `1.5px solid ${roles.outlineVariant}`,
          boxShadow: deviceShadow,
          ...style,
        }}
      >
        <Img src={imageUrl} style={{ width: "100%", height: "auto", display: "block" }} />
      </div>
    );
  }

  if (frameType === "desktop") {
    return (
      <div
        style={{
          borderRadius: 24,
          background: roles.surfaceContainerHigh,
          border: `1.5px solid ${roles.outlineVariant}`,
          boxShadow: deviceShadow,
          overflow: "hidden",
          ...style,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "9px 16px",
            background: roles.surfaceContainerHighest,
            borderBottom: `1px solid ${roles.outlineVariant}`,
          }}
        >
          <div style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
            <span style={{ width: 9, height: 9, borderRadius: 999, background: roles.primary }} />
            <span style={{ width: 9, height: 9, borderRadius: 999, background: roles.tertiary }} />
            <span style={{ width: 9, height: 9, borderRadius: 999, background: roles.secondary }} />
          </div>
          <span
            style={{
              padding: "3px 14px",
              borderRadius: 999,
              background: roles.surfaceContainerLow,
              fontSize: 14,
              fontWeight: 500,
              color: roles.onSurfaceVariant,
            }}
          >
            tempo.xdan.cc
          </span>
        </div>
        <Img src={imageUrl} style={{ width: "100%", height: "auto", display: "block" }} />
      </div>
    );
  }

  const targetHeight = height ?? 790;
  return (
    <div
      style={{
        position: "relative",
        display: "inline-flex",
        height: targetHeight,
        borderRadius: 40,
        padding: 8,
        background: bezelBg,
        border: `1.5px solid ${bezelBorder}`,
        boxShadow: deviceShadow,
        ...style,
      }}
    >
      <div
        style={{
          position: "absolute",
          top: 15,
          left: "50%",
          transform: "translateX(-50%)",
          width: 11,
          height: 11,
          borderRadius: 999,
          background: "rgba(0, 0, 0, 0.55)",
          border: "1px solid rgba(255, 255, 255, 0.14)",
          zIndex: 2,
        }}
      />
      <div
        style={{
          height: "100%",
          aspectRatio: "390 / 844",
          borderRadius: 32,
          overflow: "hidden",
          background: roles.surface,
        }}
      >
        <Img
          src={imageUrl}
          style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }}
        />
      </div>
    </div>
  );
};

function resolveFloatingLayerBoxStyle(
  layer: ResolvedFloatingLayer,
  enterProgress: number,
  pulse: number,
  dark: boolean,
): React.CSSProperties {
  const ox = layer.offsetX ?? 0;
  const oy = layer.offsetY ?? 0;
  const rot = layer.rotation ?? 0;
  const width = layer.width ?? 360;
  const enterY = interpolate(enterProgress, [0, 1], [48, 0]);
  const beatLift = pulse * -5;
  const scale = interpolate(enterProgress, [0, 1], [0.88, 1]) + pulse * 0.014;

  const shadow =
    layer.elevation === "low"
      ? dark
        ? "0 14px 32px rgba(0, 0, 0, 0.38)"
        : "0 12px 28px rgba(15, 24, 18, 0.14)"
      : layer.elevation === "medium"
        ? dark
          ? "0 22px 48px rgba(0, 0, 0, 0.46)"
          : "0 18px 40px rgba(15, 24, 18, 0.18)"
        : dark
          ? "0 30px 68px rgba(0, 0, 0, 0.54)"
          : "0 24px 56px rgba(15, 24, 18, 0.22)";

  const base: React.CSSProperties = {
    position: "absolute",
    zIndex: 5,
    width,
    opacity: enterProgress,
    boxShadow: shadow,
  };

  switch (layer.position) {
    case "top-left":
      return {
        ...base,
        top: 16 + oy,
        left: ox,
        transform: `translateY(${enterY + beatLift}px) rotate(${rot}deg) scale(${scale})`,
      };
    case "top-right":
      return {
        ...base,
        top: 16 + oy,
        right: -ox,
        transform: `translateY(${enterY + beatLift}px) rotate(${rot}deg) scale(${scale})`,
      };
    case "bottom-left":
      return {
        ...base,
        bottom: 16 - oy,
        left: ox,
        transform: `translateY(${enterY + beatLift}px) rotate(${rot}deg) scale(${scale})`,
      };
    case "bottom-right":
      return {
        ...base,
        bottom: 16 - oy,
        right: -ox,
        transform: `translateY(${enterY + beatLift}px) rotate(${rot}deg) scale(${scale})`,
      };
    case "center-left":
      return {
        ...base,
        top: "50%",
        left: ox,
        transform: `translateY(calc(-50% + ${oy + enterY + beatLift}px)) rotate(${rot}deg) scale(${scale})`,
      };
    case "center-right":
      return {
        ...base,
        top: "50%",
        right: -ox,
        transform: `translateY(calc(-50% + ${oy + enterY + beatLift}px)) rotate(${rot}deg) scale(${scale})`,
      };
    case "center":
      return {
        ...base,
        top: "50%",
        left: "50%",
        transform: `translate(calc(-50% + ${ox}px), calc(-50% + ${oy + enterY + beatLift}px)) rotate(${rot}deg) scale(${scale})`,
      };
  }
}

const ReelSceneView: React.FC<{
  scene: ResolvedReelScene;
  sceneIndex: number;
  totalScenes: number;
  bpm: number;
  brandHandle: string;
  version?: string;
  safeMargins: { horizontal: number; vertical: number };
}> = ({ scene, sceneIndex, totalScenes, bpm, brandHandle, version, safeMargins }) => {
  const localFrame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { roles, shapes, subjectPalette, dark } = scene.theme;

  const enterProgress = spring({
    frame: localFrame,
    fps,
    config: EXPRESSIVE_SPRING,
  });

  const deviceProgress = spring({
    frame: Math.max(0, localFrame - 4),
    fps,
    config: EXPRESSIVE_SPRING,
  });

  const exitOpacity = interpolate(
    localFrame,
    [Math.max(0, scene.durationInFrames - 6), scene.durationInFrames],
    [1, 0.88],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );

  const pulse = beatPulseAtFrame(localFrame, bpm, fps);
  const copyTranslateY = interpolate(enterProgress, [0, 1], [40, 0]);
  const deviceTranslateY = interpolate(deviceProgress, [0, 1], [64, 0]);
  const deviceScale = interpolate(deviceProgress, [0, 1], [0.93, 1]) + pulse * 0.01;

  const bottomPadding = Math.max(safeMargins.vertical, 136);
  const topPadding = Math.max(safeMargins.vertical, 112);

  const bgShapes = buildExpressiveBackgroundShapes(sceneIndex, "9:16", scene.theme);
  const hasLeftLayer = scene.layers.some(
    (l) => l.position === "top-left" || l.position === "bottom-left" || l.position === "center-left",
  );
  const hasRightLayer = scene.layers.some(
    (l) => l.position === "top-right" || l.position === "bottom-right" || l.position === "center-right",
  );
  const phoneOffsetX = hasRightLayer && !hasLeftLayer ? -100 : hasLeftLayer && !hasRightLayer ? 100 : 0;

  return (
    <AbsoluteFill
      style={{
        fontFamily: '"Outfit", -apple-system, BlinkMacSystemFont, sans-serif',
        backgroundColor: roles.surface,
        color: roles.onSurface,
        padding: `${topPadding}px ${safeMargins.horizontal}px ${bottomPadding}px`,
        opacity: exitOpacity,
        overflow: "hidden",
      }}
    >
      {/* Material 3 Expressive animated SVG background shapes */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          zIndex: 0,
          pointerEvents: "none",
          overflow: "hidden",
        }}
      >
        {bgShapes.map((shape) => {
          const drift = interpolate(
            localFrame,
            [0, Math.max(1, scene.durationInFrames)],
            [0, shape.driftDeg],
            { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
          );
          const shapeScale = 0.94 + enterProgress * 0.06 + pulse * shape.pulseWeight;
          return (
            <svg
              key={shape.id}
              viewBox="0 0 100 100"
              style={{
                position: "absolute",
                left: `${shape.xPct}%`,
                top: `${shape.yPct}%`,
                width: shape.size,
                height: shape.size,
                transform: `translate(-50%, -50%) rotate(${shape.rotation + drift}deg) scale(${shapeScale})`,
              }}
            >
              <path
                d={getExpressiveShapePath(shape.kind)}
                fill={shape.fill}
                fillOpacity={shape.opacity}
                stroke={shape.stroke}
                strokeOpacity={shape.stroke ? (shape.strokeOpacity ?? 0.25) : undefined}
                strokeWidth={shape.stroke ? 1.2 : undefined}
              />
            </svg>
          );
        })}
      </div>

      {/* Foreground content shell */}
      <div
        style={{
          position: "relative",
          zIndex: 1,
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          gap: 30,
        }}
      >
        {/* Top progress bar + brand pill */}
        <div style={{ flex: "none", display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ display: "flex", gap: 8 }}>
            {Array.from({ length: totalScenes }).map((_, idx) => {
              const fillRatio =
                idx < sceneIndex
                  ? 1
                  : idx === sceneIndex
                    ? Math.min(1, localFrame / Math.max(1, scene.durationInFrames))
                    : 0;
              return (
                <div
                  key={idx}
                  style={{
                    flex: 1,
                    height: 6,
                    borderRadius: 999,
                    background: roles.surfaceContainerHighest,
                    overflow: "hidden",
                  }}
                >
                  <div
                    style={{
                      width: `${fillRatio * 100}%`,
                      height: "100%",
                      borderRadius: 999,
                      background: roles.primary,
                    }}
                  />
                </div>
              );
            })}
          </div>

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 10,
                padding: "10px 22px",
                borderRadius: shapes.pill,
                background: roles.surfaceContainerHigh,
                border: `1px solid ${roles.outlineVariant}`,
                fontSize: 22,
                fontWeight: 600,
                color: roles.onSurface,
              }}
            >
              <span
                style={{
                  width: 12,
                  height: 12,
                  borderRadius: 999,
                  background: roles.primary,
                  transform: `scale(${1 + pulse * 0.28})`,
                }}
              />
              <span>Tempo{version ? ` ${version}` : ""}</span>
            </div>

            <div
              style={{
                padding: "9px 20px",
                borderRadius: shapes.pill,
                background: roles.secondaryContainer,
                color: roles.onSecondaryContainer,
                fontSize: 19,
                fontWeight: 600,
              }}
            >
              {brandHandle}
            </div>
          </div>
        </div>

        {/* Headline & copy (sentence case, no uppercase transform) */}
        <div
          style={{
            flex: "none",
            display: "flex",
            flexDirection: "column",
            gap: 16,
            transform: `translateY(${copyTranslateY}px)`,
            opacity: enterProgress,
          }}
        >
          {scene.eyebrow && (
            <div
              style={{
                alignSelf: "flex-start",
                padding: "9px 22px",
                borderRadius: shapes.pill,
                background: roles.primaryContainer,
                color: roles.onPrimaryContainer,
                fontSize: 20,
                fontWeight: 600,
                letterSpacing: "-0.01em",
              }}
            >
              {scene.eyebrow}
            </div>
          )}
          <div
            style={{
              fontSize: scene.kind === "intro" || scene.kind === "outro" ? 74 : 62,
              lineHeight: 1.03,
              fontWeight: 800,
              letterSpacing: "-0.035em",
              color: roles.onSurface,
            }}
          >
            {scene.headline}
          </div>
          {scene.subtitle && (
            <div
              style={{
                fontSize: 29,
                lineHeight: 1.36,
                fontWeight: 400,
                color: roles.onSurfaceVariant,
                maxWidth: 880,
              }}
            >
              {scene.subtitle}
            </div>
          )}
        </div>

        {/* Visual stage (unclipped device frames + staggered floating component layers) */}
        <div
          style={{
            flex: 1,
            minHeight: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            position: "relative",
            width: "100%",
          }}
        >
          {scene.kind === "split" && scene.primaryImageUrl && scene.secondaryImageUrl ? (
            <div
              style={{
                position: "relative",
                width: "100%",
                height: "100%",
                display: "flex",
                flexDirection: "column",
                alignItems: "flex-start",
                justifyContent: "flex-start",
                paddingTop: 28,
                transform: `translateY(${deviceTranslateY}px) scale(${deviceScale})`,
                opacity: deviceProgress,
              }}
            >
              <SceneDeviceFrame
                imageUrl={scene.primaryImageUrl}
                frameType="desktop"
                theme={scene.theme}
                style={{ width: "92%" }}
              />
              <SceneDeviceFrame
                imageUrl={scene.secondaryImageUrl}
                frameType="phone"
                theme={scene.theme}
                height={520}
                style={{ position: "absolute", right: 6, bottom: 16, zIndex: 3 }}
              />
            </div>
          ) : scene.primaryImageUrl ? (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                height: "100%",
                transform: `translate(${phoneOffsetX}px, ${deviceTranslateY}px) scale(${deviceScale})`,
                opacity: deviceProgress,
              }}
            >
              <SceneDeviceFrame
                imageUrl={scene.primaryImageUrl}
                frameType={scene.deviceFrame}
                theme={scene.theme}
                height={790}
                style={scene.deviceFrame === "desktop" ? { width: "100%" } : undefined}
              />
            </div>
          ) : scene.layers.length === 0 ? (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 14, justifyContent: "center", maxWidth: 820 }}>
              {subjectPalette.slice(0, 6).map((swatch, idx) => (
                <div
                  key={swatch.name}
                  style={{
                    padding: "16px 28px",
                    borderRadius: shapes.pill,
                    background: swatch.hex,
                    color: swatch.foreground,
                    fontSize: 24,
                    fontWeight: 600,
                    transform: `scale(${1 + pulse * (idx % 2 === 0 ? 0.04 : 0.02)})`,
                  }}
                >
                  {swatch.name}
                </div>
              ))}
            </div>
          ) : null}

          {/* Floating component cutout layers with staggered M3 Expressive springs */}
          {scene.layers.map((layer, idx) => {
            const layerProgress = spring({
              frame: Math.max(0, localFrame - (7 + idx * 4)),
              fps,
              config: EXPRESSIVE_SPRING,
            });
            const boxStyle = resolveFloatingLayerBoxStyle(layer, layerProgress, pulse, dark);
            const isBare = layer.style === "bare";
            const isPill = layer.style === "pill";
            return (
              <div
                key={`${layer.captureId}-${idx}`}
                style={{
                  ...boxStyle,
                  padding: isBare ? 0 : 6,
                  borderRadius: isPill ? 9999 : isBare ? 22 : 26,
                  background: isBare ? "transparent" : roles.surfaceContainerHigh,
                  border: isBare ? "none" : `1.5px solid ${roles.outlineVariant}`,
                }}
              >
                {layer.label && (
                  <div
                    style={{
                      position: "absolute",
                      top: -16,
                      left: 16,
                      padding: "5px 15px",
                      borderRadius: 9999,
                      background: roles.primaryContainer,
                      color: roles.onPrimaryContainer,
                      border: `1px solid ${roles.outlineVariant}`,
                      fontSize: 16,
                      fontWeight: 600,
                      whiteSpace: "nowrap",
                      zIndex: 6,
                    }}
                  >
                    {layer.label}
                  </div>
                )}
                <div
                  style={{
                    borderRadius: isPill ? 9999 : 20,
                    overflow: "hidden",
                    background: roles.surfaceContainer,
                  }}
                >
                  <Img src={layer.imageUrl} style={{ width: "100%", height: "auto", display: "block" }} />
                </div>
              </div>
            );
          })}
        </div>

        {/* Bottom tonal footer pill (sentence case preset label) */}
        <div
          style={{
            flex: "none",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "14px 24px",
            borderRadius: shapes.pill,
            background: roles.surfaceContainerLow,
            border: `1px solid ${roles.outlineVariant}`,
            fontSize: 21,
            fontWeight: 500,
            color: roles.onSurfaceVariant,
          }}
        >
          <span>{scene.badge ?? "Android · iOS · Tempo Web"}</span>
          <span
            style={{
              padding: "6px 18px",
              borderRadius: shapes.pill,
              background: roles.tertiaryContainer,
              color: roles.onTertiaryContainer,
              fontSize: 19,
              fontWeight: 600,
            }}
          >
            {formatPresetLabel(scene.theme.preset)}
          </span>
        </div>
      </div>
    </AbsoluteFill>
  );
};

export const TempoReel: React.FC<TempoReelProps> = (props) => {
  const { fontUrl, audioUrl, beatGrid, scenes, brandHandle, version, safeMargins } = props;

  return (
    <AbsoluteFill style={{ backgroundColor: scenes[0]?.theme.roles.surface ?? "#0f140d" }}>
      <style>{`@font-face {
        font-family: "Outfit";
        src: url("${fontUrl}") format("woff2");
        font-weight: 100 900;
        font-style: normal;
        font-display: block;
      }`}</style>

      {audioUrl ? <Audio src={audioUrl} /> : null}

      {scenes.map((scene, idx) => (
        <Sequence
          key={scene.id}
          from={scene.startFrame}
          durationInFrames={scene.durationInFrames}
          name={scene.id}
        >
          <ReelSceneView
            scene={scene}
            sceneIndex={idx}
            totalScenes={scenes.length}
            bpm={beatGrid.bpm}
            brandHandle={brandHandle}
            version={version}
            safeMargins={safeMargins}
          />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
