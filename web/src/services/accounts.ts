import {
  fromBase64Url,
  identityPublicKey,
  newKey,
  newRecoveryCode,
  open,
  prfSaltBytes,
  profileKey,
  recoveryKey,
  seal,
  ShareLink,
  toBase64Url,
  unwrapVaultKey,
  wrapKeyFromPrf,
  wrapVaultKey,
} from "../core/crypto";
import { broadcastCrossTabEvent, withCrossTabLock } from "../storage/crossTab";
import { deleteMeta, getMeta, setMeta } from "../storage/db";
import { clearAccountSessionLocally, storeAccountSessionLocally } from "../storage/keystore";
import { ApiError, apiRequest, detectDeviceName, throwApiError } from "./api";
import { decideVaultUnlock } from "./vaultUnlock";

export { decideVaultUnlock } from "./vaultUnlock";
export type { VaultUnlockDecision, VaultUnlockInput } from "./vaultUnlock";

const ROTATED_AT_KEY = "session-rotated-at";
const SEVEN_DAYS_MS = 7 * 86_400_000;

const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder("utf-8", { fatal: true });

function toBuffer(bytes: Uint8Array): ArrayBuffer {
  const buf = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buf).set(bytes);
  return buf;
}

interface PrfExtensionResults {
  prf?: {
    enabled?: boolean;
    results?: {
      first?: ArrayBuffer;
    };
  };
}

interface ChallengeResponse {
  challengeId: string;
  challenge: string;
  rpId: string;
  userId: string | null;
  excludeCredentials?: string[];
}

export interface TempoProfile {
  name: string;
  level: number;
  achievements: number;
  link?: ShareLink | null;
}

export interface PasskeyInfo {
  id: string;
  label: string | null;
  createdAt: number;
  hasWrappedVault: boolean;
}

export interface PasskeysState {
  passkeys: PasskeyInfo[];
  hasRecoveryVault: boolean;
}

export interface SessionInfo {
  id: string;
  deviceName: string;
  createdAt: number;
  lastUsedAt: number;
  expiresAt: number;
  current: boolean;
}

export interface AccountAuthResult {
  accountId: string;
  vaultKey: string | null;
  recoveryCode?: string;
  needsRecoveryCode?: string;
  /** Signed in, but the existing vault can't be unlocked from this sign-in
   *  (no PRF returned and no recovery code exists yet). No new key was
   *  created; the user must make a recovery code on a device that can
   *  already unlock, then sign in again. */
  needsRecoverySetup?: boolean;
}

export function isWebAuthnSupported(): boolean {
  return typeof window !== "undefined" && typeof navigator !== "undefined" && !!navigator.credentials && !!window.PublicKeyCredential;
}

async function fetchChallenge(kind: "register" | "login" | "add-passkey"): Promise<ChallengeResponse> {
  const res = await apiRequest("/auth/challenge", {
    method: "POST",
    json: { kind },
  });
  if (res.status !== 200) throwApiError(res.status, res.bytes);
  return res.json<ChallengeResponse>();
}

function extractPrfFirst(cred: PublicKeyCredential): Uint8Array | null {
  const ext = cred.getClientExtensionResults() as unknown as PrfExtensionResults;
  const first = ext?.prf?.results?.first;
  return first ? new Uint8Array(first) : null;
}

function prfEnabledInCreation(cred: PublicKeyCredential): boolean {
  const ext = cred.getClientExtensionResults() as unknown as PrfExtensionResults;
  return ext?.prf?.enabled === true;
}

function mapCredentialError(err: unknown, fallback: string): ApiError {
  if (err instanceof ApiError) return err;
  if (err instanceof DOMException) {
    if (err.name === "NotAllowedError" || err.name === "AbortError") {
      return new ApiError("Passkey prompt was cancelled.", 0);
    }
    if (err.name === "InvalidStateError") {
      return new ApiError("This device already has that passkey.", 0);
    }
  }
  return new ApiError(err instanceof Error ? `${fallback}: ${err.message}` : fallback, 0);
}

async function putVaultKey(
  wrapped: string,
  credentialId: string | null,
  createOnly = false,
): Promise<void> {
  const payload = credentialId
    ? { wrapped, credentialId }
    : createOnly
      ? { wrapped, createOnly: true }
      : { wrapped };
  const res = await apiRequest("/me/vault-key", {
    method: "PUT",
    json: payload,
  });
  if (res.status !== 204) throwApiError(res.status, res.bytes);
}

