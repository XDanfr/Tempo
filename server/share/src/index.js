// Tempo share Worker. Stores opaque ciphertext; keys live only in link fragments and on devices.
const MAX_BODY = 64 * 1024;
const MAX_VAULT = 1024 * 1024;
const DAY = 86_400_000;
const LIFETIME = 180 * DAY;
const TOMBSTONE = 30 * DAY;
const FRIEND_REQUEST_TTL = 90 * DAY;
const SESSION_LAST_USED_STEP_MS = 3_600_000;
const MAX_SHARES_PER_ACCOUNT = 50;
const MAX_GROUPS_PER_ACCOUNT = 30;
const MAX_PASSKEYS_PER_ACCOUNT = 20;
const MAX_INVITES_PER_ACCOUNT = 20;
const MAX_SESSIONS_PER_ACCOUNT = 10;
const MAX_MESSAGES_PER_THREAD = 500;
const ID = /^[A-Za-z0-9_-]{22}$/;
const HANDLE = /^[a-z0-9_]{3,24}$/;
const cleanHandle = (raw) => (typeof raw === "string" ? raw.trim().replace(/^@+/, "").toLowerCase() : "");

export function b64url(bytes) {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = "";
  const CHUNK = 8192;
  for (let i = 0; i < view.length; i += CHUNK) {
    binary += String.fromCharCode.apply(null, view.subarray(i, i + CHUNK));
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
const random = (n) => b64url(crypto.getRandomValues(new Uint8Array(n)));
async function sha256(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status, headers: { "content-type": "application/json", "cache-control": "no-store", ...headers } });
const problem = (status, message, headers = {}) => json({ error: message }, status, headers);

/** Structured JSON logging; never logs secrets, tokens, raw IPs, or plaintext user data. */
function logEvent(level, event, details = {}) {
  const entry = { ts: new Date().toISOString(), level, event, ...details };
  if (level === "error") console.error(JSON.stringify(entry));
  else console.log(JSON.stringify(entry));
}

async function clientIpHash(request) {
  const ip = request.headers.get("cf-connecting-ip") || "unknown";
  return (await sha256(ip)).slice(0, 16);
}

/** Fixed-window atomic rate limiter backed by D1 (mutating/auth endpoints). Reads first so 429s consume 0 D1 writes. */
async function rateLimit(env, scope, key, limit, windowMs) {
  const now = Date.now();
  const fullKey = `${scope}:${key}`;
  const existing = await env.DB.prepare(
    "SELECT count, reset_at FROM rate_limits WHERE key = ?"
  ).bind(fullKey).first();
  if (existing && existing.reset_at > now && existing.count >= limit) {
    const retryAfter = Math.max(1, Math.ceil((existing.reset_at - now) / 1000));
    logEvent("warn", "rate_limit", { scope, status: 429, retryAfter });
    return problem(429, "Too many requests. Try again shortly.", { "retry-after": String(retryAfter) });
  }
  const resetAt = now + windowMs;
  const row = await env.DB.prepare(
    `INSERT INTO rate_limits (key, count, reset_at) VALUES (?, 1, ?)
     ON CONFLICT(key) DO UPDATE SET
       count = CASE WHEN rate_limits.reset_at <= ? THEN 1 ELSE rate_limits.count + 1 END,
       reset_at = CASE WHEN rate_limits.reset_at <= ? THEN ? ELSE rate_limits.reset_at END
     RETURNING count, reset_at`
  ).bind(fullKey, resetAt, now, now, resetAt).first();
  if (row && row.count > limit) {
    const retryAfter = Math.max(1, Math.ceil((row.reset_at - now) / 1000));
    logEvent("warn", "rate_limit", { scope, status: 429, retryAfter });
    return problem(429, "Too many requests. Try again shortly.", { "retry-after": String(retryAfter) });
  }
  return null;
}

const READ_RATE_LIMITS = new Map();
const MAX_READ_RATE_LIMIT_KEYS = 4096;

/** Lightweight in-isolate fixed-window limiter for read endpoints (0 D1 reads/writes). */
function readRateLimit(scope, key, limit, windowMs) {
  const now = Date.now();
  const fullKey = `${scope}:${key}`;
  let entry = READ_RATE_LIMITS.get(fullKey);
  if (!entry || entry.resetAt <= now) {
    if (READ_RATE_LIMITS.size >= MAX_READ_RATE_LIMIT_KEYS) {
      for (const [k, v] of READ_RATE_LIMITS) {
        if (v.resetAt <= now) READ_RATE_LIMITS.delete(k);
        if (READ_RATE_LIMITS.size < MAX_READ_RATE_LIMIT_KEYS) break;
      }
      if (READ_RATE_LIMITS.size >= MAX_READ_RATE_LIMIT_KEYS) {
        READ_RATE_LIMITS.delete(READ_RATE_LIMITS.keys().next().value);
      }
    }
    READ_RATE_LIMITS.set(fullKey, { count: 1, resetAt: now + windowMs });
    return null;
  }
  if (entry.count >= limit) {
    const retryAfter = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
    logEvent("warn", "rate_limit", { scope, status: 429, retryAfter });
    return problem(429, "Too many requests. Try again shortly.", { "retry-after": String(retryAfter) });
  }
  entry.count += 1;
  return null;
}

async function readBytes(request, maxBytes) {
  const length = Number(request.headers.get("content-length") || 0);
  if (Number.isFinite(length) && length > maxBytes) return { tooLarge: true, bytes: null };
  if (!request.body) return { tooLarge: false, bytes: new Uint8Array(0) };
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return { tooLarge: true, bytes: null };
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { tooLarge: false, bytes };
}

async function readBody(request, maxBytes = MAX_BODY) {
  const { tooLarge, bytes } = await readBytes(request, maxBytes);
  if (tooLarge || !bytes || bytes.length === 0 || bytes.length > maxBytes) return null;
  return bytes;
}

async function readJson(request, maxBytes = MAX_BODY) {
  const { tooLarge, bytes } = await readBytes(request, maxBytes);
  if (tooLarge) return { data: null, error: problem(413, "Request body too large") };
  if (!bytes || bytes.length === 0) return { data: {}, error: null };
  try {
    const parsed = JSON.parse(new TextDecoder().decode(bytes));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { data: null, error: problem(400, "Invalid JSON body") };
    }
    return { data: parsed, error: null };
  } catch {
    return { data: null, error: problem(400, "Invalid JSON body") };
  }
}

async function owner(env, request, id) {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer /, "");
  const row = await env.DB.prepare("SELECT owner_hash, rev, deleted_at, account_id FROM shares WHERE id = ?").bind(id).first();
  if (!row || row.deleted_at) return null;
  if (token && equalText(row.owner_hash, await sha256(token))) return row;
  // Account-owned links can also be managed with the account's session.
  const signedIn = row.account_id ? await account(env, request) : null;
  return signedIn && signedIn === row.account_id ? row : null;
}

// ---- Passkey accounts (WebAuthn). Only public keys, encrypted profiles and hashed session tokens are stored. ----
const RP_ID = "tempo.xdan.cc";
const SESSION_LIFETIME = 30 * DAY;
const SESSION_ROTATION_GRACE_MS = 60_000;
const CHALLENGE_LIFETIME = 5 * 60_000;
function fromB64url(text) {
  if (typeof text !== "string" || text.length % 4 === 1 || !/^[A-Za-z0-9_-]*$/.test(text)) {
    throw new Error("Invalid base64url");
  }
  return Uint8Array.from(
    atob(text.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((text.length + 3) % 4)),
    (c) => c.charCodeAt(0)
  );
}
const isUniqueConstraintError = (e) => /UNIQUE constraint failed/i.test(String(e?.message || e || ""));
/** X25519 identity public key: canonical base64url of exactly 32 bytes (43 chars). Encoding only; curve validity is the clients' concern. */
const isIdentityPub = (value) =>
  typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value) && b64url(fromB64url(value)) === value;
/** Sealed-box blob as stored in friend-request payloads and key wraps: "x1." + base64url, opaque to the server. */
const isSealedBlob = (value, maxLength) =>
  typeof value === "string" && value.length > 3 && value.length <= maxLength &&
  value.startsWith("x1.") && /^[A-Za-z0-9_-]+$/.test(value.slice(3));
const concat = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let i = 0; for (const p of parts) { out.set(p, i); i += p.length; } return out; };
const digest = async (bytes) => new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
const equal = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
function equalText(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const MAX_CBOR_DEPTH = 8;
const MAX_CBOR_ITEMS = 256;
const MAX_CLIENT_DATA_BYTES = 4 * 1024;
const MAX_ATTESTATION_BYTES = 16 * 1024;
const MAX_AUTH_DATA_BYTES = 4 * 1024;
const MAX_SIGNATURE_BYTES = 1024;

function decodeWebAuthnBytes(value, maxBytes, name) {
  if (typeof value !== "string" || value.length === 0) throw new Error(`Missing ${name}`);
  const maxEncoded = Math.ceil(maxBytes / 3) * 4;
  if (value.length > maxEncoded) throw new Error(`${name} too large`);
  const bytes = fromB64url(value);
  if (bytes.length === 0 || bytes.length > maxBytes) throw new Error(`${name} too large`);
  return bytes;
}

/** Minimal CBOR decoder: enough for WebAuthn attestation objects and COSE keys. */
function cbor(bytes) {
  if (!(bytes instanceof Uint8Array)) throw new Error("Invalid CBOR input");
  let i = 0;
  let items = 0;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const need = (size) => {
    if (size < 0 || !Number.isSafeInteger(size) || size > bytes.length - i) {
      throw new Error("Truncated CBOR input");
    }
  };
  const length = (info) => {
    if (info < 24) return info;
    if (info === 24) { need(1); return bytes[i++]; }
    if (info === 25) { need(2); const v = view.getUint16(i); i += 2; return v; }
    if (info === 26) { need(4); const v = view.getUint32(i); i += 4; return v; }
    if (info === 27) {
      need(8);
      const raw = view.getBigUint64(i);
      i += 8;
      if (raw > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("CBOR integer overflow");
      return Number(raw);
    }
    throw new Error("Unsupported CBOR length");
  };
  const item = (depth) => {
    if (depth > MAX_CBOR_DEPTH) throw new Error("CBOR nesting too deep");
    if (++items > MAX_CBOR_ITEMS) throw new Error("CBOR item limit exceeded");
    need(1);
    const head = bytes[i++], major = head >> 5, info = head & 31;
    if (major === 7) { if (info === 20) return false; if (info === 21) return true; if (info === 22) return null; throw new Error("Unsupported CBOR simple value"); }
    const n = length(info);
    switch (major) {
      case 0: return n;
      case 1: return -1 - n;
      case 2: { need(n); const v = bytes.slice(i, i + n); i += n; return v; }
      case 3: { need(n); const v = new TextDecoder().decode(bytes.slice(i, i + n)); i += n; return v; }
      case 4: {
        if (n > bytes.length - i) throw new Error("Truncated CBOR array");
        if (n > MAX_CBOR_ITEMS - items) throw new Error("CBOR item limit exceeded");
        const arr = new Array(n);
        for (let k = 0; k < n; k++) arr[k] = item(depth + 1);
        return arr;
      }
      case 5: {
        if (n > (bytes.length - i) / 2) throw new Error("Truncated CBOR map");
        if (n > (MAX_CBOR_ITEMS - items) / 2) throw new Error("CBOR item limit exceeded");
        const m = new Map();
        for (let k = 0; k < n; k++) m.set(item(depth + 1), item(depth + 1));
        return m;
      }
      default: throw new Error("Unsupported CBOR type");
    }
  };
  const value = item(0);
  return { value, end: i };
}

/** Parses authenticator data; with attested credential data when present. */
function authData(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 37) throw new Error("Truncated authenticator data");
  const flags = bytes[32];
  const result = { rpIdHash: bytes.slice(0, 32), up: !!(flags & 1), uv: !!(flags & 4), signCount: new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(33) };
  if (flags & 64) {
    if (bytes.length < 55) throw new Error("Truncated attested credential data");
    const idLength = (bytes[53] << 8) | bytes[54];
    if (idLength === 0 || bytes.length <= 55 + idLength) throw new Error("Invalid credential ID length");
    result.credentialId = bytes.slice(55, 55 + idLength);
    result.coseKey = cbor(bytes.slice(55 + idLength)).value;
  }
  return result;
}

/** COSE public key → JWK and algorithm. ES256 and RS256 only. */
function coseToJwk(key) {
  if (!(key instanceof Map)) throw new Error("Invalid COSE key");
  const alg = key.get(3);
  if (alg === -7 && key.get(1) === 2 && key.get(-1) === 1) return { alg, jwk: { kty: "EC", crv: "P-256", x: b64url(key.get(-2)), y: b64url(key.get(-3)), ext: true } };
  if (alg === -257 && key.get(1) === 3) return { alg, jwk: { kty: "RSA", n: b64url(key.get(-1)), e: b64url(key.get(-2)), alg: "RS256", ext: true } };
  throw new Error("Unsupported passkey algorithm");
}

/** DER ECDSA signature → raw r||s, as WebCrypto expects. */
function derToRaw(der) {
  let i = 2;
  const part = () => { i++; let len = der[i++]; let v = der.slice(i, i + len); i += len; while (v.length > 32 && v[0] === 0) v = v.slice(1); const out = new Uint8Array(32); out.set(v, 32 - v.length); return out; };
  return concat(part(), part());
}

/** Origins allowed to use the passkey: the Android app(s), by signing certificate, the website, and any configured preview origins. */
function allowedOrigins(env) {
  const prints = (env.ANDROID_CERT_FINGERPRINTS || "").split(",").concat((env.QA_CERT_FINGERPRINTS || "").split(",")).map((s) => s.trim()).filter(Boolean);
  const extras = (env.EXTRA_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
  return new Set([`https://${RP_ID}`, ...extras, ...prints.map((p) => "android:apk-key-hash:" + b64url(Uint8Array.from(p.split(":"), (h) => parseInt(h, 16))))]);
}

async function takeChallenge(env, id) {
  if (!id) return null;
  const row = await env.DB.prepare(
    "DELETE FROM challenges WHERE id = ? RETURNING challenge, user_id, expires_at, kind"
  ).bind(id).first();
  return !row || row.expires_at < Date.now() ? null : row;
}

/** Checks clientDataJSON: type, single-use challenge and origin. Returns its SHA-256. */
async function checkClientData(env, encoded, type, challenge) {
  const raw = decodeWebAuthnBytes(encoded, MAX_CLIENT_DATA_BYTES, "clientDataJSON");
  const data = JSON.parse(new TextDecoder().decode(raw));
  if (data.type !== type) throw new Error("Wrong ceremony");
  if (data.challenge !== challenge) throw new Error("Challenge mismatch");
  if (!allowedOrigins(env).has(data.origin)) throw new Error("Origin not allowed");
  return digest(raw);
}

function cleanDeviceName(raw) {
  if (typeof raw !== "string") return "Unknown device";
  const trimmed = raw.trim().replace(/[\r\n\t]/g, " ").slice(0, 48);
  return trimmed || "Unknown device";
}

const SESSION_COOKIE = "__Host-tempo-session";
const wantsCookieAuth = (request) => request.headers.get("x-tempo-auth-mode") === "cookie";
const sessionCookieHeader = (token, maxAge = Math.floor(SESSION_LIFETIME / 1000)) =>
  `${SESSION_COOKIE}=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${maxAge}`;
const clearSessionCookieHeader = () =>
  `${SESSION_COOKIE}=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0`;

function readCookie(request, name) {
  const raw = request.headers.get("cookie");
  if (!raw) return null;
  for (const part of raw.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) {
      return part.slice(idx + 1).trim() || null;
    }
  }
  return null;
}

async function newSession(env, accountId, deviceName = "Unknown device") {
  const now = Date.now();
  const token = random(32);
  const sessionId = random(16);
  const tokenHash = await sha256(token);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM sessions WHERE account_id = ? AND expires_at <= ?").bind(accountId, now),
    env.DB.prepare(
      "INSERT INTO sessions (token_hash, account_id, expires_at, id, device_name, created_at, last_used_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
    ).bind(tokenHash, accountId, now + SESSION_LIFETIME, sessionId, cleanDeviceName(deviceName), now, now),
    env.DB.prepare(
      `DELETE FROM sessions
       WHERE account_id = ?
         AND token_hash != ?
         AND token_hash NOT IN (
           SELECT token_hash FROM sessions
           WHERE account_id = ? AND token_hash != ?
           ORDER BY COALESCE(last_used_at, created_at, 0) DESC, COALESCE(created_at, 0) DESC, token_hash DESC
           LIMIT ?
         )`
    ).bind(accountId, tokenHash, accountId, tokenHash, MAX_SESSIONS_PER_ACCOUNT - 1),
  ]);
  return token;
}

