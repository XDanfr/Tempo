import { useEffect, useMemo, useRef, useState } from "react";
import { ACHIEVEMENT_UNLOCKED_EVENT, ACHIEVEMENT_XP, ACHIEVEMENTS, AchievementId, achievementBonusXp } from "../core/achievements";
import { Progress } from "../core/schedule";
import { hexToArgb, subjectForeground } from "../design/theme";
import { localizedAchievementTitle, useI18n } from "../i18n";
import { avatarPastelColour, ScallopedBadge, TrophyIcon } from "./Icons";

/** Mirrors Android's `Celebration`: achievement unlocks, level-ups and check-in XP gains. */
type Celebration =
  | { kind: "unlocked"; id: AchievementId; xpAfter: number | null }
  | { kind: "level"; level: number }
  | { kind: "xp"; from: number; to: number };

function levelOf(total: number): { level: number; into: number; goal: number } {
  let level = 1;
  let remaining = Math.max(0, total);
  while (remaining >= Progress.levelGoal(level)) {
    remaining -= Progress.levelGoal(level);
    level++;
  }
  return { level, into: remaining, goal: Progress.levelGoal(level) };
}

/** XP bar that fills from `from` to `to`, counting down what's left to the next level. */
function XpFill({ from, to }: { from: number; to: number }) {
  const { t } = useI18n();
  const target = levelOf(to);
  const start = levelOf(from).level === target.level ? levelOf(from).into : 0;
  const [fill, setFill] = useState(start / target.goal);
  useEffect(() => {
    const t0 = performance.now() + 150;
    const a = start / target.goal;
    const b = target.into / target.goal;
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, Math.max(0, (now - t0) / 900));
      setFill(a + (b - a) * p * p);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [from, to, start, target.goal, target.into]);
  const left = target.goal - Math.round(fill * target.goal);
  return (
    <div className="tempo-xp-fill">
      <div className="tempo-xp-fill-row">
        <strong>{t("wy_xp_gained", { xp: to - from })}</strong>
        <span>{t("profile_level", { level: target.level })}</span>
      </div>
      <svg className="tempo-xp-wave" viewBox="0 0 240 12" preserveAspectRatio="none" aria-hidden="true">
        <line x1="6" y1="6" x2="234" y2="6" className="track" />
        <path
          className="bar"
          d={Array.from({ length: 6 }, (_, i) => `${i === 0 ? "M6 6" : ""} q9.5 -3.6 19 0 t19 0`).join(" ")}
          pathLength={1}
          strokeDasharray={`${fill} 1`}
        />
        {fill < 0.96 && <circle cx="234" cy="6" r="1.8" fill="var(--md-sys-color-on-primary-container)" />}
      </svg>
      <small>
        {t("wy_xp_to_next_level", { left, level: target.level + 1 })}
      </small>
    </div>
  );
}

const CONFETTI_COLOURS = [
  "var(--md-sys-color-primary)",
  "var(--md-sys-color-secondary)",
  "var(--md-sys-color-tertiary)",
  "var(--md-sys-color-inverse-primary)",
  "var(--md-sys-color-tertiary-container)",
  "var(--md-sys-color-secondary-container)",
];
const CONFETTI_SHAPES = ["50%", "30%", "12px 2px", "2px", "50% 0", "40% 10%"];

function FallingConfetti({ count = 28, duration = 2600 }: { count?: number; duration?: number }) {
  const pieces = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        left: Math.random() * 100,
        delay: Math.random() * (duration / 2),
        fall: duration * (0.55 + Math.random() * 0.45),
        size: 6 + Math.random() * 6,
        spin: (Math.random() - 0.5) * 720,
        colour: CONFETTI_COLOURS[i % CONFETTI_COLOURS.length],
        radius: CONFETTI_SHAPES[i % CONFETTI_SHAPES.length],
      })),
    [count, duration],
  );
  if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return null;
  return (
    <span className="tempo-confetti" aria-hidden="true">
      {pieces.map((p, i) => (
        <i
          key={i}
          style={{
            left: `${p.left}%`,
            width: p.size,
            height: p.size,
            background: p.colour,
            borderRadius: p.radius,
            animationDelay: `${p.delay}ms`,
            animationDuration: `${p.fall}ms`,
            ["--spin" as string]: `${p.spin}deg`,
          }}
        />
      ))}
    </span>
  );
}

function UnlockedCard({ item }: { item: Extract<Celebration, { kind: "unlocked" }> }) {
  const { t } = useI18n();
  const def = ACHIEVEMENTS.find((a) => a.id === item.id);
  const [showXp, setShowXp] = useState(false);
  useEffect(() => {
    if (item.xpAfter == null) return;
    const t = window.setTimeout(() => setShowXp(true), 2000);
    return () => window.clearTimeout(t);
  }, [item]);
  return (
    <div className="tempo-celebration tempo-celebration-unlocked">
      <FallingConfetti />
      {showXp && item.xpAfter != null ? (
        <div className="tempo-celebration-fade" style={{ width: 260 }}>
          <XpFill from={item.xpAfter - ACHIEVEMENT_XP} to={item.xpAfter} />
        </div>
      ) : (
        <div className="tempo-celebration-row tempo-celebration-fade">
          {(() => {
            const fill = avatarPastelColour(def?.title ?? item.id);
            return (
              <ScallopedBadge size={44} fill={fill} color={subjectForeground(hexToArgb(fill))}>
                <TrophyIcon size={20} />
              </ScallopedBadge>
            );
          })()}
          <div>
            <div className="tempo-celebration-label">
              {item.xpAfter != null ? t("wy_achievement_unlocked_xp", { xp: ACHIEVEMENT_XP }) : t("wy_achievement_unlocked")}
            </div>
            <div className="tempo-celebration-title">{def ? localizedAchievementTitle(def.id) : t("wy_achievement_fallback")}</div>
          </div>
        </div>
      )}
    </div>
  );
}

