import React from "react";
import {
  AbsoluteFill,
  Audio,
  Img,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { DevicesIcon } from "../../../../web/src/components/Icons";
import { beatPulseAtFrame } from "../beatGrid";
import {
  buildExpressiveBackgroundShapes,
  type ExpressiveBgShape,
  interpolateExpressiveShapePath,
} from "../expressiveShapes";
import {
  colorRolesToCssVars,
  computeContinuousStageState,
  lerpColorRoles,
  lerpHexColor,
  resolveMotionTokens,
} from "../motionTokens";
import { formatPresetLabel } from "../themeTokens";
import { LiveSharedFreesCard, LiveTempoWebScreen } from "./LiveTempoWebScreens";
import { MorphingMeetupCard } from "./MorphingMeetupCard";
import { MorphingNowCard } from "./MorphingNowCard";
import { WidgetAllDoneShowcase } from "./WidgetAllDoneShowcase";
import type { LiveWebView, ResolvedFloatingLayer, ResolvedReelScene, TempoReelProps } from "./types";

const TRANSITION_OVERLAP_FRAMES = 14;

/**
 * Normalizes any scene's background shape list to 4 persistent slots so each
 * shape smoothly morphs position, scale, rotation, tonal fill, and SVG contour
 * across every scene transition without popping.
 */
function getNormalizedBgSlots(
  sceneIndex: number,
  theme: ResolvedReelScene["theme"],
): ExpressiveBgShape[] {
  const base = buildExpressiveBackgroundShapes(sceneIndex, "9:16", theme);
  if (base.length >= 4) return base.slice(0, 4);
  const filler: ExpressiveBgShape = {
    id: `bg-slot-3-${sceneIndex}`,
    kind: "soft-pill",
    xPct: sceneIndex % 2 === 0 ? 16 : 84,
    yPct: sceneIndex % 2 === 0 ? 18 : 22,
    size: 230,
    rotation: sceneIndex % 2 === 0 ? -24 : 24,
    fill: theme.roles.surfaceContainerHigh,
    opacity: theme.dark ? 0.45 : 0.58,
    stroke: theme.roles.outlineVariant,
    strokeOpacity: 0.35,
    pulseWeight: 0.022,
    driftDeg: sceneIndex % 2 === 0 ? 8 : -8,
  };
  return [...base, filler];
}

const PersistentMorphingBgShapes: React.FC<{
  fromIndex: number;
  toIndex: number;
  fromTheme: ResolvedReelScene["theme"];
  toTheme: ResolvedReelScene["theme"];
  blend: number;
  frame: number;
  totalDuration: number;
  pulse: number;
}> = ({ fromIndex, toIndex, fromTheme, toTheme, blend, frame, totalDuration, pulse }) => {
  const fromSlots = getNormalizedBgSlots(fromIndex, fromTheme);
  const toSlots = getNormalizedBgSlots(toIndex, toTheme);
  const timelineProgress = frame / Math.max(1, totalDuration);

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        zIndex: 0,
        pointerEvents: "none",
        overflow: "hidden",
      }}
    >
      {fromSlots.map((a, slotIdx) => {
        const b = toSlots[slotIdx];
        const xPct = a.xPct + (b.xPct - a.xPct) * blend;
        const yPct = a.yPct + (b.yPct - a.yPct) * blend;
        const size = a.size + (b.size - a.size) * blend;
        const baseRot = a.rotation + (b.rotation - a.rotation) * blend;
        const continuousDrift = timelineProgress * (slotIdx % 2 === 0 ? 34 : -28);
        const fill = lerpHexColor(a.fill, b.fill, blend);
        const opacity = a.opacity + (b.opacity - a.opacity) * blend;
        const pulseWeight = a.pulseWeight + (b.pulseWeight - a.pulseWeight) * blend;
        const scale = 1 + pulse * pulseWeight + Math.sin(blend * Math.PI) * 0.05;
        const d = interpolateExpressiveShapePath(a.kind, b.kind, blend);

        const strokeColor =
          a.stroke && b.stroke
            ? lerpHexColor(a.stroke, b.stroke, blend)
            : (b.stroke ?? a.stroke);
        const strokeOpacity =
          a.stroke || b.stroke
            ? ((a.stroke ? (a.strokeOpacity ?? 0.25) : 0) * (1 - blend) +
                (b.stroke ? (b.strokeOpacity ?? 0.25) : 0) * blend)
            : undefined;

        return (
          <svg
            key={`bg-morph-slot-${slotIdx}`}
            viewBox="0 0 100 100"
            style={{
              position: "absolute",
              left: `${xPct}%`,
              top: `${yPct}%`,
              width: size,
              height: size,
              transform: `translate(-50%, -50%) rotate(${baseRot + continuousDrift}deg) scale(${scale})`,
            }}
          >
            <path
              d={d}
              fill={fill}
              fillOpacity={opacity}
              stroke={strokeColor}
              strokeOpacity={strokeOpacity}
              strokeWidth={strokeColor ? 1.2 : undefined}
            />
          </svg>
        );
      })}
    </div>
  );
};

