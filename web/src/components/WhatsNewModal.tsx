import { useEffect, useState } from "react";
import {
  formatReleaseMonthYear,
  getHighlightsForPlatform,
  RELEASES,
  ReleaseEntry,
} from "../core/releases";
import { useI18n } from "../i18n";
import {
  ChatBubbleIcon,
  DevicesIcon,
  GroupIcon,
  HomeIcon,
  KeyIcon,
  LinkIcon,
  LockIcon,
  NewReleasesIcon,
  ShieldIcon,
  TrashIcon,
} from "./Icons";
import { ModalSheet } from "./ModalSheet";

interface WhatsNewModalProps {
  open: boolean;
  onClose: () => void;
  releases?: ReleaseEntry[];
}

export function renderReleaseIcon(iconKey: string) {
  switch (iconKey) {
    case "key":
      return <KeyIcon size={20} />;
    case "devices":
      return <DevicesIcon size={20} />;
    case "group":
      return <GroupIcon size={20} />;
    case "link":
      return <LinkIcon size={20} />;
    case "lock":
      return <LockIcon size={20} />;
    case "shield":
      return <ShieldIcon size={20} />;
    case "delete":
      return <TrashIcon size={20} />;
    case "chat":
      return <ChatBubbleIcon size={20} />;
    case "home":
      return <HomeIcon size={20} />;
    default:
      return <NewReleasesIcon size={20} />;
  }
}

export function WhatsNewModal({ open, onClose, releases = RELEASES }: WhatsNewModalProps) {
  const { t } = useI18n();
  const [selectedVersion, setSelectedVersion] = useState<string>(() => releases[0]?.versionName ?? "");

  useEffect(() => {
    if (open && releases.length > 0) {
      setSelectedVersion(releases[0].versionName);
    }
  }, [open, releases]);

  const activeRelease =
    releases.find((r) => r.versionName === selectedVersion) ?? releases[0] ?? null;

  if (!activeRelease) return null;

  const highlights = getHighlightsForPlatform(activeRelease, "web");
  const subtitle = activeRelease.date
    ? t("whats_new_released_subtitle", { date: formatReleaseMonthYear(activeRelease.date) })
    : activeRelease.headline;

  return (
    <ModalSheet
      open={open}
      onClose={onClose}
      title={t("whats_new_title_version", { version: activeRelease.versionName })}
      subtitle={subtitle}
      maxWidth={480}
      footer={
        <button
          type="button"
          className="tempo-pill-btn tempo-pressable"
          style={{ width: "100%", height: 48, justifyContent: "center" }}
          onClick={onClose}
        >
          {t("action_got_it")}
        </button>
      }
    >
      {releases.length > 1 && (
        <div
          className="tempo-whats-new-chips"
          role="tablist"
          aria-label={t("whats_new_versions_label")}
        >
          {releases.map((release) => {
            const selected = release.versionName === activeRelease.versionName;
            return (
              <button
                key={release.versionName}
                type="button"
                role="tab"
                aria-selected={selected}
                className={`tempo-whats-new-chip tempo-pressable ${selected ? "is-selected" : ""}`}
                onClick={() => setSelectedVersion(release.versionName)}
              >
                {release.versionName}
              </button>
            );
          })}
        </div>
      )}

      <div className="tempo-whats-new-list">
        {highlights.map((item) => (
          <div key={`${activeRelease.versionName}-${item.title}`} className="tempo-whats-new-row">
            <div className="tempo-whats-new-icon" aria-hidden="true">
              {renderReleaseIcon(item.icon)}
            </div>
            <div className="tempo-whats-new-copy">
              <h3 className="tempo-whats-new-item-title">{item.title}</h3>
              <p className="tempo-whats-new-item-detail">{item.detail}</p>
            </div>
          </div>
        ))}
      </div>
    </ModalSheet>
  );
}
