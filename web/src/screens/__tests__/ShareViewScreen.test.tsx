import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTimetable } from "../../core/model";
import { encryptShare, newKey } from "../../core/crypto";
import * as shareSync from "../../services/shareSync";
import { isAndroidDevice, ShareViewScreen } from "../ShareViewScreen";

function mockUserAgent(ua: string) {
  vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue(ua);
}

async function setupSharedLink() {
  const tt = createTimetable({
    name: "Spring Term",
    onboarded: true,
    subjects: [{ id: "s1", name: "Physics", colour: 0xffb7f397, icon: "SCIENCE", location: "Lab 2" }],
    sessions: [
      {
        id: "sess-1",
        subjectId: "s1",
        day: 1,
        time: { start: 540, end: 600 },
        location: "Lab 2",
        notes: "",
        cycleWeek: null,
      },
    ],
  });
  const key = newKey();
  const ciphertext = await encryptShare("Alex", tt, { rooms: true, notes: false }, key);
  window.location.hash = `#k=${key}`;
  vi.spyOn(shareSync, "fetchShareCiphertext").mockResolvedValue(ciphertext);
  return { key };
}

describe("screens/ShareViewScreen", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    window.location.hash = "";
  });

  it("detects Android user agents and defaults safely when navigator is undefined", () => {
    expect(isAndroidDevice("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126.0")).toBe(true);
    expect(isAndroidDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15")).toBe(false);
    expect(isAndroidDevice("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0")).toBe(false);
    expect(isAndroidDevice("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0")).toBe(false);

    vi.stubGlobal("navigator", undefined);
    expect(isAndroidDevice()).toBe(false);
  });

  it("shows the Android deep-link button on Android browsers", async () => {
    mockUserAgent("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Mobile Safari/537.36");
    const { key } = await setupSharedLink();

    render(<ShareViewScreen shareId="AbCdEfGhIjKlMnOpQrStUv" navigate={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText("Alex's Spring Term")).toBeInTheDocument();
    });

    expect(screen.getByRole("button", { name: "Add to People (live updates)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Import as my own" })).toBeInTheDocument();
    const androidLink = screen.getByRole("link", { name: "Open in Android app" });
    expect(androidLink).toHaveAttribute("href", `tempo://t/AbCdEfGhIjKlMnOpQrStUv#k=${key}`);
    expect(screen.queryByText(/Free on Android, iOS, and PC Web/i)).not.toBeInTheDocument();
  });

  it("hides the Android deep-link button and shows cross-platform copy on iOS browsers", async () => {
    mockUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1");
    await setupSharedLink();

    render(<ShareViewScreen shareId="AbCdEfGhIjKlMnOpQrStUv" navigate={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText("Alex's Spring Term")).toBeInTheDocument();
    });

    expect(screen.getByRole("button", { name: "Add to People (live updates)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Import as my own" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Open in Android app" })).not.toBeInTheDocument();
    expect(screen.getByText(/Free on Android, iOS, and PC Web/i)).toBeInTheDocument();
  });

  it("hides the Android deep-link button and shows cross-platform copy on desktop browsers", async () => {
    mockUserAgent("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36");
    await setupSharedLink();

    render(<ShareViewScreen shareId="AbCdEfGhIjKlMnOpQrStUv" navigate={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText("Alex's Spring Term")).toBeInTheDocument();
    });

    expect(screen.getByRole("button", { name: "Add to People (live updates)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Import as my own" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Open in Android app" })).not.toBeInTheDocument();
    expect(screen.getByText(/Free on Android, iOS, and PC Web/i)).toBeInTheDocument();
  });
});
