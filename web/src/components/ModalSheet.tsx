import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CloseIcon } from "./Icons";
import {
  acquireScrollLock,
  isTopModal,
  registerEscapeHandler,
  releaseScrollLock,
  unregisterEscapeHandler,
} from "./modalStack";

interface ModalSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  footer?: React.ReactNode;
  maxWidth?: number;
  children: React.ReactNode;
}

const EXIT_DURATION_MS = 210;

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "area[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "iframe",
  "object",
  "embed",
  "[contenteditable]:not([contenteditable='false'])",
  "[tabindex]:not([tabindex='-1'])",
].join(", ");

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter((el) => {
    if (el.hasAttribute("disabled")) return false;
    if (el.getAttribute("aria-hidden") === "true") return false;
    if (el.closest("[inert], [hidden], [aria-hidden='true']")) return false;
    const style = window.getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden") return false;
    return true;
  });
}

export function ModalSheet({
  open,
  onClose,
  title,
  subtitle,
  footer,
  maxWidth = 540,
  children,
}: ModalSheetProps) {
  const [rendered, setRendered] = useState(open);
  const [closing, setClosing] = useState(false);
  const [dragY, setDragY] = useState(0);
  const [dragging, setDragging] = useState(false);
  const dragStartY = useRef<number | null>(null);
  const dragStartTime = useRef<number>(0);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const preRenderActiveRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);
  if (open && !wasOpenRef.current && typeof document !== "undefined") {
    preRenderActiveRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }
  const modalIdRef = useRef<symbol | null>(null);
  if (modalIdRef.current === null) {
    modalIdRef.current = Symbol("ModalSheet");
  }
  const onCloseRef = useRef(onClose);
  useLayoutEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (open) {
      setRendered(true);
      setClosing(false);
      setDragY(0);
      setDragging(false);
      return;
    }
    if (!rendered) return;
    setClosing(true);
    const timer = window.setTimeout(() => {
      setRendered(false);
      setClosing(false);
      setDragY(0);
    }, EXIT_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [open, rendered]);

  useEffect(() => {
    if (!rendered) return;
    const id = modalIdRef.current!;
    acquireScrollLock(id);
    return () => {
      releaseScrollLock(id);
    };
  }, [rendered]);

  useEffect(() => {
    if (!open) return;
    const id = modalIdRef.current!;
    registerEscapeHandler(id, () => onCloseRef.current());
    return () => {
      unregisterEscapeHandler(id);
    };
  }, [open]);

  // Capture trigger focus on open and restore it on close/unmount
  useEffect(() => {
    wasOpenRef.current = open;
    if (!open) return;
    const container = sheetRef.current;
    const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const candidate =
      active && (!container || !container.contains(active))
        ? active
        : preRenderActiveRef.current;
    previousFocusRef.current =
      candidate && (!container || !container.contains(candidate)) ? candidate : null;

    return () => {
      wasOpenRef.current = false;
      const prev = previousFocusRef.current;
      previousFocusRef.current = null;
      preRenderActiveRef.current = null;
      if (prev && prev.isConnected && typeof prev.focus === "function") {
        prev.focus();
      }
    };
  }, [open]);

  // Move focus into the dialog and trap Tab / Shift+Tab inside the topmost modal
  useEffect(() => {
    if (!open || !rendered) return;
    const container = sheetRef.current;
    if (!container) return;
    const id = modalIdRef.current!;

    if (!container.contains(document.activeElement)) {
      const focusables = getFocusableElements(container);
      if (focusables.length > 0) {
        focusables[0].focus();
      } else {
        container.focus();
      }
    }

    const handleTabKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      if (!isTopModal(id)) return;
      const currentContainer = sheetRef.current;
      if (!currentContainer) return;
      const focusables = getFocusableElements(currentContainer);
      if (focusables.length === 0) {
        e.preventDefault();
        currentContainer.focus();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (e.shiftKey) {
        if (!active || active === first || active === currentContainer || !currentContainer.contains(active)) {
          e.preventDefault();
          last.focus();
        }
      } else if (!active || active === last || !currentContainer.contains(active)) {
        e.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", handleTabKeyDown);
    return () => {
      window.removeEventListener("keydown", handleTabKeyDown);
    };
  }, [open, rendered]);

  if (!rendered) return null;

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    dragStartY.current = e.touches[0].clientY;
    dragStartTime.current = performance.now();
    setDragging(true);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (dragStartY.current === null || e.touches.length !== 1) return;
    const delta = e.touches[0].clientY - dragStartY.current;
    setDragY(delta > 0 ? delta : 0);
  };

  const handleTouchEnd = () => {
    if (dragStartY.current === null) return;
    const elapsed = Math.max(1, performance.now() - dragStartTime.current);
    const velocity = dragY / elapsed;
    const shouldClose = dragY > 90 || (dragY > 28 && velocity > 0.55);
    dragStartY.current = null;
    setDragging(false);
    if (shouldClose) {
      setDragY(0);
      onClose();
    } else {
      setDragY(0);
    }
  };

  const sheetStyle: React.CSSProperties = {
    maxWidth,
    ...(dragY > 0
      ? {
          transform: `translateY(${dragY}px)`,
          transition: dragging ? "none" : "transform 240ms cubic-bezier(0.22, 1.28, 0.36, 1)",
          animation: "none",
        }
      : dragging
        ? { transition: "none" }
        : {}),
  };

  return (
    <div
      className="tempo-modal-backdrop"
      data-state={closing ? "closing" : "open"}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={sheetRef}
        tabIndex={-1}
        className="tempo-modal-sheet"
        data-state={closing ? "closing" : "open"}
        style={sheetStyle}
      >
        <div
          className="tempo-sheet-drag-zone"
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={handleTouchEnd}
        >
          <div className="tempo-sheet-handle" aria-hidden="true" />
          <header className="tempo-sheet-header">
            <div>
              <h2 className="tempo-sheet-title">{title}</h2>
              {subtitle && <p className="tempo-sheet-subtitle">{subtitle}</p>}
            </div>
            <button
              type="button"
              className="tempo-icon-pill tempo-pressable"
              onClick={onClose}
              aria-label="Close"
            >
              <CloseIcon size={18} />
            </button>
          </header>
        </div>
        <div className="tempo-sheet-body">{children}</div>
        {footer && <footer className="tempo-sheet-footer">{footer}</footer>}
      </div>
    </div>
  );
}
