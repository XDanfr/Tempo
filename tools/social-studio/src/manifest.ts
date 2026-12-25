import fs from "node:fs";
import path from "node:path";
import YAML from "yaml";
import { z } from "zod";
import { TEMPO_PRESETS } from "./theme";

export const INSTAGRAM_POST_WIDTH = 1080;
export const INSTAGRAM_POST_HEIGHT = 1350;
export const INSTAGRAM_REEL_WIDTH = 1080;
export const INSTAGRAM_REEL_HEIGHT = 1920;
export const MIN_SAFE_MARGIN_X = 72;
export const MIN_SAFE_MARGIN_Y = 96;

export const VIEWPORT_DIMENSIONS = {
  mobile: { width: 390, height: 844 },
  desktop: { width: 1280, height: 800 },
} as const;

export const WEB_CAPTURE_VIEWS = [
  "now",
  "timetable-day",
  "timetable-week",
  "meetups",
  "chat",
  "groups",
  "compare",
] as const;

export const ANDROID_PREVIEW_FILES = [
  "friends_populated.png",
  "friend_profile.png",
  "now_home.png",
  "map_picker.png",
] as const;

export const ThemePresetSchema = z.enum(TEMPO_PRESETS);
export const ThemeModeSchema = z.enum(["DARK", "LIGHT"]);
export const FeelSchema = z.enum(["EXPRESSIVE", "CALM"]);
export const BlockStyleSchema = z.enum(["FILLED", "OUTLINED"]);
export const DemoVariantSchema = z.enum(["university", "work"]);
export const ViewportSchema = z.enum(["mobile", "desktop"]);
export const WebViewSchema = z.enum(WEB_CAPTURE_VIEWS);

export const CaptureClipSchema = z.object({
  x: z.number().min(0),
  y: z.number().min(0),
  width: z.number().positive(),
  height: z.number().positive(),
});

export const WebCaptureSpecSchema = z.object({
  id: z.string().min(1),
  source: z.literal("web").default("web"),
  view: WebViewSchema,
  viewport: ViewportSchema.default("mobile"),
  demoVariant: DemoVariantSchema.optional(),
  theme: ThemePresetSchema.optional(),
  mode: ThemeModeSchema.optional(),
  blockStyle: BlockStyleSchema.optional(),
  feel: FeelSchema.optional(),
  fixedTime: z.string().optional(),
  waitMs: z.number().int().min(0).max(10_000).default(350),
  /** Optional CSS selector to capture an individual UI component cutout instead of the full viewport */
  selector: z.string().min(1).optional(),
  /** Zero-based index when selector matches multiple elements (defaults to 0) */
  selectorIndex: z.number().int().min(0).default(0),
  /** Optional extra padding in CSS pixels around the matched selector bounding box */
  padding: z.number().int().min(0).max(48).default(0),
  /** Optional explicit clip bounds in CSS pixels (alternative to selector) */
  clip: CaptureClipSchema.optional(),
  /** Whether to omit the page background for transparent component cutouts */
  transparentBackground: z.boolean().default(false),
  /** When true, emulate iOS Safari and keep Tempo Web's Add to Home Screen banner visible */
  showIosInstallHint: z.boolean().default(false),
});

export const StaticFileCaptureSpecSchema = z.object({
  id: z.string().min(1),
  source: z.literal("static"),
  /** Path to an existing image asset relative to the repository root (e.g. docs/screenshots/widget-2.0-rewrite-wide.png) */
  filePath: z.string().min(1),
  viewport: ViewportSchema.optional(),
});

export const AndroidShowcaseCaptureSpecSchema = z.object({
  id: z.string().min(1),
  source: z.literal("android-showcase"),
  destination: z.enum(["01-now", "02-timetable-day", "03-timetable-week", "04-meetups", "05-friends", "06-you"]),
  capturesDir: z.string().optional(),
  runScript: z.boolean().default(false),
  serial: z.string().optional(),
  theme: ThemePresetSchema.optional(),
  mode: ThemeModeSchema.optional(),
  fixedTime: z.string().optional(),
});

export const AndroidPreviewCaptureSpecSchema = z.object({
  id: z.string().min(1),
  source: z.literal("android-preview"),
  previewFile: z.enum(ANDROID_PREVIEW_FILES),
  previewDir: z.string().optional(),
});

export const CaptureSpecSchema = z.discriminatedUnion("source", [
  WebCaptureSpecSchema,
  AndroidShowcaseCaptureSpecSchema,
  AndroidPreviewCaptureSpecSchema,
  StaticFileCaptureSpecSchema,
]);

export const SafeMarginsSchema = z
  .object({
    horizontal: z.number().int().min(MIN_SAFE_MARGIN_X).default(84),
    vertical: z.number().int().min(MIN_SAFE_MARGIN_Y).default(108),
  })
  .default({ horizontal: 84, vertical: 108 });

