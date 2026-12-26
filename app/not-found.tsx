import Link from "next/link";
import { Icon, buttonClass } from "@/components/ui";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-xl px-5 py-16 sm:px-6 sm:py-24">
      <div className="rounded-3xl border border-line bg-surface px-6 py-12 text-center shadow-card sm:px-10">
        <span aria-hidden="true" className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-brand-soft text-brand"><Icon name="search" className="h-7 w-7" /></span>
        <p className="mt-5 text-[13px] font-semibold text-brand">404 · Page not found</p>
        <h1 className="mt-2 text-[28px] font-bold leading-tight tracking-[-0.02em] text-slate-950 sm:text-[32px]">We couldn&apos;t find that page</h1>
        <p className="mt-3 leading-7 text-slate-600">It may have been removed, or you may not have access to it.</p>
        <Link href="/" className={`${buttonClass.primary} mt-7`}>Go home</Link>
      </div>
    </main>
  );
}