/** The signed-in session for a request, cleaning up expired tokens immediately. */
async function sessionInfo(env, request) {
  const token = request.headers.get("x-tempo-session") || readCookie(request, SESSION_COOKIE);
  if (!token) return null;
  const now = Date.now();
  const tokenHash = await sha256(token);
  let row = await env.DB.prepare(
    "SELECT token_hash, id, account_id, expires_at, last_used_at, device_name FROM sessions WHERE token_hash = ?"
  ).bind(tokenHash).first();
  let matchedPrevious = false;
  if (!row) {
    row = await env.DB.prepare(
      "SELECT token_hash, id, account_id, expires_at, last_used_at, device_name FROM sessions WHERE prev_token_hash = ? AND prev_expires_at > ?"
    ).bind(tokenHash, now).first();
    matchedPrevious = !!row;
  }
  if (!row) return null;
  if (row.expires_at <= now) {
    await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(row.token_hash).run();
    return null;
  }
  if (!row.last_used_at || now - row.last_used_at > SESSION_LAST_USED_STEP_MS) {
    await env.DB.prepare(
      "UPDATE sessions SET last_used_at = ? WHERE token_hash = ? AND (last_used_at IS NULL OR last_used_at < ?)"
    ).bind(now, row.token_hash, now - SESSION_LAST_USED_STEP_MS).run();
  }
  return {
    id: row.id || row.token_hash.slice(0, 16),
    accountId: row.account_id,
    tokenHash: row.token_hash,
    expiresAt: row.expires_at,
    deviceName: row.device_name || "Unknown device",
    matchedPrevious,
  };
}

/** The signed-in account for a request, from its session token. */
async function account(env, request) {
  const info = await sessionInfo(env, request);
  return info ? info.accountId : null;
}

/** Verifies WebAuthn registration attestation and returns { credentialIdB64, jwk, alg, signCount }. */
async function verifyAttestation(env, response, expectedChallenge) {
  await checkClientData(env, response.clientDataJSON, "webauthn.create", expectedChallenge);
  const attestation = cbor(decodeWebAuthnBytes(response.attestationObject, MAX_ATTESTATION_BYTES, "attestationObject")).value;
  if (!(attestation instanceof Map)) throw new Error("Bad attestation object");
  const data = authData(attestation.get("authData"));
  if (!equal(data.rpIdHash, await digest(new TextEncoder().encode(RP_ID))) || !data.up || !data.uv || !data.credentialId || !data.coseKey) {
    throw new Error("Bad authenticator data");
  }
  const { alg, jwk } = coseToJwk(data.coseKey);
  return { credentialIdB64: b64url(data.credentialId), jwk, alg, signCount: data.signCount };
}

