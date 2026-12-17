#!/usr/bin/env bash
# Keeps the iPhone app from expiring. A free-team app stops opening when its
# signing profile runs out (7 days after it was made), so this reinstalls it
# with a fresh profile once the installed one has less than RENEW_DAYS left.
#
#   scripts/auto-install.sh            # reinstall now if due (what the schedule runs)
#   scripts/auto-install.sh --status   # when the app on the phone stops opening
#   scripts/auto-install.sh --enable   # check every 3 hours while you are logged in
#   scripts/auto-install.sh --disable  # stop checking
#
# A check that finds the phone away (other Wi-Fi, switched off) does nothing and
# the next one tries again, so missing a day is fine. It builds whatever this
# checkout has, so a broken build fails (and says so) until the code builds.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
LABEL=com.chandrabindu.iphone-renew
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOGDIR="$HOME/Library/Logs/Chandrabindu"
STATE="${RENEW_STATE:-$HOME/Library/Application Support/Chandrabindu/iphone-profile-expiry}"
RENEW_DAYS="${RENEW_DAYS:-2}"   # renew once the profile is 5 of its 7 days old
INTERVAL=10800                  # 3 hours

notify() { osascript -e "display notification \"$1\" with title \"Chandrabindu iPhone app\"" >/dev/null 2>&1 || true; }
stamp() { date "+%Y-%m-%d %H:%M"; }
expiry() { [[ -f "$STATE" ]] && cat "$STATE" || echo 0; }
when() { date -r "$1" "+%a %d %b %H:%M"; }

case "${1:-}" in
  --enable)
    mkdir -p "$LOGDIR" "$(dirname "$PLIST")"
    cat >"$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>/bin/bash</string><string>$ROOT/scripts/auto-install.sh</string></array>
  <key>StartInterval</key><integer>$INTERVAL</integer>
  <key>RunAtLoad</key><true/>
  <key>StandardOutPath</key><string>$LOGDIR/auto-install.log</string>
  <key>StandardErrorPath</key><string>$LOGDIR/auto-install.log</string>
</dict></plist>
EOF
    launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
    launchctl bootstrap "gui/$(id -u)" "$PLIST"
    echo "✓ Checking every 3 hours (log: $LOGDIR/auto-install.log)"
    exit 0 ;;
  --disable)
    launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
    rm -f "$PLIST"
    echo "✓ Stopped"
    exit 0 ;;
  --status)
    e=$(expiry)
    if [[ "$e" == 0 ]]; then echo "No install recorded yet: the next check installs."
    else echo "The app on the phone stops opening $(when "$e"); it is renewed from $(when $((e - RENEW_DAYS * 86400)))."; fi
    launchctl print "gui/$(id -u)/$LABEL" >/dev/null 2>&1 && echo "Schedule: on (every 3 hours)" || echo "Schedule: off"
    exit 0 ;;
  "") ;;
  *) sed -n '2,13p' "$0"; exit 1 ;;
esac

# Asks on screen when renewing needs you. True when "Try again" was clicked.
ask() {
  [[ -n "${NO_DIALOG:-}" ]] && return 1
  local answer
  answer=$(osascript -e "display dialog \"$1\" with title \"Chandrabindu iPhone app\" buttons {\"Later\", \"Try again\"} default button \"Try again\" giving up after 10800" 2>/dev/null || true)
  [[ "$answer" == *"Try again"* ]]
}

renew() {
  set +e
  FRESH_PROFILE=1 NO_LAUNCH=1 "$ROOT/scripts/build-ios.sh" --device
  local code=$?
  set -e
  return $code
}

now=$(date +%s)
e=$(expiry)
WAIT="$STATE.wait"   # Apple handed back the same profile: nothing to gain until it ends
due=$(( e - RENEW_DAYS * 86400 ))
[[ -f "$WAIT" && "$(cat "$WAIT")" == "$e" ]] && due=$e
if (( now < due )); then
  echo "$(stamp) not due: the app runs until $(when "$e")"
  exit 0
fi

ends() { [[ "$e" == 0 ]] && echo "soon" || echo "$(when "$e")"; }
while true; do
  echo "$(stamp) renewing (the app on the phone stops $(ends))"
  code=0; renew || code=$?
  if (( code == 0 )); then
    rm -f "$WAIT"
    n=$(expiry)
    if (( n == e )); then
      echo "$(stamp) Xcode reused the same profile; renewing again once it ends $(when "$e")"
      echo "$e" >"$WAIT"
    else
      echo "$(stamp) renewed, runs until $(when "$n")"
      notify "Renewed on your iPhone. It runs until $(when "$n")."
    fi
    exit 0
  elif (( code == 3 )); then
    echo "$(stamp) phone not reachable"
    # Only interrupt you when it matters: under a day left (or already stopped).
    (( e > 0 && now < e - 86400 )) && { echo "$(stamp) trying again in 3 hours"; exit 0; }
    ask "Your iPhone app stops opening $(ends) and needs renewing. Unlock your iPhone on the same Wi-Fi as this Mac, then click Try again." || exit 0
  elif (( code == 4 )); then
    echo "$(stamp) Xcode didn't fetch a new signing profile"
    ask "Xcode couldn't get a new signing profile for the iPhone app. Check your account is listed in Xcode > Settings > Apple Accounts, then click Try again." || exit 1
  else
    echo "$(stamp) renewing failed (exit $code), full log: $ROOT/build/xcodebuild.log"
    ask "Renewing the iPhone app failed (the build didn't finish). Details: $LOGDIR/auto-install.log. Try again?" || exit 1
  fi
  now=$(date +%s)
done
