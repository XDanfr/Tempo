/**
 * Decides how a passkey sign-in should unlock the cloud vault.
 *
 * Kept pure and separate from accounts.ts so the decision can be unit-tested
 * without WebAuthn, storage or network mocks.
 */
export type VaultUnlockDecision =
  | { kind: "unwrap-prf" }
  | { kind: "needs-recovery-code"; recoveryVault: string }
  | { kind: "blocked-no-recovery" }
  | { kind: "setup-new-vault" };

export interface VaultUnlockInput {
  /** Wrapped vault key stored against the passkey that just signed in. */
  wrappedVault: string | null;
  /** Wrapped vault key stored against the account's recovery code. */
  recoveryVault: string | null;
  /** Whether this sign-in returned a PRF secret. Cross-device (QR) passkey
   *  sign-in does not return one. */
  hasPrf: boolean;
  /** Whether the account already has an encrypted vault blob. */
  hasVault: boolean;
  /** Whether any passkey on the account holds a wrapped vault key. */
  hasWrappedVault: boolean;
}

export function decideVaultUnlock(input: VaultUnlockInput): VaultUnlockDecision {
  if (input.wrappedVault && input.hasPrf) return { kind: "unwrap-prf" };
  if (input.recoveryVault) {
    return { kind: "needs-recovery-code", recoveryVault: input.recoveryVault };
  }
  // Never mint a new key over an existing vault: the new key cannot decrypt
  // the stored blob, and uploading its recovery wrapping orphans the real
  // one. This state happens when an account created with a PRF passkey (so
  // no recovery code was ever made) signs in cross-device, where no PRF
  // secret comes back. The user must create a recovery code on a device
  // that can already unlock, then sign in again.
  if (input.wrappedVault || input.hasWrappedVault || input.hasVault) {
    return { kind: "blocked-no-recovery" };
  }
  return { kind: "setup-new-vault" };
}
