import { describe, expect, it } from "vitest";
import { bindJsdomStorage, createMemoryStorage, ensureJsdomWebStorage } from "../storageShim";

describe("storageShim", () => {
  it("binds globalThis.localStorage and sessionStorage to jsdom window storage", () => {
    ensureJsdomWebStorage();
    expect(globalThis.localStorage).toBe(window.localStorage);
    expect(globalThis.sessionStorage).toBe(window.sessionStorage);

    window.localStorage.setItem("k", "v");
    expect(localStorage.getItem("k")).toBe("v");
    localStorage.clear();
    expect(window.localStorage.getItem("k")).toBeNull();
  });

  it("overrides Node 26-style broken localStorage global without --localstorage-file", () => {
    class FakeJsdomStorage {}
    const jsdomStorage = Object.assign(new FakeJsdomStorage(), createMemoryStorage());
    const fakeWindow = {
      Storage: FakeJsdomStorage,
      localStorage: jsdomStorage,
    };
    const fakeGlobal: { localStorage?: unknown } = {};
    // Simulate Node 26 getter returning an object without Storage methods
    Object.defineProperty(fakeGlobal, "localStorage", {
      get: () => ({}),
      configurable: true,
    });

    const bound = bindJsdomStorage(fakeGlobal, fakeWindow, "localStorage");
    expect(bound).toBe(jsdomStorage);
    expect(fakeGlobal.localStorage).toBe(jsdomStorage);
    (fakeGlobal.localStorage as Storage).setItem("a", "1");
    expect(jsdomStorage.getItem("a")).toBe("1");
    (fakeGlobal.localStorage as Storage).clear();
    expect(jsdomStorage.length).toBe(0);
  });

  it("eliminates split-brain when globalThis has a separate Node storage instance", () => {
    class FakeJsdomStorage {}
    const jsdomStorage = Object.assign(new FakeJsdomStorage(), createMemoryStorage());
    const nodeStorage = createMemoryStorage();
    nodeStorage.setItem("stale", "from-node-sqlite");

    const fakeWindow = {
      Storage: FakeJsdomStorage,
      localStorage: jsdomStorage,
    };
    const fakeGlobal = {
      localStorage: nodeStorage,
    };

    bindJsdomStorage(fakeGlobal, fakeWindow, "localStorage");
    expect(fakeGlobal.localStorage).toBe(jsdomStorage);
    expect((fakeGlobal.localStorage as Storage).getItem("stale")).toBeNull();
  });

  it("falls back to an in-memory Storage when window.localStorage throws or is invalid", () => {
    const fakeWindow: { localStorage?: unknown } = {};
    Object.defineProperty(fakeWindow, "localStorage", {
      get() {
        throw new Error("SecurityError: opaque origin");
      },
      configurable: true,
    });
    const fakeGlobal: { localStorage?: unknown } = {};

    const bound = bindJsdomStorage(fakeGlobal, fakeWindow, "localStorage");
    expect(fakeGlobal.localStorage).toBe(bound);
    expect(fakeWindow.localStorage).toBe(bound);
    bound.setItem("key", "value");
    expect(bound.getItem("key")).toBe("value");
    expect(bound.key(0)).toBe("key");
    expect(bound.length).toBe(1);
    bound.removeItem("key");
    expect(bound.getItem("key")).toBeNull();
    expect(bound.length).toBe(0);
  });
});
