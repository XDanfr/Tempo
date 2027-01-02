import type { ExportPaletteId, TempoColorRoles } from "../design/theme";

export type HolidayExportPaletteId = Exclude<
  ExportPaletteId,
  "FOREST" | "OCEAN" | "AMBER" | "RED" | "VIOLET" | "ROSE" | "MATERIAL_YOU"
>;

const HOLIDAY_IDS = new Set<string>([
  "NEW_YEARS",
  "VALENTINES",
  "ST_PATRICKS",
  "EASTER",
  "HALLOWEEN",
  "BONFIRE",
  "CHRISTMAS",
  "MIDNIGHT_GOLD",
]);

export function isHolidayExportPalette(paletteId: ExportPaletteId | undefined): paletteId is HolidayExportPaletteId {
  return paletteId != null && HOLIDAY_IDS.has(paletteId);
}

/**
 * Draws a crisp 4-leaf clover medallion centered at (cx, cy) with outer radius r.
 * Safe on lightweight mock Canvas 2D contexts without arc/save/restore.
 */
export function drawFourLeafCloverShape(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  angle = 0,
): void {
  if (typeof ctx.arc !== "function" || typeof ctx.beginPath !== "function") {
    if (typeof ctx.fillRect === "function") {
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
    return;
  }
  const offset = r * 0.42;
  const leafR = r * 0.56;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  ctx.beginPath();
  ctx.arc(cx + c * offset - s * offset, cy + s * offset + c * offset, leafR, 0, Math.PI * 2);
  ctx.arc(cx - c * offset - s * offset, cy - s * offset + c * offset, leafR, 0, Math.PI * 2);
  ctx.arc(cx - c * offset + s * offset, cy - s * offset - c * offset, leafR, 0, Math.PI * 2);
  ctx.arc(cx + c * offset + s * offset, cy + s * offset - c * offset, leafR, 0, Math.PI * 2);
  ctx.fill();
}

function drawMiniHeart(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, angle = 0): void {
  if (typeof ctx.bezierCurveTo !== "function" || typeof ctx.moveTo !== "function") return;
  ctx.save();
  if (typeof ctx.translate === "function") ctx.translate(cx, cy);
  if (typeof ctx.rotate === "function") ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(0, r * 0.78);
  ctx.bezierCurveTo(-r * 1.15, r * 0.08, -r * 1.15, -r * 0.88, -r * 0.45, -r * 0.88);
  ctx.bezierCurveTo(-r * 0.12, -r * 0.88, 0, -r * 0.55, 0, -r * 0.4);
  ctx.bezierCurveTo(0, -r * 0.55, r * 0.12, -r * 0.88, r * 0.45, -r * 0.88);
  ctx.bezierCurveTo(r * 1.15, -r * 0.88, r * 1.15, r * 0.08, 0, r * 0.78);
  if (typeof ctx.closePath === "function") ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawSnowflake(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string, lineW: number): void {
  if (typeof ctx.moveTo !== "function" || typeof ctx.lineTo !== "function") return;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineW;
  ctx.lineCap = "round";
  ctx.beginPath();
  for (let arm = 0; arm < 3; arm++) {
    const a = (arm * Math.PI) / 3;
    const dx = Math.cos(a) * r;
    const dy = Math.sin(a) * r;
    ctx.moveTo(cx - dx, cy - dy);
    ctx.lineTo(cx + dx, cy + dy);
  }
  ctx.stroke();
  if (r >= 16) {
    ctx.lineWidth = Math.max(1.2, lineW * 0.7);
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      const bx = cx + Math.cos(a) * r * 0.62;
      const by = cy + Math.sin(a) * r * 0.62;
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + Math.cos(a + 0.55) * r * 0.28, by + Math.sin(a + 0.55) * r * 0.28);
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + Math.cos(a - 0.55) * r * 0.28, by + Math.sin(a - 0.55) * r * 0.28);
    }
    ctx.stroke();
  }
  if (typeof ctx.arc === "function") {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(1.5, lineW * 0.9), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawPumpkin(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, face: boolean): void {
  if (typeof ctx.ellipse !== "function") return;
  ctx.save();
  if (typeof ctx.translate === "function") ctx.translate(cx, cy);
  // Warm glow
  if (typeof ctx.arc === "function") {
    ctx.save();
    ctx.globalAlpha = ctx.globalAlpha * 0.24;
    ctx.fillStyle = "#ff9638";
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  // Stem
  ctx.fillStyle = "#4d7c3f";
  ctx.fillRect(-r * 0.14, -r * 0.92, r * 0.28, r * 0.42);
  // Outer lobes
  ctx.fillStyle = "#e85d12";
  ctx.beginPath();
  ctx.ellipse(-r * 0.36, r * 0.08, r * 0.54, r * 0.66, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(r * 0.36, r * 0.08, r * 0.54, r * 0.66, 0, 0, Math.PI * 2);
  ctx.fill();
  // Center lobe
  ctx.fillStyle = "#ff8533";
  ctx.beginPath();
  ctx.ellipse(0, r * 0.07, r * 0.52, r * 0.7, 0, 0, Math.PI * 2);
  ctx.fill();
  // Glowing carved face on hero emblem
  if (face && typeof ctx.moveTo === "function" && typeof ctx.lineTo === "function") {
    ctx.fillStyle = "#ffe596";
    ctx.beginPath();
    ctx.moveTo(-r * 0.32, -r * 0.06);
    ctx.lineTo(-r * 0.16, -r * 0.28);
    ctx.lineTo(-r * 0.04, -r * 0.06);
    if (typeof ctx.closePath === "function") ctx.closePath();
    ctx.moveTo(r * 0.04, -r * 0.06);
    ctx.lineTo(r * 0.16, -r * 0.28);
    ctx.lineTo(r * 0.32, -r * 0.06);
    if (typeof ctx.closePath === "function") ctx.closePath();
    ctx.fill();
    if (typeof ctx.arc === "function") {
      ctx.strokeStyle = "#ffe596";
      ctx.lineWidth = Math.max(1.5, r * 0.1);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(0, r * 0.14, r * 0.3, 0.25, Math.PI - 0.25);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawEasterEgg(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, angle: number, baseColor: string, stripeColor: string, accentColor: string): void {
  if (typeof ctx.ellipse !== "function") return;
  ctx.save();
  if (typeof ctx.translate === "function") ctx.translate(cx, cy);
  if (typeof ctx.rotate === "function") ctx.rotate(angle);
  ctx.fillStyle = baseColor;
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = stripeColor;
  ctx.lineWidth = Math.max(2, rx * 0.16);
  ctx.stroke();
  if (typeof ctx.moveTo === "function" && typeof ctx.lineTo === "function") {
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = Math.max(2, rx * 0.18);
    ctx.beginPath();
    ctx.moveTo(-rx * 0.88, 0);
    ctx.lineTo(rx * 0.88, 0);
    ctx.stroke();
  }
  ctx.restore();
}

function drawFireworkBurst(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, primary: string, secondary: string): void {
  if (typeof ctx.moveTo !== "function" || typeof ctx.lineTo !== "function") return;
  ctx.save();
  ctx.lineCap = "round";
  const rays = 12;
  for (let i = 0; i < rays; i++) {
    const a = (i * Math.PI * 2) / rays;
    const inner = r * 0.22;
    const outer = i % 2 === 0 ? r : r * 0.68;
    ctx.strokeStyle = i % 2 === 0 ? primary : secondary;
    ctx.lineWidth = Math.max(1.5, r * (i % 2 === 0 ? 0.08 : 0.055));
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
    ctx.stroke();
    if (typeof ctx.arc === "function" && i % 2 === 0) {
      ctx.fillStyle = "#fff5cf";
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * (outer + r * 0.1), cy + Math.sin(a) * (outer + r * 0.1), Math.max(1.5, r * 0.065), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawFourPointSparkle(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string): void {
  if (typeof ctx.moveTo !== "function" || typeof ctx.quadraticCurveTo !== "function") return;
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.quadraticCurveTo(cx + r * 0.18, cy - r * 0.18, cx + r, cy);
  ctx.quadraticCurveTo(cx + r * 0.18, cy + r * 0.18, cx, cy + r);
  ctx.quadraticCurveTo(cx - r * 0.18, cy + r * 0.18, cx - r, cy);
  ctx.quadraticCurveTo(cx - r * 0.18, cy - r * 0.18, cx, cy - r);
  if (typeof ctx.closePath === "function") ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawDiamond(ctx: CanvasRenderingContext2D, cx: number, cy: number, rw: number, rh: number, angle: number, color: string): void {
  if (typeof ctx.moveTo !== "function" || typeof ctx.lineTo !== "function") return;
  ctx.save();
  if (typeof ctx.translate === "function") ctx.translate(cx, cy);
  if (typeof ctx.rotate === "function") ctx.rotate(angle);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -rh);
  ctx.lineTo(rw, 0);
  ctx.lineTo(0, rh);
  ctx.lineTo(-rw, 0);
  if (typeof ctx.closePath === "function") ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Renders tasteful static holiday particle accents and a matching top-right holiday
 * emblem onto exported PNG canvases when a holiday or Plus palette is selected.
 */
export function drawHolidayExportBackdrop(
  ctx: CanvasRenderingContext2D,
  paletteId: ExportPaletteId | undefined,
  width: number,
  height: number,
  _scheme: TempoColorRoles,
  padX: number,
  topMargin: number,
): void {
  if (!isHolidayExportPalette(paletteId)) return;
  if (typeof ctx.save !== "function" || typeof ctx.restore !== "function") return;

  const s = width / 1080;
  const emblemX = width - padX - Math.round(36 * s);
  const emblemY = topMargin + Math.round(34 * s);

  ctx.save();

  switch (paletteId) {
    case "CHRISTMAS": {
      ctx.globalAlpha = 0.65;
      drawSnowflake(ctx, emblemX, emblemY, 26 * s, "#7bcbff", 3.2 * s);
      ctx.globalAlpha = 0.24;
      const flakes: Array<[number, number, number]> = [
        [0.06, 0.08, 12],
        [0.88, 0.14, 10],
        [0.14, 0.92, 13],
        [0.92, 0.88, 15],
        [0.03, 0.52, 9],
        [0.97, 0.48, 11],
        [0.72, 0.04, 8],
        [0.28, 0.96, 8],
      ];
      for (const [fx, fy, r] of flakes) {
        drawSnowflake(ctx, width * fx, height * fy, r * s, "#b8e6ff", 2.0 * s);
      }
      if (typeof ctx.arc === "function") {
        ctx.fillStyle = "#e5f6ff";
        for (const [dx, dy, dr] of [[0.82, 0.08, 4], [0.18, 0.05, 3.5], [0.95, 0.72, 4.5], [0.05, 0.78, 3.8], [0.64, 0.94, 4]]) {
          ctx.beginPath();
          ctx.arc(width * dx, height * dy, dr * s, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    }

    case "HALLOWEEN": {
      ctx.globalAlpha = 0.9;
      drawPumpkin(ctx, emblemX, emblemY, 24 * s, true);
      ctx.globalAlpha = 0.28;
      drawPumpkin(ctx, width * 0.05, height * 0.92, 15 * s, false);
      drawPumpkin(ctx, width * 0.95, height * 0.86, 16 * s, false);
      if (typeof ctx.arc === "function") {
        const specks: Array<[number, number, number, string]> = [
          [0.84, 0.06, 5, "#ffd166"],
          [0.9, 0.14, 4, "#ff6d1a"],
          [0.08, 0.1, 4.5, "#ff9e43"],
          [0.96, 0.5, 4, "#ffd166"],
          [0.04, 0.56, 3.5, "#ff6d1a"],
          [0.74, 0.94, 4.5, "#ff9e43"],
        ];
        for (const [dx, dy, dr, col] of specks) {
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(width * dx, height * dy, dr * s, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    }

    case "ST_PATRICKS": {
      ctx.globalAlpha = 0.82;
      ctx.fillStyle = "#1ec96b";
      drawFourLeafCloverShape(ctx, emblemX, emblemY, 24 * s, -0.2);
      ctx.globalAlpha = 0.2;
      const clovers: Array<[number, number, number, number]> = [
        [0.05, 0.09, 14, 0.25],
        [0.95, 0.22, 12, -0.3],
        [0.04, 0.54, 11, -0.18],
        [0.96, 0.6, 13, 0.35],
        [0.09, 0.93, 15, 0.18],
        [0.92, 0.91, 14, -0.25],
      ];
      for (const [cx, cy, r, ang] of clovers) {
        ctx.fillStyle = "#1ec96b";
        drawFourLeafCloverShape(ctx, width * cx, height * cy, r * s, ang);
      }
      ctx.globalAlpha = 0.45;
      drawFourPointSparkle(ctx, width * 0.87, height * 0.05, 8 * s, "#e8c97a");
      drawFourPointSparkle(ctx, width * 0.14, height * 0.95, 7 * s, "#8cf2b5");
      break;
    }

    case "EASTER": {
      // Soft diagonal pastel stripes spanning the canvas backdrop
      if (typeof ctx.rotate === "function" && typeof ctx.translate === "function") {
        ctx.save();
        ctx.globalAlpha = 0.12;
        const stripeColors = ["#c9a7ff", "#ffd1e8", "#a9e5bb", "#ffe8a3"];
        const stripeW = 46 * s;
        ctx.translate(width / 2, height / 2);
        ctx.rotate(-0.62);
        const span = Math.hypot(width, height) * 1.15;
        let idx = 0;
        for (let sx = -span; sx < span; sx += stripeW * 2.2) {
          ctx.fillStyle = stripeColors[idx % stripeColors.length];
          ctx.fillRect(sx, -span, stripeW, span * 2);
          idx++;
        }
        ctx.restore();
      }
      ctx.globalAlpha = 0.88;
      drawEasterEgg(ctx, emblemX, emblemY, 18 * s, 23 * s, 0.18, "#ffd1e8", "#c9a7ff", "#ffe8a3");
      ctx.globalAlpha = 0.34;
      drawEasterEgg(ctx, width * 0.05, height * 0.92, 12 * s, 16 * s, -0.22, "#a9e5bb", "#c9a7ff", "#ffffff");
      drawEasterEgg(ctx, width * 0.95, height * 0.86, 13 * s, 17 * s, 0.24, "#ffe8a3", "#ffd1e8", "#c9a7ff");
      break;
    }

    case "BONFIRE": {
      ctx.globalAlpha = 0.82;
      drawFireworkBurst(ctx, emblemX, emblemY, 27 * s, "#ffd166", "#ff6b2b");
      ctx.globalAlpha = 0.28;
      drawFireworkBurst(ctx, width * 0.06, height * 0.91, 18 * s, "#ffb07a", "#ffd166");
      drawFireworkBurst(ctx, width * 0.94, height * 0.82, 20 * s, "#ffd166", "#ff6b2b");
      if (typeof ctx.arc === "function") {
        const bonfireSpecks: Array<[number, number, number, string]> = [
          [0.84, 0.05, 4, "#ffd166"],
          [0.96, 0.44, 3.5, "#ff6b2b"],
          [0.04, 0.48, 3.8, "#ffb07a"],
          [0.76, 0.94, 4, "#ffd166"],
        ];
        for (const [dx, dy, dr, col] of bonfireSpecks) {
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(width * dx, height * dy, dr * s, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    }

    case "NEW_YEARS": {
      ctx.globalAlpha = 0.85;
      drawFourPointSparkle(ctx, emblemX, emblemY, 24 * s, "#e8c97a");
      ctx.globalAlpha = 0.34;
      const diamonds: Array<[number, number, number, number, number, string]> = [
        [0.84, 0.07, 7, 11, 0.3, "#e8c97a"],
        [0.95, 0.16, 6, 9, -0.4, "#d6dce8"],
        [0.05, 0.11, 7, 10, 0.5, "#e8c97a"],
        [0.04, 0.54, 6, 9, -0.25, "#d6dce8"],
        [0.96, 0.58, 7, 10, 0.35, "#f5e4b0"],
        [0.08, 0.92, 8, 12, 0.2, "#e8c97a"],
        [0.92, 0.9, 7, 11, -0.35, "#d6dce8"],
      ];
      for (const [dx, dy, rw, rh, ang, col] of diamonds) {
        drawDiamond(ctx, width * dx, height * dy, rw * s, rh * s, ang, col);
      }
      ctx.globalAlpha = 0.48;
      drawFourPointSparkle(ctx, width * 0.14, height * 0.95, 11 * s, "#f5e4b0");
      drawFourPointSparkle(ctx, width * 0.88, height * 0.88, 12 * s, "#e8c97a");
      break;
    }

    case "VALENTINES": {
      ctx.globalAlpha = 0.82;
      ctx.fillStyle = "#ff6b9a";
      drawMiniHeart(ctx, emblemX, emblemY, 21 * s, -0.18);
      ctx.globalAlpha = 0.25;
      const hearts: Array<[number, number, number, number, string]> = [
        [0.05, 0.1, 13, 0.22, "#ff9eb5"],
        [0.95, 0.2, 11, -0.25, "#ffd6e0"],
        [0.04, 0.56, 11, -0.18, "#f06292"],
        [0.96, 0.6, 12, 0.22, "#ff9eb5"],
        [0.08, 0.92, 14, 0.16, "#ff6b9a"],
        [0.92, 0.9, 13, -0.2, "#ffd6e0"],
      ];
      for (const [hx, hy, r, ang, col] of hearts) {
        ctx.fillStyle = col;
        drawMiniHeart(ctx, width * hx, height * hy, r * s, ang);
      }
      break;
    }

    case "MIDNIGHT_GOLD": {
      ctx.globalAlpha = 0.88;
      drawFourPointSparkle(ctx, emblemX, emblemY, 24 * s, "#ffd166");
      ctx.globalAlpha = 0.34;
      const sparkles: Array<[number, number, number, string]> = [
        [0.85, 0.06, 11, "#ffe89a"],
        [0.05, 0.11, 12, "#ffd166"],
        [0.95, 0.24, 10, "#8cf2b5"],
        [0.04, 0.56, 9, "#ffd166"],
        [0.96, 0.58, 11, "#ffe89a"],
        [0.09, 0.92, 13, "#ffd166"],
        [0.91, 0.9, 13, "#8cf2b5"],
      ];
      for (const [sx, sy, r, col] of sparkles) {
        drawFourPointSparkle(ctx, width * sx, height * sy, r * s, col);
      }
      break;
    }
  }

  ctx.restore();
}
