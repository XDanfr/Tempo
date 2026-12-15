import { describe, expect, it, vi } from "vitest";
import { ApiError, apiRequest, detectDeviceName, throwApiError } from "../api";
import { bytesResponse, emptyResponse, jsonResponse } from "../../test/httpMock";

describe("services/api", () => {
  it("sets gone and unauthorized flags on ApiError", () => {
    expect(new ApiError("missing", 404)).toMatchObject({ status: 404, gone: true, unauthorized: false });
    expect(new ApiError("deleted", 410)).toMatchObject({ status: 410, gone: true, unauthorized: false });
    expect(new ApiError("unauth", 401)).toMatchObject({ status: 401, gone: false, unauthorized: true });
    expect(new ApiError("server", 500)).toMatchObject({ status: 500, gone: false, unauthorized: false });
  });

  it("sends JSON, binary, HEAD, and cookieAuth requests via /api prefix", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse({ ok: true }, 201))
      .mockResolvedValueOnce(bytesResponse(new Uint8Array([1, 2, 3]), 200))
      .mockResolvedValueOnce(emptyResponse(200));

    const r1 = await apiRequest("/auth/login", {
      method: "POST",
      cookieAuth: true,
      json: { hello: "world" },
    });
    expect(r1.status).toBe(201);
    expect(r1.json<{ ok: boolean }>()).toEqual({ ok: true });
    const [url1, init1] = fetchSpy.mock.calls[0];
    expect(url1).toBe("/api/auth/login");
    expect(init1?.method).toBe("POST");
    expect(init1?.credentials).toBe("same-origin");
    const h1 = init1?.headers as Headers;
    expect(h1.get("X-Tempo-Auth-Mode")).toBe("cookie");
    expect(h1.get("Content-Type")).toBe("application/json");
    expect(init1?.body).toBe(JSON.stringify({ hello: "world" }));

    const r2 = await apiRequest("/me/vault", {
      method: "PUT",
      bytes: new Uint8Array([9, 8, 7]),
    });
    expect(Array.from(r2.bytes)).toEqual([1, 2, 3]);
    const h2 = fetchSpy.mock.calls[1][1]?.headers as Headers;
    expect(h2.get("Content-Type")).toBe("application/octet-stream");

    const r3 = await apiRequest("/ping", { method: "HEAD" });
    expect(r3.bytes.byteLength).toBe(0);
  });

  it("wraps network errors into ApiError with status 0", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await expect(apiRequest("/me")).rejects.toMatchObject({
      name: "ApiError",
      status: 0,
    });
  });

  it("parses JSON error bodies or falls back in throwApiError", () => {
    const jsonErr = new TextEncoder().encode(JSON.stringify({ error: "Handle already taken" }));
    expect(() => throwApiError(409, jsonErr, "fallback")).toThrow("Handle already taken");

    const nonJson = new TextEncoder().encode("<html>502</html>");
    expect(() => throwApiError(502, nonJson, "Bad gateway")).toThrow("Bad gateway");
    expect(() => throwApiError(500, nonJson)).toThrow("Something went wrong (error 500). Try again.");
  });

  it("detects OS and browser in detectDeviceName", () => {
    const origUa = navigator.userAgent;
    Object.defineProperty(navigator, "userAgent", {
      configurable: true,
      value: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36",
    });
    expect(detectDeviceName()).toBe("Mac · Chrome");

    Object.defineProperty(navigator, "userAgent", {
      configurable: true,
      value: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1",
    });
    expect(detectDeviceName()).toBe("iPhone · Safari");

    Object.defineProperty(navigator, "userAgent", {
      configurable: true,
      value: origUa,
    });
  });
});
