import React from "react";
import { interpolate, spring } from "remotion";
import { lerpHexColor, resolveMotionTokens } from "../motionTokens";
import {
  resolveStudioTheme,
  type StudioThemeMode,
  type StudioThemePreset,
} from "../themeTokens";

interface TerminalWidgetPalette {
  outerSurface: string;
  heroContainer: string;
  onHeroContainer: string;
  heroSubtleInk: string;
  pillChipFill: string;
  countdownContainer: string;
  onCountdownContainer: string;
  accentInk: string;
  footerInk: string;
  footerSubtleInk: string;
  outlineVariant: string;
  dark: boolean;
}

/**
 * Mirrors WidgetPalette.kt (`resolveWidgetPalette(..., isTerminal = true)`)
 * using Tempo's official M3E preset color schemes from web/src/design/theme.ts.
 */
function resolveTerminalWidgetPalette(
  preset: StudioThemePreset,
  mode: StudioThemeMode,
): TerminalWidgetPalette {
  const theme = resolveStudioTheme(preset, mode, "EXPRESSIVE");
  const { roles, dark } = theme;
  const heroContainer = roles.surfaceContainerHigh;
  const onHeroContainer = roles.onSurface;
  return {
    outerSurface: roles.surfaceContainer,
    heroContainer,
    onHeroContainer,
    heroSubtleInk: lerpHexColor(onHeroContainer, heroContainer, 0.18),
    pillChipFill: lerpHexColor(heroContainer, onHeroContainer, 0.12),
    countdownContainer: roles.secondaryContainer,
    onCountdownContainer: roles.onSecondaryContainer,
    accentInk: roles.primary,
    footerInk: roles.onSurface,
    footerSubtleInk: roles.onSurfaceVariant,
    outlineVariant: roles.outlineVariant,
    dark,
  };
}

/**
 * Generates the Material 3 Expressive 9-sided cookie SVG path matching
 * `MaterialShapes.Cookie9Sided` in WidgetGraphics.kt.
 */
function buildCookie9SidedPath(samples = 180): string {
  const parts: string[] = new Array(samples + 1);
  for (let i = 0; i < samples; i++) {
    const theta = (i / samples) * Math.PI * 2;
    const r = 43.2 + 4.8 * Math.cos(9 * theta - Math.PI / 2);
    const x = 50 + r * Math.cos(theta);
    const y = 50 + r * Math.sin(theta);
    parts[i] = `${i === 0 ? "M" : "L"}${x.toFixed(2)},${y.toFixed(2)}`;
  }
  parts[samples] = "Z";
  return parts.join(" ");
}

const COOKIE_9_SIDED_PATH = buildCookie9SidedPath();

/** Material Symbols Outlined Check matching `Icons.Outlined.Check` in WidgetGraphics.kt. */
const CheckVectorIcon: React.FC<{ size: number; color: string }> = ({ size, color }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0 }}>
    <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" fill={color} />
  </svg>
);

const Cookie9SidedCheckBadge: React.FC<{
  size: number;
  fill: string;
  ink: string;
  pulse: number;
}> = ({ size, fill, ink, pulse }) => (
  <div
    style={{
      position: "relative",
      width: size,
      height: size,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      transform: `scale(${1 + pulse * 0.04})`,
      flexShrink: 0,
    }}
  >
    <svg width={size} height={size} viewBox="0 0 100 100" style={{ position: "absolute", inset: 0 }}>
      <path d={COOKIE_9_SIDED_PATH} fill={fill} />
    </svg>
    <div style={{ position: "relative", zIndex: 1, display: "flex" }}>
      <CheckVectorIcon size={Math.round(size * 0.42)} color={ink} />
    </div>
  </div>
);

/**
 * Wide 4×2 terminal widget matching `WideWidget` + `HeroRow` in GlanceWidgetRenderer.kt:
 * OUTER_SHELL (28dp) -> 8dp inset -> TILE_SINGLE (20dp) with circular check badge,
 * statusLabel, bold title, and subtitle.
 */
