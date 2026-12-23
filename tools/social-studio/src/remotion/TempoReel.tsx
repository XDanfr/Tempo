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
import type { ResolvedReelScene, TempoReelProps } from "./types";

const EXPRESSIVE_SPRING = {
  damping: 14,
  stiffness: 145,
  mass: 0.9,
};

const SceneDeviceFrame: React.FC<{
  imageUrl: string;
  frameType: ResolvedReelScene["deviceFrame"];
  theme: ResolvedReelScene["theme"];
  style?: React.CSSProperties;
}> = ({ imageUrl, frameType, theme, style }) => {
  const { roles, shapes } = theme;

  if (frameType === "none") {
    return (
      <div
        style={{
          borderRadius: shapes.lg,
          overflow: "hidden",
          border: `2px solid ${roles.outlineVariant}`,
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
          borderRadius: shapes.lg,
          background: roles.surfaceContainerHighest,
          border: `2px solid ${roles.outlineVariant}`,
          boxShadow: "0 30px 72px rgba(0, 0, 0, 0.42)",
          overflow: "hidden",
          ...style,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "12px 18px",
            background: roles.surfaceContainerHigh,
            borderBottom: `1px solid ${roles.outlineVariant}`,
          }}
        >
          <span style={{ width: 11, height: 11, borderRadius: 999, background: roles.primary }} />
          <span style={{ width: 11, height: 11, borderRadius: 999, background: roles.tertiary }} />
          <span style={{ width: 11, height: 11, borderRadius: 999, background: roles.secondary }} />
          <span style={{ marginLeft: 10, fontSize: 16, fontWeight: 500, color: roles.onSurfaceVariant }}>
            tempo.xdan.cc
          </span>
        </div>
        <Img src={imageUrl} style={{ width: "100%", height: "auto", display: "block" }} />
      </div>
    );
  }

  return (
    <div
      style={{
        borderRadius: shapes.xl,
        padding: 14,
        background: roles.surfaceContainerHighest,
        border: `2px solid ${roles.outlineVariant}`,
        boxShadow: "0 32px 76px rgba(0, 0, 0, 0.45)",
        overflow: "hidden",
        ...style,
      }}
    >
      <div
        style={{
          width: 96,
          height: 10,
          borderRadius: 999,
          background: roles.surfaceContainerLowest,
          margin: "0 auto 10px",
        }}
      />
      <div
        style={{
          borderRadius: shapes.md,
          overflow: "hidden",
          background: roles.surface,
          aspectRatio: "390 / 844",
        }}
      >
        <Img
          src={imageUrl}
          style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "top center", display: "block" }}
        />
      </div>
    </div>
  );
};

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
  const { roles, shapes, subjectPalette } = scene.theme;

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
    [1, 0.85],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );

  const pulse = beatPulseAtFrame(localFrame, bpm, fps);
  const copyTranslateY = interpolate(enterProgress, [0, 1], [44, 0]);
  const deviceTranslateY = interpolate(deviceProgress, [0, 1], [72, 0]);
  const deviceScale = interpolate(deviceProgress, [0, 1], [0.92, 1]) + pulse * 0.012;

  const bottomPadding = Math.max(safeMargins.vertical, 160);
  const topPadding = Math.max(safeMargins.vertical, 120);

  return (
    <AbsoluteFill
      style={{
        fontFamily: '"Outfit", -apple-system, BlinkMacSystemFont, sans-serif',
        backgroundColor: roles.background,
        color: roles.onBackground,
        padding: `${topPadding}px ${safeMargins.horizontal}px ${bottomPadding}px`,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        gap: 36,
        opacity: exitOpacity,
        backgroundImage: `radial-gradient(circle at ${18 + pulse * 6}% 14%, ${roles.primaryContainer} 0%, transparent 48%), radial-gradient(circle at 86% ${82 - pulse * 5}%, ${roles.tertiaryContainer} 0%, transparent 46%)`,
      }}
    >
      {/* Top progress bar + brand pill */}
      <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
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
              padding: "10px 20px",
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
              padding: "8px 18px",
              borderRadius: shapes.pill,
              background: roles.secondaryContainer,
              color: roles.onSecondaryContainer,
              fontSize: 18,
              fontWeight: 700,
            }}
          >
            {brandHandle}
          </div>
        </div>
      </div>

      {/* Headline & copy */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 18,
          transform: `translateY(${copyTranslateY}px)`,
          opacity: enterProgress,
        }}
      >
        {scene.eyebrow && (
          <div
            style={{
              alignSelf: "flex-start",
              padding: "8px 18px",
              borderRadius: shapes.pill,
              background: roles.primaryContainer,
              color: roles.onPrimaryContainer,
              fontSize: 19,
              fontWeight: 700,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
            }}
          >
            {scene.eyebrow}
          </div>
        )}
        <div
          style={{
            fontSize: scene.kind === "intro" || scene.kind === "outro" ? 78 : 64,
            lineHeight: 1.03,
            fontWeight: 800,
            letterSpacing: "-0.03em",
            color: roles.onSurface,
          }}
        >
          {scene.headline}
        </div>
        {scene.subtitle && (
          <div
            style={{
              fontSize: 30,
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

      {/* Visual stage */}
      <div
        style={{
          flex: 1,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          position: "relative",
          transform: `translateY(${deviceTranslateY}px) scale(${deviceScale})`,
          opacity: deviceProgress,
        }}
      >
        {scene.kind === "split" && scene.primaryImageUrl && scene.secondaryImageUrl ? (
          <div style={{ position: "relative", width: "100%", display: "flex", flexDirection: "column", alignItems: "center" }}>
            <SceneDeviceFrame
              imageUrl={scene.primaryImageUrl}
              frameType="desktop"
              theme={scene.theme}
              style={{ width: "100%" }}
            />
            <SceneDeviceFrame
              imageUrl={scene.secondaryImageUrl}
              frameType="phone"
              theme={scene.theme}
              style={{ width: 290, position: "absolute", right: 8, bottom: -160 }}
            />
          </div>
        ) : scene.primaryImageUrl ? (
          <SceneDeviceFrame
            imageUrl={scene.primaryImageUrl}
            frameType={scene.deviceFrame}
            theme={scene.theme}
            style={scene.deviceFrame === "desktop" ? { width: "100%" } : { width: 470 }}
          />
        ) : (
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
                  fontWeight: 700,
                  transform: `scale(${1 + pulse * (idx % 2 === 0 ? 0.04 : 0.02)})`,
                }}
              >
                {swatch.name}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bottom footer badge */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          paddingTop: 14,
          borderTop: `1px solid ${roles.outlineVariant}`,
          fontSize: 22,
          fontWeight: 600,
          color: roles.onSurfaceVariant,
        }}
      >
        <span>{scene.badge ?? "Android · iOS · Tempo Web"}</span>
        <span style={{ color: roles.primary }}>{scene.theme.preset}</span>
      </div>
    </AbsoluteFill>
  );
};

export const TempoReel: React.FC<TempoReelProps> = (props) => {
  const { fontUrl, audioUrl, beatGrid, scenes, brandHandle, version, safeMargins } = props;

  return (
    <AbsoluteFill style={{ backgroundColor: scenes[0]?.theme.roles.background ?? "#0f140d" }}>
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
