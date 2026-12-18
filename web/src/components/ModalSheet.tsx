import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CloseIcon } from "./Icons";
import {
  acquireScrollLock,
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
