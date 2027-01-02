import { useId, type ReactNode } from "react";
import type { ProfileAvatarShape, SeasonalTheme } from "../core/model";

interface IconProps {
  size?: number;
  filled?: boolean;
}

/**
 * Signature Tempo Plus emblem linked directly to Tempo's 3-bar rhythm icon:
 * the bottom-right dot transforms into an unmistakable sculpted "+" mark.
 * Supports metallic brushed "platinum" and warm rich "gold" finishes.
 */
export function TempoPlusEmblem({
  size = 44,
  variant = "gold",
  className,
}: {
  size?: number;
  variant?: "gold" | "platinum";
  className?: string;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const isPlatinum = variant === "platinum";
  const shapeRadius = 24;
  const clipId = `tempo-emblem-clip-${uid}`;
  const bgId = `tempo-emblem-bg-${uid}`;
  const rimId = `tempo-emblem-rim-${uid}`;
  const sheenId = `tempo-emblem-sheen-${uid}`;
  const barId = `tempo-emblem-bar-${uid}`;
  const barSoftId = `tempo-emblem-bar-soft-${uid}`;
  const plusId = `tempo-emblem-plus-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 108 108"
      className={className}
      role="img"
      aria-label="Tempo Plus emblem"
      style={{ display: "block", flexShrink: 0 }}
    >
      <defs>
        <clipPath id={clipId}>
          <rect x="2.5" y="2.5" width="103" height="103" rx={shapeRadius - 1} ry={shapeRadius - 1} />
        </clipPath>
        {isPlatinum ? (
          <>
            <linearGradient id={bgId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#1E2430" />
              <stop offset="48%" stopColor="#141821" />
              <stop offset="100%" stopColor="#0D1017" />
            </linearGradient>
            <linearGradient id={rimId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#F5F8FF" />
              <stop offset="40%" stopColor="#B4C2D8" />
              <stop offset="72%" stopColor="#6E7C94" />
              <stop offset="100%" stopColor="#DCE6F5" />
            </linearGradient>
            <linearGradient id={sheenId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="12%" stopColor="#FFFFFF" stopOpacity="0" />
              <stop offset="34%" stopColor="#FFFFFF" stopOpacity="0.16" />
              <stop offset="45%" stopColor="#FFFFFF" stopOpacity="0.34" />
              <stop offset="53%" stopColor="#FFFFFF" stopOpacity="0.06" />
              <stop offset="68%" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>
            <linearGradient id={barId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="36%" stopColor="#EDF2FA" />
              <stop offset="78%" stopColor="#B4C2D8" />
              <stop offset="100%" stopColor="#99AAC4" />
            </linearGradient>
            <linearGradient id={barSoftId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#EBF4FF" />
              <stop offset="55%" stopColor="#B4C2D8" />
              <stop offset="100%" stopColor="#8A9CB8" />
            </linearGradient>
            <linearGradient id={plusId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="42%" stopColor="#D7FFF0" />
              <stop offset="100%" stopColor="#8CF2B5" />
            </linearGradient>
          </>
        ) : (
          <>
            <linearGradient id={bgId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#2B2109" />
              <stop offset="55%" stopColor="#241B07" />
              <stop offset="100%" stopColor="#1B1405" />
            </linearGradient>
            <linearGradient id={rimId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FFE69A" />
              <stop offset="48%" stopColor="#E6B84C" />
              <stop offset="100%" stopColor="#C8962E" />
            </linearGradient>
            <linearGradient id={sheenId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="18%" stopColor="#FFF0C2" stopOpacity="0" />
              <stop offset="40%" stopColor="#FFF0C2" stopOpacity="0.12" />
              <stop offset="50%" stopColor="#FFFFFF" stopOpacity="0.16" />
              <stop offset="60%" stopColor="#FFF0C2" stopOpacity="0" />
            </linearGradient>
            <linearGradient id={barId} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#FBE085" />
              <stop offset="100%" stopColor="#F5C954" />
            </linearGradient>
            <linearGradient id={barSoftId} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#A0F7C3" />
              <stop offset="100%" stopColor="#7DE8A8" />
            </linearGradient>
            <linearGradient id={plusId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FFF3C4" />
              <stop offset="100%" stopColor="#F8D570" />
            </linearGradient>
          </>
        )}
      </defs>
      <rect
        x="1.5"
        y="1.5"
        width="105"
        height="105"
        rx={shapeRadius}
        ry={shapeRadius}
        fill={`url(#${bgId})`}
        stroke={`url(#${rimId})`}
        strokeWidth="3"
      />
      {/* Crisp diagonal metallic specular sheen band */}
      <g clipPath={`url(#${clipId})`} pointerEvents="none">
        <rect x="0" y="0" width="108" height="108" fill={`url(#${sheenId})`} />
        {isPlatinum && (
          <path
            d="M-12 66 L66 -12 L84 -12 L-12 84 Z"
            fill="#FFFFFF"
            fillOpacity="0.09"
          />
        )}
      </g>
      {/* Left tall bar */}
      <path fill={`url(#${barId})`} d="M35 28h4q5 0 5 5v42q0 5-5 5h-4q-5 0-5-5V33q0-5 5-5Z" />
      {/* Middle split bars */}
      <path fill={`url(#${barId})`} d="M52 28h4q5 0 5 5v12q0 5-5 5h-4q-5 0-5-5V33q0-5 5-5Z" />
      <path fill={`url(#${barSoftId})`} d="M52 55h4q5 0 5 5v15q0 5-5 5h-4q-5 0-5-5V60q0-5 5-5Z" />
      {/* Right upper bar */}
      <path fill={`url(#${barId})`} d="M69 28h4q5 0 5 5v22q0 5-5 5h-4q-5 0-5-5V33q0-5 5-5Z" />
      {/* Bottom-right dot transformed into a crisp sculpted "+" */}
      <path
        fill={`url(#${plusId})`}
        d="M71 62.5a3.5 3.5 0 0 1 3.5 3.5v4h4a3.5 3.5 0 1 1 0 7h-4v4a3.5 3.5 0 1 1-7 0v-4h-4a3.5 3.5 0 1 1 0-7h4v-4a3.5 3.5 0 0 1 3.5-3.5Z"
      />
      {/* Subtle top-edge specular highlight on the sculpted "+" */}
      <path
        fill="#FFFFFF"
        fillOpacity={isPlatinum ? 0.55 : 0.25}
        d="M71 63.4a2.6 2.6 0 0 1 2.6 2.6v3.4h-5.2V66a2.6 2.6 0 0 1 2.6-2.6Z"
      />
    </svg>
  );
}

export function HomeIcon({ size = 22, filled = false }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth={filled ? 0 : 1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {filled ? (
        <path d="M12 3 4 9.5V20a1 1 0 0 0 1 1h5v-6h4v6h5a1 1 0 0 0 1-1V9.5L12 3Z" />
      ) : (
        <path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1v-9.5Z" />
      )}
    </svg>
  );
}

export function CalendarIcon({ size = 22, filled = false }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="5" width="18" height="16" rx="3" fill={filled ? "currentColor" : "none"} />
      <path d="M8 3v4M16 3v4" />
      <path d="M3 10h18" stroke={filled ? "var(--md-sys-color-secondary-container)" : "currentColor"} />
    </svg>
  );
}