const SceneDeviceFrame: React.FC<{
  imageUrl?: string;
  liveView?: LiveWebView;
  frameType: ResolvedReelScene["deviceFrame"];
  theme: ResolvedReelScene["theme"];
  localFrame: number;
  durationInFrames: number;
  fps: number;
  pulse: number;
  hideCheckInButton?: boolean;
  height?: number;
  desktopWidth?: number;
  style?: React.CSSProperties;
}> = ({
  imageUrl,
  liveView,
  frameType,
  theme,
  localFrame,
  durationInFrames,
  fps,
  pulse,
  hideCheckInButton = false,
  height,
  desktopWidth = 840,
  style,
}) => {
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
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          maxWidth: 840,
          maxHeight: 740,
          padding: 20,
          borderRadius: 32,
          overflow: "hidden",
          background: roles.surfaceContainerHigh,
          border: `1.5px solid ${roles.outlineVariant}`,
          boxShadow: deviceShadow,
          ...style,
        }}
      >
        {imageUrl ? (
          <Img
            src={imageUrl}
            style={{
              maxWidth: 796,
              maxHeight: 696,
              minWidth: 520,
              width: "auto",
              height: "auto",
              objectFit: "contain",
              borderRadius: 20,
              display: "block",
            }}
          />
        ) : null}
      </div>
    );
  }

  if (frameType === "desktop") {
    const scale = desktopWidth / 1280;
    const scaledHeight = Math.round(800 * scale);
    return (
      <div
        style={{
          width: desktopWidth,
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
        {liveView ? (
          <div
            style={{
              width: desktopWidth,
              height: scaledHeight,
              position: "relative",
              overflow: "hidden",
              background: roles.surface,
            }}
          >
            <div
              style={{
                width: 1280,
                height: 800,
                transform: `scale(${scale})`,
                transformOrigin: "top left",
              }}
            >
              <LiveTempoWebScreen
                view={liveView}
                viewport="desktop"
                localFrame={localFrame}
                durationInFrames={durationInFrames}
                fps={fps}
                pulse={pulse}
                theme={theme}
                hideCheckInButton={hideCheckInButton}
              />
            </div>
          </div>
        ) : imageUrl ? (
          <Img src={imageUrl} style={{ width: "100%", height: "auto", display: "block" }} />
        ) : null}
      </div>
    );
  }

  const targetHeight = height ?? 790;
  const innerHeight = targetHeight - 16;
  const innerWidth = Math.round((innerHeight * 390) / 844);
  const mobileScale = innerWidth / 390;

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
          width: innerWidth,
          height: innerHeight,
          borderRadius: 32,
          overflow: "hidden",
          background: roles.surface,
          position: "relative",
        }}
      >
        {liveView ? (
          <div
            style={{
              width: 390,
              height: 844,
              transform: `scale(${mobileScale})`,
              transformOrigin: "top left",
            }}
          >
            <LiveTempoWebScreen
              view={liveView}
              viewport="mobile"
              localFrame={localFrame}
              durationInFrames={durationInFrames}
              fps={fps}
              pulse={pulse}
              theme={theme}
              hideCheckInButton={hideCheckInButton}
            />
          </div>
        ) : imageUrl ? (
          <Img
            src={imageUrl}
            style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }}
          />
        ) : null}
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
  const enterY = interpolate(enterProgress, [0, 1], [52, 0]);
  const beatLift = pulse * -5;
  const scale = interpolate(enterProgress, [0, 1], [0.86, 1]) + pulse * 0.014;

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

