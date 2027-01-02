import { useCallback, useEffect, useState } from "react";
import {
  ArrowBackIcon,
  CheckIcon,
  ScallopedBadge,
  ShieldIcon,
} from "../components/Icons";
import { ModalSheet } from "../components/ModalSheet";
import { TempoBadges } from "../components/TempoBadges";
import {
  AdminAccountRow,
  AdminStats,
  ALL_BADGE_IDS,
  BADGE_CATALOG,
  BadgeId,
  banAdminAccount,
  fetchAdminAccounts,
  fetchAdminStats,
  GRANTABLE_BADGE_IDS,
  grantAdminBadge,
  revokeAdminBadge,
  setAdminPlus,
  unbanAdminAccount,
} from "../services/accountStatus";
import { useAccountStore } from "../state/accountStore";

const PAGE_SIZE = 25;

function formatDate(ms: number): string {
  try {
    return new Date(ms).toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  } catch {
    return "—";
  }
}

function shortId(id: string): string {
  return id.length > 14 ? `${id.slice(0, 8)}…${id.slice(-4)}` : id;
}

export function AdminScreen({ navigate }: { navigate: (to: string) => void }) {
  const { accountId, accountStatus, refreshAccountStatus } = useAccountStore();
  const isAdmin = accountStatus?.isAdmin === true;

  const [stats, setStats] = useState<AdminStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [accounts, setAccounts] = useState<AdminAccountRow[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [listLoading, setListLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selected, setSelected] = useState<AdminAccountRow | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionNote, setActionNote] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  // Ban form state
  const [banScope, setBanScope] = useState<"social" | "full">("social");
  const [banDuration, setBanDuration] = useState<number | "permanent">(24);
  const [banReason, setBanReason] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query.trim());
      setOffset(0);
    }, 280);
    return () => window.clearTimeout(timer);
  }, [query]);

  const loadStats = useCallback(async () => {
    if (!isAdmin) return;
    setStatsLoading(true);
    try {
      const next = await fetchAdminStats();
      setStats(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load admin stats.");
    } finally {
      setStatsLoading(false);
    }
  }, [isAdmin]);

  const loadAccounts = useCallback(async () => {
    if (!isAdmin) return;
    setListLoading(true);
    setError(null);
    try {
      const res = await fetchAdminAccounts(debouncedQuery, PAGE_SIZE, offset);
      setAccounts(res.accounts);
      setTotal(res.total);
      setSelected((prev) =>
        prev ? (res.accounts.find((a) => a.accountId === prev.accountId) ?? prev) : null,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load accounts.");
    } finally {
      setListLoading(false);
    }
  }, [isAdmin, debouncedQuery, offset]);

  useEffect(() => {
    if (!isAdmin) return;
    void loadStats();
  }, [isAdmin, loadStats]);

  useEffect(() => {
    if (!isAdmin) return;
    void loadAccounts();
  }, [isAdmin, loadAccounts]);

  const refreshAll = async () => {
    await Promise.all([loadStats(), loadAccounts(), refreshAccountStatus()]);
  };

  if (!isAdmin) {
    return (
      <div className="tempo-admin-page">
        <section className="tempo-bento-card" style={{ textAlign: "center", padding: "36px 24px", display: "flex", flexDirection: "column", alignItems: "center", gap: 14 }}>
          <ScallopedBadge
            size={64}
            lobes={6}
            fill="var(--md-sys-color-surface-container-highest)"
            color="var(--md-sys-color-on-surface-variant)"
          >
            <ShieldIcon size={28} />
          </ScallopedBadge>
          <h1 style={{ margin: 0, fontSize: 22 }}>Tempo Admin</h1>
          <p className="tempo-muted" style={{ margin: 0, maxWidth: 360 }}>
            This dashboard is only available to verified Tempo administrators. Sign in with an admin passkey to continue.
          </p>
          <button type="button" className="tempo-pill-btn" onClick={() => navigate("/you")}>
            <ArrowBackIcon size={18} />
            <span>Back to You</span>
          </button>
        </section>
      </div>
    );
  }

  const handleToggleBadge = async (row: AdminAccountRow, badgeId: BadgeId) => {
    const has = row.grantedBadges.includes(badgeId);
    setActionBusy(true);
    setActionNote(null);
    try {
      if (has) {
        await revokeAdminBadge(row.accountId, badgeId);
      } else {
        await grantAdminBadge(row.accountId, badgeId);
      }
      setActionNote({
        kind: "ok",
        text: `${has ? "Revoked" : "Granted"} ${BADGE_CATALOG[badgeId].label}.`,
      });
      await refreshAll();
    } catch (e) {
      setActionNote({
        kind: "err",
        text: e instanceof Error ? e.message : "Could not update badge.",
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleTogglePlus = async (row: AdminAccountRow) => {
    const next = !row.plusActive;
    setActionBusy(true);
    setActionNote(null);
    try {
      await setAdminPlus(row.accountId, next);
      setActionNote({
        kind: "ok",
        text: next ? "Tempo Plus granted." : "Tempo Plus revoked.",
      });
      await refreshAll();
    } catch (e) {
      setActionNote({
        kind: "err",
        text: e instanceof Error ? e.message : "Could not update Tempo Plus.",
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleBan = async (row: AdminAccountRow) => {
    if (row.accountId === accountId) {
      setActionNote({ kind: "err", text: "You can't ban your own admin account." });
      return;
    }
    if (!banReason.trim()) {
      setActionNote({ kind: "err", text: "Please provide a clear, friendly reason for the restriction." });
      return;
    }
    setActionBusy(true);
    setActionNote(null);
    try {
      await banAdminAccount(
        row.accountId,
        banScope,
        banReason.trim(),
        banDuration === "permanent" ? null : banDuration,
      );
      setBanReason("");
      setActionNote({ kind: "ok", text: "Account restriction applied." });
      await refreshAll();
    } catch (e) {
      setActionNote({
        kind: "err",
        text: e instanceof Error ? e.message : "Could not apply ban.",
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleUnban = async (row: AdminAccountRow) => {
    setActionBusy(true);
    setActionNote(null);
    try {
      await unbanAdminAccount(row.accountId);
      setActionNote({ kind: "ok", text: "Ban lifted." });
      await refreshAll();
    } catch (e) {
      setActionNote({
        kind: "err",
        text: e instanceof Error ? e.message : "Could not lift ban.",
      });
    } finally {
      setActionBusy(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const currentPage = Math.floor(offset / PAGE_SIZE) + 1;

  return (
    <div className="tempo-admin-page">
      {/* Expressive Header */}
      <header className="tempo-admin-header tempo-stagger" style={{ ["--i" as string]: 0 }}>
        <button
          type="button"
          className="tempo-icon-pill tempo-pressable"
          aria-label="Back to You"
          onClick={() => navigate("/you")}
        >
          <ArrowBackIcon size={20} />
        </button>

        <ScallopedBadge
          size={48}
          lobes={9}
          fill="var(--md-sys-color-primary-container)"
          color="var(--md-sys-color-on-primary-container)"
        >
          <ShieldIcon size={22} />
        </ScallopedBadge>

        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
            <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>Tempo Admin</h1>
            {accountStatus?.handle && (
              <span className="tempo-admin-handle-pill">@{accountStatus.handle}</span>
            )}
          </div>
          <div className="tempo-muted" style={{ fontSize: 12.5 }}>
            Anonymous overview, badges, Plus grants, and account safety
          </div>
        </div>

        <button
          type="button"
          className="tempo-pill-btn tonal tempo-pressable"
          disabled={statsLoading || listLoading}
          onClick={() => void refreshAll()}
        >
          {statsLoading || listLoading ? "Refreshing…" : "Refresh"}
        </button>
      </header>

      {error && (
        <div
          className="tempo-bento-card"
          style={{ borderColor: "var(--md-sys-color-error)", color: "var(--md-sys-color-error)" }}
          role="alert"
        >
          {error}
        </div>
      )}

      {/* Anonymous Stats Bento */}
      <section className="tempo-admin-stats-grid tempo-stagger" style={{ ["--i" as string]: 1 }}>
        <div className="tempo-stat-card">
          <span className="tempo-admin-stat-label">Total users</span>
          <div className="tempo-stat-val">{stats ? stats.totalAccounts : "—"}</div>
          <span className="tempo-muted" style={{ fontSize: 12 }}>
            {stats ? `+${stats.signupsLast7d} in last 7d` : "Anonymous count"}
          </span>
        </div>
        <div className="tempo-stat-card">
          <span className="tempo-admin-stat-label">Claimed handles</span>
          <div className="tempo-stat-val">{stats ? stats.totalHandles : "—"}</div>
          <span className="tempo-muted" style={{ fontSize: 12 }}>
            {stats ? `${stats.totalShares} shares · ${stats.totalGroups} groups` : "—"}
          </span>
        </div>
        <div className="tempo-stat-card">
          <span className="tempo-admin-stat-label">Active sessions</span>
          <div className="tempo-stat-val">
            {stats ? `${stats.activeSessions24h}` : "—"}
            <span className="tempo-muted" style={{ fontSize: 15, fontWeight: 600 }}>
              {stats ? ` / ${stats.activeSessions7d}` : ""}
            </span>
          </div>
          <span className="tempo-muted" style={{ fontSize: 12 }}>24h / 7d</span>
        </div>
        <div className="tempo-stat-card tempo-admin-stat-accent">
          <span className="tempo-admin-stat-label">Tempo Plus</span>
          <div className="tempo-stat-val">{stats ? stats.plusTotal : "—"}</div>
          <span className="tempo-muted" style={{ fontSize: 12 }}>
            {stats
              ? `Play ${stats.plusBySource.play} · Sponsor ${stats.plusBySource.sponsor} · Admin ${stats.plusBySource.admin}`
              : "—"}
          </span>
        </div>
      </section>

      <section className="tempo-bento-card tempo-stagger" style={{ ["--i" as string]: 2, display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <strong style={{ fontSize: 15 }}>Badge distribution</strong>
          <span className="tempo-admin-ban-pill" data-active={Boolean(stats && stats.activeBans > 0)}>
            {stats ? `${stats.activeBans} active ban${stats.activeBans === 1 ? "" : "s"}` : "—"}
          </span>
        </div>
        <div className="tempo-admin-badge-counts">
          {ALL_BADGE_IDS.map((id) => {
            const count = stats?.badgeCounts?.[id] ?? 0;
            return (
              <div key={id} className="tempo-admin-badge-count-chip">
                <TempoBadges badges={[id]} compact includePlus />
                <span style={{ fontWeight: 600, fontSize: 13 }}>{BADGE_CATALOG[id].shortLabel}</span>
                <span className="tempo-admin-count-num">{count}</span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Users & Handles */}
      <section className="tempo-bento-card tempo-stagger" style={{ ["--i" as string]: 3, display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 18 }}>Users &amp; Handles</h2>
            <span className="tempo-muted" style={{ fontSize: 12.5 }}>
              {total} account{total === 1 ? "" : "s"} matching
            </span>
          </div>
          <input
            className="tempo-input tempo-admin-search"
            aria-label="Search handle or account ID"
            placeholder="Search @handle or account ID…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        {listLoading && accounts.length === 0 ? (
          <p className="tempo-muted" style={{ margin: "12px 0" }}>Loading accounts…</p>
        ) : accounts.length === 0 ? (
          <p className="tempo-muted" style={{ margin: "12px 0" }}>No accounts matched your search.</p>
        ) : (
          <div className="tempo-admin-user-list">
            {accounts.map((row) => (
              <button
                key={row.accountId}
                type="button"
                className="tempo-admin-user-row"
                onClick={() => {
                  setSelected(row);
                  setActionNote(null);
                  setBanReason("");
                  setBanScope("social");
                  setBanDuration(24);
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                    <strong style={{ fontSize: 15 }}>
                      {row.handle ? `@${row.handle}` : shortId(row.accountId)}
                    </strong>
                    {row.displayName && (
                      <span className="tempo-muted" style={{ fontSize: 13 }}>{row.displayName}</span>
                    )}
                    {row.plusActive && (
                      <span className="tempo-admin-plus-tag">
                        Plus · {row.plusSource ?? "active"}
                        {row.plusSeq != null ? ` #${row.plusSeq}` : ""}
                      </span>
                    )}
                    {row.ban?.active && (
                      <span className="tempo-admin-ban-tag">
                        Banned ({row.ban.scope})
                      </span>
                    )}
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, marginTop: 4 }}>
                    <span className="tempo-muted" style={{ fontSize: 12 }}>
                      {shortId(row.accountId)} · Joined {formatDate(row.createdAt)}
                    </span>
                    <TempoBadges badges={row.badges} compact />
                  </div>
                </div>
                <span className="tempo-muted" aria-hidden="true">→</span>
              </button>
            ))}
          </div>
        )}

        {total > PAGE_SIZE && (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, paddingTop: 4 }}>
            <button
              type="button"
              className="tempo-pill-btn outlined"
              disabled={offset === 0 || listLoading}
              onClick={() => setOffset((o) => Math.max(0, o - PAGE_SIZE))}
            >
              Previous
            </button>
            <span className="tempo-muted" style={{ fontSize: 13 }}>
              Page {currentPage} of {totalPages}
            </span>
            <button
              type="button"
              className="tempo-pill-btn outlined"
              disabled={offset + PAGE_SIZE >= total || listLoading}
              onClick={() => setOffset((o) => o + PAGE_SIZE)}
            >
              Next
            </button>
          </div>
        )}
      </section>

      {/* Manage Account Modal */}
      <ModalSheet
        open={selected !== null}
        onClose={() => {
          setSelected(null);
          setActionNote(null);
        }}
        title={selected?.handle ? `@${selected.handle}` : selected ? shortId(selected.accountId) : ""}
        subtitle={
          selected
            ? `${selected.displayName || "No display name"} · Joined ${formatDate(selected.createdAt)}`
            : undefined
        }
        maxWidth={560}
        footer={
          <button type="button" className="tempo-pill-btn outlined" onClick={() => setSelected(null)}>
            Done
          </button>
        }
      >
        {selected && (
          <div className="tempo-admin-modal-body">
            {actionNote && (
              <div className="tempo-plus-feedback" data-kind={actionNote.kind} role="status">
                {actionNote.text}
              </div>
            )}

            <div className="tempo-admin-modal-section">
              <strong style={{ fontSize: 14 }}>Account ID</strong>
              <code className="tempo-admin-code">{selected.accountId}</code>
              <TempoBadges badges={selected.badges} />
            </div>

            {/* Badges */}
            <div className="tempo-admin-modal-section">
              <strong style={{ fontSize: 14 }}>Badges</strong>
              <div className="tempo-admin-badge-grid">
                {GRANTABLE_BADGE_IDS.map((badgeId) => {
                  const granted = selected.grantedBadges.includes(badgeId);
                  return (
                    <button
                      key={badgeId}
                      type="button"
                      disabled={actionBusy}
                      className={`tempo-admin-badge-toggle ${granted ? "is-granted" : ""}`}
                      onClick={() => void handleToggleBadge(selected, badgeId)}
                    >
                      <span>{BADGE_CATALOG[badgeId].label}</span>
                      {granted && <CheckIcon size={15} />}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Tempo Plus */}
            <div className="tempo-admin-modal-section">
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                <div>
                  <strong style={{ fontSize: 14 }}>Tempo Plus</strong>
                  <div className="tempo-muted" style={{ fontSize: 12.5 }}>
                    {selected.plusActive
                      ? `Active (${selected.plusSource ?? "unknown"}${selected.plusSeq != null ? ` · #${selected.plusSeq}` : ""})`
                      : "Not active"}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={actionBusy}
                  className={selected.plusActive ? "tempo-pill-btn outlined" : "tempo-pill-btn"}
                  onClick={() => void handleTogglePlus(selected)}
                >
                  {selected.plusActive ? "Revoke Plus" : "Grant Plus"}
                </button>
              </div>
            </div>

            {/* Safety & Bans */}
            <div className="tempo-admin-modal-section">
              <strong style={{ fontSize: 14 }}>Safety &amp; Bans</strong>
              {selected.ban?.active ? (
                <div className="tempo-admin-active-ban">
                  <div style={{ fontSize: 13.5 }}>
                    <strong>Active {selected.ban.scope} ban</strong>
                    <div className="tempo-muted" style={{ marginTop: 2 }}>
                      Reason: {selected.ban.reason || "—"}
                    </div>
                    <div className="tempo-muted">
                      Expires: {selected.ban.expiresAt ? new Date(selected.ban.expiresAt).toLocaleString() : "Permanent"}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="tempo-pill-btn tonal"
                    disabled={actionBusy}
                    onClick={() => void handleUnban(selected)}
                  >
                    Lift Ban
                  </button>
                </div>
              ) : selected.accountId === accountId ? (
                <p className="tempo-muted" style={{ margin: 0, fontSize: 13 }}>
                  Self-banning is disabled to keep your admin access safe.
                </p>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <div className="tempo-admin-ban-row">
                    <label className="tempo-field" style={{ flex: 1 }}>
                      <span className="tempo-field-label">Scope</span>
                      <select
                        className="tempo-input"
                        value={banScope}
                        onChange={(e) => setBanScope(e.target.value as "social" | "full")}
                      >
                        <option value="social">Social (pause chat &amp; requests)</option>
                        <option value="full">Full (pause cloud + social)</option>
                      </select>
                    </label>
                    <label className="tempo-field" style={{ flex: 1 }}>
                      <span className="tempo-field-label">Duration</span>
                      <select
                        className="tempo-input"
                        value={String(banDuration)}
                        onChange={(e) =>
                          setBanDuration(e.target.value === "permanent" ? "permanent" : Number(e.target.value))
                        }
                      >
                        <option value="24">24 hours</option>
                        <option value="168">7 days</option>
                        <option value="720">30 days</option>
                        <option value="permanent">Permanent</option>
                      </select>
                    </label>
                  </div>
                  <label className="tempo-field">
                    <span className="tempo-field-label">Friendly reason shown to user</span>
                    <textarea
                      className="tempo-input"
                      rows={2}
                      placeholder="Explain calmly what happened and how to resolve it…"
                      value={banReason}
                      onChange={(e) => setBanReason(e.target.value)}
                    />
                  </label>
                  <button
                    type="button"
                    className="tempo-pill-btn danger"
                    disabled={actionBusy || !banReason.trim()}
                    onClick={() => void handleBan(selected)}
                  >
                    Apply Restriction
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </ModalSheet>
    </div>
  );
}
