"""Drives the TripOS Android app on an emulator against mock-server.mjs and saves a screenshot per step.

Usage: python3 drive.py <screenshot dir> <mock request log>
Exits non-zero with a screenshot and a UI dump named fail-* when a step does not behave as expected.
"""
import hashlib, json, re, struct, subprocess, sys, time, urllib.error, urllib.request, xml.etree.ElementTree as ET
from pathlib import Path

OUT = Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True)
LOG = Path(sys.argv[2])
PKG = "app.tripos.mobile"
# "map": the shared map with three accounts. "rest": what the app could do before it. Each has an emulator of its own.
PART = sys.argv[6] if len(sys.argv) > 6 else ""
step_no = 50 if PART == "rest" else 0
# The app opens on the shared map (lib/features.ts). The old Home and its features keep their tests for when it is turned off.
SIMPLE = "simpleHome: boolean = true" in (Path(__file__).parent.parent / "lib" / "features.ts").read_text()
HOME = "Ortak harita" if SIMPLE else "Ana sayfa"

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

def region_sig(x1, y1, x2, y2):
    """A fingerprint of part of the screen, to tell whether the map under it moved."""
    raw = subprocess.run(["adb", "exec-out", "screencap"], capture_output=True, timeout=60).stdout
    w, h = struct.unpack("<II", raw[:8])
    off = len(raw) - w * h * 4
    rows = [raw[off + (y * w + x1) * 4: off + (y * w + x2) * 4] for y in range(y1, y2, 9)]
    return hashlib.md5(b"".join(rows)).hexdigest()

