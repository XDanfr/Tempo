import React from "react";
import { AbsoluteFill, interpolate, Sequence, useCurrentFrame, useVideoConfig } from "remotion";
import { shapeTokens, TEMPO_FONT_FAMILY, useTempoFont } from "../design/tokens";
import { barToFrame, beatImpulse } from "../motion/beatGrid";
import { expressiveSpring } from "../motion/expressiveSpring";
import { useAnimatedThemeScheme } from "../motion/ThemeMorph";
import { BeatGridOverlay } from "../components/BeatGridOverlay";
import { DeviceFrame } from "../components/DeviceFrame";
import { ExpressiveBackdrop } from "../components/ExpressiveBackdrop";
import { KineticCaption } from "../components/KineticCaption";
import { OptionalAudioTrack } from "../components/OptionalAudioTrack";
import { TimetableCardReveal } from "../components/TimetableCardReveal";
import type { FeatureSpotlightProps } from "../schemas/campaign";

/**
 * 9:16 (1080x1920) Feature Spotlight Reel (supports 30fps and 60fps).
 * Highlights a single flagship feature across Android & Web with spring-animated
 * feature bullets and an animated theme-preset morph.
 */
export const FeatureSpotlightReel: React.FC<FeatureSpotlightProps> = (props) => {
  useTempoFont();

  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const shapes = shapeTokens(props.feel);

  const split1 = Math.min(barToFrame(1.5, props.bpm, fps), Math.round(durationInFrames * 0.35));
  const split2 = Math.min(barToFrame(3, props.bpm, fps), Math.round(durationInFrames * 0.72));

  const { scheme } = useAnimatedThemeScheme(frame, fps, [
    { frame: 0, preset: props.preset, dark: props.dark },
    { frame: split1, preset: props.secondaryPreset, dark: props.dark },
    { frame: split2, preset: props.preset, dark: props.dark },
  ]);

  const pulse = beatImpulse(frame, { bpm: props.bpm, fps }, { everyNBeats: 2, feel: props.feel });

  return (
    <ExpressiveBackdrop scheme={scheme} bpm={props.bpm}>
      <OptionalAudioTrack audio={props.audio} />
      <BeatGridOverlay visible={props.showBeatGrid} bpm={props.bpm} scheme={scheme} />

      {/* Scene 1: Feature Hook + Primary Device */}
      <Sequence from={0} durationInFrames={Math.max(1, split1)}>
        <AbsoluteFill
          style={{
            padding: "140px 68px 200px",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <KineticCaption
            eyebrow={props.badge}
            headline={props.headline}
            subtitle={props.subheadline}
            scheme={scheme}
            feel={props.feel}
            bpm={props.bpm}
            headlineSize={74}
            subtitleSize={30}
          />

          <DeviceFrame
            device={props.primaryDevice}
            scheme={scheme}
            capturePath={props.primaryCapturePath}
            fallbackTitle={props.headline}
            fallbackSubtitle={props.subheadline}
            feel={props.feel}
            bpm={props.bpm}
            width={props.primaryDevice === "pc" ? 900 : 480}
            height={props.primaryDevice === "pc" ? 590 : 940}
          />
        </AbsoluteFill>
      </Sequence>

      {/* Scene 2: Feature Highlights + Timetable Card Stack */}
      <Sequence from={split1} durationInFrames={Math.max(1, split2 - split1)}>
        <AbsoluteFill
          style={{
            padding: "160px 72px 220px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            alignItems: "center",
            fontFamily: TEMPO_FONT_FAMILY,
          }}
        >
          <KineticCaption
            eyebrow="Built for real days"
            headline="Fast, private, end-to-end encrypted."
            scheme={scheme}
            feel={props.feel}
            bpm={props.bpm}
            headlineSize={68}
          />

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 18,
              width: "100%",
            }}
          >
            {props.highlights.map((item, idx) => {
              const s = expressiveSpring({
                frame: frame - split1,
                fps,
                delay: idx * Math.round(fps * 0.1),
                token: "spatial",
                feel: props.feel,
              });
              return (
                <div
                  key={item}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 20,
                    padding: "22px 28px",
                    borderRadius: shapes.lg,
                    backgroundColor: scheme.surfaceContainerHigh,
                    border: `2px solid ${scheme.outlineVariant}`,
                    fontSize: 28,
                    fontWeight: 700,
                    color: scheme.onSurface,
                    opacity: interpolate(s, [0, 0.7], [0, 1], {
                      extrapolateLeft: "clamp",
                      extrapolateRight: "clamp",
                    }),
                    transform: `translateX(${interpolate(s, [0, 1], [-48, 0])}px)`,
                  }}
                >
                  <span
                    style={{
                      width: 14,
                      height: 14,
                      borderRadius: 999,
                      backgroundColor: scheme.primary,
                      flexShrink: 0,
                    }}
                  />
                  {item}
                </div>
              );
            })}
          </div>

          <TimetableCardReveal
            cards={props.timetableCards.slice(0, 2)}
            scheme={scheme}
            feel={props.feel}
            bpm={props.bpm}
            startFrame={Math.round(fps * 0.2)}
            compact
          />
        </AbsoluteFill>
      </Sequence>

      {/* Scene 3: Secondary Platform + CTA */}
      <Sequence from={split2} durationInFrames={Math.max(1, durationInFrames - split2)}>
        <AbsoluteFill
          style={{
            padding: "160px 64px 220px",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <KineticCaption
            eyebrow="Android · iOS · PC"
            headline="Open Tempo anywhere."
            scheme={scheme}
            feel={props.feel}
            bpm={props.bpm}
            headlineSize={78}
          />

          <DeviceFrame
            device={props.secondaryDevice}
            scheme={scheme}
            capturePath={props.secondaryCapturePath}
            fallbackTitle="Tempo Web"
            fallbackSubtitle="Offline-first PWA on iOS & PC"
            feel={props.feel}
            bpm={props.bpm}
            width={props.secondaryDevice === "pc" ? 920 : 460}
            height={props.secondaryDevice === "pc" ? 580 : 840}
          />

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 24,
            }}
          >
            <div
              style={{
                padding: "20px 42px",
                borderRadius: shapes.pill,
                backgroundColor: scheme.primary,
                color: scheme.onPrimary,
                fontSize: 34,
                fontWeight: 800,
                transform: `scale(${1 + pulse * 0.03})`,
              }}
            >
              {props.ctaUrl}
            </div>
            <span style={{ fontSize: 26, fontWeight: 600, color: scheme.onSurfaceVariant }}>
              {props.handle}
            </span>
          </div>
        </AbsoluteFill>
      </Sequence>
    </ExpressiveBackdrop>
  );
};