export function ExploreIcon({ size = 22, filled = false }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9.2" />
      <polygon
        points="15.8,8.2 13.7,13.7 8.2,15.8 10.3,10.3"
        fill={filled ? "var(--md-sys-color-secondary-container)" : "currentColor"}
        stroke="none"
      />
    </svg>
  );
}

export function LocationPinIcon({ size = 22, filled = false }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 21s-6.5-5.4-6.5-11a6.5 6.5 0 1 1 13 0c0 5.6-6.5 11-6.5 11Z" />
      <circle
        cx="12"
        cy="10"
        r="2.4"
        fill={filled ? "var(--md-sys-color-secondary-container)" : "none"}
        stroke={filled ? "none" : "currentColor"}
      />
    </svg>
  );
}

export function AddLocationIcon({ size = 20 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 21s-6-5-6-10.5a6 6 0 0 1 7.2-5.9" />
      <path d="M17.8 11.4c-.4 4.7-5.8 9.6-5.8 9.6" />
      <circle cx="12" cy="10.5" r="2.1" />
      <path d="M18.5 3.5v5M16 6h5" />
    </svg>
  );
}

export function GroupIcon({ size = 22, filled = false }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="9" cy="8.5" r="3.1" />
      <path d="M3.2 19c0-3 2.6-4.8 5.8-4.8s5.8 1.8 5.8 4.8Z" />
      <circle cx="16.5" cy="9.2" r="2.4" />
      <path d="M16.2 14.3c2.5.1 4.6 1.5 4.6 4.7h-3.8" />
    </svg>
  );
}

