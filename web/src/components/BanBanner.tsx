import type { BanStatus } from "../services/accountStatus";
import { ShieldIcon } from "./Icons";

function formatExpiry(expiresAt: number | null): string {
  if (expiresAt == null) return "Permanent";
  const date = new Date(expiresAt);
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function BanBanner({ ban }: { ban: BanStatus }) {
  if (!ban.active) return null;

  const isFull = ban.scope === "full";
  const scopeTitle = isFull
    ? "Cloud & social features are paused"
    : "Social & chat features are paused";
  const scopeDesc = isFull
    ? "Your account is currently restricted from cloud sync, sharing, messaging, and friend requests."
    : "You can still sync your timetable, while messaging, pins, and friend requests are paused.";

  return (
    <section
      className="tempo-ban-banner"
      role="alert"
      aria-label={scopeTitle}
    >
      <div className="tempo-ban-banner-head">
        <span className="tempo-ban-banner-icon" aria-hidden="true">
          <ShieldIcon size={20} />
        </span>
        <div style={{ minWidth: 0, flex: 1 }}>
          <strong style={{ fontSize: 16, display: "block" }}>{scopeTitle}</strong>
          <span style={{ fontSize: 13, opacity: 0.9 }}>{scopeDesc}</span>
        </div>
      </div>

      <div className="tempo-ban-meta">
        <div>
          <span className="tempo-ban-label">Reason:</span>{" "}
          <span>{ban.reason || "Account safety restriction"}</span>
        </div>
        <div>
          <span className="tempo-ban-label">Duration:</span>{" "}
          <span>{formatExpiry(ban.expiresAt)}</span>
        </div>
      </div>

      <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.5, opacity: 0.92 }}>
        Your local timetables, <code>.tempo.json</code> backups, and account deletion always stay available. Think this is a mistake? Contact{" "}
        <a href="mailto:support@xdan.cc" className="tempo-ban-link">
          support@xdan.cc
        </a>
        .
      </p>
    </section>
  );
}
