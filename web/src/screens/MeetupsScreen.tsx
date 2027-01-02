import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fromBase64Url, toBase64Url } from "../core/crypto";
import { collectionOwnAppearance, currentMinuteLocal, defaultAppearance, getNow, minuteLabel, ownTimetable, todayIsoLocal } from "../core/model";
import { overview, ScheduleResolver } from "../core/schedule";
import { TempoSwitchRow } from "../components/AccessibleControls";
import { AccountFlowModal } from "../components/AccountFlowModal";
import { ErrorBoundary } from "../components/ErrorBoundary";
import {
  AddIcon,
  AddLocationIcon,
  ArrowBackIcon,
  avatarPastelColour,
  ChatBubbleIcon,
  CheckIcon,
  CloseIcon,
  DirectionsIcon,
  ExpandMoreIcon,
  GroupIcon,
  InfoIcon,
  LocationPinIcon,
  PersonIcon,
  SendNavIcon,
  SpinningShapeBadge,
  TrashIcon,
} from "../components/Icons";
import { ModalSheet } from "../components/ModalSheet";
import { PlusNameBadge, TempoBadges } from "../components/TempoBadges";
import { plusPlugin } from "../plus";
import { t as tStatic, useI18n } from "../i18n";
import {
  cacheDecryptedMedia,
  ChatMessage,
  dmThreadId,
  externalMapUrl,
  fetchThreadMessages,
  FreeSlotData,
  isVisibleChatMessage,
  MapPlace,
  MeetupPin,
  mergeChatMessages,
  messagePreviewText,
  PollData,
  PollResult,
  QUICK_REACTION_EMOJIS,
  resolveActivePins,
  resolvePollResults,
  resolveReactions,
  resolveThreadKey,
  SavedSpotsStore,
  sendThreadMessage,
  truncateReplyPreview,
} from "../services/chat";
import { handleIncomingRtcSignal, loadAndDecryptImage, sendEncryptedImage } from "../services/p2pMedia";
import {
  BlockedStore,
  createGroup,
  fetchFriends,
  fetchGroups,
  FriendPerson,
  GroupSnapshot,
  memberDisplayName,
  refreshOwnGroupEntries,
  removeFriend,
} from "../services/social";
import { runKeyExchange } from "../services/keyExchange";
import { ShareStore } from "../services/shareSync";
import { useAccountStore } from "../state/accountStore";
import { useTempoStore } from "../state/store";
import { buildDemoSocialBundle } from "../demo/demoMode";

const MapPickerModal = lazy(() =>
  import("../components/MapPickerModal").then((m) => ({ default: m.MapPickerModal })),
);

const MAX_VOICE_DURATION_MS = 15_000;
const MAX_VOICE_RAW_BYTES = 32 * 1024;
const GROUP_WINDOW_MS = 3 * 60_000;

function MicIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3M8 21h8" />
    </svg>
  );
}

function PlayIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M8 5.5v13l11-6.5Z" />
    </svg>
  );
}

function PauseIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <rect x="6" y="5" width="4.5" height="14" rx="1.5" />
      <rect x="13.5" y="5" width="4.5" height="14" rx="1.5" />
    </svg>
  );
}

function ReplyIcon({ size = 15 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 14 4 9l5-5" />
      <path d="M20 20v-7a4 4 0 0 0-4-4H4" />
    </svg>
  );
}

function SmileIcon({ size = 15 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M8.5 14.5s1.4 2 3.5 2 3.5-2 3.5-2" />
      <circle cx="9" cy="10" r="0.8" fill="currentColor" />
      <circle cx="15" cy="10" r="0.8" fill="currentColor" />
    </svg>
  );
}

function ImageIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="4" width="18" height="16" rx="3" />
      <circle cx="8.5" cy="9.5" r="1.5" />
      <path d="m21 15-5-5L5 20" />
    </svg>
  );
}

function PollIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 20V10M10 20V4M16 20v-7M22 20v-4" />
    </svg>
  );
}

function SlotIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M8 3v4M16 3v4M3 10h18M9 15l2 2 4-4" />
    </svg>
  );
}

function formatDuration(ms: number): string {
  const sec = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function normalizeWaveform(samples: number[], bars = 28): number[] {
  if (samples.length === 0) return Array.from({ length: bars }, (_, i) => 22 + ((i * 19) % 45));
  const out: number[] = [];
  for (let i = 0; i < bars; i++) {
    const idx = Math.min(samples.length - 1, Math.floor((i / bars) * samples.length));
    out.push(Math.max(8, Math.min(100, Math.round(samples[idx]))));
  }
  return out;
}

function VoiceMessageBubble({
  audioB64,
  audioMime,
  durationMs,
  waveform,
  playLabel,
  pauseLabel,
}: {
  audioB64?: string | null;
  audioMime?: string | null;
  durationMs?: number | null;
  waveform?: number[] | null;
  playLabel: string;
  pauseLabel: string;
}) {
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const urlRef = useRef<string | null>(null);
  const bars = useMemo(() => normalizeWaveform(waveform ?? [], 28), [waveform]);

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
      audioRef.current = null;
    };
  }, []);

  const togglePlay = () => {
    if (!audioB64) return;
    if (!audioRef.current) {
      try {
        const bytes = fromBase64Url(audioB64);
        const buf = new ArrayBuffer(bytes.byteLength);
        new Uint8Array(buf).set(bytes);
        const blob = new Blob([buf], { type: audioMime || "audio/webm" });
        const url = URL.createObjectURL(blob);
        urlRef.current = url;
        const audio = new Audio(url);
        audio.ontimeupdate = () => {
          const total = audio.duration && Number.isFinite(audio.duration) ? audio.duration : (durationMs ?? 1000) / 1000;
          setProgress(total > 0 ? Math.min(1, audio.currentTime / total) : 0);
        };
        audio.onended = () => {
          setPlaying(false);
          setProgress(0);
        };
        audio.onerror = () => setPlaying(false);
        audioRef.current = audio;
      } catch {
        return;
      }
    }
    const audio = audioRef.current;
    if (playing) {
      audio.pause();
      setPlaying(false);
    } else {
      void audio.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    }
  };

  return (
    <div className="tempo-voice-player">
      <button
        type="button"
        className="tempo-voice-play-btn"
        aria-label={playing ? pauseLabel : playLabel}
        onClick={togglePlay}
      >
        {playing ? <PauseIcon size={16} /> : <PlayIcon size={16} />}
      </button>
      <div className="tempo-waveform-bars" aria-hidden="true">
        {bars.map((peak, i) => {
          const active = i / bars.length <= progress && (playing || progress > 0);
          return (
            <span
              key={i}
              className={`tempo-waveform-bar ${active ? "is-active" : ""}`}
              style={{ height: `${Math.max(18, peak)}%` }}
            />
          );
        })}
      </div>
      <span style={{ fontSize: 12, fontWeight: 700, fontVariantNumeric: "tabular-nums", opacity: 0.85, flexShrink: 0 }}>
        {formatDuration(durationMs ?? 0)}
      </span>
    </div>
  );
}

function EncryptedImageBubble({
  threadId,
  msg,
  onOpenLightbox,
  loadingText,
  expiredText,
  p2pBadge,
  ephemeralBadge,
}: {
  threadId: string;
  msg: ChatMessage;
  onOpenLightbox: (src: string, caption: string) => void;
  loadingText: string;
  expiredText: string;
  p2pBadge: string;
  ephemeralBadge: string;
}) {
  const [src, setSrc] = useState<string | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "expired">("loading");
  const mode = msg.payload.transferMode === "p2p" ? "p2p" : "ephemeral";

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;
    setStatus("loading");
    void loadAndDecryptImage(threadId, msg.payload)
      .then((res) => {
        if (cancelled) return;
        if (!res) {
          setStatus("expired");
          return;
        }
        const buf = new ArrayBuffer(res.bytes.byteLength);
        new Uint8Array(buf).set(res.bytes);
        objectUrl = URL.createObjectURL(new Blob([buf], { type: res.mime }));
        setSrc(objectUrl);
        setStatus("ready");
      })
      .catch(() => {
        if (!cancelled) setStatus("expired");
      });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [threadId, msg.payload.mediaId, msg.payload.mediaKey, msg.payload.mediaMime, msg.payload.mediaSha256]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {status === "ready" && src ? (
        <button
          type="button"
          className="tempo-chat-image-wrap"
          onClick={() => onOpenLightbox(src, msg.payload.text ?? "")}
        >
          <img src={src} alt={msg.payload.text || "Encrypted photo"} />
          <span className="tempo-e2ee-media-badge">
            {mode === "p2p" ? p2pBadge : ephemeralBadge}
          </span>
        </button>
      ) : (
        <div
          style={{
            minWidth: 200,
            padding: "18px 14px",
            borderRadius: 14,
            background: "color-mix(in srgb, currentColor 8%, transparent)",
            fontSize: 13,
            textAlign: "center",
          }}
        >
          {status === "loading" ? loadingText : expiredText}
        </div>
      )}
      {msg.payload.text && <div style={{ fontSize: 14 }}>{msg.payload.text}</div>}
    </div>
  );
}

function PollBubble({
  result,
  accountId,
  onVote,
  voteCountLabel,
}: {
  result: PollResult;
  accountId: string;
  onVote: (pollId: string, optionIndex: number) => void;
  voteCountLabel: (count: number) => string;
}) {
  const { poll, optionVoters, uniqueVoters } = result;
  const maxVotes = Math.max(1, ...optionVoters.map((v) => v.length));
  return (
    <div className="tempo-poll-card">
      <strong style={{ fontSize: 15 }}>{poll.question}</strong>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {poll.options.map((opt, idx) => {
          const voters = optionVoters[idx] ?? [];
          const mine = voters.includes(accountId);
          const pct = voters.length === 0 ? 0 : Math.round((voters.length / maxVotes) * 100);
          return (
            <button
              key={idx}
              type="button"
              className={`tempo-poll-option ${mine ? "is-voted" : ""}`}
              onClick={() => onVote(poll.id, idx)}
            >
              <span className="tempo-poll-bar" style={{ width: `${pct}%` }} aria-hidden="true" />
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                {mine && <CheckIcon size={13} />}
                <span>{opt}</span>
              </span>
              <span style={{ fontVariantNumeric: "tabular-nums", opacity: 0.82 }}>{voters.length}</span>
            </button>
          );
        })}
      </div>
      <div style={{ fontSize: 11, opacity: 0.78 }}>
        {voteCountLabel(uniqueVoters.length)}
        {poll.multi ? " · Multi-choice" : ""}
      </div>
    </div>
  );
}

function FreeSlotBubble({
  slot,
  onDropPinForWindow,
  dropPinLabel,
}: {
  slot: FreeSlotData;
  onDropPinForWindow: (slot: FreeSlotData) => void;
  dropPinLabel: string;
}) {
  return (
    <div className="tempo-free-slot-card">
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span style={{ color: "var(--tempo-meetup-teal, #7DD3DB)" }}>
          <SlotIcon size={18} />
        </span>
        <div>
          <strong style={{ fontSize: 14 }}>
            {minuteLabel(slot.startMin)}–{minuteLabel(slot.endMin)}
          </strong>
          <div className="tempo-muted" style={{ fontSize: 11 }}>{slot.dateIso}</div>
        </div>
      </div>
      {slot.note && <div style={{ fontSize: 13 }}>{slot.note}</div>}
      <button
        type="button"
        className="tempo-pill-btn tonal tempo-pressable"
        style={{ height: 34, fontSize: 12, justifyContent: "center", width: "100%" }}
        onClick={() => onDropPinForWindow(slot)}
      >
        <AddLocationIcon size={15} />
        <span>{dropPinLabel}</span>
      </button>
    </div>
  );
}

interface ThreadDescriptor {
  id: string;
  title: string;
  subtitle: string;
  kind: "group" | "dm";
  memberCount: number;
  lastMessages: ChatMessage[];
  activePinsCount: number;
}

