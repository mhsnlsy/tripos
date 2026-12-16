"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useMutation } from "@tanstack/react-query";
import { ArrowUp, ClipboardPaste, FileText, Link2, MapPinned, Music2, Camera, PlaySquare } from "lucide-react";
import { createShare, parseShared } from "../lib/api";
import { detectPlatform } from "../lib/format";
import { useSession } from "../lib/supabase";
import { DemoButton } from "./demo";
import { Button, ErrorNote, Sheet } from "./ui";

const sources: Record<string, { label: string; Icon: typeof Link2 }> = {
  tiktok: { label: "TikTok", Icon: Music2 }, instagram: { label: "Instagram", Icon: Camera }, youtube: { label: "YouTube", Icon: PlaySquare },
  x: { label: "X post", Icon: Link2 }, facebook: { label: "Facebook", Icon: Link2 }, pinterest: { label: "Pinterest", Icon: Link2 },
  reddit: { label: "Reddit", Icon: Link2 }, google_maps: { label: "Google Maps", Icon: MapPinned }, link: { label: "Web link", Icon: Link2 },
  text: { label: "Text", Icon: FileText },
};

export const EXAMPLES = [
  { label: "Breakfast in Karaköy", text: "Best breakfast in Karaköy: Namlı Gurme for the spread, then baklava at Karaköy Güllüoğlu." },
  { label: "A friend’s Lisbon tips", text: "Lisbon tips from Ana: Time Out Market for lunch, sunset at Miradouro da Senhora do Monte, pastéis at Manteigaria." },
  { label: "Kyoto morning", text: "Get to Fushimi Inari before 7, then walk down to Vermillion Cafe." },
];

/** The paste box: a link, a caption or a friend's notes go in, places come out. */
export function Composer({ autoFocus, examples, catchPaste, onDone }: { autoFocus?: boolean; examples?: boolean; catchPaste?: boolean; onDone?: () => void }) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  // Same content => same key, so retrying after a dropped response cannot create a second job.
  const attempt = useRef<{ value: string; key: string } | null>(null);
  const send = useMutation({
    mutationFn: (raw: string) => {
      if (attempt.current?.value !== raw) attempt.current = { value: raw, key: crypto.randomUUID() };
      return createShare(parseShared(raw), attempt.current.key);
    },
    onSuccess: (id) => { onDone?.(); router.push(`/analysis?id=${id}`); },
  });
  const grow = () => { const el = box.current; if (el) { el.style.height = "auto"; el.style.height = `${Math.min(el.scrollHeight, 220)}px`; } };
  useEffect(grow, [value]);
  useEffect(() => {
    if (!catchPaste) return;
    // Paste anywhere on the page (outside a field) to drop it straight into the box.
    const onPaste = (e: ClipboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest("input, textarea, [contenteditable]")) return;
      const text = e.clipboardData?.getData("text");
      if (text) { e.preventDefault(); setValue(text); box.current?.focus(); }
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [catchPaste]);
  const [canPaste, setCanPaste] = useState(false);
  useEffect(() => setCanPaste(typeof navigator !== "undefined" && !!navigator.clipboard?.readText), []);
  const paste = async () => {
    try { const t = await navigator.clipboard.readText(); if (t) setValue(t); box.current?.focus(); } catch { box.current?.focus(); }
  };
  const submit = (e?: FormEvent) => { e?.preventDefault(); if (value.trim() && !send.isPending) send.mutate(value.trim()); };
  const kind = detectPlatform(value);
  const src = kind ? sources[kind] : null;
  return (
    <div className="section">
      <form className="composer" onSubmit={submit}>
        <textarea ref={box} value={value} onChange={(e) => setValue(e.target.value)} rows={1} maxLength={10000} disabled={send.isPending} autoFocus={autoFocus}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); } }}
          placeholder="Paste a TikTok, Instagram or YouTube link, an article, or a list of places" aria-label="Link or text to find places in" />
        <div className="composer-foot">
          {src ? <span className="source-chip live"><src.Icon size={13} aria-hidden /> {src.label}</span>
            : <span className="source-chip"><Link2 size={13} aria-hidden /> Link or text</span>}
          <span className="spacer" />
          {canPaste && !value && <Button variant="ghost" size="sm" onClick={paste}><ClipboardPaste size={14} /> Paste</Button>}
          <Button type="submit" size="sm" disabled={!value.trim() || send.isPending} aria-label="Find places">
            {send.isPending ? "Saving…" : <>Find places <ArrowUp size={14} /></>}
          </Button>
        </div>
      </form>
      <ErrorNote error={send.error} />
      {examples && !value && (
        <div className="examples">
          <span>Try one:</span>
          {EXAMPLES.map((x) => <button key={x.label} type="button" className="chip" onClick={() => { setValue(x.text); box.current?.focus(); }}>{x.label}</button>)}
        </div>
      )}
    </div>
  );
}

const Ctx = createContext<() => void>(() => {});
export const useCapture = () => useContext(Ctx);

/** One capture dialog for the whole app: sidebar button, mobile + button and ⌘K open it. */
export function CaptureProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const session = useSession();
  const show = useCallback(() => setOpen(true), []);
  const close = useCallback(() => setOpen(false), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen((o) => !o); } };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  return (
    <Ctx.Provider value={show}>
      {children}
      {open && (
        <Sheet title="Find places" onClose={close} wide>
          {session ? <Composer autoFocus onDone={close} /> : (
            <>
              <p className="muted">Sign in first, then paste a link or a caption and TripOS will pick out the places in it.</p>
              <div className="actions"><Link className="button primary" href="/profile" onClick={close}>Sign in</Link><Link className="button secondary" href="/profile?mode=signup" onClick={close}>Create account</Link><DemoButton variant="ghost" /></div>
            </>
          )}
        </Sheet>
      )}
    </Ctx.Provider>
  );
}
