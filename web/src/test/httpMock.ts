export function jsonResponse(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
): Response {
  const encoded = new TextEncoder().encode(JSON.stringify(body));
  return bytesResponse(encoded, status, { "content-type": "application/json", ...headers });
}

export function bytesResponse(
  bytes: Uint8Array,
  status = 200,
  headers: Record<string, string> = {},
): Response {
  const buf = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buf).set(bytes);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(headers),
    arrayBuffer: async () => buf,
    json: async () => JSON.parse(new TextDecoder().decode(bytes)),
    text: async () => new TextDecoder().decode(bytes),
  } as unknown as Response;
}

export function emptyResponse(status = 204, headers: Record<string, string> = {}): Response {
  return bytesResponse(new Uint8Array(0), status, headers);
}
