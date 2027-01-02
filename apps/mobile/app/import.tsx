import { useState } from "react";
import { Linking, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { radius } from "@tripos/design-system";
import { PlaceSearch } from "../components/place-search";
import { Button, Card, CategoryIcon, EmptyState, LoadingState, Notice, Option, Screen, SectionHead, Sheet, T, usePalette } from "../components/ui";
import type { ImportedPlace } from "../lib/api";
import { fileImport } from "../modules/file-import/src";
import { answer, canImport, choosePlaces, forgetImport, importCounts, loadExport, startImport, useImport, useImportTrouble, withoutPosition, type ImportItem, type ImportState } from "../lib/google-import";
import { simpleHome } from "../lib/features";
import { useCurrentMap, useSharedMaps } from "../lib/shared-maps";
import { useSession } from "../lib/supabase";

const TAKEOUT = "https://takeout.google.com/";
/** Cards drawn at once on the review list; a long import could leave hundreds. */
const PAGE = 20;

function Bar({ done, total }: { done: number; total: number }) {
  const c = usePalette();
  return (
    <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: total, now: done }} style={{ height: 8, borderRadius: radius.full, backgroundColor: c.surfaceMuted, overflow: "hidden" }}>
      <View style={{ height: 8, width: `${total ? Math.round((done / total) * 100) : 0}%`, borderRadius: radius.full, backgroundColor: c.accent }} />
    </View>
  );
}

function Choose({ problem }: { problem: string | null }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(problem);
  const pick = async () => {
    setBusy(true); setError(null);
    try {
      const uri = await fileImport?.pick();
      if (uri) setError(await loadExport(uri));
    } catch { setError("Dosya seçici açılamadı. Dosyayı TripOS’a paylaşarak da gönderebilirsin."); } finally { setBusy(false); }
  };
  return (
    <>
      <T tone="muted">Google Haritalar’da kaydettiğin yerler listeleri ve notlarıyla birlikte TripOS’a gelir.</T>
      <Card style={{ gap: 12 }}>
        <T weight="semibold">1. Listelerini Google’dan indir</T>
        <T tone="muted">Açılan sayfada önce “Tümünün seçimini kaldır”a dokun, sonra yalnızca “Kaydedilenler”i (Saved) seçip dışa aktar. Google dosyayı e-postana gönderir.</T>
        <Button label="Google sayfasını aç" icon="external-link" variant="secondary" onPress={() => { void Linking.openURL(TAKEOUT); }} />
      </Card>
      <Card style={{ gap: 12 }}>
        <T weight="semibold">2. İndirdiğin dosyayı seç</T>
        <T tone="muted">ZIP dosyasını açmana gerek yok.</T>
        <Button label={busy ? "Okunuyor…" : "Dosyayı seç"} icon="file-plus" disabled={busy} onPress={() => { void pick(); }} />
      </Card>
      {error && <Notice icon="alert-circle">{error}</Notice>}
    </>
  );
}

function Lists({ s, user }: { s: ImportState; user: string }) {
  const n = s.items.filter((i) => !i.off).length;
  // Off unless ticked: a whole Google list is often private.
  const map = useCurrentMap(useSharedMaps(simpleHome).data?.items);
  const [onMap, setOnMap] = useState(false);
  return (
    <>
      <T tone="muted">Her liste aynı adla bir koleksiyon olur. Yerleri tek tek seçmek için “Seç”e dokun.</T>
      {/* A list picked by hand opens when tapped, so a stray tap can't clear the choice. */}
      <View style={{ gap: 8 }}>
        {s.lists.map((l, index) => {
          const all = s.items.filter((i) => i.list === index);
          const on = all.filter((i) => !i.off).length;
          const open = () => router.push({ pathname: "/import-list", params: { list: String(index) } });
          const part = on > 0 && on < all.length;
          return (
            <View key={`${index}-${l.title}`} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Option title={l.title} detail={part ? `${all.length} yerden ${on} tanesi` : `${all.length} yer`} selected={on > 0} onPress={part ? open : () => choosePlaces(all, !on)} />
              </View>
              <Button label="Seç" accessibilityLabel={`${l.title} listesinden yer seç`} size="sm" variant="secondary" onPress={open} />
            </View>
          );
        })}
      </View>
      {!!s.empty.length && <T size="label" tone="muted">{s.empty.length === 1 ? `“${s.empty[0]}” listesi boş, alınmayacak.` : `${s.empty.length} boş liste alınmayacak.`}</T>}
      {s.notPlaces > 0 && <T size="label" tone="muted">{`Haritada yer olmayan ${s.notPlaces} kayıt alınmayacak.`}</T>}
      {map && <Option title={`“${map.title}” haritasına da ekle`} detail="İşaretlersen haritadaki kişi de bu yerleri görür" selected={onMap} onPress={() => setOnMap(!onMap)} />}
      <Button label={n ? `${n} yeri aktar` : "Yer seç"} size="lg" block disabled={!n} onPress={() => startImport(user, onMap && map ? map.id : null)} />
      <Button label="Başka dosya seç" variant="ghost" block onPress={forgetImport} />
    </>
  );
}

