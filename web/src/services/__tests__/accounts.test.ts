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
});
