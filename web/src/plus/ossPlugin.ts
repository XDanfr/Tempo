import { createElement, useState } from "react";
import { ModalSheet } from "../components/ModalSheet";
import { useAccountStore } from "../state/accountStore";
import type { PlusModalProps, TempoPlusWebPlugin } from "./types";

function OssPlusModal({ open, onClose }: PlusModalProps) {
  const { accountId, refreshAccountStatus } = useAccountStore();
  const [checking, setChecking] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const handleRefresh = async () => {
    setChecking(true);
    setStatusMessage(null);
    try {
      const next = await refreshAccountStatus();
      if (next?.plus.active) {
        setStatusMessage("Tempo Plus is active on your account.");
      } else {
        setStatusMessage("No active Tempo Plus entitlement found for this account.");
      }
    } catch {
      setStatusMessage("Could not check status right now. Please try again later.");
    } finally {
      setChecking(false);
    }
  };

  return createElement(ModalSheet, {
    open,
    onClose,
    title: "Tempo Plus",
    subtitle: "Open-source build",
    footer: createElement(
      "button",
      { type: "button", className: "tempo-pill-btn", onClick: onClose },
      "Close",
    ),
    children: createElement(
      "div",
      { className: "tempo-plus-oss-body" },
      createElement(
        "p",
        { style: { margin: 0, lineHeight: 1.55 } },
        "Tempo Plus features aren't included in this open-source build. Tempo Plus is available on Google Play and Tempo Web to help support ongoing development — and all core timetable, sync, and social features stay free and open-source.",
      ),
      accountId
        ? createElement(
            "div",
            { style: { display: "flex", flexDirection: "column", gap: 8 } },
            createElement(
              "button",
              {
                type: "button",
                className: "tempo-pill-btn tonal",
                disabled: checking,
                onClick: () => void handleRefresh(),
              },
              checking ? "Checking status…" : "Refresh status & badges",
            ),
            statusMessage
              ? createElement(
                  "span",
                  { className: "tempo-muted", style: { fontSize: 13 } },
                  statusMessage,
                )
              : null,
          )
        : null,
    ),
  });
}

export const plusPlugin: TempoPlusWebPlugin = {
  isPluginInstalled: false,
  features: [],
  PlusModal: OssPlusModal,
  CustomHexPicker: () => null,
  ProfileThemeModal: null,
  PlusOnboardingModal: null,
};