const where = (p: ImportedPlace) => p.address ?? [p.city, p.country].filter(Boolean).join(", ");

function Review({ s }: { s: ImportState }) {
  const [searching, setSearching] = useState<ImportItem | null>(null);
  const [shown, setShown] = useState(PAGE);
  const check = s.items.filter((i) => i.status === "check" && i.options?.length);
  const none = s.items.filter((i) => i.status === "none");
  const one = (i: ImportItem, p: ImportedPlace | null) => answer(new Map([[i, p]]));
  const listName = (i: ImportItem) => s.lists[i.list]?.title ?? "";
  if (!check.length && !none.length) return null;
  return (
    <>
      {!!check.length && (
        <View style={{ gap: 12 }}>
          <SectionHead title={`Doğru yer mi? · ${check.length}`} />
          <T size="label" tone="muted">Adı uyan bir yer bulundu ama emin olunamadı. Doğru olana dokun.</T>
          {check.length > 1 && <Button label={`İlk önerilerin hepsini kaydet (${check.length})`} variant="secondary" block onPress={() => answer(new Map(check.map((i) => [i, i.options![0]!])))} />}
          {check.slice(0, shown).map((i) => (
            <Card key={`${i.list}-${i.from.key}`} style={{ gap: 10 }}>
              <View>
                <T weight="semibold" lines={2}>{i.from.name}</T>
                <T size="label" tone="muted" lines={1}>{listName(i)}</T>
              </View>
              {i.options!.map((o) => <Option key={o.providerPlaceId} title={o.name} detail={where(o)} leading={<CategoryIcon category={o.category} />} onPress={() => one(i, o)} />)}
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                <Button label="Hiçbiri, ara" accessibilityLabel={`${i.from.name} için ara`} icon="search" size="sm" variant="secondary" onPress={() => setSearching(i)} />
                <Button label="Alma" accessibilityLabel={`${i.from.name} alma`} size="sm" variant="ghost" onPress={() => one(i, null)} />
              </View>
            </Card>
          ))}
        </View>
      )}
      {!!none.length && (
        <View style={{ gap: 12 }}>
          <SectionHead title={`Haritada bulunamadı · ${none.length}`} />
          <T size="label" tone="muted">Konumsuz kaydedilen yer listende görünür ve Google Haritalar’da adıyla açılır. Haritada ve yakınındakilerde çıkmaz.</T>
          <Button label={`Hepsini konumsuz kaydet (${none.length})`} variant="secondary" block onPress={() => answer(new Map(none.map((i) => [i, withoutPosition(i.from)])))} />
          {none.slice(0, shown).map((i) => (
            <Card key={`${i.list}-${i.from.key}`} style={{ gap: 10 }}>
              <View>
                <T weight="semibold" lines={2}>{i.from.name}</T>
                <T size="label" tone="muted" lines={1}>{listName(i)}</T>
              </View>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                <Button label="Ara" accessibilityLabel={`${i.from.name} için ara`} icon="search" size="sm" variant="secondary" onPress={() => setSearching(i)} />
                <Button label="Konumsuz kaydet" accessibilityLabel={`${i.from.name} konumsuz kaydet`} size="sm" variant="secondary" onPress={() => one(i, withoutPosition(i.from))} />
                <Button label="Alma" accessibilityLabel={`${i.from.name} alma`} size="sm" variant="ghost" onPress={() => one(i, null)} />
              </View>
            </Card>
          ))}
        </View>
      )}
      {Math.max(check.length, none.length) > shown && <Button label="Daha fazla göster" variant="ghost" block onPress={() => setShown(shown + PAGE)} />}
      {searching && (
        <Sheet title={searching.from.name} onClose={() => setSearching(null)}>
          {!!searching.from.url && <Button label="Google Haritalar’da bak" icon="external-link" size="sm" variant="ghost" onPress={() => { void Linking.openURL(searching.from.url!); }} />}
          <PlaceSearch initial={searching.from.name} onPick={(m) => { one(searching, m); setSearching(null); }} />
        </Sheet>
      )}
    </>
  );
}

