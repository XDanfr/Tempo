import { describe, expect, it, beforeEach } from "vitest";
import {
  getSeasonalTouchesEnabled,
  setSeasonalTouchesEnabled,
  SnowSimulation,
} from "../SeasonalSnow";

describe("SeasonalSnow", () => {
  beforeEach(() => {
    window.localStorage.clear();
    setSeasonalTouchesEnabled(true);
  });

  it("defaults to enabled and persists Seasonal Touches toggle", () => {
    expect(getSeasonalTouchesEnabled()).toBe(true);
    setSeasonalTouchesEnabled(false);
    expect(getSeasonalTouchesEnabled()).toBe(false);
    expect(window.localStorage.getItem("tempo-seasonal-touches")).toBe("0");
    setSeasonalTouchesEnabled(true);
    expect(getSeasonalTouchesEnabled()).toBe(true);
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