async function auth(request, env, step) {
  const now = Date.now();
  if (request.method !== "POST") return problem(405, "Method not allowed");
  const ipHash = await clientIpHash(request);
  if (step === "challenge") {
    const limited = await rateLimit(env, "auth_challenge", ipHash, 20, 60_000);
    if (limited) return limited;
    const { data: body, error: bodyError } = await readJson(request, 4 * 1024);
    if (bodyError) return bodyError;
    const kind = typeof body.kind === "string" ? body.kind : "login";
    if (kind === "add-passkey") {
      const me = await account(env, request);
      if (!me) return problem(401, "Signed out");
      const id = random(16), challenge = random(32);
      const existing = await env.DB.prepare("SELECT id FROM passkeys WHERE account_id = ?").bind(me).all();
      await env.DB.batch([
        env.DB.prepare("DELETE FROM challenges WHERE expires_at < ?").bind(now),
        env.DB.prepare("INSERT INTO challenges (id, challenge, user_id, expires_at, kind) VALUES (?, ?, ?, ?, ?)").bind(id, challenge, me, now + CHALLENGE_LIFETIME, "add-passkey"),
      ]);
      return json({ challengeId: id, challenge, rpId: RP_ID, userId: me, excludeCredentials: (existing.results || []).map((r) => r.id) });
    }
    if (kind !== "register" && kind !== "login") return problem(400, "Unknown challenge kind");
    const id = random(16), challenge = random(32), userId = kind === "register" ? random(16) : null;
    await env.DB.batch([
      env.DB.prepare("DELETE FROM challenges WHERE expires_at < ?").bind(now),
      env.DB.prepare("INSERT INTO challenges (id, challenge, user_id, expires_at, kind) VALUES (?, ?, ?, ?, ?)").bind(id, challenge, userId, now + CHALLENGE_LIFETIME, kind),
    ]);
    return json({ challengeId: id, challenge, rpId: RP_ID, userId });
  }
  if (step === "register") {
    const limited = await rateLimit(env, "auth_register", ipHash, 10, 10 * 60_000);
    if (limited) return limited;
  } else if (step === "login") {
    const limited = await rateLimit(env, "auth_login", ipHash, 20, 5 * 60_000);
    if (limited) return limited;
  } else {
    return problem(400, "Unknown step");
  }
  const { data: body, error: bodyError } = await readJson(request, MAX_BODY);
  if (bodyError) return bodyError;
  const pending = await takeChallenge(env, body.challengeId);
  if (!pending) {
    logEvent("warn", "auth_failed", { step, reason: "expired_or_missing_challenge", status: 400 });
    return problem(400, "Sign-in took too long. Try again.");
  }
  const response = body.response || {};
  try {
    if (step === "register" && pending.user_id && (!pending.kind || pending.kind === "register")) {
      const { credentialIdB64, jwk, alg, signCount } = await verifyAttestation(env, response, pending.challenge);
      const label = typeof body.label === "string" ? body.label.trim().slice(0, 40) || null : null;
      try {
        await env.DB.batch([
          env.DB.prepare("INSERT INTO accounts (id, created_at) VALUES (?, ?)").bind(pending.user_id, now),
          env.DB.prepare("INSERT INTO passkeys (id, account_id, public_key, alg, sign_count, created_at, label) VALUES (?, ?, ?, ?, ?, ?, ?)")
            .bind(credentialIdB64, pending.user_id, JSON.stringify(jwk), alg, signCount, now, label),
        ]);
      } catch (e) {
        if (isUniqueConstraintError(e)) {
          logEvent("warn", "auth_failed", { step, reason: "passkey_conflict", status: 409 });
          return problem(409, "This passkey is already registered.");
        }
        throw e;
      }
      const token = await newSession(env, pending.user_id, body.deviceName);
      if (wantsCookieAuth(request)) {
        return json({ accountId: pending.user_id, cookieSession: true }, 201, { "set-cookie": sessionCookieHeader(token) });
      }
      return json({ accountId: pending.user_id, session: token }, 201);
    }
    if (step === "login" && !pending.user_id && (!pending.kind || pending.kind === "login")) {
      const credId = body.credentialId || response.id || "";
      const key = await env.DB.prepare("SELECT account_id, public_key, alg, sign_count, wrapped_vault FROM passkeys WHERE id = ?").bind(credId).first();
      if (!key) {
        logEvent("warn", "auth_failed", { step, reason: "unknown_passkey", status: 404 });
        return problem(404, "This passkey isn't linked to a Tempo account any more.");
      }
      const clientHash = await checkClientData(env, response.clientDataJSON, "webauthn.get", pending.challenge);
      const raw = decodeWebAuthnBytes(response.authenticatorData, MAX_AUTH_DATA_BYTES, "authenticatorData");
      const data = authData(raw);
      if (!equal(data.rpIdHash, await digest(new TextEncoder().encode(RP_ID))) || !data.up || !data.uv) {
        throw new Error("Bad authenticator data");
      }
      const es = key.alg === -7;
      const publicKey = await crypto.subtle.importKey("jwk", JSON.parse(key.public_key), es ? { name: "ECDSA", namedCurve: "P-256" } : { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
      const signature = decodeWebAuthnBytes(response.signature, MAX_SIGNATURE_BYTES, "signature");
      const ok = await crypto.subtle.verify(es ? { name: "ECDSA", hash: "SHA-256" } : { name: "RSASSA-PKCS1-v1_5" }, publicKey, es ? derToRaw(signature) : signature, concat(raw, clientHash));
      if (!ok) throw new Error("Signature check failed");
      if (key.sign_count > 0 && data.signCount <= key.sign_count) throw new Error("Passkey counter went backwards");
      const upd = await env.DB.prepare(
        "UPDATE passkeys SET sign_count = ? WHERE id = ? AND ((sign_count = 0 AND ? = 0) OR sign_count < ?)"
      ).bind(data.signCount, credId, data.signCount, data.signCount).run();
      if (!upd.meta?.changes) {
        logEvent("warn", "auth_failed", { step, reason: "sign_count_conflict", status: 401 });
        return problem(401, "Passkey counter check failed. Try again.");
      }
      const recovery = await env.DB.prepare("SELECT recovery_vault FROM accounts WHERE id = ?").bind(key.account_id).first();
      const vault = await env.DB.prepare("SELECT rev FROM vaults WHERE account_id = ?").bind(key.account_id).first();
      const anyWrapped = await env.DB.prepare(
        "SELECT COUNT(*) AS n FROM passkeys WHERE account_id = ? AND wrapped_vault IS NOT NULL"
      ).bind(key.account_id).first();
      const token = await newSession(env, key.account_id, body.deviceName);
      // hasVault/hasWrappedVault let clients tell "no vault yet" apart from
      // "vault exists but this sign-in can't unwrap it" (e.g. cross-device QR
      // passkey sign-in returns no PRF). Old clients ignore the extra fields.
      const base = {
        accountId: key.account_id,
        wrappedVault: key.wrapped_vault || null,
        recoveryVault: recovery?.recovery_vault || null,
        hasVault: !!vault,
        vaultRev: vault?.rev ?? 0,
        hasWrappedVault: (anyWrapped?.n ?? 0) > 0,
      };
      if (wantsCookieAuth(request)) {
        return json({ ...base, cookieSession: true }, 200, { "set-cookie": sessionCookieHeader(token) });
      }
      return json({ ...base, session: token });
    }
  } catch (e) {
    logEvent("warn", "auth_failed", { step, reason: e.message, status: 400 });
    return problem(400, "Couldn't verify the passkey. " + e.message);
  }
  return problem(400, "Unknown step");
}

async function me(request, env, parts) {
  const sess = await sessionInfo(env, request);
  if (!sess) return problem(401, "Signed out");
  const id = sess.accountId;
  const part = parts[2];
  const sub = parts[3];
  const now = Date.now();
  if (!part && request.method === "GET") {
    const row = await env.DB.prepare("SELECT profile, profile_rev, created_at, identity_pub FROM accounts WHERE id = ?").bind(id).first();
    if (!row) return problem(401, "Signed out");
    const shares = await env.DB.prepare("SELECT id FROM shares WHERE account_id = ? AND deleted_at IS NULL").bind(id).all();
    return json({ accountId: id, createdAt: row.created_at, profileRev: row.profile_rev, identityPub: row.identity_pub || null,
      profile: row.profile ? b64url(new Uint8Array(row.profile)) : null, shares: shares.results.map((r) => r.id) });
  }
  if (part === "identity" && request.method === "PUT") {
    const limited = await rateLimit(env, "identity_put", id, 15, 10 * 60_000);
    if (limited) return limited;
    const { data: body, error: bodyError } = await readJson(request, 4 * 1024);
    if (bodyError) return bodyError;
    if (!isIdentityPub(body.publicKey)) return problem(400, "Bad identity key");
    // First-write-wins: legitimate clients always derive the same key from the
    // vault, so a differing value means session misuse or a vault change.
    const res = await env.DB.prepare(
      "UPDATE accounts SET identity_pub = ?, identity_updated_at = ? WHERE id = ? AND identity_pub IS NULL"
    ).bind(body.publicKey, now, id).run();
    if (res.meta?.changes) return new Response(null, { status: 204 });
    const row = await env.DB.prepare("SELECT identity_pub FROM accounts WHERE id = ?").bind(id).first();
    if (!row) return problem(401, "Signed out");
    if (row.identity_pub === body.publicKey) return new Response(null, { status: 204 });
    logEvent("warn", "identity_conflict", { status: 409 });
    return problem(409, "A different identity key is already published for this account.");
  }
  if (part === "profile" && request.method === "PUT") {
    const limited = await rateLimit(env, "profile_put", id, 30, 10 * 60_000);
    if (limited) return limited;
    const body = await readBody(request, 8 * 1024);
    if (!body) return problem(413, "Profile missing or too large");
    await env.DB.prepare("UPDATE accounts SET profile = ?, profile_rev = profile_rev + 1 WHERE id = ?").bind(body, id).run();
    return new Response(null, { status: 204 });
  }
  if (part === "vault-key" && request.method === "PUT") {
    const limited = await rateLimit(env, "vault_key", id, 15, 10 * 60_000);
    if (limited) return limited;
    // A wrapped copy of the vault key: for one passkey (PRF) or for a recovery code. Opaque to the server.
    const { data: body, error: bodyError } = await readJson(request, 4 * 1024);
    if (bodyError) return bodyError;
    if (typeof body.wrapped !== "string" || body.wrapped.length === 0 || body.wrapped.length > 200) return problem(400, "Bad key");
    if (body.credentialId) {
      const res = await env.DB.prepare("UPDATE passkeys SET wrapped_vault = ? WHERE id = ? AND account_id = ?").bind(body.wrapped, body.credentialId, id).run();
      if (!res.meta?.changes) return problem(404, "Passkey not found");
    } else if (body.createOnly === true) {
      const res = await env.DB.prepare("UPDATE accounts SET recovery_vault = ? WHERE id = ? AND recovery_vault IS NULL").bind(body.wrapped, id).run();
      if (!res.meta?.changes) return problem(409, "Recovery vault already exists");
    } else {
      await env.DB.prepare("UPDATE accounts SET recovery_vault = ? WHERE id = ?").bind(body.wrapped, id).run();
    }
    return new Response(null, { status: 204 });
  }
  if (part === "passkeys") {
    if (!sub && request.method === "GET") {
      const rows = await env.DB.prepare("SELECT id, label, created_at, wrapped_vault FROM passkeys WHERE account_id = ? ORDER BY created_at ASC").bind(id).all();
      const acc = await env.DB.prepare("SELECT recovery_vault FROM accounts WHERE id = ?").bind(id).first();
      return json({
        passkeys: (rows.results || []).map((r) => ({ id: r.id, label: r.label || null, createdAt: r.created_at, hasWrappedVault: !!r.wrapped_vault })),
        hasRecoveryVault: !!acc?.recovery_vault,
      });
    }
    if (!sub && request.method === "POST") {
      const limited = await rateLimit(env, "add_passkey", id, 15, 10 * 60_000);
      if (limited) return limited;
      const { data: body, error: bodyError } = await readJson(request, MAX_BODY);
      if (bodyError) return bodyError;
      const pending = await takeChallenge(env, body.challengeId);
      if (!pending || pending.kind !== "add-passkey" || pending.user_id !== id) {
        logEvent("warn", "auth_failed", { step: "add-passkey", reason: "invalid_challenge", status: 400 });
        return problem(400, "Passkey setup took too long. Try again.");
      }
      const wrappedVault = typeof body.wrappedVault === "string" && body.wrappedVault.length > 0 && body.wrappedVault.length <= 200 ? body.wrappedVault : null;
      const label = typeof body.label === "string" ? body.label.trim().slice(0, 40) || null : null;
      let attested;
      try {
        attested = await verifyAttestation(env, body.response || {}, pending.challenge);
      } catch (e) {
        logEvent("warn", "auth_failed", { step: "add-passkey", reason: e.message, status: 400 });
        return problem(400, "Couldn't verify the passkey. " + e.message);
      }
      const { credentialIdB64, jwk, alg, signCount } = attested;
      let ins;
      try {
        ins = await env.DB.prepare(
          `INSERT INTO passkeys (id, account_id, public_key, alg, sign_count, created_at, wrapped_vault, label)
           SELECT ?, ?, ?, ?, ?, ?, ?, ?
           WHERE (SELECT COUNT(*) FROM passkeys WHERE account_id = ?) < ?`
        ).bind(credentialIdB64, id, JSON.stringify(jwk), alg, signCount, now, wrappedVault, label, id, MAX_PASSKEYS_PER_ACCOUNT).run();
      } catch (e) {
        if (isUniqueConstraintError(e)) {
          logEvent("warn", "auth_failed", { step: "add-passkey", reason: "passkey_conflict", status: 409 });
          return problem(409, "This passkey is already registered.");
        }
        throw e;
      }
      if (!ins.meta?.changes) {
        return problem(409, `You can have at most ${MAX_PASSKEYS_PER_ACCOUNT} passkeys on your account.`);
      }
      return json({ id: credentialIdB64, label, createdAt: now }, 201);
    }
    if (sub && request.method === "DELETE") {
      const limited = await rateLimit(env, "del_passkey", id, 15, 10 * 60_000);
      if (limited) return limited;
      const res = await env.DB.prepare(
        "DELETE FROM passkeys WHERE id = ? AND account_id = ? AND (SELECT COUNT(*) FROM passkeys WHERE account_id = ?) > 1"
      ).bind(sub, id, id).run();
      if (!res.meta?.changes) {
        const exists = await env.DB.prepare("SELECT 1 FROM passkeys WHERE id = ? AND account_id = ?").bind(sub, id).first();
        if (exists) return problem(409, "You must keep at least one passkey on your account.");
        return problem(404, "Passkey not found");
      }
      return new Response(null, { status: 204 });
    }
    return problem(405, "Method not allowed");
  }
  if (part === "sessions") {
    if (!sub && request.method === "GET") {
      const rows = await env.DB.prepare(
        "SELECT id, device_name, created_at, last_used_at, expires_at FROM sessions WHERE account_id = ? AND expires_at > ? ORDER BY last_used_at DESC"
      ).bind(id, now).all();
      return json({
        sessions: (rows.results || []).map((r) => ({
          id: r.id,
          deviceName: r.device_name || "Unknown device",
          createdAt: r.created_at || 0,
          lastUsedAt: r.last_used_at || 0,
          expiresAt: r.expires_at,
          current: r.id === sess.id,
        })),
      });
    }
    if (!sub && request.method === "DELETE") {
      const limited = await rateLimit(env, "session_revoke", id, 30, 10 * 60_000);
      if (limited) return limited;
      await env.DB.prepare("DELETE FROM sessions WHERE account_id = ? AND token_hash != ?").bind(id, sess.tokenHash).run();
      return new Response(null, { status: 204 });
    }
    if (sub && request.method === "DELETE") {
      const limited = await rateLimit(env, "session_revoke", id, 30, 10 * 60_000);
      if (limited) return limited;
      const res = await env.DB.prepare("DELETE FROM sessions WHERE id = ? AND account_id = ?").bind(sub, id).run();
      if (!res.meta?.changes) return problem(404, "Session not found");
      return new Response(null, { status: 204 });
    }
    return problem(405, "Method not allowed");
  }
  if (part === "session") {
    const cookieMode = wantsCookieAuth(request) || (!request.headers.get("x-tempo-session") && !!readCookie(request, SESSION_COOKIE));
    if (sub === "rotate" && request.method === "POST") {
      const limited = await rateLimit(env, "session_rotate", id, 20, 3_600_000);
      if (limited) return limited;
      if (sess.matchedPrevious) {
        // Another tab just rotated this session within the grace window;
        // return 200 without re-rotating or overwriting the new cookie.
        if (cookieMode) {
          return json({ cookieSession: true, expiresAt: sess.expiresAt, rotated: false });
        }
        return json({ expiresAt: sess.expiresAt, rotated: false });
      }
      const newToken = random(32);
      const newHash = await sha256(newToken);
      const newExpires = now + SESSION_LIFETIME;
      const prevExpires = now + SESSION_ROTATION_GRACE_MS;
      const res = await env.DB.prepare(
        "UPDATE sessions SET token_hash = ?, expires_at = ?, last_used_at = ?, prev_token_hash = ?, prev_expires_at = ? WHERE token_hash = ? AND account_id = ?"
      ).bind(newHash, newExpires, now, sess.tokenHash, prevExpires, sess.tokenHash, id).run();
      if (!res.meta?.changes) {
        const raced = await env.DB.prepare(
          "SELECT expires_at FROM sessions WHERE prev_token_hash = ? AND account_id = ? AND prev_expires_at > ? AND expires_at > ?"
        ).bind(sess.tokenHash, id, now, now).first();
        if (raced) {
          if (cookieMode) {
            return json({ cookieSession: true, expiresAt: raced.expires_at, rotated: false });
          }
          return json({ expiresAt: raced.expires_at, rotated: false });
        }
        return problem(401, "Signed out");
      }
      if (cookieMode) {
        return json({ cookieSession: true, expiresAt: newExpires }, 200, { "set-cookie": sessionCookieHeader(newToken) });
      }
      return json({ session: newToken, expiresAt: newExpires });
    }
    if (!sub && request.method === "DELETE") {
      await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(sess.tokenHash).run();
      return new Response(null, { status: 204, headers: cookieMode ? { "set-cookie": clearSessionCookieHeader() } : {} });
    }
    return problem(405, "Method not allowed");
  }
  if (part === "vault" && request.method === "GET") {
    const row = await env.DB.prepare("SELECT rev, body FROM vaults WHERE account_id = ?").bind(id).first();
    if (!row) return problem(404, "Nothing saved yet");
    return new Response(new Uint8Array(row.body), { headers: { "content-type": "application/octet-stream", "x-tempo-rev": String(row.rev), "cache-control": "no-store" } });
  }
  if (part === "vault" && request.method === "PUT") {
    const limited = await rateLimit(env, "vault_put", id, 60, 10 * 60_000);
    if (limited) return limited;
    // Atomic optimistic concurrency: update only if expected revision matches, and verify affected rows.
    const body = await readBody(request, MAX_VAULT);
    if (!body) return problem(413, "Too much to save");
    const rawRev = request.headers.get("x-tempo-rev");
    if (rawRev !== null && !/^\d+$/.test(rawRev)) return problem(400, "Invalid revision header");
    const expected = rawRev === null ? 0 : Number(rawRev);
    if (!Number.isSafeInteger(expected) || expected < 0 || expected >= Number.MAX_SAFE_INTEGER) {
      return problem(400, "Invalid revision header");
    }
    const rev = expected + 1;
    let res;
    if (expected === 0) {
      res = await env.DB.prepare(
        "INSERT INTO vaults (account_id, rev, body, updated_at) VALUES (?, 1, ?, ?) ON CONFLICT(account_id) DO NOTHING"
      ).bind(id, body, now).run();
    } else {
      res = await env.DB.prepare(
        "UPDATE vaults SET rev = ?, body = ?, updated_at = ? WHERE account_id = ? AND rev = ?"
      ).bind(rev, body, now, id, expected).run();
    }
    if (!res.meta?.changes) {
      const current = await env.DB.prepare("SELECT rev FROM vaults WHERE account_id = ?").bind(id).first();
      const actualRev = current?.rev || 0;
      logEvent("info", "vault_conflict", { expectedRev: expected, actualRev });
      return json({ error: "Changed on another device", rev: actualRev }, 412);
    }
    return json({ rev });
  }
  if (!part && request.method === "DELETE") {
    // Atomic cleanup across all related tables; owned links & groups become tombstones so other devices remove their copies.
    await env.DB.batch([
      env.DB.prepare("UPDATE shares SET body = NULL, size = 0, owner_hash = '', deleted_at = COALESCE(deleted_at, ?), account_id = NULL WHERE account_id = ?").bind(now, id),
      env.DB.prepare("DELETE FROM passkeys WHERE account_id = ?").bind(id),
      env.DB.prepare("DELETE FROM vaults WHERE account_id = ?").bind(id),
      env.DB.prepare("DELETE FROM friendships WHERE account_id = ? OR friend_id = ?").bind(id, id),
      env.DB.prepare("DELETE FROM friend_requests WHERE from_account = ? OR to_account = ?").bind(id, id),
      // Wraps to/from this account, plus group-key wraps for groups it owns (about to be tombstoned).
      env.DB.prepare("DELETE FROM key_wraps WHERE to_account = ? OR from_account = ? OR context_id IN (SELECT id FROM groups WHERE owner_id = ?)").bind(id, id, id),
      env.DB.prepare("DELETE FROM invites WHERE account_id = ?").bind(id),
      env.DB.prepare("UPDATE groups SET rev = rev + 1 WHERE id IN (SELECT group_id FROM group_members WHERE account_id = ?) AND owner_id != ? AND deleted_at IS NULL").bind(id, id),
      env.DB.prepare("DELETE FROM group_members WHERE account_id = ? OR group_id IN (SELECT id FROM groups WHERE owner_id = ?)").bind(id, id),
      env.DB.prepare("DELETE FROM group_revocations WHERE account_id = ? OR group_id IN (SELECT id FROM groups WHERE owner_id = ?)").bind(id, id),
      env.DB.prepare("DELETE FROM handles WHERE account_id = ?").bind(id),
      env.DB.prepare("DELETE FROM messages WHERE sender_id = ? OR thread_id GLOB ? OR thread_id GLOB ? OR thread_id IN (SELECT id FROM groups WHERE owner_id = ?)").bind(id, `dm:${id}:*`, `dm:*:${id}`, id),
      env.DB.prepare("UPDATE groups SET deleted_at = COALESCE(deleted_at, ?), name_blob = X'', owner_id = '', invite_token = NULL WHERE owner_id = ?").bind(now, id),
      env.DB.prepare("DELETE FROM challenges WHERE user_id = ?").bind(id),
      env.DB.prepare("DELETE FROM sessions WHERE account_id = ?").bind(id),
      env.DB.prepare("DELETE FROM accounts WHERE id = ?").bind(id),
    ]);
    const clearCookie = wantsCookieAuth(request) || (!request.headers.get("x-tempo-session") && !!readCookie(request, SESSION_COOKIE));
    return new Response(null, { status: 204, headers: clearCookie ? { "set-cookie": clearSessionCookieHeader() } : {} });
  }
  return problem(405, "Method not allowed");
}

const INVITE_LIFETIME = 14 * DAY;
const MAX_FRIENDS = 200;

async function friends(request, env, parts) {
  const me = await account(env, request);
  if (!me) return problem(401, "Signed out");
  const now = Date.now();
  const [, , step, target] = parts; // ["api", "friends", step?, id?]
  if (!step && request.method === "GET") {
    const limited = readRateLimit("friends_get", me, 60, 60_000);
    if (limited) return limited;
    const friendRows = await env.DB.prepare(
      "SELECT a.id, a.profile, a.profile_rev, a.identity_pub, h.handle, h.display_name FROM friendships f JOIN accounts a ON a.id = f.friend_id LEFT JOIN handles h ON h.account_id = f.friend_id WHERE f.account_id = ?"
    ).bind(me).all();
    const incoming = await env.DB.prepare(
      "SELECT r.id, r.from_account, r.payload, a.profile, a.identity_pub, h.handle, h.display_name FROM friend_requests r JOIN accounts a ON a.id = r.from_account LEFT JOIN handles h ON h.account_id = r.from_account WHERE r.to_account = ?"
    ).bind(me).all();
    const outgoing = await env.DB.prepare("SELECT id, to_account FROM friend_requests WHERE from_account = ?").bind(me).all();
    const blob = (b) => (b ? b64url(new Uint8Array(b)) : null);
    return json({
      friends: friendRows.results.map((r) => ({ accountId: r.id, profile: blob(r.profile), profileRev: r.profile_rev, identityPub: r.identity_pub || null, handle: r.handle || null, displayName: r.display_name || null })),
      incoming: incoming.results.map((r) => ({ id: r.id, accountId: r.from_account, payload: r.payload, profile: blob(r.profile), identityPub: r.identity_pub || null, handle: r.handle || null, displayName: r.display_name || null })),
      outgoing: outgoing.results.map((r) => ({ id: r.id, accountId: r.to_account })),
    });
  }
  if (step === "invite" && request.method === "POST") {
    const limited = await rateLimit(env, "friend_invite", me, 20, 3_600_000);
    if (limited) return limited;
    const id = random(16);
    const [, ins] = await env.DB.batch([
      env.DB.prepare("DELETE FROM invites WHERE expires_at < ?").bind(now),
      env.DB.prepare(
        `INSERT INTO invites (id, account_id, expires_at)
         SELECT ?, ?, ?
         WHERE (SELECT COUNT(*) FROM invites WHERE account_id = ? AND expires_at >= ?) < ?`
      ).bind(id, me, now + INVITE_LIFETIME, me, now, MAX_INVITES_PER_ACCOUNT),
    ]);
    if (!ins.meta?.changes) {
      return problem(409, `You can have at most ${MAX_INVITES_PER_ACCOUNT} active friend invites.`);
    }
    return json({ inviteId: id, expiresAt: now + INVITE_LIFETIME }, 201);
  }
  if (step === "request" && request.method === "POST") {
    const limited = await rateLimit(env, "friend_request", me, 30, 3_600_000);
    if (limited) return limited;
    const { data: body, error: bodyError } = await readJson(request, 4 * 1024);
    if (bodyError) return bodyError;
    if (typeof body.handle === "string") {
      const h = cleanHandle(body.handle);
      if (!HANDLE.test(h)) return problem(400, "Handles use 3–24 lowercase letters, numbers, or underscores.");
      const targetRow = await env.DB.prepare("SELECT account_id FROM handles WHERE handle = ?").bind(h).first();
      if (!targetRow) return problem(404, "No account found with that handle.");
      if (targetRow.account_id === me) return problem(400, "That's your own handle.");
      const already = await env.DB.prepare("SELECT 1 FROM friendships WHERE account_id = ? AND friend_id = ?").bind(me, targetRow.account_id).first();
      if (already) return json({ status: "friends", accountId: targetRow.account_id, alreadyFriends: true });
      const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM friendships WHERE account_id = ?").bind(targetRow.account_id).first();
      if (count.n >= MAX_FRIENDS) return problem(409, "They have the most friends Tempo allows.");
      // Optional sealed profile key ("x1." blob) for the recipient's identity
      // key; absent (0.8.1, or recipient hasn't published one) stores '' as before.
      let payload = "";
      if (body.payload !== undefined) {
        if (!isSealedBlob(body.payload, 300)) return problem(400, "Bad request");
        payload = body.payload;
      }
      // Upsert on UNIQUE(from_account, to_account) so re-sending refreshes the
      // payload without clobbering the existing request's id/created_at.
      await env.DB.prepare(
        `INSERT INTO friend_requests (id, from_account, to_account, payload, created_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(from_account, to_account) DO UPDATE SET payload = excluded.payload`
      ).bind(random(16), me, targetRow.account_id, payload, now).run();
      return json({ status: "requested", accountId: targetRow.account_id }, 201);
    }
    if (typeof body.payload !== "string" || body.payload.length > 300) return problem(400, "Bad request");
    const invite = await env.DB.prepare("SELECT account_id, expires_at FROM invites WHERE id = ?").bind(body.inviteId || "").first();
    if (!invite || invite.expires_at < now) return problem(404, "This invite has expired. Ask for a new one.");
    if (invite.account_id === me) return problem(400, "That's your own invite.");
    const already = await env.DB.prepare("SELECT 1 FROM friendships WHERE account_id = ? AND friend_id = ?").bind(me, invite.account_id).first();
    if (already) return json({ status: "friends", accountId: invite.account_id });
    const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM friendships WHERE account_id = ?").bind(invite.account_id).first();
    if (count.n >= MAX_FRIENDS) return problem(409, "They have the most friends Tempo allows.");
    // Same upsert as the handle branch: refresh the payload on re-send without
    // clobbering the existing request's id/created_at (INSERT OR REPLACE did).
    await env.DB.prepare(
      `INSERT INTO friend_requests (id, from_account, to_account, payload, created_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(from_account, to_account) DO UPDATE SET payload = excluded.payload`
    ).bind(random(16), me, invite.account_id, body.payload, now).run();
    return json({ status: "requested", accountId: invite.account_id }, 201);
  }
  if (step === "accept" && request.method === "POST" && target) {
    const limited = await rateLimit(env, "friend_mutate", me, 60, 10 * 60_000);
    if (limited) return limited;
    const row = await env.DB.prepare("SELECT from_account FROM friend_requests WHERE id = ? AND to_account = ?").bind(target, me).first();
    if (!row) return problem(404, "That request is no longer there.");
    await env.DB.batch([
      env.DB.prepare("INSERT OR IGNORE INTO friendships (account_id, friend_id, created_at) VALUES (?, ?, ?)").bind(me, row.from_account, now),
      env.DB.prepare("INSERT OR IGNORE INTO friendships (account_id, friend_id, created_at) VALUES (?, ?, ?)").bind(row.from_account, me, now),
      env.DB.prepare("DELETE FROM friend_requests WHERE (from_account = ? AND to_account = ?) OR (from_account = ? AND to_account = ?)").bind(row.from_account, me, me, row.from_account),
    ]);
    return json({ accountId: row.from_account });
  }
  if (step === "remove" && request.method === "POST" && target) {
    const limited = await rateLimit(env, "friend_mutate", me, 60, 10 * 60_000);
    if (limited) return limited;
    // Unfriend, decline or cancel: removes friendship and requests between the two accounts, both ways.
    // Profile-key wraps between them go too; group-key wraps stay while they still share a group.
    await env.DB.batch([
      env.DB.prepare("DELETE FROM friendships WHERE (account_id = ? AND friend_id = ?) OR (account_id = ? AND friend_id = ?)").bind(me, target, target, me),
      env.DB.prepare("DELETE FROM friend_requests WHERE (from_account = ? AND to_account = ?) OR (from_account = ? AND to_account = ?)").bind(me, target, target, me),
      env.DB.prepare("DELETE FROM key_wraps WHERE kind = 'profile-key' AND ((from_account = ? AND to_account = ?) OR (from_account = ? AND to_account = ?))").bind(me, target, target, me),
    ]);
    return new Response(null, { status: 204 });
  }
  return problem(405, "Method not allowed");
}

const MAX_GROUP_MEMBERS = 30;
const B64URL = /^[A-Za-z0-9_-]+$/;

function decodeBlob(value, maxBytes) {
  if (typeof value !== "string" || !value.length || value.length > maxBytes * 2 || value.length % 4 === 1 || !B64URL.test(value)) return null;
  try {
    const bytes = fromB64url(value);
    return bytes.length > 0 && bytes.length <= maxBytes ? bytes : null;
  } catch {
    return null;
  }
}

async function groups(request, env, parts) {
  const me = await account(env, request);
  if (!me) return problem(401, "Signed out");
  const now = Date.now();
  const [, , id, step, target] = parts; // ["api", "groups", id?, step?, target?]
  if (!id && request.method === "GET") {
    const limited = readRateLimit("groups_get", me, 60, 60_000);
    if (limited) return limited;
    const groupRows = await env.DB.prepare(
      "SELECT g.id, g.owner_id, g.name_blob, g.rev, g.invite_token FROM groups g JOIN group_members m ON m.group_id = g.id WHERE m.account_id = ? AND g.deleted_at IS NULL ORDER BY g.created_at DESC"
    ).bind(me).all();
    // Backward-compatible backfill for pre-migration groups without an invite_token.
    for (const g of groupRows.results) {
      if (!g.invite_token) {
        const token = random(16);
        const upd = await env.DB.prepare(
          "UPDATE groups SET invite_token = ? WHERE id = ? AND invite_token IS NULL AND deleted_at IS NULL"
        ).bind(token, g.id).run();
        if (upd.meta?.changes > 0) {
          g.invite_token = token;
        } else {
          const fresh = await env.DB.prepare("SELECT invite_token FROM groups WHERE id = ?").bind(g.id).first();
          g.invite_token = fresh?.invite_token || null;
        }
      }
    }
    const membersByGroup = new Map();
    if (groupRows.results.length) {
      const memberRows = await env.DB.prepare(
        `SELECT m.group_id, m.account_id, m.entry_blob, a.identity_pub, h.handle, h.display_name
         FROM group_members m
         JOIN group_members mine ON mine.group_id = m.group_id AND mine.account_id = ?
         JOIN groups g ON g.id = m.group_id AND g.deleted_at IS NULL
         LEFT JOIN accounts a ON a.id = m.account_id
         LEFT JOIN handles h ON h.account_id = m.account_id
         ORDER BY m.joined_at ASC`
      ).bind(me).all();
      for (const m of memberRows.results) {
        if (!membersByGroup.has(m.group_id)) membersByGroup.set(m.group_id, []);
        membersByGroup.get(m.group_id).push({
          accountId: m.account_id,
          entryBlob: b64url(new Uint8Array(m.entry_blob)),
          identityPub: m.identity_pub || null,
          handle: m.handle || null,
          displayName: m.display_name || null,
        });
      }
    }
    return json({
      groups: groupRows.results.map((g) => ({
        id: g.id,
        ownerId: g.owner_id,
        isOwner: g.owner_id === me,
        rev: g.rev,
        inviteToken: g.invite_token || null,
        nameBlob: b64url(new Uint8Array(g.name_blob)),
        members: membersByGroup.get(g.id) || [],
      })),
    });
  }
  if (!id && request.method === "POST") {
    const limited = await rateLimit(env, "group_create", me, 20, 3_600_000);
    if (limited) return limited;
    const { data: body, error: bodyError } = await readJson(request, 8 * 1024);
    if (bodyError) return bodyError;
    const nameBlob = decodeBlob(body.nameBlob, 512);
    const entryBlob = decodeBlob(body.entryBlob, 2048);
    if (!nameBlob || !entryBlob) return problem(400, "Bad request");
    const newId = random(16);
    const inviteToken = random(16);
    const [grpRes] = await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO groups (id, owner_id, name_blob, rev, created_at, invite_token)
         SELECT ?, ?, ?, 1, ?, ?
         WHERE (SELECT COUNT(*) FROM groups WHERE owner_id = ? AND deleted_at IS NULL) < ?`
      ).bind(newId, me, nameBlob, now, inviteToken, me, MAX_GROUPS_PER_ACCOUNT),
      env.DB.prepare(
        `INSERT INTO group_members (group_id, account_id, entry_blob, joined_at)
         SELECT ?, ?, ?, ?
         WHERE EXISTS (SELECT 1 FROM groups WHERE id = ? AND owner_id = ? AND deleted_at IS NULL)`
      ).bind(newId, me, entryBlob, now, newId, me),
    ]);
    if (!grpRes.meta?.changes) {
      return problem(409, `You can own at most ${MAX_GROUPS_PER_ACCOUNT} groups.`);
    }
    return json({ id: newId, rev: 1, inviteToken }, 201);
  }
  if (!id || !ID.test(id)) return problem(404, "Not found");
  const group = await env.DB.prepare("SELECT id, owner_id, rev, deleted_at, invite_token FROM groups WHERE id = ?").bind(id).first();
  if (!group) return problem(404, "This group invite has expired or doesn't exist");
  if (group.deleted_at) return problem(410, "The owner deleted this group");
  if (step === "join" && request.method === "POST") {
    const limited = await rateLimit(env, "group_mutate", me, 60, 10 * 60_000);
    if (limited) return limited;
    const { data: body, error: bodyError } = await readJson(request, 8 * 1024);
    if (bodyError) return bodyError;
    const entryBlob = decodeBlob(body.entryBlob, 2048);
    if (!entryBlob) return problem(400, "Bad request");
    const revoked = await env.DB.prepare(
      "SELECT 1 FROM group_revocations WHERE group_id = ? AND account_id = ?"
    ).bind(id, me).first();
    if (revoked) return problem(403, "You were removed from this group");
    const existing = await env.DB.prepare("SELECT 1 FROM group_members WHERE group_id = ? AND account_id = ?").bind(id, me).first();
    if (!existing) {
      if (!group.invite_token || typeof body.inviteToken !== "string" || !equalText(body.inviteToken, group.invite_token)) {
        return problem(403, "Invalid or expired group invite");
      }
    }
    const [insRes, updRes] = await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO group_members (group_id, account_id, entry_blob, joined_at)
         SELECT ?, ?, ?, ?
         WHERE EXISTS (SELECT 1 FROM groups WHERE id = ? AND deleted_at IS NULL)
           AND NOT EXISTS (SELECT 1 FROM group_revocations WHERE group_id = ? AND account_id = ?)
           AND (
             EXISTS (SELECT 1 FROM group_members WHERE group_id = ? AND account_id = ?)
             OR (
               EXISTS (SELECT 1 FROM groups WHERE id = ? AND invite_token IS NOT NULL AND invite_token = ?)
               AND (SELECT COUNT(*) FROM group_members WHERE group_id = ?) < ?
             )
           )
         ON CONFLICT(group_id, account_id) DO UPDATE SET entry_blob = excluded.entry_blob, joined_at = excluded.joined_at`
      ).bind(id, me, entryBlob, now, id, id, me, id, me, id, typeof body.inviteToken === "string" ? body.inviteToken : "", id, MAX_GROUP_MEMBERS),
      env.DB.prepare(
        `UPDATE groups SET rev = rev + 1
         WHERE id = ? AND deleted_at IS NULL
           AND EXISTS (SELECT 1 FROM group_members WHERE group_id = ? AND account_id = ?)
           AND NOT EXISTS (SELECT 1 FROM group_revocations WHERE group_id = ? AND account_id = ?)
         RETURNING rev`
      ).bind(id, id, me, id, me),
    ]);
    if (!insRes.meta?.changes) {
      const fresh = await env.DB.prepare("SELECT deleted_at, invite_token FROM groups WHERE id = ?").bind(id).first();
      if (!fresh) return problem(404, "This group invite has expired or doesn't exist");
      if (fresh.deleted_at) return problem(410, "The owner deleted this group");
      const nowRevoked = await env.DB.prepare(
        "SELECT 1 FROM group_revocations WHERE group_id = ? AND account_id = ?"
      ).bind(id, me).first();
      if (nowRevoked) return problem(403, "You were removed from this group");
      if (!fresh.invite_token || typeof body.inviteToken !== "string" || !equalText(body.inviteToken, fresh.invite_token)) {
        return problem(403, "Invalid or expired group invite");
      }
      return problem(409, "This group is full (30 members max).");
    }
    const rev = updRes.results?.[0]?.rev ?? (group.rev + 1);
    return json({ id, rev });
  }
  if (step === "entry" && request.method === "PUT") {
    const limited = await rateLimit(env, "group_mutate", me, 60, 10 * 60_000);
    if (limited) return limited;
    const { data: body, error: bodyError } = await readJson(request, 8 * 1024);
    if (bodyError) return bodyError;
    const entryBlob = decodeBlob(body.entryBlob, 2048);
    if (!entryBlob) return problem(400, "Bad request");
    const [updMember, updGroup] = await env.DB.batch([
      env.DB.prepare(
        `UPDATE group_members SET entry_blob = ?
         WHERE group_id = ? AND account_id = ?
           AND EXISTS (SELECT 1 FROM groups WHERE id = ? AND deleted_at IS NULL)`
      ).bind(entryBlob, id, me, id),
      env.DB.prepare(
        `UPDATE groups SET rev = rev + 1
         WHERE id = ? AND deleted_at IS NULL
           AND EXISTS (SELECT 1 FROM group_members WHERE group_id = ? AND account_id = ?)
         RETURNING rev`
      ).bind(id, id, me),
    ]);
    if (!updMember.meta?.changes) {
      const fresh = await env.DB.prepare("SELECT deleted_at FROM groups WHERE id = ?").bind(id).first();
      if (!fresh) return problem(404, "This group invite has expired or doesn't exist");
      if (fresh.deleted_at) return problem(410, "The owner deleted this group");
      return problem(403, "Not in this group");
    }
    const rev = updGroup.results?.[0]?.rev ?? (group.rev + 1);
    return json({ rev });
  }
  if (step === "leave" && request.method === "POST") {
    const limited = await rateLimit(env, "group_mutate", me, 60, 10 * 60_000);
    if (limited) return limited;
    if (group.owner_id === me) return problem(400, "Delete the group instead of leaving it.");
    await env.DB.batch([
      env.DB.prepare("DELETE FROM group_members WHERE group_id = ? AND account_id = ?").bind(id, me),
      // This group's key wraps to/from the leaver; profile-key wraps (friendship) stay.
      env.DB.prepare("DELETE FROM key_wraps WHERE kind = 'group-key' AND context_id = ? AND (to_account = ? OR from_account = ?)").bind(id, me, me),
      env.DB.prepare("UPDATE groups SET rev = rev + 1 WHERE id = ? AND deleted_at IS NULL").bind(id),
    ]);
    return new Response(null, { status: 204 });
  }
  if (step === "members" && target && request.method === "DELETE") {
    const limited = await rateLimit(env, "group_mutate", me, 60, 10 * 60_000);
    if (limited) return limited;
    if (group.owner_id !== me) return problem(403, "Only the group owner can remove members");
    if (target === me) return problem(400, "Delete the group instead of removing yourself.");
    const nextInviteToken = random(16);
    await env.DB.batch([
      env.DB.prepare("DELETE FROM group_members WHERE group_id = ? AND account_id = ?").bind(id, target),
      env.DB.prepare("DELETE FROM key_wraps WHERE kind = 'group-key' AND context_id = ? AND (to_account = ? OR from_account = ?)").bind(id, target, target),
      env.DB.prepare(
        "INSERT INTO group_revocations (group_id, account_id, revoked_at) VALUES (?, ?, ?) ON CONFLICT(group_id, account_id) DO UPDATE SET revoked_at = excluded.revoked_at"
      ).bind(id, target, now),
      env.DB.prepare("UPDATE groups SET rev = rev + 1, invite_token = ? WHERE id = ? AND deleted_at IS NULL").bind(nextInviteToken, id),
    ]);
    return new Response(null, { status: 204 });
  }
  if (!step && request.method === "DELETE") {
    const limited = await rateLimit(env, "group_mutate", me, 60, 10 * 60_000);
    if (limited) return limited;
    if (group.owner_id !== me) return problem(403, "Only the group owner can delete this group");
    await env.DB.batch([
      env.DB.prepare("UPDATE groups SET deleted_at = ?, name_blob = X'', invite_token = NULL WHERE id = ?").bind(now, id),
      env.DB.prepare("DELETE FROM group_members WHERE group_id = ?").bind(id),
      env.DB.prepare("DELETE FROM group_revocations WHERE group_id = ?").bind(id),
      env.DB.prepare("DELETE FROM key_wraps WHERE kind = 'group-key' AND context_id = ?").bind(id),
      env.DB.prepare("DELETE FROM messages WHERE thread_id = ?").bind(id),
    ]);
    return new Response(null, { status: 204 });
  }
  return problem(405, "Method not allowed");
}

