interface EscapeEntry {
  id: symbol;
  onClose: () => void;
}

const scrollLockIds = new Set<symbol>();
let savedBodyOverflow: string | null = null;

const escapeStack: EscapeEntry[] = [];
let keydownListenerAttached = false;

function handleWindowKeyDown(event: KeyboardEvent): void {
  if (event.key !== "Escape") return;
  const top = escapeStack[escapeStack.length - 1];
  if (!top) return;
  top.onClose();
}

function attachKeydownListener(): void {
  if (keydownListenerAttached || typeof window === "undefined") return;
  window.addEventListener("keydown", handleWindowKeyDown);
  keydownListenerAttached = true;
}

function detachKeydownListener(): void {
  if (!keydownListenerAttached || typeof window === "undefined") return;
  window.removeEventListener("keydown", handleWindowKeyDown);
  keydownListenerAttached = false;
}

export function acquireScrollLock(id: symbol): void {
  if (scrollLockIds.has(id)) return;
  if (scrollLockIds.size === 0 && typeof document !== "undefined") {
    savedBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
  }
  scrollLockIds.add(id);
}

export function releaseScrollLock(id: symbol): void {
  if (!scrollLockIds.delete(id)) return;
  if (scrollLockIds.size === 0 && typeof document !== "undefined") {
    document.body.style.overflow = savedBodyOverflow ?? "";
    savedBodyOverflow = null;
  }
}

export function registerEscapeHandler(id: symbol, onClose: () => void): void {
  const existing = escapeStack.find((entry) => entry.id === id);
  if (existing) {
    existing.onClose = onClose;
  } else {
    escapeStack.push({ id, onClose });
  }
  attachKeydownListener();
}

export function unregisterEscapeHandler(id: symbol): void {
  const index = escapeStack.findIndex((entry) => entry.id === id);
  if (index === -1) return;
  escapeStack.splice(index, 1);
  if (escapeStack.length === 0) {
    detachKeydownListener();
  }
}

export function isTopModal(id: symbol): boolean {
  const top = escapeStack[escapeStack.length - 1];
  return top?.id === id;
}

export function resetModalStackForTests(): void {
  escapeStack.length = 0;
  detachKeydownListener();
  if (scrollLockIds.size > 0 && typeof document !== "undefined") {
    document.body.style.overflow = savedBodyOverflow ?? "";
  }
  scrollLockIds.clear();
  savedBodyOverflow = null;
}
