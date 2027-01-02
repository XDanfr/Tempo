import { useState } from "react";
import {
  BADGE_CATALOG,
  BadgeIconKey,
  BadgeId,
  BadgeMeta,
  normalizeBadges,
} from "../services/accountStatus";
import { ModalSheet } from "./ModalSheet";

function BadgeIcon({ icon, size = 16 }: { icon: BadgeIconKey; size?: number }) {
  switch (icon) {
    case "shield":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M12 2 4 5.5v6.2c0 5 3.4 9.6 8 10.8 4.6-1.2 8-5.8 8-10.8V5.5L12 2Z" />
        </svg>
      );
    case "sparkle":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M12 2.5 14.4 9l6.6 2.4-6.6 2.4L12 20.5l-2.4-6.7L3 11.4 9.6 9 12 2.5Z" />
        </svg>
      );
    case "heart":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M12 20.4s-7.4-4.6-9.4-8.7C1 8.5 3.1 5 6.8 5c2 0 3.7 1.1 5.2 2.9C13.5 6.1 15.2 5 17.2 5c3.7 0 5.8 3.5 4.2 6.7-2 4.1-9.4 8.7-9.4 8.7Z" />
        </svg>
      );
    case "star":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="m12 2.5 2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.3l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9L12 2.5Z" />
        </svg>
      );
    case "code":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m8 7-5 5 5 5M16 7l5 5-5 5M14 4l-4 16" />
        </svg>
      );
    case "bug":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="8" y="8" width="8" height="11" rx="4" />
          <path d="M12 8V4M8 12H4M20 12h-4M8 16H5M19 16h-3M9.5 5 8 3M14.5 5 16 3" />
        </svg>
      );
    case "globe":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
        </svg>
      );
    case "check":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m5 12.5 4.5 4.5L19 7.5" />
        </svg>
      );
    case "flask":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.7 3h10.6a2 2 0 0 0 1.7-3l-5-9V3" />
          <path d="M7.5 15h9" />
        </svg>
      );
  }
}

const PLUS_SCALLOP_PATH =
  "M20 2.5C22.4 2.5 23.8 5.2 26.1 5.9C28.4 6.6 31.1 5.2 32.8 6.9C34.5 8.6 33.1 11.3 33.8 13.6C34.5 15.9 37.2 17.3 37.2 19.7C37.2 22.1 34.5 23.5 33.8 25.8C33.1 28.1 34.5 30.8 32.8 32.5C31.1 34.2 28.4 32.8 26.1 33.5C23.8 34.2 22.4 36.9 20 36.9C17.6 36.9 16.2 34.2 13.9 33.5C11.6 32.8 8.9 34.2 7.2 32.5C5.5 30.8 6.9 28.1 6.2 25.8C5.5 23.5 2.8 22.1 2.8 19.7C2.8 17.3 5.5 15.9 6.2 13.6C6.9 11.3 5.5 8.6 7.2 6.9C8.9 5.2 11.6 6.6 13.9 5.9C16.2 5.2 17.6 2.5 20 2.5Z";

export interface PlusNameBadgeProps {
  /** True renders vibrant gold/emerald filled medallion; false renders crisp outlined medallion. */
  active: boolean;
  size?: number;
  onClick?: () => void;
  title?: string;
}

export function PlusNameBadge({
  active,
  size = 24,
  onClick,
  title,
}: PlusNameBadgeProps) {
  const label = title ?? (active ? "Tempo Plus supporter — view details" : "Explore Tempo Plus");
  return (
    <button
      type="button"
      className={`tempo-plus-name-badge ${active ? "is-active" : "is-outlined"}`}
      style={{ width: size, height: size }}
      title={label}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        onClick?.();
      }}
    >
      <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
        <path
          d={PLUS_SCALLOP_PATH}
          className="tempo-plus-name-badge-bg"
          strokeDasharray={active ? undefined : "2.8 4.4"}
          strokeLinecap={active ? "round" : "butt"}
          strokeLinejoin="round"
        />
        <path
          d="M20 12.2v15.6M12.2 20h15.6"
          className="tempo-plus-name-badge-glyph"
          strokeLinecap="round"
        />
      </svg>
    </button>
  );
}

function BadgeGlyphFrame({ meta, size = 20 }: { meta: BadgeMeta; size?: number }) {
  return (
    <span
      className={`tempo-badge-medallion shape-${meta.shape}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <BadgeIcon icon={meta.icon} size={Math.round(size * 0.56)} />
    </span>
  );
}

export interface TempoBadgesProps {
  badges?: Array<BadgeId | string> | null;
  compact?: boolean;
  dark?: boolean;
  includePlus?: boolean;
  className?: string;
}

export function TempoBadges({
  badges,
  compact = false,
  dark,
  includePlus = false,
  className = "",
}: TempoBadgesProps) {
  const [selected, setSelected] = useState<BadgeMeta | null>(null);
  const validBadges = normalizeBadges(badges).filter((id) => includePlus || id !== "plus");
  const isDark =
    dark ??
    (typeof document !== "undefined"
      ? document.documentElement.style.colorScheme !== "light"
      : true);

  if (validBadges.length === 0) return null;

  const size = compact ? 26 : 34;
  const iconSize = compact ? 14 : 18;

  return (
    <>
      <span
        className={`tempo-badge-strip ${compact ? "is-compact" : ""} ${className}`}
        role="list"
        aria-label="Badges"
      >
        {validBadges.map((id) => {
          const meta = BADGE_CATALOG[id];
          const bg = isDark ? meta.bgDark : meta.bgLight;
          const fg = isDark ? meta.fgDark : meta.fgLight;
          return (
            <button
              key={id}
              type="button"
              role="listitem"
              className={`tempo-badge-pill is-icon-only shape-${meta.shape} ${compact ? "is-compact" : ""}`}
              style={{
                width: size,
                height: size,
                background: bg,
                color: fg,
              }}
              title={`${meta.label}: ${meta.description}`}
              aria-label={meta.label}
              onClick={(e) => {
                e.stopPropagation();
                setSelected(meta);
              }}
            >
              <BadgeIcon icon={meta.icon} size={iconSize} />
            </button>
          );
        })}
      </span>

      <ModalSheet
        open={selected !== null}
        onClose={() => setSelected(null)}
        title={selected?.label ?? ""}
        subtitle="Tempo badge"
        maxWidth={400}
        footer={
          <button type="button" className="tempo-pill-btn" onClick={() => setSelected(null)}>
            Close
          </button>
        }
      >
        {selected && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14, textAlign: "center", padding: "6px 0" }}>
            <span
              className={`tempo-badge-detail-medallion shape-${selected.shape}`}
              style={{
                background: isDark ? selected.bgDark : selected.bgLight,
                color: isDark ? selected.fgDark : selected.fgLight,
              }}
            >
              <BadgeGlyphFrame meta={selected} size={56} />
            </span>
            <p style={{ margin: 0, fontSize: 15, lineHeight: 1.5 }}>{selected.description}</p>
            <span className="tempo-muted" style={{ fontSize: 12 }}>
              Verified by Tempo server
            </span>
          </div>
        )}
      </ModalSheet>
    </>
  );
}
