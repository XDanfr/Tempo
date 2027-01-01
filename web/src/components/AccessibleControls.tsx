import { CSSProperties, KeyboardEvent, ReactNode, useRef } from "react";

export type AccessibleLabelProps =
  | { "aria-label": string; "aria-labelledby"?: string }
  | { "aria-labelledby": string; "aria-label"?: string };

export type TempoSwitchProps = AccessibleLabelProps & {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  className?: string;
  style?: CSSProperties;
  id?: string;
  "aria-describedby"?: string;
};

export function TempoSwitch({
  checked,
  onChange,
  disabled = false,
  className,
  style,
  id,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledby,
  "aria-describedby": ariaDescribedby,
}: TempoSwitchProps) {
  return (
    <button
      type="button"
      id={id}
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledby}
      aria-describedby={ariaDescribedby}
      disabled={disabled}
      className={`tempo-switch ${checked ? "is-on" : ""}${className ? ` ${className}` : ""}`}
      style={style}
      onClick={() => onChange(!checked)}
    >
      <span className="tempo-switch-thumb" aria-hidden="true" />
    </button>
  );
}

export interface TempoSwitchRowProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
  id?: string;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
}

export function TempoSwitchRow({
  checked,
  onChange,
  disabled = false,
  className,
  style,
  children,
  id,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledby,
  "aria-describedby": ariaDescribedby,
}: TempoSwitchRowProps) {
  return (
    <button
      type="button"
      id={id}
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledby}
      aria-describedby={ariaDescribedby}
      disabled={disabled}
      className={`tempo-settings-row${className ? ` ${className}` : ""}`}
      style={style}
      onClick={() => onChange(!checked)}
    >
      {children}
      <span className={`tempo-switch ${checked ? "is-on" : ""}`} aria-hidden="true">
        <span className="tempo-switch-thumb" />
      </span>
    </button>
  );
}

export type ChoiceVariant = "segmented" | "chip" | "swatch" | "icon" | "day-pill" | "card" | "stacked";

const VARIANT_CONFIG: Record<
  ChoiceVariant,
  { containerClass: string; itemClass: string; activeClass: string }
> = {
  segmented: {
    containerClass: "tempo-segmented",
    itemClass: "tempo-segmented-btn",
    activeClass: "is-active",
  },
  chip: {
    containerClass: "tempo-chip-row",
    itemClass: "tempo-choice-chip",
    activeClass: "is-selected",
  },
  swatch: {
    containerClass: "tempo-swatch-grid",
    itemClass: "tempo-swatch",
    activeClass: "is-selected",
  },
  icon: {
    containerClass: "tempo-icon-grid",
    itemClass: "tempo-icon-cell",
    activeClass: "is-selected",
  },
  "day-pill": {
    containerClass: "tempo-week-strip",
    itemClass: "tempo-day-pill",
    activeClass: "is-selected",
  },
  card: {
    containerClass: "",
    itemClass: "tempo-settings-row",
    activeClass: "is-selected",
  },
  stacked: {
    containerClass: "tempo-segmented-stack",
    itemClass: "tempo-settings-row tempo-segmented-row",
    activeClass: "is-selected",
  },
};

export interface SegmentedChoiceOption<T> {
  value: T;
  label: ReactNode;
  disabled?: boolean;
  "aria-label"?: string;
  title?: string;
  className?: string;
  style?: CSSProperties;
}

export type SegmentedChoiceGroupProps<T> = AccessibleLabelProps & {
  value: T | null;
  options: readonly SegmentedChoiceOption<T>[];
  onChange: (value: T) => void;
  variant?: ChoiceVariant;
  className?: string;
  style?: CSSProperties;
  id?: string;
};

export function SegmentedChoiceGroup<T>({
  value,
  options,
  onChange,
  variant = "segmented",
  className,
  style,
  id,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledby,
}: SegmentedChoiceGroupProps<T>) {
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  buttonRefs.current.length = options.length;

  const config = VARIANT_CONFIG[variant];
  const containerClass = className !== undefined ? className : config.containerClass;

  const selectedIndex = options.findIndex((o) => Object.is(o.value, value));
  const firstEnabledIndex = options.findIndex((o) => !o.disabled);
  const activeTabIndex =
    selectedIndex >= 0 && !options[selectedIndex]?.disabled
      ? selectedIndex
      : firstEnabledIndex;

  const findNextEnabled = (startIndex: number, step: 1 | -1): number => {
    const len = options.length;
    if (len === 0) return -1;
    for (let offset = 1; offset <= len; offset++) {
      const idx = (startIndex + step * offset + len) % len;
      if (!options[idx]?.disabled) return idx;
    }
    return -1;
  };

  const findEdgeEnabled = (fromEnd: boolean): number => {
    if (!fromEnd) {
      return options.findIndex((o) => !o.disabled);
    }
    for (let i = options.length - 1; i >= 0; i--) {
      if (!options[i]?.disabled) return i;
    }
    return -1;
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    let nextIdx = -1;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      nextIdx = findNextEnabled(currentIndex, 1);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      nextIdx = findNextEnabled(currentIndex, -1);
    } else if (e.key === "Home") {
      nextIdx = findEdgeEnabled(false);
    } else if (e.key === "End") {
      nextIdx = findEdgeEnabled(true);
    } else {
      return;
    }

    e.preventDefault();
    e.stopPropagation();

    if (nextIdx >= 0) {
      const nextOption = options[nextIdx];
      if (nextOption && !nextOption.disabled) {
        if (!Object.is(nextOption.value, value)) {
          onChange(nextOption.value);
        }
        buttonRefs.current[nextIdx]?.focus();
      }
    }
  };

  return (
    <div
      id={id}
      role="radiogroup"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledby}
      className={containerClass || undefined}
      style={style}
    >
      {options.map((opt, idx) => {
        const selected = Object.is(opt.value, value);
        const itemClasses = [
          config.itemClass,
          selected ? config.activeClass : "",
          opt.className ?? "",
        ]
          .filter(Boolean)
          .join(" ");

        return (
          <button
            key={String(opt.value)}
            ref={(el) => {
              buttonRefs.current[idx] = el;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={opt["aria-label"]}
            title={opt.title}
            disabled={opt.disabled}
            tabIndex={opt.disabled ? -1 : idx === activeTabIndex ? 0 : -1}
            className={itemClasses}
            style={opt.style}
            onClick={() => {
              if (!opt.disabled) onChange(opt.value);
            }}
            onKeyDown={(e) => handleKeyDown(e, idx)}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export interface ToggleChipProps {
  pressed: boolean;
  onToggle: () => void;
  children: ReactNode;
  disabled?: boolean;
  className?: string;
  style?: CSSProperties;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  title?: string;
}

export function ToggleChip({
  pressed,
  onToggle,
  children,
  disabled = false,
  className,
  style,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledby,
  title,
}: ToggleChipProps) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledby}
      title={title}
      disabled={disabled}
      className={`tempo-choice-chip ${pressed ? "is-selected" : ""}${className ? ` ${className}` : ""}`}
      style={style}
      onClick={onToggle}
    >
      {children}
    </button>
  );
}

export type ToggleChipGroupProps = AccessibleLabelProps & {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  id?: string;
};

export function ToggleChipGroup({
  children,
  className = "tempo-chip-row",
  style,
  id,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledby,
}: ToggleChipGroupProps) {
  return (
    <div
      id={id}
      role="group"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledby}
      className={className || undefined}
      style={style}
    >
      {children}
    </div>
  );
}