export const FloatingLayerPositionSchema = z.enum([
  "top-left",
  "top-right",
  "bottom-left",
  "bottom-right",
  "center-left",
  "center-right",
  "center",
]);

export const FloatingLayerSchema = z.object({
  captureId: z.string().min(1),
  position: FloatingLayerPositionSchema.default("bottom-right"),
  width: z.number().int().min(120).max(920).optional(),
  offsetX: z.number().int().min(-300).max(300).default(0),
  offsetY: z.number().int().min(-300).max(300).default(0),
  rotation: z.number().min(-15).max(15).default(0),
  label: z.string().max(48).optional(),
  elevation: z.enum(["low", "medium", "high"]).default("high"),
  style: z.enum(["card", "pill", "bare"]).default("card"),
});

export const SlideSchema = z.object({
  id: z.string().min(1),
  template: z.enum(["hero", "feature", "split", "release-notes", "cta", "themes"]).default("feature"),
  eyebrow: z.string().max(64).optional(),
  headline: z.string().min(1).max(120),
  body: z.string().max(260).optional(),
  badge: z.string().max(48).optional(),
  bullets: z.array(z.string().min(1).max(140)).max(5).optional(),
  captureId: z.string().optional(),
  secondaryCaptureId: z.string().optional(),
  layers: z.array(FloatingLayerSchema).max(4).optional(),
  deviceFrame: z.enum(["phone", "desktop", "android", "none"]).default("phone"),
  theme: ThemePresetSchema.optional(),
  mode: ThemeModeSchema.optional(),
  accentSubjectIndex: z.number().int().min(0).max(11).optional(),
});

export const CarouselSpecSchema = z.object({
  enabled: z.boolean().default(true),
  safeMargins: SafeMarginsSchema,
  slides: z.array(SlideSchema).min(1).max(10),
});

export const ReelMorphSchema = z.enum(["none", "now-checkin", "meetup-rsvp"]);

export const ReelWidgetShowcaseSchema = z.enum(["all-done"]);

export const ReelQuoteSchema = z.object({
  author: z.string().min(1).max(64),
  text: z.string().min(1).max(200),
  context: z.string().max(120).optional(),
});

export const ReelCtaSchema = z.object({
  label: z.string().min(1).max(96),
  platforms: z.array(z.string().min(1).max(32)).max(6).default(["iOS Safari", "PC Browser", "Android"]),
});

export const ReelSceneSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(["intro", "showcase", "split", "outro"]).default("showcase"),
  eyebrow: z.string().max(64).optional(),
  headline: z.string().min(1).max(110),
  subtitle: z.string().max(200).optional(),
  badge: z.string().max(48).optional(),
  /** Optional real community comment quote rendered on an M3E tonal card */
  quote: ReelQuoteSchema.optional(),
  /** Optional brand mark + platform CTA block for closing scenes */
  cta: ReelCtaSchema.optional(),
  captureId: z.string().optional(),
  secondaryCaptureId: z.string().optional(),
  /** Optional native Tempo Web view to render directly inside the Remotion device frame (auto-inferred from Web captures) */
  liveView: WebViewSchema.optional(),
  /** Optional secondary native Tempo Web view for split scenes (auto-inferred from secondary Web captures) */
  secondaryLiveView: WebViewSchema.optional(),
  /** Hide the Web-only "Check in" button when framing Android-style views (auto-enabled when deviceFrame === "android") */
  hideCheckInButton: z.boolean().optional(),
  layers: z.array(FloatingLayerSchema).max(4).optional(),
  /** Optional live Tempo UI component state morph rendered directly in Remotion */
  morph: ReelMorphSchema.default("none"),
  /** Optional native Glance Widget 2.0 showcase rendered directly in Remotion */
  widgetShowcase: ReelWidgetShowcaseSchema.optional(),
  deviceFrame: z.enum(["phone", "desktop", "android", "none"]).default("phone"),
  beats: z.number().int().min(1).max(16).optional(),
  theme: ThemePresetSchema.optional(),
  mode: ThemeModeSchema.optional(),
});

export const ReelSpecSchema = z.object({
  enabled: z.boolean().default(true),
  bpm: z.number().min(60).max(200).default(112),
  fps: z.number().int().min(24).max(60).default(30),
  beatsPerScene: z.number().int().min(1).max(16).default(4),
  audio: z.string().optional(),
  safeMargins: SafeMarginsSchema,
  scenes: z.array(ReelSceneSchema).min(1).max(12),
});

export const CaptionSpecSchema = z.object({
  headline: z.string().min(1),
  summary: z.string().min(1),
  highlights: z.array(z.string().min(1)).default([]),
  cta: z.string().default("Download Tempo on Android or open Tempo Web in any browser."),
  hashtags: z.array(z.string().min(1)).default(["#TempoApp", "#MaterialYou", "#StudySetup", "#Productivity"]),
});

