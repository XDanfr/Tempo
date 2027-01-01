import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import "@m3e/web/shape";
import { AbsoluteFill, Audio, continueRender, delayRender, interpolate, Sequence, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { resolveStudioTheme, type StudioTheme } from "../themeTokens";
import { lerpColorRoles, resolveMotionTokens } from "../motionTokens";
import { createTraffic } from "./tempo-traffic";
import { sampleTempoGeometry, TEMPO_MOTION_MS, type TempoRect } from "./tempo-brand-motion";
import type { TempoReelProps } from "./types";
import { TempoTrailerOriginal } from "./TempoTrailerOriginal";

const chapters = [
  { title: "When are we all free?", view: "now", theme: "FOREST", card: ".tempo-bento-hero-row .tempo-bento-card" },
  { title: "Your week, in motion.", view: "timetable", theme: "OCEAN", card: ".tempo-block" },
  { title: "Pick up anywhere.", view: "now", theme: "FOREST", card: ".tempo-bento-hero-row .tempo-bento-card", desktop: true },
  { title: "Find time together.", view: "shared", theme: "VIOLET", card: "[data-trailer-free]" },
  { title: "Make the meet-up happen.", view: "meetups", theme: "OCEAN", card: ".tempo-bento-card" },
  { title: "Tempo", view: "logo", theme: "FOREST", card: "" },
] as const;

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const mix = (x: number, a: number, b: number, c: number, d: number) => interpolate(x, [a, b], [c, d], clamp);

function WebSurface({ url, view, theme, frame, card, cardIndex = 0, desktop = false, duration }: {
  url: string; view: string; theme: StudioTheme["preset"]; frame: number; card?: string; cardIndex?: number; desktop?: boolean; duration?: number;
}) {
  const ref = useRef<HTMLIFrameElement>(null);
  const ready = useRef(false);
  const pending = useRef<{ frame: number; handle: number; done: boolean } | null>(null);
  const [cardSize, setCardSize] = useState({ width: 390, height: 180 });
  const src = `${url}/?${new URLSearchParams({ demo: "university", mode: "dark", theme: theme.toLowerCase(), style: "filled", feel: "expressive", fixedTime: "2026-10-14T10:25:00", trailerView: view, ...(card ? { trailerCard: card, cardIndex: String(cardIndex) } : {}) })}`;
  useLayoutEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== ref.current?.contentWindow) return;
      if (event.data?.type === "tempo-ready") {
        ready.current = true;
        if (card && event.data.height) setCardSize({ width: event.data.width, height: event.data.height });
        ref.current?.contentWindow?.postMessage({ type: "tempo-frame", frame: pending.current?.frame ?? 0, assemble: 1, duration }, "*");
      }
      if (event.data?.type === "tempo-frame-done" && pending.current?.frame === event.data.frame && !pending.current.done) {
        pending.current.done = true;
        continueRender(pending.current.handle);
      }
    };
    window.addEventListener("message", onMessage);
    return () => { window.removeEventListener("message", onMessage); };
  }, [card, duration]);
  useLayoutEffect(() => {
    const current = { frame, handle: delayRender("Tempo Web surface"), done: false };
    pending.current = current;
    if (ready.current) ref.current?.contentWindow?.postMessage({ type: "tempo-frame", frame, assemble: 1, duration }, "*");
    return () => { if (!current.done) { current.done = true; continueRender(current.handle); } };
  }, [frame, duration]);
  const width = desktop ? 1280 : 390;
  const height = desktop ? 800 : 760;
  return <div style={{ width: card ? cardSize.width : width, height: card ? cardSize.height : height, overflow: "hidden", background: card ? "transparent" : "#0b0f0a", colorScheme: "dark" }}>
    <iframe ref={ref} title={card ? "Tempo card" : `Tempo ${view}`} src={src} scrolling="no" style={{ width, height, border: 0, display: "block", background: "transparent", colorScheme: "dark" }} />
  </div>;
}

