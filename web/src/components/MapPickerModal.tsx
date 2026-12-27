import { useEffect, useId, useRef, useState } from "react";
import { useI18n } from "../i18n";
import { MapPlace, MeetupPin, SavedSpotsStore, searchPlaces } from "../services/chat";
import { SegmentedChoiceGroup } from "./AccessibleControls";
import { ModalSheet } from "./ModalSheet";

interface MapPickerModalProps {
  open: boolean;
  isDark: boolean;
  onClose: () => void;
  onSubmitPin: (pin: MeetupPin) => void;
}

const DEFAULT_CENTRE = { lat: 51.5074, lon: -0.1278 };

export function MapPickerModal({ open, isDark, onClose, onSubmitPin }: MapPickerModalProps) {
  const { t } = useI18n();
  const expiresLabelId = useId();
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<{ remove: () => void; flyTo: (opts: { center: [number, number]; zoom?: number }) => void } | null>(null);
  const markerRef = useRef<{ setLngLat: (ll: [number, number]) => unknown } | null>(null);

  const [coords, setCoords] = useState<{ lat: number; lon: number }>(DEFAULT_CENTRE);
  const [name, setName] = useState("");
  const nameRef = useRef(name);
  nameRef.current = name;
  const [detail, setDetail] = useState("");
  const [note, setNote] = useState("");
  const [pinKind, setPinKind] = useState<"meetup" | "spot">("meetup");
  const [expiryMinutes, setExpiryMinutes] = useState<number>(120); // 0 = None
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<MapPlace[]>([]);
  const [savedSpots, setSavedSpots] = useState<MapPlace[]>([]);
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void SavedSpotsStore.list()
      .then((spots) => {
        if (!cancelled) setSavedSpots(spots);
      })
      .catch(() => undefined);
    setMapError(null);
    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    if (!open || !mapContainerRef.current) return;
    let disposed = false;
    let fallbackApplied = false;

    void (async () => {
      try {
        const maplibregl = await import("maplibre-gl");
        await import("maplibre-gl/dist/maplibre-gl.css");
        if (disposed || !mapContainerRef.current) return;

        const styleUrl = isDark
          ? "https://tiles.openfreemap.org/styles/fiord"
          : "https://tiles.openfreemap.org/styles/liberty";

        const map = new maplibregl.Map({
          container: mapContainerRef.current,
          style: styleUrl,
          center: [coords.lon, coords.lat],
          zoom: 13,
        });
        const markerColor =
          getComputedStyle(document.documentElement).getPropertyValue("--md-sys-color-primary").trim() ||
          "#6750a4";
        const marker = new maplibregl.Marker({ color: markerColor })
          .setLngLat([coords.lon, coords.lat])
          .addTo(map);

        map.on("error", () => {
          // Fallback if fiord isn't reachable
          if (isDark && !fallbackApplied) {
            fallbackApplied = true;
            try {
              map.setStyle("https://tiles.openfreemap.org/styles/dark");
            } catch {
              // ignore
            }
          }
        });

        map.on("click", (e: { lngLat: { lat: number; lng: number } }) => {
          const { lat, lng } = e.lngLat;
          setCoords({ lat, lon: lng });
          marker.setLngLat([lng, lat]);
          if (!nameRef.current.trim()) setName(t("ws_map_default_meetup"));
        });

        mapInstanceRef.current = map;
        markerRef.current = marker;
      } catch {
        if (!disposed) setMapError(t("ws_map_offline_error"));
      }
    })();

    return () => {
      disposed = true;
      mapInstanceRef.current?.remove();
      mapInstanceRef.current = null;
      markerRef.current = null;
    };
  }, [open, isDark]);

  const moveMapTo = (lat: number, lon: number) => {
    setCoords({ lat, lon });
    markerRef.current?.setLngLat([lon, lat]);
    mapInstanceRef.current?.flyTo({ center: [lon, lat], zoom: 15 });
  };

  const runSearch = async () => {
    if (query.trim().length < 2) return;
    setSearching(true);
    setMapError(null);
    try {
      const list = await searchPlaces(query, coords.lat, coords.lon);
      setResults(list);
      if (list.length === 0) setMapError(t("ws_map_no_results"));
    } catch (e) {
      setMapError(e instanceof Error ? e.message : t("ws_map_search_failed"));
    } finally {
      setSearching(false);
    }
  };

  const useMyLocation = () => {
    if (!navigator.geolocation) {
      setMapError(t("ws_map_geo_unsupported"));
      return;
    }
    setLocating(true);
    setMapError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        moveMapTo(pos.coords.latitude, pos.coords.longitude);
        if (!name.trim()) setName(t("ws_map_near_me"));
      },
      () => {
        setLocating(false);
        setMapError(t("ws_map_geo_denied"));
      },
      { enableHighAccuracy: false, timeout: 8000 },
    );
  };

  const selectPlace = (place: MapPlace) => {
    setName(place.name);
    setDetail(place.detail);
    moveMapTo(place.latitude, place.longitude);
    setResults([]);
  };

  const saveCurrentSpot = async () => {
    const clean = name.trim() || t("ws_map_saved_spot_fallback");
    const place: MapPlace = {
      id: `spot:${coords.lat.toFixed(5)},${coords.lon.toFixed(5)}`,
      name: clean,
      latitude: coords.lat,
      longitude: coords.lon,
      detail: detail.trim() || `${coords.lat.toFixed(4)}, ${coords.lon.toFixed(4)}`,
    };
    setMapError(null);
    try {
      setSavedSpots(await SavedSpotsStore.save(place));
    } catch (e) {
      setMapError(e instanceof Error ? e.message : t("ws_map_save_spot_error"));
    }
  };

  const removeSavedSpot = async (spotId: string) => {
    setMapError(null);
    try {
      setSavedSpots(await SavedSpotsStore.remove(spotId));
    } catch (e) {
      setMapError(e instanceof Error ? e.message : t("ws_map_remove_spot_error"));
    }
  };

  const submit = () => {
    const cleanName = name.trim() || (pinKind === "spot" ? t("ws_map_current_spot") : t("ws_map_default_meetup"));
    onSubmitPin({
      id: crypto.randomUUID(),
      name: cleanName,
      detail: detail.trim() || null,
      latitude: coords.lat,
      longitude: coords.lon,
      iconKey: "place",
      untilEpochMs: expiryMinutes > 0 ? Date.now() + expiryMinutes * 60_000 : 0,
      note: note.trim(),
      kind: pinKind,
    });
    onClose();
  };

  return (
    <ModalSheet
      open={open}
      onClose={onClose}
      title={t("meetups_drop_pin")}
      subtitle={t("ws_map_subtitle")}
      maxWidth={620}
      footer={
        <>
          <button type="button" className="tempo-pill-btn outlined" onClick={onClose}>{t("action_cancel")}</button>
          <button type="button" className="tempo-pill-btn tonal" onClick={() => void saveCurrentSpot()}>
            {t("ws_map_save_spot")}
          </button>
          <button type="button" className="tempo-pill-btn" onClick={submit}>
            {t("ws_map_send_pin")}
          </button>
        </>
      }
    >
      <SegmentedChoiceGroup
        variant="segmented"
        aria-label={t("meetups_drop_pin")}
        style={{ alignSelf: "flex-start" }}
        value={pinKind}
        onChange={setPinKind}
        options={[
          { value: "spot" as const, label: t("ws_map_broadcast_spot") },
          { value: "meetup" as const, label: t("ws_map_meetup_request") },
        ]}
      />
      <div style={{ display: "flex", gap: 8 }}>
        <input
          className="tempo-input"
          aria-label={t("ws_map_search_placeholder")}
          placeholder={t("ws_map_search_placeholder")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") void runSearch(); }}
        />
        <button type="button" className="tempo-pill-btn tonal" disabled={searching} onClick={() => void runSearch()}>
          {searching ? "…" : t("ws_map_search_btn")}
        </button>
        <button type="button" className="tempo-pill-btn outlined" disabled={locating} onClick={useMyLocation}>
          {locating ? "…" : t("ws_map_near_me")}
        </button>
      </div>

      {mapError && (
        <div style={{ fontSize: 13, color: "var(--md-sys-color-error)" }}>{mapError}</div>
      )}

      {results.length > 0 && (
        <div className="tempo-settings-list">
          {results.map((r) => (
            <button key={r.id} type="button" className="tempo-settings-row" onClick={() => selectPlace(r)}>
              <div>
                <strong>{r.name}</strong>
                <div className="tempo-muted" style={{ fontSize: 12 }}>{r.detail}</div>
              </div>
              <span>{t("ws_map_use_btn")}</span>
            </button>
          ))}
        </div>
      )}

      {savedSpots.length > 0 && (
        <div className="tempo-chip-row">
          {savedSpots.map((sp) => (
            <span key={sp.id} className="tempo-choice-chip" style={{ paddingRight: 6 }}>
              <button
                type="button"
                style={{ border: "none", background: "transparent", color: "inherit", font: "inherit", cursor: "pointer", padding: 0 }}
                onClick={() => selectPlace(sp)}
              >
                ★ {sp.name}
              </button>
              <button
                type="button"
                aria-label={t("ws_remove_item_aria", { name: sp.name })}
                style={{ border: "none", background: "transparent", color: "var(--md-sys-color-on-surface-variant)", cursor: "pointer", padding: "0 4px" }}
                onClick={() => void removeSavedSpot(sp.id)}
              >
                ✕
              </button>
            </span>
          ))}
        </div>
      )}

      <div
        ref={mapContainerRef}
        style={{
          width: "100%",
          height: 220,
          borderRadius: 18,
          overflow: "hidden",
          border: "1px solid var(--md-sys-color-outline-variant)",
          background: "var(--md-sys-color-surface-container-low)",
        }}
      />

      <div className="tempo-field">
        <label className="tempo-field-label" htmlFor="pin-name">{t("ws_map_spot_name_label")}</label>
        <input id="pin-name" className="tempo-input" placeholder={t("ws_map_spot_name_placeholder")} value={name} onChange={(e) => setName(e.target.value)} />
      </div>

      <div className="tempo-field">
        <span id={expiresLabelId} className="tempo-field-label">{t("ws_map_expires_in")}</span>
        <SegmentedChoiceGroup
          variant="chip"
          aria-labelledby={expiresLabelId}
          value={expiryMinutes}
          onChange={setExpiryMinutes}
          options={[
            { value: 30, label: "30m" },
            { value: 60, label: "1h" },
            { value: 120, label: "2h" },
            { value: 0, label: t("ws_map_expiry_none") },
          ]}
        />
      </div>

      <div className="tempo-field">
        <label className="tempo-field-label" htmlFor="pin-note">{t("ws_map_note_label")}</label>
        <input id="pin-note" className="tempo-input" placeholder={t("ws_map_note_placeholder")} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
    </ModalSheet>
  );
}
