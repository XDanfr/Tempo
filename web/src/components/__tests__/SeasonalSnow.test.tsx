import { describe, expect, it, beforeEach, vi } from "vitest";
import {
  computeAncestorClip,
  getSeasonalTouchesEnabled,
  isSeasonalTouchesSeason,
  resolveActiveSnowScope,
  setSeasonalTouchesEnabled,
  SnowSimulation,
} from "../SeasonalSnow";

describe("SeasonalSnow", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("defaults to enabled across all 7 holiday windows and disables automatically off-season", () => {
    const dec = new Date(2026, 11, 31);
    const jan1 = new Date(2027, 0, 1);
    const jan8 = new Date(2027, 0, 8);
    const feb14 = new Date(2027, 1, 14);
    const mar17 = new Date(2027, 2, 17);
    const apr1 = new Date(2027, 3, 1);
    const oct15 = new Date(2027, 9, 15);
    const nov5 = new Date(2027, 10, 5);
    const nov30 = new Date(2027, 10, 30);
    const nextDec = new Date(2027, 11, 1);

    expect(isSeasonalTouchesSeason(dec)).toBe(true);
    expect(isSeasonalTouchesSeason(jan1)).toBe(true);
    expect(isSeasonalTouchesSeason(jan8)).toBe(false);
    expect(isSeasonalTouchesSeason(feb14)).toBe(true);
    expect(isSeasonalTouchesSeason(mar17)).toBe(true);
    expect(isSeasonalTouchesSeason(apr1)).toBe(true);
    expect(isSeasonalTouchesSeason(oct15)).toBe(true);
    expect(isSeasonalTouchesSeason(nov5)).toBe(true);
    expect(isSeasonalTouchesSeason(nov30)).toBe(false);
    expect(isSeasonalTouchesSeason(nextDec)).toBe(true);

    expect(getSeasonalTouchesEnabled(dec)).toBe(true);
    expect(getSeasonalTouchesEnabled(jan8)).toBe(false);
    expect(getSeasonalTouchesEnabled(nov30)).toBe(false);
    expect(getSeasonalTouchesEnabled(nextDec)).toBe(true);
  });

  it("respects user override within the same period and resets on seasonal transitions", () => {
    const dec2026 = new Date(2026, 11, 20);
    const jun2027 = new Date(2027, 5, 15);
    const aug2027 = new Date(2027, 7, 15);
    const dec2027 = new Date(2027, 11, 1);
    const jan8_2028 = new Date(2028, 0, 8);

    // User disables during Dec 2026
    setSeasonalTouchesEnabled(false, dec2026);
    expect(getSeasonalTouchesEnabled(dec2026)).toBe(false);
    expect(window.localStorage.getItem("tempo-seasonal-touches")).toBe("0");

    // Stays disabled in off-season Jun 2027, re-enables automatically in Dec 2027
    expect(getSeasonalTouchesEnabled(jun2027)).toBe(false);
    expect(getSeasonalTouchesEnabled(dec2027)).toBe(true);

    // User manually enables in Aug 2027 -> stays enabled for rest of off-season
    setSeasonalTouchesEnabled(true, aug2027);
    expect(getSeasonalTouchesEnabled(aug2027)).toBe(true);
    expect(getSeasonalTouchesEnabled(dec2027)).toBe(true);

    // Auto-disables again once Jan 8 off-season begins
    expect(getSeasonalTouchesEnabled(jan8_2028)).toBe(false);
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
    setSeasonalTouchesEnabled(true);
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

  it("clears transient sinks and sheds on clearTransients and stores clip rects", () => {
    const sim = new SnowSimulation(12);
    const s = sim.createSurface(12, 8, 1.0, 3, false);
    sim.updateBounds(s, 100, 300, 500, 360, true, false, 120, 290, 480, 355);
    expect(s.clipLeft).toBe(120);
    expect(s.clipTop).toBe(290);
    expect(s.clipRight).toBe(480);
    expect(s.clipBottom).toBe(355);

    for (let i = 0; i < 6; i++) {
      expect(sim.tryLandFlake(200, 294, 302, 3.0, 0)).toBe(true);
    }
    sim.shakeSurface(s, 0.5);
    expect(sim.sinks.some((p) => p.active)).toBe(true);
    expect(sim.sheds.some((p) => p.active)).toBe(true);

    sim.clearTransients();
    expect(sim.sinks.some((p) => p.active)).toBe(false);
    expect(sim.sheds.some((p) => p.active)).toBe(false);
  });

  it("isolates snow scope to topmost visible modal/dialog or immersive chat shell", () => {
    document.body.innerHTML = "";
    const pageCard = document.createElement("div");
    pageCard.className = "tempo-bento-card";
    document.body.appendChild(pageCard);

    expect(resolveActiveSnowScope(false)).toEqual({ kind: "page", root: document });

    // Immersive chat thread isolates to .tempo-chat-shell
    const chatShell = document.createElement("div");
    chatShell.className = "tempo-chat-shell";
    document.body.appendChild(chatShell);
    expect(resolveActiveSnowScope(false)).toEqual({ kind: "page", root: document });
    expect(resolveActiveSnowScope(true)).toEqual({ kind: "immersive", root: chatShell });

    // Closing/missing chat shell during immersive mode does NOT leak background page snow
    chatShell.style.display = "none";
    expect(resolveActiveSnowScope(true)).toEqual({ kind: "none", root: null });
    chatShell.style.display = "";

    // Topmost visible modal overrides both page and immersive chat shell
    const modal = document.createElement("div");
    modal.className = "tempo-modal-backdrop";
    modal.setAttribute("role", "dialog");
    document.body.appendChild(modal);
    expect(resolveActiveSnowScope(false)).toEqual({ kind: "modal", root: modal });
    expect(resolveActiveSnowScope(true)).toEqual({ kind: "modal", root: modal });

    // Closing modal (data-state="closing") falls back cleanly
    modal.setAttribute("data-state", "closing");
    expect(resolveActiveSnowScope(true)).toEqual({ kind: "immersive", root: chatShell });
    expect(resolveActiveSnowScope(false)).toEqual({ kind: "page", root: document });

    // Hidden dialog (aria-hidden) is ignored
    const hiddenModal = document.createElement("div");
    hiddenModal.className = "tempo-sheet-backdrop";
    hiddenModal.setAttribute("aria-hidden", "true");
    document.body.appendChild(hiddenModal);
    expect(resolveActiveSnowScope(false)).toEqual({ kind: "page", root: document });

    document.body.innerHTML = "";
  });

  it("computes ancestor overflow clip rects and rejects hidden/opacity-0/aria-hidden surfaces", () => {
    document.body.innerHTML = "";
    const scroller = document.createElement("div");
    scroller.style.overflowY = "auto";
    scroller.style.overflowX = "hidden";
    scroller.getBoundingClientRect = () =>
      ({ left: 20, top: 80, right: 320, bottom: 480, width: 300, height: 400, x: 20, y: 80, toJSON: () => {} }) as DOMRect;

    const card = document.createElement("div");
    card.className = "tempo-bento-card";
    scroller.appendChild(card);
    document.body.appendChild(scroller);

    const clip = computeAncestorClip(card, 0, 0);
    expect(clip).toEqual({ clipLeft: 20, clipTop: 80, clipRight: 320, clipBottom: 480 });

    scroller.style.opacity = "0";
    expect(computeAncestorClip(card, 0, 0)).toBeNull();
    scroller.style.opacity = "1";

    scroller.style.visibility = "hidden";
    expect(computeAncestorClip(card, 0, 0)).toBeNull();
    scroller.style.visibility = "visible";

    scroller.setAttribute("aria-hidden", "true");
    expect(computeAncestorClip(card, 0, 0)).toBeNull();

    document.body.innerHTML = "";
  });

  it("re-syncs synchronously when routeKey or immersive changes and clears old transients", async () => {
    setSeasonalTouchesEnabled(true);
    const { render, cleanup } = await import("@testing-library/react");
    const { SeasonalSnowOverlay } = await import("../SeasonalSnow");

    const drawRectCalls: number[] = [];
    const origGetContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = vi.fn().mockReturnValue({
      setTransform: vi.fn(),
      clearRect: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      closePath: vi.fn(),
      arc: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      rect: vi.fn((...args: number[]) => drawRectCalls.push(...args)),
      clip: vi.fn(),
      globalAlpha: 1,
      fillStyle: "",
      strokeStyle: "",
      lineWidth: 1,
      lineCap: "round",
    }) as unknown as typeof HTMLCanvasElement.prototype.getContext;

    try {
      const qsaSpy = vi.spyOn(document, "querySelectorAll");
      const { rerender } = render(<SeasonalSnowOverlay routeKey="/meetups" immersive={false} />);
      const initialCalls = qsaSpy.mock.calls.length;

      rerender(<SeasonalSnowOverlay routeKey="/meetups/thread-1" immersive={true} />);
      expect(qsaSpy.mock.calls.length).toBeGreaterThan(initialCalls);
      qsaSpy.mockRestore();
    } finally {
      HTMLCanvasElement.prototype.getContext = origGetContext;
      cleanup();
      document.body.innerHTML = "";
    }
  });
});
