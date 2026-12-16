import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from "react";
export const Button = (p: ButtonHTMLAttributes<HTMLButtonElement>) => <button type="button" {...p} className={p.className ?? "button"} />;
export const TextField = (p: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className="field" />;
export const Card = ({ children }: { children: ReactNode }) => <section className="card">{children}</section>;
export const PlaceRow = ({ name, detail, confidence }: { name: string; detail: string; confidence: "High" | "Medium" | "Low" }) => (
  <div className="place"><div><strong>{name}</strong><p className="muted">{detail}</p></div><span className="badge">{confidence} confidence</span></div>
);
export const EmptyState = ({ title, body }: { title: string; body: string }) => (
  <div className="empty"><h2>{title}</h2><p className="muted">{body}</p></div>
);
export const LoadingState = ({ label = "Loading" }: { label?: string }) => (
  <div role="status" aria-label={label} style={{ display: "grid", gap: 10 }}>
    <div className="skeleton" style={{ width: "60%" }} /><div className="skeleton" /><div className="skeleton" style={{ width: "80%" }} />
  </div>
);
