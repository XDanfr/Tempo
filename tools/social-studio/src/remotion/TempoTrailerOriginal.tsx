import React from "react";
import "@m3e/web/theme";
import "@m3e/web/button";
import "@m3e/web/chips";
import { M3eButton } from "@m3e/react/button";
import { M3eFilterChip } from "@m3e/react/chips";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { FriendAvatarStack, LocationPinIcon } from "../../../../web/src/components/Icons";
import "../../../../web/src/styles/tempo.css";
import { LiveSharedFreesCard, LiveTempoWebScreen } from "./LiveTempoWebScreens";
import { MorphingMeetupCard } from "./MorphingMeetupCard";
import { MorphingNowCard } from "./MorphingNowCard";
import { colorRolesToCssVars, resolveMotionTokens } from "../motionTokens";
import type { ResolvedReelScene, TempoReelProps } from "./types";

const copy = [
  { top: "GROUP CHAT: 46 MESSAGES", title: "So… when is everyone free?", note: "There has to be an easier way." },
  { top: "YOUR TIMETABLE, UNFOLDED", title: "See your week click into place.", note: "Every class. Every gap. Ready when you are." },
  { top: "PICK UP WHEREVER", title: "Big screen to back pocket.", note: "Your timetable follows the day, across desktop and phone." },
  { top: "THE SOCIAL TIMETABLE", title: "One gap. Three friends. Done.", note: "Shared free time turns “we should hang out” into a real plan." },
  { top: "MAKE IT HAPPEN", title: "Pin a place. See you there.", note: "Keep the plan, the chat, and the time together." },
  { top: "TEMPO 0.8.2", title: "Make room for your people.", note: "Start your timetable at tempo.xdan.cc" },
];

function enter(frame: number, fps: number, delay: number, feel: "CALM" | "EXPRESSIVE") {
  return spring({ frame: Math.max(0, frame - delay), fps, config: resolveMotionTokens(feel).spatial });
}

function Screen({
  view,
  viewport,
  theme,
  frame,
  duration,
  fps,
  pulse,
  width,
}: {
  view: ResolvedReelScene["liveView"];
  viewport: "mobile" | "desktop";
  theme: ResolvedReelScene["theme"];
  frame: number;
  duration: number;
  fps: number;
  pulse: number;
  width: number;
}) {
  const baseWidth = viewport === "desktop" ? 1280 : 390;
  const baseHeight = viewport === "desktop" ? 800 : 844;
  const scale = width / baseWidth;
  return (
    <div
      style={{
        width,
        height: baseHeight * scale,
        position: "relative",
        overflow: "hidden",
        borderRadius: viewport === "desktop" ? 24 : 42,
        border: "1px solid rgba(255,255,255,.24)",
        background: theme.roles.surface,
        boxShadow: "0 42px 100px rgba(5,12,8,.28), 0 8px 24px rgba(5,12,8,.16)",
      }}
    >
      <div style={{ transform: `scale(${scale})`, transformOrigin: "top left", width: baseWidth, height: baseHeight }}>
        <LiveTempoWebScreen
          view={view ?? "now"}
          viewport={viewport}
          localFrame={frame}
          durationInFrames={duration}
          fps={fps}
          pulse={pulse}
          theme={theme}
        />
      </div>
    </div>
  );
}