export function PersonAddIcon({ size = 20 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="10" cy="8" r="3.5" />
      <path d="M3.5 19.5c0-3.2 2.9-5.2 6.5-5.2s6.5 2 6.5 5.2" />
      <path d="M19 8.5v5M16.5 11h5" />
    </svg>
  );
}

export function GroupAddIcon({ size = 20 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="8.5" cy="9" r="3" />
      <path d="M3 19c0-2.7 2.5-4.4 5.5-4.4s5.5 1.7 5.5 4.4" />
      <circle cx="14.5" cy="9.5" r="2.2" opacity="0.7" />
      <path d="M19.5 7v5M17 9.5h5" />
    </svg>
  );
}

export function StarIcon({ size = 18, filled = false }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m12 3.2 2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8Z" />
    </svg>
  );
}

export function SendNavIcon({ size = 18 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m21 3-9.5 18-2.6-6.9L2 11.5 21 3Z" />
    </svg>
  );
}

export function DirectionsIcon({ size = 18 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="4.5" y="4.5" width="15" height="15" rx="2.5" transform="rotate(45 12 12)" />
      <path d="M9.5 14v-3h5M12.5 8.8 14.8 11l-2.3 2.2" />
    </svg>
  );
}

export function ChatBubbleIcon({ size = 18 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v9a2.5 2.5 0 0 1-2.5 2.5H8l-4 3.5Z" />
      <path d="M8 8.5h8M8 12h5" />
    </svg>
  );
}

export function InfoIcon({ size = 18 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 16v-4.5M12 8.2h.01" />
    </svg>
  );
}

export function TrashIcon({ size = 18 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 12.5a1.5 1.5 0 0 0 1.5 1.5h6a1.5 1.5 0 0 0 1.5-1.5L17.5 7" />
      <path d="M10 11v5.5M14 11v5.5" />
    </svg>
  );
}

export function CloseIcon({ size = 18 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.1} strokeLinecap="round" aria-hidden="true">
      <path d="m6 6 12 12M18 6 6 18" />
    </svg>
  );
}

