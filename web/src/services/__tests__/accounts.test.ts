import { afterEach, describe, expect, it, vi } from "vitest";
import {
  newKey,
  newRecoveryCode,
  recoveryKey,
  toBase64Url,
  wrapKeyFromPrf,
  wrapVaultKey,
} from "../../core/crypto";
import { getMeta, setMeta } from "../../storage/db";
import { loadAccountSessionLocally, storeAccountSessionLocally } from "../../storage/keystore";
import {
  addPasskey,
  createAccount,
  deleteAccount,
  evaluatePrfForCredential,
  fetchOwnedShareIds,
  fetchVault,
  isWebAuthnSupported,
  listPasskeys,
  listSessions,
  maybeRotateSession,
  openEncryptedProfile,
  putVault,
  regenerateRecoveryCode,
  removePasskey,
  revokeOtherSessions,
  revokeSession,
  saveEncryptedProfile,
  signInWithPasskey,
  signOutAccount,
  unlockWithRecoveryCode,
} from "../accounts";
import { bytesResponse, emptyResponse, jsonResponse } from "../../test/httpMock";

function makeFakeCredential(opts: { id?: string; prfFirst?: Uint8Array; prfEnabled?: boolean } = {}): PublicKeyCredential {
  const bytes = new Uint8Array([1, 2, 3, 4]).buffer;
  return {
    id: opts.id ?? "cred-1",
    type: "public-key",
    rawId: bytes,
    response: {
      clientDataJSON: bytes,
      attestationObject: bytes,
      authenticatorData: bytes,
      signature: bytes,
    },
    getClientExtensionResults: () => ({
      prf: {
        enabled: opts.prfEnabled ?? Boolean(opts.prfFirst),
        results: opts.prfFirst ? { first: opts.prfFirst.buffer } : undefined,
      },
    }),
  } as unknown as PublicKeyCredential;
}

function stubWebAuthn(createFn?: ReturnType<typeof vi.fn>, getFn?: ReturnType<typeof vi.fn>) {
  Object.defineProperty(window, "PublicKeyCredential", {
    configurable: true,
    value: function PublicKeyCredential() {},
  });
  Object.defineProperty(navigator, "credentials", {
    configurable: true,
    value: {
      create: createFn ?? vi.fn(),
      get: getFn ?? vi.fn(),
    },
  });
}

