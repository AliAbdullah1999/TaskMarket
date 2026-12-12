import { Icon } from "@/components/ui";

/** A Pakistani mobile number as WhatsApp expects it: digits only, with the country code. Null if it does not look like one. */
export function whatsappNumber(phone: string | null | undefined) {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (/^03\d{9}$/.test(digits)) return `92${digits.slice(1)}`;
  if (/^923\d{9}$/.test(digits)) return digits;
  return null;
}

const actionClass = "inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-semibold active:translate-y-px";

/**
 * The ways to reach an unlocked worker, as large buttons: call, WhatsApp and email.
 * The number and address are also shown as text by the caller, so they can be read and copied.
 */
export function ContactActions({ phone, email, compact = false }: { phone: string | null; email: string; compact?: boolean }) {
  const whatsapp = whatsappNumber(phone);
  return (
    <div className={`flex flex-wrap gap-2 ${compact ? "" : "mt-5"}`}>
      {phone ? (
        <a href={`tel:${phone}`} className={`${actionClass} border-transparent bg-linear-to-b from-brand to-brand-strong text-white shadow-sm shadow-brand/30 hover:from-brand-strong`}>
          <Icon name="phone" className="h-4 w-4" />Call
        </a>
      ) : null}
      {whatsapp ? (
        <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noopener noreferrer" className={`${actionClass} border-slate-300 bg-white text-slate-800 hover:border-slate-400 hover:bg-slate-50`}>
          <Icon name="message" className="h-4 w-4" />WhatsApp
        </a>
      ) : null}
      <a href={`mailto:${email}`} className={`${actionClass} border-slate-300 bg-white text-slate-800 hover:border-slate-400 hover:bg-slate-50`}>
        <Icon name="mail" className="h-4 w-4" />Email
      </a>
    </div>
  );
}