function SceneVisual({
  index,
  scene,
  frame,
  fps,
  pulse,
}: {
  index: number;
  scene: ResolvedReelScene;
  frame: number;
  fps: number;
  pulse: number;
}) {
  const duration = scene.durationInFrames;
  const theme = scene.theme;
  const f = (delay = 0) => enter(frame, fps, delay, theme.feel);
  const pop = f(3);
  const drift = Math.sin(frame / 19) * 10;
  const desk = (view: ResolvedReelScene["liveView"], width: number, style: React.CSSProperties, delay = 0) => (
    <div style={{ position: "absolute", ...style, opacity: f(delay), transform: `translateY(${interpolate(f(delay), [0, 1], [52, 0]) + drift}px) rotate(${style.rotate ?? "0deg"}) scale(${interpolate(f(delay), [0, 1], [0.91, 1])})` }}>
      <Screen view={view} viewport="desktop" theme={theme} frame={frame} duration={duration} fps={fps} pulse={pulse} width={width} />
    </div>
  );
  const phone = (view: ResolvedReelScene["liveView"], width: number, style: React.CSSProperties, delay = 0) => (
    <div style={{ position: "absolute", ...style, opacity: f(delay), transform: `translateY(${interpolate(f(delay), [0, 1], [68, 0]) + drift}px) rotate(${style.rotate ?? "0deg"}) scale(${interpolate(f(delay), [0, 1], [0.86, 1])})` }}>
      <Screen view={view} viewport="mobile" theme={theme} frame={frame} duration={duration} fps={fps} pulse={pulse} width={width} />
    </div>
  );
  const card = (child: React.ReactNode, style: React.CSSProperties, delay = 8) => (
    <div style={{ position: "absolute", zIndex: 8, opacity: f(delay), transform: `translateY(${interpolate(f(delay), [0, 1], [96, 0]) + Math.sin(frame / 11) * 4}px) scale(${interpolate(f(delay), [0, 1], [0.72, 1])})`, ...style }}>{child}</div>
  );

  if (index === 0) {
    const bubbles = [
      ["Nadia", "When are we all free?", -330, -220, -8],
      ["Samira", "I have a gap after 12:30", 205, -140, 6],
      ["Leo", "Does that work for everyone?", -210, 130, 4],
    ] as const;
    return <>
      {bubbles.map(([name, message, x, y, rotate], i) => (
        <div key={name} style={{ position: "absolute", left: "50%", top: "48%", width: 350, padding: "22px 25px", borderRadius: 28, background: theme.roles.surfaceContainerHigh, color: theme.roles.onSurface, boxShadow: "0 22px 54px rgba(0,0,0,.13)", opacity: f(i * 5), transform: `translate(${x + Math.sin(frame / 14 + i) * 8}px, ${y + interpolate(f(i * 5), [0, 1], [56, 0])}px) rotate(${rotate}deg) scale(${interpolate(f(i * 5), [0, 1], [.84, 1])})` }}>
          <div style={{ color: theme.roles.primary, fontSize: 16, fontWeight: 700, marginBottom: 8 }}>{name}</div>
          <div style={{ fontSize: 25, lineHeight: 1.15, fontWeight: 750 }}>{message}</div>
        </div>
      ))}
      {card(<div style={{ display: "flex", gap: 10, alignItems: "center" }}><M3eFilterChip selected>Find a time</M3eFilterChip><M3eFilterChip selected={false}>Share a pin</M3eFilterChip></div>, { left: "50%", top: "74%", marginLeft: -190 }, 12)}
    </>;
  }

  if (index === 1) return <>
    {desk("timetable-week", 970, { left: "50%", top: "50%", marginLeft: -485, marginTop: -280, zIndex: 2 }, 0)}
    {card(<MorphingNowCard localFrame={frame} durationInFrames={duration} fps={fps} pulse={pulse} theme={theme} width={430} />, { left: "50%", top: "54%", marginLeft: 100 }, 12)}
    {card(<div style={{ background: theme.roles.secondaryContainer, color: theme.roles.onSecondaryContainer, borderRadius: 22, padding: "18px 24px", fontSize: 23, fontWeight: 750 }}>⌁  The week, all in one view</div>, { left: "50%", top: "24%", marginLeft: -400 }, 18)}
  </>;

  if (index === 2) return <>
    {desk("timetable-week", 860, { left: "50%", top: "51%", marginLeft: -455, marginTop: -245, zIndex: 1, rotate: "-4deg" }, 0)}
    {phone("now", 350, { left: "50%", top: "45%", marginLeft: 135, marginTop: -25, zIndex: 4, rotate: "7deg" }, 9)}
    {card(<div style={{ background: theme.roles.primaryContainer, color: theme.roles.onPrimaryContainer, borderRadius: 999, padding: "15px 24px", fontWeight: 750, fontSize: 22 }}>Desktop ↔ phone · in step</div>, { left: "50%", top: "78%", marginLeft: -165 }, 21)}
  </>;

  if (index === 3) return <>
    {phone("groups", 370, { left: "50%", top: "47%", marginLeft: -185, marginTop: -300, zIndex: 1, rotate: "-4deg" }, 0)}
    {card(<LiveSharedFreesCard localFrame={frame} durationInFrames={duration} fps={fps} pulse={pulse} theme={theme} width={510} />, { left: "50%", top: "58%", marginLeft: -245 }, 12)}
    {card(<div style={{ display: "flex", alignItems: "center", gap: 13, padding: "15px 22px", borderRadius: 22, color: theme.roles.onTertiaryContainer, background: theme.roles.tertiaryContainer, fontSize: 19, fontWeight: 750 }}><FriendAvatarStack names={["Nadia", "Samira", "Leo"]} maxVisible={3} /> Three calendars. One free hour.</div>, { left: "50%", top: "32%", marginLeft: -228 }, 20)}
  </>;

  if (index === 4) return <>
    {phone("chat", 380, { left: "50%", top: "47%", marginLeft: -190, marginTop: -290, zIndex: 1, rotate: "3deg" }, 0)}
    {card(<MorphingMeetupCard localFrame={frame} durationInFrames={duration} fps={fps} pulse={pulse} theme={theme} width={500} />, { left: "50%", top: "58%", marginLeft: -240 }, 12)}
    {card(<div style={{ display: "flex", alignItems: "center", gap: 10, padding: "15px 22px", borderRadius: 22, background: theme.roles.surfaceContainerHigh, color: theme.roles.onSurface, fontSize: 21, fontWeight: 750 }}><LocationPinIcon size={22} filled /> Campus Coffee Lab · 12:30</div>, { left: "50%", top: "26%", marginLeft: -210 }, 20)}
  </>;

  return <>
    {desk("timetable-week", 750, { left: "50%", top: "48%", marginLeft: -530, marginTop: -195, zIndex: 1, rotate: "-6deg" }, 0)}
    {phone("groups", 310, { left: "50%", top: "47%", marginLeft: 190, marginTop: -110, zIndex: 2, rotate: "6deg" }, 5)}
    {card(<div style={{ display: "flex", alignItems: "center", gap: 12 }}><span style={{ fontSize: 30 }}>✦</span><span>Tempo 0.8.2</span></div>, { left: "50%", top: "73%", marginLeft: -160, fontSize: 34, fontWeight: 800, color: theme.roles.onPrimaryContainer, background: theme.roles.primaryContainer, borderRadius: 999, padding: "16px 28px" }, 12)}
  </>;
}

