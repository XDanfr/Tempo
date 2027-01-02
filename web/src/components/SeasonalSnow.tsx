import { useEffect, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import type { SeasonalTheme } from "../core/model";
import { activeCalendarSeason, argbToHex, hexToArgb, lerpArgb, luminanceArgb } from "../design/theme";

const STORAGE_KEY = "tempo-seasonal-touches";
const OVERRIDE_PERIOD_KEY = "tempo-seasonal-touches-override-period";
const SURFACE_BINS = 20;
const MAX_SHED = 120;
const MAX_SINKS = 48;

const SNOW_SURFACE_SELECTOR = [
  "[data-snow-surface]",
  ".tempo-pill-btn",
  ".tempo-ext-fab",
  ".tempo-floating-nav",
  ".tempo-timetable-chip",
  ".tempo-streak-chip",
  ".tempo-choice-chip",
  ".tempo-bento-card",
  ".tempo-settings-row",
  ".tempo-dashed-card",
  ".tempo-shared-frees-pill",
  ".tempo-account-gate",
  ".tempo-day-week-pill",
  ".tempo-icon-pill",
  ".tempo-day-circle",
  ".tempo-block",
  ".tempo-stat-card",
  ".tempo-week-event",
  ".tempo-pin-banner",
  ".tempo-handle-qr-card",
  ".tempo-jump-latest-btn",
  ".tempo-ios-banner",
].join(", ");

const listeners = new Set<() => void>();

export function isSeasonalTouchesSeason(date: Date = new Date()): boolean {
  return activeCalendarSeason(date) !== null;
}

function seasonOverridePeriod(date: Date): string {
  const year = date.getFullYear();
  const season = activeCalendarSeason(date);
  return season ? `${year}-${season.toLowerCase()}` : `${year}-off`;
}

function readStored(now: Date = new Date()): boolean {
  const inSeason = isSeasonalTouchesSeason(now);
  if (typeof window === "undefined") return inSeason;
  try {
    const overridePeriod = window.localStorage.getItem(OVERRIDE_PERIOD_KEY);
    if (overridePeriod === seasonOverridePeriod(now)) {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw === "0" || raw === "false") return false;
      if (raw === "1" || raw === "true") return true;
    }
  } catch {
    // ignore storage errors
  }
  return inSeason;
}

let cachedEnabled = readStored();

export function getSeasonalTouchesEnabled(now: Date = new Date()): boolean {
  cachedEnabled = readStored(now);
  return cachedEnabled;
}

export function setSeasonalTouchesEnabled(enabled: boolean, now: Date = new Date()): void {
  cachedEnabled = enabled;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, enabled ? "1" : "0");
      window.localStorage.setItem(OVERRIDE_PERIOD_KEY, seasonOverridePeriod(now));
    } catch {
      // ignore storage errors
    }
  }
  listeners.forEach((fn) => fn());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useSeasonalTouches(): [boolean, (next: boolean) => void] {
  const enabled = useSyncExternalStore(
    subscribe,
    () => getSeasonalTouchesEnabled(),
    () => isSeasonalTouchesSeason(),
  );
  return [enabled, setSeasonalTouchesEnabled];
}

interface SnowPalette {
  flakes: [string, string, string, string];
  capFill: string;
  capHighlight: string;
  capShade: string;
  capShadeAlpha: number;
}

function parseCssHex(raw: string, fallback: string): number {
  const trimmed = raw.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return hexToArgb(trimmed);
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const expanded = `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`;
    return hexToArgb(expanded);
  }
  const rgbMatch = trimmed.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (rgbMatch) {
    const r = Number(rgbMatch[1]) & 0xff;
    const g = Number(rgbMatch[2]) & 0xff;
    const b = Number(rgbMatch[3]) & 0xff;
    return ((0xff << 24) | (r << 16) | (g << 8) | b) >>> 0;
  }
  return hexToArgb(fallback);
}

function readMaterialSnowPalette(): SnowPalette {
  const cs = typeof window !== "undefined" ? getComputedStyle(document.documentElement) : null;
  const primary = parseCssHex(cs?.getPropertyValue("--md-sys-color-primary") ?? "", "#4f6829");
  const secondary = parseCssHex(cs?.getPropertyValue("--md-sys-color-secondary") ?? "", "#586249");
  const tertiary = parseCssHex(cs?.getPropertyValue("--md-sys-color-tertiary") ?? "", "#386663");
  const primaryContainer = parseCssHex(cs?.getPropertyValue("--md-sys-color-primary-container") ?? "", "#d0ef9f");
  const onSurface = parseCssHex(cs?.getPropertyValue("--md-sys-color-on-surface") ?? "", "#e2e3d8");
  const surfaceLowest = parseCssHex(cs?.getPropertyValue("--md-sys-color-surface-container-lowest") ?? "", "#ffffff");
  const background = parseCssHex(cs?.getPropertyValue("--md-sys-color-background") ?? "", "#12140e");
  const dark = luminanceArgb(background) < 0.5;

  if (dark) {
    return {
      flakes: [
        argbToHex(lerpArgb(primary, onSurface, 0.62)),
        argbToHex(lerpArgb(secondary, onSurface, 0.58)),
        argbToHex(lerpArgb(tertiary, onSurface, 0.6)),
        argbToHex(lerpArgb(primaryContainer, onSurface, 0.72)),
      ],
      capFill: argbToHex(lerpArgb(primaryContainer, onSurface, 0.7)),
      capHighlight: argbToHex(lerpArgb(primary, onSurface, 0.9)),
      capShade: argbToHex(primary),
      capShadeAlpha: 0.3,
    };
  }
  return {
    flakes: [
      argbToHex(lerpArgb(primary, surfaceLowest, 0.24)),
      argbToHex(lerpArgb(secondary, surfaceLowest, 0.2)),
      argbToHex(lerpArgb(tertiary, surfaceLowest, 0.24)),
      argbToHex(lerpArgb(primaryContainer, primary, 0.35)),
    ],
    capFill: argbToHex(lerpArgb(primaryContainer, surfaceLowest, 0.64)),
    capHighlight: argbToHex(surfaceLowest),
    capShade: argbToHex(primary),
    capShadeAlpha: 0.25,
  };
}

export interface SnowSurface {
  id: number;
  left: number;
  top: number;
  right: number;
  bottom: number;
  clipLeft: number;
  clipTop: number;
  clipRight: number;
  clipBottom: number;
  inset: number;
  maxDepth: number;
  catchChance: number;
  seed: number;
  visible: boolean;
  positionedOnce: boolean;
  bins: Float32Array;
  targetBins: Float32Array;
  totalMass: number;
}

interface SinkPuff {
  active: boolean;
  surface: SnowSurface | null;
  relX: number;
  startOffsetY: number;
  radius: number;
  age: number;
  colorSlot: number;
}

interface ShedParticle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  alpha: number;
  colorSlot: number;
  ignoreSurfaceId: number;
}

/** Deterministic PRNG (Mulberry32) so tests and visual patterns remain crisp & fast. */
function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Self-contained physics core matching Tempo Android's dialed-in M3 Expressive snow. */
export class SnowSimulation {
  readonly surfaces: SnowSurface[] = [];
  readonly sinks: SinkPuff[];
  readonly sheds: ShedParticle[];
  readonly flakeCount: number;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly depth: Float32Array;
  readonly radius: Float32Array;
  readonly speedFrac: Float32Array;
  readonly phase: Float32Array;
  readonly swayAmp: Float32Array;
  readonly swayFreq: Float32Array;
  readonly rotation: Float32Array;
  readonly rotSpeed: Float32Array;
  readonly alpha: Float32Array;
  readonly colorSlot: Uint8Array;
  readonly kind: Uint8Array;

  private nextId = 1;
  private shedCursor = 0;
  private sinkCursor = 0;
  private relaxCounter = 0;
  private rng = makeRng(20261225);
  elapsed = 0;

