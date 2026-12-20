#!/usr/bin/env bash
set -euo pipefail

# Companion adb capture helper for Tempo QA showcase mode.
# Enables Android System UI Demo Mode for a clean status bar + fixed clock,
# launches cc.xdan.tempo.qa across target destinations, captures PNGs, and
# always restores normal System UI mode on exit.

PACKAGE="${TEMPO_QA_PACKAGE:-cc.xdan.tempo.qa}"
ACTIVITY="${PACKAGE}/cc.xdan.tempo.MainActivity"
FIXED_TIME="${TEMPO_FIXED_TIME:-2026-10-14T10:25:00}"
STATUS_CLOCK="${TEMPO_STATUS_CLOCK:-1025}"
THEME="${TEMPO_THEME:-FOREST}"
DARK_MODE="${TEMPO_DARK_MODE:-true}"
OUT_DIR="${TEMPO_OUT_DIR:-./showcase-captures}"
SETTLE_SECONDS="${TEMPO_SETTLE_SECONDS:-2}"
ADB_SERIAL="${ANDROID_SERIAL:-}"

usage() {
  cat <<EOF
Usage: $(basename "$0") [options]

Options:
  -o, --out DIR        Output directory for PNG screenshots (default: ${OUT_DIR})
  -t, --time ISO       Fixed showcase timestamp (default: ${FIXED_TIME})
  -c, --clock HHMM     Status-bar Demo Mode clock (default: ${STATUS_CLOCK})
  --theme PRESET       Theme preset (FOREST, OCEAN, AMBER, etc.; default: ${THEME})
  --dark BOOL          Dark mode (true|false; default: ${DARK_MODE})
  -s, --serial SERIAL  adb device serial (optional)
  -h, --help           Show this help message
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    -o|--out) OUT_DIR="$2"; shift 2 ;;
    -t|--time) FIXED_TIME="$2"; shift 2 ;;
    -c|--clock) STATUS_CLOCK="$2"; shift 2 ;;
    --theme) THEME="$2"; shift 2 ;;
    --dark) DARK_MODE="$2"; shift 2 ;;
    -s|--serial) ADB_SERIAL="$2"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown option: $1" >&2; usage >&2; exit 1 ;;
  esac
done

adb_cmd() {
  if [[ -n "${ADB_SERIAL}" ]]; then
    adb -s "${ADB_SERIAL}" "$@"
  else
    adb "$@"
  fi
}

DEMO_ENABLED=0

cleanup() {
  if [[ "${DEMO_ENABLED}" -eq 1 ]]; then
    echo "Restoring normal Android System UI mode..."
    adb_cmd shell am broadcast -a com.android.systemui.demo -e command exit >/dev/null 2>&1 || true
    DEMO_ENABLED=0
  fi
}

trap cleanup EXIT INT TERM

enable_demo_mode() {
  echo "Enabling Android System UI Demo Mode (clock=${STATUS_CLOCK}, clean status bar)..."
  adb_cmd shell settings put global sysui_demo_allowed 1
  adb_cmd shell am broadcast -a com.android.systemui.demo -e command enter >/dev/null
  DEMO_ENABLED=1
  adb_cmd shell am broadcast -a com.android.systemui.demo -e command clock -e hhmm "${STATUS_CLOCK}" >/dev/null
  adb_cmd shell am broadcast -a com.android.systemui.demo -e command battery -e level 100 -e plugged false >/dev/null
  adb_cmd shell am broadcast -a com.android.systemui.demo -e command network -e wifi show -e level 4 -e mobile show -e datatype none >/dev/null
  adb_cmd shell am broadcast -a com.android.systemui.demo -e command notifications -e visible false >/dev/null
  adb_cmd shell am broadcast -a com.android.systemui.demo -e command status -e bluetooth hidden -e volume hidden -e alarm hide -e sync hide >/dev/null
}

capture_destination() {
  local name="$1"
  local destination="$2"
  local week_view="${3:-false}"
  local out_file="${OUT_DIR}/${name}.png"

  echo "Launching ${PACKAGE} -> ${destination} (weekView=${week_view})..."
  adb_cmd shell am start -W -S -n "${ACTIVITY}" \
    --ez showcase true \
    --es fixedTime "${FIXED_TIME}" \
    --es theme "${THEME}" \
    --ez darkMode "${DARK_MODE}" \
    --es openDestination "${destination}" \
    --ez weekView "${week_view}" >/dev/null

  sleep "${SETTLE_SECONDS}"
  adb_cmd exec-out screencap -p > "${out_file}"
  echo "Captured ${out_file}"
}

mkdir -p "${OUT_DIR}"
adb_cmd wait-for-device
enable_demo_mode

capture_destination "01-now" "NOW" "false"
capture_destination "02-timetable-day" "TIMETABLE" "false"
capture_destination "03-timetable-week" "TIMETABLE" "true"
capture_destination "04-meetups" "MEETUPS" "false"
capture_destination "05-friends" "FRIENDS" "false"
capture_destination "06-you" "YOU" "false"

echo "Done! Showcase captures written to ${OUT_DIR}"
