import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { connection } from "next/server";
import { SiteFooter, SiteHeader } from "@/components/site-header";
import { VerifyEmailBanner } from "@/components/verify-email-banner";
import { WorkspaceSidebar } from "@/components/workspace-sidebar";
import { getCurrentUser } from "@/lib/auth";
import { APP_NAME } from "@/lib/constants";
import { hasDatabaseConfig } from "@/lib/db";
import { getNavBadges, getSidebarPlan } from "@/lib/nav-badges";
import { touchLastActive } from "@/lib/services/freshness";
import "./globals.css";

// Downloaded at build time and served from this site, so every device shows the same typeface
// and no request goes to Google. globals.css reads it through --font-inter.
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  title: { default: `${APP_NAME} — Find skilled workers across Pakistan`, template: `%s · ${APP_NAME}` },
  description: "Skills first. Connect directly. Search workers by skill, from daily-wage tasks to salaried roles, choose the person who fits and contact them directly.",
  applicationName: APP_NAME,
  openGraph: { siteName: APP_NAME, type: "website", locale: "en_PK", title: `${APP_NAME} — Find skilled people. Connect directly.`, description: "Search worker profiles by skill, city and experience. Contact details stay private until an employer unlocks them." },
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Every page is per-user (session header) and database-backed, so never prerender.
  await connection();
  const user = await getCurrentUser();
  // "Active this week" in worker search comes from here; at most one write an hour per member.
  if (user) await touchLastActive(user);
  const [badges, plan] = await Promise.all([getNavBadges(user), getSidebarPlan(user)]);
  return (
    <html lang="en" className={`${inter.variable} h-full antialiased`} data-scroll-behavior="smooth">
      <body className="flex min-h-full flex-col bg-background text-foreground" suppressHydrationWarning>
        {hasDatabaseConfig ? (
          <>
            <SiteHeader user={user} badges={badges} />
            <div className="flex flex-1">
              {user ? <WorkspaceSidebar userType={user.userType} badges={badges} plan={plan} /> : null}
              <div className="flex min-w-0 flex-1 flex-col">
                {user && !user.emailVerifiedAt && (user.userType === "CANDIDATE" || user.userType === "EMPLOYER") ? (
                  <VerifyEmailBanner email={user.email} userType={user.userType} />
                ) : null}
                <div className="flex-1">{children}</div>
                {!user ? <SiteFooter /> : null}
              </div>
            </div>
          </>
        ) : (
          <SetupNotice />
        )}
      </body>
    </html>
  );
}

function SetupNotice() {
  return (
    <main className="mx-auto max-w-xl px-6 py-24">
      <p className="text-sm font-semibold text-brand">Almost ready</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight text-slate-950">Database not configured</h1>
      <p className="mt-3 leading-7 text-slate-600">
        Copy <code className="rounded bg-slate-200 px-1">.env.example</code> to <code className="rounded bg-slate-200 px-1">.env</code>, set{" "}
        <code className="rounded bg-slate-200 px-1">DATABASE_URL</code>, then run:
      </p>
      <pre className="mt-5 overflow-x-auto rounded-2xl bg-brand-deep p-5 text-sm leading-7 text-white shadow-raised">
        npm run prisma:push{"\n"}npm run prisma:seed{"\n"}npm run dev
      </pre>
    </main>
  );
}
