import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { buildPlaywrightLaunchOptions } from "./browser";
import type { CapturedAsset } from "./capture";
import {
  type CampaignManifest,
  INSTAGRAM_POST_HEIGHT,
  INSTAGRAM_POST_WIDTH,
  type SlideSpec,
} from "./manifest";
import {
  buildOutfitFontFaceCss,
  loadOutfitFontDataUri,
  resolveStudioTheme,
  type StudioTheme,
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
  return `data:image/png;base64,${buf.toString("base64")}`;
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
        <span class="dot" style="background:${theme.roles.primary}"></span>
        <span class="dot" style="background:${theme.roles.tertiary}"></span>
        <span class="dot" style="background:${theme.roles.secondary}"></span>
        <span class="desktop-url">tempo.xdan.cc</span>
      </div>
      <div class="desktop-screen">
        <img src="${imageDataUri}" alt="" />
      </div>
    </div>`;
  }

  const bezelLabel = frame === "android" ? "Android" : "Tempo";
  return `<div class="device-phone" data-frame="${bezelLabel}" style="${extraStyle}">
    <div class="phone-notch"></div>
    <div class="phone-screen">
      <img src="${imageDataUri}" alt="" />
    </div>
  </div>`;
}

export function buildSlideHtml(params: {
  manifest: CampaignManifest;
  slide: SlideSpec;
  slideIndex: number;
  totalSlides: number;
  primaryCapturePath?: string;
  secondaryCapturePath?: string;
  fontDataUri?: string;
}): string {
  const { manifest, slide, slideIndex, totalSlides, primaryCapturePath, secondaryCapturePath } = params;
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

  let visualSection = "";
  if (slide.template === "split" && primaryUri && secondaryUri) {
    visualSection = `<div class="visual-split">
      ${renderDeviceFrame(primaryUri, "desktop", theme, "width: 100%; max-height: 490px;")}
      ${renderDeviceFrame(secondaryUri, "phone", theme, "width: 256px; position: absolute; right: 16px; bottom: -10px; box-shadow: 0 28px 64px rgba(0,0,0,0.45);")}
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
    visualSection = `<div class="notes-grid">${cards}</div>`;
  } else if (slide.template === "cta") {
    const swatches = theme.subjectPalette
      .slice(0, 6)
      .map(
        (s) =>
          `<span class="swatch-pill" style="background:${s.hex}; color:${s.foreground};">${escapeHtml(s.name)}</span>`,
      )
      .join("");
    visualSection = `<div class="cta-stage">
      ${primaryUri ? renderDeviceFrame(primaryUri, slide.deviceFrame, theme, "max-height: 540px;") : ""}
      <div class="swatch-row">${swatches}</div>
    </div>`;
  } else if (primaryUri) {
    const frameSizing =
      slide.deviceFrame === "desktop"
        ? "width: 100%; max-height: 620px;"
        : "width: 392px; max-height: 760px;";
    visualSection = `<div class="visual-center">
      ${renderDeviceFrame(primaryUri, slide.deviceFrame, theme, frameSizing)}
    </div>`;
  }

  const bulletsHtml =
    slide.template !== "release-notes" && slide.bullets && slide.bullets.length > 0
      ? `<ul class="bullet-list">${slide.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join("")}</ul>`
      : "";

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
      background: ${roles.background};
      color: ${roles.onBackground};
      -webkit-font-smoothing: antialiased;
    }
    .canvas {
      position: relative;
      width: ${INSTAGRAM_POST_WIDTH}px;
      height: ${INSTAGRAM_POST_HEIGHT}px;
      padding: ${margins.vertical}px ${margins.horizontal}px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 32px;
      background:
        radial-gradient(circle at 14% 10%, ${roles.primaryContainer} 0%, transparent 46%),
        radial-gradient(circle at 90% 88%, ${roles.tertiaryContainer} 0%, transparent 44%),
        ${roles.background};
    }
    .header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
    }
    .brand-pill {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      padding: 10px 20px;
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
      padding: 8px 18px;
      border-radius: ${shapes.pill};
      background: ${roles.primaryContainer};
      color: ${roles.onPrimaryContainer};
      font-size: 18px;
      font-weight: 700;
      letter-spacing: 0.04em;
    }
    .copy {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .eyebrow {
      display: inline-flex;
      align-self: flex-start;
      padding: 8px 18px;
      border-radius: ${shapes.pill};
      background: ${accentSwatch ? accentSwatch.hex : roles.secondaryContainer};
      color: ${accentSwatch ? accentSwatch.foreground : roles.onSecondaryContainer};
      font-size: 18px;
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
    }
    h1 {
      font-size: ${slide.template === "hero" ? "68px" : "56px"};
      line-height: 1.04;
      font-weight: 800;
      letter-spacing: -0.03em;
      color: ${roles.onSurface};
    }
    .body {
      font-size: 27px;
      line-height: 1.38;
      font-weight: 400;
      color: ${roles.onSurfaceVariant};
      max-width: 860px;
    }
    .bullet-list {
      list-style: none;
      display: flex;
      flex-direction: column;
      gap: 12px;
      margin-top: 8px;
    }
    .bullet-list li {
      font-size: 23px;
      line-height: 1.35;
      color: ${roles.onSurface};
      padding-left: 24px;
      position: relative;
    }
    .bullet-list li::before {
      content: "";
      position: absolute;
      left: 0;
      top: 11px;
      width: 10px;
      height: 10px;
      border-radius: 999px;
      background: ${roles.primary};
    }
    .visual-center {
      flex: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 0;
    }
    .visual-split {
      flex: 1;
      position: relative;
      display: flex;
      align-items: flex-start;
      justify-content: center;
      min-height: 0;
      padding-top: 8px;
    }
    .device-phone {
      position: relative;
      border-radius: ${shapes.xl};
      padding: 14px;
      background: ${roles.surfaceContainerHighest};
      border: 2px solid ${roles.outlineVariant};
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.35);
      overflow: hidden;
    }
    .phone-notch {
      width: 92px;
      height: 10px;
      border-radius: 999px;
      background: ${roles.surfaceContainerLowest};
      margin: 0 auto 10px;
    }
    .phone-screen {
      border-radius: ${shapes.md};
      overflow: hidden;
      background: ${roles.surface};
      aspect-ratio: 390 / 844;
    }
    .phone-screen img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      object-position: top center;
      display: block;
    }
    .device-desktop {
      border-radius: ${shapes.lg};
      background: ${roles.surfaceContainerHighest};
      border: 2px solid ${roles.outlineVariant};
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.32);
      overflow: hidden;
    }
    .desktop-chrome {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 12px 18px;
      background: ${roles.surfaceContainerHigh};
      border-bottom: 1px solid ${roles.outlineVariant};
    }
    .desktop-chrome .dot {
      width: 11px;
      height: 11px;
      border-radius: 999px;
    }
    .desktop-url {
      margin-left: 10px;
      font-size: 16px;
      font-weight: 500;
      color: ${roles.onSurfaceVariant};
    }
    .desktop-screen img {
      width: 100%;
      height: auto;
      display: block;
    }
    .frame-plain {
      border-radius: ${shapes.lg};
      overflow: hidden;
      border: 1px solid ${roles.outlineVariant};
    }
    .frame-plain img {
      width: 100%;
      height: auto;
      display: block;
    }
    .notes-grid {
      flex: 1;
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: 18px;
    }
    .note-card {
      display: flex;
      align-items: center;
      gap: 20px;
      padding: 24px 28px;
      border-radius: ${shapes.lg};
      background: ${roles.surfaceContainerHigh};
      border: 1px solid ${roles.outlineVariant};
    }
    .note-index {
      flex: none;
      width: 48px;
      height: 48px;
      border-radius: ${shapes.sm};
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 20px;
      font-weight: 800;
    }
    .note-text {
      font-size: 25px;
      line-height: 1.3;
      font-weight: 600;
      color: ${roles.onSurface};
    }
    .cta-stage {
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 28px;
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
      font-weight: 700;
    }
    .footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding-top: 8px;
      border-top: 1px solid ${roles.outlineVariant};
      font-size: 20px;
      font-weight: 500;
      color: ${roles.onSurfaceVariant};
    }
    .footer-badge {
      padding: 6px 16px;
      border-radius: ${shapes.pill};
      background: ${roles.tertiaryContainer};
      color: ${roles.onTertiaryContainer};
      font-size: 17px;
      font-weight: 700;
    }
  </style>
</head>
<body>
  <div class="canvas">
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
      ${slide.badge ? `<span class="footer-badge">${escapeHtml(slide.badge)}</span>` : `<span>Android · iOS · Web</span>`}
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

      const html = buildSlideHtml({
        manifest,
        slide,
        slideIndex: i,
        totalSlides: slides.length,
        primaryCapturePath,
        secondaryCapturePath,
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
