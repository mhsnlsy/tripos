"use client";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { createShare, parseShared } from "../lib/api";
import { Button, ErrorNote } from "./ui";

export function Capture() {
  const router = useRouter();
  const [value, setValue] = useState("");
  // Same content => same key, so retrying after a dropped response cannot create a second job.
  const attempt = useRef<{ value: string; key: string } | null>(null);
  const send = useMutation({
    mutationFn: (raw: string) => {
      if (attempt.current?.value !== raw) attempt.current = { value: raw, key: crypto.randomUUID() };
      return createShare(parseShared(raw), attempt.current.key);
    },
    onSuccess: (id) => router.push(`/analysis?id=${id}`),
  });
  const submit = (e: FormEvent) => { e.preventDefault(); if (value.trim()) send.mutate(value.trim()); };
  return (
    <form className="capture" onSubmit={submit}>
      <textarea value={value} onChange={(e) => setValue(e.target.value)} rows={3} maxLength={10000} disabled={send.isPending}
        placeholder="Paste a TikTok, YouTube or article link, or the caption of a post" aria-label="Link or text to analyze" />
      <div className="capture-foot">
        <span className="muted">Links, captions, notes from a friend.</span>
        <Button type="submit" disabled={!value.trim() || send.isPending}>{send.isPending ? "Saving…" : <>Find places <ArrowRight size={18} /></>}</Button>
      </div>
      <ErrorNote error={send.error} />
    </form>
  );
}