const MAX_KEY_WRAP_BATCH = 50;

/**
 * Key-wrap mailbox: sealed profile/group keys deposited for friends and group
 * members, who collect and ack them. Blobs are opaque; the server only checks
 * the relationship entitles the recipient to the key being wrapped.
 */
async function keyWraps(request, env, parts) {
  const me = await account(env, request);
  if (!me) return problem(401, "Signed out");
  const now = Date.now();
  const id = parts[2];
  if (!id && request.method === "POST") {
    const limited = await rateLimit(env, "key_wraps_post", me, 30, 10 * 60_000);
    if (limited) return limited;
    const { data: body, error: bodyError } = await readJson(request, MAX_BODY);
    if (bodyError) return bodyError;
    if (!Array.isArray(body.wraps) || body.wraps.length === 0 || body.wraps.length > MAX_KEY_WRAP_BATCH) {
      return problem(400, "Bad request");
    }
    const results = new Array(body.wraps.length);
    const pending = [];
    const friendTargetSet = new Set();
    const groupIdSet = new Set();
    const groupRecipientSet = new Set();

    for (let i = 0; i < body.wraps.length; i++) {
      const wrap = body.wraps[i];
      const toAccount = wrap && typeof wrap === "object" ? wrap.toAccount : null;
      const kind = wrap && typeof wrap === "object" ? wrap.kind : null;
      const contextId = wrap && typeof wrap === "object" && wrap.contextId !== undefined ? wrap.contextId : "";
      const reject = (error) => {
        results[i] = { toAccount: toAccount ?? null, kind: kind ?? null, contextId, accepted: false, error };
      };
      if (kind !== "profile-key" && kind !== "group-key") { reject("invalid_kind"); continue; }
      if (typeof toAccount !== "string" || !ID.test(toAccount) || toAccount === me) { reject("invalid_recipient"); continue; }
      if (typeof contextId !== "string" || (kind === "profile-key" ? contextId !== "" : !ID.test(contextId))) { reject("invalid_context"); continue; }
      if (!isSealedBlob(wrap.blob, 512)) { reject("invalid_blob"); continue; }
      pending.push({ index: i, toAccount, kind, contextId, blob: wrap.blob });
      if (kind === "profile-key") {
        friendTargetSet.add(toAccount);
      } else {
        groupIdSet.add(contextId);
        groupRecipientSet.add(toAccount);
      }
    }

    const friendTargets = [...friendTargetSet];
    const groupIds = [...groupIdSet];
    const groupRecipients = [...groupRecipientSet];
    const friendSet = new Set();
    const groupPairSet = new Set();

    const authQueries = [];
    if (friendTargets.length > 0) {
      const placeholders = friendTargets.map(() => "?").join(",");
      authQueries.push(
        env.DB.prepare(
          `SELECT friend_id FROM friendships WHERE account_id = ? AND friend_id IN (${placeholders})`
        ).bind(me, ...friendTargets).all().then((rows) => {
          for (const r of rows.results || []) friendSet.add(r.friend_id);
        })
      );
    }
    if (groupIds.length > 0) {
      const recPlaceholders = groupRecipients.map(() => "?").join(",");
      const chunkSize = Math.max(1, Math.min(25, 90 - 1 - groupRecipients.length));
      for (let offset = 0; offset < groupIds.length; offset += chunkSize) {
        const chunk = groupIds.slice(offset, offset + chunkSize);
        const grpPlaceholders = chunk.map(() => "?").join(",");
        authQueries.push(
          env.DB.prepare(
            `SELECT theirs.group_id, theirs.account_id
             FROM group_members mine
             JOIN groups g ON g.id = mine.group_id AND g.deleted_at IS NULL
             JOIN group_members theirs ON theirs.group_id = mine.group_id
             WHERE mine.account_id = ?
               AND mine.group_id IN (${grpPlaceholders})
               AND theirs.account_id IN (${recPlaceholders})`
          ).bind(me, ...chunk, ...groupRecipients).all().then((rows) => {
            for (const r of rows.results || []) groupPairSet.add(`${r.group_id}|${r.account_id}`);
          })
        );
      }
    }
    if (authQueries.length > 0) await Promise.all(authQueries);

    const upserts = [];
    for (const item of pending) {
      const ok = item.kind === "profile-key"
        ? friendSet.has(item.toAccount)
        : groupPairSet.has(`${item.contextId}|${item.toAccount}`);
      if (!ok) {
        results[item.index] = {
          toAccount: item.toAccount,
          kind: item.kind,
          contextId: item.contextId,
          accepted: false,
          error: item.kind === "profile-key" ? "not_friends" : "not_group_members",
        };
        continue;
      }
      // Upsert on the unique tuple: re-depositing refreshes blob + expiry,
      // keeping the original row id/created_at.
      upserts.push(
        env.DB.prepare(
          `INSERT INTO key_wraps (id, to_account, from_account, kind, context_id, blob, created_at, expires_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(to_account, from_account, kind, context_id)
           DO UPDATE SET blob = excluded.blob, expires_at = excluded.expires_at`
        ).bind(random(16), item.toAccount, me, item.kind, item.contextId, item.blob, now, now + LIFETIME)
      );
      results[item.index] = { toAccount: item.toAccount, kind: item.kind, contextId: item.contextId, accepted: true };
    }
    if (upserts.length > 0) await env.DB.batch(upserts);
    return json({ results });
  }
  if (!id && request.method === "GET") {
    const limited = readRateLimit("key_wraps_get", me, 60, 60_000);
    if (limited) return limited;
    const rows = await env.DB.prepare(
      "SELECT id, from_account, kind, context_id, blob, created_at FROM key_wraps WHERE to_account = ? AND expires_at > ? ORDER BY created_at ASC"
    ).bind(me, now).all();
    return json({
      wraps: rows.results.map((r) => ({
        id: r.id, fromAccount: r.from_account, kind: r.kind, contextId: r.context_id, blob: r.blob, createdAt: r.created_at,
      })),
    });
  }
  if (id && parts.length === 3 && request.method === "DELETE") {
    const limited = await rateLimit(env, "key_wraps_ack", me, 300, 10 * 60_000);
    if (limited) return limited;
    // Ack: recipient-only, and 204 even if already gone (idempotent collect).
    await env.DB.prepare("DELETE FROM key_wraps WHERE id = ? AND to_account = ?").bind(id, me).run();
    return new Response(null, { status: 204 });
  }
  return problem(405, "Method not allowed");
}

