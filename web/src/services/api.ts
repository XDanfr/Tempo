export class ApiError extends Error {
  public readonly status: number;
  public readonly gone: boolean;
  public readonly unauthorized: boolean;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.gone = status === 404 || status === 410;
    this.unauthorized = status === 401;
  }
}

export interface ApiRequestOptions {
  method?: "GET" | "HEAD" | "POST" | "PUT" | "PATCH" | "DELETE";
  json?: unknown;
  bytes?: Uint8Array;
  headers?: Record<string, string>;
  cookieAuth?: boolean;
  timeoutMs?: number;
}

export interface ApiResponse {
  status: number;
  headers: Headers;
  bytes: Uint8Array;
  text: () => string;
  json: <T = unknown>() => T;
}

const utf8Decoder = new TextDecoder("utf-8");
const DEFAULT_TIMEOUT_MS = 15_000;

export async function apiRequest(path: string, opts: ApiRequestOptions = {}): Promise<ApiResponse> {
  const headers = new Headers(opts.headers);
  if (opts.cookieAuth) {
    headers.set("X-Tempo-Auth-Mode", "cookie");
  }

  let body: BodyInit | undefined;
  if (opts.json !== undefined) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(opts.json);
  } else if (opts.bytes !== undefined) {
    headers.set("Content-Type", "application/octet-stream");
    const buf = new ArrayBuffer(opts.bytes.byteLength);
    new Uint8Array(buf).set(opts.bytes);
    body = buf;
  }

  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const controller = new AbortController();
  let timedOut = false;
  const timer =
    timeoutMs > 0
      ? setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeoutMs)
      : null;

  let res: Response;
  let bytes: Uint8Array;
  try {
    res = await fetch(`/api${path}`, {
      method: opts.method ?? "GET",
      credentials: "same-origin",
      headers,
      body,
      signal: controller.signal,
    });
    bytes = opts.method === "HEAD" ? new Uint8Array(0) : new Uint8Array(await res.arrayBuffer());
  } catch {
    if (timedOut) {
      throw new ApiError("Request timed out. Check your connection and try again.", 0);
    }
    throw new ApiError("Couldn't reach Tempo. Check your connection and try again.", 0);
  } finally {
    if (timer !== null) clearTimeout(timer);
  }

  const text = () => utf8Decoder.decode(bytes);
  return {
    status: res.status,
    headers: res.headers,
    bytes,
    text,
    json: <T = unknown>() => JSON.parse(text()) as T,
  };
}

export function throwApiError(status: number, bytes: Uint8Array, fallback?: string): never {
  let msg = fallback;
  try {
    const parsed = JSON.parse(utf8Decoder.decode(bytes)) as { error?: string };
    if (parsed?.error) msg = parsed.error;
  } catch {
    // ignore non-JSON error bodies
  }
  throw new ApiError(msg ?? `Something went wrong (error ${status}). Try again.`, status);
}

export function detectDeviceName(): string {
  if (typeof navigator === "undefined") return "Web browser";
  const ua = navigator.userAgent;
  const os = /iPhone/i.test(ua)
    ? "iPhone"
    : /iPad/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
      ? "iPad"
      : /Android/i.test(ua)
        ? "Android"
        : /Macintosh|Mac OS X/i.test(ua)
          ? "Mac"
          : /Windows/i.test(ua)
            ? "Windows"
            : /Linux/i.test(ua)
              ? "Linux"
              : "Web";

  const browser = /Edg\//i.test(ua)
    ? "Edge"
    : /Firefox\//i.test(ua)
      ? "Firefox"
      : /Chrome\//i.test(ua) && !/Edg\//i.test(ua)
        ? "Chrome"
        : /Safari\//i.test(ua) && !/Chrome\//i.test(ua)
          ? "Safari"
          : "Browser";

  return `${os} · ${browser}`.slice(0, 48);
}