function TrafficBackground({ frame, theme }: { frame: number; theme: StudioTheme }) {
  const traffic = useMemo(() => {
    let seed = 0x5844414e;
    return createTraffic(540, 960, () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; });
  }, []);
  const shapes = ["sunny", "soft-burst", "9-sided-cookie", "puffy"];
  return <AbsoluteFill style={{ overflow: "hidden", background: theme.roles.surface }}>
    <div style={{ position: "absolute", width: 540, height: 960, transform: "scale(2)", transformOrigin: "top left", opacity: .65 }}>
      {traffic.blocks.map((block, i) => {
        const lane = traffic.lanes[block.lane];
        const x = ((block.x + lane.speed * frame / 30 + traffic.track * 10) % traffic.track) - 240;
        return <div key={i} style={{ position: "absolute", left: x, top: lane.y, width: block.width, height: block.height, borderRadius: 16,
          background: block.style === 2 ? "transparent" : block.style === 1 ? theme.roles.surfaceContainer : theme.roles.surfaceContainerLow,
          border: block.style >= 2 ? `2px solid ${theme.roles.secondaryContainer}` : undefined }} />;
      })}
    </div>
    {shapes.map((name, i) => <div key={name} style={{ position: "absolute", left: [-240, 840, -180, 810][i], top: [390, 710, 1230, 1480][i], width: 430, height: 430, opacity: .15,
      transform: `rotate(${frame * (i % 2 ? -.18 : .18) + i * 32}deg) scale(${1 + .025 * Math.sin(frame / 35 + i)})` }}>
      {React.createElement("m3e-shape", { name, style: { display: "block", width: "100%", height: "100%", "--m3e-shape-size": "430px", "--m3e-shape-container-color": i % 2 ? theme.roles.tertiary : theme.roles.primary } })}
    </div>)}
  </AbsoluteFill>;
}

function ScreenChapter({ url, index, theme, duration }: { url: string; index: number; theme: StudioTheme; duration: number }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const chapter = chapters[index];
  const motion = resolveMotionTokens("EXPRESSIVE");
  const enter = spring({ frame: Math.max(0, frame), fps, config: motion.slowSpatial });
  const pop = spring({ frame: Math.max(0, frame - 10), fps, config: motion.spatial });
  const returnIn = mix(frame, duration - 26, duration - 8, 0, 1);
  const p = pop * (1 - .72 * returnIn);
  const side = index % 2 ? 1 : -1;
  const opacity = index ? mix(frame, 0, 12, 0, 1) : 1;
  const handoff = mix(frame, 5, 58, 0, 1);
  const second = spring({ frame: Math.max(0, frame - 24), fps, config: motion.spatial }) * (1 - returnIn);
  return <AbsoluteFill style={{ opacity, overflow: "visible" }}>
    {"desktop" in chapter && <div style={{ position: "absolute", left: 45, top: 700, transformOrigin: "top left", opacity: 1 - handoff,
      transform: `translate(${-950 * handoff}px,${(1 - enter) * 80}px) rotate(${-5 * handoff}deg) scale(.82)` }}>
      <WebSurface key="desktop" url={url} view="timetable" theme={theme.preset} frame={frame} duration={duration} desktop />
    </div>}
    <div style={{ position: "absolute", left: 142 + ("desktop" in chapter ? (1 - handoff) * 210 : 0), top: 320, width: 796, height: 1536, padding: 8, borderRadius: 58,
      background: "#101811", border: `2px solid ${theme.roles.outlineVariant}`, boxShadow: "0 40px 100px #0009, 0 8px 28px #0008",
      overflow: "hidden", transformOrigin: "center center",
      transform: `translate(${side * (1 - enter) * 150}px,${(1 - enter) * 100}px) rotate(${side * (1 - enter) * 7}deg) scale(${(.92 + .08 * enter) * ("desktop" in chapter ? .84 + .16 * handoff : 1)})` }}>
      <div style={{ width: 390, height: 760, borderRadius: 48, overflow: "hidden", transform: "scale(2)", transformOrigin: "top left" }}>
        <WebSurface key={`${chapter.view}-${theme.preset}`} url={url} view={chapter.view} theme={theme.preset} frame={Math.max(0, frame - 8)} duration={duration - 8} />
      </div>
    </div>
    <div style={{ position: "absolute", left: side > 0 ? 415 : 32, top: index % 2 ? 1050 : 800, zIndex: 5,
      opacity: Math.min(1, p * 2), transformOrigin: "top left", transform: `translate(${side * (p - 1) * 220}px,${(1 - p) * 140 + Math.sin(frame / 24) * 7}px) rotate(${side * (4 + .4 * Math.sin(frame / 30)) * p}deg) scale(${.85 + .8 * p})`,
      filter: "drop-shadow(0 20px 30px #0008)" }}>
      <WebSurface key={`card-${chapter.view}-${theme.preset}`} url={url} view={chapter.view} theme={theme.preset} frame={0} card={chapter.card} />
    </div>
    {!("desktop" in chapter) && index !== 3 && <div style={{ position: "absolute", left: side > 0 ? 28 : 530, top: index % 2 ? 710 : 1250, zIndex: 6,
      opacity: Math.min(1, second * 2), transformOrigin: "top left", filter: "drop-shadow(0 18px 26px #0009)",
      transform: `translate(${(1 - second) * side * 130}px,${(1 - second) * 90 + Math.sin(frame / 27) * 5}px) rotate(${-side * 4 * second}deg) scale(${.8 + .48 * second})` }}>
      <WebSurface url={url} view={chapter.view} theme={theme.preset} frame={0}
        card={index === 0 ? ".tempo-bento-card" : chapter.card} cardIndex={index === 0 ? 1 : index === 3 ? 2 : 1} />
    </div>}
  </AbsoluteFill>;
}

