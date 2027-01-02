import type { CSSProperties } from "react";
import { exportPaletteScheme, type ExportPaletteId } from "../design/theme";

export type HolidayMotifId =
  | "NEW_YEARS"
  | "VALENTINES"
  | "ST_PATRICKS"
  | "EASTER"
  | "HALLOWEEN"
  | "BONFIRE"
  | "CHRISTMAS"
  | "MIDNIGHT_GOLD";

/**
 * Static, zero-animation holiday particle/motif SVG artwork used inside
 * theme preview cards (Settings Theme Picker & PNG Export theme selector).
 */
export function HolidayMotifArtwork({ motif }: { motif: HolidayMotifId }) {
  switch (motif) {
    case "NEW_YEARS":
      return (
        <svg className="tempo-holiday-motif-svg" viewBox="0 0 180 96" fill="none" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
          {/* Champagne confetti diamonds & ribbons */}
          <polygon points="146,16 151,24 146,32 141,24" fill="#E8C97A" fillOpacity="0.88" />
          <polygon points="164,46 168,52 164,58 160,52" fill="#D6DCE8" fillOpacity="0.72" />
          <polygon points="124,62 128,69 124,76 120,69" fill="#F5E4B0" fillOpacity="0.78" />
          <path d="M132 14c4 6-2 11 4 16" stroke="#E8C97A" strokeWidth="2.2" strokeLinecap="round" strokeOpacity="0.7" />
          <path d="M156 64c5-4 10 2 14-5" stroke="#D6DCE8" strokeWidth="2" strokeLinecap="round" strokeOpacity="0.6" />
          <path d="M114 26l2.2 5.4 5.4 2.2-5.4 2.2-2.2 5.4-2.2-5.4-5.4-2.2 5.4-2.2z" fill="#FFE69A" fillOpacity="0.85" />
          <circle cx="170" cy="20" r="2.2" fill="#FFFFFF" fillOpacity="0.65" />
          <circle cx="140" cy="78" r="2.5" fill="#E8C97A" fillOpacity="0.55" />
          <circle cx="102" cy="14" r="1.8" fill="#D6DCE8" fillOpacity="0.5" />
        </svg>
      );

    case "VALENTINES":
      return (
        <svg className="tempo-holiday-motif-svg" viewBox="0 0 180 96" fill="none" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
          <g transform="translate(142 30) rotate(-14)">
            <path d="M0 10C-12 2-12-9-5-9c3.2 0 5 3 5 4.2C0-6 1.8-9 5-9c7 0 7 11-5 19Z" fill="#FF6B9A" fillOpacity="0.72" />
          </g>
          <g transform="translate(162 62) rotate(12) scale(0.75)">
            <path d="M0 10C-12 2-12-9-5-9c3.2 0 5 3 5 4.2C0-6 1.8-9 5-9c7 0 7 11-5 19Z" fill="#FF9EB5" fillOpacity="0.78" />
          </g>
          <g transform="translate(116 66) rotate(-10) scale(0.58)">
            <path d="M0 10C-12 2-12-9-5-9c3.2 0 5 3 5 4.2C0-6 1.8-9 5-9c7 0 7 11-5 19Z" fill="#FFD6E0" fillOpacity="0.72" />
          </g>
          <g transform="translate(114 20) rotate(16) scale(0.45)">
            <path d="M0 10C-12 2-12-9-5-9c3.2 0 5 3 5 4.2C0-6 1.8-9 5-9c7 0 7 11-5 19Z" fill="#F06292" fillOpacity="0.6" />
          </g>
          <circle cx="158" cy="18" r="2.2" fill="#FFD6E0" fillOpacity="0.65" />
          <circle cx="134" cy="78" r="2.6" fill="#FF9EB5" fillOpacity="0.45" />
        </svg>
      );

    case "ST_PATRICKS":
      return (
        <svg className="tempo-holiday-motif-svg" viewBox="0 0 180 96" fill="none" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
          {/* Crisp 4-leaf clovers */}
          <g transform="translate(144 34) rotate(-12)">
            <circle cx="-6" cy="-6" r="7.5" fill="#1EC96B" fillOpacity="0.75" />
            <circle cx="6" cy="-6" r="7.5" fill="#1EC96B" fillOpacity="0.75" />
            <circle cx="-6" cy="6" r="7.5" fill="#1EC96B" fillOpacity="0.75" />
            <circle cx="6" cy="6" r="7.5" fill="#1EC96B" fillOpacity="0.75" />
            <path d="M0 10c1 6 3 9 5 11" stroke="#159A51" strokeWidth="2.4" strokeLinecap="round" />
          </g>
          <g transform="translate(120 70) rotate(18) scale(0.6)">
            <circle cx="-6" cy="-6" r="7.5" fill="#63E69A" fillOpacity="0.68" />
            <circle cx="6" cy="-6" r="7.5" fill="#63E69A" fillOpacity="0.68" />
            <circle cx="-6" cy="6" r="7.5" fill="#63E69A" fillOpacity="0.68" />
            <circle cx="6" cy="6" r="7.5" fill="#63E69A" fillOpacity="0.68" />
          </g>
          <g transform="translate(166 72) rotate(-20) scale(0.48)">
            <circle cx="-6" cy="-6" r="7.5" fill="#0FA855" fillOpacity="0.6" />
            <circle cx="6" cy="-6" r="7.5" fill="#0FA855" fillOpacity="0.6" />
            <circle cx="-6" cy="6" r="7.5" fill="#0FA855" fillOpacity="0.6" />
            <circle cx="6" cy="6" r="7.5" fill="#0FA855" fillOpacity="0.6" />
          </g>
          <circle cx="116" cy="18" r="2.2" fill="#8CF2B5" fillOpacity="0.65" />
          <circle cx="168" cy="16" r="2.5" fill="#E8C97A" fillOpacity="0.58" />
        </svg>
      );

    case "EASTER":
      return (
        <svg className="tempo-holiday-motif-svg" viewBox="0 0 180 96" fill="none" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
          {/* Soft diagonal pastel stripes */}
          <path d="M90 -10 L125 -10 L65 110 L30 110 Z" fill="#C9A7FF" fillOpacity="0.18" />
          <path d="M125 -10 L152 -10 L92 110 L65 110 Z" fill="#FFD1E8" fillOpacity="0.2" />
          <path d="M152 -10 L178 -10 L118 110 L92 110 Z" fill="#A9E5BB" fillOpacity="0.2" />
          <path d="M178 -10 L205 -10 L145 110 L118 110 Z" fill="#FFE8A3" fillOpacity="0.22" />
          {/* Decorated pastel Easter eggs */}
          <g transform="translate(148 42) rotate(12)">
            <ellipse cx="0" cy="0" rx="12" ry="15.5" fill="#FFD1E8" fillOpacity="0.92" stroke="#C9A7FF" strokeWidth="1.5" />
            <path d="M-11.2 -2c4-3 7 3 11.2 0s7.2 3 11.2 0" stroke="#9F78E8" strokeWidth="2.1" strokeLinecap="round" fill="none" />
            <path d="M-10.2 5h20.4" stroke="#FFE8A3" strokeWidth="2.6" strokeLinecap="round" />
            <circle cx="-4" cy="-8" r="1.6" fill="#A9E5BB" />
            <circle cx="4" cy="-8" r="1.6" fill="#A9E5BB" />
          </g>
          <g transform="translate(124 68) rotate(-14) scale(0.68)">
            <ellipse cx="0" cy="0" rx="12" ry="15.5" fill="#A9E5BB" fillOpacity="0.88" stroke="#FFFFFF" strokeWidth="1.4" strokeOpacity="0.7" />
            <path d="M-11 2h22" stroke="#C9A7FF" strokeWidth="2.6" strokeLinecap="round" />
          </g>
        </svg>
      );

    case "HALLOWEEN":
      return (
        <svg className="tempo-holiday-motif-svg" viewBox="0 0 180 96" fill="none" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
          {/* Warm glow halo */}
          <circle cx="146" cy="40" r="24" fill="#FF6D1A" fillOpacity="0.16" />
          {/* Jack-o'-lantern */}
          <g transform="translate(146 40) rotate(-6)">
            <rect x="-3" y="-18" width="6" height="8" rx="1.8" fill="#4D7C3F" />
            <ellipse cx="-8" cy="1" rx="11" ry="13.5" fill="#E85D12" />
            <ellipse cx="8" cy="1" rx="11" ry="13.5" fill="#E85D12" />
            <ellipse cx="0" cy="1" rx="10.5" ry="14" fill="#FF7F2A" />
            <path d="M-6.5 -2.5 L-3.2 -7 L-1 -2.5 Z M1 -2.5 L3.2 -7 L6.5 -2.5 Z" fill="#FFE596" />
            <path d="M-6.5 4.5 Q0 10 6.5 4.5" stroke="#FFE596" strokeWidth="2" strokeLinecap="round" fill="none" />
          </g>
          {/* Floating mini pumpkin & embers */}
          <g transform="translate(116 68) rotate(12) scale(0.46)">
            <rect x="-3" y="-18" width="6" height="8" rx="1.8" fill="#4D7C3F" />
            <ellipse cx="-8" cy="1" rx="11" ry="13.5" fill="#E85D12" />
            <ellipse cx="8" cy="1" rx="11" ry="13.5" fill="#E85D12" />
            <ellipse cx="0" cy="1" rx="10.5" ry="14" fill="#FF923F" />
          </g>
          <circle cx="118" cy="22" r="2.2" fill="#FFD166" fillOpacity="0.7" />
          <circle cx="168" cy="68" r="2.8" fill="#FF9E43" fillOpacity="0.6" />
          <circle cx="132" cy="16" r="1.7" fill="#FF6D1A" fillOpacity="0.65" />
        </svg>
      );

    case "BONFIRE":
      return (
        <svg className="tempo-holiday-motif-svg" viewBox="0 0 180 96" fill="none" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
          {/* Primary golden firework burst */}
          <g transform="translate(148 34)">
            <circle cx="0" cy="0" r="18" fill="#FFD166" fillOpacity="0.14" />
            {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((deg) => (
              <line
                key={deg}
                x1={Math.cos((deg * Math.PI) / 180) * 5}
                y1={Math.sin((deg * Math.PI) / 180) * 5}
                x2={Math.cos((deg * Math.PI) / 180) * (deg % 60 === 0 ? 19 : 13)}
                y2={Math.sin((deg * Math.PI) / 180) * (deg % 60 === 0 ? 19 : 13)}
                stroke={deg % 60 === 0 ? "#FFD166" : "#FF6B2B"}
                strokeWidth={deg % 60 === 0 ? "2.1" : "1.5"}
                strokeLinecap="round"
                strokeOpacity="0.88"
              />
            ))}
            <circle cx="0" cy="0" r="2.8" fill="#FFF3C4" />
          </g>
          {/* Secondary ember burst */}
          <g transform="translate(116 66) scale(0.62)">
            {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
              <line
                key={deg}
                x1={Math.cos((deg * Math.PI) / 180) * 4}
                y1={Math.sin((deg * Math.PI) / 180) * 4}
                x2={Math.cos((deg * Math.PI) / 180) * 14}
                y2={Math.sin((deg * Math.PI) / 180) * 14}
                stroke="#FFB07A"
                strokeWidth="2"
                strokeLinecap="round"
                strokeOpacity="0.72"
              />
            ))}
          </g>
          <circle cx="164" cy="70" r="2.2" fill="#FFD166" fillOpacity="0.65" />
          <circle cx="114" cy="20" r="1.9" fill="#FF6B2B" fillOpacity="0.7" />
        </svg>
      );

    case "CHRISTMAS":
      return (
        <svg className="tempo-holiday-motif-svg" viewBox="0 0 180 96" fill="none" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
          {/* Crisp 6-point snowflakes */}
          <g transform="translate(148 34)" stroke="#7BCBFF" strokeWidth="2.1" strokeLinecap="round" strokeOpacity="0.86">
            <line x1="-15" y1="0" x2="15" y2="0" />
            <line x1="-7.5" y1="-13" x2="7.5" y2="13" />
            <line x1="7.5" y1="-13" x2="-7.5" y2="13" />
            <path d="M-10 -4 L-6 0 L-10 4 M10 -4 L6 0 L10 4" strokeWidth="1.5" />
            <circle cx="0" cy="0" r="2.4" fill="#E3F4FF" stroke="none" />
          </g>
          <g transform="translate(118 68) scale(0.62)" stroke="#C8EAFF" strokeWidth="2.2" strokeLinecap="round" strokeOpacity="0.72">
            <line x1="-14" y1="0" x2="14" y2="0" />
            <line x1="-7" y1="-12" x2="7" y2="12" />
            <line x1="7" y1="-12" x2="-7" y2="12" />
          </g>
          <circle cx="118" cy="20" r="2.4" fill="#FFFFFF" fillOpacity="0.7" />
          <circle cx="168" cy="68" r="2.8" fill="#B5E3FF" fillOpacity="0.65" />
          <circle cx="136" cy="76" r="1.8" fill="#FFFFFF" fillOpacity="0.55" />
          <circle cx="166" cy="16" r="1.8" fill="#7BCBFF" fillOpacity="0.6" />
        </svg>
      );

    case "MIDNIGHT_GOLD":
      return (
        <svg className="tempo-holiday-motif-svg" viewBox="0 0 180 96" fill="none" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
          <circle cx="148" cy="36" r="22" fill="#FFD166" fillOpacity="0.16" />
          <path d="M148 16l3.8 11.4L163 31.2l-11.2 3.8L148 46.4l-3.8-11.4L133 31.2l11.2-3.8z" fill="#FFD166" fillOpacity="0.9" />
          <path d="M120 56l2.4 7.2 7.2 2.4-7.2 2.4-2.4 7.2-2.4-7.2-7.2-2.4 7.2-2.4z" fill="#FFE89A" fillOpacity="0.82" />
          <path d="M166 60l1.8 5 5 1.8-5 1.8-1.8 5-1.8-5-5-1.8 5-1.8z" fill="#8CF2B5" fillOpacity="0.7" />
          <circle cx="118" cy="20" r="2" fill="#FFD166" fillOpacity="0.6" />
          <circle cx="166" cy="18" r="1.7" fill="#FFFFFF" fillOpacity="0.65" />
        </svg>
      );
  }
}

