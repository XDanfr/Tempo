import { afterEach, describe, expect, it, vi } from "vitest";
import {
  broadcastCrossTabEvent,
  CROSS_TAB_CHANNEL_NAME,
  onCrossTabEvent,
  resetCrossTabForTests,
  withCrossTabLock,
} from "../crossTab";

describe("storage/crossTab", () => {
  const originalLocks = (navigator as unknown as { locks?: LockManager }).locks;

  afterEach(() => {
    Object.defineProperty(navigator, "locks", {
      configurable: true,
      value: originalLocks,
    });
    resetCrossTabForTests();
  });

  it("uses navigator.locks.request when Web Locks API is available", async () => {
    const request = vi.fn(async (_name: string, callback: () => Promise<unknown>) => callback());
    Object.defineProperty(navigator, "locks", {
      configurable: true,
      value: { request },
    });

    const result = await withCrossTabLock("tempo-test-lock", async () => "ok");
    expect(result).toBe("ok");
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith("tempo-test-lock", expect.any(Function));
  });

  it("falls back to a serialized in-memory lock queue when Web Locks API is unavailable", async () => {
    Object.defineProperty(navigator, "locks", {
      configurable: true,
      value: undefined,
    });

    const order: string[] = [];
    const p1 = withCrossTabLock("fallback-lock", async () => {
      order.push("start-1");
      await new Promise((r) => setTimeout(r, 15));
      order.push("end-1");
      return 1;
    });
    const p2 = withCrossTabLock("fallback-lock", async () => {
      order.push("start-2");
      order.push("end-2");
      return 2;
    });

    await expect(Promise.all([p1, p2])).resolves.toEqual([1, 2]);
    expect(order).toEqual(["start-1", "end-1", "start-2", "end-2"]);

    // Recovers after a rejected task
    await expect(
      withCrossTabLock("fallback-lock", async () => {
        throw new Error("lock boom");
      }),
    ).rejects.toThrow("lock boom");
    await expect(withCrossTabLock("fallback-lock", async () => "recovered")).resolves.toBe("recovered");
  });

  it("delivers peer BroadcastChannel messages and ignores self-originated events", async () => {
    const received: Array<{ type: string; senderId: string }> = [];
    const unsub = onCrossTabEvent((event) => received.push(event));

    // Peer tab broadcasts an event
    const peer = new BroadcastChannel(CROSS_TAB_CHANNEL_NAME);
    const peerReceived: unknown[] = [];
    peer.onmessage = (ev) => peerReceived.push(ev.data);

    try {
      peer.postMessage({ type: "collection-updated", senderId: "peer-tab-1" });
      broadcastCrossTabEvent({ type: "signed-out" });

      await vi.waitFor(() => {
        expect(received).toEqual([{ type: "collection-updated", senderId: "peer-tab-1" }]);
        expect(peerReceived).toEqual([
          expect.objectContaining({ type: "signed-out", senderId: expect.any(String) }),
        ]);
      });
    } finally {
      unsub();
      peer.close();
    }
  });
});
