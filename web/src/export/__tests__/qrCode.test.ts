import { describe, expect, it, vi } from "vitest";
import { drawQrCode, generateQrMatrix } from "../qrCode";

describe("export/qrCode", () => {
  it("generates a valid, deterministic square QR matrix locally with zero network calls", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const url = "https://tempo.xdan.cc/@nadia";

    const m1 = generateQrMatrix(url);
    const m2 = generateQrMatrix(url);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(m1).toEqual(m2);

    const n = m1.length;
    // Standard QR dimensions: 21 + 4*(version - 1)
    expect((n - 21) % 4).toBe(0);
    expect(n).toBeGreaterThanOrEqual(25);
    for (const row of m1) {
      expect(row.length).toBe(n);
    }

    // Verify 7x7 finder patterns at top-left, top-right, bottom-left
    const checkFinder = (top: number, left: number) => {
      for (let dr = 0; dr < 7; dr++) {
        for (let dc = 0; dc < 7; dc++) {
          const isBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
          const isCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
          expect(m1[top + dr][left + dc]).toBe(isBorder || isCenter);
        }
      }
    };
    checkFinder(0, 0);
    checkFinder(0, n - 7);
    checkFinder(n - 7, 0);

    // Dark module at (n - 8, 8)
    expect(m1[n - 8][8]).toBe(true);

    fetchSpy.mockRestore();
  });

  it("scales QR version cleanly for longer payloads and produces distinct matrices for distinct handles", () => {
    const shortMatrix = generateQrMatrix("https://tempo.xdan.cc/@a");
    const otherMatrix = generateQrMatrix("https://tempo.xdan.cc/@b");
    const longMatrix = generateQrMatrix("https://tempo.xdan.cc/@very_long_student_handle_name_2026_extended");

    expect(shortMatrix).not.toEqual(otherMatrix);
    expect(longMatrix.length).toBeGreaterThan(shortMatrix.length);
  });

  it("draws QR background and dark modules onto a 2D canvas context", () => {
    const matrix = generateQrMatrix("https://tempo.xdan.cc/@nadia");
    const fillRect = vi.fn();
    const ctx = {
      fillStyle: "",
      fillRect,
    } as unknown as CanvasRenderingContext2D;

    drawQrCode(ctx, matrix, 10, 20, 200, "#111613", "#ffffff", 2);

    let darkCount = 0;
    for (const row of matrix) {
      for (const cell of row) {
        if (cell) darkCount++;
      }
    }
    // 1 background rect + 1 rect per dark module
    expect(fillRect).toHaveBeenCalledTimes(1 + darkCount);
    expect(fillRect).toHaveBeenNthCalledWith(1, 10, 20, 200, 200);
  });
});