function Running({ s }: { s: ImportState }) {
  const trouble = useImportTrouble();
  const [leaving, setLeaving] = useState(false);
  const n = importCounts(s);
  const busy = n.wait > 0;
  const left = n.check + n.none;
  return (
    <>
      <Card style={{ gap: 12 }}>
        <Bar done={n.total - n.wait} total={n.total} />
        <T weight="semibold">{busy ? `${n.total - n.wait}/${n.total} yere bakıldı` : left ? `${n.saved + n.had} yer kitaplığında, ${left} yer seni bekliyor` : `${n.saved + n.had} yer kitaplığında`}</T>
        {n.had > 0 && <T size="label" tone="muted">{`${n.had} tanesi zaten kayıtlıydı, ikinci kez eklenmedi.`}</T>}
        {busy && <T size="label" tone="muted">TripOS’u kapatırsan durur, açınca kaldığı yerden sürer.</T>}
      </Card>
      {busy && trouble && <Notice icon="wifi-off">{`${trouble} Kendiliğinden yeniden denenecek.`}</Notice>}
      {!busy && !left && <Button label="Yerlerime git" size="lg" block onPress={() => { forgetImport(); router.replace("/places"); }} />}
      <Review s={s} />
      {(busy || left > 0) && <Button label={busy ? "Aktarmayı durdur" : "Kalanları bırak, bitir"} variant="ghost" block onPress={() => setLeaving(true)} />}
      {leaving && (
        <Sheet title={busy ? "Aktarma durdurulsun mu?" : "Kalanlar bırakılsın mı?"} onClose={() => setLeaving(false)}>
          <T tone="muted">{`Kaydedilenler kitaplığında kalır. Kalan ${n.wait + left} yer alınmaz. Dosyayı yeniden seçersen baştan bakılır, kayıtlı olanlar ikinci kez eklenmez.`}</T>
          <Button label={busy ? "Durdur" : "Bitir"} size="lg" block onPress={() => { setLeaving(false); forgetImport(); router.replace("/places"); }} />
        </Sheet>
      )}
    </>
  );
}

/** Google Haritalar'dan aktar: choose the exported file, choose lists, watch it work, look at what it wasn't sure of. */
export default function ImportScreen() {
  const session = useSession();
  const s = useImport();
  const { problem } = useLocalSearchParams<{ problem?: string }>();
  const title = s?.phase === "choose" ? "Hangi listeler gelsin?" : s ? (s.items.some((i) => i.status === "wait") ? "Yerlerin aktarılıyor" : "Aktarma bitti") : "Google Haritalar’dan aktar";
  if (!canImport) return <Screen back title="Google Haritalar’dan aktar"><EmptyState icon="smartphone" title="Android uygulamasında var" body="Bu özellik şimdilik Android telefonda çalışıyor." /></Screen>;
  if (session === undefined) return <Screen back><LoadingState /></Screen>;
  if (!session)
    return (
      <Screen back title={title}>
        <EmptyState icon="lock" title="Aktarmak için giriş yap" body={s ? "Seçtiğin dosya telefonunda bekliyor." : "Yerlerin hesabına kaydedilir."}>
          <Button label="Giriş yap" onPress={() => router.push("/profile")} />
        </EmptyState>
      </Screen>
    );
  return (
    <Screen back title={title}>
      {s && problem ? <Notice icon="alert-circle">{problem}</Notice> : null}
      {!s ? <Choose problem={problem ?? null} /> : s.phase === "choose" ? <Lists s={s} user={session.user.id} /> : <Running s={s} />}
    </Screen>
  );
}
