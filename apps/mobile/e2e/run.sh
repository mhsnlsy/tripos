#!/usr/bin/env bash
# Runs inside the Android emulator job. $1: production x86_64 APK, $2: e2e x86_64 APK (talks to the mock server).
set -euo pipefail
PROD_APK=$1; E2E_APK=$2; OUT=${3:-e2e-screens}
mkdir -p "$OUT"
adb wait-for-device
adb shell settings put global window_animation_scale 0
adb shell settings put global transition_animation_scale 0
adb shell settings put global animator_duration_scale 0

# 1. The real build starts and shows its welcome screen (signed out, so it makes no API calls).
adb install -r "$PROD_APK"
adb shell am start -n app.tripos.mobile/.MainActivity
for i in $(seq 1 60); do
  if adb exec-out uiautomator dump /dev/tty 2>/dev/null | grep -q "Saw a place online?"; then echo "production build started"; break; fi
  [ "$i" = 60 ] && { adb exec-out screencap -p > "$OUT/00-prod-fail.png"; adb logcat -d | tail -200 > "$OUT/logcat-prod.txt"; echo "production build did not start"; exit 1; }
  sleep 2
done
adb exec-out screencap -p > "$OUT/00-production-build.png"

# 2. The full flow against the mock server.
adb uninstall app.tripos.mobile >/dev/null
node apps/mobile/e2e/mock-server.mjs /tmp/mock.log > /tmp/mock.out 2>&1 &
sleep 1
adb reverse tcp:8787 tcp:8787
adb install -r "$E2E_APK"
status=0
python3 apps/mobile/e2e/drive.py "$OUT" /tmp/mock.log || status=$?
cp /tmp/mock.log "$OUT/mock-requests.log" || true
adb logcat -d | grep -E "ReactNativeJS|AndroidRuntime|ShareIntent" | tail -300 > "$OUT/logcat.txt" || true
exit $status