export async function evaluatePrfForCredential(
  credentialId: string,
  rpId: string,
): Promise<Uint8Array | null> {
  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);
  const salt = await prfSaltBytes();

  let cred: PublicKeyCredential | null;
  try {
    cred = (await navigator.credentials.get({
      publicKey: {
        challenge: toBuffer(challenge),
        rpId,
        timeout: 120_000,
        userVerification: "required",
        allowCredentials: [
          {
            type: "public-key",
            id: toBuffer(fromBase64Url(credentialId)),
          },
        ],
        extensions: { prf: { eval: { first: toBuffer(salt) } } } as unknown as AuthenticationExtensionsClientInputs,
      },
    })) as PublicKeyCredential | null;
  } catch {
    return null;
  }
  if (!cred || cred.id !== credentialId) return null;
  return extractPrfFirst(cred);
}

async function runLoginAssertion(): Promise<{
  accountId: string;
  credentialId: string;
  prf: Uint8Array | null;
  wrappedVault: string | null;
  recoveryVault: string | null;
  hasVault: boolean;
  hasWrappedVault: boolean;
}> {
  const c = await fetchChallenge("login");
  const salt = await prfSaltBytes();

  let cred: PublicKeyCredential | null;
  try {
    cred = (await navigator.credentials.get({
      publicKey: {
        challenge: toBuffer(fromBase64Url(c.challenge)),
        rpId: c.rpId,
        timeout: 120_000,
        userVerification: "required",
        allowCredentials: [],
        extensions: { prf: { eval: { first: toBuffer(salt) } } } as unknown as AuthenticationExtensionsClientInputs,
      },
    })) as PublicKeyCredential | null;
  } catch (e) {
    throw mapCredentialError(e, "Couldn't sign in");
  }
  if (!cred) throw new ApiError("Passkey prompt was cancelled.", 0);

  const resp = cred.response as AuthenticatorAssertionResponse;
  const res = await apiRequest("/auth/login", {
    method: "POST",
    cookieAuth: true,
    json: {
      challengeId: c.challengeId,
      credentialId: cred.id,
      deviceName: detectDeviceName(),
      response: {
        id: cred.id,
        clientDataJSON: toBase64Url(new Uint8Array(resp.clientDataJSON)),
        authenticatorData: toBase64Url(new Uint8Array(resp.authenticatorData)),
        signature: toBase64Url(new Uint8Array(resp.signature)),
      },
    },
  });
  if (res.status !== 200) throwApiError(res.status, res.bytes);
  const body = res.json<{
    accountId: string;
    wrappedVault: string | null;
    recoveryVault: string | null;
    hasVault?: boolean;
    vaultRev?: number;
    hasWrappedVault?: boolean;
  }>();
  return {
    accountId: body.accountId,
    credentialId: cred.id,
    prf: extractPrfFirst(cred),
    wrappedVault: body.wrappedVault,
    recoveryVault: body.recoveryVault,
    // Older servers omit these; wrappedVault alone still triggers the
    // blocked state in decideVaultUnlock, covering the QR sign-in case.
    hasVault: body.hasVault ?? false,
    hasWrappedVault: body.hasWrappedVault ?? false,
  };
}

async function setupNewVault(
  accountId: string,
  credentialId: string,
  prf: Uint8Array | null,
): Promise<AccountAuthResult> {
  const vaultKey = newKey();
  // Always create a recovery copy, even when PRF works: cross-device (QR)
  // passkey sign-in returns no PRF secret, so a PRF-only account can never
  // unlock its vault on another device.
  const code = newRecoveryCode();
  const recoveryWrapped = await wrapVaultKey(vaultKey, await recoveryKey(code, accountId));
  await putVaultKey(recoveryWrapped, null, true);
  if (prf) {
    const wrapped = await wrapVaultKey(vaultKey, await wrapKeyFromPrf(prf));
    await putVaultKey(wrapped, credentialId);
  }
  await storeAccountSessionLocally(accountId, vaultKey);
  await setMeta(ROTATED_AT_KEY, Date.now());
  return { accountId, vaultKey, recoveryCode: code };
}

