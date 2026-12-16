"use client";
import { useState, type FormEvent } from "react";
import { Button, Card, LoadingState, TextField } from "../../components/ui";
import { supabase, useSession } from "../../lib/supabase";

type Mode = "signin" | "signup" | "reset";
const copy = {
  signin: { title: "Welcome back", action: "Sign in" },
  signup: { title: "Create your account", action: "Create account" },
  reset: { title: "Reset your password", action: "Send reset link" },
};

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
  if (session)
    return (
      <div className="stack">
        <h1>Profile</h1>
        <Card>
          <h2>Signed in</h2>
          <p className="muted">{session.user.email}</p>
          <div className="row"><Button onClick={() => supabase.auth.signOut()}>Sign out</Button></div>
        </Card>
      </div>
    );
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