def map_pans(label):
    """Drags the map that the page shows and reports whether its picture moved."""
    # Let any scrolling of the page settle first, so the map's place on screen is its resting one.
    time.sleep(3)
    m = find(desc="yerli harita", contains=True, last=True)
    x1, y1, x2, y2 = map(int, re.findall(r"\d+", m.get("bounds")))
    top = y1 + (y2 - y1) // 6; bottom = y1 + (y2 - y1) // 2
    box = (x1 + 20, top, x2 - 20, bottom)
    before = region_sig(*box)
    cx, cy = (x1 + x2) // 2, (top + bottom) // 2
    dx = (x2 - x1) // 4
    adb("shell", "input", "swipe", str(cx + dx), str(cy), str(cx - dx), str(cy - (bottom - top) // 4), "600"); time.sleep(2)
    moved = region_sig(*box) != before
    after = find(desc="yerli harita", contains=True, last=True).get("bounds")
    if after != m.get("bounds"):
        print(f"MAP PAN {label}: the page scrolled instead of the map ({m.get('bounds')} -> {after})", flush=True)
        return False
    print(f"MAP PAN {label}: {'moved' if moved else 'did not move'}", flush=True)
    return moved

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

def share_screenshots(uris):
    # A gallery app sends several pictures as one ACTION_SEND_MULTIPLE and lets TripOS read each. The shell can't attach
    # several readable pictures to one intent, so it first hands the app each one with a read grant, on an action the
    # app ignores, then sends the list as address strings.
    for u in uris:
        adb("shell", "am", "start", "-a", "app.tripos.e2e.GRANT", "-d", u, "--grant-read-uri-permission", "-n", f"{PKG}/.MainActivity")
        time.sleep(0.5)
    adb("shell", "am", "start", "-a", "android.intent.action.SEND_MULTIPLE", "-t", "image/png",
        "--esal", "android.intent.extra.STREAM", ",".join(uris), "-n", f"{PKG}/.MainActivity")

def fill_sign_in(email="e2e@tripos.test"):
    type_into("E-posta", email); type_into("Şifre", "correct-horse-1"); hide_keyboard()
    # With "Continue with Google" above the form, the Sign in button can sit below the fold.
    swipe(up=True)

def tab(name):
    if SIMPLE: name = {"Ana sayfa": HOME, "Yerler": "Yerlerim"}.get(name, name)
    tap(desc=f"{name} sekmesi")

def notifications(expect, name):
    """Opens the notification shade, waits for a notification with this text, and keeps a picture."""
    adb("shell", "cmd", "statusbar", "expand-notifications"); time.sleep(2)
    n = find(text=expect, contains=True, timeout=30); shot(name)
    return n

def reminders():
    # A friend's message, copied from a chat with the sender's name in it: the place keeps that name.
    share("[19:20, 28.12.2026] Ayşe: Karaköy Güllüoğlu çok iyi, mutlaka uğra")
    find(text="1 yer bulundu", timeout=60); find(text="Öneren: Ayşe"); shot("friend-message")
    tap(desc="Kaydet"); tap(text="Kaydedilenler"); find(text="Kaydedildi"); time.sleep(1)
    back_to_tabs(); tab("Yerler"); tap(text="Liste"); time.sleep(1); tap(text="Karaköy Güllüoğlu")
    find(text="Öneren: Ayşe"); shot("friend-place")
    tap(desc="Gittim"); find(text="Ayşe önermişti"); shot("friend-tell")
    tap(desc="Mesajı paylaş"); time.sleep(3); shot("friend-share-menu")
    find(text="Önerdiğin yere gittim: Karaköy Güllüoğlu", contains=True)
    adb("shell", "input", "keyevent", "4"); time.sleep(1); find(desc="Gidildi")
    back_to_tabs()

    # İki saatim var: only places not visited yet, there and back within the time.
    tab("Ana sayfa"); swipe(up=False); swipe(up=False); scroll_to("İki saatim var"); shot("home-free-time"); tap(text="İki saatim var")
    find(text="durak, yaklaşık", contains=True, timeout=40); time.sleep(4); shot("free-time-2h")
    tap(text="3 saat"); find(text="2 durak, yaklaşık", contains=True)
    assert next(nodes(dump(), text="Güllüoğlu", contains=True), None) is None, "a visited place is in the route"
    time.sleep(3); shot("free-time-3h"); back_to_tabs()

    # The reminders, off until turned on, each explaining itself before Android asks.
    tab("Ana sayfa"); swipe(up=False); swipe(up=False); scroll_to(desc="Seçeneklere bak"); shot("reminders-offer"); tap(desc="Seçeneklere bak")
    find(text="Hatırlatmalar"); shot("reminders-off")
    tap(desc="Yakınından geçince"); find(text="Uygulama kapalıyken konum"); time.sleep(1); shot("reminders-why"); tap(desc="Devam")
    for _ in range(12):
        time.sleep(1.5); tree = dump()
        if next(nodes(tree, desc="Yakınından geçince: örnek bildirim gönder"), None) is not None: break
        if next(nodes(tree, text="Allow all the time"), None) is not None:
            shot("reminders-always"); tap(text="Allow all the time"); time.sleep(1); adb("shell", "input", "keyevent", "4")
        elif next(nodes(tree, text="Allow"), None) is not None: tap(text="Allow")
    tap(desc="Yakınından geçince: örnek bildirim gönder"); note = notifications("Yakınında: ", "notification-near")
    x, y = center(note); adb("shell", "input", "tap", str(x), str(y)); time.sleep(3); find(desc="Yol tarifi"); shot("notification-opens-place")
    adb("shell", "input", "keyevent", "4"); time.sleep(1)
    if next(nodes(dump(), text="Hatırlatmalar"), None) is None: back_to_tabs(); tab("Profil"); scroll_to("Hatırlatmalar"); tap(text="Hatırlatmalar")
    tap(desc="Cuma önerisi"); find(desc="Cuma önerisi: örnek bildirim gönder"); time.sleep(1); shot("reminders-on")
    tap(desc="Cuma önerisi: örnek bildirim gönder"); note = notifications("Hafta sonu için: ", "notification-weekend")
    # Rain is forecast and the café is already visited, so the restaurant is the one indoor place left.
    assert "Namlı Gurme" in note.get("text"), f"wrong weekend place: {note.get('text')}"
    find(text="yağışlı görünüyor", contains=True)
    asked = requests("GET", "/v1/weather")
    assert asked and re.match(r"\?lat=41\.0&lon=29\.0&offset=", asked[-1]["query"]) and not asked[-1]["auth"], f"weather request: {asked}"
    adb("shell", "cmd", "statusbar", "collapse"); time.sleep(1)
    back_to_tabs(); tab("Ana sayfa"); swipe(up=False); swipe(up=False); find(text="Hafta sonu için", timeout=30); find(text="Namlı Gurme"); shot("weekend-card")

    # The real thing: TripOS closed, the phone comes from across the water and stays near a saved place.
    print(adb("shell", "logcat", "-d", "-s", "TripOSReminders"), flush=True)
    assert "watching" in adb("shell", "logcat", "-d", "-s", "TripOSReminders"), "the places are not being watched"
    adb("shell", "input", "keyevent", "3"); time.sleep(1); adb("shell", "am", "kill", PKG)
    # Play services checks less often while the phone lies still, and an emulator always does, so it is shaken as if carried.
    def carried(lon, lat, k):
        adb("emu", "geo", "fix", str(lon), str(lat))
        for v in ("3:11:2", "-4:7:-3", "2:13:1", "0:9.8:0"): adb("emu", "sensor", "set", "acceleration", v)
        time.sleep(3)
    def told():
        return "telling about one" in adb("shell", "logcat", "-d", "-s", "TripOSReminders")
    for i in range(10): carried(29.06 + i / 10000, 41.05, i)
    how = "closed"
    for i in range(50):
        carried(28.9771 + (i % 3) / 100000, 41.0227, i)
        if told(): break
    if not told():
        # Still nothing: let another reader of the position (İki saatim var) wake the emulator's location, first away
        # from the place and then at it. The reminder itself still comes from Android's geofence.
        how = "with the position being read"
        for lon, lat, rounds in ((29.06, 41.05, 6), (28.9771, 41.0227, 30)):
            for i in range(rounds):
                adb("emu", "geo", "fix", str(lon + (i % 3) / 100000), str(lat))
                adb("shell", "am", "start", "-a", "android.intent.action.VIEW", "-d", "tripos://free-time" if i % 2 else "tripos://places", "-n", f"{PKG}/.MainActivity")
                time.sleep(5)
                if told(): break
        adb("shell", "input", "keyevent", "3")
    said = adb("shell", "logcat", "-d", "-s", "TripOSReminders")
    print("AREA", how, ":", said, flush=True)
    if not told():
        state = adb("shell", "dumpsys", "activity", "service", "com.google.android.location.internal.GoogleLocationManagerService", check=False)
        print("GMS:", "\n".join(l for l in state.splitlines() if re.search(r"geofenc|tripos|dwell|still|provider", l, re.I))[:6000], flush=True)
        print("LOC:", "\n".join(l for l in adb("shell", "dumpsys", "location", check=False).splitlines() if re.search(r"enabled|last location|geofenc|tripos", l, re.I))[:3000], flush=True)
        print("LOG:", "\n".join(l for l in adb("shell", "logcat", "-d", check=False).splitlines() if re.search(r"geofenc", l, re.I))[-3000:], flush=True)
    assert told(), "no reminder near a saved place"
    notifications("Yakınında: ", "notification-area"); adb("shell", "cmd", "statusbar", "collapse")
    adb("shell", "am", "start", "-n", f"{PKG}/.MainActivity"); time.sleep(4)

def google_import():
    adds_before = len([r for r in map_adds() if r["user"] == "e2e@tripos.test"])
    """Profil -> Google Haritalar'dan aktar: a ZIP through the file picker, closed half way, then the open questions."""
    back_to_tabs(); tab("Profil"); scroll_to("Google Haritalar’dan aktar"); shot("import-row"); tap(text="Google Haritalar’dan aktar")
    find(desc="Dosyayı seç"); shot("import-start"); tap(desc="Dosyayı seç"); time.sleep(4); shot("import-picker")
    if next(nodes(dump(), text="takeout-ornek.zip"), None) is None:
        tap(desc="Show roots"); time.sleep(1); tap(text="Downloads", last=True); time.sleep(2)
    tap(text="takeout-ornek.zip")
    find(text="Hangi listeler gelsin?", timeout=40); find(text="Uzun liste"); find(text="Kyoto 京都"); find(text="“Boş liste” listesi boş, alınmayacak.")
    find(text="Haritada yer olmayan 1 kayıt alınmayacak."); shot("import-lists")
    # One list opened: clear it, take all again, find one by name and leave it out.
    tap(desc="Uzun liste listesinden yer seç"); find(text="300 yerden 300 tanesi seçili"); shot("import-pick")
    tap(desc="Tümünü bırak"); find(text="300 yerden 0 tanesi seçili"); tap(desc="Tümünü seç"); find(text="300 yerden 300 tanesi seçili")
    type_into("Listede ara", "ornek yer 001"); hide_keyboard(); tap(text="Örnek Yer 001"); find(text="300 yerden 299 tanesi seçili"); shot("import-pick-search")
    tap(desc="Tamam"); find(text="300 yerden 299 tanesi"); scroll_to(desc="305 yeri aktar"); shot("import-lists-part")
    # The choice survives the app being closed before the import starts.
    adb("shell", "am", "force-stop", PKG); time.sleep(1); adb("shell", "monkey", "-p", PKG, "-c", "android.intent.category.LAUNCHER", "1"); time.sleep(4)
    tab("Profil"); scroll_to("Google Haritalar’dan aktar"); tap(text="Google Haritalar’dan aktar"); find(text="300 yerden 299 tanesi")
    before = len(requests("POST", "/v1/places/match"))
    # While it runs the count changes all the time, and the screen can't be read until it stands still: pictures only.
    scroll_to(desc="305 yeri aktar"); tap(desc="305 yeri aktar"); time.sleep(3); shot("import-running")
    # Closed in the middle: nothing is lost, and it goes on by itself when the app opens.
    adb("shell", "am", "force-stop", PKG); time.sleep(3)
    at = len(requests("POST", "/v1/places/match")) - before
    assert 0 < at < 300, f"the app was not closed half way: {at} places"
    time.sleep(3)
    assert len(requests("POST", "/v1/places/match")) - before == at, "look-ups went on with the app closed"
    adb("shell", "monkey", "-p", PKG, "-c", "android.intent.category.LAUNCHER", "1"); time.sleep(4)
    tab("Yerler"); time.sleep(3); shot("import-places-strip")
    last, still = -1, 0
    for _ in range(150):
        time.sleep(2); now = len(requests("POST", "/v1/places/match"))
        still = still + 1 if now == last else 0; last = now
        if still >= 4: break
    tap(text="Google Haritalar’dan aktar", timeout=60)
    find(text="Aktarma bitti", timeout=240); shot("import-done")
    asked = [r["body"]["name"] for r in requests("POST", "/v1/places/match")[before:]]
    print("IMPORT: closed after", at, "look-ups,", len(asked), "in all,", len(set(asked)), "different", flush=True)
    assert len(asked) <= 306 and "清水寺" in asked and "Örnek Yer 001" not in asked and "Örnek Yer 002" in asked, f"places looked up twice or missing: {len(asked)}"
    find(text="Doğru yer mi? · 1"); find(text="Moda Cd. 12, Kadıköy"); tap(text="Ihlamurdere Cd. 40, Beşiktaş"); gone(text="Doğru yer mi? · 1")
    scroll_to("Haritada bulunamadı · 2"); shot("import-not-found"); scroll_to(desc="Bilinmeyen Sahaf alma"); tap(desc="Bilinmeyen Sahaf alma"); gone(desc="Bilinmeyen Sahaf alma"); swipe(up=False)
    scroll_to(desc="Bilinmeyen Çay Bahçesi konumsuz kaydet"); tap(desc="Bilinmeyen Çay Bahçesi konumsuz kaydet"); find(desc="Yerlerime git", timeout=40); shot("import-finished")
    saved = [r["body"]["place"] for r in requests("POST", "/v1/places")]
    assert any(p["providerPlaceId"] == "branch/2" for p in saved), "the chosen branch was not saved"
    bare = [p for p in saved if p["name"] == "Bilinmeyen Çay Bahçesi"]
    assert bare and bare[0]["provider"] == "google" and bare[0]["latitude"] is None, f"place without a position: {bare}"
    assert sum(p["providerPlaceId"].startswith("import/") for p in saved) == len({p["providerPlaceId"] for p in saved if p["providerPlaceId"].startswith("import/")}), "a place was saved twice"
    assert not any(p["name"] == "Bilinmeyen Sahaf" for p in saved), "a place left out was saved"
    titles = [r["body"]["title"] for r in requests("POST", "/v1/collections")]
    assert sorted(t for t in titles if t != "Saved") == ["Gezilecekler", "Kyoto 京都", "Uzun liste"], f"collections: {titles}"
    notes = [r["body"].get("note") for r in requests("PATCH", None)]
    assert "sabah erken git" in notes and "fıstıklı, az şerbetli" in notes and 'gün batımında, "üst kat"' in notes, f"notes: {notes}"
    tap(desc="Yerlerime git"); tap(text="Koleksiyon"); scroll_to("Kyoto 京都"); shot("import-collections"); scroll_to("Gezilecekler"); tap(text="Gezilecekler")
    time.sleep(2); shot("import-collection"); scroll_to("Bilinmeyen Çay Bahçesi"); tap(text="Bilinmeyen Çay Bahçesi"); find(desc="Yol tarifi"); shot("import-place-no-position")
    back_to_tabs()
    # The same list again, this time from the Share menu: everything is already there.
    uri = sys.argv[5] if len(sys.argv) > 5 else ""
    assert uri, "the test list did not reach the phone"
    count = len(requests("POST", "/v1/collections"))
    adb("shell", "am", "start", "-a", "android.intent.action.SEND", "-t", "text/csv", "-d", uri, "--eu", "android.intent.extra.STREAM", uri, "--grant-read-uri-permission", "-n", f"{PKG}/.MainActivity")
    find(text="Hangi listeler gelsin?", timeout=40); scroll_to(desc="4 yeri aktar")
    if SIMPLE:
        # Nothing went on the shared map from the first import: it has to be asked for, and here it is.
        assert not [r for r in map_adds() if r["user"] == "e2e@tripos.test"][adds_before:], "the import put places on the shared map unasked"
        tap(text="“Bizim harita” haritasına da ekle")
    shot("import-shared"); tap(desc="4 yeri aktar"); find(text="Aktarma bitti", timeout=60); shot("import-again")
    assert len(requests("POST", "/v1/collections")) == count, "a second collection of the same name was made"
    if SIMPLE: assert len([r for r in map_adds() if r["user"] == "e2e@tripos.test"]) > adds_before, "the ticked import put nothing on the shared map"
    scroll_to(desc="Kalanları bırak, bitir"); tap(desc="Kalanları bırak, bitir"); tap(desc="Bitir"); find(desc="Yerlerim sekmesi" if SIMPLE else "Yerler sekmesi")

def nearby():
    """Yakınımda: the phone's position is read only when tapped; the saved places within a walk come nearest first."""
    adb("emu", "geo", "fix", "28.9772", "41.0223"); time.sleep(2); adb("emu", "geo", "fix", "28.9772", "41.0223")
    tab("Yerler"); time.sleep(2); tap(text="Liste"); time.sleep(1)
    tap(text="Yakınımda")
    for label in ("While using the app", "Uygulamayı kullanırken", "Only this time"):
        if next(nodes(dump(), text=label, contains=True), None) is not None: tap(text=label, contains=True); break
    find(text="Yakınında", contains=True, timeout=40); find(text="yürüme", contains=True); shot("nearby")
    first = [n.get("text") for n in nodes(dump(), text="yürüme", contains=True)]
    print("nearby rows:", first, flush=True)
    assert first and first[0].startswith(("0 m", "50 m", "100 m")), f"the nearest place is not first: {first}"
    tap(text="Harita"); time.sleep(4); shot("nearby-map"); tap(text="Yakınımda")

def map_adds():
    return [r for r in requests("POST", None) if re.fullmatch(r"/v1/maps/[0-9a-f-]{36}/places", r["path"])]

class Person:
    """Someone else with an account, using TripOS somewhere else: their requests go straight to the server."""
    def __init__(self, email):
        self.token = None; self.token = self("POST", "/auth/v1/token", {"email": email})[1]["access_token"]
    def __call__(self, method, path, body=None):
        req = urllib.request.Request("http://127.0.0.1:8787" + path, method=method, data=None if body is None else json.dumps(body).encode(),
            headers={"Content-Type": "application/json", **({"Authorization": f"Bearer {self.token}"} if self.token else {})})
        try:
            with urllib.request.urlopen(req, timeout=10) as r: raw = r.read(); return r.status, json.loads(raw) if raw else None
        except urllib.error.HTTPError as e: return e.code, None
    def save(self, name):
        place = next(p for p in self("GET", "/v1/places/search?q=")[1]["items"] if p["name"] == name)
        return self("POST", "/v1/places", {"place": place, "collectionId": None})[1]["placeId"]

def open_link(path):
    adb("shell", "am", "start", "-a", "android.intent.action.VIEW", "-c", "android.intent.category.BROWSABLE", "-d", f"https://tripos.muhsinulusoy.dev{path}", "-n", f"{PKG}/.MainActivity")

def sign_in(email):
    fill_sign_in(email); tap(desc="Giriş yap", last=True)

def sign_out():
    back_to_tabs(); tab("Profil"); scroll_to(desc="Çıkış yap"); tap(desc="Çıkış yap"); find(text="TripOS’a giriş yap")

def never(text, why):
    assert next(nodes(dump(), text=text, contains=True), None) is None, why

def simple_main():
    """The shared map with three accounts: Ali (e2e@) on this phone, Ayşe and Can elsewhere; Can then signs in here too."""
    adb("shell", "am", "start", "-n", f"{PKG}/.MainActivity")
    find(text="Attığınız yerler tek haritada.", timeout=90); time.sleep(2); shot("welcome")
    scroll_to(desc="Giriş yap"); tap(desc="Giriş yap"); find(text="TripOS’a giriş yap"); fill_sign_in(); shot("sign-in")
    tap(desc="Giriş yap", last=True); find(desc="Çıkış yap", timeout=40); find(text="e2e@tripos.test"); shot("settings")
    for hidden in ("Geziler sekmesi", "Ana sayfa sekmesi"): assert next(nodes(dump(), desc=hidden), None) is None, f"{hidden} still shows"

    # Ali makes the map and puts the first place on it.
    tab("Ana sayfa"); find(text="Ortak haritanı aç"); shot("start"); type_into("Haritada görünecek adın", "Ali"); hide_keyboard()
    tap(desc="Haritayı oluştur"); find(text="İlk yeri ekle", timeout=40); shot("map-empty")
    tap(desc="Yer ekle"); find(text="Haritaya ekle"); time.sleep(1); shot("add-sheet")
    type_into("Yer aranacak bağlantı ya da metin", "Galata Tower"); hide_keyboard(); tap(desc="Yerleri bul")
    find(text="1 yer bulundu", timeout=40); shot("found-one"); tap(desc="“Bizim harita” haritasına ekle")
    find(text="Galata Tower", timeout=40); find(text="Sen ekledi"); time.sleep(6); shot("map-one")

    # From the Share menu: one place goes on the map, the other is kept private.
    share("Namlı Gurme, Karaköy Güllüoğlu https://www.tiktok.com/@istanbul/video/7300000000000000001")
    find(text="2 yer bulundu", timeout=60); shot("found-two"); scroll_to(desc="Namlı Gurme haritaya ekle"); tap(desc="Namlı Gurme haritaya ekle"); find(text="Kaydedildi")
    swipe(up=False); scroll_to(desc="Sadece bana kaydet"); tap(desc="Sadece bana kaydet"); gone(desc="Sadece bana kaydet")
    warm = [r for r in requests("POST", "/v1/shares") if r["body"].get("sourceUrl", "").endswith("7300000000000000001")]
    assert any("phone reader" in (r["body"].get("readNotes") or "") for r in warm), "share menu did not try the video"
    back_to_tabs(); tab("Ana sayfa"); find(text="Namlı Gurme", timeout=40); find(text="2 yer", contains=True)

    # The invite, and Ayşe joining with it.
    tap(desc="Arkadaşını haritaya çağır"); link = find(text="/m/e2eInvite", contains=True).get("text"); time.sleep(1); shot("invite")
    token = link.rsplit("/", 1)[1]; tap(desc="Kapat"); find(desc="Davet bekliyor, linki yeniden gönder")
    ayse, can = Person("ayse@tripos.test"), Person("can@tripos.test")
    map_id = Person("e2e@tripos.test")("GET", "/v1/maps")[1]["items"][0]["id"]
    assert ayse("GET", f"/v1/maps/{map_id}")[0] == 404, "the map can be read before joining"
    assert ayse("POST", "/v1/maps/join", {"token": token, "name": "Ayşe"})[0] == 200
    assert can("POST", "/v1/maps/join", {"token": token, "name": "Can"})[0] == 404, "the invite worked twice"
    assert can("GET", f"/v1/maps/{map_id}")[0] == 404 and can("POST", f"/v1/maps/{map_id}/places", {"placeIds": []})[0] == 404, "a third person got in"
    seen = ayse("GET", f"/v1/maps/{map_id}")[1]
    assert sorted(p["name"] for p in seen["places"]) == ["Galata Tower", "Namlı Gurme"], f"Ayşe sees {seen['places']}"
    assert next(p for p in seen["places"] if p["name"] == "Namlı Gurme")["sourceUrl"], "the video did not come along"
    assert ayse("GET", "/v1/places")[1]["items"] == [], "Ayşe sees Ali's library"
    ayse.save("Galata Tower")  # private: never put on the map
    hagia = ayse("POST", "/v1/places", {"place": {"provider": "osm", "providerPlaceId": "way/4", "name": "Hagia Sophia", "category": "attraction", "address": "Sultanahmet", "city": "Istanbul", "country": "Türkiye", "latitude": 41.0086, "longitude": 28.9802}, "collectionId": None})[1]["placeId"]
    assert ayse("POST", f"/v1/maps/{map_id}/places", {"placeIds": [hagia]})[1] == {"added": 1}
    tower = next(p["id"] for p in seen["places"] if p["name"] == "Galata Tower")
    assert ayse("PATCH", f"/v1/maps/{map_id}/places/{tower}", {"visited": True})[0] == 204

    # It all turns up on Ali's phone by itself.
    find(text="Hagia Sophia", timeout=45); find(text="Ayşe ekledi"); find(text="1 tanesine gidildi", contains=True)
    assert next(nodes(dump(), desc="Arkadaşını haritaya çağır"), None) is None and next(nodes(dump(), desc="Davet bekliyor, linki yeniden gönder"), None) is None, "still inviting with two people on the map"
    time.sleep(6); shot("map-two-people"); assert map_pans("shared"), "the shared map did not move when dragged"
    tap(desc="Hagia Sophia, ayrıntılar"); find(text="Ayşe ekledi", contains=True); time.sleep(1); shot("pin"); tap(desc="Gittik"); time.sleep(2)
    assert next(p for p in ayse("GET", f"/v1/maps/{map_id}")[1]["places"] if p["name"] == "Hagia Sophia")["visitedAt"], "Ayşe doesn't see the visit"

    # Yerlerimden seç: the place kept private is chosen later.
    tap(desc="Yer ekle"); scroll_to("Yerlerimden seç"); tap(text="Yerlerimden seç"); find(desc="Yerlerimde ara"); tap(text="Karaköy Güllüoğlu"); shot("pick-mine"); tap(desc="1 yeri haritaya ekle")
    find(text="4 yer", contains=True, timeout=40)
    # By name.
    tap(desc="Yer ekle"); shot("add-again"); tap(text="Adıyla ara"); time.sleep(1); shot("search"); type_into("Yer ara", "Galata"); hide_keyboard(); tap(desc="Ara"); tap(text="Galata Tower", last=True); time.sleep(2)
    assert len(ayse("GET", f"/v1/maps/{map_id}")[1]["places"]) == 4, "the same place went on the map twice"

    # The people sheet: a new name, then Ayşe is taken off and can't come back with the old link.
    tap(desc="Bizim harita, haritadaki kişiler"); find(text="Ali (sen)"); time.sleep(1); shot("people")
    tap(desc="Ayşe haritadan çıkar"); find(text="Ayşe çıkarılsın mı?"); shot("remove-person"); tap(desc="Çıkar"); find(desc="Arkadaşını haritaya çağır", timeout=40)
    assert ayse("GET", f"/v1/maps/{map_id}")[0] == 404 and ayse("POST", "/v1/maps/join", {"token": token, "name": "Ayşe"})[0] == 404, "a removed person can still get in"
    # Her place stays, one card along in the strip.
    for _ in range(4):
        w = int(re.search(r"(\d+)x\d+", adb("shell", "wm", "size")).group(1)); _, y = center(find(text="Karaköy Güllüoğlu"))
        adb("shell", "input", "swipe", str(int(w * 0.8)), str(y), str(int(w * 0.12)), str(y), "350"); time.sleep(2)
        if next(nodes(dump(), text="Ayrılan kişi ekledi", contains=True), None) is not None: break
    find(text="Ayrılan kişi ekledi", contains=True); shot("removed")
    # A cancelled invite stops working.
    tap(desc="Arkadaşını haritaya çağır"); link = find(text="/m/e2eInvite", contains=True).get("text"); tap(desc="Daveti iptal et"); find(text="Davet iptal edildi", contains=True); shot("invite-cancelled")
    assert ayse("POST", "/v1/maps/join", {"token": link.rsplit("/", 1)[1], "name": "Ayşe"})[0] == 404, "a cancelled invite still works"
    tap(desc="Kapat")

    # Can opens Ayşe's invite on this phone while signed out, signs in, joins, adds a place, and leaves.
    hers = ayse("POST", "/v1/maps", {"title": "Ayse ve Can", "name": "Ayşe"})[1]["id"]
    ayse("POST", f"/v1/maps/{hers}/places", {"placeIds": [hagia]})
    invite = ayse("PUT", f"/v1/maps/{hers}/invite", {"enabled": True})[1]["token"]
    sign_out(); open_link(f"/m/{invite}"); find(text="Ayşe seni “Ayse ve Can” haritasına çağırdı", timeout=40); shot("join-signed-out")
    tap(desc="Katılmak için giriş yap"); find(text="TripOS’a giriş yap"); sign_in("can@tripos.test")
    find(desc="Haritaya katıl", timeout=40); type_into("Haritada görünecek adın", "Can"); hide_keyboard(); shot("join"); tap(desc="Haritaya katıl")
    find(text="Ayse ve Can", timeout=40); find(text="Hagia Sophia", timeout=40); time.sleep(5); shot("joined-map")
    never("Bizim harita", "Can sees Ali's map"); never("Namlı Gurme", "Can sees a place of Ali's")
    tab("Yerler"); find(text="Kaydettiğin yerler burada toplanır", timeout=40); shot("joined-own-places"); tab("Ana sayfa")
    tap(desc="Yer ekle"); tap(text="Adıyla ara"); type_into("Yer ara", "Galata"); hide_keyboard(); tap(desc="Ara"); tap(text="Galata Tower", last=True)
    find(text="2 yer", contains=True, timeout=40)
    assert {(p["name"], p["addedBy"] is None) for p in ayse("GET", f"/v1/maps/{hers}")[1]["places"]} == {("Hagia Sophia", False), ("Galata Tower", False)}
    tap(desc="Ayse ve Can, haritadaki kişiler"); find(text="Can (sen)"); never("Çıkar", "someone who doesn't own the map is offered to remove the owner")
    scroll_to(desc="Haritadan ayrıl"); tap(desc="Haritadan ayrıl"); find(text="Haritadan ayrılıyor musun?"); time.sleep(1); shot("leave"); tap(desc="Ayrıl"); find(text="Ortak haritanı aç", timeout=40)
    left = ayse("GET", f"/v1/maps/{hers}")[1]
    assert len(left["members"]) == 1 and len(left["places"]) == 2, "leaving took places along or left the person on"
    open_link(f"/m/{invite}"); find(text="Bu davet artık geçerli değil", timeout=40); shot("invite-used"); tap(desc="Haritama git")

    # Ali again: the map is where it was. A share made while signed out waits for him.
    sign_out(); share("https://www.tiktok.com/@istanbul/video/7300000000000000003"); find(text="Bu yerleri bulmak için giriş yap"); shot("share-signed-out")
    tap(desc="Giriş yap"); find(text="TripOS’a giriş yap"); sign_in("e2e@tripos.test"); find(text="1 yer bulundu", timeout=60)
    back_to_tabs(); tab("Ana sayfa"); find(text="Bizim harita", timeout=40);
    share("https://www.tiktok.com/@istanbul/video/7300000000000000002", cold=True); find(text="1 yer bulundu", timeout=60); shot("share-from-cold")
    tap(desc="“Bizim harita” haritasına ekle"); find(text="4 yer", contains=True, timeout=40)
    tap(desc="Yer ekle"); scroll_to("Son paylaştıkların"); shot("recent-shares"); tap(desc="Kapat")

    video = sys.argv[3] if len(sys.argv) > 3 else ""
    assert video, "no test video"
    share_video(video); find(text="2 yer bulundu", timeout=120); shot("share-video")
    sent = requests("POST", "/v1/shares")[-1]["body"].get("sharedText", "")
    assert "[On screen in the video]" in sent and "Galata" in sent and "[Said in the video]" in sent and "Güllüoğlu" in sent, f"video text: {sent!r}"
    back_to_tabs()
    # The dark theme, as pictures. Here and not in the other part: redrawing the map dark can take the Android 14 emulator down.
    adb("shell", "cmd", "uimode", "night", "yes"); time.sleep(3); back_to_tabs(); tab("Ana sayfa"); time.sleep(8); shot("dark-map"); tap(desc="Yer ekle"); time.sleep(1); shot("dark-add"); tap(desc="Kapat")
    adb("shell", "cmd", "uimode", "night", "no")
    print("E2E PASSED: map", flush=True)

def simple_rest():
    """Around the shared map: screenshots from the gallery, collections and their links, nearby, reminders and the Google import."""
    ali = Person("e2e@tripos.test"); made = ali("POST", "/v1/maps", {"title": "Bizim harita", "name": "Ali"})[1]["id"]
    saved = [ali.save(n) for n in ("Galata Tower", "Namlı Gurme", "Karaköy Güllüoğlu")]
    assert ali("POST", f"/v1/maps/{made}/places", {"placeIds": saved[:2]})[1] == {"added": 2}
    adb("shell", "am", "start", "-n", f"{PKG}/.MainActivity")
    find(text="Attığınız yerler tek haritada.", timeout=90); time.sleep(2); scroll_to(desc="Giriş yap"); tap(desc="Giriş yap"); find(text="TripOS’a giriş yap")
    sign_in("e2e@tripos.test"); find(desc="Çıkış yap", timeout=40); tab("Ana sayfa"); find(text="Bizim harita", timeout=40)

    shots = [u for u in (sys.argv[4] if len(sys.argv) > 4 else "").split(",") if u]
    assert shots, "no test screenshots"
    share_screenshots(shots); find(text="2 yer bulundu", timeout=120); shot("screenshots-places"); back_to_tabs()

    # The old read-only links still open. The collection's own page still turns one on.
    tab("Yerler"); tap(text="Koleksiyon"); time.sleep(1); tap(text="Kaydedilenler"); find(text="Karaköy Güllüoğlu"); shot("collection")
    assert next(nodes(dump(), text="gezi planla", contains=True), None) is None, "trips still show on a collection"
    tap(desc="Koleksiyonu paylaş"); tap(desc="Bağlantıyla paylaşım"); old = find(text="/s/e2eShareToken", contains=True).get("text"); tap(desc="Kapat"); time.sleep(1)
    tap(text="Karaköy Güllüoğlu"); find(desc="Ortak haritaya"); shot("place"); never("Geziye ekle", "trips still show on a place"); never("Kim önerdi?", "the recommender still shows")
    tap(desc="Ortak haritaya"); back_to_tabs(); open_link("/s/" + old.rsplit("/", 1)[1]); find(text="Seninle paylaşıldı.", contains=True, timeout=40); shot("open-share-link"); back_to_tabs()

    nearby()
    # The reminder that stays: near a saved place, off until turned on.
    tab("Profil"); scroll_to("Hatırlatmalar"); tap(text="Hatırlatmalar"); find(desc="Yakınından geçince"); never("Cuma önerisi", "the Friday suggestion still shows"); shot("reminders")
    back_to_tabs()
    google_import()
    print("E2E PASSED: rest", flush=True)

def back_to_tabs(tries=4):
    """Goes back until the tab bar shows; a shared link can open above another stacked page."""
    for _ in range(tries):
        tree = dump()
        if next(nodes(tree, desc=f"{HOME} sekmesi"), None) is not None: return
        if next(nodes(tree, desc="Geri"), None) is not None: tap(desc="Geri")
        else: adb("shell", "input", "keyevent", "4"); time.sleep(0.8)
        time.sleep(1)
    find(desc=f"{HOME} sekmesi")

def main():
    adb("shell", "am", "start", "-n", f"{PKG}/.MainActivity")
    find(text="Videoda gördün, gezine ekle.", timeout=90); time.sleep(2); shot("welcome")

    scroll_to(desc="Giriş yap"); tap(desc="Giriş yap"); find(text="TripOS’a giriş yap")
    fill_sign_in(); shot("sign-in")
    tap(desc="Giriş yap", last=True)  # the form also has a "Sign in" segment above its button
    find(desc="Çıkış yap", timeout=40); find(text="e2e@tripos.test"); shot("settings")

    tab("Ana sayfa")
    scroll_to("1. Bir gönderi paylaş"); shot("home")
    swipe(up=False); swipe(up=False)
    scroll_to("kahvaltı", contains=True); tap(text="kahvaltı", contains=True); tap(desc="Yerleri bul")
    find(text="2 yer bulundu", timeout=40); find(text="Namlı Gurme"); shot("analysis")
    tap(desc="Hepsini kaydet"); find(text="2 yer nereye kaydedilsin?"); tap(text="Kaydedilenler")
    gone(desc="Hepsini kaydet"); time.sleep(1); shot("saved")
    assert len(requests("POST", "/v1/shares")) == 1, "composer did not create a share"

    tap(desc="Geri"); tab("Yerler"); tap(text="Koleksiyon"); time.sleep(1); shot("collections"); tap(text="Kaydedilenler"); find(text="Karaköy Güllüoğlu"); shot("collection")
    tap(text="Karaköy Güllüoğlu"); find(desc="Yol tarifi")
    tap(desc="Not ekle"); type_into("Not", "Pistachio baklava"); hide_keyboard()
    tap(desc="Notu kaydet"); time.sleep(1); shot("place"); swipe(up=True); find(text="Pistachio baklava"); find(text="Notun")
    scroll_to("Bulunduğu gönderi")
    assert len([r for r in requests("PATCH", None) if r["path"].startswith("/v1/places/")]) == 1, "place note was not saved"
    hide_keyboard(); adb("shell", "input", "keyevent", "4"); time.sleep(1); gone(text="Notun")  # the place map can swallow swipes; find(text="Karaköy Güllüoğlu")
    tap(desc="Koleksiyonu paylaş"); find(text="“Kaydedilenler” paylaş"); tap(desc="Bağlantıyla paylaşım")
    link = find(text="/s/e2eShareToken", contains=True).get("text"); shot("share-link")
    tap(desc="Kapat"); time.sleep(1)
    tap(desc="Geri")  # the collection page sits above the tabs

    tab("Yerler"); tap(text="Harita"); find(desc="Yerlerde ara"); time.sleep(8); shot("places-map"); assert map_pans("places"), "the Yerler map did not move when dragged"; shot("places-map-dragged")
    tap(text="Liste"); find(text="Istanbul"); shot("places-list"); tap(text="Harita")

    tab("Geziler"); tap(desc="Yeni gezi"); find(desc="Gezinin adı")
    type_into("Gezinin adı", "Istanbul weekend"); type_into("Nereye", "Istanbul"); hide_keyboard()
    tap(desc="Geziyi oluştur"); find(text="Istanbul weekend"); find(text="Istanbul için gezilecek yerler")
    find(text="Hagia Sophia", timeout=40); time.sleep(1); shot("trip-ideas")
    tap(text="Hagia Sophia"); tap(text="Galata Tower"); tap(desc="2 yer planla")
    gone(text="Istanbul için gezilecek yerler", timeout=40); find(text="2 durak", contains=True)
    time.sleep(1); shot("trip")
    scroll_to("toplu taşıma", contains=True); swipe(up=False); swipe(up=False)
    tap(desc="Durak ekle"); tap(text="Namlı Gurme"); find(text="3 durak", contains=True)
    scroll_to(desc="Namlı Gurme seçenekleri"); tap(desc="Namlı Gurme seçenekleri"); shot("trip-stop-menu"); tap(text="Saat ve süre"); type_into("Başlangıç saati", "0930"); hide_keyboard()
    tap(text="1 sa"); tap(desc="Kaydet", last=True); find(text="09:30 · 1 sa"); shot("trip-time")
    assert any(r["body"] == {"startTime": "09:30", "minutes": 60, "dayId": None} for r in requests("PATCH", None)), "stop time not saved"
    swipe(up=False); swipe(up=False); tap(desc="Günlerimi planla"); find(text="Günlerimi planla", last=True); tap(text="2"); tap(desc="2 gün planla")
    gone(desc="2 gün planla", timeout=40); find(text="2. gün"); time.sleep(1); shot("trip-planned")
    tap(text="Harita", last=True); time.sleep(2); shot("trip-map-preview")
    tap(desc="Haritayı tam ekran aç"); time.sleep(6); shot("trip-map-full")
    assert map_pans("trip"), "the full-screen trip map did not move when dragged"; shot("trip-map-dragged")
    tap(desc="Haritayı kapat"); time.sleep(1); tap(text="Plan", last=True); time.sleep(1)
    assert any(r["path"].endswith("/days") for r in requests("POST", None)), "no day added"
    assert any((r["body"] or {}).get("dayId") for r in requests("PATCH", None)), "no stop moved to the new day"
    scroll_to(desc="Ulaşım"); tap(desc="Ulaşım", last=True)
    time.sleep(2); swipe(up=True); find(text="Istanbulkart", contains=True, timeout=40); shot("trip-tips")
    swipe(up=False); swipe(up=False)

    # Share menu, app already open: the link arrives through onNewIntent.
    share("Look at this https://www.tiktok.com/@istanbul/video/7300000000000000001")
    find(text="1 yer bulundu", timeout=40); find(text="TikTok", contains=True); shot("share-while-open")
    assert any(r["body"].get("sourceUrl", "").endswith("7300000000000000001") for r in requests("POST", "/v1/shares")), "warm share not sent"
    warm = [r for r in requests("POST", "/v1/shares") if r["body"].get("sourceUrl", "").endswith("7300000000000000001")]
    assert any("phone reader" in (r["body"].get("readNotes") or "") for r in warm), "share menu did not try the video"

    # A TikTok link pasted on Home goes through the same reading as one from the Share menu.
    back_to_tabs()
    tab("Ana sayfa"); swipe(up=False); swipe(up=False); type_into("Yer aranacak bağlantı ya da metin", "https://www.tiktok.com/@istanbul/video/7300000000000000004"); hide_keyboard()
    tap(desc="Yerleri bul"); find(text="1 yer bulundu", timeout=60); shot("paste-tiktok")
    pasted = [r for r in requests("POST", "/v1/shares") if r["body"].get("sourceUrl", "").endswith("7300000000000000004")]
    assert any("phone reader" in (r["body"].get("readNotes") or "") for r in pasted), "pasted TikTok link did not try the video"
    back_to_tabs(); tab("Ana sayfa"); scroll_to("2. Bulunan yerler")
    for _ in range(3):
        if next(nodes(dump(), desc="A video about Galata"), None) is not None: break
        swipe(up=True)
    find(desc="A video about Galata"); time.sleep(2); shot("home-finds")

    # Share menu, app closed: the link arrives as the launch intent.
    share("https://www.tiktok.com/@istanbul/video/7300000000000000002", cold=True)
    find(text="1 yer bulundu", timeout=60); shot("share-from-cold")
    assert any(r["body"].get("sourceUrl", "").endswith("7300000000000000002") for r in requests("POST", "/v1/shares")), "cold share not sent"

    # Share while signed out: it waits, then goes through after sign-in.
    adb("shell", "input", "keyevent", "4"); time.sleep(1)
    tab("Profil"); tap(desc="Çıkış yap"); find(text="TripOS’a giriş yap")
    share("https://www.tiktok.com/@istanbul/video/7300000000000000003")
    find(text="Bu yerleri bulmak için giriş yap"); shot("share-signed-out")
    assert not any(r["body"].get("sourceUrl", "").endswith("7300000000000000003") for r in requests("POST", "/v1/shares")), "sent before sign-in"
    tap(desc="Giriş yap"); find(text="TripOS’a giriş yap")
    fill_sign_in()
    tap(desc="Giriş yap", last=True)  # the form also has a "Sign in" segment above its button
    find(text="1 yer bulundu", timeout=60); shot("share-after-sign-in")
    assert any(r["body"].get("sourceUrl", "").endswith("7300000000000000003") for r in requests("POST", "/v1/shares")), "pending share not sent"
    assert all(r["auth"] for r in requests("POST", "/v1/shares")), "a share went out without a session"

    # Share a video file: the phone reads the words on screen, the server turns the speech into text.
    video = sys.argv[3] if len(sys.argv) > 3 else ""
    if video:
        adb("shell", "input", "keyevent", "4"); time.sleep(1)
        share_video(video)
        find(text="2 yer bulundu", timeout=120); shot("share-video")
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
    # Several screenshots shared at once: all are read on the phone and their places come back as one list.
    shots = [u for u in (sys.argv[4] if len(sys.argv) > 4 else "").split(",") if u]
    if shots:
        adb("shell", "input", "keyevent", "4"); time.sleep(1)
        before = len(requests("POST", "/v1/shares"))
        share_screenshots(shots)
        # Four small pictures read in about a second, so the reading screen may already be gone.
        time.sleep(0.5)
        if next(nodes(dump(), text="Ekran görüntüleri okunuyor…"), None) is not None: shot("screenshots-reading")
        find(text="2 yer bulundu", timeout=120); shot("screenshots-places")
        assert next(nodes(dump(), text="in the video]", contains=True), None) is None, "an internal section label shows on the result page"
        sent = requests("POST", "/v1/shares")
        assert len(sent) == before + 1, "the screenshots did not go as one share"
        body = sent[-1]["body"]
        text = body.get("sharedText", "")
        assert "Galata Tower" in text and "Güllüoğlu" in text, f"screenshot words missing: {text!r}"
        assert body.get("readNotes", "").startswith("screenshots: 3 read, 1 without text"), f"notes: {body.get('readNotes')!r}"
        print("screenshots text:", text.replace("\n", " / ")[:300], flush=True)
    # A share link opened from another app (a chat, the browser) shows the collection read-only in the app.
    token = re.search(r"/s/([A-Za-z0-9_-]+)", link).group(1)
    adb("shell", "input", "keyevent", "4"); time.sleep(1)
    adb("shell", "am", "start", "-a", "android.intent.action.VIEW", "-c", "android.intent.category.BROWSABLE",
        "-d", f"https://tripos.muhsinulusoy.dev/s/{token}", "-n", f"{PKG}/.MainActivity")
    find(text="Seninle paylaşıldı. Bakabilirsin, değiştirebilen sadece sahibi.", timeout=40); find(text="Karaköy Güllüoğlu"); shot("open-share-link")
    assert requests("GET", f"/v1/shared/{token}"), "share link not fetched"
    # A trip day: Home opens on today's next stop; "Gittim" moves on to the next one and can be taken back.
    today = adb("shell", "date", "+%F").strip()
    urllib.request.urlopen(urllib.request.Request("http://127.0.0.1:8787/__seed-today", data=json.dumps({"date": today}).encode(),
        headers={"Content-Type": "application/json"}, method="POST"), timeout=10).read()
    back_to_tabs(); tab("Ana sayfa"); time.sleep(1); swipe(up=False); swipe(up=False); time.sleep(2)
    find(text="Sıradaki durak · 1/2", timeout=40); find(text="Galata Tower"); shot("today")
    tap(desc="Gittim"); find(text="Sıradaki durak · 2/2"); find(text="Hagia Sophia"); find(text="Geri al: Galata Tower"); shot("today-next")
    tap(desc="Gittim"); find(text="Bugünün durakları bitti"); find(text="Karaköy Güllüoğlu", contains=True); shot("today-done")
    tap(desc="Hagia Sophia için Gittim işaretini geri al"); find(text="Sıradaki durak · 2/2"); shot("today-undo")
    # The mark shows on the trip's plan too, and stays there after the app restarts.
    adb("shell", "am", "force-stop", PKG); time.sleep(1); adb("shell", "monkey", "-p", PKG, "-c", "android.intent.category.LAUNCHER", "1"); time.sleep(4)
    find(text="Sıradaki durak · 2/2", timeout=40); tap(desc="Bugünkü gezi planını aç"); find(desc="Gidildi"); shot("today-plan")
    back_to_tabs()
    nearby()
    reminders()
    google_import()
    # Dark theme: the same main screens, for a look at the colours (screenshots only).
    adb("shell", "cmd", "uimode", "night", "yes"); time.sleep(3)
    back_to_tabs(); tab("Ana sayfa"); time.sleep(2); shot("dark-home")
    tab("Yerler"); time.sleep(10); shot("dark-places")
    tab("Geziler"); time.sleep(2); shot("dark-trips"); tap(text="Istanbul weekend"); time.sleep(3); shot("dark-trip")
    adb("shell", "cmd", "uimode", "night", "no")
    print("E2E PASSED", flush=True)

try:
    if not SIMPLE: main()
    else:
        if PART != "rest": simple_main()
        if PART != "map": simple_rest()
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
