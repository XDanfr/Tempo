import { useEffect, useRef } from "react";
import { ExpressiveFeel, ProgressMode } from "../core/model";

interface ConfettiCanvasProps {
  active: boolean;
  dateIso: string;
  feel: ExpressiveFeel;
  progressMode: ProgressMode;
}

const celebratedDatesThisLaunch = new Set<string>();

export function ConfettiCanvas({ active, dateIso, feel, progressMode }: ConfettiCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!active || feel === "CALM" || progressMode === "OFF") return;
    if (celebratedDatesThisLaunch.has(dateIso)) return;
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    celebratedDatesThisLaunch.add(dateIso);
    const width = (canvas.width = canvas.offsetWidth || 360);
    const height = (canvas.height = canvas.offsetHeight || 180);
    const colours = ["#b7f397", "#a2dfff", "#d3bcff", "#ffd59b", "#ffb6c6"];

    const particles = Array.from({ length: 34 }, (_, i) => ({
      x: (width / 34) * i + Math.random() * 12,
      y: -10 - Math.random() * 40,
      vx: (Math.random() - 0.5) * 2.2,
      vy: 1.6 + Math.random() * 2.4,
      size: 5 + Math.random() * 5,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.2,
      color: colours[i % colours.length],
    }));

    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const elapsed = now - start;
      ctx.clearRect(0, 0, width, height);
      const alpha = Math.max(0, 1 - Math.max(0, elapsed - 1500) / 700);
      ctx.globalAlpha = alpha;
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vrot;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 3, p.size, (p.size * 2) / 3);
        ctx.restore();
      }
      if (elapsed < 2200) raf = requestAnimationFrame(tick);
      else ctx.clearRect(0, 0, width, height);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active, dateIso, feel, progressMode]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        pointerEvents: "none",
      }}
    />
  );
}
