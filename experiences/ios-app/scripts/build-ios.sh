#!/usr/bin/env bash
# Build, test and install the Chandrabindu iPhone app.
#
#   scripts/build-ios.sh --test     # unit tests in the iPhone simulator
#   scripts/build-ios.sh --sim      # build and launch in the iPhone simulator
#   scripts/build-ios.sh --device   # build, sign and install on your paired iPhone
#
# --device signs with the free personal team set in the project. Apps signed
# that way stop opening after 7 days: run --device again to renew. The phone
# can be on the same Wi-Fi (once paired with Xcode) or plugged in, and must be
# unlocked with Developer Mode on.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
PROJECT=Chandrabindu.xcodeproj
SCHEME=Chandrabindu
BUNDLE_ID=com.chandrabindu.home
SIM="${SIM_NAME:-iPhone 17}"
# Tests run on a separate simulator so they never disturb the app you are using.
TEST_SIM="${TEST_SIM_NAME:-iPhone 17e}"
DERIVED="$ROOT/build/DerivedData"
LOG="$ROOT/build/xcodebuild.log"
mkdir -p "$ROOT/build"

run() {
  if ! xcodebuild "$@" >"$LOG" 2>&1; then
    grep -E "error:|failed|FAILED|\*\* " "$LOG" | head -40
    echo "✗ xcodebuild failed, full log: $LOG"
    exit 1
  fi
  grep -E "Test Suite 'All tests'|Executed [0-9]+ test|\*\* (TEST|BUILD) " "$LOG" | tail -4 || true
}

case "${1:-}" in
  --test)
    run test -project "$PROJECT" -scheme "$SCHEME" -destination "platform=iOS Simulator,name=$TEST_SIM" -derivedDataPath "$DERIVED" -parallel-testing-enabled NO ${ONLY:+-only-testing:ChandrabinduTests/$ONLY}
    ;;
  --sim)
    run build -project "$PROJECT" -scheme "$SCHEME" -configuration Debug -destination "platform=iOS Simulator,name=$SIM" -derivedDataPath "$DERIVED"
    APP="$DERIVED/Build/Products/Debug-iphonesimulator/Chandrabindu.app"
    xcrun simctl boot "$SIM" 2>/dev/null || true
    open "$(xcode-select -p)/Applications/Simulator.app" 2>/dev/null || true
    xcrun simctl install "$SIM" "$APP"
    xcrun simctl terminate "$SIM" "$BUNDLE_ID" 2>/dev/null || true
    xcrun simctl launch "$SIM" "$BUNDLE_ID" ${LAUNCH_ARGS:-}
    echo "✓ Running in $SIM"
    ;;
  --device)
    DEVICE="${DEVICE_ID:-$(xcrun devicectl list devices 2>/dev/null | awk '/physical/ && /available/ {for (i=1;i<=NF;i++) if ($i ~ /^[0-9A-F]{8}-[0-9A-F]{16}$/) print $i}' | head -1)}"
    [[ -n "$DEVICE" ]] || { echo "✗ No paired iPhone available. Unlock it and keep it on this Wi-Fi (or plug it in)."; exit 3; }
    # FRESH_PROFILE=1 (scripts/auto-install.sh): set this app's signing profile aside so
    # Xcode has to fetch a new 7-day one; put it back if that fails.
    PROFILES="$HOME/Library/Developer/Xcode/UserData/Provisioning Profiles"
    ASIDE="$ROOT/build/profiles-aside"
    if [[ -n "${FRESH_PROFILE:-}" ]]; then
      mkdir -p "$ASIDE"
      for f in "$PROFILES"/*.mobileprovision; do
        [[ -f "$f" ]] || continue
        security cms -D -i "$f" 2>/dev/null | grep -q "\.$BUNDLE_ID<" && mv "$f" "$ASIDE/"
      done
    fi
    if ! xcodebuild build -project "$PROJECT" -scheme "$SCHEME" -configuration Release -destination "generic/platform=iOS" -derivedDataPath "$DERIVED" -allowProvisioningUpdates >"$LOG" 2>&1; then
      for f in "$ASIDE"/*.mobileprovision; do [[ -f "$f" ]] && mv "$f" "$PROFILES/"; done
      grep -E "error:" "$LOG" | sort -u | head -10
      echo "✗ xcodebuild failed, full log: $LOG"
      grep -q "No Accounts" "$LOG" && exit 4
      exit 1
    fi
    rm -rf "$ASIDE"
    APP="$DERIVED/Build/Products/Release-iphoneos/Chandrabindu.app"
    xcrun devicectl device install app --device "$DEVICE" "$APP" || exit 3
    # Remember when this install stops opening, for scripts/auto-install.sh.
    STATE="${RENEW_STATE:-$HOME/Library/Application Support/Chandrabindu/iphone-profile-expiry}"
    mkdir -p "$(dirname "$STATE")"
    EXP="$(security cms -D -i "$APP/embedded.mobileprovision" 2>/dev/null | plutil -extract ExpirationDate raw -o - - 2>/dev/null || true)"
    [[ -n "$EXP" ]] && date -j -u -f "%Y-%m-%dT%H:%M:%SZ" "$EXP" +%s >"$STATE"
    if [[ -z "${NO_LAUNCH:-}" ]]; then
      xcrun devicectl device process launch --device "$DEVICE" "$BUNDLE_ID" || echo "Installed. Open Chandrabindu on the phone (if it says untrusted developer: Settings > General > VPN & Device Management > trust)."
    fi
    echo "✓ Installed on $DEVICE"
    ;;
  *)
    sed -n '2,12p' "$0"; exit 1 ;;
esac
