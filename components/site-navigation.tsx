"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { switchAccount } from "@/app/actions/account";
import { logout } from "@/app/actions/auth";
import { Avatar, Icon } from "@/components/ui";
import { NavBadge } from "@/components/workspace-sidebar";
import { initials } from "@/lib/format";
import { activeHref, groupNavigation, type NavItem } from "@/lib/navigation";

export type AccountSummary = { fullName: string; email: string; role: string; links: { href: string; label: string }[]; /** The person's other account on this email: switch to it, or offer to add it. */ other: { exists: boolean; label: string; detail: string } | null };

/** The signed-in user's chip in the header. Opens a small panel with account links and log out. */
function AccountMenu({ account }: { account: AccountSummary }) {
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={container} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="account-menu"
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-11 items-center gap-2.5 rounded-full py-1 pl-1 pr-3 text-left hover:bg-brand-soft aria-expanded:bg-brand-soft"
      >
        <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-deep text-xs font-semibold text-white">{initials(account.fullName)}</span>
        <span className="max-w-40 leading-tight">
          <span className="block truncate text-sm font-semibold text-slate-900">{account.fullName}</span>
          <span className="block text-xs text-slate-500">{account.role}</span>
        </span>
        <Icon name="chevron-down" className={`h-4 w-4 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} />
        <span className="sr-only">Account menu</span>
      </button>
      {/* Always rendered, so log out is reachable before the page's scripts have loaded. */}
      <div id="account-menu" hidden={!open} className="absolute right-0 top-full z-40 mt-2 w-64 overflow-hidden rounded-2xl border border-line bg-surface shadow-menu">
        <div className="border-b border-line px-4 py-3">
          <p className="truncate text-sm font-semibold text-slate-900">{account.fullName}</p>
          <p className="mt-0.5 truncate text-[13px] text-slate-500">{account.email}</p>
        </div>
        <nav aria-label="Account" className="p-1.5">
          {account.links.map((link) => (
            <Link key={link.href} href={link.href} onClick={() => setOpen(false)} className="flex min-h-10 items-center rounded-lg px-3 text-sm font-medium text-slate-700 hover:bg-surface-sunken hover:text-slate-950">
              {link.label}
            </Link>
          ))}
        </nav>
        {account.other ? (
          <div className="border-t border-line p-1.5">
            {account.other.exists ? (
              <form action={switchAccount}>
                <button type="submit" className="flex w-full flex-col rounded-lg px-3 py-2 text-left hover:bg-surface-sunken">
                  <span className="text-sm font-medium text-slate-800">{account.other.label}</span>
                  <span className="truncate text-[13px] text-slate-500">{account.other.detail}</span>
                </button>
              </form>
            ) : (
              <Link href="/account/add" onClick={() => setOpen(false)} className="flex flex-col rounded-lg px-3 py-2 hover:bg-surface-sunken">
                <span className="text-sm font-medium text-slate-800">{account.other.label}</span>
                <span className="text-[13px] text-slate-500">{account.other.detail}</span>
              </Link>
            )}
          </div>
        ) : null}
        <form action={logout} className="border-t border-line p-1.5">
          <button type="submit" className="flex min-h-10 w-full items-center rounded-lg px-3 text-left text-sm font-medium text-slate-700 hover:bg-surface-sunken hover:text-slate-950">
            Log out
          </button>
        </form>
      </div>
    </div>
  );
}

export function SiteNavigation({ links, account }: { links: NavItem[]; account: AccountSummary | null }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const current = activeHref(links, pathname);
  const authenticated = Boolean(account);
  // Signed-in users get the workspace sidebar from lg up; below that the menu button carries navigation.
  // Guests see their links from md up: on a second row until lg, where they fit beside the logo and the sign-in buttons.
  const menuBreakpoint = authenticated ? "lg:hidden" : "md:hidden";
  const waiting = links.reduce((sum, link) => sum + (link.badge ?? 0), 0);
  const inbox = authenticated ? links.find((link) => link.href === "/notifications") : undefined;

  return (
    <>
      {!authenticated ? (
        <nav aria-label="Main navigation" className="hidden items-center gap-1 text-sm font-medium text-slate-600 md:order-last md:col-span-full md:-mx-3 md:flex lg:order-none lg:col-auto lg:mx-0 lg:justify-center">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              aria-current={current === link.href ? "page" : undefined}
              className="whitespace-nowrap rounded-lg px-3 py-2 text-slate-700 hover:text-brand xl:px-3.5 aria-[current=page]:font-semibold aria-[current=page]:text-brand"
            >
              {link.label}
            </Link>
          ))}
        </nav>
      ) : <div aria-hidden="true" className="hidden md:block" />}

      <div className="flex items-center justify-end gap-2">
        {inbox ? (
          <Link href={inbox.href} aria-label={inbox.badge ? `Notifications, ${inbox.badge} unread` : "Notifications"} className="relative inline-flex h-11 w-11 items-center justify-center rounded-full text-slate-600 hover:bg-brand-soft hover:text-brand">
            <Icon name="bell" className="h-5 w-5" />
            {inbox.badge ? <span aria-hidden="true" className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full bg-rose-600 ring-2 ring-white" /> : null}
          </Link>
        ) : null}
        <div className="hidden items-center gap-2 md:flex">
          {account ? (
            <AccountMenu account={account} />
          ) : (
            <>
              <Link href="/login" className="inline-flex min-h-10 items-center rounded-lg border border-brand/45 bg-surface px-4 py-2 text-sm font-semibold text-brand hover:border-brand hover:bg-brand-soft">
                Log in
              </Link>
              <Link href="/signup" className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-strong">
                Sign up
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          className={`relative inline-flex h-11 w-11 items-center justify-center rounded-lg border border-line bg-surface text-slate-700 hover:bg-surface-muted ${menuBreakpoint}`}
          aria-label={open ? "Close navigation menu" : "Open navigation menu"}
          aria-expanded={open}
          aria-controls="mobile-site-navigation"
          onClick={() => setOpen((value) => !value)}
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className="h-5 w-5">
            {open ? <path d="M6 6l12 12M18 6 6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
          </svg>
          {waiting && !open ? <span className="absolute -right-1 -top-1 h-3 w-3 rounded-full bg-rose-600 ring-2 ring-white"><span className="sr-only">{waiting} waiting</span></span> : null}
        </button>
      </div>

      {open ? (
        <div id="mobile-site-navigation" className={`absolute inset-x-0 top-full max-h-[calc(100vh-73px)] overflow-y-auto border-b border-line bg-surface p-4 shadow-menu ${menuBreakpoint}`}>
          <nav aria-label="Mobile navigation" className="mx-auto grid max-w-7xl gap-1">
            {account ? (
              <div className="mb-2 flex items-center gap-3 border-b border-line px-2 pb-4 md:hidden">
                <Avatar name={account.fullName} size="sm" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900">{account.fullName}</p>
                  <p className="truncate text-[13px] text-slate-500">{account.email}</p>
                </div>
              </div>
            ) : null}
            {groupNavigation(links).map((section, index) => (
              <div key={section.title ?? index} className="grid gap-1">
                {section.title ? <p className={`px-4 text-xs font-semibold text-slate-500 ${index ? "mt-3" : ""}`}>{section.title}</p> : null}
                {section.items.map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    onClick={() => setOpen(false)}
                    aria-current={current === link.href ? "page" : undefined}
                    className="flex items-center justify-between gap-3 rounded-lg px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-surface-sunken hover:text-slate-950 aria-[current=page]:bg-brand-soft aria-[current=page]:text-brand-ink"
                  >
                    {link.label}
                    {link.badge ? <NavBadge count={link.badge} /> : null}
                  </Link>
                ))}
              </div>
            ))}
            {account ? <div className="mt-2 md:hidden">{account.other ? (
          <div className="border-t border-line p-1.5">
            {account.other.exists ? (
              <form action={switchAccount}>
                <button type="submit" className="flex w-full flex-col rounded-lg px-3 py-2 text-left hover:bg-surface-sunken">
                  <span className="text-sm font-medium text-slate-800">{account.other.label}</span>
                  <span className="truncate text-[13px] text-slate-500">{account.other.detail}</span>
                </button>
              </form>
            ) : (
              <Link href="/account/add" onClick={() => setOpen(false)} className="flex flex-col rounded-lg px-3 py-2 hover:bg-surface-sunken">
                <span className="text-sm font-medium text-slate-800">{account.other.label}</span>
                <span className="text-[13px] text-slate-500">{account.other.detail}</span>
              </Link>
            )}
          </div>
        ) : null}</div> : null}
            {authenticated ? (
              <form action={logout} className="border-t border-line pt-2 md:hidden">
                <button type="submit" className="w-full rounded-lg px-4 py-3 text-left text-sm font-semibold text-slate-600 hover:bg-surface-sunken">
                  Log out
                </button>
              </form>
            ) : (
              <div className="grid grid-cols-2 gap-2 border-t border-line pt-3">
                <Link href="/login" onClick={() => setOpen(false)} className="rounded-lg border border-line bg-surface px-4 py-3 text-center text-sm font-semibold text-slate-700">
                  Log in
                </Link>
                <Link href="/signup" onClick={() => setOpen(false)} className="rounded-lg bg-brand px-4 py-3 text-center text-sm font-semibold text-white">
                  Sign up
                </Link>
              </div>
            )}
          </nav>
        </div>
      ) : null}
    </>
  );
}
