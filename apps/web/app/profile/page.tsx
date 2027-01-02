"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { Compass, LogOut } from "lucide-react";
import { Mark } from "../../components/brand";
import { DemoButton } from "../../components/demo";
import { Button, ErrorNote, LoadingState, Sheet, TextField } from "../../components/ui";
import { api } from "../../lib/api";
import { exitDemo, useDemo } from "../../lib/demo";
import { config } from "../../lib/config";
import { takeReturn } from "../../lib/shared-maps";
import { supabase, useSession } from "../../lib/supabase";

type Mode = "signin" | "signup" | "reset";
const copy = {
  signin: { title: "Sign in to TripOS", sub: "Pick up where you left off.", action: "Sign in" },
  signup: { title: "Create your account", sub: "Everything you save stays private to you.", action: "Create account" },
  reset: { title: "Reset your password", sub: "We’ll email you a link to choose a new one.", action: "Send reset link" },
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
    // Back to the shared map the person signed in for, or to an invite that was waiting.
    const back = takeReturn();
    if (back) { window.location.replace(back); return; }
    // Finish a share that was waiting for sign-in.
    try { if (localStorage.getItem("tripos.pending-share")) window.location.replace("/share"); } catch { /* storage unavailable */ }
  }, []);
  return (
    <div className="page narrow">
      <header className="head"><div><h1>Settings</h1></div></header>
      <section className="section">
        <h2>Account</h2>
        <div className="settings">
          <div className="setting">
            <div style={{ display: "flex", gap: 12, alignItems: "center", flexDirection: "row" }}>
              <span className="avatar lg">{email?.[0] ?? "?"}</span>
              <div style={{ display: "grid", minWidth: 0 }}><h3 style={{ overflowWrap: "anywhere" }}>{email}</h3><p>Signed in with email</p></div>
            </div>
            <Button variant="secondary" onClick={() => supabase.auth.signOut()}><LogOut size={14} /> Sign out</Button>
          </div>
        </div>
      </section>
      <section className="section">
        <h2>Share from your phone</h2>
        <div className="settings">
          <div className="setting">
            <div>
              <h3>Android</h3>
              <p>Install the TripOS app once and it shows up in the Share menu of TikTok, YouTube, Instagram and your browser.</p>
              <ol className="steps-list">
                <li>On your phone, open <a href="/android">tripos.muhsinulusoy.dev/android</a> to download the app.</li>
                <li>Open the downloaded file. If Android asks, allow your browser to install apps, then tap Install.</li>
                <li>In any app, tap Share and choose TripOS.</li>
              </ol>
            </div>
          </div>
          <div className="setting">
            <div>
              <h3>iPhone</h3>
              <p>The share sheet isn’t available on iPhone yet. Copy the link in the app, then paste it here with ⌘V or the Paste button on Home.</p>
            </div>
          </div>
        </div>
      </section>
      <section className="section">
        <h2>Privacy</h2>
        <div className="settings">
          <div className="setting">
            <div>
              <h3>Who can see your data</h3>
              <p>Your shares, places, collections and trips are visible only to you. To find places, the text of what you share is processed by Cloudflare Workers AI and place names are looked up on OpenStreetMap. Read the <Link href="/privacy">privacy policy</Link> and <Link href="/terms">terms of use</Link>.</p>
            </div>
          </div>
          <div className="setting danger">
            <div><h3>Delete account</h3><p>Permanently removes your account and everything you saved.</p></div>
            <Button variant="secondary" onClick={() => setOpen(true)}>Delete account</Button>
          </div>
        </div>
      </section>
      {open && (
        <Sheet title="Delete your account?" onClose={close}>
          <p className="muted">Everything you saved in TripOS will be permanently deleted. Type DELETE to confirm.</p>
          <form className="form" onSubmit={(e) => { e.preventDefault(); if (typed === "DELETE") remove.mutate(); }}>
            <TextField value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Type DELETE to confirm" autoCapitalize="characters" autoFocus />
            <Button type="submit" variant="danger" size="lg" disabled={typed !== "DELETE" || remove.isPending}>Delete my account</Button>
            <ErrorNote error={remove.error} />
          </form>
        </Sheet>
      )}
    </div>
  );
}

