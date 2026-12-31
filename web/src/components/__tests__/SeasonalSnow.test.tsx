import { describe, expect, it, beforeEach } from "vitest";
import {
  getSeasonalTouchesEnabled,
  isSeasonalTouchesSeason,
  setSeasonalTouchesEnabled,
  SnowSimulation,
} from "../SeasonalSnow";

describe("SeasonalSnow", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("defaults to enabled in December and disables automatically from Jan 1 through Nov", () => {
    const dec = new Date(2026, 11, 31);
    const jan = new Date(2027, 0, 1);
    const nov = new Date(2027, 10, 30);
    const nextDec = new Date(2027, 11, 1);

    expect(isSeasonalTouchesSeason(dec)).toBe(true);
    expect(isSeasonalTouchesSeason(jan)).toBe(false);
    expect(isSeasonalTouchesSeason(nov)).toBe(false);
    expect(isSeasonalTouchesSeason(nextDec)).toBe(true);

    expect(getSeasonalTouchesEnabled(dec)).toBe(true);
    expect(getSeasonalTouchesEnabled(jan)).toBe(false);
    expect(getSeasonalTouchesEnabled(nov)).toBe(false);
    expect(getSeasonalTouchesEnabled(nextDec)).toBe(true);
  });

  it("respects user override within the same period and resets on seasonal transitions", () => {
    const dec2026 = new Date(2026, 11, 20);
    const jan2027 = new Date(2027, 0, 1);
    const mar2027 = new Date(2027, 2, 15);
    const dec2027 = new Date(2027, 11, 1);
    const jan2028 = new Date(2028, 0, 1);

    // User disables during Dec 2026
    setSeasonalTouchesEnabled(false, dec2026);
    expect(getSeasonalTouchesEnabled(dec2026)).toBe(false);
    expect(window.localStorage.getItem("tempo-seasonal-touches")).toBe("0");

    // Stays disabled on Jan 1 2027, re-enables automatically in Dec 2027
    expect(getSeasonalTouchesEnabled(jan2027)).toBe(false);
    expect(getSeasonalTouchesEnabled(dec2027)).toBe(true);

    // User manually enables in Mar 2027 -> stays enabled for rest of off-season
    setSeasonalTouchesEnabled(true, mar2027);
    expect(getSeasonalTouchesEnabled(mar2027)).toBe(true);
    expect(getSeasonalTouchesEnabled(dec2027)).toBe(true);

    // Auto-disables again on Jan 1 2028
    expect(getSeasonalTouchesEnabled(jan2028)).toBe(false);
  });

  it("builds snow only where flakes land, smoothly interpolates, overflows, and shakes", () => {
    const sim = new SnowSimulation(34);
    const s = sim.createSurface(12, 8, 1.0, 5, false);
    sim.updateBounds(s, 100, 300, 500, 360, true, false);

    // Starts completely bare
    expect(s.totalMass).toBe(0);
    expect(Array.from(s.bins).every((b) => b === 0)).toBe(true);

    // Hit on left side builds smoothly only on the left
    const hit = sim.tryLandFlake(160, 294, 302, 2.6, 0);
    expect(hit).toBe(true);
    for (let i = 0; i < 6; i++) sim.step(0.05, 1024, 900, false);
    expect(s.totalMass).toBeGreaterThan(0);
    expect(s.bins[2]).toBeGreaterThan(0);
    expect(s.bins[s.bins.length - 1]).toBe(0);

    // Heavy buildup triggers overflow clumps
    for (let i = 0; i < 45; i++) sim.tryLandFlake(160, 280, 301, 2.8, 1);
    for (let i = 0; i < 6; i++) sim.step(0.016, 1024, 900, false);
    expect(sim.sheds.some((p) => p.active)).toBe(true);

    // Tap shake removes part of the snow
    const beforeTap = s.totalMass;
    sim.shakeSurface(s, 0.5);
    expect(s.totalMass).toBeLessThan(beforeTap);
    expect(s.totalMass).toBeGreaterThan(0);

    // Rapid scroll shakes loose snow
    const beforeScroll = s.totalMass;
    sim.updateBounds(s, 100, 240, 500, 300, true, false);
    expect(s.totalMass).toBeLessThan(beforeScroll);
  });

  it("mounts the canvas into document.body with 100% viewport sizing (never 100vh)", async () => {
    const { render, cleanup } = await import("@testing-library/react");
    const { SeasonalSnowOverlay } = await import("../SeasonalSnow");
    try {
      const { getByTestId } = render(<SeasonalSnowOverlay />);
      const canvas = getByTestId("seasonal-snow-canvas") as HTMLCanvasElement;
      expect(canvas.parentElement).toBe(document.body);
      expect(canvas.style.position).toBe("fixed");
      expect(canvas.style.width).toBe("100%");
      expect(canvas.style.height).toBe("100%");
      expect(canvas.style.height).not.toContain("vh");
    } finally {
      cleanup();
    }
  });
});
