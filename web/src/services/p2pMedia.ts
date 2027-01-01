import { newKey, open, seal, sha256Bytes } from "../core/crypto";
import {
  cacheDecryptedMedia,
  ChatMessage,
  ChatPayload,
  downloadEphemeralMedia,
  getCachedDecryptedMedia,
  sendThreadMessage,
  uploadEphemeralMedia,
} from "./chat";

export const MAX_IMAGE_DIM = 960;
export const DEFAULT_IMAGE_QUALITY = 0.78;
export const MAX_EPHEMERAL_IMAGE_BYTES = 512 * 1024;
const P2P_HANDSHAKE_TIMEOUT_MS = 2500;
const P2P_CHUNK_SIZE = 16 * 1024;

export interface CompressedImage {
  bytes: Uint8Array;
  mime: string;
  width: number;
  height: number;
}

export interface EncryptedImageBundle {
  encrypted: Uint8Array;
  mediaKey: string;
  mediaSha256: string;
  size: number;
}

export interface P2pSendResult {
  payload: ChatPayload;
  transferMode: "p2p" | "ephemeral";
  previewBytes: Uint8Array;
  mediaMime: string;
}

function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  return bytesToHex(await sha256Bytes(bytes));
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), mime, quality);
    } catch {
      resolve(null);
    }
  });
}

async function loadImageSource(file: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; cleanup: () => void }> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close?.(),
      };
    } catch {
      // fall through to HTMLImageElement
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not decode image"));
      el.src = url;
    });
    return {
      source: img,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      cleanup: () => URL.revokeObjectURL(url),
    };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

