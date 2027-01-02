#!/usr/bin/env bash
# Runs inside the Android emulator job. $1: production x86_64 APK, $2: e2e x86_64 APK (talks to the mock server).
set -euo pipefail
PROD_APK=$1; E2E_APK=$2; OUT=${3:-e2e-screens}
mkdir -p "$OUT"
adb wait-for-device
adb shell settings put global window_animation_scale 0
adb shell settings put global transition_animation_scale 0
adb shell settings put global animator_duration_scale 0

# A slow emulator sometimes shows "<system app> isn't responding" over everything; stopping that app closes it.
# TripOS itself is never stopped here, so an ANR of ours still fails the test.
close_anr() {
  local hung
  hung=$(adb shell dumpsys window | sed -n 's/.*mCurrentFocus=.*Application Not Responding: \([A-Za-z0-9._]*\).*/\1/p' | head -1)
  if [ -n "$hung" ] && [ "$hung" != "app.tripos.mobile" ]; then echo "closing a stuck $hung"; adb shell am force-stop "$hung" || true; fi
}

# Let the freshly booted system settle: wait for the launcher and close any "isn't responding" dialog.
for i in $(seq 1 30); do adb shell dumpsys window | grep -q "mCurrentFocus=.*[Ll]auncher" && break; sleep 2; done
adb shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS > /dev/null || true
# Play services restarts itself a few times after boot, and Android then kills apps that use its font provider
# (TripOS fell to the home screen that way). Wait until its main process has kept the same pid for 60 s.
last=""; stable=0
for i in $(seq 1 36); do
  pid=$(adb shell pidof com.google.android.gms.persistent 2>/dev/null | tr -d '\r' || true)
  if [ -n "$pid" ] && [ "$pid" = "$last" ]; then stable=$((stable + 5)); else stable=0; last=$pid; fi
  [ "$stable" -ge 60 ] && { echo "Play services settled after $((i * 5)) s"; break; }
  sleep 5
done
[ "$stable" -ge 60 ] || echo "Play services still restarting after 180 s; going on"
close_anr

# 1. The real build starts and shows its welcome screen (signed out, so it makes no API calls).
adb install -r "$PROD_APK"
for i in $(seq 1 60); do
  # Asked again every 20 s: a cold emulator sometimes drops the first launch.
  close_anr
  [ $((i % 10)) = 1 ] && adb shell am start -n app.tripos.mobile/.MainActivity > /dev/null
  if adb exec-out uiautomator dump /dev/tty 2>/dev/null | grep -qE "Attığınız yerler tek haritada.|Videoda gördün, gezine ekle."; then echo "production build started"; break; fi
  if [ "$i" = 60 ]; then
    adb exec-out screencap -p > "$OUT/00-prod-fail.png"
    echo "production build did not start"; adb shell dumpsys window | grep mCurrentFocus || true
    echo "--- crashes"; adb logcat -d -b crash | tail -60 || true
    echo "--- app log"; adb logcat -d | grep -E "ReactNativeJS|AndroidRuntime|ActivityManager.*tripos" | grep -vE "uiautomator|RuntimeInit|boot image|lock profiling|Shutting down" | tail -60 || true
    exit 1
  fi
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

