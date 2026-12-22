#!/usr/bin/env bash
# Build, test and install the Chandrabindu Fire TV (Vega OS) app.
#
#   scripts/build-vega.sh --test          # jest tests and a type check
#   scripts/build-vega.sh --sim           # release build, run on the Vega Virtual Device
#   scripts/build-vega.sh --device <ip>   # release build, install and open on the stick at <ip>
#
# Needs the Vega SDK in ~/vega. --device needs the stick in developer mode and
# on the same Wi-Fi (see "Developer mode on the stick" in README.md).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
export PATH="$HOME/vega/bin:$PATH"
APP_ID=com.chandrabindu.tv.main
SIM=emulator-5554
LOG="$ROOT/build/build.log"
mkdir -p "$ROOT/build"

run() {
  if ! "$@" >"$LOG" 2>&1; then
    grep -iE "error|fail|✕" "$LOG" | tail -40
    echo "✗ $* failed, full log: $LOG"
    exit 1
  fi
}

case "${1:-}" in
  --test)
    run npm test
    grep -E "Tests:" "$LOG" || true
    run npx tsc --noEmit
    echo "✓ Tests and type check passed"
    ;;
  --sim)
    run npm run build:release
    [[ "$(vega exec vda devices)" == *"$SIM"* ]] || vega virtual-device start --timeout 240
    vega run-app build/aarch64-release/chandrabindu_aarch64.vpkg "$APP_ID" -d "$SIM"
    echo "✓ Running on $SIM"
    ;;
  --device)
    IP="${2:-}"
    [[ -n "$IP" ]] || { echo "✗ Usage: scripts/build-vega.sh --device <ip>"; exit 1; }
    run npm run build:release
    # vda connect exits 0 even when it fails, so read what it says.
    if ! vega exec vda connect "$IP:5555" 2>&1 | grep -q "connected to"; then
      echo "✗ Can't connect to $IP:5555. Turn on developer mode and network debugging: see \"Developer mode on the stick\" in README.md."
      exit 1
    fi
    vega device install-app --packagePath build/armv7-release/chandrabindu_armv7.vpkg -d "$IP:5555"
    vega device launch-app --appName "$APP_ID" -d "$IP:5555"
    echo "✓ Installed on $IP"
    ;;
  *)
    sed -n '2,9p' "$0"; exit 1 ;;
esac
