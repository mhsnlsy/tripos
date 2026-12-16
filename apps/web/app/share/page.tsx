"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Share2 } from "lucide-react";
import { EmptyState, ErrorNote, LoadingState } from "../../components/ui";
import { createShare, parseShared } from "../../lib/api";
import { useSession } from "../../lib/supabase";

const KEY = "tripos.pending-share";

/** Target of the system Share sheet once TripOS is installed to the home screen. */
export default function SharePage() {
  const session = useSession();
  const router = useRouter();
  const [error, setError] = useState<unknown>(null);
  const [empty, setEmpty] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("text") || q.get("url") || q.get("title")) {
      // Kept on the device so it survives signing in first.
      const input = { ...parseShared(q.get("url"), q.get("text") || q.get("title")), key: crypto.randomUUID() };
      try { localStorage.setItem(KEY, JSON.stringify(input)); } catch { /* storage unavailable */ }
      window.history.replaceState(null, "", "/share");
    }
  }, []);

  useEffect(() => {
    if (!session || started.current) return;
    let pending: { sourceUrl: string | null; sharedText: string | null; key: string } | null = null;
    try { pending = JSON.parse(localStorage.getItem(KEY) ?? "null"); } catch { /* ignore */ }
    if (!pending || (!pending.sourceUrl && !pending.sharedText)) { setEmpty(true); return; }
    started.current = true;
    createShare(pending, pending.key)
      .then((id) => { localStorage.removeItem(KEY); router.replace(`/analysis?id=${id}`); })
      .catch((e) => { started.current = false; setError(e); });
  }, [session, router]);

  if (session === null)
    return (
      <div className="page narrow">
        <EmptyState icon={Share2} title="One step first" body="Sign in and TripOS will pick up what you just shared.">
          <Link className="button primary" href="/profile?next=share">Sign in</Link>
          <Link className="button secondary" href="/profile?mode=signup&next=share">Create account</Link>
        </EmptyState>
      </div>
    );
  if (error) return <div className="page narrow"><h1>That didn’t save</h1><ErrorNote error={error} /><p><Link href="/">Back to home</Link></p></div>;
  if (empty) return <div className="page narrow"><EmptyState icon={Share2} title="Nothing was shared" body="Share a link or a caption to TripOS from another app."><Link className="button primary" href="/">Back to home</Link></EmptyState></div>;
  return <div className="page narrow"><LoadingState label="Saving your share" /></div>;
}
