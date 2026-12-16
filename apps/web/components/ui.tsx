"use client";
import Link from "next/link";
import { useEffect, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  Bed, Binoculars, Building2, Coffee, Landmark, MapPin, Martini, Mountain, ShoppingBag, Sparkles, Umbrella, UtensilsCrossed, X,
  type LucideIcon,
} from "lucide-react";
import { useSession } from "../lib/supabase";
import { DemoButton } from "./demo";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "accent";
export const Button = ({ variant = "primary", size, block, className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "lg"; block?: boolean }) => (
  <button type="button" {...p} className={["button", variant, size, block && "block", className].filter(Boolean).join(" ")} />
);
export const TextField = (p: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className="field" />;

export const EmptyState = ({ icon: Icon, title, body, children }: { icon?: LucideIcon; title: string; body: string; children?: ReactNode }) => (
  <div className="empty">
    {Icon && <span className="empty-icon"><Icon size={20} strokeWidth={1.75} aria-hidden /></span>}
    <h2>{title}</h2>
    <p>{body}</p>
    {children && <div className="empty-action">{children}</div>}
  </div>
);
export const LoadingState = ({ label = "Loading", rows = 3 }: { label?: string; rows?: number }) => (
  <div role="status" aria-label={label} className="loading">
    {Array.from({ length: rows }, (_, i) => <div key={i} className="skeleton block" style={{ opacity: 1 - i * 0.22 }} />)}
  </div>
);
export const ErrorNote = ({ error }: { error: unknown }) =>
  error ? <p className="error" role="alert">{error instanceof Error ? error.message : "Something went wrong."}</p> : null;

const icons: Record<string, LucideIcon> = {
  restaurant: UtensilsCrossed, cafe: Coffee, bar: Martini, hotel: Bed, museum: Landmark, historic: Landmark, nature: Mountain,
  neighborhood: Building2, viewpoint: Binoculars, beach: Umbrella, attraction: Sparkles, shop: ShoppingBag,
};
export const categoryIcon = (category: string) => icons[category] ?? MapPin;
export const CategoryIcon = ({ category, large }: { category: string; large?: boolean }) => {
  const Icon = categoryIcon(category);
  return <span className={large ? "cat lg" : "cat"}><Icon size={large ? 19 : 16} strokeWidth={1.75} aria-hidden /></span>;
};

export function Sheet({ title, onClose, wide, children }: { title: string; onClose: () => void; wide?: boolean; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = overflow; };
  }, [onClose]);
  // Rendered into <body>, so a page's own layout can't push the dialog off screen.
  return createPortal(
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={wide ? "sheet wide" : "sheet"} role="dialog" aria-modal="true" aria-label={title}>
        <div className="sheet-head"><h2>{title}</h2><button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button></div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

export function SignedIn({ children, title }: { children: ReactNode; title: string }) {
  const session = useSession();
  if (session === undefined) return <div className="page"><LoadingState /></div>;
  if (session === null)
    return (
      <div className="page narrow">
        <h1>{title}</h1>
        <EmptyState icon={MapPin} title="Sign in to see this" body="Your places, collections and trips are saved to your TripOS account and only you can see them.">
          <Link className="button primary" href="/profile">Sign in</Link>
          <Link className="button secondary" href="/profile?mode=signup">Create account</Link>
          <DemoButton variant="ghost" />
        </EmptyState>
      </div>
    );
  return <>{children}</>;
}