  constructor(flakeCount: number) {
    this.flakeCount = flakeCount;
    this.x = new Float32Array(flakeCount);
    this.y = new Float32Array(flakeCount);
    this.depth = new Float32Array(flakeCount);
    this.radius = new Float32Array(flakeCount);
    this.speedFrac = new Float32Array(flakeCount);
    this.phase = new Float32Array(flakeCount);
    this.swayAmp = new Float32Array(flakeCount);
    this.swayFreq = new Float32Array(flakeCount);
    this.rotation = new Float32Array(flakeCount);
    this.rotSpeed = new Float32Array(flakeCount);
    this.alpha = new Float32Array(flakeCount);
    this.colorSlot = new Uint8Array(flakeCount);
    this.kind = new Uint8Array(flakeCount);

    for (let i = 0; i < flakeCount; i++) {
      const z = this.rng();
      this.depth[i] = z;
      this.x[i] = this.rng();
      this.y[i] = this.rng();
      this.radius[i] = 1.0 + z * 1.85;
      this.speedFrac[i] = 0.02 + z * 0.036;
      this.phase[i] = this.rng() * Math.PI * 2;
      this.swayAmp[i] = 4 + z * 10;
      this.swayFreq[i] = 0.45 + this.rng() * 0.7;
      this.rotation[i] = this.rng() * Math.PI * 2;
      this.rotSpeed[i] = (this.rng() - 0.5) * (0.6 + z * 0.9);
      this.alpha[i] = 0.24 + z * 0.46;
      this.colorSlot[i] = i % 4;
      this.kind[i] = z > 0.76 && i % 4 === 0 ? 2 : z > 0.42 && i % 3 === 0 ? 1 : 0;
    }

    this.sinks = Array.from({ length: MAX_SINKS }, () => ({
      active: false,
      surface: null,
      relX: 0,
      startOffsetY: 0,
      radius: 0,
      age: 0,
      colorSlot: 0,
    }));

    this.sheds = Array.from({ length: MAX_SHED }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radius: 0,
      alpha: 0,
      colorSlot: 0,
      ignoreSurfaceId: 0,
    }));
  }

  createSurface(inset: number, maxDepth: number, catchChance: number, seed: number, staticReduced = false): SnowSurface {
    const s: SnowSurface = {
      id: this.nextId++,
      left: 0,
      top: 0,
      right: 0,
      bottom: 0,
      clipLeft: -Infinity,
      clipTop: -Infinity,
      clipRight: Infinity,
      clipBottom: Infinity,
      inset,
      maxDepth,
      catchChance,
      seed,
      visible: false,
      positionedOnce: false,
      bins: new Float32Array(SURFACE_BINS),
      targetBins: new Float32Array(SURFACE_BINS),
      totalMass: 0,
    };
    if (staticReduced) {
      const localRng = makeRng(seed * 97 + 13);
      for (let i = 0; i < SURFACE_BINS; i++) {
        const edge = Math.sin(((i + 0.5) / SURFACE_BINS) * Math.PI);
        const bump = 0.35 + 0.65 * Math.pow(Math.sin(i * 0.9 + seed), 2);
        const v = maxDepth * 0.5 * edge * bump * (0.75 + localRng() * 0.35);
        s.bins[i] = v;
        s.targetBins[i] = v;
      }
      this.recalcMass(s);
    }
    this.surfaces.push(s);
    return s;
  }

  removeSurface(surface: SnowSurface): void {
    const idx = this.surfaces.indexOf(surface);
    if (idx >= 0) this.surfaces.splice(idx, 1);
  }

  clearTransients(): void {
    for (let i = 0; i < MAX_SINKS; i++) {
      this.sinks[i].active = false;
      this.sinks[i].surface = null;
    }
    for (let i = 0; i < MAX_SHED; i++) {
      this.sheds[i].active = false;
    }
  }

  updateBounds(
    s: SnowSurface,
    left: number,
    top: number,
    right: number,
    bottom: number,
    visible: boolean,
    reducedMotion: boolean,
    clipLeft = -Infinity,
    clipTop = -Infinity,
    clipRight = Infinity,
    clipBottom = Infinity,
  ): void {
    const wasPositioned = s.positionedOnce;
    const prevLeft = s.left;
    const prevTop = s.top;
    s.left = left;
    s.top = top;
    s.right = right;
    s.bottom = bottom;
    s.clipLeft = clipLeft;
    s.clipTop = clipTop;
    s.clipRight = clipRight;
    s.clipBottom = clipBottom;
    s.visible = visible;
    s.positionedOnce = true;

    if (wasPositioned && visible && !reducedMotion && s.totalMass > 4) {
      const dx = left - prevLeft;
      const dy = top - prevTop;
      const dist = Math.hypot(dx, dy);
      if (dist > 8.5 && dist < 420) {
        const strength = Math.max(0.04, Math.min(0.28, (dist - 8.5) / 68));
        this.shedFromSurface(
          s,
          strength,
          Math.max(-75, Math.min(75, dx * 1.8)),
          Math.max(-90, Math.min(100, dy * 1.2 - 14)),
          3,
        );
      }
    }
  }

  shakeSurface(s: SnowSurface, strength = 0.48): void {
    if (s.totalMass <= 1.2) return;
    this.shedFromSurface(s, strength, 0, -58, 8);
  }

  tryLandFlake(cx: number, prevY: number, curY: number, radiusPx: number, colorSlot: number): boolean {
    for (let i = 0; i < this.surfaces.length; i++) {
      const s = this.surfaces[i];
      if (!s.visible) continue;
      const w = s.right - s.left;
      const inset = Math.min(s.inset, w * 0.2);
      const uLeft = s.left + inset;
      const uRight = s.right - inset;
      if (cx < uLeft || cx > uRight || uRight - uLeft < 18) continue;

      const frac = Math.max(0, Math.min(0.999, (cx - uLeft) / (uRight - uLeft)));
      const bin = Math.min(SURFACE_BINS - 1, Math.floor(frac * SURFACE_BINS));
      const moundTopY = s.top - s.bins[bin];

      if (prevY <= moundTopY + 5 && curY >= moundTopY - 1.5) {
        if (this.rng() > s.catchChance) continue;
        this.deposit(s, bin, radiusPx * 0.36);
        const slot = this.sinks[this.sinkCursor];
        this.sinkCursor = (this.sinkCursor + 1) % MAX_SINKS;
        slot.active = true;
        slot.surface = s;
        slot.relX = cx - s.left;
        slot.startOffsetY = moundTopY - s.top;
        slot.radius = radiusPx;
        slot.age = 0;
        slot.colorSlot = colorSlot;
        return true;
      }
    }
    return false;
  }

  step(dtSec: number, width: number, height: number, calm: boolean): void {
    const dt = Math.max(0, Math.min(0.05, dtSec));
    const speedScale = calm ? 0.68 : 1;
    this.elapsed += dt;
    const gust = Math.sin(this.elapsed * 0.24) * 0.01;
    const canCollide = width > 0 && height > 0;

    for (let i = 0; i < this.flakeCount; i++) {
      const z = this.depth[i];
      const prevY = this.y[i] * height;
      this.y[i] += this.speedFrac[i] * speedScale * dt;
      this.x[i] += gust * (0.35 + z * 0.65) * speedScale * dt;
      this.rotation[i] += this.rotSpeed[i] * speedScale * dt;

      if (canCollide && z >= 0.24) {
        const sway = Math.sin(this.elapsed * this.swayFreq[i] + this.phase[i]) * this.swayAmp[i];
        const cx = this.x[i] * width + sway;
        const curY = this.y[i] * height;
        if (this.tryLandFlake(cx, prevY, curY, this.radius[i], this.colorSlot[i])) {
          this.y[i] = -0.02 - (i % 7) * 0.015;
          this.x[i] = (this.x[i] + 0.371 * (i + 1) + this.elapsed * 0.07) % 1;
          if (this.x[i] < 0) this.x[i] += 1;
          continue;
        }
      }

      if (this.y[i] > 1.04) {
        this.y[i] -= 1.08;
        this.x[i] = (this.x[i] + 0.371 * (i + 1)) % 1;
        if (this.x[i] < 0) this.x[i] += 1;
      }
      if (this.x[i] < -0.04) this.x[i] += 1.08;
      else if (this.x[i] > 1.04) this.x[i] -= 1.08;
    }

    // Sinking puffs
    for (let i = 0; i < MAX_SINKS; i++) {
      const p = this.sinks[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= 0.24) {
        p.active = false;
        p.surface = null;
      }
    }

    // Smooth gradual buildup interpolation
    const riseAlpha = Math.min(1, dt * 3.4);
    const fallAlpha = Math.min(1, dt * 9.5);
    for (let si = 0; si < this.surfaces.length; si++) {
      const s = this.surfaces[si];
      if (s.totalMass <= 0.01) continue;
      for (let b = 0; b < SURFACE_BINS; b++) {
        const diff = s.targetBins[b] - s.bins[b];
        if (Math.abs(diff) > 0.01) {
          s.bins[b] += diff * (diff > 0 ? riseAlpha : fallAlpha);
        } else {
          s.bins[b] = s.targetBins[b];
        }
      }
    }

    // Falling shed/avalanche clumps
    const gravity = 310;
    for (let i = 0; i < MAX_SHED; i++) {
      const p = this.sheds[i];
      if (!p.active) continue;
      const prevY = p.y;
      p.vy += gravity * dt;
      p.vx *= Math.max(0.75, 1 - 1.3 * dt);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.alpha -= 0.22 * dt;
      if (p.y > height + 24 || p.x < -24 || p.x > width + 24 || p.alpha <= 0.04) {
        p.active = false;
        continue;
      }
      if (p.vy > 0) {
        for (let si = 0; si < this.surfaces.length; si++) {
          const s = this.surfaces[si];
          if (!s.visible || s.id === p.ignoreSurfaceId) continue;
          const w = s.right - s.left;
          const inset = Math.min(s.inset, w * 0.2);
          const uLeft = s.left + inset;
          const uRight = s.right - inset;
          if (p.x < uLeft || p.x > uRight) continue;
          const frac = Math.max(0, Math.min(0.999, (p.x - uLeft) / (uRight - uLeft)));
          const bin = Math.min(SURFACE_BINS - 1, Math.floor(frac * SURFACE_BINS));
          const moundTopY = s.top - s.bins[bin];
          if (prevY <= moundTopY + 6 && p.y >= moundTopY) {
            this.deposit(s, bin, p.radius * 0.42);
            p.active = false;
            break;
          }
        }
      }
    }

    // Bumpy relaxation + overflow avalanche
    this.relaxCounter++;
    if (this.relaxCounter >= 3) {
      this.relaxCounter = 0;
      const maxSlope = 1.9;
      for (let si = 0; si < this.surfaces.length; si++) {
        const s = this.surfaces[si];
        if (!s.visible || s.totalMass <= 0.5) continue;
        const bins = s.targetBins;
        let changed = false;

        for (let b = 0; b < SURFACE_BINS - 1; b++) {
          const diff = bins[b] - bins[b + 1];
          if (diff > maxSlope) {
            const transfer = (diff - maxSlope) * 0.22;
            bins[b] -= transfer;
            bins[b + 1] += transfer;
            changed = true;
          } else if (diff < -maxSlope) {
            const transfer = (-diff - maxSlope) * 0.22;
            bins[b + 1] -= transfer;
            bins[b] += transfer;
            changed = true;
          }
        }

        const w = s.right - s.left;
        const inset = Math.min(s.inset, w * 0.2);
        const uLeft = s.left + inset;
        const uWidth = w - inset * 2;
        if (uWidth > 16) {
          for (let b = 0; b < SURFACE_BINS; b++) {
            const isEdge = b === 0 || b === SURFACE_BINS - 1;
            const cap = isEdge ? s.maxDepth * 0.72 : s.maxDepth;
            if (bins[b] > cap) {
              const drop = bins[b] * (0.36 + this.rng() * 0.14);
              bins[b] = Math.max(0, bins[b] - drop);
              if (b > 0) bins[b - 1] *= 0.88;
              if (b < SURFACE_BINS - 1) bins[b + 1] *= 0.88;
              changed = true;
              const px = uLeft + ((b + 0.5) / SURFACE_BINS) * uWidth;
              const py = s.top - s.bins[b];
              const dirOut = b === 0 ? -1 : b === SURFACE_BINS - 1 ? 1 : this.rng() < 0.5 ? 1 : -1;
              const clumps = 1 + (this.rng() < 0.5 ? 1 : 0);
              for (let c = 0; c < clumps; c++) {
                this.spawnShed(
                  px + (this.rng() - 0.5) * 5,
                  py,
                  dirOut * (14 + this.rng() * 26),
                  -10 + this.rng() * 18,
                  1.2 + this.rng() * 1.2,
                  s.id,
                );
              }
            }
          }
        }
        if (changed) this.recalcMass(s);
      }
    }
  }

  private deposit(s: SnowSurface, bin: number, mass: number): void {
    const bins = s.targetBins;
    bins[bin] += mass * 0.58;
    if (bin > 0) bins[bin - 1] += mass * 0.24;
    if (bin < SURFACE_BINS - 1) bins[bin + 1] += mass * 0.24;
    if (bin > 1) bins[bin - 2] += mass * 0.08;
    if (bin < SURFACE_BINS - 2) bins[bin + 2] += mass * 0.08;
    const hardCap = s.maxDepth * 1.22 + 0.8;
    for (let k = Math.max(0, bin - 2); k <= Math.min(SURFACE_BINS - 1, bin + 2); k++) {
      if (bins[k] > hardCap) bins[k] = hardCap;
    }
    this.recalcMass(s);
  }

  private shedFromSurface(s: SnowSurface, strength: number, baseVx: number, baseVy: number, maxParticles: number): void {
    const w = s.right - s.left;
    const inset = Math.min(s.inset, w * 0.2);
    const uLeft = s.left + inset;
    const uWidth = w - inset * 2;
    if (uWidth <= 12) return;
    let spawned = 0;
    for (let b = 0; b < SURFACE_BINS; b++) {
      const h = s.targetBins[b];
      if (h < 0.6) continue;
      const factor = Math.max(0.08, Math.min(0.78, strength * (0.65 + this.rng() * 0.7)));
      const removed = h * factor;
      s.targetBins[b] = Math.max(0, h - removed);
      if (spawned < maxParticles && removed > 0.45 && (this.rng() < 0.6 || spawned < 2)) {
        const px = uLeft + ((b + 0.5) / SURFACE_BINS) * uWidth;
        const py = s.top - s.bins[b];
        this.spawnShed(
          px + (this.rng() - 0.5) * 4,
          py - 0.8,
          baseVx + (this.rng() - 0.5) * 85,
          baseVy + (this.rng() - 0.5) * 40,
          1.1 + Math.min(1.4, removed * 0.55),
          s.id,
        );
        spawned++;
      }
    }
    this.recalcMass(s);
  }

  private spawnShed(x: number, y: number, vx: number, vy: number, radius: number, ignoreSurfaceId: number): void {
    const p = this.sheds[this.shedCursor];
    this.shedCursor = (this.shedCursor + 1) % MAX_SHED;
    p.active = true;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.radius = radius;
    p.alpha = 0.9;
    p.colorSlot = this.shedCursor % 4;
    p.ignoreSurfaceId = ignoreSurfaceId;
  }

  private recalcMass(s: SnowSurface): void {
    let sum = 0;
    for (let i = 0; i < SURFACE_BINS; i++) sum += Math.max(s.bins[i], s.targetBins[i]);
    s.totalMass = sum;
  }
}