# 3. A short clip like a reel: a place name on screen and an audio track, put in the emulator's gallery.
VIDEO_URI=""
FONT=$(fc-match -f '%{file}' 'DejaVu Sans:bold' 2>/dev/null || true)
if command -v ffmpeg > /dev/null && [ -n "$FONT" ]; then
  ffmpeg -loglevel error -y -f lavfi -i "color=c=black:s=720x1280:d=6" -f lavfi -i "sine=frequency=440:duration=6" \
    -vf "drawtext=fontfile=$FONT:text='Galata Tower':fontcolor=white:fontsize=96:x=(w-text_w)/2:y=(h-text_h)/2" \
    -c:v libx264 -pix_fmt yuv420p -c:a aac -shortest /tmp/galata.mp4
  adb push /tmp/galata.mp4 /sdcard/Movies/galata.mp4 > /dev/null
  adb shell am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file:///sdcard/Movies/galata.mp4 > /dev/null
  for i in $(seq 1 20); do
    ID=$(adb shell content query --uri content://media/external/video/media --projection _id --where "_display_name=\'galata.mp4\'" | grep -o '_id=[0-9]*' | head -1 | cut -d= -f2)
    [ -n "$ID" ] && { VIDEO_URI="content://media/external/video/media/$ID"; break; }
    sleep 1
  done
  echo "test video: ${VIDEO_URI:-not in the gallery}"
  [ -n "$VIDEO_URI" ] || { echo "the test video did not reach the gallery"; exit 1; }
else
  echo "ffmpeg or a font is missing, so the video share test cannot run"; exit 1
fi

# 4. Four screenshots shared at once: two name places (one of them twice) and one has no words at all. They go in the
# emulator's gallery like real screenshots; drive.py lets the app read them the way a gallery app's share would.
SHOT_URIS=""
i=0
for words in "Karaköy Güllüoğlu" "Galata Tower" "Karaköy Güllüoğlu" ""; do
  i=$((i + 1))
  if [ -n "$words" ]; then draw="drawtext=fontfile=$FONT:text='$words':fontcolor=black:fontsize=72:x=(w-text_w)/2:y=(h-text_h)/2"; else draw="null"; fi
  ffmpeg -loglevel error -y -f lavfi -i "color=c=white:s=720x1280" -frames:v 1 -vf "$draw" "/tmp/shot$i.png"
  adb push "/tmp/shot$i.png" "/sdcard/Pictures/tripos-shot$i.png" > /dev/null
  adb shell am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d "file:///sdcard/Pictures/tripos-shot$i.png" > /dev/null
  ID=""
  for t in $(seq 1 20); do
    ID=$(adb shell content query --uri content://media/external/images/media --projection _id --where "_display_name=\'tripos-shot$i.png\'" | grep -o '_id=[0-9]*' | head -1 | cut -d= -f2)
    [ -n "$ID" ] && break
    sleep 1
  done
  [ -n "$ID" ] || { echo "test screenshot $i did not reach the gallery"; exit 1; }
  SHOT_URIS="${SHOT_URIS:+$SHOT_URIS,}content://media/external/images/media/$ID"
done
echo "test screenshots: $SHOT_URIS"

# 5. A made-up Google Takeout ZIP in Downloads, for the file picker, and one of its lists for the Share menu.
python3 apps/mobile/e2e/make-export.py /tmp/takeout-ornek.zip /tmp/Gezilecekler.csv
adb push /tmp/takeout-ornek.zip /sdcard/Download/takeout-ornek.zip > /dev/null
adb push /tmp/Gezilecekler.csv /sdcard/Download/Gezilecekler.csv > /dev/null
adb shell am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file:///sdcard/Download/takeout-ornek.zip > /dev/null
adb shell am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file:///sdcard/Download/Gezilecekler.csv > /dev/null
LIST_URI=""
for t in $(seq 1 20); do
  ID=$(adb shell content query --uri content://media/external/file --projection _id --where "_display_name=\'Gezilecekler.csv\'" | grep -o '_id=[0-9]*' | head -1 | cut -d= -f2)
  [ -n "$ID" ] && { LIST_URI="content://media/external/file/$ID"; break; }
  sleep 1
done
echo "test list: ${LIST_URI:-not found}"

status=0
# What the emulator itself was using, for when it dies under the test.
( while sleep 5; do echo "$(date -u +%T) $(free -m | awk '/Mem/{print "free " $7 " MB"}') disk $(df -m --output=avail / | tail -1 | tr -d ' ') MB$(ps -eo rss,nlwp,comm --sort=-rss | awk '/qemu/{printf " emulator %d MB %d threads", $1/1024, $2}')"; done ) > /tmp/host.log 2>&1 < /dev/null &
HOST=$!
python3 apps/mobile/e2e/drive.py "$OUT" /tmp/mock.log "$VIDEO_URI" "$SHOT_URIS" "$LIST_URI" || status=$?
# An emulator that died mid-run leaves adb waiting for it for ever, so what follows gives up instead.
timeout 20 adb shell true || { echo "the emulator is gone: this run says nothing about the app after its last step"; tail -14 /tmp/host.log; sudo dmesg 2>/dev/null | tail -12; cat /proc/sys/kernel/core_pattern
  sudo coredumpctl info --no-pager 2>/dev/null | head -70; ls -lh /tmp/android-*/emu-crash* /tmp/android-*/*.dmp 2>/dev/null | head; find / -name "*.dmp" -newer /tmp/mock.out 2>/dev/null | head; }
kill $HOST 2>/dev/null || true
cp /tmp/mock.log "$OUT/mock-requests.log" || true
timeout 30 adb logcat -d | grep -E "ReactNativeJS|AndroidRuntime|ShareIntent|MediaReader|NetworkSecurity|cleartext|ActivityManager.*(tripos|ANR|crash)" \
  | grep -vE "uiautomator|RuntimeInit|default boot image|lock profiling|Shutting down VM" | tail -300 > "$OUT/logcat.txt" || true
if [ "$status" != 0 ]; then
  # Artifacts aren't always reachable, so put what explains a failure in the job log too.
  echo "--- mock server output"; cat /tmp/mock.out || true
  echo "--- mock requests"; tail -40 /tmp/mock.log 2>/dev/null || echo "(no requests reached the mock)"
  echo "--- app log"; tail -80 "$OUT/logcat.txt" || true
  echo "--- crashes"; timeout 30 adb logcat -d -b crash | tail -60 || true
fi
exit $status