export interface HolidayThemePreviewCardProps {
  id: HolidayMotifId;
  label: string;
  subtitle?: string;
  dark: boolean;
  selected: boolean;
  showPlusBadge?: boolean;
  compact?: boolean;
  onClick: () => void;
}

/**
 * Full-fledged holiday/Plus theme preview card with real tonal palette swatches,
 * static holiday particle/motif SVG artwork, and a crisp gold "+" corner badge.
 */
export function HolidayThemePreviewCard({
  id,
  label,
  subtitle,
  dark,
  selected,
  showPlusBadge = true,
  compact = false,
  onClick,
}: HolidayThemePreviewCardProps) {
  const scheme = exportPaletteScheme(id as ExportPaletteId, dark);
  const style: CSSProperties = {
    background: scheme.surfaceContainerLow,
    color: scheme.onSurface,
    borderColor: selected ? scheme.primary : scheme.outlineVariant,
    borderWidth: selected ? 2 : 1.25,
  };

  return (
    <button
      type="button"
      className={`tempo-holiday-card ${selected ? "is-selected" : ""} ${compact ? "is-compact" : ""}`}
      style={style}
      aria-pressed={selected}
      onClick={onClick}
    >
      <HolidayMotifArtwork motif={id} />
      {showPlusBadge && (
        <span className="tempo-holiday-card-plus-badge" aria-label="Tempo Plus" title="Tempo Plus">
          +
        </span>
      )}
      <div className="tempo-holiday-card-swatches" aria-hidden="true">
        <span style={{ background: scheme.primary }} />
        <span style={{ background: scheme.tertiary }} />
        <span style={{ background: scheme.primaryContainer, borderColor: scheme.outlineVariant }} />
      </div>
      <div className="tempo-holiday-card-meta">
        <strong className="tempo-holiday-card-title">{label}</strong>
        {subtitle && (
          <span className="tempo-holiday-card-sub" style={{ color: scheme.onSurfaceVariant }}>
            {subtitle}
          </span>
        )}
      </div>
    </button>
  );
}
