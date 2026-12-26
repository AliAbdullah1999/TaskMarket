import Image from "next/image";
import { Icon } from "@/components/ui";
import { APP_NAME } from "@/lib/constants";

/** The pitch beside the form. Workers and employers come for different things, so each gets their own. */
const pitches = {
  employer: {
    lead: "Hire the right person",
    intro: "Find people by the skills the work needs, and contact the one you choose.",
    points: [
      { icon: "users", title: "Find skilled workers", body: "Search technical profiles by skill, city and experience." },
      { icon: "lock", title: "Unlock the contact you choose", body: "Pay a small service fee only for the person you select." },
      { icon: "briefcase", title: "Workers join free", body: "Create one profile and let employers reach you." },
    ],
  },
  worker: {
    lead: "Get found for your skills",
    intro: "Create one profile, and employers who need your skills can contact you.",
    points: [
      { icon: "user", title: "Free for workers", body: "You never pay to register or to be found, and we take no share of your wages." },
      { icon: "briefcase", title: "Daily-wage or salaried", body: "Say which kind of work you want, and list your skills and experience." },
      { icon: "lock", title: "Your number stays private", body: "Only an employer who pays to contact you sees your name and mobile number." },
    ],
  },
} as const;

/** Pakistan's landmarks, shown under the pitch. Decorative. */
function Landmarks() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none mt-12 mix-blend-multiply"
      // The photo fades out on every side, so it sits in the page background with no visible edge.
      style={{
        maskImage: "linear-gradient(to bottom, transparent, #000 30%, #000 68%, transparent), linear-gradient(to right, transparent, #000 14%, #000 86%, transparent)",
        maskComposite: "intersect",
        WebkitMaskImage: "linear-gradient(to bottom, transparent, #000 30%, #000 68%, transparent), linear-gradient(to right, transparent, #000 14%, #000 86%, transparent)",
        WebkitMaskComposite: "source-in",
      }}
    >
      <Image src="/images/auth-landmarks.jpg" alt="" width={287} height={148} priority className="h-auto w-full opacity-70 saturate-[0.35]" />
    </div>
  );
}

/**
 * The frame for sign-up and log-in: the pitch on the left (desktop only), the form on the right.
 */
export function AuthShell({ children, wide = false, audience = "employer" }: { children: React.ReactNode; wide?: boolean; audience?: keyof typeof pitches }) {
  const pitch = pitches[audience];
  return (
    <main className="bg-linear-to-b from-surface via-background to-background">
      <div className={`mx-auto grid max-w-7xl gap-10 px-5 py-12 sm:px-6 lg:min-h-[calc(100vh-73px)] lg:items-center lg:gap-20 lg:py-16 ${wide ? "lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]" : "lg:grid-cols-2"}`}>
        <section className="hidden max-w-lg lg:block">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand">{APP_NAME}</p>
          <p className="mt-5 text-4xl font-semibold leading-[1.1] tracking-[-0.02em] text-slate-950 xl:text-5xl">{pitch.lead}.</p>
          <p className="mt-6 text-lg leading-[1.6] text-slate-600">{pitch.intro}</p>
          <ul className="mt-10 divide-y divide-line border-y border-line">
            {pitch.points.map((point) => (
              <li key={point.title} className="flex items-start gap-4 py-5">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand"><Icon name={point.icon} className="h-5 w-5" /></span>
                <span>
                  <span className="block font-semibold text-slate-950">{point.title}</span>
                  <span className="mt-1 block text-[15px] leading-6 text-slate-600">{point.body}</span>
                </span>
              </li>
            ))}
          </ul>
          <Landmarks />
        </section>
        <section className={`mx-auto w-full ${wide ? "max-w-2xl" : "max-w-md"}`}>{children}</section>
      </div>
    </main>
  );
}

/** The card that holds an auth form, with its heading. */
export function AuthCard({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-surface p-7 shadow-raised ring-1 ring-line/70 sm:p-10">
      <h1 className="text-3xl font-semibold tracking-tight text-slate-950">{title}</h1>
      <p className="mt-2 leading-[1.6] text-slate-600">{subtitle}</p>
      {children}
    </div>
  );
}
