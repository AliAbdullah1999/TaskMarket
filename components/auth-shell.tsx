import Image from "next/image";
import { Icon } from "@/components/ui";
import { APP_NAME } from "@/lib/constants";

const points = [
  { icon: "users", title: "Find skilled workers", body: "Search technical profiles by skill, city and experience." },
  { icon: "lock", title: "Unlock the contact you choose", body: "Pay a small service fee only for the person you select." },
  { icon: "briefcase", title: "Workers join free", body: "Create one profile and let employers reach you." },
] as const;

/** Pakistan's landmarks, shown under the pitch. Decorative. */
function Landmarks() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none -mx-6 mt-6 mix-blend-multiply"
      // The photo fades out on every side, so it sits in the page background with no visible edge.
      style={{
        maskImage: "linear-gradient(to bottom, transparent, #000 30%, #000 68%, transparent), linear-gradient(to right, transparent, #000 14%, #000 86%, transparent)",
        maskComposite: "intersect",
        WebkitMaskImage: "linear-gradient(to bottom, transparent, #000 30%, #000 68%, transparent), linear-gradient(to right, transparent, #000 14%, #000 86%, transparent)",
        WebkitMaskComposite: "source-in",
      }}
    >
      <Image src="/images/auth-landmarks.jpg" alt="" width={287} height={148} priority className="h-auto w-full opacity-90" />
    </div>
  );
}

/**
 * The frame for sign-up and log-in: the pitch on the left (desktop only), the form on the right.
 */
export function AuthShell({ children, wide = false }: { children: React.ReactNode; wide?: boolean }) {
  return (
    <main className="relative isolate overflow-hidden bg-linear-to-br from-white via-brand-soft/60 to-brand-soft">
      <div aria-hidden="true" className="pointer-events-none absolute -right-40 -top-40 -z-10 h-[30rem] w-[30rem] rounded-full bg-brand/10 blur-2xl" />
      <div aria-hidden="true" className="pointer-events-none absolute -left-32 bottom-0 -z-10 h-72 w-[40rem] rounded-[100%] bg-brand/10 blur-2xl" />
      <div className={`mx-auto grid max-w-7xl gap-10 px-5 py-10 sm:px-6 lg:min-h-[calc(100vh-73px)] lg:items-center lg:gap-14 lg:py-12 ${wide ? "lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]" : "lg:grid-cols-2"}`}>
        <section className="hidden lg:block">
          <div>
            <p className="text-4xl font-bold leading-[1.12] tracking-tight text-slate-950 xl:text-5xl">
              Hire the right person
              <br />
              with <span className="relative whitespace-nowrap italic text-brand">{APP_NAME}
                <svg aria-hidden="true" viewBox="0 0 200 12" preserveAspectRatio="none" className="absolute -bottom-2 left-0 h-2.5 w-full text-brand"><path d="M2 9C60 1 140 1 198 7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" /></svg>
              </span>
            </p>
            <p className="mt-7 max-w-md text-lg leading-7 text-slate-700">Find people by the skills the work needs, and contact the one you choose.</p>
            <ul className="mt-9 space-y-6">
              {points.map((point) => (
                <li key={point.title} className="flex items-center gap-4">
                  <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-brand-soft-strong text-brand"><Icon name={point.icon} className="h-6 w-6" /></span>
                  <span>
                    <span className="block text-base font-semibold text-slate-950">{point.title}</span>
                    <span className="mt-0.5 block text-sm text-slate-600">{point.body}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <Landmarks />
        </section>
        <section className={`mx-auto w-full ${wide ? "max-w-2xl" : "max-w-md"}`}>{children}</section>
      </div>
    </main>
  );
}

/** The white card that holds an auth form, with its centred heading. */
export function AuthCard({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div className="rounded-3xl border border-white bg-white p-6 shadow-[0_24px_60px_-20px_rgb(16_60_36/0.25)] sm:p-9">
      <h1 className="text-center text-3xl font-bold tracking-tight text-slate-950">{title}</h1>
      <p className="mt-2 text-center text-[15px] text-slate-600">{subtitle}</p>
      {children}
    </div>
  );
}