export function LockIcon({ size = 18 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="5" y="10.5" width="14" height="10" rx="2.5" />
      <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

export function LinkIcon({ size = 18 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10 13a4.5 4.5 0 0 0 6.4 0l2.1-2.1a4.5 4.5 0 0 0-6.4-6.4L10.8 5.8" />
      <path d="M14 11a4.5 4.5 0 0 0-6.4 0l-2.1 2.1a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2" />
    </svg>
  );
}

export function CheckIcon({ size = 16 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
  );
}

export function AddIcon({ size = 22 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden="true">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export function ExpandMoreIcon({ size = 18 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

export function MoreVertIcon({ size = 20 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <circle cx="12" cy="5.5" r="1.75" />
      <circle cx="12" cy="12" r="1.75" />
      <circle cx="12" cy="18.5" r="1.75" />
    </svg>
  );
}

export function ArrowBackIcon({ size = 22 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M19 12H5M12 19l-7-7 7-7" />
    </svg>
  );
}

export function BookmarksIcon({ size = 20 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 4h11a2 2 0 0 1 2 2v14l-5.5-3.2L8 20V6a2 2 0 0 0-2-2Z" />
      <path d="M4 7v12a2 2 0 0 0 2 2" />
    </svg>
  );
}

export function PersonIcon({ size = 20 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 20c0-3.5 3.6-6 8-6s8 2.5 8 6" />
    </svg>
  );
}

export function SettingsIcon({ size = 20 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.77 1 1.42 1.09H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
    </svg>
  );
}

export function MenuIcon({ size = 22 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
      <path d="M4 7h16M4 12h16M4 17h16" />
    </svg>
  );
}

/** Material Icons Outlined `local_fire_department`, as used for streaks on Android. */
export function FlameIcon({ size = 18 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M16 6l-.44.55c-.42.52-.98.75-1.54.75C13 7.3 12 6.52 12 5.3V2S4 6 4 13c0 4.42 3.58 8 8 8s8-3.58 8-8c0-2.96-1.61-5.62-4-7zm-4 13c-1.1 0-2-.87-2-1.94 0-.51.2-.99.58-1.36L12 14.32l1.43 1.39c.37.37.57.85.57 1.36C14 18.13 13.1 19 12 19zm3.96-1.5c.04-.36.22-1.89-1.13-3.22L12 11.5l-2.83 2.78C7.81 15.62 8 17.16 8.04 17.5 6.79 16.4 6 14.79 6 13c0-3.16 2.13-5.65 4.03-7.25.23 1.99 1.93 3.54 3.97 3.54.78 0 1.54-.23 2.18-.66C17.34 9.78 18 11.35 18 13c0 1.79-.79 3.4-2.04 4.5z" />
    </svg>
  );
}

/** Material Icons Outlined `task_alt`. */
export function TaskAltIcon({ size = 22 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M22 5.18 10.59 16.6l-4.24-4.24 1.41-1.41 2.83 2.83 10-10L22 5.18zm-2.21 5.04c.13.57.21 1.17.21 1.78 0 4.42-3.58 8-8 8s-8-3.58-8-8 3.58-8 8-8c1.58 0 3.04.46 4.28 1.25l1.44-1.44C16.1 2.67 14.13 2 12 2 6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10c0-1.19-.22-2.33-.6-3.39l-1.61 1.61z" />
    </svg>
  );
}

/** Material Icons Outlined `check`. */
export function CheckFilledIcon({ size = 22 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" />
    </svg>
  );
}

function buildScallopPath(lobes = 10, rValley = 16.5, rControl = 20.4): string {
  const step = (Math.PI * 2) / lobes;
  const points: string[] = [];
  for (let i = 0; i < lobes; i++) {
    const a1 = i * step - Math.PI / 2;
    const aMid = a1 + step / 2;
    const a2 = (i + 1) * step - Math.PI / 2;
    const x1 = 20 + Math.cos(a1) * rValley;
    const y1 = 20 + Math.sin(a1) * rValley;
    const cx = 20 + Math.cos(aMid) * rControl;
    const cy = 20 + Math.sin(aMid) * rControl;
    const x2 = 20 + Math.cos(a2) * rValley;
    const y2 = 20 + Math.sin(a2) * rValley;
    if (i === 0) points.push(`M ${x1.toFixed(2)} ${y1.toFixed(2)}`);
    points.push(`Q ${cx.toFixed(2)} ${cy.toFixed(2)} ${x2.toFixed(2)} ${y2.toFixed(2)}`);
  }
  points.push("Z");
  return points.join(" ");
}

const SCALLOP_9_PATH = buildScallopPath(9);
const SCALLOP_6_PATH = buildScallopPath(6);
const SOFT_BURST_PATH = buildScallopPath(12, 16.2, 20.1);
const CLOVER_4_PATH = buildScallopPath(4, 13.8, 22.8);
const SUNNY_8_PATH = buildScallopPath(8, 15.6, 20.6);
const ARCH_PATH = "M 20 3 C 30.2 3 36.5 9.8 36.5 20.5 V 30.5 C 36.5 34.8 33.4 37.5 29 37.5 H 11 C 6.6 37.5 3.5 34.8 3.5 30.5 V 20.5 C 3.5 9.8 9.8 3 20 3 Z";

export type DisplayAvatarShape = ProfileAvatarShape | "PUMPKIN";

export function effectiveSeasonalAvatarShape(
  baseShape: ProfileAvatarShape | null | undefined,
  allowCustomTheme: boolean,
  activeSeason: SeasonalTheme | null | undefined,
): DisplayAvatarShape {
  if (allowCustomTheme && baseShape) return baseShape;
  if (activeSeason === "HALLOWEEN") return "PUMPKIN";
  if (activeSeason === "ST_PATRICKS") return "CLOVER_4";
  return baseShape ?? "COOKIE_9";
}

export const PROFILE_AVATAR_SHAPES: Array<{ id: ProfileAvatarShape; label: string }> = [
  { id: "COOKIE_9", label: "Cookie" },
  { id: "SOFT_BURST", label: "Burst" },
  { id: "CLOVER_4", label: "Clover" },
  { id: "SUNNY", label: "Sunny" },
  { id: "ARCH", label: "Arch" },
  { id: "CIRCLE", label: "Circle" },
];

export function AvatarShapeBadge({
  shape = "COOKIE_9",
  size = 60,
  fill = "var(--md-sys-color-primary-container)",
  color = "var(--md-sys-color-on-primary-container)",
  spin = false,
  children,
}: {
  shape?: DisplayAvatarShape | null;
  size?: number;
  fill?: string;
  color?: string;
  spin?: boolean;
  children?: ReactNode;
}) {
  const effective: DisplayAvatarShape = shape ?? "COOKIE_9";
  const shouldSpin = spin && effective !== "ARCH" && effective !== "CIRCLE" && effective !== "PUMPKIN";
  const path =
    effective === "SOFT_BURST"
      ? SOFT_BURST_PATH
      : effective === "CLOVER_4"
        ? CLOVER_4_PATH
        : effective === "SUNNY"
          ? SUNNY_8_PATH
          : effective === "ARCH"
            ? ARCH_PATH
            : SCALLOP_9_PATH;

  return (
    <span
      className={shouldSpin ? "tempo-spin-slow" : "tempo-scallop-wrap"}
      data-avatar-shape={effective}
      style={{
        position: "relative",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: size,
        height: size,
        color: effective === "PUMPKIN" ? "#261002" : color,
        flexShrink: 0,
      }}
    >
      <svg
        className={shouldSpin ? "tempo-spin-bg" : undefined}
        width={size}
        height={size}
        viewBox="0 0 40 40"
        aria-hidden="true"
        style={{ display: "block" }}
      >
        {effective === "CIRCLE" ? (
          <circle cx="20" cy="20" r="17.5" fill={fill} />
        ) : effective === "PUMPKIN" ? (
          <>
            <rect x="17.8" y="3.2" width="4.4" height="6.8" rx="1.6" fill="#4f7c3c" />
            <ellipse cx="12.5" cy="22.5" rx="9.2" ry="12.2" fill="#e85d12" />
            <ellipse cx="27.5" cy="22.5" rx="9.2" ry="12.2" fill="#e85d12" />
            <ellipse cx="20" cy="22.2" rx="9.4" ry="12.8" fill="#ff7b29" />
          </>
        ) : (
          <path d={path} fill={fill} />
        )}
      </svg>
      <span
        style={{
          position: "absolute",
          inset: 0,
          paddingTop: effective === "PUMPKIN" ? Math.round(size * 0.1) : 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontWeight: 700,
          fontSize: Math.round(size * 0.38),
          lineHeight: 1,
        }}
      >
        {children}
      </span>
    </span>
  );
}

const FRIEND_PASTEL_COLOURS = [
  "#96cbff",
  "#ffb3a7",
  "#ffd394",
  "#a9c7ff",
  "#99dec9",
  "#ffb6d0",
  "#9ce6d4",
  "#d9bfff",
];

export function avatarPastelColour(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = ((hash << 5) - hash + name.charCodeAt(i)) | 0;
  }
  return FRIEND_PASTEL_COLOURS[Math.abs(hash) % FRIEND_PASTEL_COLOURS.length];
}

export function FriendAvatarStack({
  names,
  maxVisible = 3,
  suffixText,
}: {
  names: string[];
  maxVisible?: number;
  suffixText?: string;
}) {
  if (names.length === 0) return null;
  const shown = names.slice(0, maxVisible);
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
      <span className="tempo-avatar-stack" aria-hidden="true">
        {shown.map((n, i) => (
          <span
            key={`${n}-${i}`}
            className="tempo-avatar-circle"
            style={{ background: avatarPastelColour(n) }}
          >
            {(n.trim()[0] ?? "?").toUpperCase()}
          </span>
        ))}
      </span>
      {suffixText && <span style={{ fontSize: 12, fontWeight: 600 }}>{suffixText}</span>}
    </span>
  );
}

export function ScallopedBadge({
  size = 40,
  fill = "var(--md-sys-color-tertiary-container, #dfd0ff)",
  color = "var(--md-sys-color-on-tertiary-container, #1d1033)",
  lobes = 9,
  children,
}: {
  size?: number;
  fill?: string;
  color?: string;
  lobes?: 6 | 9;
  children?: ReactNode;
}) {
  const path = lobes === 6 ? SCALLOP_6_PATH : SCALLOP_9_PATH;
  return (
    <span
      className="tempo-scallop-wrap"
      style={{
        position: "relative",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: size,
        height: size,
        color,
        flexShrink: 0,
      }}
    >
      <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true" style={{ display: "block" }}>
        <path d={path} fill={fill} />
      </svg>
      <span
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontWeight: 700,
          fontSize: Math.round(size * 0.4),
          lineHeight: 1,
        }}
      >
        {children}
      </span>
    </span>
  );
}

export function SpinningShapeBadge({
  size = 56,
  fill = "var(--md-sys-color-on-primary-container)",
  color = "var(--md-sys-color-primary-container)",
  children,
}: {
  size?: number;
  fill?: string;
  color?: string;
  children?: ReactNode;
}) {
  return (
    <span
      className="tempo-spin-slow"
      style={{
        position: "relative",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: size,
        height: size,
        color,
        flexShrink: 0,
      }}
    >
      <svg className="tempo-spin-bg" width={size} height={size} viewBox="0 0 40 40" aria-hidden="true" style={{ display: "block" }}>
        <path d={SCALLOP_9_PATH} fill={fill} />
      </svg>
      <span
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {children}
      </span>
    </span>
  );
}

function buildWavyCircularPaths(
  size: number,
  stroke: number,
  clamped: number,
  amplitude?: number,
  wavelength?: number,
  phase = 0,
): { activePath: string | null; trackPath: string | null; fullTrack: boolean; baseRadius: number } {
  const center = size / 2;
  const amp = Math.max(1.2, Math.min(stroke * 0.58, amplitude ?? size * 0.036));
  const waveLen = Math.max(stroke * 2.8, wavelength ?? size * 0.24);
  const baseRadius = Math.max(8, center - stroke / 2 - amp - 1);
  const sweepDeg = 360 * clamped;
  const gapDeg = Math.max(5, Math.min(24, ((stroke + 3.5) / baseRadius) * (180 / Math.PI)));

  let activePath: string | null = null;
  if (sweepDeg > 1) {
    const steps = Math.max(24, Math.round(sweepDeg * 1.1));
    const parts: string[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const angleRad = ((-90 + sweepDeg * t) * Math.PI) / 180;
      const arcLen = ((sweepDeg * t * Math.PI) / 180) * baseRadius;
      const edgeNorm = Math.min(1, t / 0.14, (1 - t) / 0.14);
      const edgeTaper = edgeNorm * edgeNorm * (3 - 2 * edgeNorm);
      const r = baseRadius + amp * edgeTaper * Math.sin((arcLen * 2 * Math.PI) / waveLen + phase);
      const x = center + r * Math.cos(angleRad);
      const y = center + r * Math.sin(angleRad);
      parts.push(`${i === 0 ? "M" : "L"}${x.toFixed(2)} ${y.toFixed(2)}`);
    }
    activePath = parts.join(" ");
  }

  let trackPath: string | null = null;
  let fullTrack = false;
  if (clamped <= 0.005) {
    fullTrack = true;
  } else if (clamped < 0.97) {
    const trackStartDeg = -90 + sweepDeg + gapDeg;
    const trackSweepDeg = Math.max(0, 360 - (sweepDeg + gapDeg * 2));
    if (trackSweepDeg > 2) {
      const startRad = (trackStartDeg * Math.PI) / 180;
      const endRad = ((trackStartDeg + trackSweepDeg) * Math.PI) / 180;
      const sx = center + baseRadius * Math.cos(startRad);
      const sy = center + baseRadius * Math.sin(startRad);
      const ex = center + baseRadius * Math.cos(endRad);
      const ey = center + baseRadius * Math.sin(endRad);
      const largeArc = trackSweepDeg > 180 ? 1 : 0;
      trackPath = `M${sx.toFixed(2)} ${sy.toFixed(2)} A${baseRadius.toFixed(2)} ${baseRadius.toFixed(2)} 0 ${largeArc} 1 ${ex.toFixed(2)} ${ey.toFixed(2)}`;
    }
  }

  return { activePath, trackPath, fullTrack, baseRadius };
}

export function CircularProgressRing({
  progress,
  size = 64,
  stroke = 4.5,
  amplitude,
  wavelength,
  phase = 0,
  children,
}: {
  progress: number;
  size?: number;
  stroke?: number;
  amplitude?: number;
  wavelength?: number;
  phase?: number;
  children?: ReactNode;
}) {
  const clamped = Math.max(0, Math.min(1, progress));
  const { activePath, trackPath, fullTrack, baseRadius } = buildWavyCircularPaths(
    size,
    stroke,
    clamped,
    amplitude,
    wavelength,
    phase,
  );
  return (
    <span
      style={{
        position: "relative",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: size,
        height: size,
        flexShrink: 0,
      }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        {fullTrack ? (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={baseRadius}
            fill="none"
            stroke="currentColor"
            strokeOpacity={0.22}
            strokeWidth={stroke}
          />
        ) : trackPath ? (
          <path
            d={trackPath}
            fill="none"
            stroke="currentColor"
            strokeOpacity={0.22}
            strokeWidth={stroke}
            strokeLinecap="round"
          />
        ) : null}
        {activePath && (
          <path
            d={activePath}
            fill="none"
            stroke="currentColor"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
      </svg>
      <span
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {children}
      </span>
    </span>
  );
}

export function KeyIcon({ size = 18 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="7.5" cy="15.5" r="4.5" />
      <path d="m21 2-9.6 9.6M15.5 7.5l3 3M18 5l2.5 2.5" />
    </svg>
  );
}

export function PaletteIcon({ size = 18 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3a9 9 0 0 0 0 18 1.8 1.8 0 0 0 1.8-1.8c0-.46-.18-.89-.46-1.22-.27-.32-.44-.74-.44-1.2a1.8 1.8 0 0 1 1.8-1.8H17a4 4 0 0 0 4-4c0-4.97-4.03-9-9-9Z" />
      <circle cx="7.5" cy="10.5" r="1" fill="currentColor" />
      <circle cx="10.5" cy="7.5" r="1" fill="currentColor" />
      <circle cx="15.5" cy="8.5" r="1" fill="currentColor" />
    </svg>
  );
}

export function CloudDoneIcon({ size = 20 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6.5 19a4.5 4.5 0 0 1-.4-9 6 6 0 0 1 11.6-1.5A4 4 0 0 1 18.5 19Z" />
      <path d="m9.5 13.5 2 2 4-4" />
    </svg>
  );
}

export function CloudOffIcon({ size = 20 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M22.61 16.95A5 5 0 0 0 18 10h-1.26a8 8 0 0 0-7.05-6M5 5a8 8 0 0 0 4 15h9a5 5 0 0 0 1.7-.3M2 2l20 20" />
    </svg>
  );
}

export function TrophyIcon({ size = 18 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
      <path d="M4 22h16M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
      <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
    </svg>
  );
}

export function ClockIcon({ size = 16 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

export function HourglassIcon({ size = 16 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 3h12M6 21h12M7 3v4.5a5 5 0 0 0 5 5 5 5 0 0 0 5-5V3M7 21v-4.5a5 5 0 0 1 5-5 5 5 0 0 1 5 5V21" />
    </svg>
  );
}

export function EyeIcon({ size = 18 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

export function DevicesIcon({ size = 18 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 17V7a2 2 0 0 1 2-2h12" />
      <path d="M2 17h11" />
      <rect x="15" y="9" width="7" height="11" rx="1.5" />
      <path d="M18.5 17.2h.01" />
    </svg>
  );
}

export function ShieldIcon({ size = 18 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3 5 6v6c0 4.5 3 7.7 7 9 4-1.3 7-4.5 7-9V6l-7-3Z" />
      <path d="m9.5 12 1.8 1.8 3.5-3.6" />
    </svg>
  );
}

export function NewReleasesIcon({ size = 18 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 2.8 14.3 5l3.2-.3.9 3.1 2.8 1.6-1.2 3 1.2 3-2.8 1.6-.9 3.1-3.2-.3L12 21.2 9.7 19l-3.2.3-.9-3.1-2.8-1.6 1.2-3-1.2-3 2.8-1.6.9-3.1 3.2.3L12 2.8Z" />
      <path d="M12 8v4.5M12 15.8h.01" />
    </svg>
  );
}

export function ShareIcon({ size = 18 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="18" cy="5" r="2.6" />
      <circle cx="6" cy="12" r="2.6" />
      <circle cx="18" cy="19" r="2.6" />
      <path d="m8.3 13.3 7.4 4.3M15.7 6.4 8.3 10.7" />
    </svg>
  );
}

export function DownloadIcon({ size = 18 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3.5v11.5M7.5 11.5 12 16l4.5-4.5M4.5 19.5h15" />
    </svg>
  );
}

export function InstallAppIcon({ size = 18 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 4v10" />
      <path d="m8.5 10.5 3.5 3.5 3.5-3.5" />
      <path d="M5 17.5v1a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-1" />
    </svg>
  );
}
