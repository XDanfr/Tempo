export type CrossTabEvent =
  | { type: "collection-updated"; senderId: string }
  | { type: "sync-completed"; senderId: string; accountId?: string; lastSyncedAt?: number }
  | { type: "signed-out"; senderId: string };

export type CrossTabEventPayload =
  | { type: "collection-updated" }
  | { type: "sync-completed"; accountId?: string; lastSyncedAt?: number }
  | { type: "signed-out" };

export const CROSS_TAB_CHANNEL_NAME = "tempo-sync";

const TAB_ID =
  typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `tab-${Math.random().toString(36).slice(2)}-${Date.now()}`;

const fallbackLocks = new Map<string, Promise<unknown>>();
const listeners = new Set<(event: CrossTabEvent) => void>();
let channel: BroadcastChannel | null = null;

function isValidEvent(data: unknown): data is CrossTabEvent {
  if (!data || typeof data !== "object") return false;
  const candidate = data as { type?: unknown; senderId?: unknown };
  if (typeof candidate.senderId !== "string") return false;
  return (
    candidate.type === "collection-updated" ||
    candidate.type === "sync-completed" ||
    candidate.type === "signed-out"
  );
}

function ensureChannel(): BroadcastChannel | null {
  if (channel) return channel;
  if (typeof BroadcastChannel !== "function") return null;
  try {
    const ch = new BroadcastChannel(CROSS_TAB_CHANNEL_NAME);
    // Avoid keeping Node.js test workers alive solely because of an open channel.
    (ch as unknown as { unref?: () => void }).unref?.();
    ch.onmessage = (ev: MessageEvent) => {
      if (!isValidEvent(ev.data)) return;
      if (ev.data.senderId === TAB_ID) return;
      for (const listener of listeners) {
        try {
          listener(ev.data);
        } catch {
          // isolate subscriber failures
        }
      }
    };
    channel = ch;
    return ch;
  } catch {
    return null;
  }
}

export function withCrossTabLock<T>(name: string, fn: () => Promise<T>): Promise<T> {
  if (typeof navigator !== "undefined" && typeof navigator.locks?.request === "function") {
    return navigator.locks.request(name, () => fn()) as Promise<T>;
  }
  const previous = fallbackLocks.get(name) ?? Promise.resolve();
  const run = previous.then(() => fn());
  const tail = run.catch(() => undefined);
  fallbackLocks.set(name, tail);
  void tail.finally(() => {
    if (fallbackLocks.get(name) === tail) {
      fallbackLocks.delete(name);
    }
  });
  return run;
}

export function broadcastCrossTabEvent(payload: CrossTabEventPayload): void {
  const ch = ensureChannel();
  if (!ch) return;
  try {
    ch.postMessage({ ...payload, senderId: TAB_ID });
  } catch {
    // ignore closed or unavailable channel errors
  }
}

export function onCrossTabEvent(listener: (event: CrossTabEvent) => void): () => void {
  listeners.add(listener);
  ensureChannel();
  return () => {
    listeners.delete(listener);
  };
}

export function ensureCrossTabChannel(): void {
  if (listeners.size > 0) {
    ensureChannel();
  }
}

export function resetCrossTabForTests(): void {
  fallbackLocks.clear();
  if (channel) {
    try {
      channel.close();
    } catch {
      // ignore close errors
    }
    channel = null;
  }
}
