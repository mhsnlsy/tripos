"""Drives the TripOS Android app on an emulator against mock-server.mjs and saves a screenshot per step.

Usage: python3 drive.py <screenshot dir> <mock request log>
Exits non-zero with a screenshot and a UI dump named fail-* when a step does not behave as expected.
"""
import json, re, subprocess, sys, time, xml.etree.ElementTree as ET
from pathlib import Path

OUT = Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True)
LOG = Path(sys.argv[2])
PKG = "app.tripos.mobile"
step_no = 0

def adb(*args, check=True):
    return subprocess.run(["adb", *args], capture_output=True, text=True, check=check, timeout=60).stdout

def dump():
    for _ in range(6):
        out = subprocess.run(["adb", "exec-out", "uiautomator", "dump", "/dev/tty"], capture_output=True, text=True, timeout=60).stdout
        m = re.search(r"<\?xml.*</hierarchy>", out, re.S)
        if m: return ET.fromstring(m.group(0))
        time.sleep(1)
    raise RuntimeError("uiautomator dump failed")

def nodes(root, text=None, desc=None, contains=False):
    for n in root.iter("node"):
        t, d = n.get("text", ""), n.get("content-desc", "")
        if text is not None and (text in t if contains else t == text): yield n
        elif desc is not None and (desc in d if contains else d == desc): yield n

def center(n):
    x1, y1, x2, y2 = map(int, re.findall(r"\d+", n.get("bounds")))
    return (x1 + x2) // 2, (y1 + y2) // 2

_revived = 0

def close_anr():
    # A slow emulator sometimes shows "<system app> isn't responding" on top; stop that app (never TripOS) to close it.
    hung = re.search(r"mCurrentFocus=.*Application Not Responding: ([\w.]+)", adb("shell", "dumpsys", "window", check=False))
    if hung and hung.group(1) != PKG:
        print("closing a stuck", hung.group(1), flush=True)
        adb("shell", "am", "force-stop", hung.group(1), check=False)
    # When Play services restart on the emulator, Android also kills apps that use its font provider. That is the
    # emulator, not TripOS: bring the app back once per such kill. A crash of TripOS itself is not restarted.
    global _revived
    kills = re.findall(rf"Killing \d+:{re.escape(PKG)}/\S+ \(adj \d+\): depends on provider .* in dying proc",
                       adb("shell", "logcat", "-d", "-s", "ActivityManager", check=False))
    if kills and len(kills) > _revived:
        _revived = len(kills)
        print("Play services restarted and took TripOS down; opening it again", flush=True)
        adb("shell", "am", "start", "-n", f"{PKG}/.MainActivity", check=False); time.sleep(4)

def find(text=None, desc=None, contains=False, timeout=25, last=False):
    end = time.time() + timeout
    while time.time() < end:
        found = list(nodes(dump(), text, desc, contains))
        hit = (found[-1] if last else found[0]) if found else None
        if hit is not None: return hit
        close_anr()
        time.sleep(1)
    focus = re.search(r"mCurrentFocus=.*", adb("shell", "dumpsys", "window", check=False))
    where = focus.group(0) if focus else "unknown"
    if PKG not in where: where = "APP NOT IN FOREGROUND: " + where
    raise AssertionError(f"not on screen: text={text!r} desc={desc!r} ({where})")

def gone(text=None, desc=None, timeout=20):
    end = time.time() + timeout
    while time.time() < end:
        if next(nodes(dump(), text, desc), None) is None: return
        time.sleep(1)
    raise AssertionError(f"still on screen: text={text!r} desc={desc!r}")

def tap(text=None, desc=None, contains=False, timeout=25, last=False):
    x, y = center(find(text, desc, contains, timeout, last))
    adb("shell", "input", "tap", str(x), str(y)); time.sleep(0.8)

def type_into(desc, value):
    # With the keyboard up the form can still be moving, and a tap from a stale dump lands on the field above.
    hide_keyboard()
    tap(desc=desc); time.sleep(0.6)
    adb("shell", "input", "text", value.replace(" ", "%s"))
    time.sleep(0.4)

