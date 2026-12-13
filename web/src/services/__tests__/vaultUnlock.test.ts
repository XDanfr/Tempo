import { describe, expect, it } from "vitest";
import { decideVaultUnlock, VaultUnlockInput } from "../vaultUnlock";

const base: VaultUnlockInput = {
  wrappedVault: null,
  recoveryVault: null,
  hasPrf: false,
  hasVault: false,
  hasWrappedVault: false,
};

describe("decideVaultUnlock", () => {
  it("unwraps with PRF when this passkey holds a wrapped key and PRF returned", () => {
    expect(
      decideVaultUnlock({ ...base, wrappedVault: "wrapped", hasPrf: true, hasVault: true, hasWrappedVault: true }),
    ).toEqual({ kind: "unwrap-prf" });
  });

  it("asks for the recovery code when no PRF returned but a recovery copy exists", () => {
    expect(
      decideVaultUnlock({
        ...base,
        wrappedVault: "wrapped",
        recoveryVault: "recovery-wrapped",
        hasVault: true,
        hasWrappedVault: true,
      }),
    ).toEqual({ kind: "needs-recovery-code", recoveryVault: "recovery-wrapped" });
  });

  it("blocks instead of minting a new key: wrapped vault, no PRF, no recovery copy (QR sign-in)", () => {
    // The exact reported case: account created with a PRF passkey (so no
    // recovery code was ever made), then cross-device QR sign-in, which
    // returns no PRF secret. Minting here creates a key that cannot decrypt
    // the existing vault and orphans the real recovery wrapping, so the
    // decision must be blocked-no-recovery — signInWithPasskey performs no
    // setupNewVault() and no PUT /me/vault-key on this path.
    const decision = decideVaultUnlock({
      ...base,
      wrappedVault: "wrapped",
      hasPrf: false,
      recoveryVault: null,
      hasVault: true,
      hasWrappedVault: true,
    });
    expect(decision).toEqual({ kind: "blocked-no-recovery" });
    expect(decision.kind).not.toBe("setup-new-vault");
  });

  it("blocks when another passkey holds the wrapped key, even if this one doesn't", () => {
    expect(decideVaultUnlock({ ...base, hasWrappedVault: true })).toEqual({ kind: "blocked-no-recovery" });
  });

  it("blocks when a vault blob exists but no wrapped copies are visible", () => {
    expect(decideVaultUnlock({ ...base, hasVault: true })).toEqual({ kind: "blocked-no-recovery" });
  });

  it("blocks on wrappedVault alone when an older server omits the vault flags", () => {
    expect(decideVaultUnlock({ ...base, wrappedVault: "wrapped" })).toEqual({ kind: "blocked-no-recovery" });
  });

  it("sets up a new vault only when the account genuinely has none", () => {
    expect(decideVaultUnlock({ ...base, hasPrf: true })).toEqual({ kind: "setup-new-vault" });
    expect(decideVaultUnlock(base)).toEqual({ kind: "setup-new-vault" });
  });

  it("prefers PRF unwrap over the recovery prompt when both are available", () => {
    expect(
      decideVaultUnlock({ ...base, wrappedVault: "wrapped", recoveryVault: "recovery-wrapped", hasPrf: true }),
    ).toEqual({ kind: "unwrap-prf" });
  });
});
