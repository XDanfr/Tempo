import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { buildPlaywrightLaunchOptions } from "./browser";
import type { CapturedAsset } from "./capture";
import {
  buildExpressiveBackgroundShapes,
  renderExpressiveBackgroundHtml,
} from "./expressiveShapes";
import {
  type CampaignManifest,
  type FloatingLayerSpec,
  INSTAGRAM_POST_HEIGHT,
  INSTAGRAM_POST_WIDTH,
  type SlideSpec,
} from "./manifest";
import {
  buildOutfitFontFaceCss,
  formatPresetLabel,
  loadOutfitFontDataUri,
  resolveStudioTheme,
  type StudioTheme,
  TEMPO_PRESETS,
} from "./theme";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fileToDataUri(filePath: string): string {
  const buf = fs.readFileSync(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const mime =
    ext === ".jpg" || ext === ".jpeg"
      ? "image/jpeg"
      : ext === ".webp"
        ? "image/webp"
        : ext === ".svg"
          ? "image/svg+xml"
          : "image/png";
  return `data:${mime};base64,${buf.toString("base64")}`;
}

function renderDeviceFrame(
  imageDataUri: string,
  frame: SlideSpec["deviceFrame"],
  theme: StudioTheme,
  extraStyle = "",
): string {
  if (frame === "none") {
    return `<div class="frame-plain" style="${extraStyle}">
      <img src="${imageDataUri}" alt="" />
    </div>`;
  }

  if (frame === "desktop") {
    return `<div class="device-desktop" style="${extraStyle}">
      <div class="desktop-chrome">
        <div class="desktop-dots">
          <span class="dot" style="background:${theme.roles.primary}"></span>
          <span class="dot" style="background:${theme.roles.tertiary}"></span>
          <span class="dot" style="background:${theme.roles.secondary}"></span>
        </div>
        <span class="desktop-url">tempo.xdan.cc</span>
      </div>
      <div class="desktop-screen">
        <img src="${imageDataUri}" alt="" />
      </div>
    </div>`;
  }

  const bezelLabel = frame === "android" ? "Android" : "Tempo";
  return `<div class="device-phone" data-frame="${bezelLabel}" style="${extraStyle}">
    <div class="phone-camera" aria-hidden="true"></div>
    <div class="phone-screen">
      <img src="${imageDataUri}" alt="" />
    </div>
  </div>`;
}

function floatingPositionStyle(layer: FloatingLayerSpec): string {
  const ox = layer.offsetX ?? 0;
  const oy = layer.offsetY ?? 0;
  const rot = layer.rotation ?? 0;
  const widthCss = layer.width ? `width: ${layer.width}px;` : "width: 340px;";

  switch (layer.position) {
    case "top-left":
      return `top: ${12 + oy}px; left: ${ox}px; ${widthCss} transform: rotate(${rot}deg);`;
    case "top-right":
      return `top: ${12 + oy}px; right: ${-ox}px; ${widthCss} transform: rotate(${rot}deg);`;
    case "bottom-left":
      return `bottom: ${12 - oy}px; left: ${ox}px; ${widthCss} transform: rotate(${rot}deg);`;
    case "bottom-right":
      return `bottom: ${12 - oy}px; right: ${-ox}px; ${widthCss} transform: rotate(${rot}deg);`;
    case "center-left":
      return `top: 50%; left: ${ox}px; ${widthCss} transform: translateY(calc(-50% + ${oy}px)) rotate(${rot}deg);`;
    case "center-right":
      return `top: 50%; right: ${-ox}px; ${widthCss} transform: translateY(calc(-50% + ${oy}px)) rotate(${rot}deg);`;
    case "center":
      return `top: 50%; left: 50%; ${widthCss} transform: translate(calc(-50% + ${ox}px), calc(-50% + ${oy}px)) rotate(${rot}deg);`;
  }
}

function elevationShadow(elevation: FloatingLayerSpec["elevation"], dark: boolean): string {
  if (elevation === "low") {
    return dark
      ? "0 12px 28px rgba(0, 0, 0, 0.36), 0 2px 8px rgba(0, 0, 0, 0.2)"
      : "0 10px 26px rgba(15, 24, 18, 0.14), 0 2px 8px rgba(15, 24, 18, 0.08)";
  }
  if (elevation === "medium") {
    return dark
      ? "0 20px 44px rgba(0, 0, 0, 0.44), 0 4px 12px rgba(0, 0, 0, 0.24)"
      : "0 18px 40px rgba(15, 24, 18, 0.18), 0 4px 12px rgba(15, 24, 18, 0.09)";
  }
  return dark
    ? "0 28px 64px rgba(0, 0, 0, 0.52), 0 6px 18px rgba(0, 0, 0, 0.28)"
    : "0 24px 56px rgba(15, 24, 18, 0.22), 0 6px 16px rgba(15, 24, 18, 0.1)";
}

function renderFloatingLayersHtml(
  layers: Array<{ spec: FloatingLayerSpec; imageDataUri: string }>,
  theme: StudioTheme,
): string {
  if (layers.length === 0) return "";
  return layers
    .map(({ spec, imageDataUri }) => {
      const posStyle = floatingPositionStyle(spec);
      const shadow = elevationShadow(spec.elevation, theme.dark);
      const styleClass = `floating-layer is-${spec.style}`;
      const labelHtml = spec.label
        ? `<div class="floating-layer-label">${escapeHtml(spec.label)}</div>`
        : "";
      return `<div class="${styleClass}" style="${posStyle} box-shadow: ${shadow};">
        ${labelHtml}
        <div class="floating-layer-media">
          <img src="${imageDataUri}" alt="" />
        </div>
      </div>`;
    })
    .join("\n");
}

export function buildSlideHtml(params: {
  manifest: CampaignManifest;
  slide: SlideSpec;
  slideIndex: number;
  totalSlides: number;
  primaryCapturePath?: string;
  secondaryCapturePath?: string;
  layerCapturePaths?: Record<string, string>;
  fontDataUri?: string;
}): string {
  const {
    manifest,
    slide,
    slideIndex,
    totalSlides,
    primaryCapturePath,
    secondaryCapturePath,
    layerCapturePaths = {},
  } = params;
  const theme = resolveStudioTheme(
    slide.theme ?? manifest.theme,
    slide.mode ?? manifest.mode,
    manifest.feel,
  );
  const { roles, shapes } = theme;
  const margins = manifest.carousel?.safeMargins ?? { horizontal: 84, vertical: 108 };
  const fontCss = buildOutfitFontFaceCss(params.fontDataUri ?? loadOutfitFontDataUri());
  const accentSwatch =
    slide.accentSubjectIndex !== undefined
      ? theme.subjectPalette[slide.accentSubjectIndex % theme.subjectPalette.length]
      : null;

  const primaryUri = primaryCapturePath ? fileToDataUri(primaryCapturePath) : null;
  const secondaryUri = secondaryCapturePath ? fileToDataUri(secondaryCapturePath) : null;
  const resolvedLayers = (slide.layers ?? [])
    .map((spec) => {
      const p = layerCapturePaths[spec.captureId];
      return p ? { spec, imageDataUri: fileToDataUri(p) } : null;
    })
    .filter((x): x is { spec: FloatingLayerSpec; imageDataUri: string } => x !== null);

  const floatingLayersHtml = renderFloatingLayersHtml(resolvedLayers, theme);
  const bgShapesHtml = renderExpressiveBackgroundHtml(
    buildExpressiveBackgroundShapes(slideIndex, "4:5", theme),
  );

  // Determine if a single phone should offset slightly to leave balanced room for a side cutout
  const hasLeftLayer = resolvedLayers.some(
    (l) => l.spec.position === "top-left" || l.spec.position === "bottom-left" || l.spec.position === "center-left",
  );
  const hasRightLayer = resolvedLayers.some(
    (l) => l.spec.position === "top-right" || l.spec.position === "bottom-right" || l.spec.position === "center-right",
  );
  const phoneShiftStyle =
    hasRightLayer && !hasLeftLayer
      ? "transform: translateX(-124px);"
      : hasLeftLayer && !hasRightLayer
        ? "transform: translateX(124px);"
        : "";

  let visualSection = "";
  if (slide.template === "split" && primaryUri && secondaryUri) {
    visualSection = `<div class="visual-stage visual-split">
      ${renderDeviceFrame(primaryUri, "desktop", theme, "width: 82%; max-height: 490px;")}
      ${renderDeviceFrame(secondaryUri, "phone", theme, "height: 428px; position: absolute; right: 2px; bottom: 6px; z-index: 3;")}
      ${floatingLayersHtml}
    </div>`;
  } else if (slide.template === "release-notes" && slide.bullets && slide.bullets.length > 0) {
    const cards = slide.bullets
      .map((item, idx) => {
        const swatch = theme.subjectPalette[idx % theme.subjectPalette.length];
        return `<div class="note-card">
          <span class="note-index" style="background:${swatch.hex}; color:${swatch.foreground};">0${idx + 1}</span>
          <span class="note-text">${escapeHtml(item)}</span>
        </div>`;
      })
      .join("\n");
    visualSection = `<div class="visual-stage notes-stage">
      <div class="notes-grid">${cards}</div>
      ${floatingLayersHtml}
    </div>`;
  } else if (slide.template === "themes") {
    const themeCards = TEMPO_PRESETS.map((preset) => {
      const presetTheme = resolveStudioTheme(preset, slide.mode ?? manifest.mode, manifest.feel);
      return `<div class="theme-card" style="background:${presetTheme.roles.surfaceContainerHigh}; border-color:${presetTheme.roles.outlineVariant}; color:${presetTheme.roles.onSurface};">
        <div class="theme-card-swatches">
          <span class="theme-dot" style="background:${presetTheme.roles.primary};"></span>
          <span class="theme-dot" style="background:${presetTheme.roles.tertiary};"></span>
          <span class="theme-dot" style="background:${presetTheme.roles.secondaryContainer};"></span>
        </div>
        <div class="theme-card-name">${escapeHtml(formatPresetLabel(preset))}</div>
        <div class="theme-card-chip" style="background:${presetTheme.roles.primaryContainer}; color:${presetTheme.roles.onPrimaryContainer};">Now · 24m left</div>
      </div>`;
    }).join("\n");
    visualSection = `<div class="visual-stage themes-stage">
      <div class="themes-grid">${themeCards}</div>
      ${floatingLayersHtml}
    </div>`;
  } else if (slide.template === "cta") {
    const swatches = theme.subjectPalette
      .slice(0, 6)
      .map(
        (s) =>
          `<span class="swatch-pill" style="background:${s.hex}; color:${s.foreground};">${escapeHtml(s.name)}</span>`,
      )
      .join("");
    visualSection = `<div class="visual-stage cta-stage">
      ${primaryUri ? renderDeviceFrame(primaryUri, slide.deviceFrame, theme, slide.deviceFrame === "desktop" ? "width: 100%; max-height: 480px;" : "height: 510px;") : ""}
      ${floatingLayersHtml}
      <div class="swatch-row">${swatches}</div>
    </div>`;
  } else if (primaryUri) {
    const frameSizing =
      slide.deviceFrame === "desktop"
        ? "width: 100%; max-height: 560px;"
        : `height: 100%; max-height: 615px; ${phoneShiftStyle}`;
    visualSection = `<div class="visual-stage visual-center">
      ${renderDeviceFrame(primaryUri, slide.deviceFrame, theme, frameSizing)}
      ${floatingLayersHtml}
    </div>`;
  } else if (resolvedLayers.length > 0) {
    visualSection = `<div class="visual-stage visual-layers-only">
      ${floatingLayersHtml}
    </div>`;
  }

  const bulletsHtml =
    slide.template !== "release-notes" && slide.bullets && slide.bullets.length > 0
      ? `<ul class="bullet-list">${slide.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join("")}</ul>`
      : "";

  const bezelBg = theme.dark ? "#171c18" : "#1f2421";
  const bezelBorder = theme.dark ? "rgba(255, 255, 255, 0.14)" : "rgba(18, 26, 20, 0.16)";
  const deviceShadow = theme.dark
    ? "0 28px 68px rgba(0, 0, 0, 0.48), 0 6px 20px rgba(0, 0, 0, 0.28)"
    : "0 24px 58px rgba(15, 24, 18, 0.18), 0 6px 18px rgba(15, 24, 18, 0.08)";

  const footerBadgeText = slide.badge ?? `${formatPresetLabel(theme.preset)} · Android, iOS & Web`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <style>
    ${fontCss}
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: ${INSTAGRAM_POST_WIDTH}px;
      height: ${INSTAGRAM_POST_HEIGHT}px;
      overflow: hidden;
      font-family: "Outfit", -apple-system, BlinkMacSystemFont, sans-serif;
      background: ${roles.surface};
      color: ${roles.onSurface};
      -webkit-font-smoothing: antialiased;
    }
    .canvas {
      position: relative;
      width: ${INSTAGRAM_POST_WIDTH}px;
      height: ${INSTAGRAM_POST_HEIGHT}px;
      padding: ${margins.vertical}px ${margins.horizontal}px;
      background:
        radial-gradient(circle at 12% 8%, ${roles.surfaceContainerLow} 0%, transparent 54%),
        ${roles.surface};
      overflow: hidden;
    }
    .m3-bg-layer {
      position: absolute;
      inset: 0;
      z-index: 0;
      pointer-events: none;
      overflow: hidden;
    }
    .m3-bg-shape {
      position: absolute;
      display: block;
    }
    .content-shell {
      position: relative;
      z-index: 1;
      width: 100%;
      height: 100%;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 26px;
    }
    .header {
      flex: none;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
    }
    .brand-pill {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      padding: 10px 22px;
      border-radius: ${shapes.pill};
      background: ${roles.surfaceContainerHigh};
      border: 1px solid ${roles.outlineVariant};
      font-size: 20px;
      font-weight: 600;
      letter-spacing: -0.01em;
      color: ${roles.onSurface};
    }
    .brand-dot {
      width: 12px;
      height: 12px;
      border-radius: 999px;
      background: ${accentSwatch ? accentSwatch.hex : roles.primary};
    }
    .slide-counter {
      padding: 9px 18px;
      border-radius: ${shapes.pill};
      background: ${roles.secondaryContainer};
      color: ${roles.onSecondaryContainer};
      font-size: 18px;
      font-weight: 700;
      letter-spacing: -0.01em;
    }
    .copy {
      flex: none;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .eyebrow {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      align-self: flex-start;
      padding: 8px 20px;
      border-radius: ${shapes.pill};
      background: ${accentSwatch ? accentSwatch.hex : roles.primaryContainer};
      color: ${accentSwatch ? accentSwatch.foreground : roles.onPrimaryContainer};
      font-size: 19px;
      font-weight: 600;
      letter-spacing: -0.01em;
    }
    h1 {
      font-size: ${slide.template === "hero" ? "64px" : "54px"};
      line-height: 1.04;
      font-weight: 800;
      letter-spacing: -0.035em;
      color: ${roles.onSurface};
    }
    .body {
      font-size: 25px;
      line-height: 1.38;
      font-weight: 400;
      color: ${roles.onSurfaceVariant};
      max-width: 860px;
    }
    .bullet-list {
      list-style: none;
      display: flex;
      flex-direction: column;
      gap: 10px;
      margin-top: 4px;
    }
    .bullet-list li {
      font-size: 22px;
      line-height: 1.35;
      color: ${roles.onSurface};
      padding-left: 24px;
      position: relative;
    }
    .bullet-list li::before {
      content: "";
      position: absolute;
      left: 0;
      top: 10px;
      width: 10px;
      height: 10px;
      border-radius: 999px;
      background: ${roles.primary};
    }
    .visual-stage {
      flex: 1;
      min-height: 0;
      position: relative;
      width: 100%;
    }
    .visual-center {
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .visual-split {
      display: flex;
      align-items: flex-start;
      justify-content: flex-start;
      padding-top: 6px;
    }
    .visual-layers-only {
      display: block;
    }
    .device-phone {
      position: relative;
      display: inline-flex;
      border-radius: 38px;
      padding: 7px;
      background: ${bezelBg};
      border: 1.5px solid ${bezelBorder};
      box-shadow: ${deviceShadow};
    }
    .phone-camera {
      position: absolute;
      top: 13px;
      left: 50%;
      transform: translateX(-50%);
      width: 10px;
      height: 10px;
      border-radius: 999px;
      background: rgba(0, 0, 0, 0.55);
      border: 1px solid rgba(255, 255, 255, 0.14);
      z-index: 2;
    }
    .phone-screen {
      height: 100%;
      aspect-ratio: 390 / 844;
      border-radius: 31px;
      overflow: hidden;
      background: ${roles.surface};
    }
    .phone-screen img {
      width: 100%;
      height: 100%;
      object-fit: contain;
      display: block;
    }
    .device-desktop {
      border-radius: 24px;
      background: ${roles.surfaceContainerHigh};
      border: 1.5px solid ${roles.outlineVariant};
      box-shadow: ${deviceShadow};
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }
    .desktop-chrome {
      flex: none;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 9px 16px;
      background: ${roles.surfaceContainerHighest};
      border-bottom: 1px solid ${roles.outlineVariant};
    }
    .desktop-dots {
      display: inline-flex;
      align-items: center;
      gap: 7px;
    }
    .desktop-chrome .dot {
      width: 9px;
      height: 9px;
      border-radius: 999px;
    }
    .desktop-url {
      padding: 3px 14px;
      border-radius: 999px;
      background: ${roles.surfaceContainerLow};
      font-size: 14px;
      font-weight: 500;
      color: ${roles.onSurfaceVariant};
    }
    .desktop-screen {
      flex: 1;
      min-height: 0;
      overflow: hidden;
    }
    .desktop-screen img {
      width: 100%;
      height: auto;
      display: block;
    }
    .frame-plain {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      max-width: 100%;
      max-height: 600px;
      border-radius: ${shapes.xl};
      overflow: hidden;
      border: 1.5px solid ${roles.outlineVariant};
      background: ${roles.surfaceContainerHigh};
      box-shadow: ${deviceShadow};
    }
    .frame-plain img {
      max-width: 100%;
      max-height: 596px;
      width: auto;
      height: auto;
      object-fit: contain;
      display: block;
    }
    .floating-layer {
      position: absolute;
      z-index: 4;
      background: ${roles.surfaceContainerHigh};
      border: 1.5px solid ${roles.outlineVariant};
      padding: 6px;
    }
    .floating-layer.is-card {
      border-radius: 26px;
    }
    .floating-layer.is-pill {
      border-radius: 9999px;
    }
    .floating-layer.is-bare {
      padding: 0;
      border: none;
      background: transparent;
      border-radius: 22px;
    }
    .floating-layer-media {
      border-radius: 20px;
      overflow: hidden;
      background: ${roles.surfaceContainer};
    }
    .floating-layer.is-pill .floating-layer-media {
      border-radius: 9999px;
    }
    .floating-layer-media img {
      width: 100%;
      height: auto;
      display: block;
    }
    .floating-layer-label {
      position: absolute;
      top: -15px;
      left: 16px;
      padding: 5px 14px;
      border-radius: 9999px;
      background: ${roles.primaryContainer};
      color: ${roles.onPrimaryContainer};
      border: 1px solid ${roles.outlineVariant};
      font-size: 15px;
      font-weight: 600;
      letter-spacing: -0.01em;
      white-space: nowrap;
      z-index: 5;
    }
    .notes-stage {
      display: flex;
      flex-direction: column;
      justify-content: center;
    }
    .notes-grid {
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: 16px;
    }
    .note-card {
      display: flex;
      align-items: center;
      gap: 20px;
      padding: 22px 26px;
      border-radius: ${shapes.xl};
      background: ${roles.surfaceContainer};
      border: 1px solid ${roles.outlineVariant};
    }
    .note-index {
      flex: none;
      width: 48px;
      height: 48px;
      border-radius: ${shapes.md};
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 19px;
      font-weight: 700;
    }
    .note-text {
      font-size: 24px;
      line-height: 1.32;
      font-weight: 600;
      color: ${roles.onSurface};
    }
    .themes-stage {
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .themes-grid {
      width: 100%;
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 18px;
    }
    .theme-card {
      display: flex;
      flex-direction: column;
      gap: 14px;
      padding: 24px 26px;
      border-radius: ${shapes.xl};
      border: 1.5px solid ${roles.outlineVariant};
      box-shadow: ${deviceShadow};
    }
    .theme-card-swatches {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .theme-dot {
      width: 22px;
      height: 22px;
      border-radius: 999px;
      display: inline-block;
    }
    .theme-card-name {
      font-size: 28px;
      font-weight: 700;
      letter-spacing: -0.02em;
    }
    .theme-card-chip {
      align-self: flex-start;
      padding: 7px 16px;
      border-radius: ${shapes.pill};
      font-size: 16px;
      font-weight: 600;
    }
    .cta-stage {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 24px;
    }
    .swatch-row {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 12px;
    }
    .swatch-pill {
      padding: 10px 20px;
      border-radius: ${shapes.pill};
      font-size: 18px;
      font-weight: 600;
    }
    .footer {
      flex: none;
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 12px 22px;
      border-radius: ${shapes.pill};
      background: ${roles.surfaceContainerLow};
      border: 1px solid ${roles.outlineVariant};
      font-size: 19px;
      font-weight: 500;
      color: ${roles.onSurfaceVariant};
    }
    .footer-badge {
      padding: 6px 16px;
      border-radius: ${shapes.pill};
      background: ${roles.tertiaryContainer};
      color: ${roles.onTertiaryContainer};
      font-size: 17px;
      font-weight: 600;
    }
  </style>
</head>
<body>
  <div class="canvas">
    ${bgShapesHtml}
    <div class="content-shell">
      <div class="header">
        <div class="brand-pill">
          <span class="brand-dot"></span>
          <span>Tempo${manifest.version ? ` ${escapeHtml(manifest.version)}` : ""}</span>
        </div>
        ${totalSlides > 1 ? `<div class="slide-counter">${slideIndex + 1} / ${totalSlides}</div>` : ""}
      </div>

      <div class="copy">
        ${slide.eyebrow ? `<div class="eyebrow">${escapeHtml(slide.eyebrow)}</div>` : ""}
        <h1>${escapeHtml(slide.headline)}</h1>
        ${slide.body ? `<p class="body">${escapeHtml(slide.body)}</p>` : ""}
        ${bulletsHtml}
      </div>

      ${visualSection}

      <div class="footer">
        <span>${escapeHtml(manifest.brandHandle)}</span>
        <span class="footer-badge">${escapeHtml(footerBadgeText)}</span>
      </div>
    </div>
  </div>
</body>
</html>`;
}

export async function renderCarouselSlides(
  manifest: CampaignManifest,
  captures: Map<string, CapturedAsset>,
  outputDir: string,
): Promise<string[]> {
  if (!manifest.carousel || !manifest.carousel.enabled) {
    return [];
  }

  fs.mkdirSync(outputDir, { recursive: true });
  const fontDataUri = loadOutfitFontDataUri();
  const browser = await chromium.launch(buildPlaywrightLaunchOptions());
  const outputFiles: string[] = [];

  try {
    const context = await browser.newContext({
      viewport: { width: INSTAGRAM_POST_WIDTH, height: INSTAGRAM_POST_HEIGHT },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();

    const slides = manifest.carousel.slides;
    for (let i = 0; i < slides.length; i++) {
      const slide = slides[i];
      const primaryCapturePath = slide.captureId ? captures.get(slide.captureId)?.filePath : undefined;
      const secondaryCapturePath = slide.secondaryCaptureId
        ? captures.get(slide.secondaryCaptureId)?.filePath
        : undefined;
      const layerCapturePaths: Record<string, string> = {};
      for (const layer of slide.layers ?? []) {
        const asset = captures.get(layer.captureId);
        if (asset) {
          layerCapturePaths[layer.captureId] = asset.filePath;
        }
      }

      const html = buildSlideHtml({
        manifest,
        slide,
        slideIndex: i,
        totalSlides: slides.length,
        primaryCapturePath,
        secondaryCapturePath,
        layerCapturePaths,
        fontDataUri,
      });

      await page.setContent(html, { waitUntil: "load" });
      await page.evaluate(() => document.fonts.ready);

      const paddedIndex = String(i + 1).padStart(2, "0");
      const outPath = path.join(outputDir, `slide-${paddedIndex}-${slide.id}.png`);
      await page.screenshot({ path: outPath, type: "png" });
      outputFiles.push(outPath);
    }

    await context.close();
  } finally {
    await browser.close();
  }

  return outputFiles;
}
