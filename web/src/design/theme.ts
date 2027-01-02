import {
  Appearance,
  ExpressiveFeel,
  getNow,
  normalizeSeasonalTheme,
  SeasonalTheme,
  selectedPreset,
  ThemePreset,
} from "../core/model";

export interface SubjectColour {
  name: string;
  argb: number;
}

export const SUBJECT_COLOURS: SubjectColour[] = [
  { name: "Forest", argb: 0xffb7f397 },
  { name: "Violet", argb: 0xffd3bcff },
  { name: "Ocean", argb: 0xffa2dfff },
  { name: "Amber", argb: 0xffffd59b },
  { name: "Rose", argb: 0xffffb6c6 },
  { name: "Mint", argb: 0xfface0d3 },
  { name: "Red", argb: 0xffe57373 },
  { name: "Orange", argb: 0xffffb870 },
  { name: "Lemon", argb: 0xfff1e48a },
  { name: "Teal", argb: 0xff77d5ca },
  { name: "Blue", argb: 0xff91b8f8 },
  { name: "Magenta", argb: 0xfff0a5df },
];

export function argbToHex(argb: number): string {
  const rgb = (argb >>> 0) & 0xffffff;
  return "#" + rgb.toString(16).padStart(6, "0");
}

export function hexToArgb(hex: string): number {
  const clean = hex.startsWith("#") ? hex.slice(1) : hex;
  return Number.parseInt("ff" + clean, 16) >>> 0;
}

export function themeSurfaceArgb(preset: ThemePreset, dark: boolean): number {
  return hexToArgb(presetColorScheme(preset, dark).surfaceContainerLow);
}

function argbToRgb(argb: number): [number, number, number] {
  const u = argb >>> 0;
  return [(u >> 16) & 0xff, (u >> 8) & 0xff, u & 0xff];
}

function rgbToArgb(r: number, g: number, b: number): number {
  return (
    ((0xff << 24) |
      ((Math.round(r) & 0xff) << 16) |
      ((Math.round(g) & 0xff) << 8) |
      (Math.round(b) & 0xff)) >>>
    0
  );
}