const WideAllDoneCard: React.FC<{
  preset: StudioThemePreset;
  mode: StudioThemeMode;
  statusLabel: string;
  title: string;
  subtitle: string;
  enterProgress: number;
}> = ({ preset, mode, statusLabel, title, subtitle, enterProgress }) => {
  const p = resolveTerminalWidgetPalette(preset, mode);
  const shadow = p.dark
    ? "0 20px 44px rgba(0, 0, 0, 0.44), 0 4px 12px rgba(0, 0, 0, 0.28)"
    : "0 18px 40px rgba(10, 20, 12, 0.24), 0 4px 12px rgba(10, 20, 12, 0.12)";

  return (
    <div
      style={{
        width: "100%",
        borderRadius: 34,
        padding: 10,
        background: p.outerSurface,
        border: `1.5px solid ${p.dark ? "rgba(255, 255, 255, 0.08)" : "rgba(20, 29, 20, 0.08)"}`,
        boxShadow: shadow,
        opacity: enterProgress,
        transform: `translateY(${interpolate(enterProgress, [0, 1], [28, 0])}px) scale(${interpolate(enterProgress, [0, 1], [0.95, 1])})`,
      }}
    >
      <div
        style={{
          borderRadius: 24,
          background: p.heroContainer,
          padding: "20px 24px",
          display: "flex",
          flexDirection: "column",
          gap: 10,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <div
            style={{
              width: 54,
              height: 54,
              borderRadius: 999,
              background: p.pillChipFill,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <CheckVectorIcon size={26} color={p.onHeroContainer} />
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
            <span
              style={{
                fontSize: 16,
                fontWeight: 700,
                lineHeight: 1.2,
                color: p.heroSubtleInk,
              }}
            >
              {statusLabel}
            </span>
            <span
              style={{
                fontSize: 28,
                fontWeight: 700,
                lineHeight: 1.12,
                letterSpacing: "-0.02em",
                color: p.onHeroContainer,
              }}
            >
              {title}
            </span>
          </div>
        </div>
        <div
          style={{
            fontSize: 18,
            fontWeight: 500,
            lineHeight: 1.3,
            color: p.heroSubtleInk,
          }}
        >
          {subtitle}
        </div>
      </div>
    </div>
  );
};

/**
 * Square 2×2 terminal widget matching `SquareWidget` (`countdown == null`) in GlanceWidgetRenderer.kt:
 * OUTER_SHELL (28dp), centered statusLabel (`accentInk`), bold title (`footerInk`),
 * 9-sided Cookie badge (`secondaryContainer` + `Icons.Outlined.Check`), and centered subtitle.
 */
const SquareAllDoneCard: React.FC<{
  preset: StudioThemePreset;
  mode: StudioThemeMode;
  statusLabel: string;
  title: string;
  subtitle: string;
  enterProgress: number;
  pulse: number;
}> = ({ preset, mode, statusLabel, title, subtitle, enterProgress, pulse }) => {
  const p = resolveTerminalWidgetPalette(preset, mode);
  const shadow = p.dark
    ? "0 20px 44px rgba(0, 0, 0, 0.44), 0 4px 12px rgba(0, 0, 0, 0.28)"
    : "0 18px 40px rgba(10, 20, 12, 0.24), 0 4px 12px rgba(10, 20, 12, 0.12)";

  return (
    <div
      style={{
        flex: 1,
        borderRadius: 34,
        padding: "24px 22px",
        background: p.outerSurface,
        border: `1.5px solid ${p.dark ? "rgba(255, 255, 255, 0.08)" : "rgba(20, 29, 20, 0.08)"}`,
        boxShadow: shadow,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        textAlign: "center",
        gap: 10,
        minHeight: 274,
        opacity: enterProgress,
        transform: `translateY(${interpolate(enterProgress, [0, 1], [32, 0])}px) scale(${interpolate(enterProgress, [0, 1], [0.94, 1])})`,
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 3 }}>
        <span
          style={{
            fontSize: 16,
            fontWeight: 700,
            lineHeight: 1.2,
            color: p.accentInk,
          }}
        >
          {statusLabel}
        </span>
        <span
          style={{
            fontSize: 25,
            fontWeight: 700,
            lineHeight: 1.14,
            letterSpacing: "-0.02em",
            color: p.footerInk,
          }}
        >
          {title}
        </span>
      </div>

      <Cookie9SidedCheckBadge
        size={94}
        fill={p.countdownContainer}
        ink={p.onCountdownContainer}
        pulse={pulse}
      />

      <span
        style={{
          fontSize: 17,
          fontWeight: 500,
          lineHeight: 1.3,
          color: p.footerSubtleInk,
          maxWidth: 290,
        }}
      >
        {subtitle}
      </span>
    </div>
  );
};

/**
 * Compact 2×1 terminal widget matching `CompactWidget` (`countdown == null`) in GlanceWidgetRenderer.kt:
 * COMPACT_SINGLE (28dp), `heroContainer` fill, inline check icon + bold title + subtle fallbackDetail.
 */
const CompactAllDoneCard: React.FC<{
  preset: StudioThemePreset;
  mode: StudioThemeMode;
  title: string;
  subtitle: string;
  enterProgress: number;
}> = ({ preset, mode, title, subtitle, enterProgress }) => {
  const p = resolveTerminalWidgetPalette(preset, mode);
  const shadow = p.dark
    ? "0 16px 34px rgba(0, 0, 0, 0.42), 0 4px 10px rgba(0, 0, 0, 0.24)"
    : "0 14px 32px rgba(10, 20, 12, 0.2), 0 4px 10px rgba(10, 20, 12, 0.1)";

  return (
    <div
      style={{
        flex: 1,
        borderRadius: 32,
        padding: "18px 22px",
        background: p.heroContainer,
        border: `1.5px solid ${p.dark ? "rgba(255, 255, 255, 0.08)" : "rgba(20, 29, 20, 0.08)"}`,
        boxShadow: shadow,
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        gap: 4,
        minHeight: 102,
        opacity: enterProgress,
        transform: `translateY(${interpolate(enterProgress, [0, 1], [24, 0])}px) scale(${interpolate(enterProgress, [0, 1], [0.95, 1])})`,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <CheckVectorIcon size={21} color={p.onHeroContainer} />
        <span
          style={{
            fontSize: 22,
            fontWeight: 700,
            lineHeight: 1.15,
            letterSpacing: "-0.015em",
            color: p.onHeroContainer,
          }}
        >
          {title}
        </span>
      </div>
      <span
        style={{
          fontSize: 16,
          fontWeight: 500,
          lineHeight: 1.25,
          color: p.heroSubtleInk,
          whiteSpace: "nowrap",
          overflow: "hidden",
          textOverflow: "ellipsis",
        }}
      >
        {subtitle}
      </span>
    </div>
  );
};

export const WidgetAllDoneShowcase: React.FC<{
  localFrame: number;
  fps: number;
  pulse: number;
}> = ({ localFrame, fps, pulse }) => {
  const motion = resolveMotionTokens("EXPRESSIVE");
  const safeFrame = Math.max(0, localFrame);

  const wideProgress = spring({ frame: safeFrame, fps, config: motion.spatial });
  const squareLeftProgress = spring({ frame: Math.max(0, safeFrame - 4), fps, config: motion.spatial });
  const squareRightProgress = spring({ frame: Math.max(0, safeFrame - 7), fps, config: motion.spatial });
  const compactLeftProgress = spring({ frame: Math.max(0, safeFrame - 10), fps, config: motion.spatial });
  const compactRightProgress = spring({ frame: Math.max(0, safeFrame - 13), fps, config: motion.spatial });

  return (
    <div
      style={{
        width: "100%",
        maxWidth: 808,
        display: "flex",
        flexDirection: "column",
        gap: 18,
      }}
    >
      {/* Top: Wide 4×2 (Forest Light — ties into earlier light Forest Widget 2.0 scenes) */}
      <WideAllDoneCard
        preset="FOREST"
        mode="LIGHT"
        statusLabel="Day complete"
        title="Done for today"
        subtitle="Next: Computer Science · Thu"
        enterProgress={wideProgress}
      />

      {/* Middle: Square 2×2 with M3E 9-sided cookie checkmark badges (Ocean Dark + Forest Dark) */}
      <div style={{ display: "flex", gap: 18, width: "100%" }}>
        <SquareAllDoneCard
          preset="OCEAN"
          mode="DARK"
          statusLabel="Week complete"
          title="All done"
          subtitle="Nothing else scheduled this week"
          enterProgress={squareLeftProgress}
          pulse={pulse}
        />
        <SquareAllDoneCard
          preset="FOREST"
          mode="DARK"
          statusLabel="Day complete"
          title="Done for today"
          subtitle="Rest up for tomorrow"
          enterProgress={squareRightProgress}
          pulse={pulse}
        />
      </div>

      {/* Bottom: Compact 2×1 single pills (Ocean Light + Violet Dark) */}
      <div style={{ display: "flex", gap: 18, width: "100%" }}>
        <CompactAllDoneCard
          preset="OCEAN"
          mode="LIGHT"
          title="Done for today"
          subtitle="Next: Computer Science · Thu"
          enterProgress={compactLeftProgress}
        />
        <CompactAllDoneCard
          preset="VIOLET"
          mode="DARK"
          title="All done"
          subtitle="Nothing else scheduled this week"
          enterProgress={compactRightProgress}
        />
      </div>
    </div>
  );
};