describe("services/accounts", () => {
  afterEach(() => {
    delete (window as unknown as Record<string, unknown>).PublicKeyCredential;
    Object.defineProperty(navigator, "credentials", {
      configurable: true,
      value: undefined,
    });
  });

  it("reports WebAuthn support accurately", () => {
    expect(isWebAuthnSupported()).toBe(false);
    stubWebAuthn();
    expect(isWebAuthnSupported()).toBe(true);
  });

  it("creates an account with PRF, stores local session, and returns a recovery code", async () => {
    const prf = new Uint8Array(32).fill(7);
    const createCred = vi.fn().mockResolvedValue(makeFakeCredential({ id: "cred-new", prfFirst: prf }));
    stubWebAuthn(createCred);

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        jsonResponse({
          challengeId: "ch-1",
          challenge: toBase64Url(new Uint8Array(16).fill(1)),
          rpId: "tempo.xdan.cc",
          userId: "user-1",
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ accountId: "acc-1" }, 201))
      .mockResolvedValueOnce(emptyResponse(204)) // recovery wrapped vault key
      .mockResolvedValueOnce(emptyResponse(204)); // PRF wrapped vault key

    const result = await createAccount("Dan");
    expect(result.accountId).toBe("acc-1");
    expect(result.vaultKey).toBeTruthy();
    expect(result.recoveryCode).toBeTruthy();
    expect(fetchSpy).toHaveBeenCalledTimes(4);

    const stored = await loadAccountSessionLocally();
    expect(stored).toEqual({ accountId: "acc-1", vaultKey: result.vaultKey });
  });

  it("maps passkey cancellation DOMException to a friendly ApiError", async () => {
    const createCred = vi.fn().mockRejectedValue(new DOMException("User cancelled", "NotAllowedError"));
    stubWebAuthn(createCred);

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      jsonResponse({
        challengeId: "ch-1",
        challenge: toBase64Url(new Uint8Array(16).fill(1)),
        rpId: "tempo.xdan.cc",
        userId: "user-1",
      }),
    );

    await expect(createAccount("Dan")).rejects.toThrow("Passkey prompt was cancelled.");
  });

  it("signs in with PRF unwrap, recovery code prompt, and blocked-no-recovery states", async () => {
    const vaultKey = newKey();
    const prf = new Uint8Array(32).fill(9);
    const prfWrapped = await wrapVaultKey(vaultKey, await wrapKeyFromPrf(prf));
    const code = newRecoveryCode();
    const recWrapped = await wrapVaultKey(vaultKey, await recoveryKey(code, "acc-1"));

    // 1. PRF unwrap path
    stubWebAuthn(undefined, vi.fn().mockResolvedValue(makeFakeCredential({ id: "cred-1", prfFirst: prf })));
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        jsonResponse({
          challengeId: "ch-login",
          challenge: toBase64Url(new Uint8Array(16).fill(2)),
          rpId: "tempo.xdan.cc",
          userId: null,
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          accountId: "acc-1",
          wrappedVault: prfWrapped,
          recoveryVault: recWrapped,
          hasVault: true,
          hasWrappedVault: true,
        }),
      );

    const resPrf = await signInWithPasskey();
    expect(resPrf).toEqual({ accountId: "acc-1", vaultKey });

    // 2. Needs recovery code path (no PRF, recoveryVault present)
    stubWebAuthn(undefined, vi.fn().mockResolvedValue(makeFakeCredential({ id: "cred-1" })));
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        jsonResponse({
          challengeId: "ch-login-2",
          challenge: toBase64Url(new Uint8Array(16).fill(3)),
          rpId: "tempo.xdan.cc",
          userId: null,
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          accountId: "acc-1",
          wrappedVault: prfWrapped,
          recoveryVault: recWrapped,
          hasVault: true,
          hasWrappedVault: true,
        }),
      );

    const resRec = await signInWithPasskey();
    expect(resRec).toEqual({ accountId: "acc-1", vaultKey: null, needsRecoveryCode: recWrapped });

    // Unlock using recovery code
    const unlocked = await unlockWithRecoveryCode("acc-1", recWrapped, code);
    expect(unlocked).toBe(vaultKey);
    await expect(unlockWithRecoveryCode("acc-1", recWrapped, "WRONG-CODE")).rejects.toThrow(
      "That recovery code doesn't match",
    );

    // 3. Blocked-no-recovery path (no PRF, no recovery copy)
    stubWebAuthn(undefined, vi.fn().mockResolvedValue(makeFakeCredential({ id: "cred-1" })));
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        jsonResponse({
          challengeId: "ch-login-3",
          challenge: toBase64Url(new Uint8Array(16).fill(4)),
          rpId: "tempo.xdan.cc",
          userId: null,
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          accountId: "acc-1",
          wrappedVault: prfWrapped,
          recoveryVault: null,
          hasVault: true,
          hasWrappedVault: true,
        }),
      );

    const resBlocked = await signInWithPasskey();
    expect(resBlocked).toEqual({ accountId: "acc-1", vaultKey: null, needsRecoverySetup: true });
  });

  it("encrypts and decrypts profiles, manages vault/passkeys/sessions, and rotates or clears sessions", async () => {
    const vaultKey = newKey();
    let capturedProfileBlob: Uint8Array = new Uint8Array(0);

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url === "/api/me/profile" && method === "PUT") {
        capturedProfileBlob = new Uint8Array(init?.body as ArrayBuffer);
        return emptyResponse(204);
      }
      if (url === "/api/me" && method === "GET") return jsonResponse({ shares: ["s1", "s2"] });
      if (url === "/api/me/vault" && method === "GET") {
        return bytesResponse(new Uint8Array([5, 6]), 200, { "x-tempo-rev": "3" });
      }
      if (url === "/api/me/vault" && method === "PUT") {
        const rev = (init?.headers as Headers).get("X-Tempo-Rev");
        return rev === "3" ? jsonResponse({ rev: 4 }, 200) : emptyResponse(412);
      }
      if (url === "/api/me/passkeys" && method === "GET") {
        return jsonResponse({ passkeys: [{ id: "pk1", label: "Mac", createdAt: 1, hasWrappedVault: true }], hasRecoveryVault: true });
      }
      if (url === "/api/auth/challenge") {
        return jsonResponse({
          challengeId: "ch-add",
          challenge: toBase64Url(new Uint8Array(16).fill(5)),
          rpId: "tempo.xdan.cc",
          userId: "acc-1",
          excludeCredentials: [],
        });
      }
      if (url === "/api/me/passkeys" && method === "POST") {
        return jsonResponse({ id: "pk2", label: "Work Mac", createdAt: 2 }, 201);
      }
      if (url === "/api/me/passkeys/pk1" && method === "DELETE") return emptyResponse(204);
      if (url === "/api/me/vault-key" && method === "PUT") return emptyResponse(204);
      if (url === "/api/me/sessions" && method === "GET") {
        return jsonResponse({ sessions: [{ id: "sess1", deviceName: "Mac", createdAt: 1, lastUsedAt: 2, expiresAt: 3, current: true }] });
      }
      if (url === "/api/me/sessions/sess1" && method === "DELETE") return emptyResponse(204);
      if (url === "/api/me/sessions" && method === "DELETE") return emptyResponse(204);
      if (url === "/api/me/session/rotate" && method === "POST") return jsonResponse({ ok: true }, 200);
      if (url === "/api/me/session" && method === "DELETE") return emptyResponse(204);
      if (url === "/api/me" && method === "DELETE") return emptyResponse(204);
      return emptyResponse(404);
    });

    await saveEncryptedProfile(vaultKey, { name: "Dan", level: 4, achievements: 6, link: { id: "sh1", key: "k1" } });
    const profKey = await (await import("../../core/crypto")).profileKey(vaultKey);
    const opened = await openEncryptedProfile(toBase64Url(capturedProfileBlob), profKey);
    expect(opened).toEqual({ name: "Dan", level: 4, achievements: 6, link: { id: "sh1", key: "k1" } });
    expect(await openEncryptedProfile(null, profKey)).toBeNull();

    expect(await fetchOwnedShareIds()).toEqual(["s1", "s2"]);
    const vault = await fetchVault();
    expect(vault?.rev).toBe(3);
    expect(await putVault(3, new Uint8Array([1]))).toBe(4);
    expect(await putVault(1, new Uint8Array([1]))).toBeNull();

    const pks = await listPasskeys();
    expect(pks.passkeys).toHaveLength(1);

    stubWebAuthn(vi.fn().mockResolvedValue(makeFakeCredential({ id: "pk2" })));
    const added = await addPasskey("acc-1", vaultKey, "Work Mac");
    expect(added).toMatchObject({ id: "pk2", label: "Work Mac", hasWrappedVault: false });
    await removePasskey("pk1");

    const regen = await regenerateRecoveryCode("acc-1", vaultKey);
    expect(regen.length).toBeGreaterThan(8);

    expect(await listSessions()).toHaveLength(1);
    await revokeSession("sess1");
    await revokeOtherSessions();

    // Rotation happens when stale (> 7 days)
    await setMeta("session-rotated-at", 0);
    await maybeRotateSession();
    expect((await getMeta<number>("session-rotated-at")) ?? 0).toBeGreaterThan(0);

    // Sign out & delete account clear local session
    await storeAccountSessionLocally("acc-1", vaultKey);
    await signOutAccount();
    expect(await loadAccountSessionLocally()).toBeNull();

    await storeAccountSessionLocally("acc-1", vaultKey);
    await deleteAccount();
    expect(await loadAccountSessionLocally()).toBeNull();
  });

  it("evaluates PRF locally with pinned allowCredentials during registration fallback without calling /auth/login", async () => {
    const credId = toBase64Url(new Uint8Array([10, 20, 30, 40, 50, 60, 70, 80]));
    const prf = new Uint8Array(32).fill(11);
    const createCred = vi.fn().mockResolvedValue(makeFakeCredential({ id: credId, prfEnabled: true }));
    const getCred = vi.fn().mockResolvedValue(makeFakeCredential({ id: credId, prfFirst: prf }));
    stubWebAuthn(createCred, getCred);

    const calls: Array<{ url: string; method: string; body: Record<string, unknown> | null }> = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      const body = typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : null;
      calls.push({ url, method, body });
      if (url === "/api/auth/challenge") {
        return jsonResponse({
          challengeId: "ch-reg",
          challenge: toBase64Url(new Uint8Array(16).fill(1)),
          rpId: "tempo.xdan.cc",
          userId: "user-prf",
        });
      }
      if (url === "/api/auth/register") {
        return jsonResponse({ accountId: "acc-prf" }, 201);
      }
      if (url === "/api/me/vault-key" && method === "PUT") {
        return emptyResponse(204);
      }
      return emptyResponse(404);
    });

    const result = await createAccount("Dan");
    expect(result.accountId).toBe("acc-prf");
    expect(result.vaultKey).toBeTruthy();
    expect(result.recoveryCode).toBeTruthy();

    expect(getCred).toHaveBeenCalledTimes(1);
    const getOpts = getCred.mock.calls[0][0] as CredentialRequestOptions;
    const pk = getOpts.publicKey!;
    expect(pk.rpId).toBe("tempo.xdan.cc");
    expect((pk.challenge as ArrayBuffer).byteLength).toBe(32);
    expect(pk.allowCredentials).toHaveLength(1);
    expect(pk.allowCredentials![0].type).toBe("public-key");
    expect(toBase64Url(new Uint8Array(pk.allowCredentials![0].id as ArrayBuffer))).toBe(credId);

    // Zero /auth/login calls and only the single register /auth/challenge call.
    expect(calls.filter((c) => c.url === "/api/auth/login")).toHaveLength(0);
    expect(calls.filter((c) => c.url === "/api/auth/challenge")).toHaveLength(1);

    const vaultKeyPuts = calls.filter((c) => c.url === "/api/me/vault-key");
    expect(vaultKeyPuts).toHaveLength(2);
    expect(vaultKeyPuts[0].body).toMatchObject({ createOnly: true });
    expect(vaultKeyPuts[0].body?.credentialId).toBeUndefined();
    expect(vaultKeyPuts[1].body).toMatchObject({ credentialId: credId });
    expect(vaultKeyPuts[1].body?.createOnly).toBeUndefined();
  });

  it("rejects mismatched credential ID during PRF fallback and falls back to recovery-code-only setup", async () => {
    const newCredId = toBase64Url(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]));
    const otherCredId = toBase64Url(new Uint8Array([9, 9, 9, 9, 9, 9, 9, 9]));
    const prf = new Uint8Array(32).fill(12);
    const createCred = vi.fn().mockResolvedValue(makeFakeCredential({ id: newCredId, prfEnabled: true }));
    const getCred = vi.fn().mockResolvedValue(makeFakeCredential({ id: otherCredId, prfFirst: prf }));
    stubWebAuthn(createCred, getCred);

    const calls: Array<{ url: string; method: string; body: Record<string, unknown> | null }> = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      const body = typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : null;
      calls.push({ url, method, body });
      if (url === "/api/auth/challenge") {
        return jsonResponse({
          challengeId: "ch-reg",
          challenge: toBase64Url(new Uint8Array(16).fill(2)),
          rpId: "tempo.xdan.cc",
          userId: "user-mismatch",
        });
      }
      if (url === "/api/auth/register") {
        return jsonResponse({ accountId: "acc-mismatch" }, 201);
      }
      if (url === "/api/me/vault-key" && method === "PUT") {
        return emptyResponse(204);
      }
      return emptyResponse(404);
    });

    const result = await createAccount("Dan");
    expect(result.accountId).toBe("acc-mismatch");
    expect(result.recoveryCode).toBeTruthy();

    expect(calls.filter((c) => c.url === "/api/auth/login")).toHaveLength(0);
    const vaultKeyPuts = calls.filter((c) => c.url === "/api/me/vault-key");
    expect(vaultKeyPuts).toHaveLength(1);
    expect(vaultKeyPuts[0].body).toMatchObject({ createOnly: true });
    expect(vaultKeyPuts[0].body?.credentialId).toBeUndefined();
  });

  it("returns null on cancellation in evaluatePrfForCredential and completes registration with recovery code only", async () => {
    const credId = toBase64Url(new Uint8Array([3, 4, 5, 6, 7, 8, 9, 10]));
    const createCred = vi.fn().mockResolvedValue(makeFakeCredential({ id: credId, prfEnabled: true }));
    const getCred = vi.fn().mockRejectedValue(new DOMException("User cancelled", "NotAllowedError"));
    stubWebAuthn(createCred, getCred);

    const fetchSpy = vi.spyOn(globalThis, "fetch");
    expect(await evaluatePrfForCredential(credId, "tempo.xdan.cc")).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();

    const calls: string[] = [];
    fetchSpy.mockImplementation(async (input) => {
      const url = String(input);
      calls.push(url);
      if (url === "/api/auth/challenge") {
        return jsonResponse({
          challengeId: "ch-cancel",
          challenge: toBase64Url(new Uint8Array(16).fill(3)),
          rpId: "tempo.xdan.cc",
          userId: "user-cancel",
        });
      }
      if (url === "/api/auth/register") return jsonResponse({ accountId: "acc-cancel" }, 201);
      if (url === "/api/me/vault-key") return emptyResponse(204);
      return emptyResponse(404);
    });

    const result = await createAccount("Dan");
    expect(result.accountId).toBe("acc-cancel");
    expect(result.recoveryCode).toBeTruthy();
    expect(calls).toEqual(["/api/auth/challenge", "/api/auth/register", "/api/me/vault-key"]);
  });

  it("omits createOnly when regenerating recovery code", async () => {
    const vaultKey = newKey();
    let capturedBody: Record<string, unknown> | null = null;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      if (String(input) === "/api/me/vault-key" && init?.method === "PUT") {
        capturedBody = JSON.parse(String(init.body)) as Record<string, unknown>;
        return emptyResponse(204);
      }
      return emptyResponse(404);
    });

    const code = await regenerateRecoveryCode("acc-1", vaultKey);
    expect(code.length).toBeGreaterThan(8);
    expect(capturedBody).not.toBeNull();
    expect(capturedBody!.wrapped).toBeTruthy();
    expect(capturedBody!.createOnly).toBeUndefined();
    expect(capturedBody!.credentialId).toBeUndefined();
  });

  it("coordinates concurrent maybeRotateSession calls via Web Locks and skips duplicate rotation", async () => {
    await setMeta("session-rotated-at", 0);

    const originalLocks = (navigator as unknown as { locks?: LockManager }).locks;
    const lockQueues = new Map<string, Promise<unknown>>();
    const request = vi.fn((name: string, callback: () => Promise<unknown>) => {
      const prev = lockQueues.get(name) ?? Promise.resolve();
      const next = prev.then(() => callback());
      lockQueues.set(name, next.catch(() => undefined));
      return next;
    });
    Object.defineProperty(navigator, "locks", {
      configurable: true,
      value: { request },
    });

    let rotateCalls = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      if (String(input) === "/api/me/session/rotate" && init?.method === "POST") {
        rotateCalls++;
        await new Promise((r) => setTimeout(r, 15));
        return jsonResponse({ cookieSession: true }, 200);
      }
      return emptyResponse(404);
    });

    try {
      await Promise.all([maybeRotateSession(), maybeRotateSession()]);
      expect(request).toHaveBeenCalledWith("tempo-session-rotate", expect.any(Function));
      expect(rotateCalls).toBe(1);
      expect((await getMeta<number>("session-rotated-at")) ?? 0).toBeGreaterThan(0);
    } finally {
      Object.defineProperty(navigator, "locks", {
        configurable: true,
        value: originalLocks,
      });
    }
  });

  it("preserves wrapped-vault-key-v1 when /me/session/rotate returns 401 but GET /me confirms session is active, and clears on genuine 401", async () => {
    const vaultKey = newKey();
    await storeAccountSessionLocally("acc-rot", vaultKey);
    await setMeta("session-rotated-at", 0);

    // 1. Stale 401 from rotate, but GET /me returns 200 -> vault key must remain intact
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === "/api/me/session/rotate" && init?.method === "POST") return emptyResponse(401);
      if (url === "/api/me" && (init?.method ?? "GET") === "GET") return jsonResponse({ accountId: "acc-rot" }, 200);
      return emptyResponse(404);
    });

    await maybeRotateSession();
    expect(await loadAccountSessionLocally()).toEqual({ accountId: "acc-rot", vaultKey });

    // 2. Genuine 401: both rotate and GET /me return 401 -> clears local session and throws 401
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === "/api/me/session/rotate" && init?.method === "POST") return emptyResponse(401);
      if (url === "/api/me" && (init?.method ?? "GET") === "GET") return emptyResponse(401);
      return emptyResponse(404);
    });

    await expect(maybeRotateSession()).rejects.toMatchObject({ status: 401 });
    expect(await loadAccountSessionLocally()).toBeNull();
  });

  it("evaluates PRF fallback during addPasskey when prf.enabled is true without creation-time results", async () => {
    const vaultKey = newKey();
    const credId = toBase64Url(new Uint8Array([21, 22, 23, 24, 25, 26, 27, 28]));
    const prf = new Uint8Array(32).fill(19);
    const createCred = vi.fn().mockResolvedValue(makeFakeCredential({ id: credId, prfEnabled: true }));
    const getCred = vi.fn().mockResolvedValue(makeFakeCredential({ id: credId, prfFirst: prf }));
    stubWebAuthn(createCred, getCred);

    const postBodies: Array<Record<string, unknown>> = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === "/api/auth/challenge") {
        return jsonResponse({
          challengeId: "ch-add-prf",
          challenge: toBase64Url(new Uint8Array(16).fill(8)),
          rpId: "tempo.xdan.cc",
          userId: "acc-1",
          excludeCredentials: [],
        });
      }
      if (url === "/api/me/passkeys" && init?.method === "POST") {
        postBodies.push(JSON.parse(String(init.body)) as Record<string, unknown>);
        return jsonResponse({ id: credId, label: "Phone", createdAt: 100 }, 201);
      }
      return emptyResponse(404);
    });

    const added = await addPasskey("acc-1", vaultKey, "Phone");
    expect(getCred).toHaveBeenCalledTimes(1);
    expect(postBodies[0]?.wrappedVault).toBeTruthy();
    expect(added).toEqual({ id: credId, label: "Phone", createdAt: 100, hasWrappedVault: true });
  });
});