function rectPath({ x, y, w, h, r }: TempoRect) {
  if (w <= 0 || h <= 0) return "";
  const q = Math.max(0, Math.min(r, w / 2, h / 2));
  return `M${x + q} ${y} H${x + w - q} Q${x + w} ${y} ${x + w} ${y + q} V${y + h - q} Q${x + w} ${y + h} ${x + w - q} ${y + h} H${x + q} Q${x} ${y + h} ${x} ${y + h - q} V${y + q} Q${x} ${y} ${x + q} ${y} Z`;
}

function BrandFinish() {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = Math.min(1, Math.max(0, (frame / fps) / (TEMPO_MOTION_MS / 1000)));
  const g = sampleTempoGeometry(t);
  const reveal = spring({ frame: Math.max(0, frame - Math.round(fps * 1.3)), fps, config: resolveMotionTokens("EXPRESSIVE").spatial });
  return <AbsoluteFill style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
    <svg viewBox="0 0 108 108" width={510} height={510} style={{ overflow: "visible", filter: "drop-shadow(0 24px 45px #0008)" }}>
      <path d={rectPath(g.backing)} fill="#142718" />
      <g transform={`translate(54 ${54 + g.offsetY}) scale(${g.scaleX} ${g.scaleY}) translate(-54 -54)`}>
        {g.cutMiddle > 0 && <path d={rectPath(g.middleLower)} fill="#79B89D" />}
        {g.cutRight > 0 && <path d={rectPath(g.rightLower)} fill="#79B89D" />}
        <path d={rectPath(g.left)} fill="#B7F397" />
        {g.split && <><path d={rectPath(g.middle)} fill="#B7F397" /><path d={rectPath(g.right)} fill="#B7F397" /></>}
      </g>
    </svg>
    <div style={{ position: "absolute", top: 1218, textAlign: "center", color: "#B7F397", opacity: reveal, transform: `translateY(${(1 - reveal) * 24}px)` }}>
      <div style={{ fontSize: 76, fontWeight: 650, letterSpacing: "-.055em" }}>Tempo</div>
      <div style={{ marginTop: 12, fontSize: 38, fontWeight: 500 }}>tempo.xdan.cc</div>
    </div>
  </AbsoluteFill>;
}

export const Tempo082Trailer: React.FC<TempoReelProps> = props => {
  const frame = useCurrentFrame();
  if (!props.webUrl) return <TempoTrailerOriginal {...props} />;
  const scenes = props.scenes;
  const index = Math.max(0, scenes.findIndex(s => frame >= s.startFrame && frame < s.startFrame + s.durationInFrames));
  const scene = scenes[index];
  const preset = chapters[index].theme;
  const theme = resolveStudioTheme(preset, "DARK", "EXPRESSIVE");
  const previous = index ? resolveStudioTheme(chapters[index - 1].theme, "DARK", "EXPRESSIVE") : theme;
  const blend = mix(frame - scene.startFrame, 0, 18, 0, 1);
  const bgTheme = { ...theme, roles: lerpColorRoles(previous.roles, theme.roles, blend) };
  const local = frame - scene.startFrame;
  const titleOpacity = index === 5 ? 1 : Math.min(index ? mix(local, 0, 9, 0, 1) : 1, mix(local, scene.durationInFrames - 9, scene.durationInFrames, 1, 0));
  return <AbsoluteFill style={{ overflow: "hidden", fontFamily: '"Outfit", sans-serif', color: theme.roles.onSurface }}>
    <style>{`@font-face{font-family:Outfit;src:url('${props.webUrl}/fonts/outfit-variable.woff2') format('woff2');font-weight:100 900;font-display:block}`}</style>
    <TrafficBackground frame={frame} theme={bgTheme} />
    {scenes.map((s, i) => {
      const from = Math.max(0, s.startFrame - (i ? 12 : 0));
      const chapterTheme = resolveStudioTheme(chapters[i].theme, "DARK", "EXPRESSIVE");
      return <Sequence key={s.id} from={from} durationInFrames={s.startFrame + s.durationInFrames - from}>
        {i === 5 ? <BrandFinish /> : <ScreenChapter url={props.webUrl!} index={i} theme={chapterTheme} duration={s.durationInFrames + s.startFrame - from} />}
      </Sequence>;
    })}
    {index < 5 && <div style={{ position: "absolute", zIndex: 20, top: 96, left: 70, right: 70, textAlign: "center", opacity: titleOpacity,
      fontSize: 67, lineHeight: 1.02, fontWeight: 750, letterSpacing: "-.05em", color: theme.roles.onSurface,
      transform: `translateY(${(1 - titleOpacity) * 14}px)` }}>{chapters[index].title}</div>}
    {props.audioUrl && <Audio src={props.audioUrl} />}
  </AbsoluteFill>;
};