const ReelSceneLayer: React.FC<{
  scene: ResolvedReelScene;
  sceneIndex: number;
  totalScenes: number;
  globalFrame: number;
  fps: number;
  pulse: number;
}> = ({ scene, sceneIndex, totalScenes, globalFrame, fps, pulse }) => {
  const halfOverlap = TRANSITION_OVERLAP_FRAMES / 2;
  const localFrame = globalFrame - scene.startFrame;
  const isFirst = sceneIndex === 0;
  const isLast = sceneIndex === totalScenes - 1;

  // Mount only while visible (including overlap handoff windows)
  const visibleStart = isFirst ? 0 : scene.startFrame - halfOverlap - 2;
  const visibleEnd = isLast
    ? scene.startFrame + scene.durationInFrames + 2
    : scene.startFrame + scene.durationInFrames + halfOverlap + 2;

  if (globalFrame < visibleStart || globalFrame > visibleEnd) {
    return null;
  }

  const { roles, shapes, subjectPalette, dark, feel } = scene.theme;
  const motion = resolveMotionTokens(feel);

  // Overlapping spring entrance (starts halfOverlap frames before scene.startFrame for seamless handoff)
  const enterOffset = isFirst ? 0 : halfOverlap;
  const enterCopy = spring({
    frame: Math.max(0, localFrame + enterOffset),
    fps,
    config: motion.fastSpatial,
  });
  const enterStage = spring({
    frame: Math.max(0, localFrame + enterOffset - 3),
    fps,
    config: motion.slowSpatial,
  });

  // Overlapping spring exit handoff (glides & scales out smoothly as next scene springs in)
  const exitTrigger = scene.durationInFrames - halfOverlap;
  const exitProgress = isLast
    ? 0
    : spring({
        frame: Math.max(0, localFrame - exitTrigger),
        fps,
        config: motion.slowSpatial,
      });
  const exitClamped = Math.max(0, Math.min(1, exitProgress));

  const dir = sceneIndex % 2 === 0 ? 1 : -1;
  // Visual stage keeps full overlapping spatial handoff across the beat boundary
  const stageEnterOpacity = isFirst
    ? Math.min(1, enterCopy)
    : interpolate(localFrame, [-halfOverlap, 3], [0, 1], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      });
  const stageExitOpacity = isLast
    ? 1
    : interpolate(localFrame, [exitTrigger, scene.durationInFrames + halfOverlap], [1, 0], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      });
  const stageOpacity = Math.max(0, Math.min(1, stageEnterOpacity * stageExitOpacity));

  // Copy hands off cleanly right across the beat boundary so headlines never double-expose
  const copyEnterOpacity = isFirst
    ? Math.min(1, enterCopy)
    : interpolate(localFrame, [0, halfOverlap], [0, 1], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      });
  const copyExitOpacity = isLast
    ? 1
    : interpolate(localFrame, [exitTrigger, scene.durationInFrames - 1], [1, 0], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      });
  const copyOpacity = Math.max(0, Math.min(1, copyEnterOpacity * copyExitOpacity));

  // Spatial handoff choreography for copy
  const copyTranslateY =
    interpolate(enterCopy, [0, 1], [44, 0]) + interpolate(exitClamped, [0, 1], [0, -36]);
  const copyTranslateX =
    (isFirst ? 0 : interpolate(enterCopy, [0, 1], [dir * 48, 0])) +
    interpolate(exitClamped, [0, 1], [0, -dir * 54]);
  const copyScale =
    interpolate(enterCopy, [0, 1], [0.96, 1]) * interpolate(exitClamped, [0, 1], [1, 0.95]);

  // Spatial handoff choreography for visual stage (clean scaling, arc translation & gentle tilt)
  const stageTranslateX =
    (isFirst ? 0 : interpolate(enterStage, [0, 1], [dir * 185, 0])) +
    interpolate(exitClamped, [0, 1], [0, -dir * 195]);
  const stageTranslateY =
    interpolate(enterStage, [0, 1], [86, 0]) + interpolate(exitClamped, [0, 1], [0, -56]);
  const stageScale =
    interpolate(enterStage, [0, 1], [0.84, 1]) *
    interpolate(exitClamped, [0, 1], [1, 0.84]) *
    (1 + pulse * 0.01);
  const stageRotate =
    (isFirst ? 0 : interpolate(enterStage, [0, 1], [dir * 2.8, 0])) +
    interpolate(exitClamped, [0, 1], [0, -dir * 3]);

  const hasMorphCard = scene.morph === "now-checkin" || scene.morph === "meetup-rsvp";
  const hasLeftLayer = scene.layers.some(
    (l) => l.position === "top-left" || l.position === "bottom-left" || l.position === "center-left",
  );
  const hasRightLayer =
    hasMorphCard ||
    scene.layers.some(
      (l) =>
        l.position === "top-right" ||
        l.position === "bottom-right" ||
        l.position === "center-right",
    );
  const phoneOffsetX = hasMorphCard
    ? -145
    : hasRightLayer && !hasLeftLayer
      ? -100
      : hasLeftLayer && !hasRightLayer
        ? 100
        : 0;
  const phoneTilt = hasMorphCard ? -2.2 : 0;

  // Split scene independent parallax for desktop & phone
  const splitDesktopProgress = spring({
    frame: Math.max(0, localFrame + enterOffset - 2),
    fps,
    config: motion.spatial,
  });
  const splitPhoneProgress = spring({
    frame: Math.max(0, localFrame + enterOffset - 6),
    fps,
    config: motion.spatial,
  });

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        gap: 28,
        pointerEvents: "none",
      }}
    >
      {/* Headline & copy (sentence case, crisp non-overlapping handoff) */}
      <div
        style={{
          flex: "none",
          display: "flex",
          flexDirection: "column",
          gap: 15,
          opacity: copyOpacity,
          transform: `translate(${copyTranslateX}px, ${copyTranslateY}px) scale(${copyScale})`,
          transformOrigin: "left top",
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
            fontSize: scene.kind === "intro" || scene.kind === "outro" ? 72 : 62,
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
              fontSize: 28,
              lineHeight: 1.35,
              fontWeight: 400,
              color: roles.onSurfaceVariant,
              maxWidth: 880,
            }}
          >
            {scene.subtitle}
          </div>
        )}
      </div>

      {/* Visual stage: spatial scale/translate/rotate handoff + live morphing Tempo components */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          position: "relative",
          width: "100%",
          opacity: stageOpacity,
          transform: `translate(${stageTranslateX}px, ${stageTranslateY}px) scale(${stageScale}) rotate(${stageRotate}deg)`,
          transformOrigin: "center center",
        }}
      >
        {scene.kind === "split" &&
        (scene.liveView || scene.primaryImageUrl) &&
        (scene.secondaryLiveView || scene.secondaryImageUrl) ? (
          <div
            style={{
              position: "relative",
              width: "100%",
              height: "100%",
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-start",
              justifyContent: "flex-start",
              paddingTop: 22,
            }}
          >
            <div
              style={{
                width: "92%",
                transform: `translate(${interpolate(splitDesktopProgress, [0, 1], [-70, 0])}px, ${interpolate(splitDesktopProgress, [0, 1], [28, 0])}px) scale(${interpolate(splitDesktopProgress, [0, 1], [0.9, 1])})`,
              }}
            >
              <SceneDeviceFrame
                imageUrl={scene.primaryImageUrl}
                liveView={scene.liveView}
                frameType="desktop"
                theme={scene.theme}
                localFrame={Math.max(0, localFrame)}
                durationInFrames={scene.durationInFrames}
                fps={fps}
                pulse={pulse}
                hideCheckInButton={scene.hideCheckInButton}
                desktopWidth={836}
              />
            </div>

            {/* Live M3E tonal sync pill reusing real Tempo DevicesIcon */}
            <div
              style={{
                marginTop: 26,
                marginLeft: 8,
                display: "inline-flex",
                alignItems: "center",
                gap: 10,
                padding: "12px 22px",
                borderRadius: shapes.pill,
                background: roles.primaryContainer,
                color: roles.onPrimaryContainer,
                border: `1.5px solid ${roles.outlineVariant}`,
                fontSize: 20,
                fontWeight: 700,
                transform: `translateY(${interpolate(splitPhoneProgress, [0, 1], [32, 0])}px) scale(${1 + pulse * 0.03})`,
                opacity: splitPhoneProgress,
              }}
            >
              <DevicesIcon size={22} />
              <span>Instant sync · Desktop &amp; Phone</span>
            </div>

            <SceneDeviceFrame
              imageUrl={scene.secondaryImageUrl}
              liveView={scene.secondaryLiveView}
              frameType="phone"
              theme={scene.theme}
              localFrame={Math.max(0, localFrame)}
              durationInFrames={scene.durationInFrames}
              fps={fps}
              pulse={pulse}
              hideCheckInButton={scene.hideCheckInButton}
              height={530}
              style={{
                position: "absolute",
                right: 6,
                bottom: 14,
                zIndex: 3,
                transform: `translate(${interpolate(splitPhoneProgress, [0, 1], [80, 0])}px, ${interpolate(splitPhoneProgress, [0, 1], [64, 0])}px) rotate(${interpolate(splitPhoneProgress, [0, 1], [4, 0])}deg) scale(${interpolate(splitPhoneProgress, [0, 1], [0.88, 1])})`,
              }}
            />
          </div>
        ) : scene.liveView || scene.primaryImageUrl ? (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              height: "100%",
              transform: `translateX(${phoneOffsetX}px) rotate(${phoneTilt}deg)`,
            }}
          >
            <SceneDeviceFrame
              imageUrl={scene.primaryImageUrl}
              liveView={scene.liveView}
              frameType={scene.deviceFrame}
              theme={scene.theme}
              localFrame={Math.max(0, localFrame)}
              durationInFrames={scene.durationInFrames}
              fps={fps}
              pulse={pulse}
              hideCheckInButton={scene.hideCheckInButton}
              height={hasMorphCard ? 740 : 790}
              desktopWidth={900}
            />
          </div>
        ) : scene.widgetShowcase === "all-done" ? (
          <WidgetAllDoneShowcase
            localFrame={Math.max(0, localFrame + enterOffset)}
            fps={fps}
            pulse={pulse}
          />
        ) : scene.quote ? (
          <div
            style={{
              width: "100%",
              maxWidth: 820,
              padding: "44px 44px 40px",
              borderRadius: 36,
              background: roles.surfaceContainerHigh,
              border: `1.5px solid ${roles.outlineVariant}`,
              boxShadow: dark
                ? "0 32px 72px rgba(0, 0, 0, 0.52), 0 6px 20px rgba(0, 0, 0, 0.28)"
                : "0 24px 56px rgba(15, 24, 18, 0.18), 0 6px 18px rgba(15, 24, 18, 0.08)",
              display: "flex",
              flexDirection: "column",
              gap: 24,
              transform: `scale(${1 + pulse * 0.018})`,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
              <div
                style={{
                  width: 56,
                  height: 56,
                  borderRadius: 999,
                  background: roles.primaryContainer,
                  color: roles.onPrimaryContainer,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 24,
                  fontWeight: 800,
                }}
              >
                {scene.quote.author.replace(/^@/, "").slice(0, 1).toUpperCase()}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                <span style={{ fontSize: 24, fontWeight: 700, color: roles.onSurface }}>
                  {scene.quote.author}
                </span>
                {scene.quote.context ? (
                  <span style={{ fontSize: 18, fontWeight: 500, color: roles.onSurfaceVariant }}>
                    {scene.quote.context}
                  </span>
                ) : null}
              </div>
            </div>
            <div
              style={{
                fontSize: 48,
                lineHeight: 1.16,
                fontWeight: 700,
                letterSpacing: "-0.025em",
                color: roles.onSurface,
              }}
            >
              “{scene.quote.text}”
            </div>
          </div>
        ) : scene.cta ? (
          <div
            style={{
              width: "100%",
              maxWidth: 820,
              padding: "48px 44px",
              borderRadius: 40,
              background: roles.surfaceContainerHigh,
              border: `1.5px solid ${roles.outlineVariant}`,
              boxShadow: dark
                ? "0 32px 72px rgba(0, 0, 0, 0.52), 0 6px 20px rgba(0, 0, 0, 0.28)"
                : "0 24px 56px rgba(15, 24, 18, 0.18), 0 6px 18px rgba(15, 24, 18, 0.08)",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 30,
              textAlign: "center",
            }}
          >
            <svg width="164" height="164" viewBox="0 0 108 108" style={{ transform: `scale(${1 + pulse * 0.04})` }}>
              <path fill="#1A2E1A" d="M24 0h60q24 0 24 24v60q0 24-24 24H24Q0 108 0 84V24Q0 0 24 0Z" />
              <path fill="#B7F397" d="M35 30h4q5 0 5 5v38q0 5-5 5h-4q-5 0-5-5V35q0-5 5-5Z" />
              <path fill="#B7F397" d="M52 30h4q5 0 5 5v11q0 5-5 5h-4q-5 0-5-5V35q0-5 5-5Z" />
              <path fill="#B7F397" d="M69 30h4q5 0 5 5v24q0 5-5 5h-4q-5 0-5-5V35q0-5 5-5Z" />
              <path fill="#79B89D" d="M52 55h4q5 0 5 5v13q0 5-5 5h-4q-5 0-5-5V60q0-5 5-5Z" />
              <path fill="#79B89D" d="M69 68h4q5 0 5 5v0q0 5-5 5h-4q-5 0-5-5v0q0-5 5-5Z" />
            </svg>
            <div
              style={{
                padding: "16px 34px",
                borderRadius: shapes.pill,
                background: roles.primary,
                color: roles.onPrimary,
                fontSize: 34,
                fontWeight: 800,
                letterSpacing: "-0.02em",
              }}
            >
              {scene.cta.label}
            </div>
            {scene.cta.platforms && scene.cta.platforms.length > 0 ? (
              <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 12 }}>
                {scene.cta.platforms.map((platform) => (
                  <span
                    key={platform}
                    style={{
                      padding: "12px 24px",
                      borderRadius: shapes.pill,
                      background: roles.secondaryContainer,
                      color: roles.onSecondaryContainer,
                      fontSize: 22,
                      fontWeight: 600,
                    }}
                  >
                    {platform}
                  </span>
                ))}
              </div>
            ) : null}
          </div>
        ) : scene.layers.length === 0 && !hasMorphCard ? (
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

        {/* Live Tempo Component State Morphs */}
        {scene.morph === "now-checkin" && (
          <div
            style={{
              position: "absolute",
              right: -6,
              bottom: 66,
              zIndex: 6,
            }}
          >
            <MorphingNowCard
              localFrame={Math.max(0, localFrame)}
              durationInFrames={scene.durationInFrames}
              fps={fps}
              pulse={pulse}
              theme={scene.theme}
              width={530}
              hideCheckInButton={scene.hideCheckInButton}
            />
          </div>
        )}

        {scene.morph === "meetup-rsvp" && (
          <div
            style={{
              position: "absolute",
              right: -6,
              bottom: 64,
              zIndex: 6,
            }}
          >
            <MorphingMeetupCard
              localFrame={Math.max(0, localFrame)}
              durationInFrames={scene.durationInFrames}
              fps={fps}
              pulse={pulse}
              theme={scene.theme}
              width={500}
            />
          </div>
        )}

        {/* Live native Shared Frees card for Groups / Outro scenes */}
        {!hasMorphCard && scene.liveView === "groups" && (
          <div
            style={{
              position: "absolute",
              left: -6,
              bottom: 58,
              zIndex: 6,
            }}
          >
            <LiveSharedFreesCard
              localFrame={Math.max(0, localFrame)}
              durationInFrames={scene.durationInFrames}
              fps={fps}
              pulse={pulse}
              theme={scene.theme}
              width={440}
            />
          </div>
        )}

        {/* Floating component cutout layers (rendered only when not replaced by a live morph or native card) */}
        {!hasMorphCard &&
          scene.liveView !== "groups" &&
          scene.layers.map((layer, idx) => {
            const layerProgress = spring({
              frame: Math.max(0, localFrame + enterOffset - (7 + idx * 4)),
              fps,
              config: motion.spatial,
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
    </div>
  );
};

export const TempoReel: React.FC<TempoReelProps> = (props) => {
  const { fontUrl, audioUrl, beatGrid, scenes, brandHandle, version, safeMargins } = props;
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  if (scenes.length === 0) {
    return <AbsoluteFill style={{ backgroundColor: "#0f140d" }} />;
  }

  const stageState = computeContinuousStageState(frame, scenes, TRANSITION_OVERLAP_FRAMES);
  const fromScene = scenes[stageState.fromIndex];
  const toScene = scenes[stageState.toIndex];
  const activeScene = scenes[stageState.activeIndex];
  const stageRoles = lerpColorRoles(fromScene.theme.roles, toScene.theme.roles, stageState.blend);
  const stageShapes = activeScene.theme.shapes;
  const cssVars = colorRolesToCssVars(stageRoles);
  const pulse = beatPulseAtFrame(frame, beatGrid.bpm, fps);

  const bottomPadding = Math.max(safeMargins.vertical, 136);
  const topPadding = Math.max(safeMargins.vertical, 112);

  return (
    <AbsoluteFill
      style={{
        ...cssVars,
        fontFamily: '"Outfit", -apple-system, BlinkMacSystemFont, sans-serif',
        backgroundColor: stageRoles.surface,
        color: stageRoles.onSurface,
        padding: `${topPadding}px ${safeMargins.horizontal}px ${bottomPadding}px`,
        overflow: "hidden",
      }}
    >
      <style>{`@font-face {
        font-family: "Outfit";
        src: url("${fontUrl}") format("woff2");
        font-weight: 100 900;
        font-style: normal;
        font-display: block;
      }
      .tempo-avatar-stack {
        display: inline-flex;
        align-items: center;
      }
      .tempo-avatar-circle {
        width: 34px;
        height: 34px;
        border-radius: 999px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        font-size: 14px;
        font-weight: 800;
        color: #172116;
        border: 2px solid var(--md-sys-color-surface-container-high, #1e251d);
        margin-left: -8px;
      }
      .tempo-avatar-circle:first-child {
        margin-left: 0;
      }`}</style>

      {audioUrl ? <Audio src={audioUrl} /> : null}

      {/* Persistent M3 Expressive morphing SVG background shapes */}
      <PersistentMorphingBgShapes
        fromIndex={stageState.fromIndex}
        toIndex={stageState.toIndex}
        fromTheme={fromScene.theme}
        toTheme={toScene.theme}
        blend={stageState.blend}
        frame={frame}
        totalDuration={beatGrid.totalDurationInFrames}
        pulse={pulse}
      />

      {/* Persistent foreground chrome + continuous overlapping scene stage */}
      <div
        style={{
          position: "relative",
          zIndex: 1,
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          gap: 28,
        }}
      >
        {/* Persistent Top Progress Bar + Brand Pill (Oklab-interpolated across themes) */}
        <div style={{ flex: "none", display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ display: "flex", gap: 8 }}>
            {scenes.map((s, idx) => {
              const fillRatio =
                frame >= s.startFrame + s.durationInFrames
                  ? 1
                  : frame <= s.startFrame
                    ? 0
                    : (frame - s.startFrame) / Math.max(1, s.durationInFrames);
              return (
                <div
                  key={s.id}
                  style={{
                    flex: 1,
                    height: 6,
                    borderRadius: 999,
                    background: stageRoles.surfaceContainerHighest,
                    overflow: "hidden",
                  }}
                >
                  <div
                    style={{
                      width: `${fillRatio * 100}%`,
                      height: "100%",
                      borderRadius: 999,
                      background: stageRoles.primary,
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
                borderRadius: stageShapes.pill,
                background: stageRoles.surfaceContainerHigh,
                border: `1px solid ${stageRoles.outlineVariant}`,
                fontSize: 22,
                fontWeight: 600,
                color: stageRoles.onSurface,
              }}
            >
              <span
                style={{
                  width: 12,
                  height: 12,
                  borderRadius: 999,
                  background: stageRoles.primary,
                  transform: `scale(${1 + pulse * 0.28})`,
                }}
              />
              <span>Tempo{version ? ` ${version}` : ""}</span>
            </div>

            <div
              style={{
                padding: "9px 20px",
                borderRadius: stageShapes.pill,
                background: stageRoles.secondaryContainer,
                color: stageRoles.onSecondaryContainer,
                fontSize: 19,
                fontWeight: 600,
              }}
            >
              {brandHandle}
            </div>
          </div>
        </div>

        {/* Continuous Overlapping Scene Stage */}
        <div style={{ flex: 1, minHeight: 0, position: "relative", width: "100%" }}>
          {scenes.map((scene, idx) => (
            <ReelSceneLayer
              key={scene.id}
              scene={scene}
              sceneIndex={idx}
              totalScenes={scenes.length}
              globalFrame={frame}
              fps={fps}
              pulse={pulse}
            />
          ))}
        </div>

        {/* Persistent Bottom Tonal Footer Pill (Oklab-interpolated across themes) */}
        <div
          style={{
            flex: "none",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "14px 24px",
            borderRadius: stageShapes.pill,
            background: stageRoles.surfaceContainerLow,
            border: `1px solid ${stageRoles.outlineVariant}`,
            fontSize: 21,
            fontWeight: 500,
            color: stageRoles.onSurfaceVariant,
          }}
        >
          <span>{activeScene.badge ?? "Android · iOS · Tempo Web"}</span>
          <span
            style={{
              padding: "6px 18px",
              borderRadius: stageShapes.pill,
              background: stageRoles.tertiaryContainer,
              color: stageRoles.onTertiaryContainer,
              fontSize: 19,
              fontWeight: 600,
            }}
          >
            {formatPresetLabel(activeScene.theme.preset)}
          </span>
        </div>
      </div>
    </AbsoluteFill>
  );
};
