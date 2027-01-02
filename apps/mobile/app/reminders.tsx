import { useCallback, useEffect, useState } from "react";
import { AppState, Linking, Switch, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { reminders } from "../modules/reminders/src";
import { Button, Card, EmptyState, LoadingState, Notice, Screen, Sheet, SignedIn, T, toast, usePalette } from "../components/ui";
import { api, type Place } from "../lib/api";
import { simpleHome } from "../lib/features";
import { plural } from "../lib/format";
import { usePeople } from "../lib/people";
import { askFor, canRemind, setReminders, syncReminders, useReminderSettings, type Refusal } from "../lib/reminders";
import { useVisits } from "../lib/visits";

type Kind = "near" | "weekend";
const refused: Record<Refusal, string> = {
  notifications: "Bildirim izni kapalı. Ayarlardan TripOS bildirimlerini açarsan hatırlatabilirim.",
  location: "Konum izni verilmedi. İzin olmadan hangi yerlerin yakınında olduğunu bilemem.",
  always: "Bunun için konum izninde “Her zaman izin ver” ve “Kesin konum” seçili olmalı. Ayarlardan değiştirebilirsin.",
};

function Row({ title, body, on, busy, onChange, onTry }: { title: string; body: string; on: boolean; busy: boolean; onChange: (v: boolean) => void; onTry: () => void }) {
  const c = usePalette();
  return (
    <Card>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <T size="title" weight="semibold" style={{ flex: 1 }}>{title}</T>
        <Switch value={on} disabled={busy} onValueChange={onChange} accessibilityLabel={title} trackColor={{ true: c.accent, false: c.borderStrong }} thumbColor="#FFFFFF" />
      </View>
      <T tone="muted">{body}</T>
      {on && <Button label="Örnek bildirim gönder" accessibilityLabel={`${title}: örnek bildirim gönder`} icon="bell" size="sm" variant="secondary" disabled={busy} onPress={onTry} />}
    </Card>
  );
}

/** The two reminders, each with its own switch. Permissions are asked for only when one is turned on. */
function Reminders() {
  const s = useReminderSettings();
  const visits = useVisits();
  const people = usePeople();
  const q = useQuery({ queryKey: ["places"], queryFn: () => api<{ items: Place[] }>("/places") });
  const [explain, setExplain] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Refusal | null>(null);
  const [status, setStatus] = useState(() => reminders?.status() ?? null);
  const look = useCallback(() => setStatus(reminders?.status() ?? null), []);
  // Permissions can change in the phone's settings while this page waits behind it.
  useEffect(() => { const sub = AppState.addEventListener("change", (st) => { if (st === "active") { look(); setProblem(null); } }); return () => sub.remove(); }, [look]);
  if (!canRemind) return <Screen back title="Hatırlatmalar"><EmptyState icon="bell-off" title="Bu telefonda henüz yok" body="Hatırlatmalar şimdilik sadece Android uygulamasında çalışıyor." /></Screen>;
  if (q.isPending) return <Screen back title="Hatırlatmalar"><LoadingState /></Screen>;

  const turnOn = async (kind: Kind) => {
    setExplain(false); setBusy(true); setProblem(null);
    try {
      const no = await askFor(kind);
      if (no) { setProblem(no); return; }
      setReminders({ [kind]: true, asked: true });
      if (q.data) await syncReminders(q.data.items, visits, people.places, true);
    } catch { toast("Açılamadı, yeniden dene"); } finally { setBusy(false); look(); }
  };
  const turnOff = (kind: Kind) => {
    setReminders({ [kind]: false }); setProblem(null);
    // Told directly as well, so it stops at once even when the places can't be loaded.
    void reminders?.sync(JSON.stringify({ [kind]: false })).catch(() => undefined);
  };
  const tryOut = async (kind: Kind) => {
    const shown = await (kind === "near" ? reminders!.tryNear() : reminders!.tryWeekend()).catch(() => false);
    look();
    if (!shown) toast(reminders!.status().canNotify ? "Yakınında uygun kayıtlı yer yok" : "Bildirim izni kapalı");
  };
  const lost: Refusal | null = !status ? null : (s.near || s.weekend) && !status.canNotify ? "notifications" : s.near && !status.canWatch ? "always" : null;
  const shownProblem = problem ?? lost;
  return (
    <Screen back title="Hatırlatmalar">
      <T tone="muted" style={{ marginTop: -8 }}>Kaydedip unuttuğun yerleri doğru anda karşına çıkarır.</T>
      {shownProblem && (
        <View style={{ gap: 8 }}>
          <Notice icon="alert-circle">{refused[shownProblem]}</Notice>
          <Button label="Ayarları aç" icon="settings" size="sm" variant="secondary" onPress={() => { void Linking.openSettings(); }} />
        </View>
      )}
      <Row title="Yakınından geçince" on={s.near} busy={busy} onChange={(v) => (v ? setExplain(true) : turnOff("near"))} onTry={() => { void tryOut("near"); }}
        body="Kayıtlı bir yerin yakınında birkaç dakika kalırsan haber verir. Günde en çok bir kez, 09.00 ile 21.00 arasında. Gittiğin yerleri söylemez." />
      {(!simpleHome || s.weekend) && <Row title="Cuma önerisi" on={s.weekend} busy={busy} onChange={(v) => (v ? void turnOn("weekend") : turnOff("weekend"))} onTry={() => { void tryOut("weekend"); }}
        body="Cuma akşamüstü, hafta sonu için kayıtlı yerlerinden birini önerir. Yağmur bekleniyorsa kapalı bir yer seçer." />}
      {!!status?.muted && (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <T size="label" tone="muted" style={{ flex: 1 }}>{plural(status.muted, "yer")} için hatırlatmayı kapattın.</T>
          <Button label="Yeniden aç" size="sm" variant="ghost" onPress={() => { void reminders!.unmuteAll().then(look); }} />
        </View>
      )}
      <T size="label" tone="muted">Yakınlığı telefonun hesaplar. Konumun TripOS’a gönderilmez, nerede olduğunun kaydı tutulmaz.</T>
      {(!simpleHome || s.weekend) && <T size="caption" tone="faint">Hava tahmini: MET Norway (CC BY 4.0)</T>}
      {explain && (
        <Sheet title="Uygulama kapalıyken konum" onClose={() => setExplain(false)}>
          <T>TripOS, kayıtlı bir yerin yakınından geçtiğinde haber verebilmek için konum verini uygulama kapalıyken ya da kullanılmıyorken de kullanır.</T>
          <T tone="muted">Konumun telefonunda kalır, TripOS’a gönderilmez. Sırayla bildirim ve konum izni istenecek. Açılan ayar ekranında “Her zaman izin ver”i seç.</T>
          <Button label="Devam" size="lg" block onPress={() => { void turnOn("near"); }} />
          <Button label="Vazgeç" variant="ghost" onPress={() => setExplain(false)} />
        </Sheet>
      )}
    </Screen>
  );
}
export default function Page() { return <SignedIn title="Hatırlatmalar"><Reminders /></SignedIn>; }
