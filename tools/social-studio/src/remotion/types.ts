import type { BeatGrid } from "../beatGrid";
import type { FloatingLayerSpec, ReelCtaSpec, ReelQuoteSpec, ReelSceneSpec } from "../manifest";
import type { StudioTheme } from "../themeTokens";

export interface ResolvedFloatingLayer {
  captureId: string;
  imageUrl: string;
  position: FloatingLayerSpec["position"];
  width?: number;
  offsetX: number;
  offsetY: number;
  rotation: number;
  label?: string;
  elevation: FloatingLayerSpec["elevation"];
  style: FloatingLayerSpec["style"];
}

export type LiveWebView =
  | "now"
  | "timetable-day"
  | "timetable-week"
  | "meetups"
  | "chat"
  | "groups"
  | "compare";

export interface ResolvedReelScene {
  id: string;
  kind: "intro" | "showcase" | "split" | "outro";
  eyebrow?: string;
  headline: string;
  subtitle?: string;
  badge?: string;
  quote?: ReelQuoteSpec;
  cta?: ReelCtaSpec;
  deviceFrame: "phone" | "desktop" | "android" | "none";
  primaryImageUrl?: string;
  secondaryImageUrl?: string;
  /** Native 1:1 Tempo Web screen to render inside the primary device frame (replaces static Web screenshots) */
  liveView?: LiveWebView;
  /** Native 1:1 Tempo Web screen to render inside the secondary device frame in split scenes */
  secondaryLiveView?: LiveWebView;
  /** Hides the Web-only "Check in" button when framing Android-style views */
  hideCheckInButton?: boolean;
  layers: ResolvedFloatingLayer[];
  morph: ReelSceneSpec["morph"];
  widgetShowcase?: ReelSceneSpec["widgetShowcase"];
  theme: StudioTheme;
  startFrame: number;
  durationInFrames: number;
}

export type TempoReelProps = {
  [key: string]: unknown;
  title: string;
  version?: string;
  brandHandle: string;
  fontUrl: string;
  audioUrl?: string;
  /** Local server hosting the actual Tempo Web build for the release trailer. */
  webUrl?: string;
  safeMargins: {
    horizontal: number;
    vertical: number;
  };
  beatGrid: BeatGrid;
  scenes: ResolvedReelScene[];
};
