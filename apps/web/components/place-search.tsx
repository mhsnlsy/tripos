"use client";
import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { api, type PlaceMatch } from "../lib/api";
import { Button, CategoryIcon, ErrorNote, TextField } from "./ui";

export function PlaceSearch({ initial = "", onPick }: { initial?: string; onPick: (m: PlaceMatch) => void }) {
  const [q, setQ] = useState(initial);
  const search = useMutation({ mutationFn: (query: string) => api<{ items: PlaceMatch[] }>(`/places/search?q=${encodeURIComponent(query)}`) });
  const submit = (e: FormEvent) => { e.preventDefault(); if (q.trim().length >= 2) search.mutate(q.trim()); };
  return (
    <div className="search">
      <form className="searchbar" onSubmit={submit}>
        <TextField value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name of the place, city" aria-label="Search for a place" autoFocus />
        <Button type="submit" disabled={search.isPending || q.trim().length < 2}>{search.isPending ? "Searching…" : "Search"}</Button>
      </form>
      <ErrorNote error={search.error} />
      {search.data?.items.length === 0 && <p className="muted">No match. Try adding the city.</p>}
      <ul className="options">
        {search.data?.items.map((m) => (
          <li key={m.providerPlaceId}>
            <button type="button" onClick={() => onPick(m)}>
              <CategoryIcon category={m.category} />
              <span><strong>{m.name}</strong><small>{m.address}</small></span>
            </button>
          </li>
        ))}
      </ul>
      {!!search.data?.items.length && <p className="attribution">Search results © OpenStreetMap contributors</p>}
    </div>
  );
}
