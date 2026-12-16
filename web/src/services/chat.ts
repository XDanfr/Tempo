import { fromBase64Url, open, profileKey, seal, sha256Bytes, toBase64Url } from "../core/crypto";
import { getMeta, setMeta } from "../storage/db";
import { apiRequest, throwApiError } from "./api";
import { FriendStore, GroupStore } from "./social";

const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder("utf-8", { fatal: true });

export interface MeetupPin {
  id: string;
  name: string;
  detail?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  iconKey?: string;
  untilEpochMs?: number;
  note?: string;
  spanStartMin?: number | null;
  spanEndMin?: number | null;
  kind?: string; // "meetup" or "spot"
}

export interface ChatPayload {
  v: number;
  type: "text" | "pin" | "rsvp" | "pin_clear";
  text: string;
  pin?: MeetupPin | null;
  replyToPinId?: string | null;
  rsvp?: "going" | "maybe" | "cant_go" | "on_my_way" | null;
}

export interface ChatMessage {
  id: string;
  threadId: string;
  senderId: string;
  createdAt: number;
  payload: ChatPayload;
}

export interface ActivePin {
  pin: MeetupPin;
  threadId: string;
  creatorId: string;
  createdAt: number;
  goingIds: string[];
  maybeIds: string[];
  cantGoIds: string[];
}

export interface MapPlace {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  detail: string;
}

export function dmThreadId(accountA: string, accountB: string): string {
  return accountA < accountB ? `dm:${accountA}:${accountB}` : `dm:${accountB}:${accountA}`;
}

export async function dmThreadKey(vaultKey: string, friendProfileKey: string): Promise<string> {
  const mine = await profileKey(vaultKey);
  const sorted = [mine, friendProfileKey].sort();
  const digest = await sha256Bytes(utf8Encoder.encode(`tempo-dm-v1:${sorted[0]}:${sorted[1]}`));
  return toBase64Url(digest);
}

export async function resolveThreadKey(
  accountId: string,
  vaultKey: string | null,
  threadId: string,
): Promise<string | null> {
  if (threadId.startsWith("dm:")) {
    if (!vaultKey) return null;
    const parts = threadId.split(":");
    const otherId = parts.slice(1).find((id) => id !== accountId);
    if (!otherId) return null;
    const keys = await FriendStore.keys();
    const friendKey = keys[otherId];
    if (!friendKey) return null;
    return dmThreadKey(vaultKey, friendKey);
  }
  return GroupStore.keyFor(threadId);
}

const threadEtags = new Map<string, string>();
let lastNominatimAt = 0;

export function resetChatStateForTests(): void {
  threadEtags.clear();
  lastNominatimAt = 0;
}

/**
 * Union two message lists by id, oldest first. Poll results are merged
 * into current UI state with this so a poll that started before an
 * optimistic send completed cannot wipe the just-sent message from view
 * (it reappears on the next poll, but the flicker reads as a lost message).
 */
export function mergeChatMessages(a: ChatMessage[], b: ChatMessage[]): ChatMessage[] {
  if (a.length === 0) return b;
  if (b.length === 0) return a;
  const byId = new Map<string, ChatMessage>();
  for (const m of a) byId.set(m.id, m);
  for (const m of b) byId.set(m.id, m);
  return Array.from(byId.values()).sort((x, y) => x.createdAt - y.createdAt);
}

export async function fetchThreadMessages(
  threadId: string,
  key: string,
  cached: ChatMessage[],
): Promise<ChatMessage[]> {
  const after = cached.reduce((max, m) => Math.max(max, m.createdAt), 0);
  const etagKey = `${threadId}:${after}`;
  const etag = threadEtags.get(etagKey);
  const res = await apiRequest(`/chat/${encodeURIComponent(threadId)}?after=${after}`, {
    headers: etag ? { "If-None-Match": etag } : undefined,
  });
  if (res.status === 304) return cached;
  if (res.status !== 200) throwApiError(res.status, res.bytes);
  const nextEtag = res.headers.get("etag");
  if (nextEtag) threadEtags.set(etagKey, nextEtag);

  const raw = res.json<{
    messages: Array<{ id: string; senderId: string; bodyBlob: string; createdAt: number }>;
  }>();
  const fresh: ChatMessage[] = [];
  for (const m of raw.messages ?? []) {
    if (!m.bodyBlob) continue;
    try {
      const plain = await open(fromBase64Url(m.bodyBlob), key);
      const payload = JSON.parse(utf8Decoder.decode(plain)) as ChatPayload;
      fresh.push({
        id: m.id,
        threadId,
        senderId: m.senderId,
        createdAt: m.createdAt,
        payload,
      });
    } catch {
      // skip undecryptable message
    }
  }
  if (fresh.length === 0) return cached;
  return mergeChatMessages(cached, fresh);
}

export async function sendThreadMessage(
  threadId: string,
  key: string,
  payload: ChatPayload,
): Promise<ChatMessage> {
  const bodyBlob = toBase64Url(await seal(utf8Encoder.encode(JSON.stringify(payload)), key));
  const res = await apiRequest(`/chat/${encodeURIComponent(threadId)}`, {
    method: "POST",
    json: { bodyBlob },
  });
  if (res.status !== 201) throwApiError(res.status, res.bytes);
  const created = res.json<{ id: string; senderId: string; createdAt: number }>();
  return {
    id: created.id,
    threadId,
    senderId: created.senderId,
    createdAt: created.createdAt,
    payload,
  };
}

