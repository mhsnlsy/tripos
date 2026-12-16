"use client";
import { useState } from "react";
import { Button, ErrorNote, TextField } from "./ui";

export interface TripInput { title: string; destination: string | null; startsOn: string | null; endsOn: string | null; notes: string | null }

export function TripForm({ initial, action, busy, error, onSubmit }: { initial?: TripInput; action: string; busy: boolean; error: unknown; onSubmit: (t: TripInput) => void }) {
  const [t, setT] = useState<TripInput>(initial ?? { title: "", destination: null, startsOn: null, endsOn: null, notes: null });
  const set = (k: keyof TripInput) => (e: { target: { value: string } }) => setT({ ...t, [k]: e.target.value || (k === "title" ? "" : null) });
  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); if (t.title.trim()) onSubmit(t); }}>
      <label>Name<TextField value={t.title} onChange={set("title")} maxLength={120} placeholder="Spring in Rome" autoFocus /></label>
      <label>Destination<TextField value={t.destination ?? ""} onChange={set("destination")} maxLength={200} placeholder="Rome, Italy" /></label>
      <div className="two">
        <label>From<TextField type="date" value={t.startsOn ?? ""} onChange={set("startsOn")} /></label>
        <label>To<TextField type="date" value={t.endsOn ?? ""} min={t.startsOn ?? undefined} onChange={set("endsOn")} /></label>
      </div>
      <label>Notes<textarea className="field" rows={3} value={t.notes ?? ""} onChange={set("notes")} maxLength={5000} placeholder="Flight times, ideas, people to call" /></label>
      <Button type="submit" size="lg" disabled={!t.title.trim() || busy}>{busy ? "Saving…" : action}</Button>
      <ErrorNote error={error} />
    </form>
  );
}