function DemoSettings() {
  return (
    <div className="page narrow">
      <header className="head"><div><h1>Settings</h1></div></header>
      <section className="section">
        <h2>Demo</h2>
        <div className="settings">
          <div className="setting">
            <div style={{ display: "flex", gap: 12, alignItems: "center", flexDirection: "row" }}>
              <span className="avatar lg"><Compass size={18} /></span>
              <div style={{ display: "grid", minWidth: 0 }}><h3>You’re exploring the demo</h3><p>The places, collections and trips here are samples. Whatever you change stays in this tab and resets when you reload.</p></div>
            </div>
          </div>
          <div className="setting">
            <div><h3>Keep your own places</h3><p>Create an account to save what you find. The demo’s sample data doesn’t come with you.</p></div>
            <div className="actions">
              <Button onClick={() => exitDemo("/profile?mode=signup")}>Create account</Button>
              <Button variant="secondary" onClick={() => exitDemo()}><LogOut size={14} /> Exit demo</Button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

function Auth() {
  const params = useSearchParams();
  const [mode, setMode] = useState<Mode>(params.get("mode") === "signup" ? "signup" : "signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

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
        if (!data.session) setMessage({ text: "Check your inbox to confirm your email address.", error: false });
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${origin}/reset-password` });
        if (error) throw error;
        setMessage({ text: "If that address has an account, a reset link is on its way.", error: false });
      }
      setPassword("");
    } catch (err) {
      setMessage({ text: err instanceof Error ? err.message : "Something went wrong. Please try again.", error: true });
    } finally {
      setBusy(false);
    }
  }
  async function continueWith(provider: "google" | "apple") {
    setBusy(true);
    setMessage(null);
    // The browser leaves for the provider's page; Supabase brings it back here with the session.
    const { error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: `${window.location.origin}/profile` } });
    if (error) { setMessage({ text: error.message, error: true }); setBusy(false); }
  }
  const go = (m: Mode) => { setMode(m); setMessage(null); };
  // Google won't sign in inside the Mac app's window, so the Mac app offers email sign-in only.
  const [providers, setProviders] = useState(config.oauthProviders);
  useEffect(() => { if (/TripOSDesktop\//.test(navigator.userAgent)) setProviders([]); }, []);
  return (
    <div className="page">
      <div className="auth">
        <div className="auth-card">
          <div style={{ display: "grid", gap: 14 }}>
            <Mark size={36} />
            <div style={{ display: "grid", gap: 4 }}><h1>{copy[mode].title}</h1><p className="muted">{copy[mode].sub}</p></div>
          </div>
          {mode !== "reset" && (
            <div className="segmented" role="tablist" style={{ width: "100%" }}>
              <button type="button" role="tab" aria-selected={mode === "signin"} onClick={() => go("signin")}>Sign in</button>
              <button type="button" role="tab" aria-selected={mode === "signup"} onClick={() => go("signup")}>Create account</button>
            </div>
          )}
          {mode !== "reset" && providers.length > 0 && (
            <div style={{ display: "grid", gap: 8 }}>
              {providers.map((p) => (
                <Button key={p} type="button" variant="secondary" size="lg" block disabled={busy} onClick={() => void continueWith(p)}>
                  Continue with {p === "google" ? "Google" : "Apple"}
                </Button>
              ))}
              <p className="muted" style={{ textAlign: "center", fontSize: 12.5 }}>or use your email</p>
            </div>
          )}
          <form className="form" onSubmit={submit}>
            <label>Email<TextField type="email" required autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
            {mode !== "reset" && (
              <label>
                <span style={{ display: "flex", justifyContent: "space-between" }}>Password
                  {mode === "signin" && <button type="button" className="linkish" style={{ fontSize: 12.5, fontWeight: 400, color: "var(--textMuted)" }} onClick={() => go("reset")}>Forgot?</button>}
                </span>
                <TextField type="password" required minLength={mode === "signup" ? 8 : undefined} autoComplete={mode === "signup" ? "new-password" : "current-password"}
                  placeholder={mode === "signup" ? "At least 8 characters" : ""} value={password} onChange={(e) => setPassword(e.target.value)} />
              </label>
            )}
            <Button type="submit" size="lg" block disabled={busy}>{busy ? "One moment…" : copy[mode].action}</Button>
            {message && <p className={message.error ? "error" : "notice"} role="status">{message.text}</p>}
            {mode === "reset" && <button type="button" className="linkish" style={{ justifySelf: "start" }} onClick={() => go("signin")}>Back to sign in</button>}
          </form>
          {mode !== "reset" && (
            <div className="demo-entry">
              <span>Want to look around first?</span>
              <DemoButton variant="ghost" size="sm" label="Explore the demo without an account" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Profile() {
  const session = useSession();
  const demo = useDemo();
  if (session === undefined) return <div className="page"><LoadingState /></div>;
  if (demo) return <DemoSettings />;
  if (session) return <Account email={session.user.email} />;
  return <Auth />;
}

export default function Page() {
  return <Suspense fallback={<div className="page"><LoadingState /></div>}><Profile /></Suspense>;
}
