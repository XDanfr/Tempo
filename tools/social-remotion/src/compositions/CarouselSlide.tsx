import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import {
  presetColorScheme,
  shapeTokens,
  SUBJECT_COLOURS,
  argbToHex,
  subjectForeground,
  TEMPO_FONT_FAMILY,
  THEME_PRESETS,
  useTempoFont,
} from "../design/tokens";
import { DeviceFrame } from "../components/DeviceFrame";
import { ExpressiveBackdrop } from "../components/ExpressiveBackdrop";
import type { CarouselDeckProps } from "../schemas/campaign";

/**
 * 4:5 (1080x1350) Instagram Carousel Still Deck.
 * Each frame index `0 .. slides.length - 1` maps directly to a carousel slide
 * so creators can scrub slides in Remotion Studio and export crisp PNGs via
 * `remotion still CarouselSlide out/slide-1.png --frame=0`.
 */
export const CarouselSlide: React.FC<CarouselDeckProps> = ({
  version,
  handle,
  ctaUrl,
  feel,
  slides,
}) => {
  useTempoFont();

  const frame = useCurrentFrame();
  const slideIndex = Math.max(0, Math.min(slides.length - 1, frame));
  const slide = slides[slideIndex];
  const scheme = presetColorScheme(slide.preset, slide.dark);
  const shapes = shapeTokens(feel);

  return (
    <ExpressiveBackdrop scheme={scheme} bpm={96}>
      <AbsoluteFill
        style={{
          padding: "56px 64px 56px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          fontFamily: TEMPO_FONT_FAMILY,
        }}
      >
        {/* Top bar */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 12,
              padding: "10px 22px",
              borderRadius: shapes.pill,
              backgroundColor: scheme.primaryContainer,
              color: scheme.onPrimaryContainer,
              fontSize: 22,
              fontWeight: 700,
              letterSpacing: "0.04em",
              textTransform: "uppercase",
            }}
          >
            <span
              style={{
                width: 10,
                height: 10,
                borderRadius: 999,
                backgroundColor: scheme.primary,
              }}
            />
            {slide.eyebrow}
          </div>

          <div
            style={{
              fontSize: 22,
              fontWeight: 700,
              color: scheme.onSurfaceVariant,
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {String(slideIndex + 1).padStart(2, "0")} / {String(slides.length).padStart(2, "0")}
          </div>
        </div>

        {/* Center content by layout */}
        {slide.layout === "cover" ? (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 32,
              alignItems: "flex-start",
              marginTop: 16,
            }}
          >
            <div
              style={{
                fontSize: 92,
                fontWeight: 800,
                lineHeight: 1.02,
                letterSpacing: "-0.035em",
                color: scheme.onSurface,
              }}
            >
              {slide.headline}
            </div>
            <div
              style={{
                fontSize: 34,
                fontWeight: 500,
                lineHeight: 1.38,
                color: scheme.onSurfaceVariant,
                maxWidth: 880,
              }}
            >
              {slide.body}
            </div>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: 14,
                marginTop: 10,
              }}
            >
              {(slide.bullets ?? ["Android & Tempo Web", "Glance Widget 2.0", "E2EE Chat & Pins"]).map(
                (bullet, idx) => {
                  const col = SUBJECT_COLOURS[idx % SUBJECT_COLOURS.length];
                  return (
                    <div
                      key={bullet}
                      style={{
                        padding: "14px 24px",
                        borderRadius: shapes.pill,
                        backgroundColor: argbToHex(col.argb),
                        color: subjectForeground(col.argb),
                        fontSize: 24,
                        fontWeight: 700,
                      }}
                    >
                      {bullet}
                    </div>
                  );
                },
              )}
            </div>
          </div>
        ) : null}

        {slide.layout === "device" ? (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 28,
            }}
          >
            <div style={{ textAlign: "center", maxWidth: 880 }}>
              <div
                style={{
                  fontSize: 64,
                  fontWeight: 800,
                  lineHeight: 1.06,
                  letterSpacing: "-0.03em",
                  color: scheme.onSurface,
                }}
              >
                {slide.headline}
              </div>
              <div
                style={{
                  marginTop: 14,
                  fontSize: 28,
                  fontWeight: 500,
                  color: scheme.onSurfaceVariant,
                  lineHeight: 1.35,
                }}
              >
                {slide.body}
              </div>
            </div>

            <DeviceFrame
              device={slide.device ?? "android"}
              scheme={scheme}
              capturePath={slide.capturePath}
              fallbackTitle={slide.headline}
              fallbackSubtitle={slide.body}
              feel={feel}
              animate={false}
              width={slide.device === "pc" ? 880 : 410}
              height={slide.device === "pc" ? 560 : 760}
            />
          </div>
        ) : null}

        {slide.layout === "palette" ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 30 }}>
            <div>
              <div
                style={{
                  fontSize: 68,
                  fontWeight: 800,
                  lineHeight: 1.06,
                  letterSpacing: "-0.03em",
                  color: scheme.onSurface,
                }}
              >
                {slide.headline}
              </div>
              <div
                style={{
                  marginTop: 14,
                  fontSize: 28,
                  color: scheme.onSurfaceVariant,
                  lineHeight: 1.38,
                }}
              >
                {slide.body}
              </div>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: 20,
              }}
            >
              {THEME_PRESETS.map((preset) => {
                const s = presetColorScheme(preset, slide.dark);
                return (
                  <div
                    key={preset}
                    style={{
                      padding: "26px 28px",
                      borderRadius: shapes.lg,
                      backgroundColor: s.surfaceContainerHigh,
                      border: `2px solid ${s.outlineVariant}`,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 30, fontWeight: 800, color: s.onSurface }}>
                        {preset}
                      </div>
                      <div style={{ fontSize: 20, color: s.onSurfaceVariant, marginTop: 4 }}>
                        {s.primary}
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 10 }}>
                      <span
                        style={{
                          width: 40,
                          height: 40,
                          borderRadius: 999,
                          backgroundColor: s.primary,
                        }}
                      />
                      <span
                        style={{
                          width: 40,
                          height: 40,
                          borderRadius: 999,
                          backgroundColor: s.tertiary,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}

        {slide.layout === "widget" ? (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 32,
            }}
          >
            <div style={{ textAlign: "center", maxWidth: 880 }}>
              <div
                style={{
                  fontSize: 66,
                  fontWeight: 800,
                  lineHeight: 1.06,
                  letterSpacing: "-0.03em",
                  color: scheme.onSurface,
                }}
              >
                {slide.headline}
              </div>
              <div
                style={{
                  marginTop: 14,
                  fontSize: 28,
                  color: scheme.onSurfaceVariant,
                  lineHeight: 1.35,
                }}
              >
                {slide.body}
              </div>
            </div>

            <DeviceFrame
              device="android"
              scheme={scheme}
              capturePath={slide.capturePath}
              fallbackTitle="Glance Widget 2.0"
              fallbackSubtitle="Compact · Square · Wide · Expanded"
              feel={feel}
              animate={false}
              width={520}
              height={680}
            />
          </div>
        ) : null}

        {slide.layout === "cta" ? (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              textAlign: "center",
              gap: 34,
            }}
          >
            <div
              style={{
                fontSize: 88,
                fontWeight: 800,
                lineHeight: 1.04,
                letterSpacing: "-0.035em",
                color: scheme.onSurface,
              }}
            >
              {slide.headline}
            </div>
            <div
              style={{
                fontSize: 32,
                color: scheme.onSurfaceVariant,
                maxWidth: 820,
                lineHeight: 1.4,
              }}
            >
              {slide.body}
            </div>
            <div
              style={{
                padding: "24px 52px",
                borderRadius: shapes.pill,
                backgroundColor: scheme.primary,
                color: scheme.onPrimary,
                fontSize: 40,
                fontWeight: 800,
                boxShadow: "0 18px 46px rgba(0,0,0,0.3)",
              }}
            >
              {ctaUrl}
            </div>
          </div>
        ) : null}

        {/* Footer */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            paddingTop: 20,
            borderTop: `1.5px solid ${scheme.outlineVariant}`,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <span style={{ fontSize: 26, fontWeight: 800, color: scheme.onSurface }}>Tempo</span>
            <span style={{ fontSize: 22, fontWeight: 600, color: scheme.primary }}>{version}</span>
          </div>
          <div style={{ fontSize: 24, fontWeight: 600, color: scheme.onSurfaceVariant }}>
            {ctaUrl} · {handle}
          </div>
        </div>
      </AbsoluteFill>
    </ExpressiveBackdrop>
  );
};
