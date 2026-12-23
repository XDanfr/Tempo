import { z } from "zod";

export const ThemePresetSchema = z.enum([
  "FOREST",
  "OCEAN",
  "AMBER",
  "RED",
  "VIOLET",
  "ROSE",
]);

export const ExpressiveFeelSchema = z.enum(["EXPRESSIVE", "CALM"]);

export const DeviceKindSchema = z.enum(["android", "ios", "pc"]);

export const AudioTrackSchema = z.object({
  enabled: z.boolean().default(false),
  src: z.string().default(""),
  volume: z.number().min(0).max(1).default(0.75),
  startFromSeconds: z.number().min(0).default(0),
});

export const TimetableCardSchema = z.object({
  title: z.string(),
  subtitle: z.string(),
  timeRange: z.string(),
  room: z.string(),
  colourIndex: z.number().int().min(0).max(11).default(0),
  badge: z.string().optional(),
});

export const DeviceShowcaseSlideSchema = z.object({
  eyebrow: z.string(),
  headline: z.string(),
  body: z.string(),
  device: DeviceKindSchema,
  /** Relative path inside tools/social-remotion/public/ (e.g. captures/web/mobile-now-forest-dark.png) */
  capturePath: z.string().optional(),
  fallbackTitle: z.string().optional(),
  fallbackSubtitle: z.string().optional(),
  preset: ThemePresetSchema,
  dark: z.boolean().default(true),
});

export const ReleaseReelPropsSchema = z.object({
  version: z.string().default("v0.8.2"),
  tagline: z.string().default("The social timetable."),
  heroHeadline: z.string().default("Your week, in motion."),
  heroSubtitle: z
    .string()
    .default("Material 3 Expressive on Android, iOS & PC via Tempo Web."),
  ctaHeadline: z.string().default("Try Tempo today"),
  ctaUrl: z.string().default("tempo.xdan.cc"),
  handle: z.string().default("@axis.eco"),
  primaryPreset: ThemePresetSchema.default("FOREST"),
  morphPresets: z.array(ThemePresetSchema).min(2).default(["FOREST", "OCEAN", "VIOLET", "AMBER"]),
  dark: z.boolean().default(true),
  feel: ExpressiveFeelSchema.default("EXPRESSIVE"),
  bpm: z.number().min(60).max(180).default(96),
  showBeatGrid: z.boolean().default(false),
  audio: AudioTrackSchema.default({
    enabled: false,
    src: "",
    volume: 0.75,
    startFromSeconds: 0,
  }),
  timetableCards: z.array(TimetableCardSchema).min(1),
  deviceSlides: z.array(DeviceShowcaseSlideSchema).min(1),
  widgetCapturePath: z.string().optional(),
});

export const FeatureSpotlightPropsSchema = z.object({
  badge: z.string().default("NEW IN v0.8.2"),
  headline: z.string().default("Encrypted chat & meet-up pins"),
  subheadline: z
    .string()
    .default("Compare frees with Studio Squad, drop a campus pin, and RSVP in real time."),
  ctaUrl: z.string().default("tempo.xdan.cc"),
  handle: z.string().default("@axis.eco"),
  preset: ThemePresetSchema.default("FOREST"),
  secondaryPreset: ThemePresetSchema.default("OCEAN"),
  dark: z.boolean().default(true),
  feel: ExpressiveFeelSchema.default("EXPRESSIVE"),
  bpm: z.number().min(60).max(180).default(96),
  showBeatGrid: z.boolean().default(false),
  audio: AudioTrackSchema.default({
    enabled: false,
    src: "",
    volume: 0.75,
    startFromSeconds: 0,
  }),
  primaryDevice: DeviceKindSchema.default("android"),
  secondaryDevice: DeviceKindSchema.default("pc"),
  primaryCapturePath: z.string().optional(),
  secondaryCapturePath: z.string().optional(),
  highlights: z.array(z.string()).min(1).max(4),
  timetableCards: z.array(TimetableCardSchema).min(1),
});

export const CarouselCardDataSchema = z.object({
  id: z.string(),
  layout: z.enum(["cover", "device", "palette", "widget", "cta"]),
  eyebrow: z.string(),
  headline: z.string(),
  body: z.string(),
  preset: ThemePresetSchema.default("FOREST"),
  dark: z.boolean().default(true),
  device: DeviceKindSchema.optional(),
  capturePath: z.string().optional(),
  secondaryCapturePath: z.string().optional(),
  bullets: z.array(z.string()).optional(),
});

export const CarouselDeckPropsSchema = z.object({
  version: z.string().default("v0.8.2"),
  handle: z.string().default("@axis.eco"),
  ctaUrl: z.string().default("tempo.xdan.cc"),
  feel: ExpressiveFeelSchema.default("EXPRESSIVE"),
  slides: z.array(CarouselCardDataSchema).min(1),
});

export type ReleaseReelProps = z.infer<typeof ReleaseReelPropsSchema>;
export type FeatureSpotlightProps = z.infer<typeof FeatureSpotlightPropsSchema>;
export type CarouselDeckProps = z.infer<typeof CarouselDeckPropsSchema>;
export type TimetableCardItem = z.infer<typeof TimetableCardSchema>;
export type DeviceShowcaseSlide = z.infer<typeof DeviceShowcaseSlideSchema>;
export type DeviceKind = z.infer<typeof DeviceKindSchema>;
export type AudioTrackConfig = z.infer<typeof AudioTrackSchema>;