interface CelebrationHostProps {
  /** Off when progress is OFF, achievements are hidden, or a friend's timetable is active. */
  celebrate: boolean;
  /** Check-in XP (without achievement bonus), or null when XP is off. */
  checkInXp: number | null;
  level: number | null;
  scope: string;
}

/**
 * Rounded notice that drops in from the top when an achievement unlocks, you level up,
 * or check-in XP fills, one at a time. Swipe it up to dismiss early.
 */
export function CelebrationHost({ celebrate, checkInXp, level, scope }: CelebrationHostProps) {
  const { t } = useI18n();
  const [queue, setQueue] = useState<Celebration[]>([]);
  const [visible, setVisible] = useState(false);
  const [drag, setDrag] = useState(0);
  const dismissRef = useRef<() => void>(() => {});
  const lastXp = useRef<{ scope: string; xp: number | null }>({ scope, xp: null });
  const lastLevel = useRef<{ scope: string; level: number | null }>({ scope, level: null });
  const celebrateRef = useRef(celebrate);
  celebrateRef.current = celebrate;
  const xpRef = useRef(checkInXp);
  xpRef.current = checkInXp;

  useEffect(() => {
    const prev = lastXp.current;
    if (prev.scope === scope && checkInXp != null && prev.xp != null && checkInXp > prev.xp && celebrate) {
      const bonus = achievementBonusXp();
      setQueue((q) => [...q, { kind: "xp", from: prev.xp! + bonus, to: checkInXp + bonus }]);
    }
    lastXp.current = { scope, xp: checkInXp };
  }, [checkInXp, scope, celebrate]);

  useEffect(() => {
    const prev = lastLevel.current;
    if (prev.scope === scope && level != null && prev.level != null && level > prev.level && celebrate) {
      setQueue((q) => [...q, { kind: "level", level }]);
    }
    lastLevel.current = { scope, level };
  }, [level, scope, celebrate]);

  useEffect(() => {
    const onUnlock = (e: Event) => {
      if (!celebrateRef.current) return;
      const ids = (e as CustomEvent<AchievementId[]>).detail ?? [];
      const xp = xpRef.current;
      const base = xp != null ? xp + achievementBonusXp() - ids.length * ACHIEVEMENT_XP : null;
      setQueue((q) => [
        ...q,
        ...ids.map((id, i) => ({ kind: "unlocked" as const, id, xpAfter: base != null ? base + (i + 1) * ACHIEVEMENT_XP : null })),
      ]);
    };
    window.addEventListener(ACHIEVEMENT_UNLOCKED_EVENT, onUnlock);
    return () => window.removeEventListener(ACHIEVEMENT_UNLOCKED_EVENT, onUnlock);
  }, []);

  const current = queue[0] ?? null;

  useEffect(() => {
    if (!current) return;
    let cancelled = false;
    const timers: number[] = [];
    const hide = () => {
      if (cancelled) return;
      cancelled = true;
      timers.forEach((t) => window.clearTimeout(t));
      setVisible(false);
      timers.push(
        window.setTimeout(() => {
          setDrag(0);
          setQueue((q) => q.slice(1));
        }, 450),
      );
    };
    dismissRef.current = hide;
    timers.push(
      window.setTimeout(() => {
        setVisible(true);
        navigator.vibrate?.(current.kind === "xp" ? 12 : [18, 60, 18]);
      }, 400),
    );
    const hold = current.kind === "level" ? 5600 : current.kind === "xp" ? 2600 : 4600;
    timers.push(window.setTimeout(hide, 400 + hold));
    return () => {
      cancelled = true;
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, [current]);

  const startY = useRef<number | null>(null);
  if (!current) return null;

  return (
    <div className="tempo-celebration-host" aria-live="polite">
      <div
        className={`tempo-celebration-slot${visible ? " is-visible" : ""}`}
        style={drag ? { transform: `translateY(${drag}px)`, opacity: 1 - Math.min(0.6, -drag / 400), transition: "none" } : undefined}
        onPointerDown={(e) => {
          startY.current = e.clientY;
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (startY.current == null) return;
          setDrag(Math.min(0, e.clientY - startY.current));
        }}
        onPointerUp={() => {
          startY.current = null;
          if (drag < -60) dismissRef.current();
          else setDrag(0);
        }}
        onPointerCancel={() => {
          startY.current = null;
          setDrag(0);
        }}
        onClick={() => dismissRef.current()}
        role="status"
      >
        {current.kind === "xp" && (
          <div className="tempo-celebration tempo-celebration-xp">
            <XpFill from={current.from} to={current.to} />
          </div>
        )}
        {current.kind === "unlocked" && <UnlockedCard key={`${current.id}`} item={current} />}
        {current.kind === "level" && (
          <div className="tempo-celebration tempo-celebration-level">
            <FallingConfetti count={80} duration={3400} />
            <div className="tempo-level-badge">
              <ScallopedBadge size={88} fill="var(--md-sys-color-tertiary)" color="var(--md-sys-color-on-tertiary)">
                <span />
              </ScallopedBadge>
              <span className="tempo-level-number">{current.level}</span>
            </div>
            <div className="tempo-celebration-level-title">{t("wy_level_up")}</div>
            <div style={{ fontSize: 14 }}>{t("wy_level_reached", { level: current.level })}</div>
          </div>
        )}
      </div>
    </div>
  );
}