export async function createAccount(displayName: string): Promise<AccountAuthResult> {
  if (!isWebAuthnSupported()) {
    throw new ApiError("Passkeys aren't supported in this browser.", 0);
  }
  const c = await fetchChallenge("register");
  if (!c.userId) throw new ApiError("Missing user handle from server.", 500);
  const salt = await prfSaltBytes();
  const cleanName = displayName.trim() || "Tempo";
  const label = detectDeviceName();

  let cred: PublicKeyCredential | null;
  try {
    cred = (await navigator.credentials.create({
      publicKey: {
        challenge: toBuffer(fromBase64Url(c.challenge)),
        rp: { id: c.rpId, name: "Tempo" },
        user: {
          id: toBuffer(utf8Encoder.encode(c.userId)),
          name: cleanName,
          displayName: cleanName,
        },
        pubKeyCredParams: [
          { type: "public-key", alg: -7 },
          { type: "public-key", alg: -257 },
        ],
        timeout: 120_000,
        attestation: "none",
        authenticatorSelection: {
          residentKey: "required",
          requireResidentKey: true,
          userVerification: "required",
        },
        extensions: { prf: { eval: { first: toBuffer(salt) } } } as unknown as AuthenticationExtensionsClientInputs,
      },
    })) as PublicKeyCredential | null;
  } catch (e) {
    throw mapCredentialError(e, "Couldn't create passkey");
  }
  if (!cred) throw new ApiError("Passkey creation was cancelled.", 0);

  const resp = cred.response as AuthenticatorAttestationResponse;
  const res = await apiRequest("/auth/register", {
    method: "POST",
    cookieAuth: true,
    json: {
      challengeId: c.challengeId,
      label,
      deviceName: label,
      response: {
        id: cred.id,
        clientDataJSON: toBase64Url(new Uint8Array(resp.clientDataJSON)),
        attestationObject: toBase64Url(new Uint8Array(resp.attestationObject)),
      },
    },
  });
  if (res.status !== 201) throwApiError(res.status, res.bytes);
  const body = res.json<{ accountId: string }>();

  let prf = extractPrfFirst(cred);
  if (!prf && prfEnabledInCreation(cred)) {
    prf = await evaluatePrfForCredential(cred.id, c.rpId);
  }
  return setupNewVault(body.accountId, cred.id, prf);
}

export async function signInWithPasskey(): Promise<AccountAuthResult> {
  if (!isWebAuthnSupported()) {
    throw new ApiError("Passkeys aren't supported in this browser.", 0);
  }
  const { accountId, credentialId, prf, wrappedVault, recoveryVault, hasVault, hasWrappedVault } =
    await runLoginAssertion();

  const decision = decideVaultUnlock({
    wrappedVault,
    recoveryVault,
    hasPrf: !!prf,
    hasVault,
    hasWrappedVault,
  });

  switch (decision.kind) {
    case "unwrap-prf": {
      const vaultKey = await unwrapVaultKey(wrappedVault!, await wrapKeyFromPrf(prf!));
      await storeAccountSessionLocally(accountId, vaultKey);
      await setMeta(ROTATED_AT_KEY, Date.now());
      return { accountId, vaultKey };
    }
    case "needs-recovery-code": {
      await storeAccountSessionLocally(accountId, null);
      await setMeta(ROTATED_AT_KEY, Date.now());
      return { accountId, vaultKey: null, needsRecoveryCode: decision.recoveryVault };
    }
    case "blocked-no-recovery": {
      // Session is valid, so account & security still works — but do NOT
      // mint a new key or upload anything: it could never decrypt the
      // existing vault and would orphan the real recovery wrapping.
      await storeAccountSessionLocally(accountId, null);
      await setMeta(ROTATED_AT_KEY, Date.now());
      return { accountId, vaultKey: null, needsRecoverySetup: true };
    }
    case "setup-new-vault":
      return setupNewVault(accountId, credentialId, prf);
  }
}

export async function unlockWithRecoveryCode(
  accountId: string,
  recoveryVault: string,
  code: string,
): Promise<string> {
  let vaultKey: string;
  try {
    vaultKey = await unwrapVaultKey(recoveryVault, await recoveryKey(code, accountId));
  } catch {
    throw new ApiError("That recovery code doesn't match. Check it and try again.", 0);
  }
  await storeAccountSessionLocally(accountId, vaultKey);
  return vaultKey;
}

export async function saveEncryptedProfile(vaultKey: string, profile: TempoProfile): Promise<void> {
  const key = await profileKey(vaultKey);
  const payload: Record<string, unknown> = {
    name: profile.name.slice(0, 40),
    level: profile.level,
    achievements: profile.achievements,
  };
  if (profile.link) {
    payload.link = { id: profile.link.id, key: profile.link.key };
  }
  const ciphertext = await seal(utf8Encoder.encode(JSON.stringify(payload)), key);
  const res = await apiRequest("/me/profile", { method: "PUT", bytes: ciphertext });
  if (res.status !== 204) throwApiError(res.status, res.bytes);
}

export type PublishIdentityResult = "published" | "unavailable" | "conflict" | "failed";

