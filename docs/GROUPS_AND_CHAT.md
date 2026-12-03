# Groups, Encrypted Chat & Nearby Spots — Design & Plan

This document outlines the next evolution of Social Tempo: turning **Friends & Groups** into a rich group-centric hub (inspired by Life360's group model, built for timetables and meetups rather than always-on tracking), adding **end-to-end encrypted messaging** and **free nearby-spot sharing** (e.g. `"Tesco?"` with a `"Show on map"` card), and keeping everything inside the **Cloudflare Workers + D1 Free plan**.

> Every social feature remains **optional**, **end-to-end encrypted**, and **free-tier safe** per [Social](SOCIAL.md#ground-rules). No background location tracking, no public directory, and no paid APIs.

---

## 1. Navigation & Timetable Ownership

Right now, other people's synced timetables live alongside yours in the top-left timetable chip. Separating ownership makes both places clearer:

- **Top-left `TimetableChip` ("Your timetables"):** shows **only your own timetables** (plus any local file imports you mark as your own). Switching between your College, Work, or Personal schedules stays clean and uncluttered.
- **Bottom-bar `Friends` tab:** becomes the single home for **Groups** and **Direct Friends**.
  - **Groups:** each group acts as a shared space showing:
    1. **Who's free now / next** (with `"Everyone free"` vs `"3 of 4 free"` pills and a `"Suggest meetup"` CTA).
    2. **Group chat** (messages, shared-free cards, and `"Tesco?"` spot cards).
    3. **Member timetables** (tap any member avatar/chip to inspect their week/today schedule without polluting your personal timetable switcher).
  - **Direct Friends:** tap a friend to open a detail view with their **Profile & level**, **Shared frees**, **Direct messages**, and **Timetable**.
- **Foldables & Tablets (e.g. Galaxy Z Fold5 unfolded):** follows Material 3 Expressive's **List–Detail canonical layout** — the Groups & Friends list stays in the left pane (`surfaceContainer`) while the selected group's chat, frees, and member timetables open in the right pane (`surface`).

---

## 2. Home Tab & Onboarding Updates

- **Home `FreesCard` CTAs:**
  - When a group or friend shares an upcoming free slot, `FreesCard` offers a one-tap action chip/button (`"Message Study group"` or `"Meet up?"`) that opens that group or friend's chat pre-filled or focused on that free interval.
  - When no friends or groups exist yet, the empty card points straight to the `Friends` tab (already wired).
- **Onboarding (optional intro):**
  - Keep onboarding fast for offline users, and add a light, skippable step/tip after timetable creation (or when signing in on the Welcome screen): *"Add friends or join a group to see when you're free and pick a spot to meet."*

---

## 3. End-to-End Encrypted Group & Direct Messaging

### Encryption model
- **Group chats:** reuse the group's existing 256-bit `groupKey` (AES-256-GCM). Every message payload is sealed client-side before upload; the server sees only `thread_id`, sender `account_id`, timestamp, and ciphertext.
- **Direct messages (1:1):**
  - Derive or exchange a symmetric `dmKey` when two accounts become friends (e.g. X25519 public key stored on `accounts`, or a fresh random `dmKey` sealed in `friend_requests` / `friendships` just like profile keys).
  - Both directions use the same `dmKey` to encrypt/decrypt messages locally.

### D1 schema & Worker routes (Cloudflare Free tier)
Add one lightweight `messages` table to `server/share/schema.sql`:

```sql
CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL,      -- groupId, or sorted "dm:<minId>:<maxId>"
  sender_id TEXT NOT NULL,
  body_blob BLOB NOT NULL,      -- AES-256-GCM ciphertext (<= 4 KB)
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL   -- auto-deleted after 30 days
);
CREATE INDEX IF NOT EXISTS messages_thread_time ON messages (thread_id, created_at);
```

- **Routes:**
  - `GET /api/chat/:threadId?after=<ts>`: verify caller is a member of the group (or friend in the DM pair), return encrypted messages newer than `after` (capped at 50 per page, with an `ETag` / `304` when unchanged).
  - `POST /api/chat/:threadId`: verify membership/friendship, store `body_blob` (`<= 4 KB`), set `expires_at = now + 30 days`.
  - Daily cron (`17 3 * * *`) deletes expired messages (`expires_at < now`); `DELETE /api/me` and `DELETE /api/groups/:id` purge messages immediately.
- **Free-tier budget fit:**
  - No Durable Objects or WebSockets required (avoids paid DO/WebSocket duration charges).
  - Polling runs **only while a chat screen is open** (every 5–10s, backing off to 30s when idle) and uses `after=<lastTimestamp>` + `ETag`. Each quiet poll reads at most 1 index/row, fitting comfortably under D1's **5M rows read/day** and **100k Worker requests/day** Free limits.

---

## 4. Nearby Spots & Place Cards ("Tesco?") via Free APIs

Instead of continuous background GPS, location is **explicit and user-initiated**:

1. **Trigger:** in chat (or from a shared-free `"Meet up?"` CTA), tapping the **Spot** button (`Icons.Outlined.Place`) opens a compact `EditorSheet`.
2. **Coarse/one-shot location:** requests `ACCESS_COARSE_LOCATION` (or fine on tap) once to bias search results near where you are right now. Never stored or sent to Tempo's servers unless you explicitly send a chosen spot in an encrypted message.
3. **Free place search APIs (no API key / no billing):**
   - **Primary — Photon (OpenStreetMap by Komoot):** `GET https://photon.komoot.io/api?q=<query>&lat=<lat>&lon=<lon>&limit=6`
     - Free OpenStreetMap search with location bias, no API key required.
     - Query only on explicit submit or debounced (`>= 600 ms`, min 3 chars) + cache recent results locally for 15 minutes to respect Photon's fair-use policy.
   - **Quick category chips (Overpass / Photon):** one-tap chips for `"Coffee"`, `"Supermarket"`, `"Library"`, `"Food"` biased around your current coordinates.
   - **Fallback:** Android's built-in `Geocoder` (offline/Play Services, zero quota) if Photon is unreachable or throttled.
4. **Encrypted message format:**
   ```json
   {
     "v": 1,
     "type": "spot",
     "text": "Tesco?",
     "spot": {
       "name": "Tesco Express",
       "detail": "High Street",
       "lat": 51.5074,
       "lon": -0.1278
     }
   }
   ```
5. **M3 Expressive chat bubble & map handoff:**
   - Renders as a nested `RoundedCornerShape(20.dp)` `tertiaryContainer` card inside the chat bubble showing the spot name, short street/area, optional message (`"Tesco?"`), and a tonal `"Show on map"` button.
   - Tapping `"Show on map"` fires an Android `geo:` intent (`geo:<lat>,<lon>?q=<lat>,<lon>(<name>)`) so the user's preferred maps app opens the exact pin — zero embedded map SDK bloat and zero Maps billing.

---

## 5. Recommended Delivery Order

1. **Phase 1 — Groups UI & Switcher Separation:**
   - Restrict top-left `TimetableChip` to your own timetables.
   - Give Groups & Friends dedicated detail views (Free together + Member timetables), add the Home `FreesCard` meetup CTA, and add two-pane support for unfolded foldables (Z Fold5).
2. **Phase 2 — Encrypted Chat (`messages` D1 table):**
   - Deploy `messages` schema + `/api/chat/:threadId` routes and add the `Chat` tab inside Group & Friend views (plus `dmKey` exchange for direct messages).
3. **Phase 3 — Nearby Spots (`"Tesco?"`):**
   - Add the one-shot location-biased Photon + `Geocoder` spot picker sheet and M3 Expressive Place Card with `"Show on map"` (`geo:` intent).
4. **Phase 4 — Onboarding Intro:**
   - Add an optional, skippable intro screen/card introducing Groups & shared-free meetups.
