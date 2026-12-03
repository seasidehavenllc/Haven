import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/Legal";
import { COMPANY, CONTACT_EMAIL, LEGAL_UPDATED } from "@/lib/legal";

export const metadata: Metadata = { title: "Help & support · Haven" };

/** The App Store's Support URL points here. */
export default function Support() {
  return (
    <LegalPage title="Help & support" updated={LEGAL_UPDATED}>
      <p>
        Need help with an order, your account, or selling on Haven? Email{" "}
        <a className="underline" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> and we&rsquo;ll get back to you.
      </p>

      <h2>Orders and shipping</h2>
      <ul>
        <li>Your orders and tracking are under <b>My orders</b> in the app or on the website.</li>
        <li>For a problem with an item, message the seller first from their profile. If it isn&rsquo;t sorted out, email us with your order number.</li>
        <li>Payments are handled by Stripe. Haven never sees your full card number.</li>
      </ul>

      <h2>Safety</h2>
      <ul>
        <li>Report a person, video, comment, chat message, live show or listing from its &bull;&bull;&bull; menu, or long-press a chat message. We review reports within 24 hours.</li>
        <li>Block anyone from their profile so you don&rsquo;t see each other.</li>
      </ul>

      <h2>Your account</h2>
      <ul>
        <li>Delete your account any time in the app (Settings &rarr; Delete account) or on the website (<Link href="/settings/account" className="underline">Settings &rarr; Account</Link>).</li>
        <li>Read our <Link href="/terms" className="underline">Terms</Link> and <Link href="/privacy" className="underline">Privacy policy</Link>.</li>
      </ul>

      <p className="text-sm text-muted">Haven is run by {COMPANY}.</p>
    </LegalPage>
  );
}