function drawClover(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, angle: number): void {
  const po = r * 0.44;
  const pr = r * 0.52;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  ctx.beginPath();
  ctx.arc(cx + c * po, cy + s * po, pr, 0, Math.PI * 2);
  ctx.arc(cx - c * po, cy - s * po, pr, 0, Math.PI * 2);
  ctx.arc(cx - s * po, cy + c * po, pr, 0, Math.PI * 2);
  ctx.arc(cx + s * po, cy - c * po, pr, 0, Math.PI * 2);
  ctx.fill();
}

function drawCrystal(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, angle: number): void {
  const sw = Math.max(1.1, r * 0.34);
  ctx.lineWidth = sw;
  ctx.lineCap = "round";
  ctx.beginPath();
  for (let arm = 0; arm < 3; arm++) {
    const a = angle + (arm * Math.PI) / 3;
    const dx = Math.cos(a) * r;
    const dy = Math.sin(a) * r;
    ctx.moveTo(cx - dx, cy - dy);
    ctx.lineTo(cx + dx, cy + dy);
  }
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, sw * 0.72, 0, Math.PI * 2);
  ctx.fill();
}

function drawJackOLantern(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, angle: number): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(Math.sin(angle) * 0.2);
  // Warm glow halo
  ctx.save();
  ctx.globalAlpha *= 0.28;
  ctx.fillStyle = "#ff9638";
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.45, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // Pumpkin lobes
  ctx.fillStyle = "#ff6d1a";
  ctx.beginPath();
  ctx.ellipse(-r * 0.36, r * 0.08, r * 0.56, r * 0.68, 0, 0, Math.PI * 2);
  ctx.ellipse(r * 0.36, r * 0.08, r * 0.56, r * 0.68, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ff8a3d";
  ctx.beginPath();
  ctx.ellipse(0, r * 0.06, r * 0.54, r * 0.72, 0, 0, Math.PI * 2);
  ctx.fill();
  // Stem
  ctx.fillStyle = "#4d7c3f";
  ctx.beginPath();
  ctx.roundRect(-r * 0.14, -r * 0.92, r * 0.28, r * 0.42, r * 0.08);
  ctx.fill();
  // Tiny glowing carved eyes & grin
  if (r >= 5.2) {
    ctx.fillStyle = "#ffe596";
    ctx.beginPath();
    ctx.moveTo(-r * 0.32, -r * 0.06);
    ctx.lineTo(-r * 0.18, -r * 0.24);
    ctx.lineTo(-r * 0.08, -r * 0.06);
    ctx.closePath();
    ctx.moveTo(r * 0.32, -r * 0.06);
    ctx.lineTo(r * 0.18, -r * 0.24);
    ctx.lineTo(r * 0.08, -r * 0.06);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#ffe596";
    ctx.lineWidth = Math.max(0.8, r * 0.11);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(0, r * 0.14, r * 0.3, 0.2, Math.PI - 0.2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawEmberOrb(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, slot: number): void {
  const fills = ["#ff6d1a", "#ff9e43", "#ffd166", "#ff7f3f"];
  ctx.save();
  ctx.globalAlpha *= 0.34;
  ctx.fillStyle = fills[slot % fills.length];
  ctx.beginPath();
  ctx.arc(cx, cy, r * 2.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = fills[slot % fills.length];
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.72, 0, Math.PI * 2);
  ctx.fill();
}

function drawDiamondConfetti(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, angle: number, elapsed: number, phase: number, slot: number): void {
  const isGold = slot % 2 === 0;
  const color = isGold ? "#E8C97A" : "#D6DCE8";
  const twinkle = 0.55 + 0.45 * Math.sin(elapsed * 4.5 + phase * 3.0);
  const spinScale = Math.max(0.25, Math.abs(Math.cos(angle * 1.4)));
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle * 0.7);
  ctx.scale(spinScale, 1);
  ctx.globalAlpha *= twinkle;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -r * 1.25);
  ctx.lineTo(r * 0.8, 0);
  ctx.lineTo(0, r * 1.25);
  ctx.lineTo(-r * 0.8, 0);
  ctx.closePath();
  ctx.fill();
  // Specular highlight glint
  if (twinkle > 0.82) {
    ctx.fillStyle = "#FFFFFF";
    ctx.beginPath();
    ctx.arc(0, -r * 0.35, r * 0.25, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawHeart(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, angle: number, slot: number): void {
  const palette = ["#FF9EB5", "#FFD6E0", "#F06292", "#FFBFD0"];
  const color = palette[slot % palette.length];
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(Math.sin(angle * 0.7) * 0.24);
  // Soft rose-quartz glow
  ctx.save();
  ctx.globalAlpha *= 0.24;
  ctx.fillStyle = "#FFD6E0";
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.65, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // Smooth heart silhouette
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, r * 0.78);
  ctx.bezierCurveTo(-r * 1.15, r * 0.08, -r * 1.15, -r * 0.9, -r * 0.45, -r * 0.9);
  ctx.bezierCurveTo(-r * 0.12, -r * 0.9, 0, -r * 0.56, 0, -r * 0.42);
  ctx.bezierCurveTo(0, -r * 0.56, r * 0.12, -r * 0.9, r * 0.45, -r * 0.9);
  ctx.bezierCurveTo(r * 1.15, -r * 0.9, r * 1.15, r * 0.08, 0, r * 0.78);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawFourLeafClover(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, angle: number): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle * 0.6);
  ctx.fillStyle = "#1ec96b";
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 2);
    ctx.beginPath();
    ctx.arc(-r * 0.24, -r * 0.46, r * 0.32, 0, Math.PI * 2);
    ctx.arc(r * 0.24, -r * 0.46, r * 0.32, 0, Math.PI * 2);
    ctx.moveTo(0, 0);
    ctx.lineTo(-r * 0.48, -r * 0.36);
    ctx.lineTo(r * 0.48, -r * 0.36);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  // Tiny stem
  ctx.strokeStyle = "#148f4b";
  ctx.lineWidth = Math.max(1, r * 0.18);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(0, r * 0.12);
  ctx.quadraticCurveTo(r * 0.16, r * 0.7, r * 0.42, r * 0.95);
  ctx.stroke();
  ctx.restore();
}

function drawEasterEgg(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, angle: number, slot: number): void {
  const tints = ["#c9a7ff", "#ffd1e8", "#a9e5bb", "#ffe8a3"];
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(Math.sin(angle) * 0.32);
  ctx.fillStyle = tints[slot % tints.length];
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 0.66, r * 0.88, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.65)";
  ctx.lineWidth = Math.max(1, r * 0.16);
  ctx.beginPath();
  ctx.moveTo(-r * 0.56, 0);
  ctx.lineTo(r * 0.56, 0);
  ctx.stroke();
  ctx.restore();
}

