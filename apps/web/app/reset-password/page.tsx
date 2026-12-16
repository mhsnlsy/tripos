"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Mark } from "../../components/brand";
import { Button, LoadingState, TextField } from "../../components/ui";
import { supabase, useSession } from "../../lib/supabase";

export default function ResetPassword() {
  const session = useSession();
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const { error } = await supabase.auth.updateUser({ password });
    if (error) return setMessage(error.message);
    setDone(true);
  }

  if (session === undefined) return <div className="page"><LoadingState /></div>;
  return (
    <div className="page">
      <div className="auth">
        <div className="auth-card">
          <div style={{ display: "grid", gap: 14 }}><Mark size={36} /><h1>Choose a new password</h1></div>
          {done ? (
            <p>Password updated. <Link href="/">Go to TripOS</Link></p>
          ) : session === null ? (
            <p className="muted">This link is invalid or has expired. <Link href="/profile">Request a new one</Link></p>
          ) : (
            <form className="form" onSubmit={submit}>
              <label>New password<TextField type="password" required minLength={8} autoComplete="new-password" placeholder="At least 8 characters" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus /></label>
              <Button type="submit" size="lg" block>Update password</Button>
              {message && <p className="error" role="status">{message}</p>}
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
