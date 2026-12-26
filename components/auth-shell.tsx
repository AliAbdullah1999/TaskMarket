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

/** Pakistan's landmarks, drawn faintly along the foot of the navy panel. Decorative. */
function Landmarks() {
  const fade = "linear-gradient(to bottom, transparent, #000 35%, #000 70%, transparent), linear-gradient(to right, transparent, #000 12%, #000 88%, transparent)";
  return (
    <div aria-hidden="true" className="pointer-events-none mt-10 mix-blend-luminosity" style={{ maskImage: fade, maskComposite: "intersect", WebkitMaskImage: fade, WebkitMaskComposite: "source-in" }}>
      <Image src="/images/auth-landmarks.jpg" alt="" width={287} height={148} priority className="h-auto w-full opacity-35" />
    </div>
  );
}

/**
 * The frame for sign-up and log-in: the pitch on a deep navy panel on the left (desktop only),
 * the form on the right.
 */
export function AuthShell({ children, wide = false, audience = "employer" }: { children: React.ReactNode; wide?: boolean; audience?: keyof typeof pitches }) {
  const pitch = pitches[audience];
  return (
    <main>
      <div className={`mx-auto grid max-w-7xl gap-8 px-4 py-8 sm:px-6 lg:min-h-[calc(100vh-73px)] lg:items-center lg:gap-14 lg:py-12 ${wide ? "lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]" : "lg:grid-cols-2"}`}>
        <section className="hidden rounded-3xl bg-brand-deep p-10 lg:block xl:p-12">
          <p className="text-sm font-semibold text-accent">{APP_NAME} · Skills first. Connect directly.</p>
          <p className="mt-4 text-[32px] font-semibold leading-[1.14] tracking-[-0.02em] text-white xl:text-[36px]">{pitch.lead}.</p>
          <p className="mt-4 text-[17px] leading-[1.6] text-brand-soft-strong">{pitch.intro}</p>
          <ul className="mt-8 space-y-5">
            {pitch.points.map((point) => (
              <li key={point.title} className="flex items-start gap-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand text-white"><Icon name={point.icon} className="h-5 w-5" /></span>
                <span>
                  <span className="block font-semibold text-white">{point.title}</span>
                  <span className="mt-0.5 block text-[15px] leading-6 text-brand-soft-strong">{point.body}</span>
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
    <div className="rounded-3xl border border-line bg-surface p-6 shadow-card sm:p-9">
      <h1 className="text-[27px] font-semibold leading-tight tracking-tight text-slate-950 sm:text-[30px]">{title}</h1>
      <p className="mt-2 leading-[1.6] text-slate-600">{subtitle}</p>
      {children}
    </div>
  );
}
