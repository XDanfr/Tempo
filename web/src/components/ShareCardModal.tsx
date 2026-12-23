import { useEffect, useState } from "react";
import {
  downloadPngBlob,
  ensureExportFontsReady,
  sanitizePngFilename,
  shareOrDownloadPng,
} from "../export/canvasCore";
import { useI18n } from "../i18n";
import { useTempoStore } from "../state/store";
import { DownloadIcon, ShareIcon } from "./Icons";
import { ModalSheet } from "./ModalSheet";

export interface ShareCardModalProps {
  open: boolean;
  title: string;
  filenameBase: string;
  renderCanvas: (() => HTMLCanvasElement) | null;
  onClose: () => void;
}

/**
 * Lightweight preview sheet for social share cards (Weekly Recap, Achievement, Handle QR).
 * Pre-renders the PNG blob before the user taps Share so navigator.share({ files })
 * executes synchronously on the user gesture instead of falling back to download.
 */
export function ShareCardModal({
  open,
  title,
  filenameBase,
  renderCanvas,
  onClose,
}: ShareCardModalProps) {
  const { t } = useI18n();
  const { info } = useTempoStore();
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [pngBlob, setPngBlob] = useState<Blob | null>(null);

  useEffect(() => {
    if (!open || !renderCanvas) {
      setPreviewUrl(null);
      setPngBlob(null);
      return;
    }
    let cancelled = false;
    let urlToRevoke: string | null = null;

    const draw = () => {
      if (cancelled) return;
      const canvas = renderCanvas();
      canvas.toBlob((blob) => {
        if (!blob) return;
        const nextUrl = URL.createObjectURL(blob);
        if (cancelled) {
          URL.revokeObjectURL(nextUrl);
          return;
        }
        urlToRevoke = nextUrl;
        setPngBlob(blob);
        setPreviewUrl(nextUrl);
      }, "image/png");
    };

    const fonts = typeof document !== "undefined" ? document.fonts : undefined;
    if (!fonts) {
      draw();
    } else {
      void (async () => {
        await ensureExportFontsReady();
        draw();
      })();
    }

    return () => {
      cancelled = true;
      if (urlToRevoke) URL.revokeObjectURL(urlToRevoke);
    };
  }, [open, renderCanvas]);

  const filename = sanitizePngFilename(filenameBase);

  const handleDownload = () => {
    if (!pngBlob) return;
    downloadPngBlob(pngBlob, filename);
    info(t("export_saved"));
  };

  const handleShare = async () => {
    if (!pngBlob) return;
    const outcome = await shareOrDownloadPng(pngBlob, filename, title);
    if (outcome === "aborted") return;
    if (outcome === "downloaded") {
      info(t("export_saved"));
    }
    onClose();
  };

  return (
    <ModalSheet
      open={open}
      onClose={onClose}
      title={title}
      subtitle="1080 × 1920 px"
      maxWidth={480}
      footer={
        <>
          <button type="button" className="tempo-pill-btn outlined" onClick={onClose}>
            {t("action_close")}
          </button>
          <button
            type="button"
            className="tempo-pill-btn tonal"
            disabled={!pngBlob}
            onClick={handleDownload}
          >
            <DownloadIcon size={17} />
            <span>{t("export_download_png")}</span>
          </button>
          <button
            type="button"
            className="tempo-pill-btn"
            disabled={!pngBlob}
            onClick={() => void handleShare()}
          >
            <ShareIcon size={17} />
            <span>{t("action_share")}</span>
          </button>
        </>
      }
    >
      <div
        className="tempo-export-preview-stage"
        style={{ display: "flex", justifyContent: "center", alignItems: "center", minHeight: 240 }}
      >
        {previewUrl ? (
          <img
            src={previewUrl}
            alt={title}
            style={{
              maxWidth: "100%",
              maxHeight: "min(62vh, 520px)",
              width: "auto",
              height: "auto",
              display: "block",
              borderRadius: 16,
            }}
          />
        ) : (
          <span className="tempo-muted" style={{ fontSize: 13 }}>
            {t("export_modal_subtitle")}
          </span>
        )}
      </div>
    </ModalSheet>
  );
}
