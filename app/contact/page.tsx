import type { Metadata } from "next";
import Link from "next/link";
import { FeatureGrid, MarketingHero, MarketingSection, PHOTOS, type Feature } from "@/components/marketing";
import { Icon, buttonClass } from "@/components/ui";
import { APP_NAME, LEGAL_ENTITY, SUPPORT_EMAIL } from "@/lib/constants";

export const metadata: Metadata = {
  title: "Contact",
  description: `How to reach the ${APP_NAME} team with a question, a payment query or a report.`,
};

const topics: Feature[] = [
  { icon: "message", title: "Questions and help", body: "Anything about your account, your profile, the worker search or how the service works." },
  { icon: "wallet", title: "Plans and payments", body: "A payment that has not been confirmed, a receipt, or a question about a plan or a service fee. Include your payment reference." },
  { icon: "eye", title: "Report a problem", body: "Someone asking a worker for money, misuse of contact details, a false profile, or anything else that breaks our terms." },
  { icon: "lock", title: "Privacy and security", body: "A request about your personal information, or a security weakness you have found on the website." },
];

export default function ContactPage() {
  return (
    <main>
      <MarketingHero eyebrow="Contact" title="Get in touch." intro={`Write to the ${APP_NAME} team with a question, a payment query or a report. Many answers are already in the FAQ.`} image={PHOTOS.phone} />

      <section className="mx-auto max-w-7xl px-5 pt-12 sm:px-6">
        <div className="rounded-3xl border border-brand-soft-strong bg-brand-subtle p-6 sm:p-8">
          <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-brand text-white"><Icon name="mail" className="h-5 w-5" /></span>
          <h2 className="mt-4 text-xl font-semibold tracking-tight text-slate-950 sm:text-2xl">Email us</h2>
          {SUPPORT_EMAIL ? (
            <>
              <p className="mt-2 max-w-2xl leading-7 text-slate-700">
                Send your message to <a href={`mailto:${SUPPORT_EMAIL}`} className="font-semibold text-brand hover:underline">{SUPPORT_EMAIL}</a>. Write from the email address on your account, so we can find it, and never send us your password.
              </p>
              <a href={`mailto:${SUPPORT_EMAIL}`} className={`${buttonClass.primary} mt-6`}><Icon name="mail" className="h-4 w-4" />Write an email</a>
            </>
          ) : (
            <p className="mt-2 max-w-2xl leading-7 text-slate-700">Our support address will be published here shortly.</p>
          )}
          {LEGAL_ENTITY !== APP_NAME ? <p className="mt-6 text-sm text-slate-500">{APP_NAME} is operated by {LEGAL_ENTITY}.</p> : null}
        </div>
      </section>

      <MarketingSection title="What you can write to us about">
        <FeatureGrid items={topics} columns={2} />
        <p className="mt-6 text-sm leading-6 text-slate-600">
          Before you write, the <Link href="/faq" className="font-semibold text-brand hover:underline">FAQ</Link> may already have your answer. Security researchers can also use <Link href="/security.txt" className="font-semibold text-brand hover:underline">security.txt</Link>.
        </p>
      </MarketingSection>
    </main>
  );
}
