"use client";
import Link from "next/link";
import { useEffect, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Bed, Binoculars, Coffee, Landmark, MapPin, Martini, Mountain, ShoppingBag, Sparkles, Umbrella, UtensilsCrossed, X, Building2, type LucideIcon } from "lucide-react";
import { useSession } from "../lib/supabase";

export const Button = ({ variant = "primary", ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "quiet" | "danger" }) => (
  <button type="button" {...p} className={`button ${variant}`} />
);
export const TextField = (p: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className="field" />;
export const Card = ({ children }: { children: ReactNode }) => <section className="card">{children}</section>;
export const EmptyState = ({ title, body, children }: { title: string; body: string; children?: ReactNode }) => (
  <div className="empty"><h2>{title}</h2><p className="muted">{body}</p>{children && <div className="empty-action">{children}</div>}</div>
);
export const LoadingState = ({ label = "Loading" }: { label?: string }) => (
  <div role="status" aria-label={label} className="loading">
    <div className="skeleton" style={{ width: "60%" }} /><div className="skeleton" /><div className="skeleton" style={{ width: "80%" }} />
  </div>
);
export const ErrorNote = ({ error }: { error: unknown }) =>
  error ? <p className="error" role="alert">{error instanceof Error ? error.message : "Something went wrong."}</p> : null;

const icons: Record<string, LucideIcon> = {
  restaurant: UtensilsCrossed, cafe: Coffee, bar: Martini, hotel: Bed, museum: Landmark, historic: Landmark, nature: Mountain,
  neighborhood: Building2, viewpoint: Binoculars, beach: Umbrella, attraction: Sparkles, shop: ShoppingBag,
};
export const CategoryIcon = ({ category }: { category: string }) => {
  const Icon = icons[category] ?? MapPin;
  return <span className={`cat cat-${category}`}><Icon size={20} strokeWidth={1.6} aria-hidden /></span>;
};

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  // Rendered into <body>: inside a page's animated container, position:fixed is relative to that
  // container, which puts the dialog in the middle of a long list and off the screen.
  return createPortal(
    <div className="scrim" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="sheet-head"><h2>{title}</h2><button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><X size={20} /></button></div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function SignedIn({ children, title }: { children: ReactNode; title: string }) {
  const session = useSession();
  if (session === undefined) return <LoadingState />;
  if (session === null)
    return (
      <div className="stack"><h1>{title}</h1>
        <EmptyState title="Sign in to continue" body="Your places, collections and trips live in your TripOS account.">
          <Link className="button primary" href="/profile">Sign in or create an account</Link>
        </EmptyState>
      </div>
    );
  return <>{children}</>;
}
