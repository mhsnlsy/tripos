import { router } from "expo-router";
import { canImport, importCounts, useImport } from "../lib/google-import";
import { IconTile, List, Row } from "./ui";

/** The way in from Profil and Yerler, which also shows how far an import is. */
export function ImportRow() {
  const s = useImport();
  if (!canImport) return null;
  const n = s?.phase === "run" ? importCounts(s) : null;
  const left = n ? n.check + n.none : 0;
  const detail = n ? (n.wait ? `Aktarılıyor · ${n.total - n.wait}/${n.total}` : left ? `${left} yer seni bekliyor` : "Bitti") : s ? "Seçimin bekliyor" : "Kayıtlı yerlerini listeleriyle getir";
  return <List><Row title="Google Haritalar’dan aktar" detail={detail} last leading={<IconTile icon="download" />} onPress={() => router.push("/import")} /></List>;
}
