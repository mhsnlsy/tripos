import { useEffect, useState } from "react";
import { Linking, Pressable, ScrollView, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { radius } from "@tripos/design-system";
import { PlaceMap } from "../../components/place-map";
import { PlaceSearch } from "../../components/place-search";
import { ShareButton, ShareSheet } from "../../components/share-sheet";
import { TripForm, type TripInput } from "../../components/trip-form";
import { IdeasPicker, TravelTipsCard } from "../../components/trip-ideas";
import {
  Button, Card, CategoryIcon, Chip, EmptyState, ErrorNote, ErrorState, Field, IconButton, IconTile, LoadingState, Option, Screen, Segmented, Sheet, SignedIn, T, TextField, usePalette,
  fill, useGradients,
} from "../../components/ui";
import { api, type Place, type PlaceMatch, type TripDetail, type TripIdea } from "../../lib/api";
import { categoryLabel, dateParts, dateRange, mapsRouteUrl, plural, tripTiming } from "../../lib/format";
import { legHint, describeDays, type DayKind } from "../../lib/plan";
import { adoptVisits, setVisited, useVisits } from "../../lib/visits";
import { useMarkVisited } from "../../components/friend";
import { MAX_DAYS, arrangeDays, dateDays } from "../../lib/trip-plan";
import { bestOrder, distanceLabel, minutesLabel, pathLength } from "../../lib/route";

const LENGTHS: [number | null, string][] = [[null, "Süre yok"], [30, "30 dk"], [60, "1 sa"], [90, "1 sa 30 dk"], [120, "2 sa"], [180, "3 sa"]];
const isTime = (v: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
/** Reads "930", "9:30" or "09.30" as 09:30. */
function normaliseTime(v: string): string {
  const m = /^(\d{1,2})[:.]?(\d{2})$/.exec(v.trim());
  return m ? `${m[1]!.padStart(2, "0")}:${m[2]}` : v.trim();
}

type Item = TripDetail["days"][number]["places"][number];
type SheetState = "add" | "search" | "ideas" | "days" | "edit" | "delete" | "share" | { note: Item } | { plan: Item } | { menu: Item } | null;

const short = (s: string) => (s.length > 18 ? `${s.slice(0, 17)}…` : s);

function TripView({ id }: { id: string }) {
  const pal = usePalette();
  const grad = useGradients();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["trip", id], queryFn: () => api<TripDetail>(`/trips/${id}`) });
  const visits = useVisits();
  const mark = useMarkVisited();
  useEffect(() => { if (q.data) adoptVisits(q.data.days.flatMap((d) => d.places)); }, [q.data]);
  const saved = useQuery({ queryKey: ["places"], queryFn: () => api<{ items: Place[] }>("/places") });
  const [dayIndex, setDayIndex] = useState(0);
  const [sheet, setSheet] = useState<SheetState>(null);
  const [note, setNote] = useState("");
  const [filter, setFilter] = useState("");
  const [view, setView] = useState<"plan" | "map">("plan");
  const [focus, setFocus] = useState<string | null>(null);
  const [start, setStart] = useState("");
  const [length, setLength] = useState<number | null>(null);
  const [moveTo, setMoveTo] = useState<string | null>(null);
  const [dayCount, setDayCount] = useState(1);
  const [ideasCity, setIdeasCity] = useState<string | null>(null);
  const close = () => setSheet(null);
  const act = useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSuccess: () => {
      setSheet(null);
      for (const k of ["trip", "trips", "places", "collections", "collection", "home"]) void qc.invalidateQueries({ queryKey: [k] });
    },
  });
  if (q.isPending) return <Screen back="Geziler"><LoadingState /></Screen>;
  if (q.error) return <Screen back="Geziler"><ErrorState error={q.error} onRetry={() => void q.refetch()} /></Screen>;
  const t = q.data;
  const day = t.days[Math.min(dayIndex, t.days.length - 1)];
  const open = (s: SheetState) => { act.reset(); setFilter(""); setSheet(s); };
  const item = (i: Item, action: string, value?: string) => act.mutate(() => api(`/trip-items/${i.itemId}`, "PATCH", { action, note: value ?? null }));
  const addSaved = (placeId: string) => act.mutate(() => api(`/trip-days/${day!.id}/places`, "POST", { placeId }));
  const addFound = (m: PlaceMatch) => act.mutate(async () => {
    const r = await api<{ placeId: string }>("/places", "POST", { place: m });
    await api(`/trip-days/${day!.id}/places`, "POST", { placeId: r.placeId });
  });
  const allStops = t.days.flatMap((d) => d.places);
  const place = t.destination?.trim() || null;
  const addIdeas = (ideas: TripIdea[], cityDays: number | null) => act.mutate(async () => {
    const wasEmpty = allStops.length === 0;
    for (const i of ideas) {
      const r = await api<{ placeId: string }>("/places", "POST", { place: i.match });
      await api(`/trip-days/${day!.id}/places`, "POST", { placeId: r.placeId });
    }
    const n = Math.min(MAX_DAYS, dateDays(t) ?? (wasEmpty ? Math.max(t.days.length, cityDays ?? Math.ceil(ideas.length / 3)) : t.days.length));
    // Spread what was added over the whole trip, so it never piles up on the day that happened to be open.
    if (ideas.length && n > 1 && (!wasEmpty || ideas.length > 1)) await arrangeDays(id, n);
  });
  const tripDays = dateDays(t);
  const spreadDays = Math.min(MAX_DAYS, tripDays ?? t.days.length);
  const openDays = () => { setDayCount(Math.max(1, Math.min(MAX_DAYS, tripDays ?? Math.max(t.days.length, Math.ceil(allStops.length / 3))))); open("days"); };
  const kinds = describeDays(t.days.map((d) => d.places));
  const kindOf = (i: number) => kinds[i];
  const kindLabel = (k: DayKind | undefined) => !k ? null
    : k.kind === "travel" ? (k.from && k.to ? `${k.from} → ${k.to}` : "Yolculuk günü")
    : k.kind === "free" ? (k.base ? `${k.base}: serbest` : "Serbest gün")
    : k.kind === "daytrip" ? (k.base ? `${k.base} gezisi` : "Günübirlik") : k.base;
  const timing = tripTiming(t.startsOn, t.endsOn);
  const stops = day?.places ?? [];
  const dayKind = kindOf(Math.min(dayIndex, t.days.length - 1));
  const route = mapsRouteUrl(stops);
  const needle = filter.trim().toLocaleLowerCase();
  const country = qc.getQueryData<{ destination: { country: string | null } | null }>(["trip-ideas", id, null])?.destination?.country?.toLocaleLowerCase();
  const here = (p: Place) => (!!country && p.country?.toLocaleLowerCase() === country)
    || (!!place && [p.city, p.country].some((v) => !!v && place.toLocaleLowerCase().includes(v.toLocaleLowerCase())));
  const options = (saved.data?.items ?? []).filter((p) => !stops.some((x) => x.id === p.id)
    && (!needle || [p.name, p.city, p.address].some((v) => v?.toLocaleLowerCase().includes(needle))))
    .sort((a, b) => Number(here(b)) - Number(here(a)));
  const pins = stops.map((p) => ({ ...p, id: p.itemId }));
  const walk = pathLength(stops);
  const better = bestOrder(stops);
  const planStop = (p: Item) => { setStart(p.startTime ?? ""); setLength(p.minutes ?? null); setMoveTo(null); open({ plan: p }); };
  return (
    <Screen back="Geziler" title={t.title} onRefresh={() => void q.refetch()} refreshing={q.isRefetching}
      meta={[t.destination, dateRange(t.startsOn, t.endsOn), timing.state !== "undated" && timing.label].filter(Boolean).join(" · ")}
      actions={
        <>
          <ShareButton kind="trip" id={t.id} onPress={() => open("share")} />
          <IconButton bordered icon="edit-2" label="Geziyi düzenle" onPress={() => open("edit")} />
          <IconButton bordered icon="trash-2" label="Geziyi sil" onPress={() => open("delete")} />
        </>
      }>
      {!!t.notes && <T tone="muted">{t.notes}</T>}
      {allStops.length === 0 && place && (
        <Card>
          <T size="title" weight="semibold">{place} için gezilecek yerler</T>
          <T size="label" tone="muted">İstediklerini işaretle. Onları günlere dağıtır, her günü kısa bir yürüyüş sırasına koyarım.</T>
          <IdeasPicker tripId={id} destination={place} busy={act.isPending} onAdd={addIdeas} action="planla" />
          <ErrorNote error={act.error} />
        </Card>
      )}
      {allStops.length === 0 && !place && (
        <EmptyState icon="map-pin" title="Nereye gidiyorsun?" body="Geziye bir şehir ya da ülke ekle, gezilecek yerler önereyim ve günleri planlayayım.">
          <Button label="Gidilecek yeri ekle" icon="edit-2" onPress={() => open("edit")} />
        </EmptyState>
      )}
      {allStops.length > 1 && (
        <View style={{ flexDirection: "row", gap: 8 }}>
          <View style={{ flex: 1 }}><Button label="Günlerimi planla" icon="calendar" variant="secondary" block disabled={act.isPending} onPress={openDays} /></View>
        </View>
      )}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} accessibilityRole="tablist">
        {t.days.map((d, i) => {
          const parts = d.date ? dateParts(d.date) : null;
          const on = d.id === day?.id;
          return (
            <Pressable key={d.id} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => { setDayIndex(i); setFocus(null); }}
              style={{ paddingVertical: 8, paddingHorizontal: 14, borderRadius: radius.md, borderWidth: 1, borderColor: on ? "transparent" : pal.border, backgroundColor: on ? pal.accent : pal.surface, ...fill(on ? grad.accent : grad.surface) }}>
              <T size="label" weight="semibold" style={{ color: on ? "#FFFFFF" : pal.text }}>{d.number}. gün</T>
              <T size="caption" style={{ color: on ? "rgba(255,255,255,0.85)" : pal.textMuted }}>{parts ? `${parts.weekday} ${parts.day} ${parts.month.toLowerCase()}` : plural(d.places.length, "durak")}</T>
              {!!kindLabel(kindOf(i)) && <T size="caption" style={{ color: on ? "rgba(255,255,255,0.85)" : pal.textMuted }}>{short(kindLabel(kindOf(i))!)}</T>}
            </Pressable>
          );
        })}
        <Pressable accessibilityRole="button" accessibilityLabel="Gün ekle" disabled={act.isPending} onPress={() => act.mutate(() => api(`/trips/${id}/days`, "POST"))}
          style={{ width: 48, borderRadius: radius.md, borderWidth: 1, borderStyle: "dashed", borderColor: pal.borderStrong, alignItems: "center", justifyContent: "center" }}>
          <Feather name="plus" size={16} color={pal.textMuted} />
        </Pressable>
      </ScrollView>
      {day && (
        <>
          <View style={{ gap: 8 }}>
            <T size="title" weight="semibold">{day.number}. gün <T size="label" tone="muted">{plural(stops.length, "durak")}{walk > 0 ? ` · ${distanceLabel(walk)}` : ""}</T></T>
            {dayKind && dayKind.kind !== "travel" && dayKind.base && stops.length > 0 && (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Feather name={dayKind.kind === "daytrip" ? "sunrise" : "home"} size={13} color={pal.textMuted} />
                <T size="label" tone="muted">{dayKind.kind === "daytrip" ? `${dayKind.from ?? "kaldığın yer"} çıkışlı günübirlik gezi` : `Konaklama: ${dayKind.base}`}</T>
              </View>
            )}
            <View style={{ flexDirection: "row", gap: 8 }}>
              {route && <View style={{ flex: 1 }}><Button label="Yol tarifi" icon="navigation" size="sm" variant="secondary" block onPress={() => { void Linking.openURL(route); }} /></View>}
              <View style={{ flex: 1 }}><Button label="Durak ekle" icon="plus" size="sm" block onPress={() => open("add")} /></View>
            </View>
          </View>
          {!sheet && <ErrorNote error={act.error} />}
          {better && view === "plan" && (
            <Card>
              <T size="label">Başka bir sırayla kuş uçuşu mesafe {distanceLabel(walk)} yerine {distanceLabel(pathLength(better))} olur.</T>
              <Button label="En iyi sırayı kullan" icon="shuffle" size="sm" variant="secondary" disabled={act.isPending}
                onPress={() => act.mutate(() => api(`/trip-days/${day.id}/order`, "PUT", { itemIds: better.map((x) => x.itemId) }))} />
            </Card>
          )}
          {stops.length > 0 && <Segmented value={view} onChange={setView} options={[["plan", "Plan"], ["map", "Harita"]]} />}
          {!stops.length ? (
            allStops.length === 0 ? null : dayKind?.kind === "travel" ? (
              <EmptyState icon="truck" title={dayKind.from && dayKind.to ? `Yolculuk günü: ${dayKind.from} → ${dayKind.to}` : "Yolculuk günü"}
                body="Bu gün yolculuk için hafif tutuldu. Aşağıdaki Ulaşım kartında nasıl gidileceği var. Yolda bir yer görmek istersen durak ekle." />
            ) : (
              <EmptyState icon="sun" title={dayKind?.base ? `${dayKind.base}: serbest gün` : `${day.number}. gün için plan yok`}
                body={dayKind?.base ? `Dinlen, dolaş ya da ${dayKind.base} için birkaç yer daha ekle.` : "Durak ekle ya da yerlerini her güne dağıtmak için Günlerimi planla’yı kullan."}>
                {place && <Button label={dayKind?.base ? `${dayKind.base} için öneriler` : "Öneriler"} icon="star" variant="secondary" onPress={() => { setIdeasCity(dayKind?.base ?? null); open("ideas"); }} />}
              </EmptyState>
            )
          ) : view === "map" ? (
            <PlaceMap places={pins} numbered height={460} focus={focus} onSelect={(iid) => { setFocus(iid); setView("plan"); }} />
          ) : (
            stops.map((p, i) => {
              const hint = i > 0 ? legHint(stops[i - 1]!, p) : null;
              return (
              <View key={p.itemId} style={{ gap: 6 }}>
              {hint && (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 6 }}>
                  <Feather name={hint.icon} size={13} color={pal.textMuted} />
                  <T size="caption" tone="muted" style={{ flex: 1 }}>{hint.text}</T>
                </View>
              )}
              <View style={{ flexDirection: "row", gap: 10 }}>
                <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: pal.accent, alignItems: "center", justifyContent: "center", marginTop: 12, ...fill(grad.accent) }}
                  accessibilityLabel={visits[p.itemId] || p.visitedAt ? "Gidildi" : undefined}>
                  {visits[p.itemId] || p.visitedAt
                    ? <Feather name="check" size={14} color={pal.onAccent} />
                    : <T size="label" weight="semibold" style={{ color: pal.onAccent }}>{i + 1}</T>}
                </View>
                <Card focused={focus === p.itemId} style={{ flex: 1 }} onPress={() => open({ menu: p })} accessibilityLabel={`${p.name} seçenekleri`}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <CategoryIcon category={p.category} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      {!!(p.startTime || p.minutes) && (
                        <T size="label" weight="semibold" style={{ color: pal.accent }}>
                          {[p.startTime, p.minutes ? minutesLabel(p.minutes) : null].filter(Boolean).join(" · ")}
                        </T>
                      )}
                      <T weight="semibold">{p.name}</T>
                      <T size="label" tone="muted" lines={2}>{categoryLabel[p.category] ?? "Yer"}{p.address ? ` · ${p.address}` : ""}</T>
                    </View>
                  </View>
                  {!!p.note && <View style={{ backgroundColor: pal.surfaceMuted, borderRadius: 8, padding: 10, ...fill(grad.accentSoft) }}><T size="label">{p.note}</T></View>}
                </Card>
              </View>
              </View>
              );
            })
          )}
        </>
      )}
      {allStops.some((p) => p.city) && (
        <TravelTipsCard tripId={id} stamp={[...new Set(allStops.map((p) => p.city).filter(Boolean))].join("|")} />
      )}
      {sheet === "add" && (
        <Sheet title={`${day?.number}. güne ekle`} onClose={close}>
          {!!saved.data?.items.length && <TextField value={filter} onChangeText={setFilter} placeholder="Kayıtlı yerlerde ara" accessibilityLabel="Kayıtlı yerlerde ara" />}
          {saved.isPending ? <LoadingState /> : options.map((p) => (
            <Option key={p.id} title={p.name} detail={[p.city, p.address].filter(Boolean).join(" · ")} leading={<CategoryIcon category={p.category} />} disabled={act.isPending} onPress={() => addSaved(p.id)} />
          ))}
          {saved.data?.items.length === 0 && <T tone="muted">Henüz yer kaydetmedin.</T>}
          {!!saved.data?.items.length && !options.length && <T tone="muted">Aramana uyan kayıtlı yer yok.</T>}
          <Button label="Yeni bir yer ara" icon="search" variant="secondary" onPress={() => setSheet("search")} />
          {place && <Button label={`${place} için öneriler`} icon="star" variant="secondary" onPress={() => { setIdeasCity(null); setSheet("ideas"); }} />}
          <ErrorNote error={act.error ?? saved.error} />
        </Sheet>
      )}
      {sheet === "ideas" && place && (
        <Sheet title={`${place} için öneriler`} onClose={close}>
          <T size="label" tone="muted">{spreadDays > 1 ? `İşaretlediğin yerler ${spreadDays} güne şehre ve mesafeye göre dağıtılır.` : `İşaretlediğin yerler ${day?.number}. güne eklenir.`}</T>
          <IdeasPicker tripId={id} destination={place} busy={act.isPending} onAdd={addIdeas} initialCity={ideasCity} />
          <ErrorNote error={act.error} />
        </Sheet>
      )}
      {sheet === "days" && (
        <Sheet title="Günlerimi planla" onClose={close}>
          <T tone="muted">{plural(allStops.length, "durağı")} günlere dağıtırım. Birbirine yakın yerler aynı konaklama yerini paylaşır, her konaklama art arda günler alır, şehir değiştirdiğin gün yolculuğa ayrılır ve her gün kısa bir yol izler. Girdiğin saatler aynı kalır.</T>
          {!!tripDays && <T size="label" tone="muted">Gezin {plural(tripDays, "gün")} sürüyor.</T>}
          <Field label="Gün sayısı">
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {Array.from({ length: Math.min(MAX_DAYS, Math.max(14, tripDays ?? 0, t.days.length)) }, (_, k) => k + 1).map((k) => (
                <Chip key={k} label={String(k)} selected={dayCount === k} onPress={() => setDayCount(k)} />
              ))}
            </View>
          </Field>
          {t.days.length > dayCount && <T size="label" tone="muted">{dayCount}. günden sonraki günler boş kalır.</T>}
          <Button label={`${plural(dayCount, "gün")} planla`} size="lg" block busy={act.isPending} disabled={act.isPending} onPress={() => act.mutate(() => arrangeDays(id, dayCount))} />
          <ErrorNote error={act.error} />
        </Sheet>
      )}
      {sheet === "search" && <Sheet title="Yer bul" onClose={close}><PlaceSearch busy={act.isPending} onPick={addFound} /><ErrorNote error={act.error} /></Sheet>}
      {sheet === "edit" && (
        <Sheet title="Geziyi düzenle" onClose={close}>
          <TripForm action="Geziyi kaydet" busy={act.isPending} error={act.error}
            initial={{ title: t.title, destination: t.destination, startsOn: t.startsOn, endsOn: t.endsOn, notes: t.notes }}
            onSubmit={(v: TripInput) => act.mutate(() => api(`/trips/${id}`, "PUT", v))} />
        </Sheet>
      )}
      {sheet === "share" && <ShareSheet kind="trip" id={t.id} title={t.title} onClose={close} />}
      {sheet === "delete" && (
        <Sheet title={`“${t.title}” silinsin mi?`} onClose={close}>
          <T tone="muted">Gezi ve gün planları silinir. Kaydettiğin yerler kalır. Bu geri alınamaz.</T>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Button label="Geziyi sil" variant="danger" disabled={act.isPending} onPress={() => act.mutate(async () => { await api(`/trips/${id}`, "DELETE"); router.replace("/trips"); })} />
            <Button label="Vazgeç" variant="ghost" onPress={close} />
          </View>
          <ErrorNote error={act.error} />
        </Sheet>
      )}
      {sheet && typeof sheet === "object" && "menu" in sheet && (() => {
        const p = sheet.menu; const at = stops.findIndex((x) => x.itemId === p.itemId);
        return (
          <Sheet title={p.name} onClose={close}>
            <View style={{ gap: 8 }}>
              <Option title="Saat ve süre" detail={[p.startTime, p.minutes ? minutesLabel(p.minutes) : null].filter(Boolean).join(" · ") || null} leading={<IconTile icon="clock" />} onPress={() => planStop(p)} />
              <Option title={p.note ? "Notu düzenle" : "Not ekle"} detail={p.note} leading={<IconTile icon="file-text" />} onPress={() => { setNote(p.note ?? ""); open({ note: p }); }} />
              {at > 0 && <Option title="Yukarı taşı" leading={<IconTile icon="arrow-up" />} disabled={act.isPending} onPress={() => { close(); item(p, "up"); }} />}
              {at >= 0 && at < stops.length - 1 && <Option title="Aşağı taşı" leading={<IconTile icon="arrow-down" />} disabled={act.isPending} onPress={() => { close(); item(p, "down"); }} />}
              {visits[p.itemId] || p.visitedAt
                ? <Option title="Gittim işaretini kaldır" leading={<IconTile icon="rotate-ccw" />} onPress={() => { close(); setVisited(p.itemId, false, p.id); }} />
                : <Option title="Gittim" leading={<IconTile icon="check" />} onPress={() => { close(); mark(p); }} />}
              <Option title="Yerin sayfasını aç" leading={<IconTile icon="map-pin" />} onPress={() => { close(); router.push(`/place/${p.id}`); }} />
              <Option title="Bu günden çıkar" leading={<IconTile icon="x" />} disabled={act.isPending} onPress={() => { close(); item(p, "remove"); }} />
            </View>
          </Sheet>
        );
      })()}
      {sheet && typeof sheet === "object" && "plan" in sheet && (
        <Sheet title={sheet.plan.name} onClose={close}>
          <Field label="Başlangıç saati">
            <TextField value={start} onChangeText={setStart} onBlur={() => setStart(normaliseTime(start))} placeholder="09:30"
              keyboardType="numbers-and-punctuation" maxLength={5} accessibilityLabel="Başlangıç saati" />
          </Field>
          <Field label="Ne kadar">
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {LENGTHS.map(([n, label]) => <Chip key={label} label={label} selected={length === n} onPress={() => setLength(n)} />)}
            </View>
          </Field>
          {t.days.length > 1 && (
            <Field label="Gün">
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {t.days.map((d) => <Chip key={d.id} label={`${d.number}. gün`} selected={(moveTo ?? day?.id) === d.id} onPress={() => setMoveTo(d.id)} />)}
              </View>
            </Field>
          )}
          {!!start.trim() && !isTime(normaliseTime(start)) && <T size="label" tone="muted">09:30 gibi 24 saatlik bir saat yaz.</T>}
          <Button label="Kaydet" size="lg" block disabled={act.isPending || (!!start.trim() && !isTime(normaliseTime(start)))}
            onPress={() => {
              const p = sheet.plan;
              const time = start.trim() ? normaliseTime(start) : null;
              act.mutate(() => api(`/trip-items/${p.itemId}/plan`, "PATCH", { startTime: time, minutes: length, dayId: moveTo && moveTo !== day?.id ? moveTo : null }));
            }} />
          <ErrorNote error={act.error} />
        </Sheet>
      )}
      {sheet && typeof sheet === "object" && "note" in sheet && (
        <Sheet title={sheet.note.name} onClose={close}>
          <TextField multiline value={note} onChangeText={setNote} maxLength={1000} placeholder="20:00’ye rezervasyon, teras iste…" accessibilityLabel="Not" autoFocus />
          <Button label="Notu kaydet" size="lg" block disabled={act.isPending} onPress={() => item(sheet.note, "note", note)} />
          <ErrorNote error={act.error} />
        </Sheet>
      )}
    </Screen>
  );
}

export default function Page() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <SignedIn title="Gezi">{id ? <TripView id={id} /> : null}</SignedIn>;
}
