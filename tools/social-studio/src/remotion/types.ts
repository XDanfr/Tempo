import type { BeatGrid } from "../beatGrid";
import type { FloatingLayerSpec, ReelSceneSpec } from "../manifest";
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

export interface ResolvedReelScene {
  id: string;
  kind: "intro" | "showcase" | "split" | "outro";
  eyebrow?: string;
  headline: string;
  subtitle?: string;
  badge?: string;
  deviceFrame: "phone" | "desktop" | "android" | "none";
  primaryImageUrl?: string;
  secondaryImageUrl?: string;
  layers: ResolvedFloatingLayer[];
  morph: ReelSceneSpec["morph"];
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
  safeMargins: {
    horizontal: number;
    vertical: number;
  };
  beatGrid: BeatGrid;
  scenes: ResolvedReelScene[];
};
