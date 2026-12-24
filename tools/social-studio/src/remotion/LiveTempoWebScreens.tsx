import React from "react";
import "@m3e/web/theme";
import "@m3e/web/button";
import "@m3e/web/chips";
import "@m3e/web/nav-bar";
import "@m3e/web/nav-rail";
import "@m3e/web/icon-button";
import "@m3e/web/divider";
import { M3eButton } from "@m3e/react/button";
import { M3eFilterChip, M3eFilterChipSet } from "@m3e/react/chips";
import { M3eIconButton } from "@m3e/react/icon-button";
import { M3eNavBar, M3eNavItem } from "@m3e/react/nav-bar";
import { M3eNavRail } from "@m3e/react/nav-rail";
import { interpolate, spring } from "remotion";
import "../../../../web/src/styles/tempo.css";
import {
  AddIcon,
  ArrowBackIcon,
  CalendarIcon,
  CheckIcon,
  CircularProgressRing,
  ClockIcon,
  FlameIcon,
  FriendAvatarStack,
  GroupIcon,
  HomeIcon,
  HourglassIcon,
  LocationPinIcon,
  LockIcon,
  PersonAddIcon,
  SettingsIcon,
} from "../../../../web/src/components/Icons";
import { SubjectIconSvg } from "../../../../web/src/components/SubjectIconSvg";
import {
  argbToHex,
  SUBJECT_COLOURS,
  subjectForeground,
} from "../../../../web/src/design/theme";
import { colorRolesToCssVars, lerpHexColor, resolveMotionTokens } from "../motionTokens";
import type { StudioTheme } from "../themeTokens";
import type { LiveWebView } from "./types";

export interface LiveTempoScreenProps {
  view: LiveWebView;
  viewport: "mobile" | "desktop";
  localFrame: number;
  durationInFrames: number;
  fps: number;
  pulse: number;
  theme: StudioTheme;
  /** Hides the Web-only "Check in" button when framing Android-style views */
  hideCheckInButton?: boolean;
}

function subjectColor(index: number): { bg: string; fg: string } {
  const swatch = SUBJECT_COLOURS[index % SUBJECT_COLOURS.length];
  return {
    bg: argbToHex(swatch.argb),
    fg: subjectForeground(swatch.argb),
  };
}

function staggerEnter(
  localFrame: number,
  fps: number,
  delayFrames: number,
  feel: StudioTheme["feel"],
): number {
  const motion = resolveMotionTokens(feel);
  return spring({
    frame: Math.max(0, localFrame - delayFrames),
    fps,
    config: motion.spatial,
  });
}

const TempoMobileNavBar: React.FC<{
  active: "now" | "timetable" | "meetups" | "friends";
  theme: StudioTheme;
}> = ({ active, theme }) => {
  const { roles } = theme;
  return (
    <div
      style={{
        flex: "none",
        borderTop: `1px solid ${roles.outlineVariant}`,
        background: roles.surfaceContainer,
        padding: "4px 6px 10px",
      }}
    >
      <M3eNavBar style={{ width: "100%", background: "transparent" }}>
        <M3eNavItem selected={active === "now"}>
          <span slot="icon">
            <HomeIcon size={20} filled={active === "now"} />
          </span>
          Now
        </M3eNavItem>
        <M3eNavItem selected={active === "timetable"}>
          <span slot="icon">
            <CalendarIcon size={20} filled={active === "timetable"} />
          </span>
          Timetable
        </M3eNavItem>
        <M3eNavItem selected={active === "meetups"}>
          <span slot="icon">
            <LocationPinIcon size={20} filled={active === "meetups"} />
          </span>
          Meet-ups
        </M3eNavItem>
        <M3eNavItem selected={active === "friends"}>
          <span slot="icon">
            <GroupIcon size={20} filled={active === "friends"} />
          </span>
          Friends
        </M3eNavItem>
      </M3eNavBar>
    </div>
  );
};