export type AmbientSeasonMode =
  | "snow"
  | "new-years"
  | "valentines"
  | "st-patricks"
  | "easter"
  | "halloween"
  | "bonfire";

function readAmbientSeasonMode(forcedSeason?: SeasonalTheme | null): AmbientSeasonMode {
  if (forcedSeason) {
    switch (forcedSeason) {
      case "NEW_YEARS":
        return "new-years";
      case "VALENTINES":
        return "valentines";
      case "ST_PATRICKS":
        return "st-patricks";
      case "EASTER":
        return "easter";
      case "HALLOWEEN":
        return "halloween";
      case "BONFIRE":
        return "bonfire";
      case "CHRISTMAS":
      default:
        return "snow";
    }
  }
  if (typeof document === "undefined") return "snow";
  const attr = document.documentElement.getAttribute("data-tempo-season");
  if (attr === "new-years") return "new-years";
  if (attr === "valentines") return "valentines";
  if (attr === "st-patricks") return "st-patricks";
  if (attr === "easter") return "easter";
  if (attr === "halloween") return "halloween";
  if (attr === "bonfire") return "bonfire";
  return "snow";
}

interface FireworkRocket {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetY: number;
  color: string;
}

interface FireworkSpark {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  alpha: number;
  radius: number;
  color: string;
}

