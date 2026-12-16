"use client";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button, Card, ErrorNote, LoadingState, Sheet, TextField } from "../../components/ui";
import { api } from "../../lib/api";
import { supabase, useSession } from "../../lib/supabase";

type Mode = "signin" | "signup" | "reset";
const copy = {
  signin: { title: "Welcome back", action: "Sign in" },
  signup: { title: "Create your account", action: "Create account" },
  reset: { title: "Reset your password", action: "Send reset link" },
};

function Account({ email }: { email: string | undefined }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const close = useCallback(() => setOpen(false), []);
  const remove = useMutation({
    mutationFn: () => api("/account", "DELETE"),
    onSuccess: async () => { await supabase.auth.signOut({ scope: "local" }); window.location.replace("/"); },
  });
  useEffect(() => {
    // Finish a share that was waiting for sign-in.
    try { if (localStorage.getItem("tripos.pending-share")) window.location.replace("/share"); } catch { /* storage unavailable */ }
  }, []);
  return (
    <div className="stack">
      <h1>Profile</h1>
      <Card>
        <h2>Account</h2>
        <p className="muted">{email}</p>
        <div className="row"><Button variant="quiet" onClick={() => supabase.auth.signOut()}>Sign out</Button></div>
      </Card>
      <Card>
        <h2>Share to TripOS from your phone</h2>
        <p className="muted">On Android, open this site in Chrome, tap the ⋮ menu and choose “Add to Home screen” → “Install”. TripOS will then appear in the Share menu of TikTok, YouTube, Instagram and your browser.</p>
      </Card>
      <Card>
        <h2>Privacy</h2>
        <p className="muted">Your shares, places, collections and trips are visible only to you. To find places, the text of what you share is processed by Cloudflare Workers AI and place names are looked up on OpenStreetMap. Deleting your account removes all of it.</p>
        <div className="row"><Button variant="danger" onClick={() => setOpen(true)}>Delete account</Button></div>
      </Card>
      {open && (
        <Sheet title="Delete your account?" onClose={close}>
          <p className="muted">Everything you saved in TripOS will be permanently deleted. Type DELETE to confirm.</p>
          <form className="form" onSubmit={(e) => { e.preventDefault(); if (typed === "DELETE") remove.mutate(); }}>
            <TextField value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Type DELETE to confirm" autoCapitalize="characters" />
            <Button type="submit" variant="danger" disabled={typed !== "DELETE" || remove.isPending}>Delete my account</Button>
            <ErrorNote error={remove.error} />
          </form>
        </Sheet>
      )}
    </div>
  );
}

export default function Profile() {
  const session = useSession();
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    const origin = window.location.origin;
    try {
      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: `${origin}/profile` } });
        if (error) throw error;
        if (!data.session) setMessage("Check your inbox to confirm your email address.");
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${origin}/reset-password` });
        if (error) throw error;
        setMessage("If that address has an account, a reset link is on its way.");
      }
      setPassword("");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const go = (m: Mode) => { setMode(m); setMessage(null); };

  if (session === undefined) return <LoadingState />;
  if (session) return <Account email={session.user.email} />;
  return (
    <div className="stack">
      <h1>{copy[mode].title}</h1>
      <form className="form" onSubmit={submit}>
        <TextField type="email" required autoComplete="email" placeholder="Email" aria-label="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
        {mode !== "reset" && (
          <TextField type="password" required minLength={mode === "signup" ? 8 : undefined} autoComplete={mode === "signup" ? "new-password" : "current-password"}
            placeholder="Password" aria-label="Password" value={password} onChange={(e) => setPassword(e.target.value)} />
        )}
        <Button type="submit" disabled={busy}>{copy[mode].action}</Button>
        {message && <p className="muted" role="status">{message}</p>}
        <div>
          {mode !== "signin" && <button type="button" className="linkish" onClick={() => go("signin")}>I already have an account</button>}
          {mode === "signin" && (
            <>
              <button type="button" className="linkish" onClick={() => go("signup")}>Create an account</button><br />
              <button type="button" className="linkish" onClick={() => go("reset")}>Forgot your password?</button>
            </>
          )}
        </div>
      </form>
    </div>
  );
}