def swipe(up=True):
    w, h = map(int, re.search(r"(\d+)x(\d+)", adb("shell", "wm", "size")).groups())
    a, b = (int(h * 0.75), int(h * 0.30)) if up else (int(h * 0.30), int(h * 0.75))
    adb("shell", "input", "swipe", str(w // 2), str(a), str(w // 2), str(b), "300"); time.sleep(0.8)

def scroll_to(text=None, tries=4, contains=False, desc=None):
    """Scrolls down until text (or desc) is on screen; the composer can push lower sections below the fold."""
    for _ in range(tries):
        if next(nodes(dump(), text=text, desc=desc, contains=contains), None) is not None: return
        swipe(up=True)
    find(text=text, desc=desc, contains=contains)

def hide_keyboard():
    if "mInputShown=true" in adb("shell", "dumpsys", "input_method"):
        adb("shell", "input", "keyevent", "4"); time.sleep(0.6)

def shot(name):
    global step_no
    step_no += 1
    path = OUT / f"{step_no:02d}-{name}.png"
    path.write_bytes(subprocess.run(["adb", "exec-out", "screencap", "-p"], capture_output=True, timeout=60).stdout)
    print("screenshot", path.name, flush=True)

def requests(method, path):
    rows = [json.loads(l) for l in LOG.read_text().splitlines() if l.strip()] if LOG.exists() else []
    return [r for r in rows if r["method"] == method and (path is None or r["path"] == path)]

def share(text, cold=False):
    if cold: adb("shell", "am", "force-stop", PKG); time.sleep(1)
    adb("shell", "am", "start", "-a", "android.intent.action.SEND", "-t", "text/plain", "--es", "android.intent.extra.TEXT", f"'{text}'", "-n", f"{PKG}/.MainActivity")

def share_video(uri):
    # The grant covers the intent's data URI; EXTRA_STREAM names the same URI, which is what a gallery app sends.
    adb("shell", "am", "start", "-a", "android.intent.action.SEND", "-t", "video/mp4", "-d", uri,
        "--eu", "android.intent.extra.STREAM", uri, "--grant-read-uri-permission", "-n", f"{PKG}/.MainActivity")

def fill_sign_in():
    type_into("Email", "e2e@tripos.test"); type_into("Password", "correct-horse-1"); hide_keyboard()
    # With "Continue with Google" above the form, the Sign in button can sit below the fold.
    swipe(up=True)

def tab(name):
    tap(desc=f"{name} tab")

def back_to_tabs(tries=4):
    """Goes back until the tab bar shows; a shared link can open above another stacked page."""
    for _ in range(tries):
        tree = dump()
        if next(nodes(tree, desc="Home tab"), None) is not None: return
        if next(nodes(tree, desc="Back"), None) is not None: tap(desc="Back")
        else: adb("shell", "input", "keyevent", "4"); time.sleep(0.8)
        time.sleep(1)
    find(desc="Home tab")

def main():
    adb("shell", "am", "start", "-n", f"{PKG}/.MainActivity")
    find(text="Saw a place online?", timeout=90); time.sleep(2); shot("welcome")

    tap(desc="Sign in"); find(text="Sign in to TripOS")
    fill_sign_in(); shot("sign-in")
    tap(desc="Sign in", last=True)  # the form also has a "Sign in" segment above its button
    find(desc="Sign out", timeout=40); find(text="e2e@tripos.test"); shot("settings")

    tab("Home")
    scroll_to("Recent finds"); find(text="How to add places"); shot("home")
    swipe(up=False); swipe(up=False)
    tap(text="Breakfast in Karaköy"); tap(desc="Find places")
    find(text="2 places found", timeout=40); find(text="Namlı Gurme"); shot("analysis")
    tap(desc="Save all"); find(text="Save 2 places to"); tap(text="Saved")
    gone(desc="Save all"); time.sleep(1); shot("saved")
    assert len(requests("POST", "/v1/shares")) == 1, "composer did not create a share"

    tap(desc="Back"); tab("Collections"); tap(text="Saved"); find(text="Karaköy Güllüoğlu"); shot("collection")
    tap(text="Karaköy Güllüoğlu"); find(desc="Directions")
    tap(desc="Add note"); type_into("Note", "Pistachio baklava"); hide_keyboard()
    tap(desc="Save note"); time.sleep(1); shot("place"); swipe(up=True); find(text="Pistachio baklava"); find(text="Your note")
    find(text="Found in")
    assert len([r for r in requests("PATCH", None) if r["path"].startswith("/v1/places/")]) == 1, "place note was not saved"
    swipe(up=False); swipe(up=False); time.sleep(1); tap(desc="Back"); gone(text="Your note"); find(text="Karaköy Güllüoğlu")
    tap(desc="Share collection"); find(text="Anyone with the link can view"); tap(desc="Link sharing")
    link = find(text="/s/e2eShareToken", contains=True).get("text"); shot("share-link")
    tap(desc="Close"); time.sleep(1)
    tap(desc="Back")  # the collection page sits above the tabs

    tab("Places"); find(desc="Filter places"); time.sleep(8); shot("places-map")
    tap(text="List"); find(text="Istanbul"); shot("places-list"); tap(text="Map")

    tab("Trips"); tap(desc="New"); find(text="New trip")
    type_into("Trip name", "Istanbul weekend"); type_into("Destination", "Istanbul"); hide_keyboard()
    tap(desc="Create trip"); find(text="Istanbul weekend"); find(text="Places to see in Istanbul")
    find(text="Hagia Sophia", timeout=40); time.sleep(1); shot("trip-ideas")
    tap(text="Hagia Sophia"); tap(text="Galata Tower"); tap(desc="Plan 2 places")
    gone(text="Places to see in Istanbul", timeout=40); find(text="2 stops", contains=True)
    time.sleep(1); shot("trip")
    scroll_to("public transport", contains=True); swipe(up=False); swipe(up=False)
    tap(desc="Add stop"); tap(text="Namlı Gurme"); find(text="3 stops", contains=True)
    scroll_to(desc="Time for Namlı Gurme"); tap(desc="Time for Namlı Gurme"); type_into("Start time", "0930"); hide_keyboard()
    tap(text="1 h"); tap(desc="Save", last=True); find(text="09:30 · 1 h"); shot("trip-time")
    assert any(r["body"] == {"startTime": "09:30", "minutes": 60, "dayId": None} for r in requests("PATCH", None)), "stop time not saved"
    swipe(up=False); swipe(up=False); tap(desc="Plan my days"); find(text="Plan my days", last=True); tap(text="2"); tap(desc="Plan 2 days")
    gone(desc="Plan 2 days", timeout=40); find(text="Day 2"); time.sleep(1); shot("trip-planned")
    assert any(r["path"].endswith("/days") for r in requests("POST", None)), "no day added"
    assert any((r["body"] or {}).get("dayId") for r in requests("PATCH", None)), "no stop moved to the new day"
    scroll_to("Getting there and around"); tap(desc="Getting there and around", last=True)
    time.sleep(2); swipe(up=True); find(text="Istanbulkart", contains=True, timeout=40); shot("trip-tips")
    swipe(up=False); swipe(up=False)

    # Share menu, app already open: the link arrives through onNewIntent.
    share("Look at this https://www.tiktok.com/@istanbul/video/7300000000000000001")
    find(text="1 place found", timeout=40); find(text="TikTok", contains=True); shot("share-while-open")
    assert any(r["body"].get("sourceUrl", "").endswith("7300000000000000001") for r in requests("POST", "/v1/shares")), "warm share not sent"
    warm = [r for r in requests("POST", "/v1/shares") if r["body"].get("sourceUrl", "").endswith("7300000000000000001")]
    assert any("phone reader" in (r["body"].get("readNotes") or "") for r in warm), "share menu did not try the video"

    # A TikTok link pasted on Home goes through the same reading as one from the Share menu.
    back_to_tabs()
    tab("Home"); type_into("Link or text to find places in", "https://www.tiktok.com/@istanbul/video/7300000000000000004"); hide_keyboard()
    tap(desc="Find places"); find(text="1 place found", timeout=60); shot("paste-tiktok")
    pasted = [r for r in requests("POST", "/v1/shares") if r["body"].get("sourceUrl", "").endswith("7300000000000000004")]
    assert any("phone reader" in (r["body"].get("readNotes") or "") for r in pasted), "pasted TikTok link did not try the video"
    back_to_tabs(); tab("Home"); scroll_to("Recent finds")
    for _ in range(3):
        if next(nodes(dump(), desc="A video about Galata"), None) is not None: break
        swipe(up=True)
    find(desc="A video about Galata"); time.sleep(2); shot("home-finds")

    # Share menu, app closed: the link arrives as the launch intent.
    share("https://www.tiktok.com/@istanbul/video/7300000000000000002", cold=True)
    find(text="1 place found", timeout=60); shot("share-from-cold")
    assert any(r["body"].get("sourceUrl", "").endswith("7300000000000000002") for r in requests("POST", "/v1/shares")), "cold share not sent"

    # Share while signed out: it waits, then goes through after sign-in.
    adb("shell", "input", "keyevent", "4"); time.sleep(1)
    tab("Settings"); tap(desc="Sign out"); find(text="Sign in to TripOS")
    share("https://www.tiktok.com/@istanbul/video/7300000000000000003")
    find(text="Sign in to find these places"); shot("share-signed-out")
    assert not any(r["body"].get("sourceUrl", "").endswith("7300000000000000003") for r in requests("POST", "/v1/shares")), "sent before sign-in"
    tap(desc="Sign in"); find(text="Sign in to TripOS")
    fill_sign_in()
    tap(desc="Sign in", last=True)  # the form also has a "Sign in" segment above its button
    find(text="1 place found", timeout=60); shot("share-after-sign-in")
    assert any(r["body"].get("sourceUrl", "").endswith("7300000000000000003") for r in requests("POST", "/v1/shares")), "pending share not sent"
    assert all(r["auth"] for r in requests("POST", "/v1/shares")), "a share went out without a session"

    # Share a video file: the phone reads the words on screen, the server turns the speech into text.
    video = sys.argv[3] if len(sys.argv) > 3 else ""
    if video:
        adb("shell", "input", "keyevent", "4"); time.sleep(1)
        share_video(video)
        find(text="2 places found", timeout=120); shot("share-video")
        # The video's text sits above the places now, so scroll until both have been on screen.
        seen = set()
        for _ in range(6):
            root = dump()
            seen |= {n for n in ("Galata Tower", "Karaköy Güllüoğlu") if next(nodes(root, text=n), None) is not None}
            if len(seen) == 2: break
            swipe(up=True)
        assert seen == {"Galata Tower", "Karaköy Güllüoğlu"}, f"places on the results page: {seen}"
        shot("share-video-places")
        audio = requests("POST", "/v1/media/transcribe")
        assert audio and audio[-1]["auth"] and audio[-1]["body"]["bytes"] > 1000, f"audio not uploaded: {audio}"
        assert audio[-1]["body"]["contentType"].startswith("audio/"), f"wrong audio type: {audio[-1]}"
        sent = requests("POST", "/v1/shares")[-1]["body"].get("sharedText", "")
        assert "[On screen in the video]" in sent and "Galata" in sent, f"screen text missing: {sent!r}"
        assert "[Said in the video]" in sent and "Güllüoğlu" in sent, f"speech missing: {sent!r}"
        print("video share text:", sent.replace("\n", " / ")[:400], flush=True)
    # A share link opened from another app (a chat, the browser) shows the collection read-only in the app.
    token = re.search(r"/s/([A-Za-z0-9_-]+)", link).group(1)
    adb("shell", "input", "keyevent", "4"); time.sleep(1)
    adb("shell", "am", "start", "-a", "android.intent.action.VIEW", "-c", "android.intent.category.BROWSABLE",
        "-d", f"https://tripos.muhsinulusoy.dev/s/{token}", "-n", f"{PKG}/.MainActivity")
    find(text="Shared with you. You can look, but only the owner can change it.", timeout=40); find(text="Karaköy Güllüoğlu"); shot("open-share-link")
    assert requests("GET", f"/v1/shared/{token}"), "share link not fetched"
    print("E2E PASSED", flush=True)

try:
    main()
except Exception as e:
    print("E2E FAILED:", e, flush=True)
    try:
        root = dump()
        seen = [n.get("text") or n.get("content-desc") for n in root.iter("node") if n.get("text") or n.get("content-desc")]
        print("ON SCREEN:", " | ".join(seen)[:3000], flush=True)
    except Exception as err:
        print("could not read the screen:", err, flush=True)
    try:
        shot("fail")
        (OUT / "fail-ui.xml").write_text(subprocess.run(["adb", "exec-out", "uiautomator", "dump", "/dev/tty"], capture_output=True, text=True).stdout)
    except Exception:
        pass
    sys.exit(1)