/**
 * Publish this account's X25519 identity public key (derived from the vault
 * key; the seed never leaves the device). Fire-and-forget by design: it must
 * never block or fail sign-in. A 404 means an old server without identity
 * support (retry on a later sync); a 409 means a different key is already
 * published (first-write-wins server-side) — logged, never overwritten.
 * Callers must only invoke this with an unlocked vault key; there is nothing
 * correct to publish from the locked/blocked state.
 */
export async function publishIdentityKey(vaultKey: string): Promise<PublishIdentityResult> {
  try {
    const publicKey = await identityPublicKey(vaultKey);
    const res = await apiRequest("/me/identity", { method: "PUT", json: { publicKey } });
    if (res.status === 204 || res.status === 200) return "published";
    if (res.status === 404) return "unavailable";
    if (res.status === 409) {
      console.warn("Tempo: a different identity key is already published for this account; keeping the existing one.");
      return "conflict";
    }
    return "failed";
  } catch {
    return "failed";
  }
}

/** Own published identity public key, or null if none / old server. */
export async function fetchMyIdentityPub(): Promise<string | null> {
  try {
    const res = await apiRequest("/me");
    if (res.status !== 200) return null;
    const body = res.json<{ identityPub?: string | null }>();
    return typeof body.identityPub === "string" ? body.identityPub : null;
  } catch {
    return null;
  }
}

export async function fetchOwnedShareIds(): Promise<string[]> {
  const res = await apiRequest("/me");
  if (res.status !== 200) throwApiError(res.status, res.bytes);
  return res.json<{ shares: string[] }>().shares ?? [];
}

export async function fetchVault(): Promise<{ rev: number; body: Uint8Array } | null> {
  const res = await apiRequest("/me/vault");
  if (res.status === 404) return null;
  if (res.status !== 200) throwApiError(res.status, res.bytes);
  const rev = Number(res.headers.get("x-tempo-rev") ?? "0") || 0;
  return { rev, body: res.bytes };
}

export async function putVault(rev: number, body: Uint8Array): Promise<number | null> {
  const res = await apiRequest("/me/vault", {
    method: "PUT",
    bytes: body,
    headers: { "X-Tempo-Rev": String(rev) },
  });
  if (res.status === 412) return null;
  if (res.status !== 200) throwApiError(res.status, res.bytes);
  return res.json<{ rev: number }>().rev;
}

export async function listPasskeys(): Promise<PasskeysState> {
  const res = await apiRequest("/me/passkeys");
  if (res.status !== 200) throwApiError(res.status, res.bytes);
  return res.json<PasskeysState>();
}

export async function addPasskey(accountId: string, vaultKey: string, label = detectDeviceName()): Promise<PasskeyInfo> {
  const c = await fetchChallenge("add-passkey");
  const salt = await prfSaltBytes();
  const cleanLabel = label.trim().slice(0, 40) || detectDeviceName();

  let cred: PublicKeyCredential | null;
  try {
    cred = (await navigator.credentials.create({
      publicKey: {
        challenge: toBuffer(fromBase64Url(c.challenge)),
        rp: { id: c.rpId, name: "Tempo" },
        user: { id: toBuffer(utf8Encoder.encode(c.userId ?? accountId)), name: "Tempo", displayName: "Tempo" },
        pubKeyCredParams: [
          { type: "public-key", alg: -7 },
          { type: "public-key", alg: -257 },
        ],
        excludeCredentials: (c.excludeCredentials ?? []).map((id) => ({
          type: "public-key" as const,
          id: toBuffer(fromBase64Url(id)),
        })),
        timeout: 120_000,
        attestation: "none",
        authenticatorSelection: {
          residentKey: "required",
          requireResidentKey: true,
          userVerification: "required",
        },
        extensions: { prf: { eval: { first: toBuffer(salt) } } } as unknown as AuthenticationExtensionsClientInputs,
      },
    })) as PublicKeyCredential | null;
  } catch (e) {
    throw mapCredentialError(e, "Couldn't add passkey");
  }
  if (!cred) throw new ApiError("Passkey setup was cancelled.", 0);

  let prf = extractPrfFirst(cred);
  if (!prf && prfEnabledInCreation(cred)) {
    prf = await evaluatePrfForCredential(cred.id, c.rpId);
  }
  const wrappedVault = prf ? await wrapVaultKey(vaultKey, await wrapKeyFromPrf(prf)) : undefined;
  const resp = cred.response as AuthenticatorAttestationResponse;

  const res = await apiRequest("/me/passkeys", {
    method: "POST",
    json: {
      challengeId: c.challengeId,
      label: cleanLabel,
      ...(wrappedVault ? { wrappedVault } : {}),
      response: {
        id: cred.id,
        clientDataJSON: toBase64Url(new Uint8Array(resp.clientDataJSON)),
        attestationObject: toBase64Url(new Uint8Array(resp.attestationObject)),
      },
    },
  });
  if (res.status !== 201) throwApiError(res.status, res.bytes);
  const created = res.json<{ id: string; label: string | null; createdAt: number }>();
  return { ...created, hasWrappedVault: Boolean(wrappedVault) };
}

