import React from "react";
import { AbsoluteFill, interpolate, Sequence, useCurrentFrame, useVideoConfig } from "remotion";
import {
  shapeTokens,
  TEMPO_FONT_FAMILY,
  useTempoFont,
  type ThemePreset,
} from "../design/tokens";
import { barToFrame, beatImpulse } from "../motion/beatGrid";
import { expressiveSpring } from "../motion/expressiveSpring";
import { useAnimatedThemeScheme, type ThemeMorphKeyframe } from "../motion/ThemeMorph";
import { BeatGridOverlay } from "../components/BeatGridOverlay";
import { DeviceFrame } from "../components/DeviceFrame";
import { ExpressiveBackdrop } from "../components/ExpressiveBackdrop";
import { KineticCaption } from "../components/KineticCaption";
import { OptionalAudioTrack } from "../components/OptionalAudioTrack";
import { TimetableCardReveal } from "../components/TimetableCardReveal";
import type { ReleaseReelProps } from "../schemas/campaign";

/**
 * 9:16 (1080x1920) Release Reel composition (supports 30fps and 60fps).
 * Beat-paced across 4 scenes:
 *   Scene 1 (Bars 0-1): Kinetic Outfit intro + expressive timetable card reveal
 *   Scene 2 (Bars 1-3): Dual-platform Android / iOS / PC device showcase with theme morph
 *   Scene 3 (Bars 3-4.5): Multi-preset theme morph + Glance Widget 2.0 & social highlight
 *   Scene 4 (Bars 4.5-6): Outro CTA with tempo.xdan.cc & @axis.eco
 */
