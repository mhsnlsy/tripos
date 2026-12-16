"use client";
import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { ApiError, createTripOSClient } from "@tripos/api-client";
import { config } from "../lib/config";
import { supabase, useSession } from "../lib/supabase";
import { Button, Card, TextField } from "./ui";

const api = createTripOSClient({
  baseUrl: config.apiUrl,
  getAccessToken: async () => (await supabase.auth.getSession()).data.session?.access_token ?? null,
});

export function PasteLink() {
  const session = useSession();
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // Same link => same key, so retrying after a dropped response cannot create a second job.
  const attempt = useRef<{ url: string; key: string } | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const sourceUrl = url.trim();
    if (attempt.current?.url !== sourceUrl) attempt.current = { url: sourceUrl, key: crypto.randomUUID() };
    setBusy(true);
    setMessage(null);
    try {
      await api.POST("/shares", { params: { header: { "Idempotency-Key": attempt.current.key } }, body: { sourceUrl } });
      attempt.current = null;
      setUrl("");
      setMessage("Link saved. Place detection isn’t available yet.");
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : "Couldn’t reach TripOS. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <h2>Paste a link</h2>
      <form onSubmit={submit}>
        <TextField type="url" required value={url} onChange={(e) => setUrl(e.target.value)} disabled={!session || busy}
          placeholder="https://www.tiktok.com/…" aria-label="Link to save" />
        <div className="row"><Button type="submit" disabled={!session || busy || !url.trim()}>{busy ? "Saving…" : "Save link"}</Button></div>
      </form>
      {session === null && <p className="muted"><Link href="/profile">Sign in</Link> to save a link.</p>}
      {message && <p className="muted" role="status">{message}</p>}
    </Card>
  );
}
