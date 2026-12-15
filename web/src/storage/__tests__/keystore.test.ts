import { describe, expect, it } from "vitest";
import { getTempoDb } from "../db";
import {
  clearAccountSessionLocally,
  loadAccountSessionLocally,
  storeAccountSessionLocally,
} from "../keystore";

describe("storage/keystore", () => {
  it("returns null when no account session is stored", async () => {
    expect(await loadAccountSessionLocally()).toBeNull();
  });

  it("encrypts and decrypts a stored vault key bound to the accountId", async () => {
    await storeAccountSessionLocally("acc-123", "secret-vault-key-abc");

    const db = await getTempoDb();
    const rawWrapped = await db.get("keystore", "wrapped-vault-key-v1");
    expect(typeof rawWrapped).toBe("string");
    expect(rawWrapped).not.toContain("secret-vault-key-abc");

    const loaded = await loadAccountSessionLocally();
    expect(loaded).toEqual({
      accountId: "acc-123",
      vaultKey: "secret-vault-key-abc",
    });
  });

  it("stores an account session without a vault key when vaultKey is null", async () => {
    await storeAccountSessionLocally("acc-123", "secret-vault-key-abc");
    await storeAccountSessionLocally("acc-123", null);

    expect(await loadAccountSessionLocally()).toEqual({
      accountId: "acc-123",
      vaultKey: null,
    });
  });

  it("falls back to null vaultKey when ciphertext or accountId AAD is tampered", async () => {
    await storeAccountSessionLocally("acc-123", "secret-vault-key-abc");

    // Change accountId in meta without re-wrapping so AES-GCM AAD fails
    const db = await getTempoDb();
    await db.put("meta", "acc-different", "account-id-v1");

    expect(await loadAccountSessionLocally()).toEqual({
      accountId: "acc-different",
      vaultKey: null,
    });
  });

  it("clears both accountId and wrapped vault key on clearAccountSessionLocally", async () => {
    await storeAccountSessionLocally("acc-123", "secret-vault-key-abc");
    await clearAccountSessionLocally();
    expect(await loadAccountSessionLocally()).toBeNull();
  });
});
