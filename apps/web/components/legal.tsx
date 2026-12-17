import type { ReactNode } from "react";

/** Plain reading page for the privacy policy and terms. Static, so it works signed out. */
export function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <article className="page narrow legal">
      <header>
        <h1>{title}</h1>
        <p className="muted">Last updated {updated}</p>
      </header>
      {children}
    </article>
  );
}

export const CONTACT_EMAIL = "support@muhsinulusoy.dev";
