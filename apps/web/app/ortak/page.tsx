"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Link2Off, LogOut, MapPinned, Navigation, Play, Plus } from "lucide-react";
import { Logo } from "../../components/brand";
import { PlaceMap } from "../../components/place-map";
import { Button, EmptyState, LoadingState, Sheet, TextField } from "../../components/ui";
import { api, createShare, parseShared, type Analysis } from "../../lib/api";
import { directionsUrl } from "../../lib/format";
import { addFound, dropInvite, getInvite, getMap, isInviteToken, keepInvite, listMaps, returnHere, runAnalysis, type Pin, type SharedMap } from "../../lib/shared-maps";
import { supabase, useSession } from "../../lib/supabase";

const kind: Record<string, string> = {
  restaurant: "Restoran", cafe: "Kafe", bar: "Bar", hotel: "Otel", museum: "Müze", historic: "Tarihi yer", nature: "Doğa",
  neighborhood: "Semt", viewpoint: "Manzara", beach: "Plaj", attraction: "Gezilecek yer", shop: "Mağaza", other: "Yer",
};
const Wrong = ({ error }: { error: unknown }) => (error ? <p className="error" role="alert">Olmadı. İnternet bağlantını kontrol edip yeniden dene.</p> : null);

function Shell({ children }: { children: ReactNode }) {
  return <div lang="tr" style={{ display: "contents" }}><div className="public-bar"><Link href="/ortak" className="logo"><Logo /></Link></div>{children}</div>;
}