const LiveNowMobileScreen: React.FC<{
  localFrame: number;
  durationInFrames: number;
  fps: number;
  pulse: number;
  theme: StudioTheme;
  hideCheckInButton: boolean;
}> = ({ localFrame, durationInFrames, fps, pulse, theme, hideCheckInButton }) => {
  const { roles, feel, dark } = theme;
  const motion = resolveMotionTokens(feel);
  const cs = subjectColor(0);
  const des = subjectColor(2);
  const math = subjectColor(4);
  const bio = subjectColor(5);

  // Interactive check-in state morph synced with MorphingNowCard
  const checkInTrigger = Math.round(durationInFrames * 0.38);
  const checkInEffects = spring({
    frame: Math.max(0, localFrame - checkInTrigger),
    fps,
    config: motion.effects,
  });
  const checkInPress = interpolate(
    localFrame,
    [checkInTrigger - 5, checkInTrigger - 1, checkInTrigger + 4],
    [1, 0.94, 1],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );

  // Interactive filter chip switch mid-scene
  const chipSwitchFrame = Math.round(durationInFrames * 0.56);
  const activeChip = localFrame < chipSwitchFrame ? "today" : "frees";
  const chipPress = interpolate(
    localFrame,
    [chipSwitchFrame - 3, chipSwitchFrame, chipSwitchFrame + 4],
    [1, 0.93, 1],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );

  // Smooth live scroll of "Today's rhythm" list
  const listScrollY = interpolate(
    localFrame,
    [Math.round(durationInFrames * 0.25), Math.round(durationInFrames * 0.88)],
    [0, -56],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );

  const progress = interpolate(localFrame, [0, checkInTrigger], [0.46, 0.96], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const minutesLeft = Math.max(2, Math.round(interpolate(progress, [0.46, 0.96], [35, 3])));
  const heroBg = lerpHexColor(cs.bg, dark ? roles.primaryContainer : roles.tertiaryContainer, checkInEffects * 0.35);
  const heroFg = lerpHexColor(cs.fg, dark ? roles.onPrimaryContainer : roles.onTertiaryContainer, checkInEffects * 0.35);

  const scheduleItems = [
    { code: "MATH 240", title: "Linear Algebra", time: "09:00 – 09:50", room: "Euler 204", icon: "MATHS" as const, col: math, done: true },
    { code: "CS 201", title: "Algorithms & Data Structures", time: "10:00 – 11:00", room: "Gates 104", icon: "CODE" as const, col: cs, done: checkInEffects > 0.5 },
    { code: "DES 110", title: "Interaction Design Studio", time: "11:20 – 12:30", room: "Studio B", icon: "DESIGN" as const, col: des, done: false },
    { code: "BIO 105", title: "Cognitive Neuroscience", time: "14:00 – 15:15", room: "BioSci 112", icon: "SCIENCE" as const, col: bio, done: false },
  ];

  const heroEnter = staggerEnter(localFrame, fps, 2, feel);
  const pulseEnter = staggerEnter(localFrame, fps, 6, feel);

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", background: roles.surface, color: roles.onSurface }}>
      {/* Top app bar */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "26px 18px 10px",
          flex: "none",
        }}
      >
        <div>
          <div style={{ fontSize: 12, fontWeight: 600, color: roles.onSurfaceVariant }}>Wednesday, 14 Oct</div>
          <div style={{ fontSize: 21, fontWeight: 800, letterSpacing: "-0.025em" }}>Good morning, Nadia</div>
        </div>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              padding: "5px 10px",
              borderRadius: 999,
              background: roles.tertiaryContainer,
              color: roles.onTertiaryContainer,
              fontSize: 12,
              fontWeight: 700,
              transform: `scale(${1 + pulse * 0.04})`,
            }}
          >
            <FlameIcon size={14} />
            {checkInEffects < 0.5 ? "12" : "13"}
          </span>
          <M3eIconButton aria-label="Settings">
            <SettingsIcon size={19} />
          </M3eIconButton>
        </div>
      </div>

      {/* Main scrollable content */}
      <div style={{ flex: 1, overflow: "hidden", padding: "6px 16px 0", display: "flex", flexDirection: "column", gap: 12 }}>
        {/* Live Hero Now Card */}
        <section
          className="tempo-bento-card"
          style={{
            background: heroBg,
            color: heroFg,
            border: "none",
            padding: "16px",
            borderRadius: 24,
            transform: `translateY(${interpolate(heroEnter, [0, 1], [22, 0])}px) scale(${interpolate(heroEnter, [0, 1], [0.94, 1])})`,
            opacity: heroEnter,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <CircularProgressRing progress={progress} size={62} stroke={4.5} phase={localFrame * 0.14}>
              <SubjectIconSvg icon="CODE" size={24} />
            </CircularProgressRing>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontSize: 18, fontWeight: 800, letterSpacing: "-0.02em", lineHeight: 1.15 }}>
                CS 201 — Algorithms
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginTop: 6 }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, fontWeight: 700, background: "rgba(0,0,0,0.12)", padding: "3px 8px", borderRadius: 999 }}>
                  <HourglassIcon size={12} />
                  {minutesLeft}m left
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, fontWeight: 700, background: "rgba(0,0,0,0.12)", padding: "3px 8px", borderRadius: 999 }}>
                  <ClockIcon size={12} />
                  10:00–11:00
                </span>
              </div>
              {!hideCheckInButton && (
                <div
                  style={{
                    marginTop: 9,
                    display: "inline-flex",
                    transform: `scale(${checkInPress})`,
                    ["--md-sys-color-secondary-container" as string]: heroFg,
                    ["--md-sys-color-on-secondary-container" as string]: heroBg,
                    ["--md-sys-color-primary" as string]: roles.primary,
                    ["--md-sys-color-on-primary" as string]: roles.onPrimary,
                  }}
                >
                  <M3eButton
                    variant={checkInEffects < 0.5 ? "tonal" : "filled"}
                    size="extra-small"
                    shape={checkInEffects < 0.5 ? "square" : "rounded"}
                  >
                    {checkInEffects >= 0.5 && (
                      <span slot="icon" style={{ display: "inline-flex" }}>
                        <CheckIcon size={14} />
                      </span>
                    )}
                    {checkInEffects < 0.5 ? "Check in" : "Checked in"}
                  </M3eButton>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Campus Pulse Bento Card */}
        <section
          className="tempo-bento-card"
          style={{
            background: roles.surfaceContainerHigh,
            color: roles.onSurface,
            border: `1px solid ${roles.outlineVariant}`,
            borderRadius: 22,
            padding: "12px 14px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            transform: `translateY(${interpolate(pulseEnter, [0, 1], [18, 0])}px)`,
            opacity: pulseEnter,
          }}
        >
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, color: roles.primary }}>Campus pulse</div>
            <div style={{ fontSize: 14, fontWeight: 700, marginTop: 2 }}>Shared free · 12:30 – 13:30</div>
            <div style={{ fontSize: 12, color: roles.onSurfaceVariant }}>Samira &amp; Leo free on campus</div>
          </div>
          <FriendAvatarStack names={["Samira", "Leo", "Nadia"]} maxVisible={3} />
        </section>

        {/* Interactive @m3e/react Filter Chips */}
        <div style={{ transform: `scale(${chipPress})`, transformOrigin: "left center" }}>
          <M3eFilterChipSet aria-label="Schedule filter">
            <M3eFilterChip selected={activeChip === "today"}>Today</M3eFilterChip>
            <M3eFilterChip selected={activeChip === "frees"}>Shared frees</M3eFilterChip>
            <M3eFilterChip selected={false}>Upcoming</M3eFilterChip>
          </M3eFilterChipSet>
        </div>

        {/* Staggered & smoothly scrolling Today's rhythm cards */}
        <div style={{ flex: 1, overflow: "hidden", position: "relative" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 9, transform: `translateY(${listScrollY}px)` }}>
            {scheduleItems.map((item, idx) => {
              const enter = staggerEnter(localFrame, fps, 9 + idx * 4, feel);
              const isHighlighted = activeChip === "frees" && idx === 2;
              return (
                <div
                  key={item.code}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    padding: "11px 13px",
                    borderRadius: 18,
                    background: isHighlighted ? roles.secondaryContainer : roles.surfaceContainer,
                    border: `1px solid ${isHighlighted ? roles.primary : roles.outlineVariant}`,
                    transform: `translateX(${interpolate(enter, [0, 1], [28, 0])}px)`,
                    opacity: enter,
                  }}
                >
                  <span
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 12,
                      background: item.col.bg,
                      color: item.col.fg,
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    <SubjectIconSvg icon={item.icon} size={18} />
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {item.code} · {item.title}
                    </div>
                    <div style={{ fontSize: 11, color: roles.onSurfaceVariant }}>
                      {item.time} · {item.room}
                    </div>
                  </div>
                  {item.done && (
                    <span
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: 999,
                        background: roles.primaryContainer,
                        color: roles.onPrimaryContainer,
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      <CheckIcon size={13} />
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <TempoMobileNavBar active="now" theme={theme} />
    </div>
  );
};

const LiveTimetableWeekDesktopScreen: React.FC<{
  localFrame: number;
  durationInFrames: number;
  fps: number;
  pulse: number;
  theme: StudioTheme;
}> = ({ localFrame, durationInFrames, fps, pulse, theme }) => {
  const { roles, feel } = theme;
  const days: Array<{
    label: string;
    today?: boolean;
    blocks: Array<{
      top: number;
      h: number;
      title: string;
      room: string;
      col: number;
      icon: "MATHS" | "CODE" | "BOOK" | "DESIGN" | "SCIENCE";
      active?: boolean;
    }>;
  }> = [
    { label: "Mon 12", blocks: [{ top: 18, h: 100, title: "MATH 240", room: "Euler 204", col: 4, icon: "MATHS" }, { top: 150, h: 124, title: "CS 201", room: "Gates 104", col: 0, icon: "CODE" }, { top: 320, h: 110, title: "WRIT 150", room: "Humanities 18", col: 3, icon: "BOOK" }] },
    { label: "Tue 13", blocks: [{ top: 68, h: 132, title: "DES 110", room: "Studio B", col: 2, icon: "DESIGN" }, { top: 244, h: 116, title: "BIO 105", room: "BioSci 112", col: 5, icon: "SCIENCE" }] },
    { label: "Wed 14", today: true, blocks: [{ top: 22, h: 86, title: "MATH 240", room: "Euler 204", col: 4, icon: "MATHS" }, { top: 124, h: 108, title: "CS 201", room: "Gates 104", col: 0, icon: "CODE", active: true }, { top: 266, h: 112, title: "DES 110", room: "Studio B", col: 2, icon: "DESIGN" }, { top: 486, h: 112, title: "BIO 105", room: "BioSci 112", col: 5, icon: "SCIENCE" }] },
    { label: "Thu 15", blocks: [{ top: 58, h: 112, title: "CS 201 Lab", room: "Gates 202", col: 0, icon: "CODE" }, { top: 210, h: 126, title: "WRIT 150", room: "Humanities 18", col: 3, icon: "BOOK" }] },
    { label: "Fri 16", blocks: [{ top: 34, h: 98, title: "MATH 240", room: "Euler 204", col: 4, icon: "MATHS" }, { top: 170, h: 136, title: "DES 110 Critique", room: "Studio B", col: 2, icon: "DESIGN" }] },
  ];

  // Smooth pan down the week grid + live moving time indicator line
  const gridPanY = interpolate(
    localFrame,
    [Math.round(durationInFrames * 0.15), Math.round(durationInFrames * 0.9)],
    [0, -68],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );
  const nowLineTop = interpolate(localFrame, [0, durationInFrames], [156, 206], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const toggleFrame = Math.round(durationInFrames * 0.5);
  const compareSelected = localFrame >= toggleFrame;
  const chipBounce = interpolate(localFrame, [toggleFrame - 3, toggleFrame, toggleFrame + 4], [1, 0.93, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <div style={{ display: "flex", width: "100%", height: "100%", background: roles.surface, color: roles.onSurface }}>
      {/* Real @m3e/react M3eNavRail */}
      <div style={{ width: 84, flex: "none", borderRight: `1px solid ${roles.outlineVariant}`, background: roles.surfaceContainerLow, paddingTop: 18 }}>
        <M3eNavRail>
          <M3eNavItem selected={false}>
            <span slot="icon"><HomeIcon size={20} /></span>
            Now
          </M3eNavItem>
          <M3eNavItem selected>
            <span slot="icon"><CalendarIcon size={20} filled /></span>
            Timetable
          </M3eNavItem>
          <M3eNavItem selected={false}>
            <span slot="icon"><LocationPinIcon size={20} /></span>
            Meet-ups
          </M3eNavItem>
          <M3eNavItem selected={false}>
            <span slot="icon"><GroupIcon size={20} /></span>
            Friends
          </M3eNavItem>
        </M3eNavRail>
      </div>

      {/* Main desktop timetable canvas */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>
        {/* Header bar with real M3eFilterChipSet + M3eButton */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "18px 26px 14px",
            borderBottom: `1px solid ${roles.outlineVariant}`,
            background: roles.surface,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <div style={{ fontSize: 24, fontWeight: 800, letterSpacing: "-0.025em" }}>University — Autumn</div>
            <span
              style={{
                padding: "4px 12px",
                borderRadius: 999,
                background: roles.secondaryContainer,
                color: roles.onSecondaryContainer,
                fontSize: 13,
                fontWeight: 700,
              }}
            >
              Week A · @nadia
            </span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <div style={{ transform: `scale(${chipBounce})` }}>
              <M3eFilterChipSet aria-label="View mode">
                <M3eFilterChip selected={false}>Day</M3eFilterChip>
                <M3eFilterChip selected={!compareSelected}>Week</M3eFilterChip>
                <M3eFilterChip selected={compareSelected}>Compare frees</M3eFilterChip>
              </M3eFilterChipSet>
            </div>
            <M3eButton variant="filled" size="small">
              <span slot="icon" style={{ display: "inline-flex" }}><AddIcon size={18} /></span>
              Add session
            </M3eButton>
          </div>
        </div>

        {/* Day column headers */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "68px repeat(5, 1fr)",
            padding: "10px 20px 8px",
            borderBottom: `1px solid ${roles.outlineVariant}`,
            background: roles.surfaceContainerLow,
          }}
        >
          <div />
          {days.map((d) => (
            <div key={d.label} style={{ textAlign: "center" }}>
              <span
                style={{
                  display: "inline-block",
                  padding: "5px 14px",
                  borderRadius: 999,
                  background: d.today ? roles.primary : "transparent",
                  color: d.today ? roles.onPrimary : roles.onSurfaceVariant,
                  fontSize: 14,
                  fontWeight: 700,
                }}
              >
                {d.label}
              </span>
            </div>
          ))}
        </div>

        {/* Week grid with staggered animated blocks + live time indicator */}
        <div style={{ flex: 1, overflow: "hidden", position: "relative", padding: "0 20px" }}>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "68px repeat(5, 1fr)",
              height: 760,
              position: "relative",
              transform: `translateY(${gridPanY}px)`,
            }}
          >
            {/* Time gutter */}
            <div style={{ position: "relative", color: roles.onSurfaceVariant, fontSize: 13, fontWeight: 600 }}>
              {["09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00"].map((hour, i) => (
                <div key={hour} style={{ position: "absolute", top: 20 + i * 96, left: 4 }}>
                  {hour}
                </div>
              ))}
            </div>

            {/* Day columns */}
            {days.map((d, colIdx) => (
              <div
                key={d.label}
                style={{
                  position: "relative",
                  borderLeft: `1px solid ${roles.outlineVariant}`,
                  background: d.today ? `${roles.primaryContainer}22` : "transparent",
                }}
              >
                {/* Shared free highlight overlay when Compare frees chip activates */}
                {d.today && compareSelected && (
                  <div
                    style={{
                      position: "absolute",
                      left: 8,
                      right: 8,
                      top: 392,
                      height: 80,
                      borderRadius: 16,
                      border: `2px dashed ${roles.tertiary}`,
                      background: `${roles.tertiaryContainer}dd`,
                      color: roles.onTertiaryContainer,
                      padding: "8px 10px",
                      fontSize: 12,
                      fontWeight: 700,
                      zIndex: 2,
                      transform: `scale(${1 + pulse * 0.03})`,
                    }}
                  >
                    Shared free · 12:30 – 13:30
                    <div style={{ fontSize: 11, opacity: 0.85, marginTop: 2 }}>Nadia, Samira &amp; Leo</div>
                  </div>
                )}

                {d.blocks.map((b, blockIdx) => {
                  const enter = staggerEnter(localFrame, fps, 2 + colIdx * 3 + blockIdx * 3, feel);
                  const c = subjectColor(b.col);
                  return (
                    <div
                      key={`${d.label}-${b.title}`}
                      style={{
                        position: "absolute",
                        left: 8,
                        right: 8,
                        top: b.top,
                        height: b.h,
                        borderRadius: 18,
                        background: c.bg,
                        color: c.fg,
                        padding: "10px 12px",
                        display: "flex",
                        flexDirection: "column",
                        justifyContent: "space-between",
                        boxShadow: b.active ? `0 0 0 2.5px ${roles.primary}` : "0 4px 14px rgba(0,0,0,0.16)",
                        transform: `translateY(${interpolate(enter, [0, 1], [24, 0])}px) scale(${interpolate(enter, [0, 1], [0.92, 1]) * (b.active ? 1 + pulse * 0.025 : 1)})`,
                        opacity: enter,
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                        <span style={{ fontSize: 14, fontWeight: 800, letterSpacing: "-0.015em" }}>{b.title}</span>
                        <SubjectIconSvg icon={b.icon} size={17} />
                      </div>
                      <div style={{ fontSize: 12, fontWeight: 600, opacity: 0.82 }}>{b.room}</div>
                    </div>
                  );
                })}
              </div>
            ))}

            {/* Animated live current-time line across the week grid */}
            <div
              style={{
                position: "absolute",
                left: 60,
                right: 0,
                top: nowLineTop,
                height: 2.5,
                background: roles.primary,
                zIndex: 4,
                display: "flex",
                alignItems: "center",
              }}
            >
              <span
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: 999,
                  background: roles.primary,
                  marginLeft: -5,
                  transform: `scale(${1 + pulse * 0.25})`,
                }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

const LiveTimetableDayMobileScreen: React.FC<{
  localFrame: number;
  durationInFrames: number;
  fps: number;
  pulse: number;
  theme: StudioTheme;
}> = ({ localFrame, durationInFrames, fps, pulse, theme }) => {
  const { roles, feel } = theme;
  const cs = subjectColor(0);
  const des = subjectColor(2);
  const math = subjectColor(4);
  const bio = subjectColor(5);

  const scrollY = interpolate(localFrame, [10, Math.max(12, durationInFrames - 8)], [0, -64], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const ringProgress = interpolate(localFrame, [0, durationInFrames], [0.44, 0.72], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const blocks = [
    { time: "09:00", title: "MATH 240 — Linear Algebra", room: "Euler 204", col: math, icon: "MATHS" as const },
    { time: "10:00", title: "CS 201 — Algorithms", room: "Gates 104 · Live", col: cs, icon: "CODE" as const, live: true },
    { time: "11:20", title: "DES 110 — Interaction Design", room: "Studio B", col: des, icon: "DESIGN" as const },
    { time: "12:30", title: "Shared free · Samira & Leo", room: "Campus Coffee Lab", free: true },
    { time: "14:00", title: "BIO 105 — Neuroscience", room: "BioSci 112", col: bio, icon: "SCIENCE" as const },
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", background: roles.surface, color: roles.onSurface }}>
      {/* Week strip */}
      <div style={{ padding: "26px 14px 10px", display: "flex", justifyContent: "space-between", gap: 6, flex: "none" }}>
        {[
          { d: "Mon", n: "12" },
          { d: "Tue", n: "13" },
          { d: "Wed", n: "14", active: true },
          { d: "Thu", n: "15" },
          { d: "Fri", n: "16" },
        ].map((day) => (
          <div
            key={day.d}
            style={{
              flex: 1,
              padding: "8px 4px",
              borderRadius: 16,
              textAlign: "center",
              background: day.active ? roles.primary : roles.surfaceContainer,
              color: day.active ? roles.onPrimary : roles.onSurfaceVariant,
              transform: day.active ? `scale(${1 + pulse * 0.04})` : undefined,
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 600 }}>{day.d}</div>
            <div style={{ fontSize: 16, fontWeight: 800, marginTop: 2 }}>{day.n}</div>
          </div>
        ))}
      </div>

      {/* Live wavy countdown card */}
      <div style={{ padding: "4px 14px 10px", flex: "none" }}>
        <div
          style={{
            borderRadius: 22,
            background: cs.bg,
            color: cs.fg,
            padding: "13px 15px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, opacity: 0.8 }}>Happening now</div>
            <div style={{ fontSize: 17, fontWeight: 800 }}>CS 201 — Algorithms</div>
            <div style={{ fontSize: 12, fontWeight: 600, opacity: 0.82 }}>Gates 104 · Until 11:00</div>
          </div>
          <CircularProgressRing progress={ringProgress} size={58} stroke={4.5} phase={localFrame * 0.16}>
            <span style={{ fontSize: 12, fontWeight: 800 }}>35m</span>
          </CircularProgressRing>
        </div>
      </div>

      {/* Scrolling day timeline */}
      <div style={{ flex: 1, overflow: "hidden", padding: "0 14px" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 10, transform: `translateY(${scrollY}px)` }}>
          {blocks.map((b, idx) => {
            const enter = staggerEnter(localFrame, fps, 4 + idx * 4, feel);
            return (
              <div
                key={b.time}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  transform: `translateY(${interpolate(enter, [0, 1], [22, 0])}px)`,
                  opacity: enter,
                }}
              >
                <span style={{ width: 42, fontSize: 12, fontWeight: 700, color: roles.onSurfaceVariant, flexShrink: 0 }}>
                  {b.time}
                </span>
                <div
                  style={{
                    flex: 1,
                    padding: "12px 13px",
                    borderRadius: 18,
                    background: b.free ? roles.tertiaryContainer : b.col!.bg,
                    color: b.free ? roles.onTertiaryContainer : b.col!.fg,
                    border: b.free ? `1.5px dashed ${roles.tertiary}` : "none",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                  }}
                >
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 800 }}>{b.title}</div>
                    <div style={{ fontSize: 11, fontWeight: 600, opacity: 0.84 }}>{b.room}</div>
                  </div>
                  {b.icon && <SubjectIconSvg icon={b.icon} size={18} />}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <TempoMobileNavBar active="timetable" theme={theme} />
    </div>
  );
};

const LiveChatMeetupsScreen: React.FC<{
  localFrame: number;
  durationInFrames: number;
  fps: number;
  pulse: number;
  theme: StudioTheme;
}> = ({ localFrame, durationInFrames, fps, pulse, theme }) => {
  const { roles, feel } = theme;
  const motion = resolveMotionTokens(feel);
  const rsvpTrigger = Math.round(durationInFrames * 0.4);
  const rsvpEffects = spring({
    frame: Math.max(0, localFrame - rsvpTrigger),
    fps,
    config: motion.effects,
  });
  const tabSwitch = localFrame >= Math.round(durationInFrames * 0.45);
  const chipPress = interpolate(
    localFrame,
    [Math.round(durationInFrames * 0.45) - 3, Math.round(durationInFrames * 0.45), Math.round(durationInFrames * 0.45) + 4],
    [1, 0.93, 1],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );

  const messages = [
    { sender: "Samira", text: "Grabbed a sunny table at Campus Coffee Lab!", time: "10:18", mine: false },
    { sender: "Leo", text: "Heading over right after CS 201 wraps", time: "10:21", mine: false },
    { sender: "Nadia", text: "On my way at 12:30 — see you both!", time: "10:24", mine: true },
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", background: roles.surface, color: roles.onSurface }}>
      {/* Top app bar */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "24px 14px 10px",
          borderBottom: `1px solid ${roles.outlineVariant}`,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <M3eIconButton aria-label="Back">
            <ArrowBackIcon size={20} />
          </M3eIconButton>
          <div>
            <div style={{ fontSize: 17, fontWeight: 800 }}>Studio Squad</div>
            <div style={{ fontSize: 11, color: roles.onSurfaceVariant }}>Nadia, Samira, Leo</div>
          </div>
        </div>
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 5,
            padding: "5px 10px",
            borderRadius: 999,
            background: roles.primaryContainer,
            color: roles.onPrimaryContainer,
            fontSize: 11,
            fontWeight: 700,
          }}
        >
          <LockIcon size={13} />
          X25519
        </span>
      </div>

      {/* Filter chips morphing Chat -> Live pins */}
      <div style={{ padding: "10px 14px 4px", transform: `scale(${chipPress})`, transformOrigin: "left center" }}>
        <M3eFilterChipSet aria-label="Meet-ups view">
          <M3eFilterChip selected={!tabSwitch}>Chat</M3eFilterChip>
          <M3eFilterChip selected={tabSwitch}>Live pins</M3eFilterChip>
          <M3eFilterChip selected={false}>Shared frees</M3eFilterChip>
        </M3eFilterChipSet>
      </div>

      {/* Staggered encrypted chat bubbles + embedded live meet-up pin */}
      <div style={{ flex: 1, overflow: "hidden", padding: "8px 14px", display: "flex", flexDirection: "column", gap: 10 }}>
        {messages.map((m, idx) => {
          const enter = staggerEnter(localFrame, fps, 4 + idx * 7, feel);
          return (
            <div
              key={m.time}
              style={{
                alignSelf: m.mine ? "flex-end" : "flex-start",
                maxWidth: "84%",
                padding: "10px 13px",
                borderRadius: m.mine ? "18px 18px 6px 18px" : "18px 18px 18px 6px",
                background: m.mine ? roles.primaryContainer : roles.surfaceContainerHigh,
                color: m.mine ? roles.onPrimaryContainer : roles.onSurface,
                transform: `translateY(${interpolate(enter, [0, 1], [18, 0])}px) scale(${interpolate(enter, [0, 1], [0.92, 1])})`,
                opacity: enter,
              }}
            >
              {!m.mine && <div style={{ fontSize: 11, fontWeight: 700, color: roles.primary, marginBottom: 2 }}>{m.sender}</div>}
              <div style={{ fontSize: 13, lineHeight: 1.32 }}>{m.text}</div>
            </div>
          );
        })}

        {/* Embedded Meet-up Pin card */}
        <div
          style={{
            marginTop: 4,
            borderRadius: 22,
            padding: "13px 14px",
            background: lerpHexColor(roles.surfaceContainerHighest, roles.tertiaryContainer, rsvpEffects),
            color: lerpHexColor(roles.onSurface, roles.onTertiaryContainer, rsvpEffects),
            border: `1.5px solid ${lerpHexColor(roles.outlineVariant, roles.tertiary, rsvpEffects)}`,
            transform: `scale(${1 + pulse * 0.015})`,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11, fontWeight: 700 }}>
              <LocationPinIcon size={14} filled />
              Active meet-up pin
            </span>
            <span style={{ fontSize: 11, fontWeight: 600, opacity: 0.8 }}>12:30 – 13:45</span>
          </div>
          <div style={{ fontSize: 16, fontWeight: 800 }}>Campus Coffee Lab</div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 10 }}>
            <FriendAvatarStack names={rsvpEffects < 0.45 ? ["Nadia", "Samira"] : ["Nadia", "Samira", "Leo"]} maxVisible={3} />
            <M3eButton variant={rsvpEffects < 0.45 ? "filled" : "tonal"} size="extra-small">
              {rsvpEffects >= 0.45 && (
                <span slot="icon" style={{ display: "inline-flex" }}><CheckIcon size={14} /></span>
              )}
              {rsvpEffects < 0.45 ? "RSVP" : "Going"}
            </M3eButton>
          </div>
        </div>

        {/* Secondary upcoming pin + encrypted composer bar */}
        <div
          style={{
            borderRadius: 18,
            padding: "11px 13px",
            background: roles.surfaceContainer,
            border: `1px solid ${roles.outlineVariant}`,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div>
            <div style={{ fontSize: 13, fontWeight: 700 }}>Main Quad Lawn</div>
            <div style={{ fontSize: 11, color: roles.onSurfaceVariant }}>Study hangout · 15:30 – 17:00</div>
          </div>
          <span style={{ fontSize: 11, fontWeight: 700, color: roles.primary }}>2 going</span>
        </div>
      </div>

      {/* Encrypted message composer */}
      <div
        style={{
          margin: "0 14px 10px",
          padding: "9px 14px",
          borderRadius: 999,
          background: roles.surfaceContainerHigh,
          border: `1px solid ${roles.outlineVariant}`,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          fontSize: 12,
          color: roles.onSurfaceVariant,
        }}
      >
        <span>Message Studio Squad…</span>
        <LockIcon size={14} />
      </div>

      <TempoMobileNavBar active="meetups" theme={theme} />
    </div>
  );
};

const LiveGroupsMobileScreen: React.FC<{
  localFrame: number;
  durationInFrames: number;
  fps: number;
  pulse: number;
  theme: StudioTheme;
}> = ({ localFrame, durationInFrames, fps, pulse, theme }) => {
  const { roles, feel } = theme;
  const chipSwitchFrame = Math.round(durationInFrames * 0.42);
  const showGroups = localFrame >= chipSwitchFrame;
  const chipPress = interpolate(
    localFrame,
    [chipSwitchFrame - 3, chipSwitchFrame, chipSwitchFrame + 4],
    [1, 0.93, 1],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );

  const friends = [
    { name: "Samira Patel", handle: "@samira", status: "Free 12:30 – 14:00", online: true },
    { name: "Leo Chen", handle: "@leo", status: "In CS 201 · Free 12:30", online: true },
    { name: "Priya Nair", handle: "@priya", status: "Free after 13:00", online: false },
  ];

  const squadEnter = staggerEnter(localFrame, fps, 4, feel);

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", background: roles.surface, color: roles.onSurface }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "26px 16px 10px" }}>
        <div>
          <div style={{ fontSize: 21, fontWeight: 800, letterSpacing: "-0.025em" }}>Friends &amp; groups</div>
          <div style={{ fontSize: 12, color: roles.onSurfaceVariant }}>Signed in as @nadia</div>
        </div>
        <M3eButton variant="tonal" size="extra-small">
          <span slot="icon" style={{ display: "inline-flex" }}><PersonAddIcon size={15} /></span>
          Add
        </M3eButton>
      </div>

      {/* Filter chips morphing Friends -> Groups */}
      <div style={{ padding: "2px 16px 10px", transform: `scale(${chipPress})`, transformOrigin: "left center" }}>
        <M3eFilterChipSet aria-label="Circle filter">
          <M3eFilterChip selected={!showGroups}>Friends</M3eFilterChip>
          <M3eFilterChip selected={showGroups}>Groups</M3eFilterChip>
          <M3eFilterChip selected={false}>Shared frees</M3eFilterChip>
        </M3eFilterChipSet>
      </div>

      <div style={{ flex: 1, overflow: "hidden", padding: "0 16px", display: "flex", flexDirection: "column", gap: 11 }}>
        {/* Studio Squad card */}
        <div
          style={{
            borderRadius: 22,
            padding: "14px 15px",
            background: showGroups ? roles.primaryContainer : roles.surfaceContainerHigh,
            color: showGroups ? roles.onPrimaryContainer : roles.onSurface,
            border: `1.5px solid ${showGroups ? roles.primary : roles.outlineVariant}`,
            transform: `translateY(${interpolate(squadEnter, [0, 1], [18, 0])}px) scale(${1 + (showGroups ? pulse * 0.02 : 0)})`,
            opacity: squadEnter,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ fontSize: 16, fontWeight: 800 }}>Studio Squad</div>
            <FriendAvatarStack names={["Nadia", "Samira", "Leo"]} maxVisible={3} />
          </div>
          <div style={{ fontSize: 12, opacity: 0.84, marginTop: 4 }}>Nadia Lin · Samira Patel · Leo Chen</div>
          <div
            style={{
              marginTop: 10,
              padding: "7px 11px",
              borderRadius: 12,
              background: roles.surface,
              color: roles.onSurface,
              fontSize: 12,
              fontWeight: 700,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <span>All 3 free · 12:30 – 13:30</span>
            <span style={{ color: roles.primary }}>1h overlap</span>
          </div>
        </div>

        {/* Staggered friend list */}
        {friends.map((f, idx) => {
          const enter = staggerEnter(localFrame, fps, 8 + idx * 5, feel);
          return (
            <div
              key={f.handle}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "11px 13px",
                borderRadius: 18,
                background: roles.surfaceContainer,
                border: `1px solid ${roles.outlineVariant}`,
                transform: `translateX(${interpolate(enter, [0, 1], [24, 0])}px)`,
                opacity: enter,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                <FriendAvatarStack names={[f.name]} maxVisible={1} />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>{f.name}</div>
                  <div style={{ fontSize: 11, color: roles.onSurfaceVariant }}>{f.status}</div>
                </div>
              </div>
              <M3eButton variant="outlined" size="extra-small">
                Compare
              </M3eButton>
            </div>
          );
        })}

        {/* Quick @handle share card */}
        <div
          style={{
            marginTop: 2,
            borderRadius: 20,
            padding: "12px 14px",
            background: roles.secondaryContainer,
            color: roles.onSecondaryContainer,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div>
            <div style={{ fontSize: 12, fontWeight: 700 }}>Share your Tempo link</div>
            <div style={{ fontSize: 11, opacity: 0.85 }}>tempo.xdan.cc/@nadia</div>
          </div>
          <M3eButton variant="filled" size="extra-small">
            Share
          </M3eButton>
        </div>
      </div>

      <TempoMobileNavBar active="friends" theme={theme} />
    </div>
  );
};

/**
 * Renders a 1:1 live Tempo Web screen natively inside Remotion using real `@m3e/react`
 * components, `web/src/styles/tempo.css`, Tempo icons, and `design/theme.ts` tokens.
 */
export const LiveTempoWebScreen: React.FC<LiveTempoScreenProps> = ({
  view,
  viewport,
  localFrame,
  durationInFrames,
  fps,
  pulse,
  theme,
  hideCheckInButton = false,
}) => {
  const cssVars = colorRolesToCssVars(theme.roles);
  const isDesktop = viewport === "desktop";

  return (
    <div
      data-tempo-feel={theme.feel === "CALM" ? "calm" : "expressive"}
      style={{
        ...cssVars,
        width: isDesktop ? 1280 : 390,
        height: isDesktop ? 800 : 844,
        background: theme.roles.surface,
        color: theme.roles.onSurface,
        fontFamily: '"Outfit", -apple-system, BlinkMacSystemFont, sans-serif',
        overflow: "hidden",
        position: "relative",
        colorScheme: theme.dark ? "dark" : "light",
      }}
    >
      {isDesktop ? (
        <LiveTimetableWeekDesktopScreen
          localFrame={localFrame}
          durationInFrames={durationInFrames}
          fps={fps}
          pulse={pulse}
          theme={theme}
        />
      ) : view === "timetable-day" || view === "timetable-week" ? (
        <LiveTimetableDayMobileScreen
          localFrame={localFrame}
          durationInFrames={durationInFrames}
          fps={fps}
          pulse={pulse}
          theme={theme}
        />
      ) : view === "chat" || view === "meetups" ? (
        <LiveChatMeetupsScreen
          localFrame={localFrame}
          durationInFrames={durationInFrames}
          fps={fps}
          pulse={pulse}
          theme={theme}
        />
      ) : view === "groups" || view === "compare" ? (
        <LiveGroupsMobileScreen
          localFrame={localFrame}
          durationInFrames={durationInFrames}
          fps={fps}
          pulse={pulse}
          theme={theme}
        />
      ) : (
        <LiveNowMobileScreen
          localFrame={localFrame}
          durationInFrames={durationInFrames}
          fps={fps}
          pulse={pulse}
          theme={theme}
          hideCheckInButton={hideCheckInButton}
        />
      )}
    </div>
  );
};

/**
 * Live native Remotion floating card for Scene 4 (Shared frees overlap timeline + M3eButton press).
 */
export const LiveSharedFreesCard: React.FC<{
  localFrame: number;
  durationInFrames: number;
  fps: number;
  pulse: number;
  theme: StudioTheme;
  width?: number;
}> = ({ localFrame, durationInFrames, fps, pulse, theme, width = 440 }) => {
  const { roles, feel, dark } = theme;
  const motion = resolveMotionTokens(feel);
  const enter = spring({ frame: Math.max(0, localFrame - 6), fps, config: motion.spatial });
  const pinTrigger = Math.round(durationInFrames * 0.45);
  const pinEffects = spring({ frame: Math.max(0, localFrame - pinTrigger), fps, config: motion.effects });
  const pressDip = interpolate(localFrame, [pinTrigger - 4, pinTrigger - 1, pinTrigger + 4], [1, 0.96, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const rows = [
    { name: "Nadia", startPct: 24, widthPct: 58, col: subjectColor(0).bg },
    { name: "Samira", startPct: 24, widthPct: 62, col: subjectColor(2).bg },
    { name: "Leo", startPct: 24, widthPct: 42, col: subjectColor(5).bg },
  ];

  const shadow = dark
    ? "0 26px 60px rgba(0, 0, 0, 0.54)"
    : "0 22px 54px rgba(15, 24, 18, 0.2)";

  return (
    <div
      style={{
        width,
        borderRadius: 28,
        background: roles.surfaceContainerHigh,
        color: roles.onSurface,
        border: `1.5px solid ${lerpHexColor(roles.outlineVariant, roles.primary, pinEffects)}`,
        boxShadow: shadow,
        padding: "20px 22px",
        display: "flex",
        flexDirection: "column",
        gap: 13,
        transform: `translateY(${interpolate(enter, [0, 1], [46, 0]) - pulse * 3}px) scale(${interpolate(enter, [0, 1], [0.88, 1]) * pressDip})`,
        opacity: enter,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div>
          <div style={{ fontSize: 13, fontWeight: 700, color: roles.primary }}>Shared frees · Today</div>
          <div style={{ fontSize: 20, fontWeight: 800, letterSpacing: "-0.02em" }}>12:30 – 13:30 overlap</div>
        </div>
        <FriendAvatarStack names={["Nadia", "Samira", "Leo"]} maxVisible={3} />
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {rows.map((r, idx) => {
          const barEnter = staggerEnter(localFrame, fps, 10 + idx * 4, feel);
          return (
            <div key={r.name} style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ width: 56, fontSize: 13, fontWeight: 700, color: roles.onSurfaceVariant }}>{r.name}</span>
              <div style={{ flex: 1, height: 14, borderRadius: 999, background: roles.surfaceContainerLowest, position: "relative", overflow: "hidden" }}>
                <div
                  style={{
                    position: "absolute",
                    left: `${r.startPct}%`,
                    width: `${r.widthPct * barEnter}%`,
                    top: 0,
                    bottom: 0,
                    borderRadius: 999,
                    background: r.col,
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingTop: 4 }}>
        <span style={{ fontSize: 13, fontWeight: 600, color: roles.onSurfaceVariant }}>Studio Squad · 3 free</span>
        <div style={{ transform: `scale(${pressDip})` }}>
          <M3eButton variant={pinEffects < 0.45 ? "filled" : "tonal"} size="small">
            <span slot="icon" style={{ display: "inline-flex" }}>
              {pinEffects < 0.45 ? <LocationPinIcon size={16} filled /> : <CheckIcon size={16} />}
            </span>
            {pinEffects < 0.45 ? "Drop pin" : "Pin dropped"}
          </M3eButton>
        </div>
      </div>
    </div>
  );
};