function formatClock(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function formatPinWindow(createdMs: number, expiresMs: number): string {
  const now = getNow().getTime();
  const remMin = Math.max(0, Math.round((expiresMs - now) / 60_000));
  const remText =
    remMin >= 60
      ? tStatic("ws_meetups_rem_hm", { hours: Math.floor(remMin / 60), mins: remMin % 60 })
      : tStatic("ws_meetups_rem_m", { mins: remMin });
  return `${formatClock(createdMs)}–${formatClock(expiresMs)} · ${remText}`;
}

function decodeThreadIdParam(raw?: string | null): string | null {
  if (!raw) return null;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export function MeetupsScreen({ threadId, navigate }: { threadId?: string | null; navigate?: (to: string) => void }) {
  const { t, tp } = useI18n();
  const { collection, demoMode, demoVariant, setImmersiveThread, info } = useTempoStore();
  const { accountId: storeAccountId, vaultKey: storeVaultKey, accountStatus, syncNow } = useAccountStore();
  const isBanned = accountStatus?.ban?.active === true;
  const demoSocial = useMemo(
    () => (demoMode ? buildDemoSocialBundle(demoVariant ?? "university") : null),
    [demoMode, demoVariant],
  );
  const accountId = demoSocial ? demoSocial.accountId : storeAccountId;
  const vaultKey = demoSocial ? "demo-vault-key" : storeVaultKey;

  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [plusModalOpen, setPlusModalOpen] = useState(false);
  const [threadsList, setThreadsList] = useState<ThreadDescriptor[]>([]);
  const [threadsStatus, setThreadsStatus] = useState<"idle" | "loading" | "loaded" | "error">("idle");
  const [groups, setGroups] = useState<GroupSnapshot[]>([]);
  const [savedSpots, setSavedSpots] = useState<MapPlace[]>([]);
  const [memberNames, setMemberNames] = useState<Record<string, string>>({});
  const [memberBadges, setMemberBadges] = useState<Record<string, string[]>>({});
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pinDeckIdx, setPinDeckIdx] = useState(0);
  const [composer, setComposer] = useState("");
  const [sending, setSending] = useState(false);
  const [mapPickerOpen, setMapPickerOpen] = useState(false);
  const [dropPinThreadId, setDropPinThreadId] = useState<string | null>(null);
  const [threadPickOpen, setThreadPickOpen] = useState(false);
  const [threadInfoOpen, setThreadInfoOpen] = useState(false);
  const [createGroupOpen, setCreateGroupOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [showJumpToLatest, setShowJumpToLatest] = useState(false);

  // M3 Expressive messaging state
  const [blockedIds, setBlockedIds] = useState<string[]>([]);
  const [mutedIds, setMutedIds] = useState<string[]>([]);
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [replyingTo, setReplyingTo] = useState<{ messageId: string; senderId: string; senderName: string; preview: string } | null>(null);
  const [openReactionMsgId, setOpenReactionMsgId] = useState<string | null>(null);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [attachOpen, setAttachOpen] = useState(false);
  const [sendFlying, setSendFlying] = useState(false);
  const [lightbox, setLightbox] = useState<{ src: string; caption: string } | null>(null);

  // Photo staging state
  const [stagedPhoto, setStagedPhoto] = useState<{ file: File; previewUrl: string } | null>(null);
  const [sendingPhoto, setSendingPhoto] = useState(false);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  // Voice recording state
  const [recording, setRecording] = useState(false);
  const [recElapsedMs, setRecElapsedMs] = useState(0);
  const [slideCancelHint, setSlideCancelHint] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recStreamRef = useRef<MediaStream | null>(null);
  const recChunksRef = useRef<Blob[]>([]);
  const recSamplesRef = useRef<number[]>([]);
  const recStartedAtRef = useRef(0);
  const recTimerRef = useRef<number | null>(null);
  const recAudioCtxRef = useRef<AudioContext | null>(null);
  const recAnalyserRef = useRef<AnalyserNode | null>(null);
  const recTimeBufRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const recCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const recRafRef = useRef<number | null>(null);
  const recLevelsRef = useRef<number[]>(Array(28).fill(0.08));
  const recLastShiftAtRef = useRef(0);
  const recRecorderBarRef = useRef<HTMLDivElement | null>(null);
  const recHoldActiveRef = useRef(false);
  const recPointerStartXRef = useRef<number | null>(null);
  const recGestureStartAtRef = useRef(0);
  const recCanceledBySlideRef = useRef(false);
  const recSuppressNextClickRef = useRef(false);
  const recWindowCleanupRef = useRef<(() => void) | null>(null);

  // Quick Poll modal state
  const [pollModalOpen, setPollModalOpen] = useState(false);
  const [pollQuestion, setPollQuestion] = useState("");
  const [pollOptions, setPollOptions] = useState<string[]>(["", ""]);
  const [pollMulti, setPollMulti] = useState(false);

  // Share Free Window modal state
  const [freeSlotOpen, setFreeSlotOpen] = useState(false);
  const [freeSlotNote, setFreeSlotNote] = useState("");
  const [freeSlotStartMin, setFreeSlotStartMin] = useState(600);
  const [freeSlotEndMin, setFreeSlotEndMin] = useState(660);
  const [freeSlotMode, setFreeSlotMode] = useState<"preset" | "custom">("custom");

  const messagesScrollRef = useRef<HTMLDivElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const msgNodeRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const isNearBottomRef = useRef(true);
  const initialScrollDoneRef = useRef(false);
  const forceScrollNextRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    void BlockedStore.list().then((lists) => {
      if (!cancelled) {
        setBlockedIds(lists.blocked);
        setMutedIds(lists.muted);
      }
    });
    return () => { cancelled = true; };
  }, []);

  // Cleanup staged photo preview URL and recording resources on unmount
  useEffect(() => {
    return () => {
      if (stagedPhoto?.previewUrl) URL.revokeObjectURL(stagedPhoto.previewUrl);
    };
  }, [stagedPhoto]);

  const stopRecordingCleanup = useCallback(() => {
    if (recWindowCleanupRef.current) {
      recWindowCleanupRef.current();
      recWindowCleanupRef.current = null;
    }
    if (recRafRef.current !== null) {
      window.cancelAnimationFrame(recRafRef.current);
      recRafRef.current = null;
    }
    if (recTimerRef.current !== null) {
      window.clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }
    recStreamRef.current?.getTracks().forEach((tr) => tr.stop());
    recStreamRef.current = null;
    if (recAudioCtxRef.current) {
      void recAudioCtxRef.current.close().catch(() => undefined);
      recAudioCtxRef.current = null;
    }
    recAnalyserRef.current = null;
    recTimeBufRef.current = null;
    recLevelsRef.current = Array(28).fill(0.08);
    recHoldActiveRef.current = false;
    recPointerStartXRef.current = null;
    if (recRecorderBarRef.current) recRecorderBarRef.current.style.transform = "";
    mediaRecorderRef.current = null;
    setSlideCancelHint(false);
    setRecording(false);
    setRecElapsedMs(0);
  }, []);

  useEffect(() => () => stopRecordingCleanup(), [stopRecordingCleanup]);

  // 60fps requestAnimationFrame RMS voice visualizer drawn directly to <canvas>
  useEffect(() => {
    if (!recording) return;
    const canvas = recCanvasRef.current;
    if (!canvas) return;
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext("2d");
    } catch {
      ctx = null;
    }
    if (!ctx) return;

    const BAR_COUNT = 28;
    const GAP = 2.5;
    let active = true;
    recLastShiftAtRef.current = performance.now();

    const draw = (now: number) => {
      if (!active) return;
      const analyser = recAnalyserRef.current;
      const timeBuf = recTimeBufRef.current;
      let target = 0.1;
      if (analyser && timeBuf) {
        analyser.getByteTimeDomainData(timeBuf);
        let sum = 0;
        for (let i = 0; i < timeBuf.length; i++) {
          const norm = (timeBuf[i] - 128) / 128;
          sum += norm * norm;
        }
        const rms = Math.sqrt(sum / Math.max(1, timeBuf.length));
        const perceptual = Math.min(1, Math.sqrt(Math.min(1, rms * 4.2)));
        target = Math.max(0.08, perceptual);
      }

      const levels = recLevelsRef.current;
      // Fast attack, gentle release decay on newest live bar
      const tailIdx = BAR_COUNT - 1;
      const prevTail = levels[tailIdx] ?? 0.08;
      const coeff = target > prevTail ? 0.68 : 0.2;
      levels[tailIdx] = prevTail + (target - prevTail) * coeff;

      // Shift waveform history roughly every 68ms & record waveform payload sample
      if (now - recLastShiftAtRef.current >= 68) {
        recLastShiftAtRef.current = now;
        for (let i = 0; i < tailIdx; i++) {
          levels[i] = levels[i + 1];
        }
        recSamplesRef.current.push(Math.round(Math.max(8, Math.min(100, target * 100))));
      }

      // Draw crisp DPR-scaled capsule bars with zero React state churn
      const rect = canvas.getBoundingClientRect();
      const cssW = Math.max(1, Math.round(rect.width || 160));
      const cssH = Math.max(1, Math.round(rect.height || 28));
      const dpr = window.devicePixelRatio || 1;
      const targetW = Math.round(cssW * dpr);
      const targetH = Math.round(cssH * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);
      const barW = Math.max(2, (cssW - GAP * (BAR_COUNT - 1)) / BAR_COUNT);
      const color = getComputedStyle(canvas).color || "#b3261e";
      ctx.fillStyle = color;

      for (let i = 0; i < BAR_COUNT; i++) {
        const amp = Math.max(0.12, Math.min(1, levels[i] ?? 0.12));
        const h = Math.max(4, amp * (cssH - 2));
        const x = i * (barW + GAP);
        const y = (cssH - h) / 2;
        const r = Math.min(barW / 2, h / 2);
        ctx.beginPath();
        if (typeof ctx.roundRect === "function") {
          ctx.roundRect(x, y, barW, h, r);
        } else {
          ctx.rect(x, y, barW, h);
        }
        ctx.fill();
      }

      recRafRef.current = window.requestAnimationFrame(draw);
    };

    recRafRef.current = window.requestAnimationFrame(draw);
    return () => {
      active = false;
      if (recRafRef.current !== null) {
        window.cancelAnimationFrame(recRafRef.current);
        recRafRef.current = null;
      }
    };
  }, [recording]);

  const activeThreadId = useMemo(() => decodeThreadIdParam(threadId), [threadId]);
  const visibleThreadsList = useMemo(
    () =>
      threadsList.filter((item) => {
        if (item.kind !== "dm" || !accountId) return true;
        const otherId = item.id.split(":").slice(1).find((id) => id !== accountId);
        return !otherId || !blockedIds.includes(otherId);
      }),
    [threadsList, blockedIds, accountId],
  );
  const activeThread = useMemo(
    () => (activeThreadId ? visibleThreadsList.find((item) => item.id === activeThreadId) ?? null : null),
    [visibleThreadsList, activeThreadId],
  );
  const resolvedThreadId = activeThread?.id ?? null;
  const activeThreadIdRef = useRef<string | null>(null);
  activeThreadIdRef.current = resolvedThreadId;

  const openThread = useCallback(
    (id: string) => {
      navigate?.(`/meetups/${encodeURIComponent(id)}`);
    },
    [navigate],
  );

  const appearance = collection ? collectionOwnAppearance(collection) : defaultAppearance();
  const activeOwn = collection ? ownTimetable(collection) : null;
  const todayIso = todayIsoLocal();
  const minute = currentMinuteLocal();
  const isDark =
    appearance.mode === "DARK" ||
    (appearance.mode === "SYSTEM" &&
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches);

  const ownFreeBlock = useMemo(() => {
    if (!activeOwn) return null;
    const ov = overview(activeOwn, todayIso, minute);
    return ov.current?.kind === "free" ? ov.current : null;
  }, [activeOwn, todayIso, minute]);

  const todayFreeWindows = useMemo(() => {
    if (!activeOwn) return [];
    return ScheduleResolver.resolveDate(activeOwn, todayIso)
      .filter((b) => b.kind === "free" && b.time.end > minute)
      .map((b) => ({
        start: Math.max(b.time.start, minute),
        end: b.time.end,
        isNow: b.time.start <= minute && b.time.end > minute,
      }))
      .filter((w) => w.end - w.start >= 5);
  }, [activeOwn, todayIso, minute]);

  useEffect(() => {
    let cancelled = false;
    void SavedSpotsStore.list()
      .then((spots) => {
        if (!cancelled) setSavedSpots(spots);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  // Sync immersive header/nav hiding only when a resolved thread is open
  useEffect(() => {
    setImmersiveThread(Boolean(accountId && vaultKey && activeThread));
    return () => setImmersiveThread(false);
  }, [accountId, vaultKey, activeThread, setImmersiveThread]);

  // Listen for top-bar Drop Pin button trigger
  useEffect(() => {
    if (!accountId || !vaultKey) return;
    const onDropPin = () => {
      if (resolvedThreadId) {
        setDropPinThreadId(resolvedThreadId);
        setMapPickerOpen(true);
      } else if (threadsList.length === 1) {
        setDropPinThreadId(threadsList[0].id);
        setMapPickerOpen(true);
      } else if (threadsList.length > 1) {
        setThreadPickOpen(true);
      } else {
        setError(t("ws_meetups_need_friend_pin"));
      }
    };
    window.addEventListener("tempo:open-drop-pin", onDropPin);
    return () => window.removeEventListener("tempo:open-drop-pin", onDropPin);
  }, [accountId, vaultKey, resolvedThreadId, threadsList]);

  const loadThreads = async (isCancelled?: () => boolean, opts?: { silent?: boolean }) => {
    if (!accountId || !vaultKey) return;
    if (!opts?.silent) setThreadsStatus("loading");
    try {
      let [fSnap, gList]: [{ friends: FriendPerson[] }, GroupSnapshot[]] = await Promise.all([
        fetchFriends(vaultKey, accountId),
        fetchGroups(),
      ]);
      if (isCancelled?.()) return;
      // Exchange/repair encryption keys, then re-fetch if anything was
      // applied so profiles, group entries and thread keys below resolve
      // with the fresh keys instead of only on next mount.
      const exchange = await runKeyExchange(accountId, vaultKey, fSnap.friends, gList);
      if (isCancelled?.()) return;
      if (exchange.appliedProfileKeys > 0 || exchange.appliedGroupKeys > 0) {
        [fSnap, gList] = await Promise.all([fetchFriends(vaultKey, accountId), fetchGroups()]);
        if (isCancelled?.()) return;
      }
      if (exchange.pinningWarnings.length > 0) {
        setError(t("ws_key_change_warning"));
      }
      await refreshOwnGroupEntries(gList, accountId, collection?.profileName);
      if (isCancelled?.()) return;
      setGroups(gList);
      const names: Record<string, string> = { [accountId]: collection?.profileName || t("nav_you") };
      const badgesMap: Record<string, string[]> = {};
      for (const f of fSnap.friends) {
        names[f.accountId] = f.profile?.name || f.displayName || t("ws_friend_fallback");
        if (f.badges?.length) badgesMap[f.accountId] = f.badges;
      }
      for (const g of gList) {
        for (const m of g.members) {
          if (m.accountId === accountId) continue;
          const label = memberDisplayName(m);
          if (label !== "Member" || !names[m.accountId]) names[m.accountId] = label;
        }
      }
      setMemberNames(names);
      setMemberBadges(badgesMap);

      const list: ThreadDescriptor[] = [
        ...gList.map((g) => ({
          id: g.id,
          title: g.name,
          subtitle: t("ws_group_e2ee"),
          kind: "group" as const,
          memberCount: g.members.length,
          lastMessages: [],
          activePinsCount: 0,
        })),
        ...fSnap.friends.map((f) => ({
          id: dmThreadId(accountId, f.accountId),
          title: f.profile?.name || f.displayName || t("ws_friend_fallback"),
          subtitle: f.handle ? t("ws_dm_handle_e2ee", { handle: f.handle }) : t("ws_dm_e2ee"),
          kind: "dm" as const,
          memberCount: 2,
          lastMessages: [],
          activePinsCount: 0,
        })),
      ];

      const enriched = await Promise.all(
        list.map(async (item) => {
          try {
            const key = await resolveThreadKey(accountId, vaultKey, item.id);
            if (!key) return item;
            const msgs = await fetchThreadMessages(item.id, key, []);
            const visible = msgs.filter(isVisibleChatMessage);
            const activeP = resolveActivePins(msgs);
            return {
              ...item,
              lastMessages: visible.slice(-2),
              activePinsCount: activeP.length,
            };
          } catch {
            return item;
          }
        }),
      );
      if (!isCancelled?.()) {
        setThreadsList(enriched);
        setThreadsStatus("loaded");
      }
    } catch (e) {
      if (!isCancelled?.()) {
        setError(e instanceof Error ? e.message : t("ws_meetups_load_threads_error"));
        setThreadsStatus("error");
      }
    }
  };

  useEffect(() => {
    if (demoSocial) {
      const nowMs = getNow().getTime();
      setGroups(demoSocial.groups);
      setMemberNames(demoSocial.memberNames);
      const list: ThreadDescriptor[] = [
        ...demoSocial.groups.map((g) => {
          const msgs = demoSocial.threads[g.id] ?? [];
          const visible = msgs.filter(isVisibleChatMessage);
          return {
            id: g.id,
            title: g.name,
            subtitle: t("ws_group_e2ee"),
            kind: "group" as const,
            memberCount: g.members.length,
            lastMessages: visible.slice(-2),
            activePinsCount: resolveActivePins(msgs, nowMs).length,
          };
        }),
        ...demoSocial.friends.friends.map((f) => {
          const tid = dmThreadId(demoSocial.accountId, f.accountId);
          const msgs = demoSocial.threads[tid] ?? [];
          const visible = msgs.filter(isVisibleChatMessage);
          return {
            id: tid,
            title: f.profile?.name || f.displayName || t("ws_friend_fallback"),
            subtitle: f.handle ? t("ws_dm_handle_e2ee", { handle: f.handle }) : t("ws_dm_e2ee"),
            kind: "dm" as const,
            memberCount: 2,
            lastMessages: visible.slice(-2),
            activePinsCount: resolveActivePins(msgs, nowMs).length,
          };
        }),
      ];
      setThreadsList(list);
      setThreadsStatus("loaded");
      return;
    }
    if (!accountId || !vaultKey) {
      setThreadsList([]);
      setThreadsStatus("idle");
      return;
    }
    let cancelled = false;
    void loadThreads(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [demoSocial, accountId, vaultKey]);

  // Visible-tab ETag polling every 4s while a resolved thread is open, plus an
  // immediate poll on window focus / tab foreground: switching back to
  // this window does not fire visibilitychange when the tab stayed
  // "visible" (side-by-side or overlapping windows), so without the focus
  // trigger a just-sent message from the other side could sit unseen for
  // most of the poll interval and read as "needs a refresh".
  useEffect(() => {
    if (demoSocial && resolvedThreadId) {
      setMessages(demoSocial.threads[resolvedThreadId] ?? []);
      setPinDeckIdx(0);
      setShowJumpToLatest(false);
      isNearBottomRef.current = true;
      initialScrollDoneRef.current = false;
      forceScrollNextRef.current = false;
      return;
    }
    if (!accountId || !vaultKey || !resolvedThreadId) return;
    let cancelled = false;
    let currentMsgs: ChatMessage[] = [];
    setMessages([]);
    setPinDeckIdx(0);
    setReplyingTo(null);
    setOpenReactionMsgId(null);
    setAttachOpen(false);
    setShowJumpToLatest(false);
    isNearBottomRef.current = true;
    initialScrollDoneRef.current = false;
    forceScrollNextRef.current = false;

    const poll = async () => {
      if (cancelled || document.visibilityState !== "visible") return;
      try {
        const key = await resolveThreadKey(accountId, vaultKey, resolvedThreadId);
        if (!key || cancelled) return;
        const next = await fetchThreadMessages(resolvedThreadId, key, currentMsgs);
        if (!cancelled) {
          currentMsgs = next;
          // Handle hidden WebRTC signaling messages for P2P image transfer
          for (const msg of next) {
            if (msg.payload.type === "rtc_signal" && msg.senderId !== accountId) {
              void handleIncomingRtcSignal(msg, accountId, key, (mediaId, encBytes) => {
                const imgMsg = currentMsgs.find((m) => m.payload.type === "image" && m.payload.mediaId === mediaId);
                if (imgMsg?.payload.mediaKey) {
                  void import("../services/p2pMedia")
                    .then(({ decryptAndVerifyImage }) =>
                      decryptAndVerifyImage(encBytes, imgMsg.payload.mediaKey!, imgMsg.payload.mediaSha256),
                    )
                    .then((plain) => cacheDecryptedMedia(mediaId, plain, imgMsg.payload.mediaMime || "image/jpeg"))
                    .then(() => {
                      if (!cancelled) setMessages((prev) => [...prev]);
                    })
                    .catch(() => undefined);
                }
              });
            }
          }
          // Merge into current state rather than replacing it: an
          // optimistic send that landed while this poll was in flight is
          // not in `next` yet and must not vanish from view.
          setMessages((prev) =>
            mergeChatMessages(prev.filter((m) => m.threadId === resolvedThreadId), next),
          );
        }
      } catch {
        // transient poll error
      }
    };

    void poll();
    const interval = window.setInterval(() => void poll(), 4000);
    const onVis = () => { if (document.visibilityState === "visible") void poll(); };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("focus", onVis);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("focus", onVis);
    };
  }, [accountId, vaultKey, resolvedThreadId]);

  // Thread list previews otherwise only load on mount: refresh them when
  // the window regains focus while no thread is open, so returning to
  // Tempo shows new-message previews without a manual refresh.
  useEffect(() => {
    if (demoSocial || !accountId || !vaultKey || activeThreadId) return;
    let cancelled = false;
    const onFocus = () => {
      if (document.visibilityState === "visible") void loadThreads(() => cancelled, { silent: true });
    };
    document.addEventListener("visibilitychange", onFocus);
    window.addEventListener("focus", onFocus);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onFocus);
      window.removeEventListener("focus", onFocus);
    };
    // loadThreads reads accountId/vaultKey/collection from closure; the
    // account deps below rebind it when those change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId, vaultKey, activeThreadId]);

  const activePins = useMemo(() => resolveActivePins(messages, getNow().getTime()), [messages]);
  const reactionsMap = useMemo(() => resolveReactions(messages), [messages]);
  const pollResults = useMemo(() => resolvePollResults(messages), [messages]);
  const visibleMessages = useMemo(
    () => messages.filter(isVisibleChatMessage),
    [messages],
  );
  const lastVisibleMessageId = visibleMessages[visibleMessages.length - 1]?.id ?? null;

  const scrollToLatest = useCallback((requestedBehavior: "auto" | "smooth" = "smooth") => {
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const behavior: ScrollBehavior =
      requestedBehavior === "smooth" && !prefersReducedMotion ? "smooth" : "auto";
    const container = messagesScrollRef.current;
    const anchor = messagesEndRef.current;

    if (container && typeof container.scrollTo === "function") {
      container.scrollTo({ top: container.scrollHeight, behavior });
    } else if (anchor && typeof anchor.scrollIntoView === "function") {
      anchor.scrollIntoView({ block: "end", behavior });
    } else if (container) {
      container.scrollTop = container.scrollHeight;
    }
    isNearBottomRef.current = true;
    setShowJumpToLatest(false);
  }, []);

  useEffect(() => {
    if (!resolvedThreadId || visibleMessages.length === 0) return;
    if (!initialScrollDoneRef.current) {
      initialScrollDoneRef.current = true;
      forceScrollNextRef.current = false;
      scrollToLatest("auto");
      return;
    }
    if (forceScrollNextRef.current || isNearBottomRef.current) {
      forceScrollNextRef.current = false;
      scrollToLatest("smooth");
    } else {
      setShowJumpToLatest(true);
    }
  }, [resolvedThreadId, visibleMessages.length, lastVisibleMessageId, scrollToLatest]);

  const handleMessagesScroll = () => {
    const el = messagesScrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom <= 80;
    isNearBottomRef.current = nearBottom;
    setShowJumpToLatest(!nearBottom && visibleMessages.length > 0);
  };
  const activeThreadsOnly = useMemo(
    () => visibleThreadsList.filter((t) => t.lastMessages.length > 0 || t.activePinsCount > 0),
    [visibleThreadsList],
  );

  // Signed-out OR Vault-Locked gate card matching FriendsScreen & Android
  if (!accountId || !vaultKey) {
    const isLocked = Boolean(accountId && !vaultKey);
    return (
      <div className="tempo-narrow-centered">
        <section className="tempo-account-gate tempo-stagger" style={{ ["--i" as string]: 0 }}>
          <SpinningShapeBadge size={56}>
            <GroupIcon size={24} filled />
          </SpinningShapeBadge>
          <div>
            <h2 style={{ margin: "0 0 6px", fontSize: 21, fontWeight: 700 }}>
              {isLocked ? t("ws_gate_unlock_title") : t("ws_gate_need_account_title")}
            </h2>
            <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, opacity: 0.88 }}>
              {isLocked
                ? t("ws_gate_unlock_desc")
                : t("ws_meetups_gate_desc")}
            </p>
          </div>
          <button
            type="button"
            className="tempo-pill-btn tempo-pressable"
            style={{
              background: "var(--md-sys-color-on-primary-container)",
              color: "var(--md-sys-color-primary-container)",
              justifyContent: "center",
              height: 44,
              padding: "0 20px",
            }}
            onClick={() => (isLocked ? navigate?.("/you") : setAccountModalOpen(true))}
          >
            <PersonIcon size={17} />
            <span>{isLocked ? t("ws_gate_open_profile") : t("ws_gate_setup_account")}</span>
          </button>
        </section>
        <AccountFlowModal open={accountModalOpen} onClose={() => setAccountModalOpen(false)} />
      </div>
    );
  }

  const triggerSendFly = () => {
    setSendFlying(true);
    window.setTimeout(() => setSendFlying(false), 400);
  };

  const scrollToMessage = (messageId: string) => {
    const node = msgNodeRefs.current.get(messageId);
    if (!node) return;
    if (typeof node.scrollIntoView === "function") {
      node.scrollIntoView({ block: "center", behavior: "smooth" });
    }
    setHighlightedMsgId(messageId);
    window.setTimeout(() => {
      setHighlightedMsgId((cur) => (cur === messageId ? null : cur));
    }, 1500);
  };

  const sendPayload = async (
    targetThreadId: string,
    payload: ChatMessage["payload"],
    options?: { scroll?: boolean; clearReply?: boolean },
  ): Promise<ChatMessage | null> => {
    const key = await resolveThreadKey(accountId, vaultKey, targetThreadId);
    if (!key) throw new Error(t("ws_meetups_waiting_keys"));
    const withReply =
      options?.clearReply && replyingTo
        ? {
            ...payload,
            replyToMessageId: replyingTo.messageId,
            replyToSenderId: replyingTo.senderId,
            replyToPreview: truncateReplyPreview(replyingTo.preview),
          }
        : payload;
    const sent = await sendThreadMessage(targetThreadId, key, withReply);
    if (sent.threadId === activeThreadIdRef.current) {
      if (options?.scroll) {
        forceScrollNextRef.current = true;
        isNearBottomRef.current = true;
      }
      setMessages((prev) => mergeChatMessages(prev, [sent]));
    }
    if (options?.clearReply) setReplyingTo(null);
    return sent;
  };

  const sendText = async () => {
    if (stagedPhoto) {
      await sendStagedPhoto();
      return;
    }
    const clean = composer.trim();
    const targetThreadId = resolvedThreadId;
    if (!clean || !targetThreadId || sending) return;
    setSending(true);
    setError(null);
    triggerSendFly();
    try {
      await sendPayload(targetThreadId, { v: 1, type: "text", text: clean }, { scroll: true, clearReply: true });
      setComposer("");
    } catch (e) {
      setError(e instanceof Error ? e.message : t("ws_meetups_send_msg_error"));
    } finally {
      setSending(false);
    }
  };

  const toggleReaction = async (targetMessageId: string, emoji: string) => {
    const targetThreadId = resolvedThreadId;
    if (!targetThreadId) return;
    setOpenReactionMsgId(null);
    const currentSenders = reactionsMap.get(targetMessageId)?.get(emoji) ?? [];
    const reactionAction = currentSenders.includes(accountId) ? "remove" : "add";
    try {
      await sendPayload(targetThreadId, {
        v: 1,
        type: "reaction",
        text: "",
        targetMessageId,
        emoji,
        reactionAction,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : t("ws_meetups_send_msg_error"));
    }
  };

  const handlePickPhoto = (file: File | null | undefined) => {
    if (!file) return;
    if (stagedPhoto?.previewUrl) URL.revokeObjectURL(stagedPhoto.previewUrl);
    setStagedPhoto({ file, previewUrl: URL.createObjectURL(file) });
    setAttachOpen(false);
  };

  const sendStagedPhoto = async () => {
    const targetThreadId = resolvedThreadId;
    if (!stagedPhoto || !targetThreadId || sendingPhoto) return;
    setSendingPhoto(true);
    setError(null);
    triggerSendFly();
    try {
      const key = await resolveThreadKey(accountId, vaultKey, targetThreadId);
      if (!key) throw new Error(t("ws_meetups_waiting_keys"));
      const { payload } = await sendEncryptedImage({
        threadId: targetThreadId,
        threadKey: key,
        file: stagedPhoto.file,
        caption: composer.trim(),
        replyTo: replyingTo
          ? {
              messageId: replyingTo.messageId,
              senderId: replyingTo.senderId,
              preview: truncateReplyPreview(replyingTo.preview),
            }
          : null,
        tryP2p: true,
      });
      const sent = await sendThreadMessage(targetThreadId, key, payload);
      if (sent.threadId === activeThreadIdRef.current) {
        forceScrollNextRef.current = true;
        isNearBottomRef.current = true;
        setMessages((prev) => mergeChatMessages(prev, [sent]));
      }
      URL.revokeObjectURL(stagedPhoto.previewUrl);
      setStagedPhoto(null);
      setComposer("");
      setReplyingTo(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("ws_meetups_send_msg_error"));
    } finally {
      setSendingPhoto(false);
    }
  };

  const startVoiceRecording = async () => {
    if (!resolvedThreadId || recording) return;
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError(t("chat_voice_unavailable"));
      return;
    }
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recStreamRef.current = stream;
      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/mp4")
          ? "audio/mp4"
          : "";
      const recorder = new MediaRecorder(
        stream,
        mimeType ? { mimeType, audioBitsPerSecond: 16_000 } : { audioBitsPerSecond: 16_000 },
      );
      recChunksRef.current = [];
      recSamplesRef.current = [];
      recStartedAtRef.current = Date.now();
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recChunksRef.current.push(ev.data);
      };
      mediaRecorderRef.current = recorder;
      recorder.start(200);
      setRecording(true);
      setAttachOpen(false);

      // High-responsiveness live RMS analyser (fftSize = 256, smoothing = 0.22)
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          recAudioCtxRef.current = ctx;
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          analyser.smoothingTimeConstant = 0.22;
          src.connect(analyser);
          recAnalyserRef.current = analyser;
          recTimeBufRef.current = new Uint8Array(new ArrayBuffer(analyser.fftSize));
        }
      } catch {
        recAnalyserRef.current = null;
        recTimeBufRef.current = null;
      }

      if (recCanceledBySlideRef.current) {
        cancelVoiceRecording();
        return;
      }

      recTimerRef.current = window.setInterval(() => {
        const elapsed = Date.now() - recStartedAtRef.current;
        setRecElapsedMs(elapsed);
        if (!recAnalyserRef.current) {
          recSamplesRef.current.push(24);
        }
        const rawSize = recChunksRef.current.reduce((sum, b) => sum + b.size, 0);
        if (elapsed >= MAX_VOICE_DURATION_MS || rawSize >= MAX_VOICE_RAW_BYTES - 2048) {
          void stopAndSendVoiceRecording();
        }
      }, 150);
    } catch {
      stopRecordingCleanup();
      setError(t("chat_voice_unavailable"));
    }
  };

  const cancelVoiceRecording = () => {
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== "inactive") {
      rec.onstop = null;
      try { rec.stop(); } catch { /* ignore */ }
    }
    recChunksRef.current = [];
    stopRecordingCleanup();
  };

  const handleMicPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (recording || sending || sendingPhoto) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;

    recSuppressNextClickRef.current = true;
    recHoldActiveRef.current = true;
    recCanceledBySlideRef.current = false;
    recPointerStartXRef.current = e.clientX;
    recGestureStartAtRef.current = Date.now();

    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // ignore if capture is unsupported
    }

    if (recWindowCleanupRef.current) recWindowCleanupRef.current();

    const finishGesture = (wasCancel: boolean) => {
      if (!recHoldActiveRef.current) return;
      const heldMs = Date.now() - recGestureStartAtRef.current;
      const canceled = wasCancel || recCanceledBySlideRef.current;
      recHoldActiveRef.current = false;
      recPointerStartXRef.current = null;
      if (recWindowCleanupRef.current) {
        recWindowCleanupRef.current();
        recWindowCleanupRef.current = null;
      }
      if (recRecorderBarRef.current) recRecorderBarRef.current.style.transform = "";
      setSlideCancelHint(false);

      if (canceled) {
        cancelVoiceRecording();
      } else if (heldMs >= 400 && mediaRecorderRef.current) {
        void stopAndSendVoiceRecording();
      }
      // Quick tap (< 350ms) leaves hands-free recording active!
    };

    const onMove = (ev: PointerEvent) => {
      if (!recHoldActiveRef.current || recPointerStartXRef.current === null) return;
      const deltaX = ev.clientX - recPointerStartXRef.current;
      if (deltaX < 0) {
        const clamped = Math.max(-110, deltaX);
        if (recRecorderBarRef.current) {
          recRecorderBarRef.current.style.transform = `translateX(${clamped}px)`;
        }
        if (deltaX < -24) {
          setSlideCancelHint(true);
        }
        if (deltaX < -72) {
          recCanceledBySlideRef.current = true;
          finishGesture(true);
        }
      } else if (recRecorderBarRef.current) {
        recRecorderBarRef.current.style.transform = "";
      }
    };

    const onUp = () => finishGesture(false);
    const onCancel = () => finishGesture(true);

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    recWindowCleanupRef.current = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
    };

    void startVoiceRecording();
  };

  const handleMicPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!recHoldActiveRef.current || recPointerStartXRef.current === null) return;
    const deltaX = e.clientX - recPointerStartXRef.current;
    if (deltaX < -72) {
      recCanceledBySlideRef.current = true;
      cancelVoiceRecording();
    } else if (deltaX < -24) {
      setSlideCancelHint(true);
    }
  };

  const handleMicPointerUp = () => {
    if (!recHoldActiveRef.current) return;
    const heldMs = Date.now() - recGestureStartAtRef.current;
    recHoldActiveRef.current = false;
    recPointerStartXRef.current = null;
    if (recWindowCleanupRef.current) {
      recWindowCleanupRef.current();
      recWindowCleanupRef.current = null;
    }
    if (recCanceledBySlideRef.current) {
      cancelVoiceRecording();
    } else if (heldMs >= 400 && mediaRecorderRef.current) {
      void stopAndSendVoiceRecording();
    }
  };

  const handleMicPointerCancel = () => {
    if (!recHoldActiveRef.current) return;
    recCanceledBySlideRef.current = true;
    recHoldActiveRef.current = false;
    recPointerStartXRef.current = null;
    if (recWindowCleanupRef.current) {
      recWindowCleanupRef.current();
      recWindowCleanupRef.current = null;
    }
    cancelVoiceRecording();
  };

  const stopAndSendVoiceRecording = async () => {
    const targetThreadId = resolvedThreadId;
    const rec = mediaRecorderRef.current;
    if (!rec || !targetThreadId) return;
    const durationMs = Math.min(MAX_VOICE_DURATION_MS, Math.max(500, Date.now() - recStartedAtRef.current));
    const samples = [...recSamplesRef.current];
    const audioMime = rec.mimeType || "audio/webm";

    await new Promise<void>((resolve) => {
      rec.onstop = () => resolve();
      try {
        if (rec.state !== "inactive") rec.stop();
        else resolve();
      } catch {
        resolve();
      }
    });

    const blob = new Blob(recChunksRef.current, { type: audioMime });
    recChunksRef.current = [];
    stopRecordingCleanup();
    if (blob.size === 0) return;

    const bytes = new Uint8Array(await blob.arrayBuffer());
    const clipped = bytes.byteLength > MAX_VOICE_RAW_BYTES ? bytes.slice(0, MAX_VOICE_RAW_BYTES) : bytes;
    const payload: ChatMessage["payload"] = {
      v: 1,
      type: "voice",
      text: "",
      audioB64: toBase64Url(clipped),
      audioMime,
      audioDurationMs: durationMs,
      waveform: normalizeWaveform(samples, 28),
    };
    setSending(true);
    try {
      await sendPayload(targetThreadId, payload, { scroll: true, clearReply: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : t("ws_meetups_send_msg_error"));
    } finally {
      setSending(false);
    }
  };

  const handleCreatePoll = async () => {
    const targetThreadId = resolvedThreadId;
    const question = pollQuestion.trim();
    const options = pollOptions.map((o) => o.trim()).filter(Boolean);
    if (!targetThreadId || !question || options.length < 2) return;
    const poll: PollData = {
      id: `poll-${crypto.randomUUID()}`,
      question: question.slice(0, 140),
      options: options.slice(0, 6).map((o) => o.slice(0, 80)),
      multi: pollMulti,
    };
    setPollModalOpen(false);
    setPollQuestion("");
    setPollOptions(["", ""]);
    setPollMulti(false);
    try {
      await sendPayload(targetThreadId, { v: 1, type: "poll", text: poll.question, poll }, { scroll: true, clearReply: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : t("ws_meetups_send_msg_error"));
    }
  };

  const sendPollVote = async (pollId: string, optionIndex: number) => {
    const targetThreadId = resolvedThreadId;
    if (!targetThreadId) return;
    try {
      await sendPayload(targetThreadId, {
        v: 1,
        type: "poll_vote",
        text: "",
        replyToPollId: pollId,
        pollOptionIndex: optionIndex,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : t("ws_meetups_send_msg_error"));
    }
  };

  const handleShareFreeSlot = async () => {
    const targetThreadId = resolvedThreadId;
    if (!targetThreadId || freeSlotEndMin <= freeSlotStartMin) return;
    const freeSlot: FreeSlotData = {
      dateIso: todayIso,
      startMin: freeSlotStartMin,
      endMin: freeSlotEndMin,
      note: freeSlotNote.trim() || undefined,
    };
    setFreeSlotOpen(false);
    setFreeSlotNote("");
    try {
      await sendPayload(targetThreadId, {
        v: 1,
        type: "free_slot",
        text: freeSlot.note ?? `${minuteLabel(freeSlot.startMin)}–${minuteLabel(freeSlot.endMin)}`,
        freeSlot,
      }, { scroll: true, clearReply: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : t("ws_meetups_send_msg_error"));
    }
  };

  const toggleMuteCurrentThread = async () => {
    if (!resolvedThreadId) return;
    const next = await BlockedStore.toggleMute(resolvedThreadId);
    setMutedIds(next.muted);
  };

  const blockCurrentDmPeer = async () => {
    if (!resolvedThreadId || !resolvedThreadId.startsWith("dm:")) return;
    const otherId = resolvedThreadId.split(":").slice(1).find((id) => id !== accountId);
    if (!otherId) return;
    const peerName = memberNames[otherId] ?? t("ws_friend_fallback");
    try {
      setError(null);
      await BlockedStore.block(otherId);
      if (!demoSocial) {
        await removeFriend(otherId, accountId).catch(() => undefined);
      }
      setBlockedIds((prev) => Array.from(new Set([...prev, otherId])));
      setThreadInfoOpen(false);
      setConfirmBlock(false);
      info(t("chat_blocked_toast", { name: peerName }));
      navigate?.("/meetups");
      if (!demoSocial) void loadThreads(undefined, { silent: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : t("ws_friends_remove_error"));
    }
  };

  const sendPinToThread = async (targetThreadId: string, pin: MeetupPin) => {
    setError(null);
    try {
      const key = await resolveThreadKey(accountId, vaultKey, targetThreadId);
      if (!key) throw new Error(t("ws_meetups_missing_thread_key"));
      const sent = await sendThreadMessage(targetThreadId, key, {
        v: 1,
        type: "pin",
        text: pin.kind === "spot" ? t("ws_pin_default_spot", { name: pin.name }) : t("ws_pin_default_meetup", { name: pin.name }),
        pin,
      });
      if (sent.threadId === activeThreadIdRef.current) {
        forceScrollNextRef.current = true;
        isNearBottomRef.current = true;
        setMessages((prev) => mergeChatMessages(prev, [sent]));
      } else {
        info(t("ws_meetups_dropped_pin_toast", { name: pin.name }));
        void loadThreads(undefined, { silent: true });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : t("ws_meetups_send_pin_error"));
    }
  };

  const sendRsvp = async (pinId: string, rsvp: "going" | "maybe" | "cant_go") => {
    const targetThreadId = resolvedThreadId;
    if (!targetThreadId) return;
    setError(null);
    try {
      const key = await resolveThreadKey(accountId, vaultKey, targetThreadId);
      if (!key) throw new Error(t("ws_meetups_missing_thread_key"));
      const sent = await sendThreadMessage(targetThreadId, key, {
        v: 1,
        type: "rsvp",
        text: "",
        replyToPinId: pinId,
        rsvp,
      });
      if (sent.threadId === activeThreadIdRef.current) {
        setMessages((prev) => mergeChatMessages(prev, [sent]));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : t("ws_meetups_send_rsvp_error"));
    }
  };

  const clearPin = async (pinId: string) => {
    const targetThreadId = resolvedThreadId;
    if (!targetThreadId) return;
    setError(null);
    try {
      const key = await resolveThreadKey(accountId, vaultKey, targetThreadId);
      if (!key) throw new Error(t("ws_meetups_missing_thread_key"));
      const sent = await sendThreadMessage(targetThreadId, key, {
        v: 1,
        type: "pin_clear",
        text: "",
        replyToPinId: pinId,
      });
      if (sent.threadId === activeThreadIdRef.current) {
        setMessages((prev) => mergeChatMessages(prev, [sent]));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : t("ws_meetups_clear_pin_error"));
    }
  };

  const handleCreateGroup = async () => {
    if (!newGroupName.trim()) return;
    try {
      const ownedShares = await ShareStore.allOwned();
      const firstShare = Object.values(ownedShares)[0] ?? null;
      const res = await createGroup(newGroupName.slice(0, 40), {
        name: collection?.profileName || t("ws_member_fallback"),
        link: firstShare ? { id: firstShare.id, key: firstShare.key } : null,
      });
      setCreateGroupOpen(false);
      setNewGroupName("");
      await navigator.clipboard.writeText(res.inviteUrl).catch(() => undefined);
      info(t("ws_meetups_created_group_toast"));
      await loadThreads();
      void syncNow(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("ws_group_create_error"));
    }
  };

  const hasDetailRoute = Boolean(activeThreadId);

  const renderThreadPane = () => {
    if (activeThreadId && !activeThread) {
      const isLoadingThreads = threadsStatus === "idle" || threadsStatus === "loading";
      return (
        <div
          className="tempo-bento-card"
          role={isLoadingThreads ? "status" : undefined}
          style={{
            minHeight: 360,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            textAlign: "center",
            gap: 12,
            padding: "32px 24px",
          }}
        >
          <SpinningShapeBadge size={56} fill="var(--md-sys-color-primary-container)" color="var(--md-sys-color-on-primary-container)">
            <ChatBubbleIcon size={24} />
          </SpinningShapeBadge>
          <div>
            <strong style={{ fontSize: 18 }}>
              {isLoadingThreads ? t("ws_meetups_loading_thread_title") : t("ws_meetups_unavailable_title")}
            </strong>
            <p className="tempo-muted" style={{ margin: "6px 0 0", fontSize: 14, maxWidth: 360 }}>
              {isLoadingThreads ? t("ws_meetups_loading_thread_desc") : t("ws_meetups_unavailable_desc")}
            </p>
          </div>
          {!isLoadingThreads && (
            <button
              type="button"
              className="tempo-pill-btn tonal tempo-pressable"
              onClick={() => navigate?.("/meetups")}
            >
              <ArrowBackIcon size={17} />
              <span>{t("ws_meetups_back_to_hub")}</span>
            </button>
          )}
        </div>
      );
    }

    if (!activeThreadId || !activeThread) {
      return (
        <div
          className="tempo-bento-card"
          style={{
            minHeight: 360,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            textAlign: "center",
            gap: 12,
            padding: "32px 24px",
          }}
        >
          <SpinningShapeBadge size={56} fill="var(--md-sys-color-primary-container)" color="var(--md-sys-color-on-primary-container)">
            <ChatBubbleIcon size={24} />
          </SpinningShapeBadge>
          <div>
            <strong style={{ fontSize: 18 }}>{t("ws_meetups_select_conv_title")}</strong>
            <p className="tempo-muted" style={{ margin: "6px 0 0", fontSize: 14, maxWidth: 360 }}>
              {t("ws_meetups_select_conv_desc")}
            </p>
          </div>
          {threadsList.length > 0 && (
            <button
              type="button"
              className="tempo-pill-btn tonal"
              onClick={() => openThread(threadsList[0].id)}
            >
              {t("ws_meetups_open_thread_name", { name: threadsList[0].title })}
            </button>
          )}
        </div>
      );
    }

    const isDm = activeThread.kind === "dm";
    const safeDeckIdx = activePins.length > 0 ? pinDeckIdx % activePins.length : 0;
    const currentPin = activePins[safeDeckIdx] ?? null;

    return (
      <div className="tempo-chat-shell">
        <header className="tempo-chat-header">
          <button
            type="button"
            className="tempo-icon-pill tempo-pressable tempo-mobile-only-back"
            style={{ width: 40, height: 40 }}
            aria-label={t("ws_meetups_back_aria")}
            onClick={() => {
              navigate?.("/meetups");
              void loadThreads(undefined, { silent: true });
            }}
          >
            <ArrowBackIcon size={20} />
          </button>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <strong style={{ fontSize: 20, fontWeight: 700 }}>{activeThread.title}</strong>
              {activeThread.kind === "dm" && (() => {
                const peerId = activeThread.id.replace(/^dm:/, "").split(":").find((id) => id !== accountId);
                const badges = peerId ? memberBadges[peerId] : undefined;
                if (!badges?.length) return null;
                return (
                  <>
                    {badges.includes("plus") && (
                      <PlusNameBadge active size={22} onClick={() => setPlusModalOpen(true)} />
                    )}
                    <TempoBadges badges={badges} compact />
                  </>
                );
              })()}
              {mutedIds.includes(activeThread.id) && (
                <span className="tempo-choice-chip" style={{ height: 22, fontSize: 10, padding: "0 8px" }}>
                  {t("chat_muted_badge")}
                </span>
              )}
              <button
                type="button"
                className="tempo-icon-pill"
                style={{ width: 28, height: 28, background: "transparent", color: "var(--md-sys-color-on-surface-variant)" }}
                aria-label={t("ws_meetups_thread_info_aria")}
                onClick={() => { setConfirmBlock(false); setThreadInfoOpen(true); }}
              >
                <InfoIcon size={16} />
              </button>
            </div>
            <div className="tempo-muted" style={{ fontSize: 12 }}>
              {isDm ? t("ws_dm_e2ee") : t("ws_members_e2ee", { count: activeThread.memberCount })}
            </div>
          </div>
        </header>

        {error && (
          <div className="tempo-bento-card" style={{ borderColor: "var(--md-sys-color-error)" }}>{error}</div>
        )}

        {/* Sticky Stacked Pin Banner with Deck Switcher + Spot vs Meetup handling */}
        {currentPin && (() => {
          const ap = currentPin;
          const isSpot = ap.pin.kind === "spot";
          const isGoing = ap.goingIds.includes(accountId);
          const isMaybe = ap.maybeIds.includes(accountId);
          const isCantGo = ap.cantGoIds.includes(accountId);
          const attendeeNames = ap.goingIds.map((id) => memberNames[id] ?? t("ws_member_fallback"));
          const creatorName = memberNames[ap.creatorId] ?? t("ws_member_fallback");
          const mapHref =
            ap.pin.latitude != null && ap.pin.longitude != null
              ? externalMapUrl(ap.pin.latitude, ap.pin.longitude, ap.pin.name)
              : null;

          return (
            <div className="tempo-pin-banner tempo-stagger" style={{ ["--i" as string]: 0 }}>
              {activePins.length > 1 && (
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 12 }}>
                  <span className="tempo-muted">{t("ws_meetups_pin_deck_count", { index: safeDeckIdx + 1, total: activePins.length })}</span>
                  <button
                    type="button"
                    className="tempo-text-action"
                    style={{ fontSize: 12 }}
                    onClick={() => setPinDeckIdx((i) => (i + 1) % activePins.length)}
                  >
                    {t("ws_meetups_next_btn")}
                  </button>
                </div>
              )}

              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span style={{ color: "var(--tempo-meetup-teal, #7DD3DB)", flexShrink: 0 }}>
                  <LocationPinIcon size={20} />
                </span>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <strong style={{ fontSize: 15, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {ap.pin.name}
                    </strong>
                    <span className="tempo-shared-frees-pill" style={{ fontSize: 11, padding: "2px 8px" }}>
                      {isSpot ? t("ws_meetups_badge_spot") : t("ws_meetups_badge_going", { count: ap.goingIds.length })}
                    </span>
                  </div>
                  <div className="tempo-muted" style={{ fontSize: 12, marginTop: 2 }}>
                    {formatPinWindow(ap.createdAt, ap.pin.untilEpochMs ?? ap.createdAt + 3_600_000)} · {t("ws_meetups_by_creator", { name: creatorName })}
                  </div>
                </div>

                {attendeeNames.slice(0, 2).map((n, i) => (
                  <span
                    key={`${n}-${i}`}
                    className="tempo-avatar-circle"
                    style={{ width: 28, height: 28, background: avatarPastelColour(n), border: "none", marginLeft: 0 }}
                  >
                    {(n[0] ?? "?").toUpperCase()}
                  </span>
                ))}

                {mapHref && (
                  <a
                    href={mapHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="tempo-icon-pill tempo-pressable"
                    style={{ border: "1px solid var(--md-sys-color-outline)", color: "var(--tempo-meetup-teal, #7DD3DB)", textDecoration: "none" }}
                    aria-label={t("ws_directions")}
                  >
                    <DirectionsIcon size={17} />
                  </a>
                )}
                {ap.creatorId === accountId && (
                  <button
                    type="button"
                    className="tempo-icon-pill tempo-pressable"
                    aria-label={t("ws_meetups_clear_pin_aria")}
                    onClick={() => void clearPin(ap.pin.id)}
                  >
                    <CloseIcon size={16} />
                  </button>
                )}
              </div>

              {!isSpot && (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
                  <button
                    type="button"
                    className={`tempo-pill-btn tempo-pressable ${isGoing ? "" : "tonal"}`}
                    style={{ height: 34, justifyContent: "center", fontSize: 13, padding: "0 10px" }}
                    onClick={() => void sendRsvp(ap.pin.id, "going")}
                  >
                    {isGoing && <CheckIcon size={14} />}
                    <span>{t("ws_meetups_rsvp_going")}</span>
                  </button>
                  <button
                    type="button"
                    className={`tempo-pill-btn tempo-pressable ${isMaybe ? "" : "tonal"}`}
                    style={{ height: 34, justifyContent: "center", fontSize: 13, padding: "0 10px" }}
                    onClick={() => void sendRsvp(ap.pin.id, "maybe")}
                  >
                    {isMaybe && <CheckIcon size={14} />}
                    <span>{t("ws_meetups_rsvp_maybe")}</span>
                  </button>
                  <button
                    type="button"
                    className={`tempo-pill-btn tempo-pressable ${isCantGo ? "" : "tonal"}`}
                    style={{ height: 34, justifyContent: "center", fontSize: 13, padding: "0 10px" }}
                    onClick={() => void sendRsvp(ap.pin.id, "cant_go")}
                  >
                    {isCantGo && <CheckIcon size={14} />}
                    <span>{t("ws_meetups_rsvp_cant_go")}</span>
                  </button>
                </div>
              )}
            </div>
          );
        })()}

        {/* Chat Messages or Empty Encrypted Notice */}
        <div className="tempo-chat-messages-wrap">
          <div
            ref={messagesScrollRef}
            className="tempo-chat-messages"
            onScroll={handleMessagesScroll}
          >
          {visibleMessages.length === 0 ? (
            <div className="tempo-bento-card" style={{ borderRadius: 24, display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", gap: 10, padding: "24px 18px", margin: "auto 0" }}>
              <SpinningShapeBadge size={54} fill="var(--md-sys-color-primary-container)" color="var(--md-sys-color-on-primary-container)">
                <ChatBubbleIcon size={22} />
              </SpinningShapeBadge>
              <strong style={{ fontSize: 16 }}>{t("ws_meetups_e2ee_thread_title")}</strong>
              <p className="tempo-muted" style={{ margin: 0, fontSize: 13, lineHeight: 1.45 }}>
                {t("ws_meetups_e2ee_thread_desc")}
              </p>
            </div>
          ) : (
            visibleMessages.map((m, idx) => {
              const mine = m.senderId === accountId;
              const sender = memberNames[m.senderId] ?? t("ws_member_fallback");
              const ts = formatClock(m.createdAt);
              const prev = idx > 0 ? visibleMessages[idx - 1] : null;
              const next = idx < visibleMessages.length - 1 ? visibleMessages[idx + 1] : null;
              const sameAsPrev = Boolean(prev && prev.senderId === m.senderId && m.createdAt - prev.createdAt <= GROUP_WINDOW_MS);
              const sameAsNext = Boolean(next && next.senderId === m.senderId && next.createdAt - m.createdAt <= GROUP_WINDOW_MS);
              const posClass = sameAsPrev && sameAsNext ? "pos-mid" : sameAsPrev ? "pos-last" : sameAsNext ? "pos-first" : "pos-single";
              const isPinCard = m.payload.type === "pin" && Boolean(m.payload.pin);
              const msgReactions = reactionsMap.get(m.id);
              const reactionOpen = openReactionMsgId === m.id;
              const isHighlighted = highlightedMsgId === m.id;
              const quoteSenderName = m.payload.replyToSenderId
                ? memberNames[m.payload.replyToSenderId] ?? t("ws_member_fallback")
                : "";

              const renderInnerContent = () => {
                if (m.payload.type === "pin" && m.payload.pin) {
                  const p = m.payload.pin;
                  const mapHref =
                    p.latitude != null && p.longitude != null
                      ? externalMapUrl(p.latitude, p.longitude, p.name)
                      : null;
                  const pinTitle = m.payload.text?.trim() || (p.kind === "spot" ? t("ws_pin_default_spot", { name: p.name }) : t("ws_pin_default_meetup", { name: p.name }));
                  return (
                    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                      <div style={{ fontWeight: 700, fontSize: 15 }}>{pinTitle}</div>
                      <div
                        style={{
                          borderRadius: 18,
                          border: "1px solid color-mix(in srgb, var(--tempo-meetup-teal, #7DD3DB) 55%, transparent)",
                          padding: 12,
                          display: "flex",
                          flexDirection: "column",
                          gap: 8,
                          background: "var(--md-sys-color-surface-container)",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span style={{ color: "var(--tempo-meetup-teal, #7DD3DB)" }}><LocationPinIcon size={18} /></span>
                          <div style={{ minWidth: 0 }}>
                            <strong style={{ fontSize: 14, color: "var(--md-sys-color-on-surface)" }}>{p.name}</strong>
                            {p.detail && <div className="tempo-muted" style={{ fontSize: 11 }}>{p.detail}</div>}
                          </div>
                        </div>
                        {p.note && <div style={{ fontSize: 12, fontStyle: "italic", opacity: 0.85 }}>{p.note}</div>}
                        {mapHref && (
                          <a
                            href={mapHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="tempo-pill-btn tonal"
                            style={{ textDecoration: "none", justifyContent: "center", width: "100%", height: 36, color: "var(--tempo-meetup-teal, #7DD3DB)" }}
                          >
                            <DirectionsIcon size={16} />
                            <span>{t("ws_directions")}</span>
                          </a>
                        )}
                      </div>
                    </div>
                  );
                }

                if (m.payload.type === "voice") {
                  return (
                    <VoiceMessageBubble
                      audioB64={m.payload.audioB64}
                      audioMime={m.payload.audioMime}
                      durationMs={m.payload.audioDurationMs}
                      waveform={m.payload.waveform}
                      playLabel={t("chat_voice_play")}
                      pauseLabel={t("chat_voice_pause")}
                    />
                  );
                }

                if (m.payload.type === "image") {
                  return (
                    <EncryptedImageBubble
                      threadId={activeThread.id}
                      msg={m}
                      onOpenLightbox={(src, caption) => setLightbox({ src, caption })}
                      loadingText={t("chat_image_loading")}
                      expiredText={t("chat_image_expired")}
                      p2pBadge={t("chat_image_badge_p2p")}
                      ephemeralBadge={t("chat_image_badge_ephemeral")}
                    />
                  );
                }

                if (m.payload.type === "poll" && m.payload.poll) {
                  const result = pollResults.get(m.payload.poll.id) ?? {
                    poll: m.payload.poll,
                    optionVoters: m.payload.poll.options.map(() => []),
                    totalVotes: 0,
                    uniqueVoters: [],
                  };
                  return (
                    <PollBubble
                      result={result}
                      accountId={accountId}
                      onVote={(pollId, idx) => void sendPollVote(pollId, idx)}
                      voteCountLabel={(count) => tp("chat_poll_votes_one", "chat_poll_votes_other", count)}
                    />
                  );
                }

                if (m.payload.type === "free_slot" && m.payload.freeSlot) {
                  return (
                    <FreeSlotBubble
                      slot={m.payload.freeSlot}
                      dropPinLabel={t("chat_free_window_drop_pin")}
                      onDropPinForWindow={() => {
                        setDropPinThreadId(activeThread.id);
                        setMapPickerOpen(true);
                      }}
                    />
                  );
                }

                return <div>{m.payload.text}</div>;
              };

              return (
                <div
                  key={m.id}
                  ref={(el) => {
                    if (el) msgNodeRefs.current.set(m.id, el);
                    else msgNodeRefs.current.delete(m.id);
                  }}
                  className={[
                    "tempo-msg-row",
                    mine ? "is-mine" : "is-theirs",
                    posClass,
                    sameAsPrev ? "group-gap-tight" : "",
                    isPinCard ? "is-pin-card" : "",
                    reactionOpen ? "is-actions-open" : "",
                    isHighlighted ? "is-highlighted" : "",
                  ].filter(Boolean).join(" ")}
                >
                  {!mine && !sameAsPrev && (
                    <span style={{ fontSize: 11, fontWeight: 700, color: avatarPastelColour(sender), paddingLeft: 6 }}>
                      {sender}
                    </span>
                  )}

                  {reactionOpen && (
                    <div className="tempo-reaction-picker" role="toolbar" aria-label={t("chat_react")}>
                      {QUICK_REACTION_EMOJIS.map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          className="tempo-reaction-emoji-btn"
                          aria-label={`${t("chat_react")} ${emoji}`}
                          onClick={() => void toggleReaction(m.id, emoji)}
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="tempo-msg-bubble-wrap">
                    <div className="tempo-msg-bubble" style={isPinCard ? { padding: 14, width: "100%" } : undefined}>
                      {m.payload.replyToMessageId && m.payload.replyToPreview && (
                        <button
                          type="button"
                          className="tempo-msg-quote"
                          onClick={() => scrollToMessage(m.payload.replyToMessageId!)}
                        >
                          <span className="tempo-msg-quote-sender">{quoteSenderName}</span>
                          <span className="tempo-msg-quote-text">{m.payload.replyToPreview}</span>
                        </button>
                      )}
                      {renderInnerContent()}
                    </div>
                    <div className="tempo-msg-actions">
                      <button
                        type="button"
                        className="tempo-msg-action-btn"
                        aria-label={t("chat_react")}
                        onClick={() => setOpenReactionMsgId((cur) => (cur === m.id ? null : m.id))}
                      >
                        <SmileIcon size={15} />
                      </button>
                      <button
                        type="button"
                        className="tempo-msg-action-btn"
                        aria-label={t("chat_reply")}
                        onClick={() =>
                          setReplyingTo({
                            messageId: m.id,
                            senderId: m.senderId,
                            senderName: sender,
                            preview: messagePreviewText(m),
                          })
                        }
                      >
                        <ReplyIcon size={15} />
                      </button>
                    </div>
                  </div>

                  {msgReactions && msgReactions.size > 0 && (
                    <div className="tempo-reaction-pills">
                      {Array.from(msgReactions.entries()).map(([emoji, senders]) => {
                        const active = senders.includes(accountId);
                        return (
                          <button
                            key={emoji}
                            type="button"
                            className={`tempo-reaction-pill ${active ? "is-mine" : ""}`}
                            onClick={() => void toggleReaction(m.id, emoji)}
                          >
                            <span>{emoji}</span>
                            <span>{senders.length}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {!sameAsNext && (
                    <span className="tempo-muted" style={{ fontSize: 10, padding: "0 4px" }}>{ts}</span>
                  )}
                </div>
              );
            })
          )}
            <div ref={messagesEndRef} className="tempo-chat-scroll-anchor" aria-hidden="true" />
          </div>

          {showJumpToLatest && (
            <button
              type="button"
              className="tempo-jump-latest-btn tempo-pressable"
              onClick={() => scrollToLatest("smooth")}
            >
              <ExpandMoreIcon size={16} />
              <span>{t("ws_meetups_jump_latest")}</span>
            </button>
          )}
        </div>

        {/* Sticky M3 Expressive Composer */}
        <div className="tempo-chat-composer">
          <input
            ref={photoInputRef}
            type="file"
            accept="image/*"
            style={{ display: "none" }}
            onChange={(e) => {
              handlePickPhoto(e.target.files?.[0]);
              e.target.value = "";
            }}
          />

          {replyingTo && (
            <div className="tempo-reply-strip">
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "var(--md-sys-color-primary)" }}>
                  {t("chat_replying_to", { name: replyingTo.senderName })}
                </div>
                <div className="tempo-muted" style={{ fontSize: 12, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {replyingTo.preview}
                </div>
              </div>
              <button
                type="button"
                className="tempo-icon-pill"
                style={{ width: 28, height: 28, background: "transparent" }}
                aria-label={t("chat_cancel_reply")}
                onClick={() => setReplyingTo(null)}
              >
                <CloseIcon size={15} />
              </button>
            </div>
          )}

          {stagedPhoto && (
            <div className="tempo-staged-photo">
              <img src={stagedPhoto.previewUrl} alt="" />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 12, fontWeight: 700 }}>
                  {sendingPhoto ? t("chat_image_sending") : t("chat_attach_photo")}
                </div>
                <div className="tempo-muted" style={{ fontSize: 11 }}>{t("chat_image_badge_ephemeral")}</div>
              </div>
              <button
                type="button"
                className="tempo-icon-pill"
                style={{ width: 28, height: 28, background: "transparent" }}
                aria-label={t("action_cancel")}
                onClick={() => {
                  URL.revokeObjectURL(stagedPhoto.previewUrl);
                  setStagedPhoto(null);
                }}
              >
                <CloseIcon size={15} />
              </button>
            </div>
          )}

          {attachOpen && !recording && (
            <div className="tempo-attach-tray">
              <button
                type="button"
                className="tempo-attach-item"
                onClick={() => {
                  setAttachOpen(false);
                  setDropPinThreadId(activeThreadId);
                  setMapPickerOpen(true);
                }}
              >
                <AddLocationIcon size={20} />
                <span>{t("chat_attach_pin")}</span>
              </button>
              <button
                type="button"
                className="tempo-attach-item"
                onClick={() => photoInputRef.current?.click()}
              >
                <ImageIcon size={20} />
                <span>{t("chat_attach_photo")}</span>
              </button>
              <button
                type="button"
                className="tempo-attach-item"
                onClick={() => {
                  setAttachOpen(false);
                  setPollModalOpen(true);
                }}
              >
                <PollIcon size={20} />
                <span>{t("chat_attach_poll")}</span>
              </button>
              <button
                type="button"
                className="tempo-attach-item"
                onClick={() => {
                  setAttachOpen(false);
                  if (todayFreeWindows.length > 0) {
                    setFreeSlotMode("preset");
                    setFreeSlotStartMin(todayFreeWindows[0].start);
                    setFreeSlotEndMin(todayFreeWindows[0].end);
                  } else {
                    setFreeSlotMode("custom");
                    const start = Math.ceil(minute / 15) * 15;
                    setFreeSlotStartMin(start);
                    setFreeSlotEndMin(Math.min(24 * 60, start + 60));
                  }
                  setFreeSlotOpen(true);
                }}
              >
                <SlotIcon size={20} />
                <span>{t("chat_attach_free")}</span>
              </button>
            </div>
          )}

          <div className="tempo-composer-row">
            {isBanned ? (
              <div className="tempo-composer-banned-note" role="status">
                Messaging is currently paused on your account. Check the You tab for details.
              </div>
            ) : recording ? (
              <>
                <button
                  type="button"
                  className="tempo-composer-attach-toggle"
                  aria-label={t("chat_voice_cancel")}
                  onClick={cancelVoiceRecording}
                >
                  <CloseIcon size={20} />
                </button>
                <div
                  ref={recRecorderBarRef}
                  className={`tempo-voice-recorder ${slideCancelHint ? "is-canceling" : ""}`}
                >
                  <span className="tempo-rec-dot" aria-hidden="true" />
                  <span style={{ fontSize: 13, fontWeight: 700, fontVariantNumeric: "tabular-nums", flexShrink: 0 }}>
                    {formatDuration(recElapsedMs)}
                  </span>
                  <canvas
                    ref={recCanvasRef}
                    className="tempo-voice-canvas"
                    aria-hidden="true"
                  />
                  <span className="tempo-voice-slide-hint">
                    ‹ {t("chat_voice_slide_cancel")}
                  </span>
                </div>
                <button
                  type="button"
                  className="tempo-expressive-action-btn is-send"
                  aria-label={t("chat_voice_send")}
                  onClick={() => void stopAndSendVoiceRecording()}
                >
                  <SendNavIcon size={20} />
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className={`tempo-composer-attach-toggle ${attachOpen ? "is-open" : ""}`}
                  aria-label={t("chat_attach")}
                  aria-expanded={attachOpen}
                  onClick={() => setAttachOpen((v) => !v)}
                >
                  <AddIcon size={22} />
                </button>
                <div className="tempo-composer-input-wrap">
                  <input
                    aria-label={t("ws_meetups_composer_placeholder", { name: activeThread.title })}
                    placeholder={
                      stagedPhoto
                        ? t("chat_image_caption_placeholder")
                        : t("ws_meetups_composer_placeholder", { name: activeThread.title })
                    }
                    value={composer}
                    onChange={(e) => setComposer(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") void sendText(); }}
                  />
                  <button
                    type="button"
                    className="tempo-icon-pill"
                    style={{ width: 32, height: 32, background: "transparent", color: "var(--tempo-meetup-teal, #7DD3DB)" }}
                    aria-label={t("ws_meetups_drop_pin_aria")}
                    onClick={() => {
                      setDropPinThreadId(activeThreadId);
                      setMapPickerOpen(true);
                    }}
                  >
                    <AddLocationIcon size={19} />
                  </button>
                </div>
                {(() => {
                  const hasContent = Boolean(composer.trim() || stagedPhoto);
                  return (
                    <button
                      type="button"
                      className={`tempo-expressive-action-btn ${hasContent ? "is-send" : ""} ${sendFlying ? "is-flying" : ""}`}
                      disabled={sending || sendingPhoto}
                      aria-label={hasContent ? t("ws_meetups_send_msg_aria") : t("chat_record_voice")}
                      onPointerDown={hasContent ? undefined : handleMicPointerDown}
                      onPointerMove={hasContent ? undefined : handleMicPointerMove}
                      onPointerUp={hasContent ? undefined : handleMicPointerUp}
                      onPointerCancel={hasContent ? undefined : handleMicPointerCancel}
                      onClick={() => {
                        if (hasContent) {
                          void sendText();
                        } else if (recSuppressNextClickRef.current) {
                          recSuppressNextClickRef.current = false;
                        } else {
                          void startVoiceRecording();
                        }
                      }}
                    >
                      {hasContent ? <SendNavIcon size={21} /> : <MicIcon size={22} />}
                    </button>
                  );
                })()}
              </>
            )}
          </div>
        </div>

        {/* Thread Info & Safety Modal */}
        <ModalSheet
          open={threadInfoOpen}
          onClose={() => { setThreadInfoOpen(false); setConfirmBlock(false); }}
          title={activeThread.title}
          subtitle={
            isDm
              ? t("ws_dm_e2ee")
              : t("ws_meetups_thread_info_sub", { count: activeThread.memberCount })
          }
        >
          <p className="tempo-muted" style={{ margin: 0, fontSize: 14 }}>
            {t("ws_meetups_thread_info_desc")}
          </p>
          <button
            type="button"
            className="tempo-pill-btn tonal"
            onClick={() => {
              setThreadInfoOpen(false);
              setDropPinThreadId(activeThreadId);
              setMapPickerOpen(true);
            }}
          >
            <AddLocationIcon size={17} />
            <span>{t("ws_meetups_drop_meetup_pin")}</span>
          </button>

          <div
            style={{
              borderTop: "1px solid color-mix(in srgb, var(--md-sys-color-outline-variant) 40%, transparent)",
              paddingTop: 12,
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            <strong style={{ fontSize: 14 }}>{t("chat_safety_title")}</strong>
            <p className="tempo-muted" style={{ margin: 0, fontSize: 12, lineHeight: 1.45 }}>
              {t("chat_safety_desc")}
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              <button
                type="button"
                className="tempo-pill-btn tonal"
                onClick={() => void toggleMuteCurrentThread()}
              >
                {mutedIds.includes(activeThread.id) ? t("chat_unmute_thread") : t("chat_mute_thread")}
              </button>
              {isDm && (!confirmBlock ? (
                <button
                  type="button"
                  className="tempo-pill-btn outlined"
                  style={{ color: "var(--md-sys-color-error)" }}
                  onClick={() => setConfirmBlock(true)}
                >
                  {t("chat_block_user")}
                </button>
              ) : (
                <button
                  type="button"
                  className="tempo-pill-btn danger"
                  onClick={() => void blockCurrentDmPeer()}
                >
                  {t("chat_block_confirm")}
                </button>
              ))}
            </div>
            <div className="tempo-muted" style={{ fontSize: 11 }}>{t("chat_report_guidance")}</div>
          </div>
        </ModalSheet>

        {/* Quick Poll Modal */}
        <ModalSheet
          open={pollModalOpen}
          onClose={() => setPollModalOpen(false)}
          title={t("chat_poll_title")}
          footer={
            <>
              <button type="button" className="tempo-pill-btn outlined" onClick={() => setPollModalOpen(false)}>
                {t("action_cancel")}
              </button>
              <button
                type="button"
                className="tempo-pill-btn"
                disabled={!pollQuestion.trim() || pollOptions.filter((o) => o.trim()).length < 2}
                onClick={() => void handleCreatePoll()}
              >
                {t("chat_poll_send")}
              </button>
            </>
          }
        >
          <div className="tempo-m3e-modal-hero">
            <SpinningShapeBadge
              size={48}
              fill="var(--md-sys-color-primary)"
              color="var(--md-sys-color-on-primary)"
            >
              <PollIcon size={22} />
            </SpinningShapeBadge>
            <div className="tempo-m3e-modal-hero-copy">
              <div className="tempo-m3e-modal-hero-title">{t("chat_poll_title")}</div>
              <div className="tempo-m3e-modal-hero-desc">{t("chat_poll_header_desc")}</div>
            </div>
          </div>

          <div className="tempo-field">
            <label className="tempo-field-label" htmlFor="poll-q">{t("chat_poll_question")}</label>
            <input
              id="poll-q"
              className="tempo-input tempo-m3e-input-rounded"
              maxLength={140}
              placeholder={t("chat_poll_question_placeholder")}
              value={pollQuestion}
              onChange={(e) => setPollQuestion(e.target.value)}
            />
          </div>

          <div className="tempo-poll-options-group">
            {pollOptions.map((opt, idx) => (
              <div key={idx} className="tempo-poll-option-row">
                <span className="tempo-poll-option-index" aria-hidden="true">{idx + 1}</span>
                <input
                  id={`poll-opt-${idx}`}
                  className="tempo-poll-option-input"
                  aria-label={t("chat_poll_option", { n: idx + 1 })}
                  placeholder={t("chat_poll_option", { n: idx + 1 })}
                  maxLength={80}
                  value={opt}
                  onChange={(e) => {
                    const val = e.target.value;
                    setPollOptions((prev) => prev.map((p, i) => (i === idx ? val : p)));
                  }}
                />
                {pollOptions.length > 2 && idx >= 2 && (
                  <button
                    type="button"
                    className="tempo-poll-option-remove"
                    aria-label={t("chat_poll_remove_option", { n: idx + 1 })}
                    onClick={() => setPollOptions((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    <TrashIcon size={16} />
                  </button>
                )}
              </div>
            ))}
          </div>

          {pollOptions.length < 6 && (
            <button
              type="button"
              className="tempo-pill-btn tonal tempo-pressable"
              style={{ alignSelf: "flex-start" }}
              onClick={() => setPollOptions((prev) => [...prev, ""])}
            >
              <AddIcon size={16} />
              <span>{t("chat_poll_add_option")}</span>
            </button>
          )}

          <TempoSwitchRow
            checked={pollMulti}
            onChange={setPollMulti}
            className="tempo-m3e-switch-card"
            aria-label={t("chat_poll_multi")}
          >
            <span style={{ fontWeight: 600, fontSize: 14 }}>{t("chat_poll_multi")}</span>
          </TempoSwitchRow>
        </ModalSheet>

        {/* Share Free Window Modal */}
        <ModalSheet
          open={freeSlotOpen}
          onClose={() => setFreeSlotOpen(false)}
          title={t("chat_free_window_title")}
          footer={
            <>
              <button type="button" className="tempo-pill-btn outlined" onClick={() => setFreeSlotOpen(false)}>
                {t("action_cancel")}
              </button>
              <button
                type="button"
                className="tempo-pill-btn"
                disabled={freeSlotEndMin <= freeSlotStartMin}
                onClick={() => void handleShareFreeSlot()}
              >
                {t("chat_free_window_send")}
              </button>
            </>
          }
        >
          <div className="tempo-m3e-modal-hero is-tertiary">
            <SpinningShapeBadge
              size={48}
              fill="var(--md-sys-color-tertiary)"
              color="var(--md-sys-color-on-tertiary)"
            >
              <SlotIcon size={22} />
            </SpinningShapeBadge>
            <div className="tempo-m3e-modal-hero-copy">
              <div className="tempo-m3e-modal-hero-title">{t("chat_free_window_title")}</div>
              <div className="tempo-m3e-modal-hero-desc">
                {ownFreeBlock
                  ? `${todayIso} · ${minuteLabel(ownFreeBlock.time.start)}–${minuteLabel(ownFreeBlock.time.end)}`
                  : t("chat_free_window_header_desc")}
              </div>
            </div>
          </div>

          <div className="tempo-free-slot-list" role="radiogroup" aria-label={t("chat_free_window_title")}>
            {todayFreeWindows.map((win) => {
              const selected =
                freeSlotMode === "preset" &&
                freeSlotStartMin === win.start &&
                freeSlotEndMin === win.end;
              const mins = Math.max(0, win.end - win.start);
              const durLabel =
                mins < 60
                  ? t("wh_dur_m", { minutes: mins })
                  : mins % 60 === 0
                    ? t("wh_dur_h", { hours: Math.floor(mins / 60) })
                    : t("wh_dur_hm", { hours: Math.floor(mins / 60), minutes: mins % 60 });
              return (
                <button
                  key={`${win.start}-${win.end}`}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={`tempo-free-slot-row ${selected ? "is-selected" : ""}`}
                  onClick={() => {
                    setFreeSlotMode("preset");
                    setFreeSlotStartMin(win.start);
                    setFreeSlotEndMin(win.end);
                  }}
                >
                  <span className="tempo-free-slot-check" aria-hidden="true">
                    {selected && <CheckIcon size={14} />}
                  </span>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: 15, fontVariantNumeric: "tabular-nums" }}>
                      {minuteLabel(win.start)}–{minuteLabel(win.end)}
                    </div>
                    <div style={{ fontSize: 12, opacity: 0.78 }}>{todayIso}</div>
                  </div>
                  <span className="tempo-free-slot-duration">{durLabel}</span>
                </button>
              );
            })}

            <button
              type="button"
              role="radio"
              aria-checked={freeSlotMode === "custom"}
              className={`tempo-free-slot-row ${freeSlotMode === "custom" ? "is-selected" : ""}`}
              onClick={() => setFreeSlotMode("custom")}
            >
              <span className="tempo-free-slot-check" aria-hidden="true">
                {freeSlotMode === "custom" && <CheckIcon size={14} />}
              </span>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontWeight: 700, fontSize: 15 }}>{t("chat_free_window_custom")}</div>
                {todayFreeWindows.length === 0 && (
                  <div style={{ fontSize: 12, opacity: 0.78 }}>{t("chat_free_window_none")}</div>
                )}
              </div>
              {freeSlotEndMin > freeSlotStartMin && (
                <span className="tempo-free-slot-duration">
                  {freeSlotEndMin - freeSlotStartMin < 60
                    ? t("wh_dur_m", { minutes: freeSlotEndMin - freeSlotStartMin })
                    : (freeSlotEndMin - freeSlotStartMin) % 60 === 0
                      ? t("wh_dur_h", { hours: Math.floor((freeSlotEndMin - freeSlotStartMin) / 60) })
                      : t("wh_dur_hm", {
                          hours: Math.floor((freeSlotEndMin - freeSlotStartMin) / 60),
                          minutes: (freeSlotEndMin - freeSlotStartMin) % 60,
                        })}
                </span>
              )}
            </button>
          </div>

          {freeSlotMode === "custom" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <div className="tempo-field">
                <label className="tempo-field-label" htmlFor="slot-start">{t("chat_free_window_start")}</label>
                <input
                  id="slot-start"
                  type="time"
                  className="tempo-input tempo-m3e-input-rounded"
                  value={`${String(Math.floor(freeSlotStartMin / 60)).padStart(2, "0")}:${String(freeSlotStartMin % 60).padStart(2, "0")}`}
                  onChange={(e) => {
                    const [h, m] = e.target.value.split(":").map(Number);
                    if (Number.isFinite(h) && Number.isFinite(m)) setFreeSlotStartMin(h * 60 + m);
                  }}
                />
              </div>
              <div className="tempo-field">
                <label className="tempo-field-label" htmlFor="slot-end">{t("chat_free_window_end")}</label>
                <input
                  id="slot-end"
                  type="time"
                  className="tempo-input tempo-m3e-input-rounded"
                  value={`${String(Math.floor(freeSlotEndMin / 60)).padStart(2, "0")}:${String(freeSlotEndMin % 60).padStart(2, "0")}`}
                  onChange={(e) => {
                    const [h, m] = e.target.value.split(":").map(Number);
                    if (Number.isFinite(h) && Number.isFinite(m)) setFreeSlotEndMin(h * 60 + m);
                  }}
                />
              </div>
            </div>
          )}

          <div className="tempo-field">
            <input
              className="tempo-input tempo-m3e-input-rounded"
              maxLength={120}
              placeholder={t("chat_free_window_note_placeholder")}
              value={freeSlotNote}
              onChange={(e) => setFreeSlotNote(e.target.value)}
            />
          </div>
        </ModalSheet>

        {/* Fullscreen Image Lightbox */}
        {lightbox && (
          <div
            className="tempo-lightbox"
            role="dialog"
            aria-modal="true"
            onClick={() => setLightbox(null)}
          >
            <img src={lightbox.src} alt={lightbox.caption || "Photo"} onClick={(e) => e.stopPropagation()} />
            {lightbox.caption && (
              <div style={{ color: "#e2e5dc", fontSize: 15, maxWidth: 640, textAlign: "center" }}>
                {lightbox.caption}
              </div>
            )}
            <button
              type="button"
              className="tempo-pill-btn"
              onClick={() => setLightbox(null)}
            >
              <CloseIcon size={16} />
              <span>{t("chat_image_close")}</span>
            </button>
          </div>
        )}
      </div>
    );
  };

  // Meet-ups Two-Pane Layout (inbox + active thread on desktop, drill-down on mobile)
  return (
    <div className={`tempo-two-pane tempo-meetups-layout ${hasDetailRoute ? "has-detail" : "is-root"}`}>
      <div className="tempo-two-pane-list">
        {error && (
          <div className="tempo-bento-card" style={{ borderColor: "var(--md-sys-color-error)" }}>{error}</div>
        )}

      {/* Broadcast your spot (hidden when no friends/groups exist) */}
      {threadsList.length > 0 && (
        <section className="tempo-bento-card tempo-stagger" style={{ ["--i" as string]: 0, display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <strong style={{ fontSize: 16 }}>{t("ws_meetups_broadcast_spot")}</strong>
            {ownFreeBlock && (
              <span style={{ fontSize: 12, fontWeight: 700, color: "var(--tempo-meetup-teal, #7DD3DB)" }}>
                {t("ws_meetups_free_mins", { mins: ownFreeBlock.time.end - minute })}
              </span>
            )}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {savedSpots.slice(0, 4).map((sp, i) => (
              <button
                key={sp.id}
                type="button"
                className={i === 0 ? "tempo-pill-btn tempo-pressable" : "tempo-pill-btn tonal tempo-pressable"}
                style={{ height: 36, fontSize: 13 }}
                onClick={() => {
                  const targetId = threadsList[0].id;
                  void sendPinToThread(targetId, {
                    id: crypto.randomUUID(),
                    name: sp.name,
                    detail: sp.detail,
                    latitude: sp.latitude,
                    longitude: sp.longitude,
                    iconKey: "place",
                    untilEpochMs: Date.now() + 2 * 3_600_000,
                    kind: "spot",
                  });
                }}
              >
                <LocationPinIcon size={15} />
                <span>{sp.name}</span>
              </button>
            ))}
            <button
              type="button"
              className="tempo-pill-btn tonal tempo-pressable"
              style={{ height: 36, fontSize: 13 }}
              onClick={() => {
                if (threadsList.length === 1) {
                  setDropPinThreadId(threadsList[0].id);
                  setMapPickerOpen(true);
                } else {
                  setThreadPickOpen(true);
                }
              }}
            >
              <AddLocationIcon size={16} />
              <span>{savedSpots.length > 0 ? t("ws_meetups_custom_btn") : t("ws_meetups_drop_pin_aria")}</span>
            </button>
          </div>
        </section>
      )}

      {/* Active threads */}
      <section className="tempo-stagger" style={{ ["--i" as string]: 1 }}>
        <div className="tempo-section-head">
          <h2>{t("ws_meetups_active_threads")}</h2>
        </div>

        {activeThreadsOnly.length === 0 ? (
          <div className="tempo-dashed-card" style={{ borderRadius: 24, flexDirection: "column", alignItems: "flex-start", gap: 10 }}>
            <div>
              <strong style={{ fontSize: 15 }}>{t("ws_meetups_no_active_threads")}</strong>
              <p className="tempo-muted" style={{ margin: "3px 0 0", fontSize: 13 }}>
                {threadsList.length === 0
                  ? t("ws_meetups_no_active_desc_empty")
                  : t("ws_meetups_no_active_desc_has")}
              </p>
            </div>
            <button
              type="button"
              className="tempo-pill-btn tonal"
              onClick={() => {
                if (threadsList.length === 0) navigate?.("/friends");
                else if (threadsList.length === 1) {
                  setDropPinThreadId(threadsList[0].id);
                  setMapPickerOpen(true);
                } else {
                  setThreadPickOpen(true);
                }
              }}
            >
              {threadsList.length === 0 ? t("ws_meetups_open_friends_btn") : t("meetups_drop_pin")}
            </button>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {activeThreadsOnly.map((tItem) => (
              <div
                key={tItem.id}
                className="tempo-bento-card"
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                  border: tItem.activePinsCount > 0 ? "1.5px solid var(--tempo-meetup-teal, #7DD3DB)" : undefined,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <div>
                    <strong style={{ fontSize: 17 }}>{tItem.title}</strong>
                    <div className="tempo-muted" style={{ fontSize: 12, marginTop: 2 }}>{tItem.subtitle}</div>
                  </div>
                  {tItem.activePinsCount > 0 && (
                    <span className="tempo-shared-frees-pill">
                      {tp("ws_meetups_live_pin_one", "ws_meetups_live_pin_other", tItem.activePinsCount)}
                    </span>
                  )}
                </div>

                {tItem.lastMessages.length > 0 && (
                  <div style={{ borderTop: "1px solid color-mix(in srgb, var(--md-sys-color-outline-variant) 35%, transparent)", paddingTop: 8, display: "flex", flexDirection: "column", gap: 6 }}>
                    {tItem.lastMessages.map((msg) => {
                      const mine = msg.senderId === accountId;
                      const sender = memberNames[msg.senderId] ?? t("ws_member_fallback");
                      const body = messagePreviewText(msg);
                      return (
                        <div
                          key={msg.id}
                          style={{
                            alignSelf: mine ? "flex-end" : "flex-start",
                            padding: "7px 12px",
                            borderRadius: 14,
                            background: mine ? "var(--md-sys-color-primary-container)" : "var(--md-sys-color-surface-container-high)",
                            color: mine ? "var(--md-sys-color-on-primary-container)" : "var(--md-sys-color-on-surface)",
                            maxWidth: "85%",
                          }}
                        >
                          {!mine && <span style={{ fontSize: 11, fontWeight: 700, color: avatarPastelColour(sender), marginRight: 6 }}>{sender}:</span>}
                          <span style={{ fontSize: 13, fontWeight: 600 }}>{body}</span>
                          <span className="tempo-muted" style={{ fontSize: 10, marginLeft: 8 }}>{formatClock(msg.createdAt)}</span>
                        </div>
                      );
                    })}
                  </div>
                )}

                <button
                  type="button"
                  className="tempo-pill-btn tempo-pressable"
                  style={{ width: "100%", justifyContent: "center", height: 42 }}
                  onClick={() => openThread(tItem.id)}
                >
                  <ChatBubbleIcon size={17} />
                  <span>{t("ws_open_thread")}</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Your groups */}
      <section className="tempo-bento-card tempo-stagger" style={{ ["--i" as string]: 2, display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <strong style={{ fontSize: 16 }}>{t("ws_meetups_your_groups")}</strong>
          <button
            type="button"
            className="tempo-icon-pill tempo-pressable"
            aria-label={t("ws_new_group")}
            onClick={() => setCreateGroupOpen(true)}
          >
            <AddIcon size={18} />
          </button>
        </div>

        {groups.length === 0 ? (
          <p className="tempo-muted" style={{ margin: 0, fontSize: 13 }}>{t("ws_meetups_no_groups_period")}</p>
        ) : (
          <div className="tempo-settings-list">
            {groups.map((g) => (
              <button
                key={g.id}
                type="button"
                className={`tempo-settings-row ${activeThreadId === g.id ? "is-active-desktop" : ""}`}
                onClick={() => openThread(g.id)}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <span
                    className="tempo-avatar-circle"
                    style={{ width: 38, height: 38, fontSize: 15, marginLeft: 0, border: "none", background: avatarPastelColour(g.name) }}
                  >
                    {(g.name.trim()[0] ?? "G").toUpperCase()}
                  </span>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 15 }}>{g.name}</div>
                    <div className="tempo-muted" style={{ fontSize: 12 }}>{t("ws_members_count", { count: g.members.length })}</div>
                  </div>
                </div>
                <span>→</span>
              </button>
            ))}
          </div>
        )}
      </section>
      </div>

      <div className="tempo-two-pane-detail">
        {renderThreadPane()}
      </div>

      {/* Pick Thread to Drop Pin */}
      <ModalSheet
        open={threadPickOpen}
        onClose={() => setThreadPickOpen(false)}
        title={t("meetups_drop_pin")}
        subtitle={t("ws_meetups_pick_thread_sub")}
      >
        <div className="tempo-settings-list">
          {threadsList.map((tItem) => (
            <button
              key={tItem.id}
              type="button"
              className="tempo-settings-row"
              onClick={() => {
                setThreadPickOpen(false);
                setDropPinThreadId(tItem.id);
                setMapPickerOpen(true);
              }}
            >
              <div>
                <div style={{ fontWeight: 700 }}>{tItem.title}</div>
                <div className="tempo-muted" style={{ fontSize: 12 }}>{tItem.subtitle}</div>
              </div>
              <span>→</span>
            </button>
          ))}
        </div>
      </ModalSheet>

      {/* Create Group Bottom Drawer */}
      <ModalSheet
        open={createGroupOpen}
        onClose={() => setCreateGroupOpen(false)}
        title={t("ws_new_group")}
        footer={
          <>
            <button type="button" className="tempo-pill-btn outlined" onClick={() => setCreateGroupOpen(false)}>{t("action_cancel")}</button>
            <button type="button" className="tempo-pill-btn" disabled={!newGroupName.trim()} onClick={() => void handleCreateGroup()}>
              {t("ws_create_copy_invite")}
            </button>
          </>
        }
      >
        <div className="tempo-field">
          <label className="tempo-field-label" htmlFor="meetup-grp-name">{t("ws_group_name_label")}</label>
          <input
            id="meetup-grp-name"
            className="tempo-input"
            maxLength={40}
            placeholder={t("ws_meetups_group_placeholder")}
            value={newGroupName}
            onChange={(e) => setNewGroupName(e.target.value)}
          />
        </div>
      </ModalSheet>

      {mapPickerOpen && dropPinThreadId && (
        <ErrorBoundary
          title={t("ws_meetups_map_error_title")}
          onClose={() => setMapPickerOpen(false)}
        >
          <Suspense fallback={null}>
            <MapPickerModal
              open={mapPickerOpen}
              isDark={isDark}
              onClose={() => setMapPickerOpen(false)}
              onSubmitPin={(pin) => void sendPinToThread(dropPinThreadId, pin)}
            />
          </Suspense>
        </ErrorBoundary>
      )}
      <plusPlugin.PlusModal open={plusModalOpen} onClose={() => setPlusModalOpen(false)} />
    </div>
  );
}
