"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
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

  if (session === undefined) return <LoadingState />;
  return (
    <div className="stack">
      <h1>Choose a new password</h1>
      {done ? (
        <p>Password updated. <Link href="/profile">Go to your profile</Link></p>
      ) : session === null ? (
        <p className="muted">This link is invalid or has expired. <Link href="/profile">Request a new one</Link></p>
      ) : (
        <form className="form" onSubmit={submit}>
          <TextField type="password" required minLength={8} autoComplete="new-password" placeholder="New password" aria-label="New password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <Button type="submit">Update password</Button>
          {message && <p className="muted" role="status">{message}</p>}
        </form>
      )}
    </div>
  );
}