export const ReleaseReel: React.FC<ReleaseReelProps> = (props) => {
  useTempoFont();

  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const shapes = shapeTokens(props.feel);

  const scene1Start = 0;
  const scene2Start = Math.min(barToFrame(1, props.bpm, fps), Math.round(durationInFrames * 0.25));
  const scene3Start = Math.min(barToFrame(3, props.bpm, fps), Math.round(durationInFrames * 0.62));
  const scene4Start = Math.min(barToFrame(4.5, props.bpm, fps), Math.round(durationInFrames * 0.82));

  const presets: ThemePreset[] =
    props.morphPresets.length >= 2
      ? props.morphPresets
      : [props.primaryPreset, "OCEAN", "VIOLET", "AMBER"];

  const themeKeyframes: ThemeMorphKeyframe[] = [
    { frame: 0, preset: props.primaryPreset, dark: props.dark },
    {
      frame: scene2Start,
      preset: props.deviceSlides[0]?.preset ?? presets[1 % presets.length],
      dark: props.deviceSlides[0]?.dark ?? props.dark,
    },
    {
      frame: Math.round((scene2Start + scene3Start) / 2),
      preset: props.deviceSlides[1]?.preset ?? presets[2 % presets.length],
      dark: props.deviceSlides[1]?.dark ?? props.dark,
    },
    { frame: scene3Start, preset: presets[2 % presets.length], dark: props.dark },
    { frame: scene4Start, preset: props.primaryPreset, dark: props.dark },
  ];

  const { scheme, activePreset } = useAnimatedThemeScheme(frame, fps, themeKeyframes);
  const pulse = beatImpulse(frame, { bpm: props.bpm, fps }, { everyNBeats: 2, feel: props.feel });

  const slide1 = props.deviceSlides[0];
  const slide2 = props.deviceSlides[1] ?? props.deviceSlides[0];
  const scene2Mid = Math.round((scene2Start + scene3Start) / 2);

  return (
    <ExpressiveBackdrop scheme={scheme} bpm={props.bpm}>
      <OptionalAudioTrack audio={props.audio} />
      <BeatGridOverlay visible={props.showBeatGrid} bpm={props.bpm} scheme={scheme} />

      {/* Top persistent brand bar */}
      <div
        style={{
          position: "absolute",
          top: 64,
          left: 64,
          right: 64,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          zIndex: 10,
          fontFamily: TEMPO_FONT_FAMILY,
        }}
      >
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 14,
            padding: "12px 22px",
            borderRadius: shapes.pill,
            backgroundColor: `${scheme.surfaceContainerHigh}E6`,
            border: `1.5px solid ${scheme.outlineVariant}`,
          }}
        >
          <span
            style={{
              width: 14,
              height: 14,
              borderRadius: 999,
              backgroundColor: scheme.primary,
              transform: `scale(${1 + pulse * 0.25})`,
            }}
          />
          <span style={{ fontSize: 26, fontWeight: 800, color: scheme.onSurface }}>
            Tempo
          </span>
          <span style={{ fontSize: 22, fontWeight: 600, color: scheme.primary }}>
            {props.version}
          </span>
        </div>

        <div
          style={{
            padding: "10px 20px",
            borderRadius: shapes.pill,
            backgroundColor: `${scheme.surfaceContainer}D9`,
            color: scheme.onSurfaceVariant,
            fontSize: 22,
            fontWeight: 600,
          }}
        >
          {activePreset}
        </div>
      </div>

      {/* Scene 1: Kinetic Hook + Expressive Timetable Card Reveal */}
      <Sequence from={scene1Start} durationInFrames={Math.max(1, scene2Start - scene1Start)}>
        <AbsoluteFill
          style={{
            padding: "190px 72px 220px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <KineticCaption
            eyebrow={props.tagline}
            headline={props.heroHeadline}
            subtitle={props.heroSubtitle}
            scheme={scheme}
            feel={props.feel}
            bpm={props.bpm}
            headlineSize={88}
            subtitleSize={34}
          />
          <div style={{ width: "100%", marginTop: 40 }}>
            <TimetableCardReveal
              cards={props.timetableCards}
              scheme={scheme}
              feel={props.feel}
              bpm={props.bpm}
              startFrame={Math.round(fps * 0.25)}
            />
          </div>
        </AbsoluteFill>
      </Sequence>

      {/* Scene 2A: First Device Showcase (e.g. Android or iOS) */}
      {slide1 ? (
        <Sequence from={scene2Start} durationInFrames={Math.max(1, scene2Mid - scene2Start)}>
          <AbsoluteFill
            style={{
              padding: "180px 64px 200px",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <KineticCaption
              eyebrow={slide1.eyebrow}
              headline={slide1.headline}
              subtitle={slide1.body}
              scheme={scheme}
              feel={props.feel}
              bpm={props.bpm}
              headlineSize={70}
              subtitleSize={30}
            />
            <DeviceFrame
              device={slide1.device}
              scheme={scheme}
              capturePath={slide1.capturePath}
              fallbackTitle={slide1.fallbackTitle ?? slide1.headline}
              fallbackSubtitle={slide1.fallbackSubtitle ?? slide1.body}
              feel={props.feel}
              bpm={props.bpm}
              width={slide1.device === "pc" ? 920 : 490}
              height={slide1.device === "pc" ? 600 : 960}
              tiltDeg={-1.5}
            />
          </AbsoluteFill>
        </Sequence>
      ) : null}

      {/* Scene 2B: Second Device Showcase (e.g. Tempo Web PC / iOS) */}
      {slide2 ? (
        <Sequence from={scene2Mid} durationInFrames={Math.max(1, scene3Start - scene2Mid)}>
          <AbsoluteFill
            style={{
              padding: "180px 64px 200px",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <KineticCaption
              eyebrow={slide2.eyebrow}
              headline={slide2.headline}
              subtitle={slide2.body}
              scheme={scheme}
              feel={props.feel}
              bpm={props.bpm}
              headlineSize={70}
              subtitleSize={30}
            />
            <DeviceFrame
              device={slide2.device}
              scheme={scheme}
              capturePath={slide2.capturePath}
              fallbackTitle={slide2.fallbackTitle ?? slide2.headline}
              fallbackSubtitle={slide2.fallbackSubtitle ?? slide2.body}
              feel={props.feel}
              bpm={props.bpm}
              width={slide2.device === "pc" ? 920 : 490}
              height={slide2.device === "pc" ? 600 : 960}
              tiltDeg={1.5}
            />
          </AbsoluteFill>
        </Sequence>
      ) : null}

      {/* Scene 3: Theme Palette Morph + Glance Widget 2.0 Showcase */}
      <Sequence from={scene3Start} durationInFrames={Math.max(1, scene4Start - scene3Start)}>
        <AbsoluteFill
          style={{
            padding: "180px 72px 220px",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <KineticCaption
            eyebrow="Material 3 Expressive"
            headline="Six palettes. Glance Widget 2.0."
            subtitle="Outfit typography, tabular countdowns, and spring motion synced across Android and Web."
            scheme={scheme}
            feel={props.feel}
            bpm={props.bpm}
            headlineSize={70}
            subtitleSize={30}
          />

          <div
            style={{
              display: "flex",
              gap: 18,
              justifyContent: "center",
              flexWrap: "wrap",
              width: "100%",
            }}
          >
            {presets.map((presetName, idx) => {
              const s = expressiveSpring({
                frame: frame - scene3Start,
                fps,
                delay: idx * Math.round(fps * 0.07),
                token: "fastSpatial",
                feel: props.feel,
              });
              const isCurrent = presetName === activePreset;
              return (
                <div
                  key={presetName}
                  style={{
                    padding: "14px 26px",
                    borderRadius: shapes.pill,
                    backgroundColor: isCurrent ? scheme.primary : scheme.surfaceContainerHigh,
                    color: isCurrent ? scheme.onPrimary : scheme.onSurface,
                    border: `2px solid ${isCurrent ? scheme.primary : scheme.outlineVariant}`,
                    fontSize: 24,
                    fontWeight: 700,
                    transform: `scale(${interpolate(s, [0, 1], [0.8, 1])})`,
                    opacity: interpolate(s, [0, 0.7], [0, 1], {
                      extrapolateLeft: "clamp",
                      extrapolateRight: "clamp",
                    }),
                  }}
                >
                  {presetName}
                </div>
              );
            })}
          </div>

          <DeviceFrame
            device="android"
            scheme={scheme}
            capturePath={props.widgetCapturePath}
            fallbackTitle="Glance Widget 2.0"
            fallbackSubtitle="Compact, Square, Wide & Expanded with live tabular countdowns"
            feel={props.feel}
            bpm={props.bpm}
            width={500}
            height={680}
          />
        </AbsoluteFill>
      </Sequence>

      {/* Scene 4: Outro CTA */}
      <Sequence from={scene4Start} durationInFrames={Math.max(1, durationInFrames - scene4Start)}>
        <AbsoluteFill
          style={{
            padding: "220px 80px 260px",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 44,
          }}
        >
          <KineticCaption
            eyebrow={`Tempo ${props.version}`}
            headline={props.ctaHeadline}
            subtitle="Android APK on GitHub · iOS & PC in any browser"
            scheme={scheme}
            feel={props.feel}
            bpm={props.bpm}
            headlineSize={92}
            subtitleSize={34}
          />

          <div
            style={{
              padding: "24px 48px",
              borderRadius: shapes.pill,
              backgroundColor: scheme.primary,
              color: scheme.onPrimary,
              fontSize: 40,
              fontWeight: 800,
              letterSpacing: "-0.01em",
              boxShadow: "0 20px 50px rgba(0,0,0,0.35)",
              transform: `scale(${1 + pulse * 0.035})`,
            }}
          >
            {props.ctaUrl}
          </div>

          <div
            style={{
              fontSize: 28,
              fontWeight: 600,
              color: scheme.onSurfaceVariant,
            }}
          >
            Follow {props.handle}
          </div>
        </AbsoluteFill>
      </Sequence>
    </ExpressiveBackdrop>
  );
};
