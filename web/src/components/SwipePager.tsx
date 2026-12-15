import { CSSProperties, PointerEvent, ReactNode, useCallback, useEffect, useRef, useState } from "react";

export interface SwipePagerProps {
  /** Stable key for the current page (e.g. selectedDate or mondayIso). */
  pageKey: string;
  /** Renders previous (-1), current (0), and next (+1) panes side by side. */
  renderPage: (offset: -1 | 0 | 1) => ReactNode;
  /** Called when a horizontal swipe crosses the snap threshold. */
  onStep: (delta: -1 | 1) => void;
  className?: string;
  style?: CSSProperties;
  ariaLabel?: string;
}

const LOCK_THRESHOLD_PX = 8;
const VELOCITY_THRESHOLD_PX_MS = 0.35;
const MIN_FLING_DISTANCE_PX = 24;
const SETTLE_DURATION_MS = 240;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Reusable pointer-driven horizontal pager rendering previous, current, and next panes
 * side by side. Preserves vertical page scrolling via `touch-action: pan-y` and only
 * locks horizontal dragging when horizontal movement exceeds vertical movement.
 */
export function SwipePager({
  pageKey,
  renderPage,
  onStep,
  className,
  style,
  ariaLabel,
}: SwipePagerProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [dragX, setDragX] = useState(0);
  const [animating, setAnimating] = useState(false);
  const [showAdjacent, setShowAdjacent] = useState(false);

  const gestureRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    lastX: number;
    lastTime: number;
    velocityX: number;
    axis: "none" | "horizontal" | "vertical";
  }>({
    active: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastTime: 0,
    velocityX: 0,
    axis: "none",
  });

  const settleTimerRef = useRef<number | null>(null);
  const pendingDeltaRef = useRef<-1 | 0 | 1>(0);
  const suppressClickRef = useRef(false);
  const suppressClickTimerRef = useRef<number | null>(null);

  const clearSettleTimer = useCallback(() => {
    if (settleTimerRef.current !== null) {
      window.clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
  }, []);

  const resetInstant = useCallback(() => {
    clearSettleTimer();
    pendingDeltaRef.current = 0;
    setAnimating(false);
    setDragX(0);
    setShowAdjacent(false);
  }, [clearSettleTimer]);

  // Reset transient offset whenever the controlled pageKey changes externally.
  useEffect(() => {
    resetInstant();
  }, [pageKey, resetInstant]);

  useEffect(() => {
    return () => {
      clearSettleTimer();
      if (suppressClickTimerRef.current !== null) {
        window.clearTimeout(suppressClickTimerRef.current);
      }
    };
  }, [clearSettleTimer]);

  const finishSettle = useCallback(() => {
    clearSettleTimer();
    const delta = pendingDeltaRef.current;
    pendingDeltaRef.current = 0;
    setAnimating(false);
    setDragX(0);
    setShowAdjacent(false);
    if (delta !== 0) {
      onStep(delta);
    }
  }, [clearSettleTimer, onStep]);

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

    // If a previous settle animation was still finishing, commit it immediately.
    if (animating) {
      finishSettle();
    }

    const now = performance.now();
    gestureRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastTime: now,
      velocityX: 0,
      axis: "none",
    };
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    if (!g.active || e.pointerId !== g.pointerId) return;

    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;

    if (g.axis === "none") {
      if (Math.abs(dx) < LOCK_THRESHOLD_PX && Math.abs(dy) < LOCK_THRESHOLD_PX) return;
      if (Math.abs(dx) > Math.abs(dy)) {
        g.axis = "horizontal";
        setShowAdjacent(true);
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Synthetic events in tests may not have an active pointer id
        }
      } else {
        g.axis = "vertical";
        return;
      }
    }

    if (g.axis !== "horizontal") return;

    const now = performance.now();
    const dt = Math.max(1, now - g.lastTime);
    const instantVelocity = (e.clientX - g.lastX) / dt;
    // Exponential smoothing keeps velocity stable against noisy single-frame deltas
    g.velocityX = g.velocityX * 0.4 + instantVelocity * 0.6;
    g.lastX = e.clientX;
    g.lastTime = now;

    const width = Math.max(1, viewportRef.current?.clientWidth || 320);
    const clamped = Math.max(-width, Math.min(width, dx));
    setAnimating(false);
    setDragX(clamped);
  };

  const endGesture = (e: PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const g = gestureRef.current;
    if (!g.active || e.pointerId !== g.pointerId) return;
    g.active = false;

    const wasHorizontal = g.axis === "horizontal";
    g.axis = "none";

    if (!wasHorizontal) return;

    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }

    // Prevent trailing click on child buttons/blocks after a horizontal swipe
    suppressClickRef.current = true;
    if (suppressClickTimerRef.current !== null) {
      window.clearTimeout(suppressClickTimerRef.current);
    }
    suppressClickTimerRef.current = window.setTimeout(() => {
      suppressClickRef.current = false;
      suppressClickTimerRef.current = null;
    }, 80);

    const width = Math.max(1, viewportRef.current?.clientWidth || 320);
    const dx = cancelled ? 0 : e.clientX - g.startX;
    const distanceThreshold = Math.min(80, width * 0.22);
    const fastFling =
      Math.abs(g.velocityX) >= VELOCITY_THRESHOLD_PX_MS &&
      Math.abs(dx) >= MIN_FLING_DISTANCE_PX &&
      Math.sign(g.velocityX) === Math.sign(dx);

    let delta: -1 | 0 | 1 = 0;
    if (!cancelled && (Math.abs(dx) >= distanceThreshold || fastFling)) {
      delta = dx < 0 ? 1 : -1;
    }

    if (prefersReducedMotion()) {
      resetInstant();
      if (delta !== 0) {
        onStep(delta);
      }
      return;
    }

    pendingDeltaRef.current = delta;
    setAnimating(true);
    setDragX(delta === 1 ? -width : delta === -1 ? width : 0);

    clearSettleTimer();
    settleTimerRef.current = window.setTimeout(finishSettle, SETTLE_DURATION_MS + 20);
  };

  const handleClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      e.preventDefault();
      e.stopPropagation();
    }
  };

  return (
    <div
      ref={viewportRef}
      className={`tempo-swipe-pager ${className ?? ""}`.trim()}
      style={style}
      aria-label={ariaLabel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => endGesture(e, false)}
      onPointerCancel={(e) => endGesture(e, true)}
      onClickCapture={handleClickCapture}
    >
      <div
        className={`tempo-swipe-track ${animating ? "is-animating" : ""}`}
        style={{
          transform: dragX !== 0 ? `translate3d(${dragX}px, 0, 0)` : undefined,
        }}
        onTransitionEnd={(e) => {
          if (e.target === e.currentTarget && animating) {
            finishSettle();
          }
        }}
      >
        {showAdjacent && (
          <div className="tempo-swipe-pane is-prev" aria-hidden="true">
            {renderPage(-1)}
          </div>
        )}
        <div className="tempo-swipe-pane is-current">{renderPage(0)}</div>
        {showAdjacent && (
          <div className="tempo-swipe-pane is-next" aria-hidden="true">
            {renderPage(1)}
          </div>
        )}
      </div>
    </div>
  );
}