function drawFlake(
  ctx: CanvasRenderingContext2D,
  sim: SnowSimulation,
  i: number,
  w: number,
  h: number,
  palette: SnowPalette,
  alphaScale: number,
  seasonMode: AmbientSeasonMode,
): void {
  const sway = Math.sin(sim.elapsed * sim.swayFreq[i] + sim.phase[i]) * sim.swayAmp[i];
  const cx = sim.x[i] * w + sway;
  // Halloween embers/pumpkins and Valentine's hearts gently bubble/rise upward!
  const risesUp = seasonMode === "halloween" || seasonMode === "valentines";
  const cy = risesUp ? (1 - sim.y[i]) * h : sim.y[i] * h;
  const r = sim.radius[i];
  if (cx < -r * 6 || cx > w + r * 6 || cy < -r * 6 || cy > h + r * 6) return;

  if (seasonMode === "halloween") {
    if (i % 4 === 0) {
      ctx.globalAlpha = Math.max(0, Math.min(0.48, sim.alpha[i] * 0.62 * alphaScale));
      drawJackOLantern(ctx, cx, cy, 4.4 + sim.depth[i] * 3.8, sim.rotation[i]);
    } else if (i % 2 === 0) {
      ctx.globalAlpha = Math.max(0, Math.min(0.55, sim.alpha[i] * 0.72 * alphaScale));
      drawEmberOrb(ctx, cx, cy, 1.8 + sim.depth[i] * 2.6, sim.colorSlot[i]);
    }
    return;
  }
  if (seasonMode === "new-years") {
    ctx.globalAlpha = Math.max(0, Math.min(0.75, sim.alpha[i] * 0.9 * alphaScale));
    drawDiamondConfetti(ctx, cx, cy, 2.8 + sim.depth[i] * 3.2, sim.rotation[i], sim.elapsed, sim.phase[i], sim.colorSlot[i]);
    return;
  }
  if (seasonMode === "valentines") {
    if (i % 2 !== 0) return;
    ctx.globalAlpha = Math.max(0, Math.min(0.46, sim.alpha[i] * 0.58 * alphaScale));
    drawHeart(ctx, cx, cy, 4.0 + sim.depth[i] * 4.2, sim.rotation[i], sim.colorSlot[i]);
    return;
  }
  if (seasonMode === "st-patricks") {
    if (i % 3 !== 0) return;
    ctx.globalAlpha = Math.max(0, Math.min(0.46, sim.alpha[i] * 0.56 * alphaScale));
    drawFourLeafClover(ctx, cx, cy, 4.2 + sim.depth[i] * 3.8, sim.rotation[i]);
    return;
  }
  if (seasonMode === "easter") {
    if (i % 3 !== 0) return;
    ctx.globalAlpha = Math.max(0, Math.min(0.42, sim.alpha[i] * 0.5 * alphaScale));
    drawEasterEgg(ctx, cx, cy, 4.0 + sim.depth[i] * 3.2, sim.rotation[i], sim.colorSlot[i]);
    return;
  }
  if (seasonMode === "bonfire") {
    // Ambient drifting ember motes complement the upward firework streaks & bursts
    if (i % 2 !== 0) return;
    ctx.globalAlpha = Math.max(0, Math.min(0.42, sim.alpha[i] * 0.55 * alphaScale));
    drawEmberOrb(ctx, cx, (1 - sim.y[i]) * h, 1.4 + sim.depth[i] * 1.8, sim.colorSlot[i]);
    return;
  }

  ctx.globalAlpha = Math.max(0, Math.min(1, sim.alpha[i] * alphaScale));
  const color = palette.flakes[sim.colorSlot[i]];
  ctx.fillStyle = color;
  ctx.strokeStyle = color;

  const k = sim.kind[i];
  if (k === 0) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  } else if (k === 1) {
    drawClover(ctx, cx, cy, r * 1.15, sim.rotation[i]);
  } else {
    drawCrystal(ctx, cx, cy, r * 1.3, sim.rotation[i]);
  }
}

function drawBumpySurface(ctx: CanvasRenderingContext2D, s: SnowSurface, palette: SnowPalette): void {
  const w = s.right - s.left;
  const inset = Math.min(s.inset, w * 0.2);
  const uLeft = s.left + inset;
  const uWidth = w - inset * 2;
  if (uWidth < 14) return;

  const hasHorizClip = s.clipLeft > uLeft + 0.5 || s.clipRight < uLeft + uWidth - 0.5;
  const hasBottomClip = Number.isFinite(s.clipBottom) && s.clipBottom < s.bottom - 0.5 && s.clipBottom < s.top + 4;
  const needsClip = hasHorizClip || hasBottomClip;

  if (needsClip) {
    const cLeft = Number.isFinite(s.clipLeft) ? s.clipLeft : uLeft - 4;
    const cRight = Number.isFinite(s.clipRight) ? s.clipRight : uLeft + uWidth + 4;
    if (cRight - cLeft < 8) return;
    const cTop = s.top - s.maxDepth * 1.5 - 4;
    const cBottom = hasBottomClip ? s.clipBottom : s.bottom + 8;
    if (cBottom - cTop < 2) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(cLeft, cTop, cRight - cLeft, cBottom - cTop);
    ctx.clip();
  }

  const binW = uWidth / SURFACE_BINS;
  const bins = s.bins;
  const minDraw = 0.35;
  const maxDrape = 2.1;
  const baseEdgeY = s.top + 0.5;

  let b = 0;
  while (b < SURFACE_BINS) {
    while (b < SURFACE_BINS && bins[b] < minDraw) b++;
    if (b >= SURFACE_BINS) break;
    const start = b;
    while (b < SURFACE_BINS && bins[b] >= minDraw) b++;
    const end = b - 1;

    const segLeftX = Math.max(uLeft, uLeft + start * binW - binW * 0.25);
    const segRightX = Math.min(uLeft + uWidth, uLeft + (end + 1) * binW + binW * 0.25);

    const buildBody = (yShift: number) => {
      ctx.beginPath();
      ctx.moveTo(segLeftX, baseEdgeY + yShift);
      let prevX = segLeftX;
      let prevY = baseEdgeY + yShift;
      let maxSegH = 0;
      for (let i = start; i <= end; i++) {
        const h = bins[i];
        if (h > maxSegH) maxSegH = h;
        const bump = 0.88 + 0.24 * Math.sin(i * 2.15 + s.seed * 0.7);
        const px = uLeft + (i + 0.5) * binW;
        const py = s.top - h * bump + yShift;
        ctx.quadraticCurveTo(prevX, prevY, (prevX + px) * 0.5, (prevY + py) * 0.5);
        prevX = px;
        prevY = py;
      }
      ctx.quadraticCurveTo(prevX, prevY, segRightX, baseEdgeY + yShift);

      let backX = segRightX;
      let backY = baseEdgeY + yShift;
      for (let i = end; i >= start; i--) {
        const drape = Math.min(maxDrape, bins[i] * 0.44) * (0.78 + 0.3 * Math.cos(i * 1.9 + s.seed));
        const px = uLeft + (i + 0.5) * binW;
        const py = s.top + drape + yShift;
        ctx.quadraticCurveTo(backX, backY, (backX + px) * 0.5, (backY + py) * 0.5);
        backX = px;
        backY = py;
      }
      ctx.quadraticCurveTo(backX, backY, segLeftX, baseEdgeY + yShift);
      ctx.closePath();
      return maxSegH;
    };

    const maxSegH = buildBody(0.7);
    const densityAlpha = Math.max(0.35, Math.min(1, maxSegH / 2.4));

    ctx.globalAlpha = palette.capShadeAlpha * densityAlpha;
    ctx.fillStyle = palette.capShade;
    ctx.fill();

    buildBody(0);
    ctx.globalAlpha = 0.94 * densityAlpha;
    ctx.fillStyle = palette.capFill;
    ctx.fill();

    // Crest highlight
    ctx.beginPath();
    let prevX = segLeftX;
    let prevY = baseEdgeY;
    for (let i = start; i <= end; i++) {
      const bump = 0.88 + 0.24 * Math.sin(i * 2.15 + s.seed * 0.7);
      const px = uLeft + (i + 0.5) * binW;
      const py = s.top - bins[i] * bump;
      const midX = (prevX + px) * 0.5;
      const midY = (prevY + py) * 0.5;
      if (i === start) ctx.moveTo(midX, midY);
      else ctx.quadraticCurveTo(prevX, prevY, midX, midY);
      prevX = px;
      prevY = py;
    }
    ctx.quadraticCurveTo(prevX, prevY, (prevX + segRightX) * 0.5, (prevY + baseEdgeY) * 0.5);
    ctx.globalAlpha = 0.68 * densityAlpha;
    ctx.strokeStyle = palette.capHighlight;
    ctx.lineWidth = Math.max(0.75, 1.15 * densityAlpha);
    ctx.lineCap = "round";
    ctx.stroke();
  }

  if (needsClip) {
    ctx.restore();
  }
}

