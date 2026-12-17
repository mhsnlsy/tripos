import type { Metadata } from "next";
import Link from "next/link";
import { CONTACT_EMAIL, LegalPage } from "../../components/legal";

export const metadata: Metadata = { title: "Terms of use" };

export default function Terms() {
  return (
    <LegalPage title="Terms of use" updated="December 17, 2026">
      <p>By using TripOS you agree to these terms. If you don&apos;t agree, please don&apos;t use the service.</p>

      <h2>The service</h2>
      <p>TripOS helps you find and keep places from things you share, and plan trips with them. It is offered free of charge, as is, and may change or stop.</p>

      <h2>Found places can be wrong</h2>
      <p>Places are found automatically from text, speech and maps data. Check a place&apos;s details, opening hours and safety yourself before you rely on them.</p>

      <h2>Your content</h2>
      <p>You keep the rights to what you share and save. You let TripOS process it only to provide the service. Share only content you are allowed to share, and don&apos;t use TripOS for anything unlawful or to harm others.</p>

      <h2>Your account</h2>
      <p>Keep your sign-in details safe. You can delete your account at any time from Profile. We may suspend accounts that misuse the service.</p>

      <h2>Privacy</h2>
      <p>How we handle your data is described in the <Link href="/privacy">privacy policy</Link>.</p>

      <h2>Contact</h2>
      <p><a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a></p>
    </LegalPage>
  );
}
