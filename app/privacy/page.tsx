import type { Metadata } from "next";
import Link from "next/link";
import { ContactLine, LegalPage, LegalSection } from "@/components/legal";
import { APP_NAME, LEGAL_ENTITY, MINIMUM_AGE } from "@/lib/constants";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: `How ${APP_NAME} collects, uses, shares and protects your personal information.`,
};

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      intro={`This policy explains what personal information ${LEGAL_ENTITY} ("${APP_NAME}", "we", "us") collects when you use this website, why we collect it, who can see it, and the choices you have.`}
    >
      <LegalSection id="collect" title="1. Information we collect">
        <p>We collect only what the service needs to work.</p>
        <ul>
          <li><strong>Account details:</strong> your full name, email address, city and Pakistani mobile number. The mobile number is required for workers and optional for employers. Your password is stored only as a salted one-way hash; we cannot read it.</li>
          <li><strong>Worker profile:</strong> the kind of work you want (daily-wage or salaried), your headline, summary, skills, years of experience, and whether your profile is shown to employers.</li>
          <li><strong>CV:</strong> if you choose to upload one, a single PDF file and its file name. A CV usually contains contact details and work history; include only what you are comfortable sharing with an employer who chooses you.</li>
          <li><strong>Employer profile:</strong> your company name, industry, website and description.</li>
          <li><strong>Unlock records:</strong> which worker&apos;s contact details an employer unlocked, when, the fee, and any payment reference. When an employer uses a free replacement, we also keep the reason they gave.</li>
          <li><strong>Plan and payment records:</strong> the plan an employer requested, its dates, and any payment reference the employer or our team entered. If you pay by card, the payment is taken on the page of our payment provider (Safepay); we keep the amount, status and the provider&apos;s reference for the payment. We do not collect or store card numbers or bank account details on this website.</li>
          <li><strong>Technical information:</strong> a sign-in cookie, and short-lived security counters used to limit repeated sign-in attempts. These counters store a one-way hash, not your email or network address. Our hosting provider may keep standard server logs.</li>
        </ul>
      </LegalSection>

      <LegalSection id="use" title="2. How we use your information">
        <ul>
          <li>To create and secure your account, to confirm that your email address is yours, and to sign you in.</li>
          <li>To show workers&apos; technical profiles to employers with an active plan, and to show a worker&apos;s contact details and CV to an employer who has paid the service fee for that worker.</li>
          <li>To review and activate plan requests and service fee payments.</li>
          <li>To send service emails. Workers receive only the code that confirms their email address and, if they ask for one, a password-reset link. Employers also receive notices about their plan and payments. We do not send marketing emails.</li>
          <li>To prevent abuse, investigate misuse, and enforce our <Link href="/terms" className="font-semibold text-brand hover:underline">Terms of Service</Link>.</li>
          <li>To meet legal obligations.</li>
        </ul>
        <p>We do not use your information for advertising, and we do not sell it. The service fee an employer pays is for access through the platform to one worker&apos;s contact details, on the terms described here.</p>
      </LegalSection>

      <LegalSection id="sharing" title="3. Who can see your information">
        <ul>
          <li><strong>The public</strong> cannot see any worker profile or any employer profile. Nothing about you is published on the open web or offered to search engines.</li>
          <li><strong>Employers with an active plan</strong> can see a worker&apos;s technical profile: category, headline, summary, skills, years of experience and city, with a reference number in place of the name. They cannot see the worker&apos;s name, mobile number, email address or CV. Phone numbers, email addresses and links written into a headline, summary or skill are hidden.</li>
          <li><strong>An employer who has paid the service fee for a worker</strong>, or used a free replacement for them, can see that worker&apos;s full name, mobile number, email address and city, and can download their CV if one is uploaded. They keep this access after their plan ends and after the worker hides their profile.</li>
          <li><strong>Workers</strong> cannot see employers&apos; profiles or contact details, and are not told which employers viewed or unlocked their profile. An employer who chooses a worker contacts them directly.</li>
          <li><strong>Other employers</strong> cannot see which workers an employer has unlocked.</li>
          <li><strong>Our administrators</strong> can see account details, plan records, unlock records and replacement reasons to operate the service. Administrative actions are logged.</li>
          <li><strong>Service providers</strong> that host the website and database, and that deliver our emails, process data on our behalf. If you pay by card, our payment provider processes your card details under its own privacy policy.</li>
          <li><strong>Authorities</strong>, where we are required to by applicable law in Pakistan.</li>
        </ul>
        <p>What an employer does with contact details after unlocking them, such as calls, messages or records they keep, happens outside this website. Employers agree in our Terms to use them only to contact the worker about work.</p>
      </LegalSection>

      <LegalSection id="cookies" title="4. Cookies">
        <p>
          We use one essential cookie, which keeps you signed in for up to 14 days. It is marked HttpOnly, so scripts cannot read it, and it is sent only to this website. We do not use advertising or analytics cookies, so there is no cookie banner to accept. If you block this cookie you can still read the public pages, but you cannot sign in.
        </p>
      </LegalSection>

      <LegalSection id="rights" title="5. Your choices and rights">
        <ul>
          <li><strong>See and correct your data:</strong> edit your profile and account details at any time from your account.</li>
          <li><strong>Control your visibility:</strong> workers can turn &quot;Show my profile to employers&quot; off or on from their profile. Turning it off removes you from the search; it does not take your contact details back from an employer who already unlocked them.</li>
          <li><strong>Control your CV:</strong> replace or remove your CV from your profile at any time. Once removed, no employer can download it from us.</li>
          <li><strong>Download your data:</strong> get a copy of your account, profile and plan records from Account settings.</li>
          <li><strong>Delete your account:</strong> permanently delete your account and its data from Account settings.</li>
          <li><strong>Sign out everywhere:</strong> end all sessions on all devices from Account settings.</li>
        </ul>
        <ContactLine purpose="If you need help with any of these, or want to raise a privacy concern" />
      </LegalSection>

      <LegalSection id="retention" title="6. How long we keep information">
        <p>
          We keep your information while your account exists. When you delete your account, your profile, CV, plan records and unlock records are removed from the live database; when a worker deletes their account, employers can no longer see that worker&apos;s contact details on this website, though an employer may have kept a note of them. Copies may remain in backups for a limited time, and we may keep records we are legally required to keep, such as payment records. Security counters expire automatically within a day, email confirmation codes within 30 minutes, and password-reset links within an hour.
        </p>
      </LegalSection>

      <LegalSection id="security" title="7. How we protect information">
        <ul>
          <li>Passwords are stored as salted hashes, never in readable form.</li>
          <li>Access to data is checked on our servers for every request, based on your role, your plan and what you have paid for. A worker&apos;s contact details are sent to an employer&apos;s browser only after the payment for that worker is confirmed.</li>
          <li>Repeated failed sign-in attempts and repeated wrong confirmation codes are temporarily blocked.</li>
          <li>Two-step sign-in is available from Account settings.</li>
          <li>The website is served over encrypted connections (HTTPS) with modern browser security protections.</li>
        </ul>
        <p>No online service can promise perfect security. Use a strong, unique password, and tell us promptly if you believe your account has been accessed without permission.</p>
      </LegalSection>

      <LegalSection id="children" title="8. Age requirement">
        <p>The service is for people aged {MINIMUM_AGE} or over. We do not knowingly collect information from anyone younger.</p>
      </LegalSection>

      <LegalSection id="changes" title="9. Changes to this policy">
        <p>We may update this policy as the service changes. The date at the top shows the latest version. If a change significantly affects how we use your information, we will make that clear on the website.</p>
      </LegalSection>

      <LegalSection id="contact" title="10. Contact us">
        <ContactLine purpose="For any question about this policy or your personal information" />
      </LegalSection>
    </LegalPage>
  );
}