function surfaceSpecFor(el: Element): { inset: number; maxDepth: number; catchChance: number } {
  const cls = el.classList;
  if (cls.contains("tempo-bento-card") || cls.contains("tempo-dashed-card") || cls.contains("tempo-account-gate") || cls.contains("tempo-handle-qr-card") || cls.contains("tempo-ios-banner")) {
    return { inset: 22, maxDepth: 4.8, catchChance: 0.46 };
  }
  if (cls.contains("tempo-block") || cls.contains("tempo-stat-card") || cls.contains("tempo-pin-banner")) {
    return { inset: 16, maxDepth: 4.4, catchChance: 0.5 };
  }
  if (cls.contains("tempo-week-event")) {
    return { inset: 8, maxDepth: 3.4, catchChance: 0.44 };
  }
  if (cls.contains("tempo-day-week-pill") || cls.contains("tempo-floating-nav")) {
    return { inset: 24, maxDepth: 4.5, catchChance: 0.56 };
  }
  if (cls.contains("tempo-day-circle") || cls.contains("tempo-icon-pill")) {
    return { inset: 8, maxDepth: 3.6, catchChance: 0.54 };
  }
  if (cls.contains("tempo-settings-row")) {
    return { inset: 16, maxDepth: 4.0, catchChance: 0.42 };
  }
  if (cls.contains("tempo-ext-fab")) {
    return { inset: 16, maxDepth: 4.6, catchChance: 0.58 };
  }
  return { inset: 14, maxDepth: 4.2, catchChance: 0.54 };
}

const OVERLAY_SCOPE_SELECTOR = '.tempo-modal-backdrop, [role="dialog"], .tempo-sheet-backdrop';
const OVERFLOW_CLIP_RE = /(auto|scroll|hidden|clip)/;

export interface SnowScope {
  kind: "modal" | "immersive" | "page" | "none";
  root: Document | Element | null;
}

function isElementRendered(el: Element): boolean {
  if (!el.isConnected) return false;
  if (el.getAttribute("data-state") === "closing") return false;
  if (el.closest('[aria-hidden="true"]')) return false;
  let cur: Element | null = el;
  while (cur) {
    const cs = window.getComputedStyle(cur);
    if (cs.display === "none" || cs.visibility === "hidden") return false;
    const opacity = Number.parseFloat(cs.opacity || "1");
    if (Number.isFinite(opacity) && opacity <= 0.05) return false;
    cur = cur.parentElement;
  }
  return true;
}

/**
 * Determines the single active DOM scope allowed to catch & display snow:
 * 1. Topmost visible modal/dialog/sheet backdrop (completely suppresses background page snow).
 * 2. `.tempo-chat-shell` when `immersive` is true.
 * 3. The full document page otherwise.
 */
export function resolveActiveSnowScope(immersive: boolean): SnowScope {
  if (typeof document === "undefined") return { kind: "none", root: null };

  const overlays = document.querySelectorAll(OVERLAY_SCOPE_SELECTOR);
  for (let i = overlays.length - 1; i >= 0; i--) {
    const candidate = overlays[i];
    if (isElementRendered(candidate)) {
      return { kind: "modal", root: candidate };
    }
  }

  if (immersive) {
    const chatShell = document.querySelector(".tempo-chat-shell");
    if (chatShell && isElementRendered(chatShell)) {
      return { kind: "immersive", root: chatShell };
    }
    return { kind: "none", root: null };
  }

  return { kind: "page", root: document };
}

/**
 * Walks ancestors to verify true CSS visibility and compute the tightest overflow clip rect
 * in canvas-relative coordinates. Returns `null` when hidden by `display:none`,
 * `visibility:hidden`, `opacity <= 0.05`, or `[aria-hidden="true"]`.
 */
export function computeAncestorClip(
  el: Element,
  canvasLeft: number,
  canvasTop: number,
): { clipLeft: number; clipTop: number; clipRight: number; clipBottom: number } | null {
  if (!el.isConnected || el.closest('[aria-hidden="true"]')) return null;
  let clipLeft = -Infinity;
  let clipTop = -Infinity;
  let clipRight = Infinity;
  let clipBottom = Infinity;

  let cur: Element | null = el;
  while (cur) {
    const cs = window.getComputedStyle(cur);
    if (cs.display === "none" || cs.visibility === "hidden") return null;
    const opacity = Number.parseFloat(cs.opacity || "1");
    if (Number.isFinite(opacity) && opacity <= 0.05) return null;

    if (cur !== el && cur !== document.documentElement && cur !== document.body) {
      const oxClip = OVERFLOW_CLIP_RE.test(cs.overflowX || cs.overflow || "");
      const oyClip = OVERFLOW_CLIP_RE.test(cs.overflowY || cs.overflow || "");
      if (oxClip || oyClip) {
        const ar = cur.getBoundingClientRect();
        if (ar.width > 0 && ar.height > 0) {
          if (oxClip) {
            clipLeft = Math.max(clipLeft, ar.left - canvasLeft);
            clipRight = Math.min(clipRight, ar.right - canvasLeft);
          }
          if (oyClip) {
            clipTop = Math.max(clipTop, ar.top - canvasTop);
            clipBottom = Math.min(clipBottom, ar.bottom - canvasTop);
          }
        }
      }
    }
    cur = cur.parentElement;
  }

  return { clipLeft, clipTop, clipRight, clipBottom };
}

export interface SeasonalSnowOverlayProps {
  routeKey?: string;
  immersive?: boolean;
  forcedSeason?: SeasonalTheme | null;
}

