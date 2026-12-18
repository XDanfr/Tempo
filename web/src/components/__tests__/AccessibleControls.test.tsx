import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  ChoiceVariant,
  SegmentedChoiceGroup,
  TempoSwitch,
  TempoSwitchRow,
  ToggleChip,
  ToggleChipGroup,
} from "../AccessibleControls";
import { CheckIcon } from "../Icons";

describe("components/AccessibleControls", () => {
  describe("TempoSwitch", () => {
    it("renders role=switch, aria-checked, accessible name, and toggles on click and keyboard", async () => {
      const user = userEvent.setup();
      function Harness() {
        const [on, setOn] = useState(false);
        return <TempoSwitch checked={on} onChange={setOn} aria-label="Monday" />;
      }

      render(<Harness />);
      const sw = screen.getByRole("switch", { name: "Monday" });
      expect(sw).toHaveAttribute("type", "button");
      expect(sw).toHaveAttribute("aria-checked", "false");
      expect(sw).toHaveClass("tempo-switch");
      expect(sw).not.toHaveClass("is-on");
      expect(sw.querySelector(".tempo-switch-thumb")).toHaveAttribute("aria-hidden", "true");

      await user.click(sw);
      expect(sw).toHaveAttribute("aria-checked", "true");
      expect(sw).toHaveClass("is-on");

      sw.focus();
      await user.keyboard(" ");
      expect(sw).toHaveAttribute("aria-checked", "false");

      await user.keyboard("{Enter}");
      expect(sw).toHaveAttribute("aria-checked", "true");
    });

    it("supports aria-labelledby and respects disabled state", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(
        <div>
          <span id="lbl-share">Friends see my timetable</span>
          <TempoSwitch checked={true} onChange={onChange} aria-labelledby="lbl-share" disabled />
        </div>,
      );

      const sw = screen.getByRole("switch", { name: "Friends see my timetable" });
      expect(sw).toBeDisabled();
      expect(sw).toHaveAttribute("aria-checked", "true");

      await user.click(sw);
      expect(onChange).not.toHaveBeenCalled();
    });
  });

  describe("TempoSwitchRow", () => {
    it("renders a single role=switch button named by row content with aria-hidden track", async () => {
      const user = userEvent.setup();
      function Harness() {
        const [on, setOn] = useState(true);
        return (
          <TempoSwitchRow checked={on} onChange={setOn}>
            <div>
              <div>Show icons</div>
              <div>Display subject icons on blocks</div>
            </div>
          </TempoSwitchRow>
        );
      }

      render(<Harness />);
      const row = screen.getByRole("switch", { name: /Show icons/i });
      expect(row).toHaveAttribute("type", "button");
      expect(row).toHaveAttribute("aria-checked", "true");
      expect(row).toHaveClass("tempo-settings-row");

      const track = row.querySelector(".tempo-switch");
      expect(track).toHaveAttribute("aria-hidden", "true");
      expect(track).toHaveClass("is-on");

      await user.click(row);
      expect(row).toHaveAttribute("aria-checked", "false");
      expect(track).not.toHaveClass("is-on");
    });

    it("respects disabled state", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(
        <TempoSwitchRow checked={false} onChange={onChange} disabled>
          <span>Achievement notices</span>
        </TempoSwitchRow>,
      );

      const row = screen.getByRole("switch", { name: "Achievement notices" });
      expect(row).toBeDisabled();
      await user.click(row);
      expect(onChange).not.toHaveBeenCalled();
    });
  });

  describe("SegmentedChoiceGroup", () => {
    it("renders radiogroup with roving tabIndex and supports Arrow/Home/End navigation", async () => {
      const user = userEvent.setup();
      function Harness() {
        const [mode, setMode] = useState<"SYSTEM" | "LIGHT" | "DARK">("SYSTEM");
        return (
          <div>
            <span id="brightness-lbl">Brightness</span>
            <SegmentedChoiceGroup
              variant="segmented"
              aria-labelledby="brightness-lbl"
              value={mode}
              onChange={setMode}
              options={[
                { value: "SYSTEM", label: "System" },
                { value: "LIGHT", label: "Light" },
                { value: "DARK", label: "Dark" },
              ]}
            />
          </div>
        );
      }

      render(<Harness />);
      const group = screen.getByRole("radiogroup", { name: "Brightness" });
      expect(group).toHaveClass("tempo-segmented");

      const system = screen.getByRole("radio", { name: "System" });
      const light = screen.getByRole("radio", { name: "Light" });
      const dark = screen.getByRole("radio", { name: "Dark" });

      expect(system).toHaveAttribute("aria-checked", "true");
      expect(system).toHaveAttribute("tabindex", "0");
      expect(light).toHaveAttribute("aria-checked", "false");
      expect(light).toHaveAttribute("tabindex", "-1");
      expect(dark).toHaveAttribute("aria-checked", "false");
      expect(dark).toHaveAttribute("tabindex", "-1");

      system.focus();
      await user.keyboard("{ArrowRight}");
      expect(light).toHaveFocus();
      expect(light).toHaveAttribute("aria-checked", "true");
      expect(light).toHaveAttribute("tabindex", "0");
      expect(system).toHaveAttribute("tabindex", "-1");

      await user.keyboard("{ArrowDown}");
      expect(dark).toHaveFocus();
      expect(dark).toHaveAttribute("aria-checked", "true");

      // Wraps forward from last to first
      await user.keyboard("{ArrowRight}");
      expect(system).toHaveFocus();
      expect(system).toHaveAttribute("aria-checked", "true");

      // Wraps backward from first to last
      await user.keyboard("{ArrowLeft}");
      expect(dark).toHaveFocus();
      expect(dark).toHaveAttribute("aria-checked", "true");

      await user.keyboard("{ArrowUp}");
      expect(light).toHaveFocus();
      expect(light).toHaveAttribute("aria-checked", "true");

      await user.keyboard("{Home}");
      expect(system).toHaveFocus();
      expect(system).toHaveAttribute("aria-checked", "true");

      await user.keyboard("{End}");
      expect(dark).toHaveFocus();
      expect(dark).toHaveAttribute("aria-checked", "true");
    });

    it("skips disabled options during arrow, Home, and End navigation", async () => {
      const user = userEvent.setup();
      function Harness() {
        const [val, setVal] = useState("b");
        return (
          <SegmentedChoiceGroup
            variant="segmented"
            aria-label="Scope"
            value={val}
            onChange={setVal}
            options={[
              { value: "a", label: "Disabled first", disabled: true },
              { value: "b", label: "Second" },
              { value: "c", label: "Disabled middle", disabled: true },
              { value: "d", label: "Fourth" },
            ]}
          />
        );
      }

      render(<Harness />);
      const a = screen.getByRole("radio", { name: "Disabled first" });
      const b = screen.getByRole("radio", { name: "Second" });
      const c = screen.getByRole("radio", { name: "Disabled middle" });
      const d = screen.getByRole("radio", { name: "Fourth" });

      expect(a).toBeDisabled();
      expect(a).toHaveAttribute("tabindex", "-1");
      expect(c).toBeDisabled();
      expect(c).toHaveAttribute("tabindex", "-1");

      b.focus();
      await user.keyboard("{ArrowRight}");
      expect(d).toHaveFocus();
      expect(d).toHaveAttribute("aria-checked", "true");

      await user.keyboard("{ArrowRight}");
      expect(b).toHaveFocus();
      expect(b).toHaveAttribute("aria-checked", "true");

      await user.keyboard("{ArrowLeft}");
      expect(d).toHaveFocus();
      expect(d).toHaveAttribute("aria-checked", "true");

      await user.keyboard("{Home}");
      expect(b).toHaveFocus();
      expect(b).toHaveAttribute("aria-checked", "true");

      await user.keyboard("{End}");
      expect(d).toHaveFocus();
      expect(d).toHaveAttribute("aria-checked", "true");
    });

    it("falls back roving tabIndex to first enabled option when value is not in filtered options", () => {
      render(
        <SegmentedChoiceGroup
          variant="icon"
          aria-label="Icons"
          value="NOT_IN_LIST"
          onChange={vi.fn()}
          options={[
            { value: "BOOK", label: "Book", "aria-label": "Book" },
            { value: "MATHS", label: "Maths", "aria-label": "Maths" },
          ]}
        />,
      );

      const book = screen.getByRole("radio", { name: "Book" });
      const maths = screen.getByRole("radio", { name: "Maths" });
      expect(book).toHaveAttribute("aria-checked", "false");
      expect(book).toHaveAttribute("tabindex", "0");
      expect(maths).toHaveAttribute("tabindex", "-1");
    });

    it.each<
      [ChoiceVariant, string, string, string]
    >([
      ["segmented", "tempo-segmented", "tempo-segmented-btn", "is-active"],
      ["chip", "tempo-chip-row", "tempo-choice-chip", "is-selected"],
      ["swatch", "tempo-swatch-grid", "tempo-swatch", "is-selected"],
      ["icon", "tempo-icon-grid", "tempo-icon-cell", "is-selected"],
      ["day-pill", "tempo-week-strip", "tempo-day-pill", "is-selected"],
    ])(
      "applies expected Tempo CSS classes for variant %s",
      (variant, containerClass, itemClass, activeClass) => {
        render(
          <SegmentedChoiceGroup
            variant={variant}
            aria-label={`Group ${variant}`}
            value="one"
            onChange={vi.fn()}
            options={[
              { value: "one", label: "One", "aria-label": "One" },
              { value: "two", label: "Two", "aria-label": "Two" },
            ]}
          />,
        );

        const group = screen.getByRole("radiogroup", { name: `Group ${variant}` });
        expect(group).toHaveClass(containerClass);

        const one = screen.getByRole("radio", { name: "One" });
        const two = screen.getByRole("radio", { name: "Two" });
        expect(one).toHaveClass(itemClass, activeClass);
        expect(two).toHaveClass(itemClass);
        expect(two).not.toHaveClass(activeClass);
      },
    );
  });

  describe("ToggleChip and ToggleChipGroup", () => {
    it("toggles aria-pressed independently inside a labeled role=group with aria-hidden check icon", async () => {
      const user = userEvent.setup();
      function Harness() {
        const [rooms, setRooms] = useState(true);
        const [notes, setNotes] = useState(false);
        return (
          <ToggleChipGroup aria-label="Shared details">
            <ToggleChip pressed={rooms} onToggle={() => setRooms((v) => !v)}>
              {rooms && <CheckIcon size={14} />}
              <span>Rooms</span>
            </ToggleChip>
            <ToggleChip pressed={notes} onToggle={() => setNotes((v) => !v)}>
              {notes && <CheckIcon size={14} />}
              <span>Notes</span>
            </ToggleChip>
          </ToggleChipGroup>
        );
      }

      render(<Harness />);
      const group = screen.getByRole("group", { name: "Shared details" });
      expect(group).toHaveClass("tempo-chip-row");

      const roomsBtn = screen.getByRole("button", { name: "Rooms" });
      const notesBtn = screen.getByRole("button", { name: "Notes" });

      expect(roomsBtn).toHaveAttribute("aria-pressed", "true");
      expect(roomsBtn).toHaveClass("tempo-choice-chip", "is-selected");
      expect(roomsBtn.querySelector("svg")).toHaveAttribute("aria-hidden", "true");

      expect(notesBtn).toHaveAttribute("aria-pressed", "false");
      expect(notesBtn).toHaveClass("tempo-choice-chip");
      expect(notesBtn).not.toHaveClass("is-selected");

      await user.click(notesBtn);
      expect(notesBtn).toHaveAttribute("aria-pressed", "true");
      expect(notesBtn).toHaveClass("is-selected");
      expect(roomsBtn).toHaveAttribute("aria-pressed", "true");

      await user.click(roomsBtn);
      expect(roomsBtn).toHaveAttribute("aria-pressed", "false");
      expect(notesBtn).toHaveAttribute("aria-pressed", "true");
    });
  });

  describe("Compile-time accessible name enforcement", () => {
    it("enforces required aria-label or aria-labelledby via TypeScript", () => {
      // These calls are type-checked by `npm run typecheck` and never executed.
      const _verifyCompileTimeErrors = () => (
        <>
          {/* @ts-expect-error TempoSwitch requires aria-label or aria-labelledby */}
          <TempoSwitch checked={false} onChange={() => undefined} />
          {/* @ts-expect-error SegmentedChoiceGroup requires aria-label or aria-labelledby */}
          <SegmentedChoiceGroup value="a" options={[{ value: "a", label: "A" }]} onChange={() => undefined} />
          {/* @ts-expect-error ToggleChipGroup requires aria-label or aria-labelledby */}
          <ToggleChipGroup>
            <ToggleChip pressed={false} onToggle={() => undefined}>A</ToggleChip>
          </ToggleChipGroup>
        </>
      );
      expect(typeof _verifyCompileTimeErrors).toBe("function");
    });
  });
});
