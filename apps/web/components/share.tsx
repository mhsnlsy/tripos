"use client";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Link2, Share } from "lucide-react";
import { api, shareUrl } from "../lib/api";
import { useDemo } from "../lib/demo";
import { Button, ErrorNote, LoadingState, Sheet } from "./ui";

type Kind = "trip" | "collection";
const base = (kind: Kind, id: string) => `/${kind === "trip" ? "trips" : "collections"}/${id}/share`;

/** Header button: shows whether the link is on and opens the share sheet.
 *  Hidden in the demo, which has no real links, and when sharing can't be reached. */
export function ShareButton({ kind, id, onClick }: { kind: Kind; id: string; onClick: () => void }) {
  const demo = useDemo();
  const q = useQuery({ queryKey: ["share", kind, id], enabled: !demo, retry: 1, queryFn: () => api<{ token: string | null }>(base(kind, id)) });
  if (demo || !q.isSuccess) return null;
  const token = q.data.token;
  return (
    <Button variant="secondary" onClick={onClick} aria-label={token ? `Share ${kind}, link is on` : `Share ${kind}`}>
      {token ? <span className="live-dot" aria-hidden /> : <Share size={14} />} {token ? "Shared" : "Share"}
    </Button>
  );
}

export function ShareSheet({ kind, id, title, onClose }: { kind: Kind; id: string; title: string; onClose: () => void }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["share", kind, id], queryFn: () => api<{ token: string | null }>(base(kind, id)) });
  const set = useMutation({
    mutationFn: (enabled: boolean) => api<{ token: string | null }>(base(kind, id), "PUT", { enabled }),
    onSuccess: (r) => qc.setQueryData(["share", kind, id], r),
  });
  const [copied, setCopied] = useState(false);
  const [canShare, setCanShare] = useState(false);
  useEffect(() => setCanShare(typeof navigator.share === "function"), []);
  useEffect(() => { if (!copied) return; const t = setTimeout(() => setCopied(false), 1800); return () => clearTimeout(t); }, [copied]);
  const token = q.data?.token ?? null;
  const url = token ? shareUrl(token) : "";
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied(true); } catch { (document.getElementById("share-url") as HTMLInputElement | null)?.select(); }
  };
  const noun = kind === "trip" ? "trip" : "collection";
  return (
    <Sheet title={`Share “${title}”`} onClose={onClose}>
      {q.isPending ? <LoadingState rows={2} /> : (
        <>
          <div className="share-row">
            <span className="cat lg"><Link2 size={18} strokeWidth={1.75} aria-hidden /></span>
            <span className="share-text">
              <strong>Anyone with the link can view</strong>
              <small>{token ? `They see this ${noun} without an account. They can’t change anything.` : `Off. Only you can see this ${noun}.`}</small>
            </span>
            <button type="button" role="switch" aria-checked={!!token} aria-label="Link sharing" className="switch" disabled={set.isPending} onClick={() => set.mutate(!token)} />
          </div>
          {token && (
            <div className="share-link">
              <input id="share-url" className="field mono" readOnly value={url} aria-label="Share link" onFocus={(e) => e.currentTarget.select()} />
              <Button onClick={copy}>{copied ? <><Check size={14} /> Copied</> : <><Copy size={14} /> Copy</>}</Button>
            </div>
          )}
          {token && canShare && (
            <Button variant="secondary" block onClick={() => navigator.share({ title, url }).catch(() => undefined)}><Share size={14} /> Send with…</Button>
          )}
          <p className="meta share-fine">
            {kind === "trip" ? "The link shows days, stops, stop notes and the map. Your trip notes stay private." : "The link shows places, your place notes and the map."}
            {" "}Turning it off stops the link working right away; turning it on again makes a new one.
          </p>
        </>
      )}
      <ErrorNote error={set.error ?? q.error} />
    </Sheet>
  );
}