export function SeasonalSnowOverlay({ routeKey, immersive = false, forcedSeason = null }: SeasonalSnowOverlayProps = {}) {
  const [enabled] = useSeasonalTouches();
  const shouldRender = enabled || (forcedSeason != null && forcedSeason !== "AUTO");
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const routeKeyRef = useRef(routeKey);
  const immersiveRef = useRef(immersive);
  const forcedSeasonRef = useRef(forcedSeason);
  const transitionSyncRef = useRef<(() => void) | null>(null);
  routeKeyRef.current = routeKey;
  immersiveRef.current = immersive;
  forcedSeasonRef.current = forcedSeason;

  useEffect(() => {
    transitionSyncRef.current?.();
  }, [routeKey, immersive, forcedSeason]);

  useEffect(() => {
    if (!shouldRender || typeof window === "undefined") return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMq = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reducedMotion = reducedMq.matches;
    const isDesktop = window.innerWidth >= 840;
    const sim = new SnowSimulation(isDesktop ? 42 : 34);
    const rockets: FireworkRocket[] = Array.from({ length: 4 }, () => ({
      active: false, x: 0, y: 0, vx: 0, vy: 0, targetY: 0, color: "#FFD166",
    }));
    const sparks: FireworkSpark[] = Array.from({ length: 84 }, () => ({
      active: false, x: 0, y: 0, vx: 0, vy: 0, alpha: 0, radius: 2, color: "#FFD166",
    }));
    let sparkCursor = 0;
    let nextLaunchTimer = 0.6;
    const fwRng = makeRng(20261105);
    const tracked = new Map<Element, SnowSurface>();
    let seedCounter = 1;
    let palette = readMaterialSnowPalette();
    let paletteTick = 0;
    let domSyncTick = 0;
    let needsDomSync = false;
    let prevScopeKind: SnowScope["kind"] = "none";
    let prevScopeRoot: Document | Element | null = null;
    let oneShotSyncRaf = 0;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let canvasLeft = 0;
    let canvasTop = 0;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let backingW = 0;
    let backingH = 0;

    // Match the canvas backing buffer strictly to the canvas's own laid-out CSS rect
    // (NOT 100vh vs window.innerHeight, which diverge on mobile browsers with dynamic
    // URL bars and stretch snow caps downward relative to DOM element bounds).
    const syncCanvasSize = (): boolean => {
      const cRect = canvas.getBoundingClientRect();
      const nextW = cRect.width > 0 ? cRect.width : window.innerWidth;
      const nextH = cRect.height > 0 ? cRect.height : window.innerHeight;
      canvasLeft = cRect.width > 0 ? cRect.left : 0;
      canvasTop = cRect.height > 0 ? cRect.top : 0;
      width = nextW;
      height = nextH;
      const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
      const nextBackingW = Math.max(1, Math.round(nextW * nextDpr));
      const nextBackingH = Math.max(1, Math.round(nextH * nextDpr));
      if (nextBackingW !== backingW || nextBackingH !== backingH || nextDpr !== dpr) {
        dpr = nextDpr;
        backingW = nextBackingW;
        backingH = nextBackingH;
        canvas.width = backingW;
        canvas.height = backingH;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        return true;
      }
      return false;
    };
    syncCanvasSize();

    interface Occluders {
      topbarBottom: number;
      navTop: number;
      chatHeaders: Map<Element, number>;
      pinBanners: Map<Element, { el: Element; bottom: number }>;
    }

    const measureOccluders = (scope: SnowScope): Occluders => {
      let topbarBottom = 0;
      let navTop = 0;
      const chatHeaders = new Map<Element, number>();
      const pinBanners = new Map<Element, { el: Element; bottom: number }>();

      if (scope.kind === "page") {
        const topbar = document.querySelector(".tempo-topbar");
        if (topbar) {
          const r = topbar.getBoundingClientRect();
          if (r.height > 0) topbarBottom = r.bottom - canvasTop;
        }
        const nav = document.querySelector(".tempo-floating-nav");
        if (nav) {
          const r = nav.getBoundingClientRect();
          if (r.height > 0) navTop = r.top - canvasTop;
        }
      }

      if (scope.root) {
        const shells: Element[] = [];
        if (scope.root instanceof Element && scope.root.matches(".tempo-chat-shell")) {
          shells.push(scope.root);
        } else {
          scope.root.querySelectorAll(".tempo-chat-shell").forEach((sh) => shells.push(sh));
        }
        for (const shell of shells) {
          const header = shell.querySelector(".tempo-chat-header");
          if (header) {
            const hr = header.getBoundingClientRect();
            if (hr.height > 0) chatHeaders.set(shell, hr.bottom - canvasTop);
          }
          const pin = shell.querySelector(".tempo-pin-banner");
          if (pin) {
            const pr = pin.getBoundingClientRect();
            if (pr.height > 0) pinBanners.set(shell, { el: pin, bottom: pr.bottom - canvasTop });
          }
        }
      }

      return { topbarBottom, navTop, chatHeaders, pinBanners };
    };

    const applyElementBounds = (
      el: Element,
      s: SnowSurface,
      scope: SnowScope,
      occluders: Occluders,
    ) => {
      const clip = computeAncestorClip(el, canvasLeft, canvasTop);
      if (!clip) {
        sim.updateBounds(s, 0, 0, 0, 0, false, reducedMotion);
        return;
      }

      const rect = el.getBoundingClientRect();
      const left = rect.left - canvasLeft;
      const top = rect.top - canvasTop;
      const right = rect.right - canvasLeft;
      const bottom = rect.bottom - canvasTop;

      const isChrome = Boolean(
        el.closest(`.tempo-topbar, .tempo-floating-nav, .tempo-fab-slot, ${OVERLAY_SCOPE_SELECTOR}`),
      );
      const hiddenUnderTopbar =
        scope.kind === "page" && !isChrome && occluders.topbarBottom > 0 && top < occluders.topbarBottom - 2;
      const hiddenUnderNav =
        scope.kind === "page" && !isChrome && occluders.navTop > 0 && top > occluders.navTop - 4;

      let hiddenUnderChatChrome = false;
      const chatShell = el.closest(".tempo-chat-shell");
      if (chatShell && !el.closest(".tempo-chat-header")) {
        const headerBottom = occluders.chatHeaders.get(chatShell);
        if (headerBottom && headerBottom > 0 && top < headerBottom - 2) {
          hiddenUnderChatChrome = true;
        }
        const pinInfo = occluders.pinBanners.get(chatShell);
        if (
          pinInfo &&
          el !== pinInfo.el &&
          !pinInfo.el.contains(el) &&
          Boolean(pinInfo.el.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) &&
          top < pinInfo.bottom - 2
        ) {
          hiddenUnderChatChrome = true;
        }
      }

      const hiddenByAncestorClip =
        (Number.isFinite(clip.clipTop) && top < clip.clipTop - 2) ||
        (Number.isFinite(clip.clipBottom) && top > clip.clipBottom - 2) ||
        (Number.isFinite(clip.clipLeft) && right <= clip.clipLeft + 4) ||
        (Number.isFinite(clip.clipRight) && left >= clip.clipRight - 4);

      const visible =
        !hiddenUnderTopbar &&
        !hiddenUnderNav &&
        !hiddenUnderChatChrome &&
        !hiddenByAncestorClip &&
        rect.width >= 24 &&
        rect.height >= 12 &&
        top >= 4 &&
        top <= height - 4 &&
        right >= 8 &&
        left <= width - 8;

      sim.updateBounds(
        s,
        left,
        top,
        right,
        bottom,
        visible,
        reducedMotion,
        clip.clipLeft,
        clip.clipTop,
        clip.clipRight,
        clip.clipBottom,
      );
    };

    const syncElements = () => {
      const scope = resolveActiveSnowScope(immersiveRef.current);
      if (scope.kind !== prevScopeKind || scope.root !== prevScopeRoot) {
        prevScopeKind = scope.kind;
        prevScopeRoot = scope.root;
        sim.clearTransients();
      }

      const occluders = measureOccluders(scope);
      const present = new Set<Element>();

      if (scope.root) {
        const collect = (el: Element) => {
          if (!el.isConnected) return;
          if (!isElementRendered(el)) return;
          present.add(el);
          let s = tracked.get(el);
          if (!s) {
            const spec = surfaceSpecFor(el);
            s = sim.createSurface(spec.inset, spec.maxDepth, spec.catchChance, seedCounter++, reducedMotion);
            tracked.set(el, s);
          }
          applyElementBounds(el, s, scope, occluders);
        };

        if (scope.root instanceof Element && scope.root.matches(SNOW_SURFACE_SELECTOR)) {
          collect(scope.root);
        }
        scope.root.querySelectorAll(SNOW_SURFACE_SELECTOR).forEach(collect);
      }

      for (const [el, s] of tracked.entries()) {
        if (!present.has(el)) {
          sim.removeSurface(s);
          tracked.delete(el);
        }
      }
    };

    const updateExistingRects = () => {
      const scope = resolveActiveSnowScope(immersiveRef.current);
      if (scope.kind !== prevScopeKind || scope.root !== prevScopeRoot) {
        syncElements();
        return;
      }
      const occluders = measureOccluders(scope);
      for (const [el, s] of tracked.entries()) {
        if (!el.isConnected) {
          sim.removeSurface(s);
          tracked.delete(el);
          continue;
        }
        applyElementBounds(el, s, scope, occluders);
      }
    };

    const stepFireworks = (dt: number) => {
      if (width <= 0 || height <= 0) return;
      nextLaunchTimer -= dt;
      if (nextLaunchTimer <= 0) {
        const slot = rockets.find((r) => !r.active);
        if (slot) {
          slot.active = true;
          slot.x = width * (0.14 + fwRng() * 0.72);
          slot.y = height + 10;
          slot.vx = (fwRng() - 0.5) * 44;
          slot.vy = -(height * (0.48 + fwRng() * 0.22));
          slot.targetY = height * (0.16 + fwRng() * 0.34);
          slot.color = fwRng() < 0.55 ? "#FFD166" : "#FF6B2B";
        }
        nextLaunchTimer = 1.1 + fwRng() * 1.3;
      }

      for (const r of rockets) {
        if (!r.active) continue;
        r.x += r.vx * dt;
        r.y += r.vy * dt;
        r.vy += 120 * dt;
        if (r.y <= r.targetY || r.vy >= -20) {
          r.active = false;
          const burstCount = 16;
          for (let k = 0; k < burstCount; k++) {
            const ang = (k / burstCount) * Math.PI * 2 + (fwRng() - 0.5) * 0.22;
            const spd = 60 + fwRng() * 105;
            const sp = sparks[sparkCursor];
            sparkCursor = (sparkCursor + 1) % sparks.length;
            sp.active = true;
            sp.x = r.x;
            sp.y = r.y;
            sp.vx = Math.cos(ang) * spd;
            sp.vy = Math.sin(ang) * spd;
            sp.alpha = 0.85;
            sp.radius = 1.6 + fwRng() * 1.6;
            sp.color = k % 3 === 0 ? "#FF6B2B" : "#FFD166";
          }
        }
      }

      for (const sp of sparks) {
        if (!sp.active) continue;
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.vx *= Math.max(0.86, 1 - 1.8 * dt);
        sp.vy = sp.vy * Math.max(0.86, 1 - 1.8 * dt) + 85 * dt;
        sp.alpha -= 0.72 * dt;
        if (sp.alpha <= 0.04) sp.active = false;
      }
    };

    const render = () => {
      ctx.clearRect(0, 0, width, height);
      const calm = document.documentElement.dataset.tempoFeel === "calm";
      const alphaScale = (calm ? 0.76 : 1) * (reducedMotion ? 0.58 : 1);
      const seasonMode = readAmbientSeasonMode(forcedSeasonRef.current);

      for (let i = 0; i < sim.flakeCount; i++) {
        if (sim.depth[i] >= 0.45) continue;
        drawFlake(ctx, sim, i, width, height, palette, alphaScale, seasonMode);
      }

      if (seasonMode === "bonfire") {
        // Upward firework launch streaks
        for (const r of rockets) {
          if (!r.active) continue;
          ctx.globalAlpha = 0.72 * alphaScale;
          ctx.strokeStyle = r.color;
          ctx.lineWidth = 2.2;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(r.x, r.y);
          ctx.lineTo(r.x - r.vx * 0.055, r.y - r.vy * 0.055);
          ctx.stroke();
        }
        // Radial sparkler gold & ember orange spark bursts
        for (const sp of sparks) {
          if (!sp.active) continue;
          ctx.globalAlpha = Math.max(0, Math.min(0.85, sp.alpha * alphaScale));
          ctx.fillStyle = sp.color;
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, sp.radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (seasonMode === "snow") {
        for (let i = 0; i < sim.surfaces.length; i++) {
          const s = sim.surfaces[i];
          if (!s.visible || s.totalMass <= 0.4) continue;
          drawBumpySurface(ctx, s, palette);
        }

        for (let i = 0; i < MAX_SINKS; i++) {
          const p = sim.sinks[i];
          if (!p.active || !p.surface || !p.surface.visible) continue;
          const frac = Math.min(1, p.age / 0.24);
          ctx.globalAlpha = (1 - frac) * 0.82;
          ctx.fillStyle = palette.flakes[p.colorSlot];
          ctx.beginPath();
          ctx.arc(p.surface.left + p.relX, p.surface.top + p.startOffsetY + frac * 3.0, p.radius * (1 - frac * 0.5), 0, Math.PI * 2);
          ctx.fill();
        }

        for (let i = 0; i < MAX_SHED; i++) {
          const p = sim.sheds[i];
          if (!p.active) continue;
          ctx.globalAlpha = Math.max(0, Math.min(1, p.alpha));
          ctx.fillStyle = palette.capFill;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      for (let i = 0; i < sim.flakeCount; i++) {
        if (sim.depth[i] < 0.45) continue;
        drawFlake(ctx, sim, i, width, height, palette, alphaScale, seasonMode);
      }
      ctx.globalAlpha = 1;
    };

    const scheduleDomSync = () => {
      needsDomSync = true;
      if (reducedMotion && !oneShotSyncRaf) {
        oneShotSyncRaf = window.requestAnimationFrame(() => {
          oneShotSyncRaf = 0;
          needsDomSync = false;
          syncElements();
          render();
        });
      }
    };

    transitionSyncRef.current = () => {
      sim.clearTransients();
      for (const [el, s] of tracked.entries()) {
        if (!el.isConnected || !isElementRendered(el)) {
          sim.removeSurface(s);
          tracked.delete(el);
        }
      }
      syncElements();
      if (reducedMotion) render();
    };

    syncElements();

    const observeTarget = document.getElementById("root") ?? document.body;
    const mutationObserver =
      typeof MutationObserver !== "undefined"
        ? new MutationObserver((records) => {
            for (let i = 0; i < records.length; i++) {
              if (records[i].target !== canvas) {
                scheduleDomSync();
                return;
              }
            }
          })
        : null;
    mutationObserver?.observe(observeTarget, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "style", "aria-hidden", "open"],
    });

    const onPointerDown = (e: PointerEvent) => {
      if (reducedMotion) return;
      const target = e.target as Element | null;
      const hit = target?.closest?.(SNOW_SURFACE_SELECTOR);
      if (hit) {
        const s = tracked.get(hit);
        if (s) sim.shakeSurface(s, 0.5);
      }
    };

    const onScroll = () => {
      syncCanvasSize();
      updateExistingRects();
    };
    const onResize = () => {
      syncCanvasSize();
      syncElements();
      if (reducedMotion) render();
    };
    const onReducedChange = (e: MediaQueryListEvent) => {
      reducedMotion = e.matches;
      if (reducedMotion) render();
    };

    const vv = window.visualViewport;
    window.addEventListener("resize", onResize, { passive: true });
    vv?.addEventListener("resize", onResize, { passive: true });
    vv?.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    document.addEventListener("pointerdown", onPointerDown, { passive: true, capture: true });
    reducedMq.addEventListener("change", onReducedChange);

    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      rafId = window.requestAnimationFrame(tick);
      if (document.visibilityState === "hidden" || reducedMotion) {
        lastTs = now;
        return;
      }
      const dt = (now - lastTs) / 1000;
      lastTs = now;

      syncCanvasSize();

      domSyncTick++;
      if (needsDomSync || domSyncTick >= 10) {
        needsDomSync = false;
        domSyncTick = 0;
        syncElements();
      } else {
        updateExistingRects();
      }

      paletteTick++;
      if (paletteTick >= 20) {
        paletteTick = 0;
        palette = readMaterialSnowPalette();
      }

      const calm = document.documentElement.dataset.tempoFeel === "calm";
      sim.step(dt, width, height, calm);
      if (readAmbientSeasonMode(forcedSeasonRef.current) === "bonfire") {
        stepFireworks(Math.max(0, Math.min(0.05, dt)));
      }
      render();
    };

    if (reducedMotion) {
      render();
    } else {
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      transitionSyncRef.current = null;
      if (rafId) window.cancelAnimationFrame(rafId);
      if (oneShotSyncRaf) window.cancelAnimationFrame(oneShotSyncRaf);
      mutationObserver?.disconnect();
      window.removeEventListener("resize", onResize);
      vv?.removeEventListener("resize", onResize);
      vv?.removeEventListener("scroll", onScroll);
      window.removeEventListener("scroll", onScroll, true);
      document.removeEventListener("pointerdown", onPointerDown, true);
      reducedMq.removeEventListener("change", onReducedChange);
    };
  }, [shouldRender]);

  if (!shouldRender) return null;

  const canvasEl = (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-testid="seasonal-snow-canvas"
      style={{
        position: "fixed",
        inset: 0,
        width: "100%",
        height: "100%",
        pointerEvents: "none",
        zIndex: 40,
      }}
    />
  );

  return typeof document !== "undefined" ? createPortal(canvasEl, document.body) : canvasEl;
}
