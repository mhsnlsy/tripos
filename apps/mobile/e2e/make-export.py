"""Writes a made-up Google Takeout ZIP (no real person's places) and one list on its own. Usage: make-export.py <zip> <csv>"""
import csv, io, sys, zipfile
from urllib.parse import quote_plus

HEAD = ["Title", "Note", "URL", "Tags", "Comment"]
def link(name, n, cell="0x14cab9e7a7777c43"): return f"https://www.google.com/maps/place/{quote_plus(name)}/data=!4m2!3m1!1s{cell}:0x{n:x}"
def sheet(rows, head=HEAD, intro=None):
    out = io.StringIO()
    w = csv.writer(out, lineterminator="\n")
    if intro: out.write(intro + "\n\n")
    w.writerow(head)
    for r in rows: w.writerow(r)
    return out.getvalue()

KYOTO = "0x600108d385dcfb07"
files = {
    "Takeout/Kaydedilenler/Gitmek istediklerim.csv": sheet([
        ["Karaköy Güllüoğlu - Nadir Güllü", "fıstıklı, az şerbetli", link("Karaköy Güllüoğlu", 1), "", ""],
        ["Şubeli Köfteci", "", link("Şubeli Köfteci", 2), "", ""],
        ["Bilinmeyen Çay Bahçesi", "gün batımında, \"üst kat\"", link("Bilinmeyen Çay Bahçesi", 3), "", ""],
        ["Bilinmeyen Sahaf", "", link("Bilinmeyen Sahaf", 4), "", ""],
    ], ["Başlık", "Not", "URL", "Etiketler", "Yorum"]),
    "Takeout/Kaydedilenler/Kyoto 京都.csv": sheet([
        ["清水寺", "sabah erken git", link("清水寺", 11, KYOTO), "🏯", ""],
        ["錦市場", "", link("錦市場", 12, KYOTO), "", "tuna\nikinci satır"],
    ], intro="Bahar gezisi"),
    "Takeout/Kaydedilenler/Boş liste.csv": sheet([["", "", "", "", ""]]),
    "Takeout/Kaydedilenler/Uzun liste.csv": sheet([[f"Örnek Yer {n:03d}", "", link(f"Örnek Yer {n:03d}", 1000 + n, f"0x14cab9e7a77{n:05x}"), "", ""] for n in range(1, 301)]
        + [["Bir yazı", "", "https://example.com/yazi", "", ""]]),
    "Takeout/archive_browser.html": "<html></html>",
}
with zipfile.ZipFile(sys.argv[1], "w", zipfile.ZIP_DEFLATED) as z:
    for name, text in files.items(): z.writestr(name, text)
open(sys.argv[2], "w", encoding="utf-8").write(files["Takeout/Kaydedilenler/Gitmek istediklerim.csv"])