const MESSAGE_TTL = 30 * DAY;
const MAX_CHAT_BODY = 48 * 1024;
const MAX_EPHEMERAL_BYTES = 512 * 1024;
const EPHEMERAL_TTL_SEC = 900;
const EPHEMERAL_TTL_MS = EPHEMERAL_TTL_SEC * 1000;
const EPHEMERAL_MEMORY_STORE = new Map();
const MAX_EPHEMERAL_MEMORY_ITEMS = 128;

function ephemeralCacheRequest(threadId, mediaId) {
  return new Request(`https://ephemeral.tempo.invalid/${encodeURIComponent(threadId)}/${mediaId}`, {
    method: "GET",
  });
}

function pruneEphemeralMemory(now = Date.now()) {
  for (const [k, v] of EPHEMERAL_MEMORY_STORE) {
    if (v.expiresAt <= now) EPHEMERAL_MEMORY_STORE.delete(k);
  }
  while (EPHEMERAL_MEMORY_STORE.size >= MAX_EPHEMERAL_MEMORY_ITEMS) {
    const oldest = EPHEMERAL_MEMORY_STORE.keys().next().value;
    if (oldest === undefined) break;
    EPHEMERAL_MEMORY_STORE.delete(oldest);
  }
}

async function authorizeThread(env, me, threadId) {
  if (!threadId) return false;
  if (threadId.startsWith("dm:")) {
    const parts = threadId.split(":");
    if (parts.length !== 3 || !ID.test(parts[1]) || !ID.test(parts[2]) || parts[1] >= parts[2]) return false;
    if (me !== parts[1] && me !== parts[2]) return false;
    const other = me === parts[1] ? parts[2] : parts[1];
    const rel = await env.DB.prepare("SELECT 1 FROM friendships WHERE account_id = ? AND friend_id = ?").bind(me, other).first();
    return !!rel;
  }
  if (!ID.test(threadId)) return false;
  const row = await env.DB.prepare(
    "SELECT 1 FROM group_members m JOIN groups g ON g.id = m.group_id WHERE m.group_id = ? AND m.account_id = ? AND g.deleted_at IS NULL"
  ).bind(threadId, me).first();
  return !!row;
}

