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
for i in $(seq 1 20); do curl -sf http://127.0.0.1:8787/__ping > /dev/null && break; sleep 0.5; done
curl -sf http://127.0.0.1:8787/__ping || { echo "mock server did not start"; cat /tmp/mock.out; exit 1; }
adb reverse tcp:8787 tcp:8787
adb reverse --list
adb install -r "$E2E_APK"
status=0
python3 apps/mobile/e2e/drive.py "$OUT" /tmp/mock.log || status=$?
cp /tmp/mock.log "$OUT/mock-requests.log" || true
adb logcat -d | grep -E "ReactNativeJS|AndroidRuntime|ShareIntent|NetworkSecurity|cleartext|ActivityManager.*(tripos|ANR|crash)" \
  | grep -vE "uiautomator|RuntimeInit|default boot image|lock profiling|Shutting down VM" | tail -300 > "$OUT/logcat.txt" || true
if [ "$status" != 0 ]; then
  # Artifacts aren't always reachable, so put what explains a failure in the job log too.
  echo "--- mock server output"; cat /tmp/mock.out || true
  echo "--- mock requests"; tail -40 /tmp/mock.log 2>/dev/null || echo "(no requests reached the mock)"
  echo "--- app log"; tail -80 "$OUT/logcat.txt" || true
  echo "--- crashes"; adb logcat -d -b crash | tail -60 || true
fi
exit $status