/** Signing in leaves this page; the invite waits on the device and /profile brings the person back here. */
function SignInButtons({ token }: { token: string | null }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const leave = () => { returnHere(); if (token) keepInvite(token); };
  const google = async () => {
    setBusy(true); setFailed(false);
    leave();
    const { error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${window.location.origin}/profile` } });
    if (error) { setFailed(true); setBusy(false); }
  };
  return (
    <div className="form">
      <Button size="lg" block disabled={busy} onClick={() => void google()}>Google ile {token ? "katıl" : "giriş yap"}</Button>
      <Link className="button secondary lg block" href="/profile" onClick={leave}>E-postayla giriş yap</Link>
      <Wrong error={failed} />
    </div>
  );
}

function Join({ token, onJoined, onDead }: { token: string; onJoined: (id: string) => void; onDead: () => void }) {
  const session = useSession();
  const q = useQuery({ queryKey: ["map-invite", token], queryFn: () => getInvite(token), retry: 1 });
  const meta = session?.user.user_metadata as { given_name?: string; full_name?: string } | undefined;
  const guess = (meta?.given_name || meta?.full_name || "").trim().split(/\s+/)[0] ?? "";
  const [name, setName] = useState<string | null>(null);
  const mine = (name ?? guess).slice(0, 40);
  const join = useMutation({
    mutationFn: () => api<{ id: string }>("/maps/join", "POST", { token, name: mine.trim() }),
    onSuccess: ({ id }) => { dropInvite(); onJoined(id); },
    onError: () => void q.refetch(),
  });
  const dead = q.data === null;
  useEffect(() => { if (dead) { dropInvite(); onDead(); } }, [dead, onDead]);
  if (q.isPending || session === undefined || dead) return <div className="page narrow"><LoadingState label="Yükleniyor" /></div>;
  if (q.error) return <div className="page narrow"><Wrong error={q.error} /><div><Button onClick={() => void q.refetch()}>Yeniden dene</Button></div></div>;
  return (
    <div className="page narrow">
      <header className="guide-head">
        <h1>{q.data!.from} seni “{q.data!.title}” haritasına çağırdı</h1>
        <p>Birbirinize attığınız mekân videoları tek haritada toplanır. Uygulama indirmene gerek yok.</p>
      </header>
      {session ? (
        <form className="form" onSubmit={(e) => { e.preventDefault(); if (mine.trim()) join.mutate(); }}>
          <label>Haritada görünecek adın<TextField value={mine} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Adın" autoComplete="given-name" /></label>
          <Button type="submit" size="lg" block disabled={!mine.trim() || join.isPending}>{join.isPending ? "Bir saniye…" : "Haritaya katıl"}</Button>
          <Wrong error={join.error} />
        </form>
      ) : <SignInButtons token={token} />}
      <p className="muted">{q.data!.from} yalnızca bu haritaya eklediğin yerleri görür.</p>
    </div>
  );
}

/** Paste a link or write a place: what is found is listed here and goes onto the map one tap at a time. */
function AddBox({ mapId, onAdded }: { mapId: string; onAdded: () => void }) {
  const [text, setText] = useState("");
  const [found, setFound] = useState<Analysis | null>(null);
  const [added, setAdded] = useState<ReadonlySet<string>>(new Set());
  const attempt = useRef<{ value: string; key: string } | null>(null);
  const find = useMutation({
    mutationFn: async (raw: string) => {
      // Same words, same key: a retry after a dropped answer doesn't start a second search.
      if (attempt.current?.value !== raw) attempt.current = { value: raw, key: crypto.randomUUID() };
      return runAnalysis(await createShare(parseShared(raw), attempt.current.key));
    },
    onSuccess: (a) => { setFound(a); setAdded(new Set(a.candidates.filter((c) => c.status === "confirmed").map((c) => c.id))); },
  });
  const add = useMutation({
    mutationFn: async (id: string) => { const c = found!.candidates.find((x) => x.id === id)!; await addFound(mapId, id, c.matches[0]!); return id; },
    onSuccess: (id) => { setAdded((s) => new Set(s).add(id)); onAdded(); },
  });
  const submit = (e: FormEvent) => { e.preventDefault(); if (text.trim()) { setFound(null); find.mutate(text.trim()); } };
  const places = found?.candidates.filter((c) => c.matches.length && c.status !== "rejected") ?? [];
  return (
    <section className="section">
      <form className="composer" onSubmit={submit}>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={10000} placeholder="Video linkini yapıştır ya da yerin adını ve şehrini yaz" aria-label="Video linki ya da yer adı" disabled={find.isPending} />
        <div className="composer-foot"><span className="spacer" /><Button type="submit" size="sm" disabled={!text.trim() || find.isPending}>{find.isPending ? "Aranıyor…" : "Yeri bul"}</Button></div>
      </form>
      <Wrong error={find.error ?? add.error} />
      {found && !places.length && <p className="muted">Burada bir yer bulunamadı. Yerin adını ve şehrini yazmayı dene.</p>}
      {!!places.length && (
        <ul className="guide-list">
          {places.map((c) => (
            <li key={c.id}>
              <span className="guide-name"><strong>{c.matches[0]!.name}</strong><small>{[kind[c.matches[0]!.category] ?? "Yer", c.matches[0]!.address].filter(Boolean).join(" · ")}</small></span>
              {added.has(c.id) ? <span className="pill positive"><Check size={12} aria-hidden /> Haritada</span>
                : <Button size="sm" disabled={add.isPending} onClick={() => add.mutate(c.id)} aria-label={`${c.matches[0]!.name} haritaya ekle`}><Plus size={14} /> Ekle</Button>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function PinRow({ map, p, n, on, onFocus, onChanged }: { map: SharedMap; p: Pin; n: number | undefined; on: boolean; onFocus: () => void; onChanged: () => void }) {
  const by = map.members.find((m) => m.id === p.addedBy);
  const visit = useMutation({ mutationFn: () => api(`/maps/${map.id}/places/${p.id}`, "PATCH", { visited: !p.visitedAt }), onSuccess: onChanged });
  return (
    <li id={`p-${p.id}`} className={on ? "on" : undefined}>
      <button type="button" className="guide-place" onClick={onFocus} disabled={!n}>
        <span className="guide-n" aria-hidden>{n ?? "–"}</span>
        <span className="guide-name"><strong>{p.name}</strong><small>{[kind[p.category] ?? "Yer", p.city, `${!by ? "Ayrılan kişi" : by.me ? "Sen" : by.name} ekledi`, p.visitedAt && "Gidildi"].filter(Boolean).join(" · ")}</small></span>
      </button>
      <span />
      <div className="actions" style={{ gridColumn: "1 / -1", paddingLeft: 42 }}>
        {p.sourceUrl && /^https:\/\//.test(p.sourceUrl) && <a className="button secondary sm" href={p.sourceUrl} target="_blank" rel="noreferrer"><Play size={13} aria-hidden /> Video</a>}
        <a className="button secondary sm" href={directionsUrl(p)} target="_blank" rel="noreferrer"><Navigation size={13} aria-hidden /> Yol tarifi</a>
        <Button variant="secondary" size="sm" disabled={visit.isPending} onClick={() => visit.mutate()}><Check size={13} aria-hidden /> {p.visitedAt ? "İşareti kaldır" : "Gittik"}</Button>
      </div>
    </li>
  );
}

function MapPage({ id, onLeft }: { id: string; onLeft: () => void }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["map", id], queryFn: () => getMap(id), refetchInterval: 20_000 });
  const [focus, setFocus] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const leave = useMutation({ mutationFn: () => api(`/maps/${id}/leave`, "POST", {}), onSuccess: onLeft });
  const reload = () => void qc.invalidateQueries({ queryKey: ["map", id] });
  if (q.isPending) return <div className="page"><LoadingState label="Yükleniyor" /></div>;
  if (!q.data) return <div className="page narrow"><EmptyState icon={Link2Off} title="Bu harita açılamadı" body="Haritadan çıkarılmış olabilirsin ya da bağlantın kopmuştur."><Button onClick={() => void q.refetch()}>Yeniden dene</Button></EmptyState></div>;
  const map = q.data;
  const located = map.places.filter((p) => p.latitude !== null);
  const number = new Map(located.map((p, i) => [p.id, i + 1]));
  const others = map.members.filter((m) => !m.me).map((m) => m.name).join(", ");
  const pick = (pid: string) => { setFocus(pid); document.getElementById(`p-${pid}`)?.scrollIntoView({ behavior: "smooth", block: "start" }); };
  return (
    <div className="page guide">
      <header className="guide-head"><h1>{map.title}</h1><p>{others ? `${others} ile ortak · ` : ""}{map.places.length} yer</p></header>
      <AddBox mapId={id} onAdded={reload} />
      {!map.places.length ? <p className="muted">Henüz yer yok. İlkini yukarıdan ekle.</p> : (
        <div className="guide-split">
          {!!located.length && <div className="guide-map"><PlaceMap places={located} pins focus={focus} onSelect={pick} /></div>}
          <ol className="guide-list">
            {map.places.map((p) => <PinRow key={p.id} map={map} p={p} n={number.get(p.id)} on={focus === p.id} onFocus={() => setFocus(p.id)} onChanged={reload} />)}
          </ol>
        </div>
      )}
      <footer className="guide-foot"><Button variant="ghost" size="sm" onClick={() => setLeaving(true)}><LogOut size={13} aria-hidden /> Haritadan ayrıl</Button></footer>
      {leaving && (
        <Sheet title="Haritadan ayrılıyor musun?" onClose={() => setLeaving(false)}>
          <p className="muted">{others ? `Haritayı artık göremezsin. Eklediğin yerler ${others} için haritada kalır.` : "Haritada senden başka kimse yok, ayrılınca harita silinir."}</p>
          <div className="actions"><Button variant="danger" disabled={leave.isPending} onClick={() => leave.mutate()}>Ayrıl</Button><Button variant="ghost" onClick={() => setLeaving(false)}>Vazgeç</Button></div>
          <Wrong error={leave.error} />
        </Sheet>
      )}
    </div>
  );
}

/** Without an invite: the person's maps. Someone who opens an old invite link again lands here too. */
function Mine({ usedInvite, chosen, choose }: { usedInvite: boolean; chosen: string | null; choose: (id: string | null) => void }) {
  const session = useSession();
  const q = useQuery({ queryKey: ["maps"], queryFn: listMaps, enabled: !!session });
  if (session === undefined || (session && q.isPending)) return <div className="page narrow"><LoadingState label="Yükleniyor" /></div>;
  if (!session)
    return (
      <div className="page narrow">
        <EmptyState icon={usedInvite ? Link2Off : MapPinned} title={usedInvite ? "Bu davet artık geçerli değil" : "Ortak haritan"}
          body={usedInvite ? "Zaten katıldıysan giriş yap, haritan açılır. Katılmadıysan arkadaşından yeni bir link iste." : "Haritanı görmek için giriş yap."} />
        <SignInButtons token={null} />
      </div>
    );
  const items = q.data?.items ?? [];
  const open = items.find((m) => m.id === chosen) ?? (items.length === 1 ? items[0] : undefined);
  if (q.error) return <div className="page narrow"><Wrong error={q.error} /><div><Button onClick={() => void q.refetch()}>Yeniden dene</Button></div></div>;
  if (open) return <MapPage key={open.id} id={open.id} onLeft={() => { choose(null); void q.refetch(); }} />;
  if (!items.length)
    return <div className="page narrow"><EmptyState icon={Link2Off} title={usedInvite ? "Bu davet artık geçerli değil" : "Henüz ortak haritan yok"} body="Arkadaşından bir davet linki iste ya da Android uygulamasında kendi haritanı aç." /></div>;
  return (
    <div className="page narrow">
      <h1>Haritaların</h1>
      <ul className="options">{items.map((m) => <li key={m.id}><button type="button" onClick={() => choose(m.id)}><span><strong>{m.title}</strong><small>{[m.members.filter((x) => !x.me).map((x) => x.name).join(", "), `${m.placeCount} yer`].filter(Boolean).join(" · ")}</small></span></button></li>)}</ul>
    </div>
  );
}

function View() {
  const t = useSearchParams().get("t");
  const qc = useQueryClient();
  const [token, setToken] = useState<string | null>(isInviteToken(t) ? t : null);
  const [used, setUsed] = useState(!!t && !isInviteToken(t));
  const [chosen, setChosen] = useState<string | null>(null);
  const [dead] = useState(() => () => { setUsed(true); setToken(null); });
  if (token) return <Join token={token} onDead={dead} onJoined={(id) => { setChosen(id); setToken(null); window.history.replaceState(null, "", "/ortak"); void qc.invalidateQueries({ queryKey: ["maps"] }); }} />;
  return <Mine usedInvite={used} chosen={chosen} choose={setChosen} />;
}

export default function Page() {
  return <Shell><Suspense fallback={<div className="page"><LoadingState label="Yükleniyor" /></div>}><View /></Suspense></Shell>;
}