export const CampaignManifestSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9-_]*$/i, "Manifest id must be alphanumeric with hyphens/underscores"),
    title: z.string().min(1),
    version: z.string().optional(),
    brandHandle: z.string().default("@axis.eco"),
    theme: ThemePresetSchema.default("FOREST"),
    mode: ThemeModeSchema.default("DARK"),
    feel: FeelSchema.default("EXPRESSIVE"),
    blockStyle: BlockStyleSchema.default("FILLED"),
    demoVariant: DemoVariantSchema.default("university"),
    fixedTime: z.string().default("2026-10-14T10:25:00"),
    captures: z.array(CaptureSpecSchema).default([]),
    carousel: CarouselSpecSchema.optional(),
    reel: ReelSpecSchema.optional(),
    caption: CaptionSpecSchema.optional(),
  })
  .superRefine((manifest, ctx) => {
    const captureIds = new Set<string>();
    for (const cap of manifest.captures) {
      if (captureIds.has(cap.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["captures"],
          message: `Duplicate capture id: "${cap.id}"`,
        });
      }
      captureIds.add(cap.id);
    }

    if (manifest.carousel) {
      manifest.carousel.slides.forEach((slide, i) => {
        if (slide.captureId && !captureIds.has(slide.captureId)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["carousel", "slides", i, "captureId"],
            message: `Unknown captureId "${slide.captureId}" in carousel slide "${slide.id}"`,
          });
        }
        if (slide.secondaryCaptureId && !captureIds.has(slide.secondaryCaptureId)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["carousel", "slides", i, "secondaryCaptureId"],
            message: `Unknown secondaryCaptureId "${slide.secondaryCaptureId}" in carousel slide "${slide.id}"`,
          });
        }
        (slide.layers ?? []).forEach((layer, layerIdx) => {
          if (!captureIds.has(layer.captureId)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ["carousel", "slides", i, "layers", layerIdx, "captureId"],
              message: `Unknown layer captureId "${layer.captureId}" in carousel slide "${slide.id}"`,
            });
          }
        });
      });
    }

    if (manifest.reel) {
      manifest.reel.scenes.forEach((scene, i) => {
        if (scene.captureId && !captureIds.has(scene.captureId)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["reel", "scenes", i, "captureId"],
            message: `Unknown captureId "${scene.captureId}" in reel scene "${scene.id}"`,
          });
        }
        if (scene.secondaryCaptureId && !captureIds.has(scene.secondaryCaptureId)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["reel", "scenes", i, "secondaryCaptureId"],
            message: `Unknown secondaryCaptureId "${scene.secondaryCaptureId}" in reel scene "${scene.id}"`,
          });
        }
        (scene.layers ?? []).forEach((layer, layerIdx) => {
          if (!captureIds.has(layer.captureId)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ["reel", "scenes", i, "layers", layerIdx, "captureId"],
              message: `Unknown layer captureId "${layer.captureId}" in reel scene "${scene.id}"`,
            });
          }
        });
      });
    }
  });

export type WebCaptureSpec = z.infer<typeof WebCaptureSpecSchema>;
export type StaticFileCaptureSpec = z.infer<typeof StaticFileCaptureSpecSchema>;
export type AndroidShowcaseCaptureSpec = z.infer<typeof AndroidShowcaseCaptureSpecSchema>;
export type AndroidPreviewCaptureSpec = z.infer<typeof AndroidPreviewCaptureSpecSchema>;
export type CaptureSpec = z.infer<typeof CaptureSpecSchema>;
export type FloatingLayerSpec = z.infer<typeof FloatingLayerSchema>;
export type SlideSpec = z.infer<typeof SlideSchema>;
export type CarouselSpec = z.infer<typeof CarouselSpecSchema>;
export type ReelQuoteSpec = z.infer<typeof ReelQuoteSchema>;
export type ReelCtaSpec = z.infer<typeof ReelCtaSchema>;
export type ReelWidgetShowcaseSpec = z.infer<typeof ReelWidgetShowcaseSchema>;
export type ReelSceneSpec = z.infer<typeof ReelSceneSchema>;
export type ReelSpec = z.infer<typeof ReelSpecSchema>;
export type CaptionSpec = z.infer<typeof CaptionSpecSchema>;
export type CampaignManifest = z.infer<typeof CampaignManifestSchema>;

export function parseManifestContent(raw: string, format: "json" | "yaml"): CampaignManifest {
  const parsed: unknown = format === "json" ? JSON.parse(raw) : YAML.parse(raw);
  return CampaignManifestSchema.parse(parsed);
}

export function loadManifestFile(filePath: string): CampaignManifest {
  const resolved = path.resolve(filePath);
  const raw = fs.readFileSync(resolved, "utf-8");
  const ext = path.extname(resolved).toLowerCase();
  const format: "json" | "yaml" = ext === ".json" ? "json" : "yaml";
  return parseManifestContent(raw, format);
}