async function chatEphemeral(request, env, me, threadId, mediaId) {
  const now = Date.now();
  const cache = globalThis.caches?.default || null;
  if (!mediaId && request.method === "POST") {
    const limited = await rateLimit(env, "ephemeral_post", me, 20, 60_000);
    if (limited) return limited;
    const { tooLarge, bytes } = await readBytes(request, MAX_EPHEMERAL_BYTES);
    if (tooLarge) return problem(413, "Media larger than 512 KB");
    if (!bytes || bytes.length === 0) return problem(400, "Media body missing");
    const newMediaId = random(16);
    if (cache) {
      await cache.put(
        ephemeralCacheRequest(threadId, newMediaId),
        new Response(bytes, {
          status: 200,
          headers: {
            "content-type": "application/octet-stream",
            "cache-control": `public, max-age=${EPHEMERAL_TTL_SEC}`,
          },
        }),
      );
    } else {
      pruneEphemeralMemory(now);
      EPHEMERAL_MEMORY_STORE.set(`${threadId}:${newMediaId}`, {
        bytes: bytes.slice(),
        expiresAt: now + EPHEMERAL_TTL_MS,
      });
    }
    return json({ mediaId: newMediaId, expiresInSec: EPHEMERAL_TTL_SEC }, 201);
  }
  if (mediaId && request.method === "GET") {
    const limited = readRateLimit("ephemeral_get", me, 120, 60_000);
    if (limited) return limited;
    if (!ID.test(mediaId)) return problem(404, "Media expired or not found");
    if (cache) {
      const hit = await cache.match(ephemeralCacheRequest(threadId, mediaId));
      if (!hit) return problem(404, "Media expired or not found");
      const bytes = new Uint8Array(await hit.arrayBuffer());
      return new Response(bytes, {
        status: 200,
        headers: {
          "content-type": "application/octet-stream",
          "cache-control": `private, max-age=${EPHEMERAL_TTL_SEC}`,
        },
      });
    }
    const key = `${threadId}:${mediaId}`;
    const entry = EPHEMERAL_MEMORY_STORE.get(key);
    if (!entry || entry.expiresAt <= now) {
      if (entry) EPHEMERAL_MEMORY_STORE.delete(key);
      return problem(404, "Media expired or not found");
    }
    return new Response(entry.bytes, {
      status: 200,
      headers: {
        "content-type": "application/octet-stream",
        "cache-control": `private, max-age=${EPHEMERAL_TTL_SEC}`,
      },
    });
  }
  return problem(405, "Method not allowed");
}

async function chat(request, env, parts) {
  const me = await account(env, request);
  if (!me) return problem(401, "Signed out");
  // Web clients encodeURIComponent the thread id, so DM ids arrive as
  // "dm%3A<id>%3A<id>"; Android sends the colons raw. Decode before
  // authorising/storing so both address the same thread.
  let threadId = parts[2];
  try {
    threadId = decodeURIComponent(threadId || "");
  } catch {
    return problem(404, "Not found");
  }
  if (!threadId || parts.length > 5) return problem(404, "Not found");
  if (parts.length > 3 && parts[3] !== "ephemeral") return problem(404, "Not found");
  const allowed = await authorizeThread(env, me, threadId);
  if (!allowed) return problem(403, "Not in this thread");
  if (parts[3] === "ephemeral") {
    return chatEphemeral(request, env, me, threadId, parts[4] || null);
  }
  const url = new URL(request.url);
  const now = Date.now();
  if (request.method === "GET") {
    const after = Math.max(0, Number(url.searchParams.get("after") || 0) || 0);
    const afterId = (url.searchParams.get("afterId") || "").slice(0, 64);
    const rows = afterId
      ? await env.DB.prepare(
          "SELECT id, sender_id, body_blob, created_at FROM messages WHERE thread_id = ? AND (created_at > ? OR (created_at = ? AND id > ?)) AND expires_at > ? ORDER BY created_at ASC, id ASC LIMIT 50"
        ).bind(threadId, after, after, afterId, now).all()
      : await env.DB.prepare(
          "SELECT id, sender_id, body_blob, created_at FROM messages WHERE thread_id = ? AND created_at > ? AND expires_at > ? ORDER BY created_at ASC, id ASC LIMIT 50"
        ).bind(threadId, after, now).all();
    const list = rows.results || [];
    const lastId = list.length ? list[list.length - 1].id : "empty";
    const etag = afterId ? `"${threadId}:${after}:${afterId}:${lastId}:${list.length}"` : `"${threadId}:${after}:${lastId}:${list.length}"`;
    if (request.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers: { etag } });
    const limited = readRateLimit("chat_get", me, 120, 60_000);
    if (limited) return limited;
    return json({
      messages: list.map((r) => ({
        id: r.id,
        senderId: r.sender_id,
        bodyBlob: b64url(new Uint8Array(r.body_blob)),
        createdAt: r.created_at,
      })),
    }, 200, { etag });
  }
  if (request.method === "POST") {
    const limited = await rateLimit(env, "chat_post", me, 60, 60_000);
    if (limited) return limited;
    const { data: body, error: bodyError } = await readJson(request, 80 * 1024);
    if (bodyError) return bodyError;
    const bodyBlob = decodeBlob(body.bodyBlob, MAX_CHAT_BODY);
    if (!bodyBlob) return problem(400, "Message missing or larger than 48 KB");
    const msgId = random(16);
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO messages (id, thread_id, sender_id, body_blob, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)"
      ).bind(msgId, threadId, me, bodyBlob, now, now + MESSAGE_TTL),
      env.DB.prepare(
        `DELETE FROM messages
         WHERE thread_id = ?
           AND id != ?
           AND id NOT IN (
             SELECT id FROM messages
             WHERE thread_id = ? AND id != ?
             ORDER BY created_at DESC, id DESC
             LIMIT ?
           )`
      ).bind(threadId, msgId, threadId, msgId, MAX_MESSAGES_PER_THREAD - 1),
    ]);
    return json({ id: msgId, senderId: me, createdAt: now }, 201);
  }
  return problem(405, "Method not allowed");
}

async function handles(request, env, parts) {
  const me = await account(env, request);
  if (!me) return problem(401, "Signed out");
  let raw;
  try {
    raw = decodeURIComponent(parts[2] || "");
  } catch {
    return problem(400, "Bad request");
  }
  if (!raw || parts.length > 3) return problem(404, "Not found");
  const now = Date.now();
  if (raw === "me") {
    if (request.method === "GET") {
      const row = await env.DB.prepare("SELECT handle, display_name FROM handles WHERE account_id = ?").bind(me).first();
      return json({ handle: row?.handle || null, displayName: row?.display_name || null });
    }
    if (request.method === "PUT") {
      const limited = await rateLimit(env, "handle_set", me, 10, 3_600_000);
      if (limited) return limited;
      const { data: body, error: bodyError } = await readJson(request, 4 * 1024);
      if (bodyError) return bodyError;
      const h = cleanHandle(body.handle);
      if (!HANDLE.test(h)) return problem(400, "Handles use 3–24 lowercase letters, numbers, or underscores.");
      const displayName = (typeof body.displayName === "string" ? body.displayName : "").trim().slice(0, 40) || "Tempo user";
      const existing = await env.DB.prepare("SELECT account_id FROM handles WHERE handle = ?").bind(h).first();
      if (existing && existing.account_id !== me) return problem(409, "That handle is already taken");
      try {
        await env.DB.batch([
          env.DB.prepare("DELETE FROM handles WHERE account_id = ?").bind(me),
          env.DB.prepare("INSERT INTO handles (handle, account_id, display_name, updated_at) VALUES (?, ?, ?, ?)").bind(h, me, displayName, now),
        ]);
      } catch (e) {
        if (isUniqueConstraintError(e)) return problem(409, "That handle is already taken");
        throw e;
      }
      return json({ handle: h, displayName });
    }
    return problem(405, "Method not allowed");
  }
  if (request.method !== "GET") return problem(405, "Method not allowed");
  const limited = readRateLimit("handle_lookup", me, 30, 60_000);
  if (limited) return limited;
  const h = cleanHandle(raw);
  if (!HANDLE.test(h)) return problem(400, "Handles use 3–24 lowercase letters, numbers, or underscores.");
  const row = await env.DB.prepare(
    "SELECT h.account_id, h.handle, h.display_name, a.identity_pub FROM handles h LEFT JOIN accounts a ON a.id = h.account_id WHERE h.handle = ?"
  ).bind(h).first();
  if (!row) return problem(404, "No account found with that handle");
  const isSelf = row.account_id === me;
  const rel = isSelf ? null : await env.DB.prepare("SELECT 1 FROM friendships WHERE account_id = ? AND friend_id = ?").bind(me, row.account_id).first();
  const out = isSelf ? null : await env.DB.prepare("SELECT 1 FROM friend_requests WHERE from_account = ? AND to_account = ?").bind(me, row.account_id).first();
  return json({
    accountId: row.account_id,
    handle: row.handle,
    displayName: row.display_name,
    identityPub: row.identity_pub || null,
    isFriend: !!rel,
    isSelf,
    outgoingRequest: !!out,
  });
}

