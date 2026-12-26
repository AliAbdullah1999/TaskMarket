"use client";

import Link from "next/link";
import { Icon, buttonClass } from "@/components/ui";
import { useEffect } from "react";

// Shown when a page throws unexpectedly (for example, the database is unreachable).
// Error details are logged; users only see a friendly message and a reference code.
export default function Error({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="mx-auto max-w-xl px-5 py-16 sm:px-6 sm:py-24">
      <div className="rounded-3xl border border-line bg-surface px-6 py-12 text-center shadow-card sm:px-10">
      <span aria-hidden="true" className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-rose-50 text-rose-600"><Icon name="alert" className="h-7 w-7" /></span>
      <p className="mt-5 text-[13px] font-semibold text-rose-700">Something went wrong</p>
      <h1 className="mt-2 text-[28px] font-bold leading-tight tracking-[-0.02em] text-slate-950">We couldn&apos;t load this page</h1>
      <p className="mt-3 leading-7 text-slate-600">Please try again in a moment. If the problem continues, contact support{error.digest ? ` and mention reference ${error.digest}` : ""}.</p>
      <div className="mt-6 flex justify-center gap-3">
        <button type="button" onClick={() => retry()} className={buttonClass.primary}>
          Try again
        </button>
        <Link href="/" className={buttonClass.secondary}>
          Go home
        </Link>
      </div>
      </div>
    </main>
  );
}
