import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ReleaseEntry } from "../../core/releases";
import { WhatsNewModal } from "../WhatsNewModal";

describe("components/WhatsNewModal", () => {
  it("renders 0.9.3 highlights and switches between recent releases", async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();

    render(<WhatsNewModal open={true} onClose={onClose} />);

    expect(screen.getByRole("dialog", { name: "What's new in Tempo 0.9.3" })).toBeInTheDocument();
    expect(screen.getByText("Released January 2027 · Android & Web")).toBeInTheDocument();
    expect(screen.getByText("Fix crash during update downloads")).toBeInTheDocument();

    // Switch to 0.9.2
    await user.click(screen.getByRole("tab", { name: "0.9.2" }));
    expect(screen.getByText("What's new in Tempo 0.9.2")).toBeInTheDocument();
    expect(screen.getByText("Tempo Web expressive parity")).toBeInTheDocument();
    expect(screen.getByText("Period-scoped Seasonal Touches")).toBeInTheDocument();

    // Switch to 0.9.1
    await user.click(screen.getByRole("tab", { name: "0.9.1" }));
    expect(screen.getByText("What's new in Tempo 0.9.1")).toBeInTheDocument();
    expect(screen.getByText("Minor general bug fixes")).toBeInTheDocument();
    expect(screen.queryByText("Tempo Web expressive parity")).not.toBeInTheDocument();

    // Switch to 0.9.0
    await user.click(screen.getByRole("tab", { name: "0.9.0" }));
    expect(screen.getByText("What's new in Tempo 0.9.0")).toBeInTheDocument();
    expect(screen.getByText("Scrubbable floating nav bar")).toBeInTheDocument();
    expect(screen.queryByText("Minor general bug fixes")).not.toBeInTheDocument();

    // Switch to 0.8.2
    await user.click(screen.getByRole("tab", { name: "0.8.2" }));
    expect(screen.getByText("What's new in Tempo 0.8.2")).toBeInTheDocument();
    expect(screen.getByText("Self-healing encrypted chats")).toBeInTheDocument();
    expect(screen.getByText("Tempo Web for iOS & PC")).toBeInTheDocument();

    // Switch to 0.8.1
    await user.click(screen.getByRole("tab", { name: "0.8.1" }));
    expect(screen.getByText("What's new in Tempo 0.8.1")).toBeInTheDocument();
    expect(screen.getByText("Short /@handle friend links")).toBeInTheDocument();
    expect(screen.queryByText("Self-healing encrypted chats")).not.toBeInTheDocument();

    // Switch to 0.8.0
    await user.click(screen.getByRole("tab", { name: "0.8.0" }));
    expect(screen.getByText("What's new in Tempo 0.8.0")).toBeInTheDocument();
    expect(screen.getByText("Tempo accounts")).toBeInTheDocument();

    // Dismiss with Got it button
    await user.click(screen.getByRole("button", { name: "Got it" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("filters out android-only highlights and falls back safely for unknown icons", () => {
    const customReleases: ReleaseEntry[] = [
      {
        versionName: "0.9.0",
        androidVersionCode: 16,
        date: "2027-02-01",
        headline: "Custom",
        compatibility: "",
        highlights: [
          { icon: "nonexistent_icon", title: "Web feature", detail: "Shown on web", platforms: "web" },
          { icon: "home", title: "Android widget", detail: "Hidden on web", platforms: "android" },
        ],
      },
    ];

    render(<WhatsNewModal open={true} onClose={vi.fn()} releases={customReleases} />);

    expect(screen.getByText("Web feature")).toBeInTheDocument();
    expect(screen.queryByText("Android widget")).not.toBeInTheDocument();
  });
});
