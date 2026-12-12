import type { Metadata } from "next";
import Link from "next/link";
import { ContactLine, LegalPage, LegalSection } from "@/components/legal";
import { APP_NAME, EMPLOYER_PLAN_ACCESS, EMPLOYER_PLAN_ORDER, LEGAL_ENTITY, MEMBERSHIP_PERIOD, MINIMUM_AGE, PLANS, RENEWAL_WINDOW_DAYS } from "@/lib/constants";
import { formatPKR } from "@/lib/format";
import { MAX_REPLACEMENTS } from "@/lib/services/unlocks";

export const metadata: Metadata = {
  title: "Terms of Service",
  description: `The rules for using ${APP_NAME} as a worker or an employer.`,
};

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of Service"
      intro={`These terms are an agreement between you and ${LEGAL_ENTITY} ("${APP_NAME}", "we", "us"). By creating an account or using this website, you agree to them. If you do not agree, please do not use the service.`}
    >
      <LegalSection id="service" title="1. What the service is">
        <p>
          {APP_NAME} helps employers find workers by skill. Workers register a profile that describes their skills and experience. Employers with a plan search those profiles and pay a service fee to see the contact details of the worker they choose, then contact that worker themselves.
        </p>
        <p>
          It is not a job board: employers do not publish vacancies here, and workers do not search or apply for jobs. We provide the platform only. We are not an employer, a recruitment or staffing agency, or a party to any arrangement between a worker and an employer. We do not guarantee that a worker will be contacted or find work, or that an employer will find a suitable person.
        </p>
      </LegalSection>

      <LegalSection id="eligibility" title="2. Who can use it">
        <ul>
          <li>You must be at least {MINIMUM_AGE} years old.</li>
          <li>You must give accurate information and keep it up to date.</li>
          <li>One email address may hold one worker account and one employer account. Do not create other accounts to get around plan limits, service fees or a suspension.</li>
        </ul>
      </LegalSection>

      <LegalSection id="account" title="3. Your account">
        <ul>
          <li>You confirm your email address with a code we send you. Some features need a confirmed address.</li>
          <li>You are responsible for keeping your password confidential and for activity on your account.</li>
          <li>Tell us promptly if you think someone else has accessed your account.</li>
          <li>You can delete your account at any time from Account settings.</li>
        </ul>
      </LegalSection>

      <LegalSection id="workers" title="4. Rules for workers">
        <ul>
          <li>Using {APP_NAME} is free for workers. We never charge you, and you should never pay an employer or anyone else for a job, an interview or an introduction. Report anyone who asks.</li>
          <li>Your profile must be truthful and describe your own skills and experience. Choose the category that fits the work you want: daily-wage or task work, or a salaried job.</li>
          <li>You must give a working mobile number. It is how an employer who chooses you will reach you.</li>
          <li>Employers see your skills, experience, summary, city and category. They do not see your name, mobile number, email address or CV until they pay the service fee for you, as described in our <Link href="/privacy" className="font-semibold text-brand hover:underline">Privacy Policy</Link>. Do not write contact details in your headline, summary or skills; we hide them there.</li>
          <li>Your profile is shown to employers unless you turn that off on your profile page. Turning it off stops new employers from finding you; an employer who has already paid for your contact details keeps them.</li>
          <li>You cannot contact employers through the platform. An employer who chooses you will call or email you directly. We do not send you notifications about this.</li>
          <li>Whether you accept any work, and on what wages and terms, is your decision and is agreed between you and the employer.</li>
        </ul>
      </LegalSection>

      <LegalSection id="employers" title="5. Rules for employers">
        <ul>
          <li>Use the platform only to find people for genuine work that you are authorized to offer and that is lawful in Pakistan.</li>
          <li>Use a worker&apos;s contact details only to contact that worker about work with you. Do not sell them, pass them to third parties, add them to marketing lists, or publish them.</li>
          <li>You must not charge workers any fee, and you must not use the platform for multi-level marketing, unlawful work, or anything misleading.</li>
          <li>Do not choose or reject workers on the basis of religion, gender, marital or family status, ethnicity, disability or any other characteristic protected by law.</li>
          <li>Do not try to obtain workers&apos; contact details without paying the service fee, for example by scraping or by asking us or others for them.</li>
          <li>Wages, working conditions and the terms of any engagement are your responsibility and are agreed directly with the worker. You are responsible for complying with employment, wage and safety laws.</li>
        </ul>
      </LegalSection>

      <LegalSection id="conduct" title="6. Things you must not do">
        <ul>
          <li>Post false, offensive, defamatory, discriminatory or unlawful content.</li>
          <li>Impersonate another person or organization.</li>
          <li>Collect other users&apos; information by scraping or automated means.</li>
          <li>Try to access accounts or data that are not yours, probe or disrupt the service, or get around security measures, plan limits or service fees.</li>
          <li>Use the platform for anything other than genuinely finding workers or being found for work.</li>
        </ul>
      </LegalSection>

      <LegalSection id="plans" title="7. Employer plans">
        <p>Workers pay nothing. Employers need an active plan to search worker profiles. Each plan runs for one {MEMBERSHIP_PERIOD}.</p>
        <ul>
          {EMPLOYER_PLAN_ORDER.map((plan) => (
            <li key={plan}>
              <strong>{PLANS[plan].name}:</strong> {formatPKR(PLANS[plan].price)} per {MEMBERSHIP_PERIOD}. {EMPLOYER_PLAN_ACCESS[plan].workTypes.includes("SALARIED") ? "Search daily-wage workers and salaried workers." : "Search daily-wage and task workers only."}
            </li>
          ))}
          <li>You can pay in one of two ways, depending on what is offered on the pricing page. (a) By card, on the secure page of our payment provider: the plan starts when the provider confirms the payment to us. We never receive or store your card number. (b) By bank transfer or mobile wallet, through the channel our team provides: the plan starts only after an administrator confirms your payment.</li>
          <li>Plans do not renew automatically and no card is charged again. You can renew in the last {RENEWAL_WINDOW_DAYS} days of a plan. Access to the search ends when the period ends.</li>
          <li>You can move to a higher plan at any time. It starts at once and runs a full {MEMBERSHIP_PERIOD} at its full price; time left on the earlier plan is not refunded or credited.</li>
          <li>Contact details you have already unlocked stay in your account after your plan ends.</li>
        </ul>
      </LegalSection>

      <LegalSection id="fees" title="8. Service fees and replacements">
        <ul>
          <li>To see a worker&apos;s name, mobile number, email address and CV, you pay a service fee for that worker. The fee is set by the worker&apos;s category and your plan; the amount is shown on the worker&apos;s profile before you pay.</li>
          <li><strong>Daily-wage or task worker:</strong> {formatPKR(EMPLOYER_PLAN_ACCESS.EMPLOYER_GROWTH.fees.DAILY_WAGE)} per worker.</li>
          <li><strong>Salaried worker:</strong> {formatPKR(EMPLOYER_PLAN_ACCESS.EMPLOYER_GROWTH.fees.SALARIED)} per hiring on {PLANS.EMPLOYER_GROWTH.name}, and {formatPKR(EMPLOYER_PLAN_ACCESS.EMPLOYER_BUSINESS.fees.SALARIED)} per hiring on {PLANS.EMPLOYER_BUSINESS.name}. Salaried workers are not available on {PLANS.EMPLOYER_BASIC.name}.</li>
          <li><strong>Replacements:</strong> if a salaried hiring does not work out, you may replace the worker with another salaried worker {MAX_REPLACEMENTS} times at no charge. You must state the reason each time. After {MAX_REPLACEMENTS} replacements, a further worker is a new hiring and the service fee applies again. Replacements do not apply to daily-wage workers. We may refuse or withdraw replacements that are used to obtain several workers for the price of one.</li>
          <li>The fee is paid by card or by transfer, in the same way as a plan. With a transfer, the contact details appear only after an administrator confirms your payment.</li>
          <li>The service fee is for access to the worker&apos;s contact details. It is not a wage, a deposit, or a guarantee that the worker will accept, start or continue the work.</li>
          <li>If we cannot confirm a payment, the request is rejected and nothing is unlocked. Once a plan has started or contact details have been shown, the payment is not refundable, except where the law requires otherwise.</li>
          <li>We may change prices, fees or plan features for the future. Changes do not affect a plan period that has already started or a fee already paid.</li>
        </ul>
      </LegalSection>

      <LegalSection id="between" title="9. Between the employer and the worker">
        <p>
          Once contact details are unlocked, everything that follows happens outside {APP_NAME}: the conversation, any interview or trial, the decision to hire, the wage or salary and how it is paid, working hours and conditions, and any dispute. We take no part in these, we do not handle wages, and we are not responsible for what either side does or fails to do.
        </p>
      </LegalSection>

      <LegalSection id="content" title="10. Your content">
        <p>
          You keep ownership of the content you submit, such as your profile and CV. You give us permission to store, display and share it as needed to run the service, for example showing a worker&apos;s technical profile to employers with a plan, and the worker&apos;s contact details and CV to an employer who has paid the service fee. You confirm that you have the right to submit it.
        </p>
      </LegalSection>

      <LegalSection id="moderation" title="11. Suspension and removal">
        <p>
          We may remove content, or suspend or close an account, if we reasonably believe these terms have been broken, the law requires it, or it is needed to protect other users or the service. Where practical we will tell you why.
        </p>
      </LegalSection>

      <LegalSection id="disclaimer" title="12. No guarantees">
        <p>
          The service is provided &quot;as is&quot;. We confirm email addresses, but we do not verify workers&apos; identities, skills, experience or background, and we do not verify employers or the work they offer. We are not responsible for the accuracy of what users submit, the conduct of any user, or the outcome of any contact or hiring. Use your own judgement: employers should check a worker&apos;s skills and references, and workers should take care before meeting anyone or accepting work.
        </p>
      </LegalSection>

      <LegalSection id="liability" title="13. Limit of liability">
        <p>
          To the extent the law allows, we are not liable for indirect or consequential losses, lost profits, or lost opportunities arising from your use of the service. Our total liability to you for any claim is limited to the amount you paid us in plan charges and service fees in the three months before the claim arose. Nothing in these terms limits liability that cannot be limited by law.
        </p>
      </LegalSection>

      <LegalSection id="law" title="14. Governing law">
        <p>These terms are governed by the laws of the Islamic Republic of Pakistan, and the courts of Pakistan have jurisdiction over any dispute.</p>
      </LegalSection>

      <LegalSection id="changes" title="15. Changes to these terms">
        <p>We may update these terms as the service changes. The date at the top shows the latest version. If you keep using the service after a change takes effect, you accept the updated terms.</p>
      </LegalSection>

      <LegalSection id="contact" title="16. Contact and reporting">
        <ContactLine purpose="To ask a question about these terms, or to report misuse of contact details, a request for payment from a worker, a user, or a security problem" />
      </LegalSection>
    </LegalPage>
  );
}
