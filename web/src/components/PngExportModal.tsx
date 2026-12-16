import { useEffect, useMemo, useState } from "react";
import { displayDate, minuteLabel, ThemeMode, ThemePreset, Timetable } from "../core/model";
import { ImagePrivacy, scheduleImagePlan } from "../core/schedule";
import { argbToHex, presetColorScheme, subjectForeground, subjectOutline } from "../design/theme";
import { useTempoStore } from "../state/store";
import { ModalSheet } from "./ModalSheet";

interface PngExportModalProps {
  open: boolean;
  timetable: Timetable;
  dateIso: string;
  onClose: () => void;
}

const PRESETS: ThemePreset[] = ["FOREST", "OCEAN", "AMBER", "RED", "VIOLET", "ROSE"];

export function PngExportModal({ open, timetable, dateIso, onClose }: PngExportModalProps) {
  const { info } = useTempoStore();
  const [exportDate, setExportDate] = useState(dateIso);
  const [week, setWeek] = useState(false);
  const [width, setWidth] = useState(1080);
  const [preset, setPreset] = useState<ThemePreset>(timetable.appearance.preset);
  const [themeMode, setThemeMode] = useState<ThemeMode>("SYSTEM");
  const [dimensions, setDimensions] = useState<{ w: number; h: number } | null>(null);
  const [privacy, setPrivacy] = useState<ImagePrivacy>({
    timetableName: true,
    subjectNames: true,
    locations: false,
    notes: false,
  });
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [pngBlob, setPngBlob] = useState<Blob | null>(null);

  useEffect(() => {
    if (open) {
      setExportDate(dateIso);
      setPreset(timetable.appearance.preset);
    }
  }, [open, dateIso, timetable.appearance.preset]);

  const plan = useMemo(
    () => scheduleImagePlan(timetable, exportDate, week, width, privacy),
    [timetable, exportDate, week, width, privacy],
  );

  useEffect(() => {
    if (!open) return;
    const systemDark = typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches;
    const dark = themeMode === "DARK" || (themeMode === "SYSTEM" && systemDark);
    const scheme = presetColorScheme(preset, dark);
    const surfaceArgb = dark ? 0xff11160f : 0xfff8faf6;

    const pad = Math.round(width * 0.045);
    const headerH = 74;
    const dayHeaderH = 38;
    const rowH = 54;
    const rowGap = 8;
    const dayGap = 20;

    let totalHeight = pad * 2 + headerH;
    for (const d of plan.days) {
      totalHeight += dayHeaderH + Math.max(1, d.rows.length) * (rowH + rowGap) + dayGap;
    }

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = totalHeight;
    setDimensions({ w: width, h: totalHeight });
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.fillStyle = scheme.background;
    ctx.fillRect(0, 0, width, totalHeight);

    ctx.fillStyle = scheme.onBackground;
    ctx.font = `700 ${Math.round(width * 0.032)}px Outfit, system-ui, sans-serif`;
    ctx.fillText(plan.title, pad, pad + 34);
    ctx.fillStyle = scheme.onSurfaceVariant;
    ctx.font = `500 ${Math.round(width * 0.018)}px Outfit, system-ui, sans-serif`;
    ctx.fillText(week ? `Week of ${displayDate(plan.days[0].date)}` : displayDate(exportDate), pad, pad + 60);

    let y = pad + headerH;
    const contentW = width - pad * 2;
    const drawRoundRect = (x: number, ry: number, w: number, h: number, r: number) => {
      ctx.beginPath();
      ctx.roundRect(x, ry, w, h, r);
    };

    for (const day of plan.days) {
      ctx.fillStyle = scheme.primary;
      ctx.font = `700 ${Math.round(width * 0.02)}px Outfit, system-ui, sans-serif`;
      ctx.fillText(displayDate(day.date), pad, y + 24);
      y += dayHeaderH;

      if (day.rows.length === 0) {
        ctx.fillStyle = scheme.onSurfaceVariant;
        ctx.font = `500 ${Math.round(width * 0.017)}px Outfit, system-ui, sans-serif`;
        ctx.fillText("Nothing scheduled", pad, y + 28);
        y += rowH + rowGap;
      } else {
        for (const row of day.rows) {
          drawRoundRect(pad, y, contentW, rowH, 16);
          if (row.colour !== null && !row.outlined) {
            ctx.fillStyle = argbToHex(row.colour);
            ctx.fill();
            ctx.fillStyle = subjectForeground(row.colour);
          } else {
            ctx.fillStyle = scheme.surfaceContainerLow;
            ctx.fill();
            ctx.strokeStyle = row.colour !== null ? subjectOutline(row.colour, surfaceArgb) : scheme.outlineVariant;
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.fillStyle = scheme.onSurface;
          }

          ctx.font = `700 ${Math.round(width * 0.019)}px Outfit, system-ui, sans-serif`;
          const label = row.location ? `${row.title} · ${row.location}` : row.title;
          ctx.fillText(label, pad + 18, y + 32);

          const timeStr = `${minuteLabel(row.time.start)}–${minuteLabel(row.time.end)}`;
          ctx.font = `600 ${Math.round(width * 0.016)}px Outfit, system-ui, sans-serif`;
          const tw = ctx.measureText(timeStr).width;
          ctx.fillText(timeStr, pad + contentW - tw - 18, y + 32);

          y += rowH + rowGap;
        }
      }
      y += dayGap;
    }

    let cancelled = false;
    let urlToRevoke: string | null = null;
    canvas.toBlob((blob) => {
      if (!blob) return;
      const nextUrl = URL.createObjectURL(blob);
      if (cancelled) {
        URL.revokeObjectURL(nextUrl);
        return;
      }
      setPngBlob(blob);
      urlToRevoke = nextUrl;
      setPreviewUrl(nextUrl);
    }, "image/png");

    return () => {
      cancelled = true;
      if (urlToRevoke) URL.revokeObjectURL(urlToRevoke);
    };
  }, [open, plan, width, themeMode, preset, week, exportDate]);

  const downloadPng = () => {
    if (!pngBlob) return;
    const url = URL.createObjectURL(pngBlob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${plan.title.replace(/[^\p{L}\p{N} ._-]/gu, "_") || "Tempo"}.png`;
    a.click();
    URL.revokeObjectURL(url);
    info("Saved PNG image");
    onClose();
  };

  const sharePng = async () => {
    if (!pngBlob || !navigator.share) {
      downloadPng();
      return;
    }
    const file = new File([pngBlob], `${plan.title || "Tempo"}.png`, { type: "image/png" });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: plan.title });
        onClose();
      } catch (e) {
        if (typeof e === "object" && e !== null && "name" in e && (e as { name?: unknown }).name === "AbortError") {
          return;
        }
        downloadPng();
      }
    } else {
      downloadPng();
    }
  };

  return (
    <ModalSheet
      open={open}
      onClose={onClose}
      title="Export timetable image"
      subtitle={dimensions ? `${dimensions.w} × ${dimensions.h} px · Rendered locally` : "Rendered locally on your device"}
      maxWidth={600}
      footer={
        <>
          <button type="button" className="tempo-pill-btn outlined" onClick={onClose}>Close</button>
          <button type="button" className="tempo-pill-btn tonal" onClick={downloadPng}>Download PNG</button>
          {typeof navigator !== "undefined" && "share" in navigator && (
            <button type="button" className="tempo-pill-btn" onClick={() => void sharePng()}>Share</button>
          )}
        </>
      }
    >
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
        <div className="tempo-segmented">
          <button type="button" className={`tempo-segmented-btn ${!week ? "is-active" : ""}`} onClick={() => setWeek(false)}>Day</button>
          <button type="button" className={`tempo-segmented-btn ${week ? "is-active" : ""}`} onClick={() => setWeek(true)}>Week</button>
        </div>
        <input
          type="date"
          className="tempo-input"
          style={{ width: "auto" }}
          value={exportDate}
          onChange={(e) => e.target.value && setExportDate(e.target.value)}
        />
        <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13 }}>
          <span>Width</span>
          <input
            type="number"
            min={480}
            max={2048}
            step={40}
            className="tempo-input"
            style={{ width: 92 }}
            value={width}
            onChange={(e) => setWidth(Math.max(480, Math.min(2048, Number(e.target.value) || 1080)))}
          />
        </label>
      </div>

      <div className="tempo-chip-row">
        {PRESETS.map((p) => (
          <button key={p} type="button" className={`tempo-choice-chip ${preset === p ? "is-selected" : ""}`} onClick={() => setPreset(p)}>
            {p[0] + p.slice(1).toLowerCase()}
          </button>
        ))}
        <div className="tempo-segmented">
          {(["SYSTEM", "LIGHT", "DARK"] as ThemeMode[]).map((m) => (
            <button key={m} type="button" className={`tempo-segmented-btn ${themeMode === m ? "is-active" : ""}`} onClick={() => setThemeMode(m)}>
              {m[0] + m.slice(1).toLowerCase()}
            </button>
          ))}
        </div>
      </div>

      <div className="tempo-settings-list">
        <button type="button" className="tempo-settings-row" onClick={() => setPrivacy((p) => ({ ...p, subjectNames: !p.subjectNames }))}>
          <span>Subject and break names</span>
          <span className={`tempo-switch ${privacy.subjectNames ? "is-on" : ""}`}><span className="tempo-switch-thumb" /></span>
        </button>
        <button type="button" className="tempo-settings-row" onClick={() => setPrivacy((p) => ({ ...p, locations: !p.locations }))}>
          <span>Locations</span>
          <span className={`tempo-switch ${privacy.locations ? "is-on" : ""}`}><span className="tempo-switch-thumb" /></span>
        </button>
      </div>
      <p className="tempo-muted" style={{ margin: 0, fontSize: 12 }}>
        Locations and notes start hidden. Review the preview before saving. Colours and dates remain visible.
      </p>

      {previewUrl && (
        <div style={{ borderRadius: 16, overflow: "hidden", border: "1px solid var(--md-sys-color-outline-variant)", maxHeight: 320, overflowY: "auto" }}>
          <img src={previewUrl} alt="Schedule PNG preview" style={{ width: "100%", display: "block" }} />
        </div>
      )}
    </ModalSheet>
  );
}