async function api(request, env, url) {
  const usingCookie = !request.headers.get("x-tempo-session") && !!readCookie(request, SESSION_COOKIE);
  if (usingCookie && request.method !== "GET" && request.method !== "HEAD") {
    if (!allowedOrigins(env).has(request.headers.get("origin"))) {
      return problem(403, "Cross-site request blocked");
    }
  }
  const parts = url.pathname.split("/").filter(Boolean); // ["api", "t", id?]
  if (parts[1] === "friends") return friends(request, env, parts);
  if (parts[1] === "handles") return handles(request, env, parts);
  if (parts[1] === "groups") return groups(request, env, parts);
  if (parts[1] === "key-wraps") return keyWraps(request, env, parts);
  if (parts[1] === "chat") return chat(request, env, parts);
  if (parts[1] === "auth") return auth(request, env, parts[2]);
  if (parts[1] === "me") return me(request, env, parts);
  const id = parts[2];
  if (parts[1] !== "t") return problem(404, "Not found");
  const now = Date.now();

  if (!id && request.method === "POST") {
    const limited = await rateLimit(env, "share_create", await clientIpHash(request), 30, 3_600_000);
    if (limited) return limited;
    const body = await readBody(request);
    if (!body) return problem(413, "Snapshot missing or larger than 64 KB");
    const newId = random(16), token = random(32);
    const me = await account(env, request);
    const ownerHash = await sha256(token);
    // Signed in: the link also belongs to the account, so any of its devices can manage it.
    if (me) {
      const res = await env.DB.prepare(
        `INSERT INTO shares (id, rev, body, size, owner_hash, created_at, updated_at, expires_at, account_id)
         SELECT ?, 1, ?, ?, ?, ?, ?, ?, ?
         WHERE (SELECT COUNT(*) FROM shares WHERE account_id = ? AND deleted_at IS NULL AND expires_at >= ?) < ?`
      ).bind(newId, body, body.length, ownerHash, now, now, now + LIFETIME, me, me, now, MAX_SHARES_PER_ACCOUNT).run();
      if (!res.meta?.changes) {
        return problem(409, `You can have at most ${MAX_SHARES_PER_ACCOUNT} active shared links.`);
      }
    } else {
      await env.DB.prepare(
        "INSERT INTO shares (id, rev, body, size, owner_hash, created_at, updated_at, expires_at, account_id) VALUES (?, 1, ?, ?, ?, ?, ?, ?, NULL)"
      ).bind(newId, body, body.length, ownerHash, now, now, now + LIFETIME).run();
    }
    return json({ id: newId, ownerToken: token, rev: 1 }, 201);
  }
  if (!id || !ID.test(id)) return problem(404, "Not found");

  if (request.method === "GET" || request.method === "HEAD") {
    const row = await env.DB.prepare("SELECT rev, body, deleted_at, expires_at FROM shares WHERE id = ?").bind(id).first();
    if (row && !row.deleted_at && row.expires_at >= now) {
      const etag = `"${row.rev}"`;
      if (request.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers: { etag } });
    }
    const limited = readRateLimit("share_get", await clientIpHash(request), 120, 60_000);
    if (limited) return limited;
    if (!row || (!row.deleted_at && row.expires_at < now)) return problem(404, "This link has expired or never existed");
    if (row.deleted_at) return problem(410, "The owner stopped sharing this timetable");
    const etag = `"${row.rev}"`;
    // D1 returns BLOBs as an array of numbers or an ArrayBuffer depending on the runtime; send real bytes.
    return new Response(request.method === "HEAD" ? null : new Uint8Array(row.body), {
      headers: { "content-type": "application/octet-stream", etag, "x-tempo-rev": String(row.rev), "cache-control": "no-cache" } });
  }
  if (request.method === "PUT") {
    const limited = await rateLimit(env, "share_mutate", await clientIpHash(request), 60, 10 * 60_000);
    if (limited) return limited;
    const row = await owner(env, request, id);
    if (!row) return problem(403, "Not the owner of this link");
    const body = await readBody(request);
    if (!body) return problem(413, "Snapshot missing or larger than 64 KB");
    const upd = await env.DB.prepare(
      "UPDATE shares SET body = ?, size = ?, rev = rev + 1, updated_at = ?, expires_at = ? WHERE id = ? AND deleted_at IS NULL RETURNING rev"
    ).bind(body, body.length, now, now + LIFETIME, id).run();
    if (!upd.meta?.changes || !upd.results?.length) {
      const current = await env.DB.prepare("SELECT deleted_at FROM shares WHERE id = ?").bind(id).first();
      if (current?.deleted_at) return problem(410, "The owner stopped sharing this timetable");
      return problem(404, "This link has expired or never existed");
    }
    return json({ id, rev: upd.results[0].rev });
  }
  if (request.method === "DELETE") {
    const limited = await rateLimit(env, "share_mutate", await clientIpHash(request), 60, 10 * 60_000);
    if (limited) return limited;
    if (!await owner(env, request, id)) return problem(403, "Not the owner of this link");
    await env.DB.prepare("UPDATE shares SET body = NULL, size = 0, owner_hash = '', deleted_at = ? WHERE id = ?").bind(now, id).run();
    return new Response(null, { status: 204 });
  }
  return problem(405, "Method not allowed");
}

function assetLinks(env) {
  const list = (v) => (v || "").split(",").map((s) => s.trim()).filter(Boolean);
  // App links and passkeys (get_login_creds) for the release app; passkeys only for QA builds.
  const links = [{ relation: ["delegate_permission/common.handle_all_urls", "delegate_permission/common.get_login_creds"],
    target: { namespace: "android_app", package_name: "cc.xdan.tempo", sha256_cert_fingerprints: list(env.ANDROID_CERT_FINGERPRINTS) } }];
  if (list(env.QA_CERT_FINGERPRINTS).length) links.push({ relation: ["delegate_permission/common.get_login_creds"],
    target: { namespace: "android_app", package_name: "cc.xdan.tempo.qa", sha256_cert_fingerprints: list(env.QA_CERT_FINGERPRINTS) } });
  return json(links, 200, { "cache-control": "max-age=3600" });
}