function srgbToLinear(c255: number): number {
  const c = c255 / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function linearToSrgb255(c: number): number {
  const clamped = Math.max(0, Math.min(1, c));
  const s = clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
  return Math.round(Math.max(0, Math.min(1, s)) * 255);
}

function linearRgbToOklab(r: number, g: number, b: number): [number, number, number] {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function oklabToLinearRgb(L: number, A: number, B: number): [number, number, number] {
  const l_ = L + 0.3963377774 * A + 0.2158037573 * B;
  const m_ = L - 0.1055613458 * A - 0.0638541728 * B;
  const s_ = L - 0.0894841775 * A - 1.291485548 * B;
  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

/** Oklab perceptual interpolation matching Jetpack Compose Color.lerp. */
export function lerpArgb(a: number, b: number, t: number): number {
  const [ar, ag, ab] = argbToRgb(a);
  const [br, bg, bb] = argbToRgb(b);
  const [aL, aA, aB] = linearRgbToOklab(srgbToLinear(ar), srgbToLinear(ag), srgbToLinear(ab));
  const [bL, bA, bB] = linearRgbToOklab(srgbToLinear(br), srgbToLinear(bg), srgbToLinear(bb));
  const [lr, lg, lb] = oklabToLinearRgb(aL + (bL - aL) * t, aA + (bA - aA) * t, aB + (bB - aB) * t);
  return rgbToArgb(linearToSrgb255(lr), linearToSrgb255(lg), linearToSrgb255(lb));
}

export function breakAccentArgb(kind: "BREAK" | "LUNCH" | "CHANGEOVER" | "CUSTOM", _fallbackArgb?: number): number {
  switch (kind) {
    case "LUNCH":
      return 0xffffd59b;
    case "CHANGEOVER":
      return 0xfface0d3;
    case "BREAK":
      return 0xffffb6c6;
    case "CUSTOM":
      return 0xffd3bcff;
  }
}

export function luminanceArgb(argb: number): number {
  const [r, g, b] = argbToRgb(argb);
  return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
}

export function colourContrast(a: number, b: number): number {
  const la = luminanceArgb(a);
  const lb = luminanceArgb(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export function subjectForeground(backgroundArgb: number): string {
  const ink = 0xff172116;
  if (colourContrast(ink, backgroundArgb) >= 4.5) return argbToHex(ink);
  return colourContrast(0xffffffff, backgroundArgb) >= colourContrast(0xff000000, backgroundArgb)
    ? "#ffffff"
    : "#000000";
}

export function subjectOutline(colourArgb: number, surfaceArgb: number): string {
  const opaque = ((0xff << 24) | (colourArgb & 0xffffff)) >>> 0;
  if (colourContrast(opaque, surfaceArgb) >= 3.0) return argbToHex(opaque);
  const target = luminanceArgb(surfaceArgb) > 0.179 ? 0xff000000 : 0xffffffff;
  for (let step = 1; step <= 100; step++) {
    const candidate = lerpArgb(opaque, target, step / 100);
    if (colourContrast(candidate, surfaceArgb) >= 3.0) return argbToHex(candidate);
  }
  return argbToHex(target);
}

export interface TempoColorRoles {
  primary: string;
  onPrimary: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  secondary: string;
  onSecondary: string;
  secondaryContainer: string;
  onSecondaryContainer: string;
  tertiary: string;
  onTertiary: string;
  tertiaryContainer: string;
  onTertiaryContainer: string;
  error: string;
  onError: string;
  errorContainer: string;
  onErrorContainer: string;
  inversePrimary: string;
  surfaceTint: string;
  background: string;
  onBackground: string;
  surface: string;
  onSurface: string;
  surfaceVariant: string;
  onSurfaceVariant: string;
  outline: string;
  outlineVariant: string;
  inverseSurface: string;
  inverseOnSurface: string;
  surfaceBright: string;
  surfaceDim: string;
  surfaceContainerLowest: string;
  surfaceContainerLow: string;
  surfaceContainer: string;
  surfaceContainerHigh: string;
  surfaceContainerHighest: string;
  primaryFixed: string;
  primaryFixedDim: string;
  onPrimaryFixed: string;
  onPrimaryFixedVariant: string;
  secondaryFixed: string;
  secondaryFixedDim: string;
  onSecondaryFixed: string;
  onSecondaryFixedVariant: string;
  tertiaryFixed: string;
  tertiaryFixedDim: string;
  onTertiaryFixed: string;
  onTertiaryFixedVariant: string;
  scrim: string;
  shadow: string;
}

const PRESET_TRIPLES: Record<ThemePreset, [number, number, number]> = {
  FOREST: [0xffb7f397, 0xff386a25, 0xfface0d3],
  MATERIAL_YOU: [0xffb7f397, 0xff386a25, 0xfface0d3],
  OCEAN: [0xffa2dfff, 0xff00658a, 0xff9de3cf],
  AMBER: [0xffffd59b, 0xff805600, 0xffffbea5],
  RED: [0xffffb4ab, 0xffb3261e, 0xffffa36c],
  VIOLET: [0xffd3bcff, 0xff67508d, 0xfff4b8db],
  ROSE: [0xffffb6c6, 0xff914660, 0xffd3bcff],
};

function buildColorScheme(seed: number, ink: number, complement: number, dark: boolean): TempoColorRoles {
  const BLACK = 0xff000000;
  const WHITE = 0xffffffff;
  const neutral = lerpArgb(seed, 0xffbfc6be, 0.45);
  const darkText = lerpArgb(BLACK, seed, 0.12);
  const lightText = lerpArgb(WHITE, seed, 0.1);
  const darkTone = (f: number) => lerpArgb(BLACK, seed, f);
  const lightTone = (f: number) => lerpArgb(WHITE, neutral, f);

  const secondary = dark ? neutral : lerpArgb(BLACK, neutral, 0.42);
  const tertiary = dark ? complement : lerpArgb(BLACK, complement, 0.4);

  return {
    primary: argbToHex(dark ? seed : ink),
    onPrimary: argbToHex(dark ? darkText : WHITE),
    primaryContainer: argbToHex(dark ? lerpArgb(BLACK, seed, 0.27) : lerpArgb(seed, WHITE, 0.5)),
    onPrimaryContainer: argbToHex(dark ? seed : darkText),
    secondary: argbToHex(secondary),
    onSecondary: argbToHex(dark ? darkText : WHITE),
    secondaryContainer: argbToHex(dark ? darkTone(0.27) : lightTone(0.48)),
    onSecondaryContainer: argbToHex(dark ? lightText : darkText),
    tertiary: argbToHex(tertiary),
    onTertiary: argbToHex(dark ? darkText : WHITE),
    tertiaryContainer: argbToHex(dark ? lerpArgb(BLACK, complement, 0.27) : complement),
    onTertiaryContainer: argbToHex(dark ? complement : darkText),
    error: dark ? "#ffb4ab" : "#ba1a1a",
    onError: dark ? "#690005" : "#ffffff",
    errorContainer: dark ? "#93000a" : "#ffdad6",
    onErrorContainer: dark ? "#ffdad6" : "#410002",
    inversePrimary: argbToHex(dark ? ink : seed),
    surfaceTint: argbToHex(dark ? seed : ink),
    background: argbToHex(dark ? darkTone(0.16) : lightTone(0.12)),
    onBackground: argbToHex(dark ? lightText : darkText),
    surface: argbToHex(dark ? darkTone(0.16) : lightTone(0.12)),
    onSurface: argbToHex(dark ? lightText : darkText),
    surfaceVariant: argbToHex(dark ? darkTone(0.23) : lightTone(0.55)),
    onSurfaceVariant: argbToHex(dark ? neutral : darkTone(0.36)),
    outline: argbToHex(dark ? darkTone(0.65) : darkTone(0.52)),
    outlineVariant: argbToHex(dark ? darkTone(0.3) : lightTone(0.75)),
    inverseSurface: argbToHex(dark ? lightText : darkText),
    inverseOnSurface: argbToHex(dark ? darkText : lightText),
    surfaceBright: argbToHex(dark ? darkTone(0.25) : lightTone(0.08)),
    surfaceDim: argbToHex(dark ? darkTone(0.12) : lightTone(0.7)),
    surfaceContainerLowest: argbToHex(dark ? darkTone(0.06) : WHITE),
    surfaceContainerLow: argbToHex(dark ? darkTone(0.17) : lightTone(0.18)),
    surfaceContainer: argbToHex(dark ? darkTone(0.2) : lightTone(0.28)),
    surfaceContainerHigh: argbToHex(dark ? darkTone(0.24) : lightTone(0.38)),
    surfaceContainerHighest: argbToHex(dark ? darkTone(0.29) : lightTone(0.48)),
    primaryFixed: argbToHex(seed),
    primaryFixedDim: argbToHex(lerpArgb(seed, ink, 0.2)),
    onPrimaryFixed: argbToHex(darkText),
    onPrimaryFixedVariant: argbToHex(lerpArgb(ink, BLACK, 0.35)),
    secondaryFixed: argbToHex(neutral),
    secondaryFixedDim: argbToHex(lerpArgb(neutral, BLACK, 0.1)),
    onSecondaryFixed: argbToHex(darkText),
    onSecondaryFixedVariant: argbToHex(darkTone(0.36)),
    tertiaryFixed: argbToHex(complement),
    tertiaryFixedDim: argbToHex(lerpArgb(complement, BLACK, 0.1)),
    onTertiaryFixed: argbToHex(darkText),
    onTertiaryFixedVariant: argbToHex(lerpArgb(BLACK, complement, 0.36)),
    scrim: "#000000",
    shadow: "#000000",
  };
}

function rotateOklabHue(argb: number, radians: number): number {
  const [r, g, b] = argbToRgb(argb);
  const [L, A, B] = linearRgbToOklab(srgbToLinear(r), srgbToLinear(g), srgbToLinear(b));
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const rA = A * cos - B * sin;
  const rB = A * sin + B * cos;
  const [lr, lg, lb] = oklabToLinearRgb(L, rA, rB);
  return rgbToArgb(linearToSrgb255(lr), linearToSrgb255(lg), linearToSrgb255(lb));
}

export function seedColorScheme(seedArgb: number, dark: boolean): TempoColorRoles {
  const BLACK = 0xff000000;
  const WHITE = 0xffffffff;
  const rawOpaque = ((0xff << 24) | ((seedArgb >>> 0) & 0xffffff)) >>> 0;

  // Lift very dark or dim seeds toward a pastel tonal base so dark-mode primary
  // and light-mode primaryContainer remain airy and contrast-safe (>= 4.5:1).
  let seed = rawOpaque;
  for (let i = 0; i < 100; i++) {
    const darkSurface = lerpArgb(BLACK, seed, 0.16);
    const darkContainer = lerpArgb(BLACK, seed, 0.27);
    const darkText = lerpArgb(BLACK, seed, 0.12);
    const lightContainer = lerpArgb(seed, WHITE, 0.5);
    const ok =
      luminanceArgb(seed) >= 0.42 &&
      colourContrast(seed, darkContainer) >= 4.5 &&
      colourContrast(seed, darkSurface) >= 4.5 &&
      colourContrast(seed, darkText) >= 4.5 &&
      colourContrast(lightContainer, darkText) >= 4.5;
    if (ok) break;
    seed = lerpArgb(rawOpaque, WHITE, (i + 1) / 100);
  }

  // Derive a high-contrast light-mode primary ink from the raw seed.
  let ink = rawOpaque;
  const lightContainer = lerpArgb(seed, WHITE, 0.5);
  const lightSurface = lerpArgb(WHITE, lerpArgb(seed, 0xffbfc6be, 0.45), 0.12);
  for (let i = 0; i <= 100; i++) {
    const candidate = lerpArgb(rawOpaque, BLACK, i / 100);
    if (
      colourContrast(candidate, WHITE) >= 4.5 &&
      colourContrast(candidate, lightContainer) >= 4.5 &&
      colourContrast(candidate, lightSurface) >= 4.5
    ) {
      ink = candidate;
      break;
    }
  }

  // Derive a harmonious pastel complement by rotating hue ~45deg in Oklab.
  const complement = lerpArgb(rotateOklabHue(seed, Math.PI / 4), WHITE, 0.18);
  return buildColorScheme(seed, ink, complement, dark);
}

export function presetColorScheme(preset: ThemePreset, dark: boolean): TempoColorRoles {
  const [seed, ink, complement] = PRESET_TRIPLES[preset];
  return buildColorScheme(seed, ink, complement, dark);
}

function camelToKebab(str: string): string {
  return str.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
}

export function resolveDarkMode(appearance: Appearance, systemDark: boolean): boolean {
  switch (appearance.mode) {
    case "DARK":
      return true;
    case "LIGHT":
      return false;
    case "SYSTEM":
      return systemDark;
  }
}

export function seasonalSeedArgb(season: SeasonalTheme): number | null {
  switch (normalizeSeasonalTheme(season)) {
    case "NEW_YEARS":
      return 0xffe8c97a;
    case "VALENTINES":
      return 0xffd81b60;
    case "ST_PATRICKS":
      return 0xff1ec96b;
    case "EASTER":
      return 0xffc9a7ff;
    case "HALLOWEEN":
      return 0xffff6d1a;
    case "BONFIRE":
      return 0xffff6b2b;
    case "CHRISTMAS":
      return 0xff7bcbff;
    case "AUTO":
    default:
      return null;
  }
}

export const SEASON_METADATA: Record<
  Exclude<SeasonalTheme, "AUTO" | "WINTER" | "BLOSSOM" | "SOLSTICE">,
  { label: string; dot: string; windowLabel: string; emoji: string }
> = {
  NEW_YEARS: { label: "New Year's", dot: "linear-gradient(135deg, #E8C97A 50%, #D6DCE8 50%)", windowLabel: "Jan 1–7", emoji: "✨" },
  VALENTINES: { label: "Valentine's", dot: "linear-gradient(135deg, #D81B60 50%, #FF9EB5 50%)", windowLabel: "Feb 10–16", emoji: "💕" },
  ST_PATRICKS: { label: "St. Patrick's", dot: "#1ec96b", windowLabel: "Mar 14–18", emoji: "☘️" },
  EASTER: { label: "Easter", dot: "#c9a7ff", windowLabel: "Mar 19–Apr 25", emoji: "🥚" },
  HALLOWEEN: { label: "Halloween", dot: "#ff6d1a", windowLabel: "Oct 1–31", emoji: "🎃" },
  BONFIRE: { label: "Bonfire Night", dot: "linear-gradient(135deg, #FFD166 50%, #FF6B2B 50%)", windowLabel: "Nov 1–7", emoji: "🎆" },
  CHRISTMAS: { label: "Christmas", dot: "#7bcbff", windowLabel: "Dec 1–31", emoji: "❄️" },
};

export function seasonDisplayName(season: SeasonalTheme | null | undefined): string {
  const normalized = normalizeSeasonalTheme(season);
  if (normalized === "AUTO" || normalized === "WINTER" || normalized === "BLOSSOM" || normalized === "SOLSTICE") {
    return "Seasonal theme";
  }
  return SEASON_METADATA[normalized].label;
}

export function seasonalColorScheme(season: SeasonalTheme, dark: boolean): TempoColorRoles | null {
  const normalized = normalizeSeasonalTheme(season);
  const seed = seasonalSeedArgb(normalized);
  if (seed == null) return null;
  const base = seedColorScheme(seed, dark);

  if (normalized === "NEW_YEARS") {
    if (dark) {
      return {
        ...base,
        background: "#0B0B0F",
        surface: "#0B0B0F",
        surfaceContainerLowest: "#060609",
        surfaceContainerLow: "#121218",
        surfaceContainer: "#17171F",
        surfaceContainerHigh: "#1E1E28",
        surfaceContainerHighest: "#262632",
        surfaceVariant: "#21212C",
        primary: "#E8C97A",
        onPrimary: "#1D1500",
        primaryContainer: "#362A0D",
        onPrimaryContainer: "#F7E4B0",
        secondary: "#D6DCE8",
        onSecondary: "#141821",
        secondaryContainer: "#252936",
        onSecondaryContainer: "#E6EBF5",
        tertiary: "#D6DCE8",
        onTertiary: "#141821",
        tertiaryContainer: "#2B3040",
        onTertiaryContainer: "#EDF1FA",
        onBackground: "#F5F3EC",
        onSurface: "#F5F3EC",
        onSurfaceVariant: "#C7C4B8",
        outline: "#7D7868",
        outlineVariant: "#3A372F",
      };
    }
    return {
      ...base,
      background: "#F9F7F1",
      surface: "#F9F7F1",
      surfaceContainerLowest: "#FFFFFF",
      surfaceContainerLow: "#F4F1E8",
      surfaceContainer: "#EEEAE0",
      surfaceContainerHigh: "#E7E2D6",
      surfaceContainerHighest: "#DFD9CB",
      primary: "#6E5408",
      onPrimary: "#FFFFFF",
      primaryContainer: "#F5E4B0",
      onPrimaryContainer: "#261B00",
      secondary: "#4D5566",
      onSecondary: "#FFFFFF",
      secondaryContainer: "#DCE2EE",
      onSecondaryContainer: "#171C26",
      tertiary: "#4B566B",
      onTertiary: "#FFFFFF",
      tertiaryContainer: "#D6DCE8",
      onTertiaryContainer: "#141B29",
      onBackground: "#161511",
      onSurface: "#161511",
      onSurfaceVariant: "#4E4B41",
      outline: "#787366",
      outlineVariant: "#CCC6B6",
    };
  }

  if (normalized === "VALENTINES") {
    if (dark) {
      return {
        ...base,
        background: "#2A0914",
        surface: "#2A0914",
        surfaceContainerLowest: "#1A040B",
        surfaceContainerLow: "#330D1B",
        surfaceContainer: "#3B1120",
        surfaceContainerHigh: "#451627",
        surfaceContainerHighest: "#501B2F",
        surfaceVariant: "#471729",
        primary: "#FF9EB5",
        onPrimary: "#42001B",
        primaryContainer: "#61132E",
        onPrimaryContainer: "#FFD6E0",
        secondary: "#F5BAC8",
        onSecondary: "#3E0A1D",
        secondaryContainer: "#4D172B",
        onSecondaryContainer: "#FFE3EA",
        tertiary: "#FFD6E0",
        onTertiary: "#400A1C",
        tertiaryContainer: "#5B1930",
        onTertiaryContainer: "#FFE9EF",
        onBackground: "#FFEBF0",
        onSurface: "#FFEBF0",
        onSurfaceVariant: "#E6B8C5",
        outline: "#A86C7E",
        outlineVariant: "#61253B",
      };
    }
    return {
      ...base,
      background: "#FFF5F8",
      surface: "#FFF5F8",
      surfaceContainerLowest: "#FFFFFF",
      surfaceContainerLow: "#FCEEF2",
      surfaceContainer: "#F8E5EB",
      surfaceContainerHigh: "#F3DAE2",
      surfaceContainerHighest: "#EDCFD9",
      primary: "#B5144E",
      onPrimary: "#FFFFFF",
      primaryContainer: "#FFD6E0",
      onPrimaryContainer: "#3E0018",
      secondary: "#7D3E52",
      onSecondary: "#FFFFFF",
      secondaryContainer: "#F7D9E2",
      onSecondaryContainer: "#350C1B",
      tertiary: "#8C294B",
      onTertiary: "#FFFFFF",
      tertiaryContainer: "#FFE0E8",
      onTertiaryContainer: "#3B0619",
      onBackground: "#2A0914",
      onSurface: "#2A0914",
      onSurfaceVariant: "#643B47",
      outline: "#966675",
      outlineVariant: "#E3BDC9",
    };
  }

  if (normalized === "BONFIRE") {
    if (dark) {
      return {
        ...base,
        background: "#0C1324",
        surface: "#0C1324",
        surfaceContainerLowest: "#060A14",
        surfaceContainerLow: "#121C32",
        surfaceContainer: "#17233D",
        surfaceContainerHigh: "#1E2C4A",
        surfaceContainerHighest: "#253558",
        surfaceVariant: "#202F4F",
        primary: "#FFD166",
        onPrimary: "#241800",
        primaryContainer: "#422F08",
        onPrimaryContainer: "#FFE8A8",
        secondary: "#FFB07A",
        onSecondary: "#2B1100",
        secondaryContainer: "#3F2112",
        onSecondaryContainer: "#FFD8BD",
        tertiary: "#FF6B2B",
        onTertiary: "#2E0B00",
        tertiaryContainer: "#4E1D08",
        onTertiaryContainer: "#FFC9B0",
        onBackground: "#F4F0E8",
        onSurface: "#F4F0E8",
        onSurfaceVariant: "#C2C8D8",
        outline: "#6E7891",
        outlineVariant: "#2E3A54",
      };
    }
    return {
      ...base,
      background: "#F9F6F0",
      surface: "#F9F6F0",
      surfaceContainerLowest: "#FFFFFF",
      surfaceContainerLow: "#F4EFE6",
      surfaceContainer: "#EDE6DA",
      surfaceContainerHigh: "#E5DDD0",
      surfaceContainerHighest: "#DDD4C5",
      primary: "#8A4F00",
      onPrimary: "#FFFFFF",
      primaryContainer: "#FFE3A3",
      onPrimaryContainer: "#2C1800",
      secondary: "#6C4530",
      onSecondary: "#FFFFFF",
      secondaryContainer: "#F7DEC9",
      onSecondaryContainer: "#2B1508",
      tertiary: "#B33E0A",
      onTertiary: "#FFFFFF",
      tertiaryContainer: "#FFD8C6",
      onTertiaryContainer: "#3A1000",
      onBackground: "#101624",
      onSurface: "#101624",
      onSurfaceVariant: "#4A4F5C",
      outline: "#727684",
      outlineVariant: "#C9C4BA",
    };
  }

  if (normalized === "HALLOWEEN" && dark) {
    // Deep #1b0e07 midnight charcoal surfaces matching the Halloween launcher icon
    const charcoal = 0xff1b0e07;
    const black = 0xff000000;
    const bgHex = argbToHex(charcoal);
    const surfaceLowest = argbToHex(lerpArgb(black, charcoal, 0.55));
    const surfaceLow = argbToHex(lerpArgb(charcoal, 0xffff6d1a, 0.04));
    const surface = argbToHex(charcoal);
    const surfaceContainer = argbToHex(lerpArgb(charcoal, 0xffff6d1a, 0.08));
    const surfaceHigh = argbToHex(lerpArgb(charcoal, 0xffff6d1a, 0.13));
    const surfaceHighest = argbToHex(lerpArgb(charcoal, 0xffff6d1a, 0.18));
    const surfaceVariant = argbToHex(lerpArgb(charcoal, 0xffff6d1a, 0.14));
    const primaryContainer = argbToHex(lerpArgb(charcoal, 0xffff6d1a, 0.28));
    return {
      ...base,
      background: bgHex,
      surface,
      surfaceContainerLowest: surfaceLowest,
      surfaceContainerLow: surfaceLow,
      surfaceContainer,
      surfaceContainerHigh: surfaceHigh,
      surfaceContainerHighest: surfaceHighest,
      surfaceVariant,
      primaryContainer,
      secondaryContainer: argbToHex(lerpArgb(charcoal, 0xffffa057, 0.2)),
      outlineVariant: argbToHex(lerpArgb(charcoal, 0xffff6d1a, 0.28)),
    };
  }
  return base;
}

export function activeCalendarSeason(dateOrMonth: Date | number): SeasonalTheme | null {
  if (typeof dateOrMonth === "number") {
    if (dateOrMonth === 1) return "NEW_YEARS";
    if (dateOrMonth === 2) return "VALENTINES";
    if (dateOrMonth === 4) return "EASTER";
    if (dateOrMonth === 10) return "HALLOWEEN";
    if (dateOrMonth === 11) return "BONFIRE";
    if (dateOrMonth === 12) return "CHRISTMAS";
    return null;
  }
  const month1Based = dateOrMonth.getMonth() + 1;
  const day = dateOrMonth.getDate();
  if (month1Based === 1 && day >= 1 && day <= 7) return "NEW_YEARS";
  if (month1Based === 2 && day >= 10 && day <= 16) return "VALENTINES";
  if (month1Based === 3 && day >= 14 && day <= 18) return "ST_PATRICKS";
  if ((month1Based === 3 && day >= 19) || (month1Based === 4 && day <= 25)) return "EASTER";
  if (month1Based === 10) return "HALLOWEEN";
  if (month1Based === 11 && day >= 1 && day <= 7) return "BONFIRE";
  if (month1Based === 12) return "CHRISTMAS";
  return null;
}

export function resolveActiveSeason(
  appearance: Appearance,
  allowCustomTheme: boolean,
  seasonalEnabled: boolean,
  now: Date = getNow(),
): SeasonalTheme | null {
  const calendarSeason = activeCalendarSeason(now);
  const chosenSeason = normalizeSeasonalTheme(appearance.seasonalTheme);
  // Plus users (or non-Plus live preview) can use any custom holiday theme year-round,
  // independent of the calendar season or the automatic seasonal toggle.
  if (allowCustomTheme && chosenSeason !== "AUTO") {
    return chosenSeason;
  }
  // Free toggle automatically enables/disables seasonal changes based on the current calendar.
  if (seasonalEnabled && chosenSeason === "AUTO" && calendarSeason !== null) {
    return calendarSeason;
  }
  return null;
}

export function seasonalAttrValue(season: SeasonalTheme | null): string | null {
  if (!season || season === "AUTO") return null;
  const normalized = normalizeSeasonalTheme(season);
  if (normalized === "AUTO") return null;
  return normalized.toLowerCase().replace(/_/g, "-");
}

export function midnightGoldColorScheme(dark: boolean): TempoColorRoles {
  if (dark) {
    const base = seedColorScheme(0xfff5b935, true);
    return {
      ...base,
      background: "#12100a",
      surface: "#12100a",
      surfaceContainerLowest: "#0a0905",
      surfaceContainerLow: "#19150d",
      surfaceContainer: "#201b11",
      surfaceContainerHigh: "#2a2316",
      surfaceContainerHighest: "#352c1c",
      surfaceVariant: "#2a2316",
      primary: "#ffd166",
      onPrimary: "#241900",
      primaryContainer: "#4a380c",
      onPrimaryContainer: "#ffe7a3",
      secondary: "#65e6a4",
      secondaryContainer: "#103a25",
      onSecondaryContainer: "#9bf3c4",
      tertiary: "#f5b935",
      tertiaryContainer: "#3d2e08",
      onTertiaryContainer: "#ffe08c",
      onBackground: "#f7f1e1",
      onSurface: "#f7f1e1",
      onSurfaceVariant: "#d4c8aa",
      outlineVariant: "#4a3e24",
    };
  }
  const base = seedColorScheme(0xfff5b935, false);
  return {
    ...base,
    primary: "#7c5800",
    primaryContainer: "#ffe6a6",
    onPrimaryContainer: "#2a1b00",
    secondaryContainer: "#d2f5e2",
    onSecondaryContainer: "#0c3520",
  };
}

export type ExportPaletteId =
  | ThemePreset
  | "NEW_YEARS"
  | "VALENTINES"
  | "ST_PATRICKS"
  | "EASTER"
  | "HALLOWEEN"
  | "BONFIRE"
  | "CHRISTMAS"
  | "MIDNIGHT_GOLD";

export function exportPaletteScheme(paletteId: ExportPaletteId, dark: boolean): TempoColorRoles {
  switch (paletteId) {
    case "NEW_YEARS":
      return seasonalColorScheme("NEW_YEARS", dark) ?? presetColorScheme("AMBER", dark);
    case "VALENTINES":
      return seasonalColorScheme("VALENTINES", dark) ?? presetColorScheme("ROSE", dark);
    case "BONFIRE":
      return seasonalColorScheme("BONFIRE", dark) ?? presetColorScheme("AMBER", dark);
    case "HALLOWEEN":
      return seasonalColorScheme("HALLOWEEN", dark) ?? presetColorScheme("AMBER", dark);
    case "CHRISTMAS":
      return seasonalColorScheme("CHRISTMAS", dark) ?? presetColorScheme("OCEAN", dark);
    case "ST_PATRICKS":
      return seasonalColorScheme("ST_PATRICKS", dark) ?? presetColorScheme("FOREST", dark);
    case "EASTER":
      return seasonalColorScheme("EASTER", dark) ?? presetColorScheme("VIOLET", dark);
    case "MIDNIGHT_GOLD":
      return midnightGoldColorScheme(dark);
    default:
      return presetColorScheme(paletteId, dark);
  }
}

export function buildProfileThemeVars(
  appearance: Appearance,
  allowCustomTheme: boolean,
  dark: boolean,
): Record<string, string> | null {
  if (!allowCustomTheme) return null;
  let scheme: TempoColorRoles | null = null;
  if (appearance.profileThemeSeed != null) {
    scheme = seedColorScheme(appearance.profileThemeSeed, dark);
  } else if (appearance.profileThemePreset != null) {
    scheme = presetColorScheme(appearance.profileThemePreset, dark);
  }
  if (!scheme) return null;
  const vars: Record<string, string> = {};
  for (const [key, value] of Object.entries(scheme) as Array<[keyof TempoColorRoles, string]>) {
    vars[`--md-sys-color-${camelToKebab(key)}`] = value;
  }
  return vars;
}

export function applyTempoTheme(
  appearance: Appearance,
  systemDark: boolean,
  themeElement: HTMLElement | null,
  allowCustomTheme = false,
  seasonalEnabled = false,
): TempoColorRoles {
  const dark = resolveDarkMode(appearance, systemDark);
  const useCustom = allowCustomTheme && appearance.customThemeSeed != null && !appearance.dynamicColour;
  const activeSeason: SeasonalTheme | null = resolveActiveSeason(appearance, allowCustomTheme, seasonalEnabled);

  const schemeFor = (isDark: boolean) =>
    useCustom
      ? seedColorScheme(appearance.customThemeSeed as number, isDark)
      : activeSeason != null
        ? (seasonalColorScheme(activeSeason, isDark) ?? presetColorScheme(selectedPreset(appearance), isDark))
        : presetColorScheme(selectedPreset(appearance), isDark);
  const scheme = schemeFor(dark);
  const targets: HTMLElement[] = [document.documentElement];
  if (themeElement) targets.push(themeElement);

  const seasonAttr = !useCustom ? seasonalAttrValue(activeSeason) : null;
  for (const el of targets) {
    if (seasonAttr) {
      el.setAttribute("data-tempo-season", seasonAttr);
    } else {
      el.removeAttribute("data-tempo-season");
    }
  }

  for (const [key, value] of Object.entries(scheme) as Array<[keyof TempoColorRoles, string]>) {
    const cssVar = `--md-sys-color-${camelToKebab(key)}`;
    for (const el of targets) {
      el.style.setProperty(cssVar, value);
    }
  }

  const shapes =
    appearance.feel === "EXPRESSIVE"
      ? { xs: "12px", sm: "16px", md: "24px", lg: "28px", xl: "32px" }
      : { xs: "8px", sm: "12px", md: "16px", lg: "20px", xl: "24px" };

  for (const el of targets) {
    el.style.setProperty("--md-ref-typeface-brand", "var(--tempo-font)");
    el.style.setProperty("--md-ref-typeface-plain", "var(--tempo-font)");
    el.style.setProperty("--tempo-shape-xs", shapes.xs);
    el.style.setProperty("--tempo-shape-sm", shapes.sm);
    el.style.setProperty("--tempo-shape-md", shapes.md);
    el.style.setProperty("--tempo-shape-lg", shapes.lg);
    el.style.setProperty("--tempo-shape-xl", shapes.xl);
    el.style.setProperty("--tempo-meetup-teal", dark ? "#7DD3DB" : "#006874");
    el.style.setProperty("--tempo-break-amber", dark ? "#F5C77E" : "#825500");
    el.dataset.tempoFeel = appearance.feel.toLowerCase() as Lowercase<ExpressiveFeel>;
  }

  document.documentElement.style.colorScheme = dark ? "dark" : "light";
  const metaThemes = document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
  if (metaThemes.length > 0) {
    const lightBg = appearance.mode === "SYSTEM" ? schemeFor(false).background : scheme.background;
    const darkBg = appearance.mode === "SYSTEM" ? schemeFor(true).background : scheme.background;

    for (const meta of metaThemes) {
      if (meta.dataset.tempoMedia === undefined && meta.hasAttribute("media")) {
        meta.dataset.tempoMedia = meta.getAttribute("media") ?? "";
      }
      const originalMedia = meta.dataset.tempoMedia;
      if (appearance.mode === "SYSTEM" && originalMedia) {
        meta.setAttribute("media", originalMedia);
        if (originalMedia.includes("light")) {
          meta.setAttribute("content", lightBg);
        } else if (originalMedia.includes("dark")) {
          meta.setAttribute("content", darkBg);
        } else {
          meta.setAttribute("content", scheme.background);
        }
      } else {
        meta.removeAttribute("media");
        meta.setAttribute("content", scheme.background);
      }
    }
  }

  return scheme;
}