export async function compressImageFile(
  file: Blob,
  maxDim = MAX_IMAGE_DIM,
  quality = DEFAULT_IMAGE_QUALITY,
): Promise<CompressedImage> {
  const { source, width: origW, height: origH, cleanup } = await loadImageSource(file);
  try {
    const scale = Math.min(1, maxDim / Math.max(1, origW, origH));
    const width = Math.max(1, Math.round(origW * scale));
    const height = Math.max(1, Math.round(origH * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D context unavailable");
    ctx.drawImage(source, 0, 0, width, height);

    let blob = await canvasToBlob(canvas, "image/webp", quality);
    let mime = "image/webp";
    if (!blob || blob.type !== "image/webp") {
      blob = await canvasToBlob(canvas, "image/jpeg", quality);
      mime = "image/jpeg";
    }
    if (!blob) throw new Error("Failed to encode compressed image");
    let bytes = new Uint8Array(await blob.arrayBuffer());

    // Gently reduce quality if compressed image is still close to the 512 KB relay cap
    if (bytes.byteLength > MAX_EPHEMERAL_IMAGE_BYTES - 1024) {
      const fallback = await canvasToBlob(canvas, "image/jpeg", 0.62);
      if (fallback) {
        bytes = new Uint8Array(await fallback.arrayBuffer());
        mime = "image/jpeg";
      }
    }
    if (bytes.byteLength > MAX_EPHEMERAL_IMAGE_BYTES - 64) {
      throw new Error("Image is too large even after compression (max 512 KB encrypted)");
    }
    return { bytes, mime, width, height };
  } finally {
    cleanup();
  }
}

export async function encryptImageBytes(plainBytes: Uint8Array): Promise<EncryptedImageBundle> {
  const mediaKey = newKey();
  const mediaSha256 = await sha256Hex(plainBytes);
  const encrypted = await seal(plainBytes, mediaKey);
  return { encrypted, mediaKey, mediaSha256, size: encrypted.byteLength };
}

export async function decryptAndVerifyImage(
  encrypted: Uint8Array,
  mediaKey: string,
  expectedSha256?: string | null,
): Promise<Uint8Array> {
  const plain = await open(encrypted, mediaKey);
  if (expectedSha256) {
    const actual = await sha256Hex(plain);
    if (actual !== expectedSha256) {
      throw new Error("Image integrity check failed");
    }
  }
  return plain;
}

// ---- WebRTC DataChannel P2P signaling & transfer ----

const ICE_SERVERS: RTCIceServer[] = [{ urls: "stun:stun.l.google.com:19302" }];

interface ActivePeerOffer {
  pc: RTCPeerConnection;
  dc: RTCDataChannel | null;
  encrypted: Uint8Array;
  signalId: string;
  threadId: string;
  threadKey: string;
  resolved: boolean;
  onSuccess: () => void;
  onFail: () => void;
  timer: ReturnType<typeof setTimeout>;
}

const outgoingOffers = new Map<string, ActivePeerOffer>();
const incomingPeers = new Map<string, { pc: RTCPeerConnection; chunks: Uint8Array[]; receivedBytes: number; mediaId: string }>();
const processedSignals = new Set<string>();

export function resetP2pStateForTests(): void {
  for (const offer of outgoingOffers.values()) {
    clearTimeout(offer.timer);
    try { offer.dc?.close(); } catch { /* ignore */ }
    try { offer.pc.close(); } catch { /* ignore */ }
  }
  outgoingOffers.clear();
  for (const peer of incomingPeers.values()) {
    try { peer.pc.close(); } catch { /* ignore */ }
  }
  incomingPeers.clear();
  processedSignals.clear();
}

function sendEncryptedChunks(dc: RTCDataChannel, bytes: Uint8Array): void {
  dc.send(JSON.stringify({ kind: "meta", size: bytes.byteLength }));
  for (let offset = 0; offset < bytes.byteLength; offset += P2P_CHUNK_SIZE) {
    const slice = bytes.slice(offset, Math.min(bytes.byteLength, offset + P2P_CHUNK_SIZE));
    dc.send(slice);
  }
  dc.send(JSON.stringify({ kind: "eof" }));
}

async function attemptP2pSend(
  threadId: string,
  threadKey: string,
  transferId: string,
  encrypted: Uint8Array,
  timeoutMs = P2P_HANDSHAKE_TIMEOUT_MS,
): Promise<boolean> {
  if (typeof RTCPeerConnection === "undefined") return false;
  const signalId = `sig-${crypto.randomUUID()}`;
  const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
  const dc = pc.createDataChannel(`tempo-media-${transferId}`, { ordered: true });
  dc.binaryType = "arraybuffer";

  return new Promise<boolean>((resolve) => {
    const finish = (ok: boolean) => {
      const entry = outgoingOffers.get(signalId);
      if (!entry || entry.resolved) return;
      entry.resolved = true;
      clearTimeout(entry.timer);
      if (!ok) {
        outgoingOffers.delete(signalId);
        try { dc.close(); } catch { /* ignore */ }
        try { pc.close(); } catch { /* ignore */ }
      }
      resolve(ok);
    };

    const timer = setTimeout(() => finish(false), timeoutMs);
    outgoingOffers.set(signalId, {
      pc,
      dc,
      encrypted,
      signalId,
      threadId,
      threadKey,
      resolved: false,
      onSuccess: () => finish(true),
      onFail: () => finish(false),
      timer,
    });

    dc.onopen = () => {
      try {
        sendEncryptedChunks(dc, encrypted);
        finish(true);
        window.setTimeout(() => {
          outgoingOffers.delete(signalId);
          try { dc.close(); } catch { /* ignore */ }
          try { pc.close(); } catch { /* ignore */ }
        }, 5000);
      } catch {
        finish(false);
      }
    };
    dc.onerror = () => finish(false);

    pc.onicecandidate = (ev) => {
      if (!ev.candidate) return;
      void sendThreadMessage(threadId, threadKey, {
        v: 1,
        type: "rtc_signal",
        text: "",
        signalId,
        signalTargetId: transferId,
        signalKind: "ice",
        signalData: JSON.stringify(ev.candidate.toJSON()),
      }).catch(() => undefined);
    };

    void (async () => {
      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await sendThreadMessage(threadId, threadKey, {
          v: 1,
          type: "rtc_signal",
          text: "",
          signalId,
          signalTargetId: transferId,
          signalKind: "offer",
          signalData: JSON.stringify(offer),
        });
      } catch {
        finish(false);
      }
    })();
  });
}

export async function handleIncomingRtcSignal(
  msg: ChatMessage,
  selfAccountId: string,
  threadKey: string,
  onMediaReceived?: (mediaId: string, encryptedBytes: Uint8Array) => void,
): Promise<void> {
  if (msg.payload.type !== "rtc_signal" || msg.senderId === selfAccountId) return;
  if (typeof RTCPeerConnection === "undefined") return;
  const { signalId, signalKind, signalData, signalTargetId } = msg.payload;
  if (!signalId || !signalKind || !signalData) return;

  const dedupeKey = `${msg.id}:${signalKind}`;
  if (processedSignals.has(dedupeKey)) return;
  processedSignals.add(dedupeKey);

  try {
    if (signalKind === "answer") {
      const offer = outgoingOffers.get(signalId);
      if (!offer || offer.pc.signalingState === "closed") return;
      const desc = JSON.parse(signalData) as RTCSessionDescriptionInit;
      await offer.pc.setRemoteDescription(desc);
      return;
    }

    if (signalKind === "ice") {
      const offer = outgoingOffers.get(signalId);
      const incoming = incomingPeers.get(signalId);
      const candidate = JSON.parse(signalData) as RTCIceCandidateInit;
      if (offer && offer.pc.signalingState !== "closed") {
        await offer.pc.addIceCandidate(candidate);
      } else if (incoming && incoming.pc.signalingState !== "closed") {
        await incoming.pc.addIceCandidate(candidate);
      }
      return;
    }

    if (signalKind === "offer" && signalTargetId) {
      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      const state = { pc, chunks: [] as Uint8Array[], receivedBytes: 0, mediaId: signalTargetId };
      incomingPeers.set(signalId, state);

      pc.onicecandidate = (ev) => {
        if (!ev.candidate) return;
        void sendThreadMessage(msg.threadId, threadKey, {
          v: 1,
          type: "rtc_signal",
          text: "",
          signalId,
          signalTargetId,
          signalKind: "ice",
          signalData: JSON.stringify(ev.candidate.toJSON()),
        }).catch(() => undefined);
      };

      pc.ondatachannel = (ev) => {
        const dc = ev.channel;
        dc.binaryType = "arraybuffer";
        dc.onmessage = (mEv) => {
          if (typeof mEv.data === "string") {
            try {
              const ctrl = JSON.parse(mEv.data) as { kind?: string };
              if (ctrl.kind === "eof") {
                const combined = new Uint8Array(state.receivedBytes);
                let offset = 0;
                for (const c of state.chunks) {
                  combined.set(c, offset);
                  offset += c.byteLength;
                }
                onMediaReceived?.(signalTargetId, combined);
                incomingPeers.delete(signalId);
                try { dc.close(); } catch { /* ignore */ }
                try { pc.close(); } catch { /* ignore */ }
              }
            } catch {
              // ignore malformed control frame
            }
          } else if (mEv.data instanceof ArrayBuffer) {
            const chunk = new Uint8Array(mEv.data);
            state.chunks.push(chunk);
            state.receivedBytes += chunk.byteLength;
          }
        };
      };

      const offerDesc = JSON.parse(signalData) as RTCSessionDescriptionInit;
      await pc.setRemoteDescription(offerDesc);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await sendThreadMessage(msg.threadId, threadKey, {
        v: 1,
        type: "rtc_signal",
        text: "",
        signalId,
        signalTargetId,
        signalKind: "answer",
        signalData: JSON.stringify(answer),
      });
    }
  } catch {
    // Non-fatal: sender falls back to ephemeral relay
  }
}

export async function sendEncryptedImage(opts: {
  threadId: string;
  threadKey: string;
  file: Blob;
  caption?: string;
  replyTo?: { messageId: string; senderId: string; preview: string } | null;
  tryP2p?: boolean;
}): Promise<P2pSendResult> {
  const compressed = await compressImageFile(opts.file);
  const encrypted = await encryptImageBytes(compressed.bytes);

  let mediaId: string;
  let transferMode: "p2p" | "ephemeral" = "ephemeral";

  if (opts.tryP2p && typeof RTCPeerConnection !== "undefined") {
    const transferId = `p2p:${crypto.randomUUID()}`;
    const p2pOk = await attemptP2pSend(opts.threadId, opts.threadKey, transferId, encrypted.encrypted);
    if (p2pOk) {
      mediaId = transferId;
      transferMode = "p2p";
    } else {
      const uploaded = await uploadEphemeralMedia(opts.threadId, encrypted.encrypted);
      mediaId = uploaded.mediaId;
      transferMode = "ephemeral";
    }
  } else {
    const uploaded = await uploadEphemeralMedia(opts.threadId, encrypted.encrypted);
    mediaId = uploaded.mediaId;
    transferMode = "ephemeral";
  }

  // Cache locally on sender immediately so sender sees photo even after 15-min TTL
  await cacheDecryptedMedia(mediaId, compressed.bytes, compressed.mime);

  const payload: ChatPayload = {
    v: 1,
    type: "image",
    text: opts.caption?.trim() ?? "",
    mediaId,
    mediaKey: encrypted.mediaKey,
    mediaMime: compressed.mime,
    mediaWidth: compressed.width,
    mediaHeight: compressed.height,
    mediaSize: encrypted.size,
    mediaSha256: encrypted.mediaSha256,
    transferMode,
    ...(opts.replyTo
      ? {
          replyToMessageId: opts.replyTo.messageId,
          replyToSenderId: opts.replyTo.senderId,
          replyToPreview: opts.replyTo.preview,
        }
      : {}),
  };

  return {
    payload,
    transferMode,
    previewBytes: compressed.bytes,
    mediaMime: compressed.mime,
  };
}

export async function loadAndDecryptImage(
  threadId: string,
  payload: ChatPayload,
): Promise<{ bytes: Uint8Array; mime: string } | null> {
  const { mediaId, mediaKey, mediaMime, mediaSha256 } = payload;
  if (!mediaId || !mediaKey) return null;

  const cached = await getCachedDecryptedMedia(mediaId);
  if (cached) return cached;

  if (mediaId.startsWith("p2p:")) {
    // P2P media waits for direct DataChannel arrival and local cache write
    return null;
  }

  const encrypted = await downloadEphemeralMedia(threadId, mediaId);
  if (!encrypted) return null;

  const plain = await decryptAndVerifyImage(encrypted, mediaKey, mediaSha256);
  const mime = mediaMime || "image/jpeg";
  await cacheDecryptedMedia(mediaId, plain, mime);
  return { bytes: plain, mime };
}