export const TempoTrailerOriginal: React.FC<TempoReelProps> = ({ scenes }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const active = scenes.findIndex((scene, i) => frame >= scene.startFrame && frame < scene.startFrame + scene.durationInFrames);
  const index = Math.max(0, active);
  const scene = scenes[index];
  const local = frame - scene.startFrame;
  const next = scenes[index + 1];
  const exit = next ? interpolate(frame, [next.startFrame - 10, next.startFrame + 4], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) : 1;
  const pulse = 0.5 + 0.5 * Math.sin(frame / 8);
  const copyEnter = spring({ frame: Math.max(0, local - 1), fps, config: resolveMotionTokens(scene.theme.feel).spatial });
  const vars = colorRolesToCssVars(scene.theme.roles);
  const text = copy[index];
  const intro = index === 0;
  return (
    <AbsoluteFill style={{ background: scene.theme.roles.surface, color: scene.theme.roles.onSurface, fontFamily: '"Outfit", sans-serif', overflow: "hidden", ...vars }}>
      <AbsoluteFill style={{ opacity: exit, background: `radial-gradient(ellipse at 52% 53%, ${scene.theme.roles.surfaceContainerLow} 0%, ${scene.theme.roles.surface} 68%)` }} />
      <div style={{ position: "absolute", inset: 0, opacity: exit, overflow: "hidden" }}>
        <div style={{ position: "absolute", width: 540, height: 540, borderRadius: "42% 58% 62% 38% / 42% 45% 55% 58%", background: scene.theme.roles.primaryContainer, opacity: .52, left: -230 + Math.sin(frame / 31) * 28, top: 840, transform: `rotate(${frame * .18}deg) scale(${1 + pulse * .025})` }} />
        <div style={{ position: "absolute", width: 420, height: 420, borderRadius: "58% 42% 34% 66% / 61% 52% 48% 39%", background: scene.theme.roles.tertiaryContainer, opacity: .53, right: -175, top: 850, transform: `rotate(${-frame * .14}deg)` }} />
      </div>
      <div style={{ position: "absolute", left: 80, right: 80, top: 112, zIndex: 20, opacity: exit, transform: `translateY(${interpolate(copyEnter, [0, 1], [30, 0])}px)` }}>
        <div style={{ fontSize: 18, fontWeight: 800, letterSpacing: ".14em", color: scene.theme.roles.primary, marginBottom: 19 }}>{text.top}</div>
        <div style={{ maxWidth: 930, fontSize: intro ? 76 : 70, lineHeight: .98, letterSpacing: "-.055em", fontWeight: 820 }}>{text.title}</div>
        <div style={{ marginTop: 19, fontSize: 27, lineHeight: 1.28, maxWidth: 850, color: scene.theme.roles.onSurfaceVariant }}>{text.note}</div>
      </div>
      <div style={{ position: "absolute", inset: 0, opacity: exit }}>
        <SceneVisual index={index} scene={scene} frame={local} fps={fps} pulse={pulse} />
      </div>
      {index === scenes.length - 1 && (
        <div style={{ position: "absolute", zIndex: 20, left: 80, right: 80, bottom: 105, opacity: exit, transform: `translateY(${interpolate(copyEnter, [0, 1], [32, 0])}px)` }}>
          <M3eButton variant="filled" size="large">Open tempo.xdan.cc</M3eButton>
          <span style={{ marginLeft: 18, color: scene.theme.roles.onSurfaceVariant, fontSize: 21 }}>Free on web · Android app available</span>
        </div>
      )}
      <div style={{ position: "absolute", top: 46, right: 64, zIndex: 30, fontSize: 18, fontWeight: 750, color: scene.theme.roles.onSurfaceVariant, opacity: exit }}>TEMPO / 0.8.2</div>
    </AbsoluteFill>
  );
};