export function resolveActivePins(messages: ChatMessage[], nowMs = Date.now()): ActivePin[] {
  const clearedPinIds = new Set(
    messages
      .filter((m) => m.payload.type === "pin_clear" && m.payload.replyToPinId)
      .map((m) => m.payload.replyToPinId!),
  );
  const pins = messages.filter((m) => m.payload.type === "pin" && m.payload.pin);
  const rsvps = messages.filter((m) => m.payload.type === "rsvp" && m.payload.replyToPinId);

  return pins
    .map((msg) => {
      const pin = msg.payload.pin!;
      if (clearedPinIds.has(pin.id)) return null;
      if ((pin.untilEpochMs ?? 0) > 0 && (pin.untilEpochMs ?? 0) <= nowMs) return null;
      const latestByUser = new Map<string, string>();
      latestByUser.set(msg.senderId, "going");
      for (const r of rsvps) {
        if (r.payload.replyToPinId === pin.id && r.payload.rsvp) {
          latestByUser.set(r.senderId, r.payload.rsvp);
        }
      }
      const goingIds: string[] = [];
      const maybeIds: string[] = [];
      const cantGoIds: string[] = [];
      for (const [uid, status] of latestByUser.entries()) {
        if (status === "going" || status === "on_my_way") goingIds.push(uid);
        else if (status === "maybe") maybeIds.push(uid);
        else if (status === "cant_go") cantGoIds.push(uid);
      }
      return {
        pin,
        threadId: msg.threadId,
        creatorId: msg.senderId,
        createdAt: msg.createdAt,
        goingIds,
        maybeIds,
        cantGoIds,
      };
    })
    .filter((p): p is ActivePin => p !== null)
    .sort((a, b) => b.createdAt - a.createdAt);
}

// ---- Place Search (Photon primary, Nominatim fallback) & Saved Spots ----

export async function searchPlaces(
  query: string,
  nearLat = 51.5074,
  nearLon = -0.1278,
  limit = 6,
): Promise<MapPlace[]> {
  const clean = query.trim();
  if (clean.length < 2) return [];

  try {
    const photonUrl =
      `https://photon.komoot.io/api?q=${encodeURIComponent(clean)}` +
      `&lat=${nearLat}&lon=${nearLon}&limit=${limit}`;
    const res = await fetch(photonUrl);
    if (res.ok) {
      const geo = (await res.json()) as {
        features?: Array<{
          geometry?: { coordinates?: [number, number] };
          properties?: { osm_id?: number; name?: string; street?: string; city?: string; country?: string };
        }>;
      };
      const results = (geo.features ?? [])
        .map((f, idx) => {
          const coords = f.geometry?.coordinates;
          if (!coords || coords.length < 2) return null;
          const p = f.properties ?? {};
          const name = p.name || p.street || clean;
          const detail = [p.street, p.city, p.country].filter(Boolean).join(", ");
          return {
            id: `photon:${p.osm_id ?? idx}:${coords[1]},${coords[0]}`,
            name,
            latitude: coords[1],
            longitude: coords[0],
            detail: detail || name,
          };
        })
        .filter((x): x is MapPlace => x !== null);
      if (results.length > 0) return results;
    }
  } catch {
    // Fall back to Nominatim
  }

  const now = Date.now();
  const wait = 1100 - (now - lastNominatimAt);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastNominatimAt = Date.now();

  const nomUrl =
    `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=${limit}` +
    `&q=${encodeURIComponent(clean)}&lat=${nearLat}&lon=${nearLon}`;
  const res = await fetch(nomUrl, { referrerPolicy: "origin" });
  if (!res.ok) throw new Error(`Place search unavailable (${res.status})`);
  const list = (await res.json()) as Array<{ display_name: string; lat: string; lon: string }>;
  return list.map((r) => ({
    id: `nominatim:${r.lat},${r.lon}`,
    name: r.display_name.split(",")[0] ?? clean,
    latitude: Number(r.lat),
    longitude: Number(r.lon),
    detail: r.display_name,
  }));
}

const SAVED_SPOTS_KEY = "saved-spots-v1";

export const SavedSpotsStore = {
  async list(): Promise<MapPlace[]> {
    return ((await getMeta<MapPlace[]>(SAVED_SPOTS_KEY)) ?? []).slice();
  },

  async save(place: MapPlace): Promise<MapPlace[]> {
    const existing = await SavedSpotsStore.list();
    const next = [place, ...existing.filter((p) => p.id !== place.id)].slice(0, 20);
    await setMeta(SAVED_SPOTS_KEY, next);
    return next;
  },

  async remove(id: string): Promise<MapPlace[]> {
    const existing = await SavedSpotsStore.list();
    const next = existing.filter((p) => p.id !== id);
    await setMeta(SAVED_SPOTS_KEY, next);
    return next;
  },
};

export function externalMapUrl(lat: number, lon: number, name: string): string {
  if (typeof navigator !== "undefined" && /iPhone|iPad|iPod|Macintosh/i.test(navigator.userAgent)) {
    return `https://maps.apple.com/?ll=${lat},${lon}&q=${encodeURIComponent(name)}`;
  }
  return `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=16/${lat}/${lon}`;
}