export async function removePasskey(credentialId: string): Promise<void> {
  const res = await apiRequest(`/me/passkeys/${encodeURIComponent(credentialId)}`, { method: "DELETE" });
  if (res.status !== 204) throwApiError(res.status, res.bytes);
}

export async function regenerateRecoveryCode(accountId: string, vaultKey: string): Promise<string> {
  const code = newRecoveryCode();
  const wrapped = await wrapVaultKey(vaultKey, await recoveryKey(code, accountId));
  await putVaultKey(wrapped, null);
  return code;
}

export async function listSessions(): Promise<SessionInfo[]> {
  const res = await apiRequest("/me/sessions");
  if (res.status !== 200) throwApiError(res.status, res.bytes);
  return res.json<{ sessions: SessionInfo[] }>().sessions ?? [];
}

export async function revokeSession(sessionId: string): Promise<void> {
  const res = await apiRequest(`/me/sessions/${encodeURIComponent(sessionId)}`, { method: "DELETE" });
  if (res.status !== 204) throwApiError(res.status, res.bytes);
}

export async function revokeOtherSessions(): Promise<void> {
  const res = await apiRequest("/me/sessions", { method: "DELETE" });
  if (res.status !== 204) throwApiError(res.status, res.bytes);
}

/**
 * Verify that the browser's current active session cookie is genuinely
 * unauthorized (HTTP 401) rather than a stale response from a concurrent
 * request that raced with another tab's session rotation.
 */
export async function confirmSessionUnauthorized(): Promise<boolean> {
  try {
    const res = await apiRequest("/me");
    return res.status === 401;
  } catch {
    return false;
  }
}

export async function maybeRotateSession(): Promise<void> {
  const lastBefore = (await getMeta<number>(ROTATED_AT_KEY)) ?? 0;
  if (Date.now() - lastBefore < SEVEN_DAYS_MS) return;

  await withCrossTabLock("tempo-session-rotate", async () => {
    const last = (await getMeta<number>(ROTATED_AT_KEY)) ?? 0;
    if (Date.now() - last < SEVEN_DAYS_MS) return;
    try {
      const res = await apiRequest("/me/session/rotate", {
        method: "POST",
        cookieAuth: true,
        json: {},
      });
      if (res.status === 401) {
        const stillUnauthorized = await confirmSessionUnauthorized();
        if (!stillUnauthorized) {
          return;
        }
        await clearAccountSessionLocally();
        await deleteMeta(ROTATED_AT_KEY);
        broadcastCrossTabEvent({ type: "signed-out" });
        throw new ApiError("Signed out", 401);
      }
      if (res.status === 200) {
        await setMeta(ROTATED_AT_KEY, Date.now());
      }
    } catch (e) {
      if (e instanceof ApiError && e.unauthorized) throw e;
    }
  });
}

export async function signOutAccount(): Promise<void> {
  try {
    await apiRequest("/me/session", { method: "DELETE", cookieAuth: true });
  } catch {
    // ignore network failure during sign-out
  }
  await clearAccountSessionLocally();
  await deleteMeta(ROTATED_AT_KEY);
  broadcastCrossTabEvent({ type: "signed-out" });
}

export async function deleteAccount(): Promise<void> {
  const res = await apiRequest("/me", { method: "DELETE", cookieAuth: true });
  if (res.status !== 204 && res.status !== 401) throwApiError(res.status, res.bytes);
  await clearAccountSessionLocally();
  await deleteMeta(ROTATED_AT_KEY);
  broadcastCrossTabEvent({ type: "signed-out" });
}

export async function openEncryptedProfile(blobB64: string | null, key: string | null): Promise<TempoProfile | null> {
  if (!blobB64 || !key || blobB64 === "null") return null;
  try {
    const plain = await open(fromBase64Url(blobB64), key);
    const parsed = JSON.parse(utf8Decoder.decode(plain)) as TempoProfile;
    return parsed;
  } catch {
    return null;
  }
}