// Read-only viewer in the xdan.cc/tempo style. Decrypts in the browser with the key from the #fragment;
// loads the local Outfit font from /fonts/outfit-variable.woff2.
const LOGO = "data:image/svg+xml,%3csvg%20xmlns='http://www.w3.org/2000/svg'%20viewBox='0%200%20108%20108'%3e%3cpath%20fill='%23142718'%20d='M24%200h60q24%200%2024%2024v60q0%2024-24%2024H24Q0%20108%200%2084V24Q0%200%2024%200Z'/%3e%3cpath%20fill='%23B7F397'%20d='M35%2030h4q5%200%205%205v38q0%205-5%205h-4q-5%200-5-5V35q0-5%205-5Z'/%3e%3cpath%20fill='%23B7F397'%20d='M52%2030h4q5%200%205%205v11q0%205-5%205h-4q-5%200-5-5V35q0-5%205-5Z'/%3e%3cpath%20fill='%23B7F397'%20d='M69%2030h4q5%200%205%205v24q0%205-5%205h-4q-5%200-5-5V35q0-5%205-5Z'/%3e%3cpath%20fill='%2379B89D'%20d='M52%2055h4q5%200%205%205v13q0%205-5%205h-4q-5%200-5-5V60q0-5%205-5Z'/%3e%3cpath%20fill='%2379B89D'%20d='M69%2068h4q5%200%205%205v0q0%205-5%205h-4q-5%200-5-5v0q0-5%205-5Z'/%3e%3c/svg%3e";
const INSTALL = "https://xdan.cc/tempo/releases/";
const DEFAULT_OG_IMAGE_ALT = "Tempo — The social timetable on Android, iOS, and PC Web";
const escapeHtml = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const ogMeta = ({ title, description, origin, imageAlt = DEFAULT_OG_IMAGE_ALT }) => {
  const safeTitle = escapeHtml(title);
  const safeDesc = escapeHtml(description);
  const safeImage = escapeHtml(`${origin}/og-card.png`);
  const safeAlt = escapeHtml(imageAlt);
  return `<meta property="og:type" content="website"><meta property="og:site_name" content="Tempo"><meta property="og:title" content="${safeTitle}"><meta property="og:description" content="${safeDesc}"><meta property="og:image" content="${safeImage}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="${safeAlt}"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${safeTitle}"><meta name="twitter:description" content="${safeDesc}"><meta name="twitter:image" content="${safeImage}">`;
};
const handlePreview = (handle, displayName, found, origin = "https://tempo.xdan.cc") => {
  const rawName = displayName || `@${handle}`;
  const rawTitle = found ? `${rawName} is on Tempo` : "Profile not found · Tempo";
  const rawDesc = found
    ? `Add @${handle} as a friend on Tempo to see when you're both free. Free on Android, iOS, and PC Web.`
    : "This Tempo profile link doesn't match an active handle.";
  const safeHandle = escapeHtml(handle);
  const safeName = escapeHtml(rawName);
  const title = escapeHtml(rawTitle);
  const heading = found ? `${safeName} is<br><span>on Tempo</span>` : `Can't find<br><span>@${safeHandle}</span>`;
  const lead = found
    ? `Add @${safeHandle} as a friend on Tempo to see when you're both free.`
    : "This Tempo profile link doesn't match an active handle.";
  const openBtn = found
    ? `<a class="btn filled" href="tempo://add/@${safeHandle}"><svg viewBox="0 0 24 24"><path d="M19 19H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7h-2v7ZM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7Z"/></svg>Open in Tempo</a>`
    : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer"><meta name="robots" content="noindex"><meta name="theme-color" content="#0b0f0a"><title>${title}</title>
${ogMeta({ title: rawTitle, description: rawDesc, origin })}
<link rel="icon" href="${LOGO}">
<style>@font-face{font-family:Outfit;font-style:normal;font-weight:100 900;font-display:swap;src:url(/fonts/outfit-variable.woff2) format("woff2")}
:root{color-scheme:dark;--bg:#0b0f0a;--surface:#11160f;--container:#1a2117;--high:#232b20;--fg:#e2e5dc;--muted:#a9b0a3;--green:#b7f397;--on-green:#0f2a06}
*{box-sizing:border-box}html{background:var(--bg)}body{margin:0;font-family:Outfit,system-ui,sans-serif;color:var(--fg);background:var(--bg);-webkit-font-smoothing:antialiased;display:grid;place-items:center;min-height:100vh;padding:16px}
main{width:100%;max-width:520px}
.hero{position:relative;overflow:hidden;padding:36px 28px 32px;border:1px solid var(--container);border-radius:40px;background:var(--surface)}
.brand{display:flex;gap:14px;align-items:center}.brand img{width:52px;height:52px;border-radius:14px}
.brand b{display:block;font-size:24px;font-weight:600;letter-spacing:-.04em}.brand small{color:var(--muted);font-size:13px}
h1{margin:28px 0 12px;font-size:clamp(34px,9vw,52px);font-weight:500;line-height:1.05;letter-spacing:-.045em}h1 span{color:var(--green)}
.lead{margin:0;color:var(--muted);font-size:16px;line-height:1.5}
.actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:24px}
.btn{display:inline-flex;align-items:center;gap:8px;height:50px;padding:0 22px;border-radius:999px;font:600 15px Outfit,system-ui,sans-serif;text-decoration:none}
.btn.filled{background:var(--green);color:var(--on-green)}.btn.outlined{border:1px solid var(--high);color:var(--green)}
.btn svg{width:18px;height:18px;fill:currentColor}
.small{margin:14px 0 0;color:var(--muted);font-size:13px}</style></head>
<body><main><section class="hero">
<div class="brand"><img src="${LOGO}" alt=""><div><b>Tempo</b><small>Made by XDan</small></div></div>
<h1>${heading}</h1>
<p class="lead">${lead}</p>
<div class="actions">${openBtn}<a class="btn outlined" href="${INSTALL}"><svg viewBox="0 0 24 24"><path d="M12 16 7 11l1.4-1.45 2.6 2.6V4h2v8.15l2.6-2.6L17 11l-5 5Zm-6 4q-.83 0-1.41-.59Q4 18.83 4 18v-3h2v3h12v-3h2v3q0 .83-.59 1.41Q18.83 20 18 20Z"/></svg>Get Tempo</a></div>
<p class="small">Free on Android, iOS, and PC Web · Your timetables stay private</p>
</section></main></body></html>`;
};
const viewer = (id, origin = "https://tempo.xdan.cc") => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer"><meta name="robots" content="noindex"><meta name="theme-color" content="#0b0f0a"><title>Tempo timetable</title>
${ogMeta({ title: "Shared timetable · Tempo", description: "Open this end-to-end encrypted timetable in Tempo to see when you're both free — free on Android, iOS, and PC Web.", origin })}
<link rel="icon" href="${LOGO}">
<style>@font-face{font-family:Outfit;font-style:normal;font-weight:100 900;font-display:swap;src:url(/fonts/outfit-variable.woff2) format("woff2")}
:root{color-scheme:dark;--bg:#0b0f0a;--surface:#11160f;--container:#1a2117;--high:#232b20;--fg:#e2e5dc;--muted:#a9b0a3;--green:#b7f397;--on-green:#0f2a06;--mint:#79b89d;--spring:cubic-bezier(.34,1.56,.64,1)}
*{box-sizing:border-box}html{background:var(--bg)}body{margin:0;font-family:Outfit,system-ui,sans-serif;color:var(--fg);background:var(--bg);-webkit-font-smoothing:antialiased}
main{max-width:640px;margin:0 auto;padding:16px}
.hero{position:relative;overflow:hidden;padding:36px 28px 32px;border:1px solid var(--container);border-radius:40px;background:var(--surface);animation:rise .7s var(--spring) both}
.shape{position:absolute;right:-60px;top:-60px;width:220px;height:220px;color:var(--container);animation:spin 28s linear infinite;pointer-events:none}
.brand{position:relative;display:flex;gap:14px;align-items:center}.brand img{width:56px;height:56px;border-radius:16px}
.brand b{display:block;font-size:26px;font-weight:600;letter-spacing:-.04em}.brand small{color:var(--muted);font-size:13px}
h1{position:relative;margin:32px 0 14px;font-size:clamp(40px,11vw,64px);font-weight:500;line-height:1;letter-spacing:-.055em}h1 span{color:var(--green)}
.lead{position:relative;margin:0;color:var(--muted);font-size:17px;line-height:1.55}
.actions{position:relative;display:flex;flex-wrap:wrap;gap:10px;margin-top:24px}
.btn{display:inline-flex;align-items:center;gap:8px;height:52px;padding:0 24px;border-radius:999px;font:600 16px Outfit,system-ui,sans-serif;text-decoration:none;transition:transform .35s var(--spring),border-radius .35s var(--spring)}
.btn:active{transform:scale(.95);border-radius:16px}.btn.filled{background:var(--green);color:var(--on-green)}.btn.outlined{border:1px solid var(--high);color:var(--green)}
.btn svg{width:20px;height:20px;fill:currentColor}.small{position:relative;margin:14px 0 0;color:var(--muted);font-size:13px}
.week{margin-top:12px;padding:8px 20px 20px;border-radius:32px;background:var(--surface);border:1px solid var(--container)}
.day{margin:20px 4px 10px;font-size:15px;font-weight:600;letter-spacing:.02em;color:var(--muted);text-transform:uppercase}
.b{display:flex;justify-content:space-between;gap:12px;align-items:center;padding:14px 18px;border-radius:22px;margin:8px 0;color:#14200f;animation:rise .6s var(--spring) both}
.b strong{font-weight:600;font-size:17px}.t{font-variant-numeric:tabular-nums;font-size:14px;opacity:.8;white-space:nowrap}
.wave{display:block;width:100%;height:12px;margin:22px 0 6px;color:var(--green)}.wave path{animation:wave 1.4s linear infinite}
.empty{color:var(--muted);text-align:center;padding:24px}
footer{margin:22px 0 32px;text-align:center;color:var(--muted);font-size:13px}footer a{color:var(--green)}
@keyframes spin{to{transform:rotate(360deg)}}@keyframes rise{from{opacity:0;transform:translateY(16px) scale(.98)}}@keyframes wave{to{transform:translateX(-24px)}}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}</style></head>
<body><main>
<section class="hero"><svg class="shape" viewBox="0 0 100 100" aria-hidden="true"><path fill="currentColor" d="M50 2l7.6 9.3 11.6-3.4 2.7 11.8 11.8 2.7-3.4 11.6L98 42.4 90.7 50l7.3 7.6-9.3 7.6 3.4 11.6-11.8 2.7-2.7 11.8-11.6-3.4L50 98l-7.6-9.3-11.6 3.4-2.7-11.8-11.8-2.7 3.4-11.6L2 57.6 9.3 50 2 42.4l9.3-7.6-3.4-11.6 11.8-2.7 2.7-11.8 11.6 3.4z"/></svg>
<div class="brand"><img src="${LOGO}" alt=""><div><b>Tempo</b><small>Made by XDan</small></div></div>
<h1 id="title">Opening a<br><span>timetable…</span></h1>
<p class="lead" id="sub">It's end-to-end encrypted, so it's being decrypted here in your browser.</p>
<div class="actions"><a class="btn filled" id="open" href="tempo://t/${id}"><svg viewBox="0 0 24 24"><path d="M19 19H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7h-2v7ZM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7Z"/></svg>Open in Tempo</a>
<a class="btn outlined" href="${INSTALL}"><svg viewBox="0 0 24 24"><path d="M12 16 7 11l1.4-1.45 2.6 2.6V4h2v8.15l2.6-2.6L17 11l-5 5Zm-6 4q-.83 0-1.41-.59Q4 18.83 4 18v-3h2v3h12v-3h2v3q0 .83-.59 1.41Q18.83 20 18 20Z"/></svg>Install Tempo</a></div>
<p class="small">Free on Android, iOS, and PC Web · Your timetables stay private</p></section>
<section class="week" id="week" aria-live="polite"><svg class="wave" viewBox="0 0 600 12" preserveAspectRatio="none" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" d="M0 6q6-6 12 0t12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0"/></svg></section>
<footer>Shared privately with <a href="https://xdan.cc/tempo">Tempo</a>. Tempo's server can't read it.</footer></main>
<script>(async()=>{const id=${JSON.stringify(id)};const k=new URLSearchParams(location.hash.slice(1)).get("k");
const title=document.getElementById("title"),sub=document.getElementById("sub"),week=document.getElementById("week");document.getElementById("open").href="tempo://t/"+id+location.hash;
const heading=(a,b)=>{title.textContent="";title.append(a);title.append(document.createElement("br"));const s=document.createElement("span");s.textContent=b;title.append(s)};
const fail=(m)=>{heading("Can't show","this timetable");sub.textContent=m;week.innerHTML='<p class="empty">Ask the person who shared it for a new link.</p>'};
if(!k)return fail("This link is missing its key. Ask for the full link, including the part after #.");
const res=await fetch("/api/t/"+id);if(!res.ok)return fail(res.status===410?"The owner stopped sharing this timetable.":"This link has expired or doesn't exist.");
const data=new Uint8Array(await res.arrayBuffer());const raw=Uint8Array.from(atob(k.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0));
let s;try{const key=await crypto.subtle.importKey("raw",raw,"AES-GCM",false,["decrypt"]);
s=JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:data.slice(0,12)},key,data.slice(12))))}catch(e){return fail("This link's key doesn't match. Ask for the full link.")}
const t=s.timetable.timetable||s.timetable;heading(s.sharer?s.sharer+"'s":"Shared",t.name);document.title=(s.sharer?s.sharer+"'s ":"")+t.name+" · Tempo";
sub.textContent="Open it in Tempo to see when you're both free, or install Tempo to get started.";week.innerHTML="";
const subj=Object.fromEntries((t.subjects||[]).map(x=>[x.id,x]));const days=["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"];
const hm=m=>String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0");const hex=c=>"#"+((Number(c)>>>0)&0xffffff).toString(16).padStart(6,"0");
let n=0;for(let d=1;d<=7;d++){const ss=(t.sessions||[]).filter(x=>x.day===d).sort((a,b)=>a.time.start-b.time.start);if(!ss.length)continue;
const h=document.createElement("div");h.className="day";h.textContent=days[d-1];week.append(h);for(const x of ss){const sj=subj[x.subjectId]||{name:"Session",colour:0xffb7f397};
const e=document.createElement("div");e.className="b";e.style.background=hex(sj.colour);e.style.animationDelay=(n++*40)+"ms";const nm=document.createElement("strong");nm.textContent=sj.name;
const tm=document.createElement("span");tm.className="t";tm.textContent=hm(x.time.start)+"–"+hm(x.time.end)+(x.cycleWeek?" · week "+x.cycleWeek:"");e.append(nm,tm);week.append(e)}}
if(!n)week.innerHTML='<p class="empty">No sessions in this timetable yet.</p>'})()</script></body></html>`;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      try {
        const res = await api(request, env, url);
        if (res.status >= 500) logEvent("error", "api_error", { method: request.method, path: url.pathname, status: res.status });
        return res;
      } catch (e) {
        logEvent("error", "db_error", { method: request.method, path: url.pathname, error: e?.message || "unknown" });
        return problem(503, "Sharing is busy. Try again later.");
      }
    }
    if (url.pathname === "/.well-known/assetlinks.json") return assetLinks(env);
    const handlePage = url.pathname.match(/^\/@([A-Za-z0-9_]{3,24})$/);
    if (handlePage) {
      const ua = (request.headers.get("user-agent") || "").toLowerCase();
      const isCrawler = /bot|crawler|spider|discord|slack|whatsapp|telegram|facebookexternalhit|twitterbot|applebot|instagram|meta-externalagent|preview|curl|wget/i.test(ua);
      const acceptsHtml = (request.headers.get("accept") || "").includes("text/html");
      if (env.ASSETS && !isCrawler && acceptsHtml) {
        return env.ASSETS.fetch(request);
      }
      try {
        const limited = readRateLimit("handle_page", await clientIpHash(request), 60, 60_000);
        if (limited) return limited;
        const h = cleanHandle(handlePage[1]);
        const row = await env.DB.prepare("SELECT handle, display_name FROM handles WHERE handle = ?").bind(h).first();
        return new Response(handlePreview(h, row?.display_name, !!row, url.origin), {
          status: row ? 200 : 404,
          headers: {
            "content-type": "text/html; charset=utf-8",
            "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src 'self'; base-uri 'none'; form-action 'none'",
            "referrer-policy": "no-referrer",
            "x-content-type-options": "nosniff",
            "x-robots-tag": "noindex",
            "cache-control": "no-store",
          },
        });
      } catch (e) {
        logEvent("error", "db_error", { method: request.method, path: url.pathname, error: e?.message || "unknown" });
        return new Response("Service temporarily unavailable. Try again later.", {
          status: 503,
          headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
        });
      }
    }
    if (env.ASSETS) return env.ASSETS.fetch(request);
    const view = url.pathname.match(/^\/t\/([A-Za-z0-9_-]{22})$/);
    if (view) return new Response(viewer(view[1], url.origin), { headers: { "content-type": "text/html; charset=utf-8",
      "content-security-policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'",
      "referrer-policy": "no-referrer", "x-content-type-options": "nosniff" } });
    if (/^\/f\/[A-Za-z0-9_-]{22}$/.test(url.pathname)) return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><meta name="theme-color" content="#0b0f0a"><title>Tempo friend invite</title>${ogMeta({ title: "Tempo friend invite", description: "You're invited to be friends on Tempo. Share live schedules and find free time on Android, iOS, and PC Web.", origin: url.origin })}<style>@font-face{font-family:Outfit;font-style:normal;font-weight:100 900;font-display:swap;src:url(/fonts/outfit-variable.woff2) format("woff2")}</style></head><body style="font-family:Outfit,system-ui,sans-serif;background:#0b0f0a;color:#e2e3dc;display:grid;place-items:center;min-height:90vh;text-align:center;padding:24px"><div><h1 style="font-weight:600">You're invited to be friends on Tempo</h1><p>Open this link in Tempo to see when you're both free.</p><p style="color:#a9b0a3;font-size:13px">Free on Android, iOS, and PC Web · Your timetables stay private</p><p><a style="color:#b7f397" href="https://xdan.cc/tempo">Get Tempo</a></p></div></body></html>`, { headers: { "content-type": "text/html; charset=utf-8", "referrer-policy": "no-referrer", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; font-src 'self'" } });
    if (/^\/g\/[A-Za-z0-9_-]{22}$/.test(url.pathname)) return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><meta name="theme-color" content="#0b0f0a"><title>Tempo group invite</title>${ogMeta({ title: "Tempo group invite", description: "You're invited to a Tempo group to share free time together — free on Android, iOS, and PC Web.", origin: url.origin })}<style>@font-face{font-family:Outfit;font-style:normal;font-weight:100 900;font-display:swap;src:url(/fonts/outfit-variable.woff2) format("woff2")}</style></head><body style="font-family:Outfit,system-ui,sans-serif;background:#0b0f0a;color:#e2e3dc;display:grid;place-items:center;min-height:90vh;text-align:center;padding:24px"><div><h1 style="font-weight:600">You're invited to a Tempo group</h1><p>Open this link in Tempo to share frees together.</p><p style="color:#a9b0a3;font-size:13px">Free on Android, iOS, and PC Web · Your timetables stay private</p><p><a style="color:#b7f397" href="https://xdan.cc/tempo">Get Tempo</a></p></div></body></html>`, { headers: { "content-type": "text/html; charset=utf-8", "referrer-policy": "no-referrer", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; font-src 'self'" } });
    if (url.pathname === "/") return Response.redirect("https://xdan.cc/tempo", 302);
    return new Response("Tempo shares timetables privately. Get Tempo at https://xdan.cc/tempo", { status: 404 });
  },
  // Daily: remove expired snapshots, sessions, challenges, invites, rate limits, messages, key wraps and old tombstones.
  async scheduled(event, env) {
    const now = Date.now();
    await env.DB.batch([
      env.DB.prepare("DELETE FROM shares WHERE (deleted_at IS NULL AND expires_at < ?) OR (deleted_at IS NOT NULL AND deleted_at < ?)").bind(now, now - TOMBSTONE),
      env.DB.prepare("DELETE FROM groups WHERE deleted_at IS NOT NULL AND deleted_at < ?").bind(now - TOMBSTONE),
      env.DB.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(now),
      env.DB.prepare("UPDATE sessions SET prev_token_hash = NULL, prev_expires_at = NULL WHERE prev_expires_at IS NOT NULL AND prev_expires_at < ?").bind(now),
      env.DB.prepare("DELETE FROM challenges WHERE expires_at < ?").bind(now),
      env.DB.prepare("DELETE FROM invites WHERE expires_at < ?").bind(now),
      env.DB.prepare("DELETE FROM friend_requests WHERE created_at < ?").bind(now - FRIEND_REQUEST_TTL),
      env.DB.prepare("DELETE FROM messages WHERE expires_at < ?").bind(now),
      env.DB.prepare("DELETE FROM key_wraps WHERE expires_at < ?").bind(now),
      env.DB.prepare("DELETE FROM rate_limits WHERE reset_at < ?").bind(now),
    ]);
  },
};
