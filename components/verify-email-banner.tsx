import Link from "next/link";
import { Icon, buttonClass } from "@/components/ui";

/** Shown on every signed-in page until the member confirms their email address. */
export function VerifyEmailBanner({ email, userType }: { email: string; userType: "CANDIDATE" | "EMPLOYER" }) {
  return (
    <div role="status" className="border-b border-amber-200 bg-amber-50 px-5 py-3 sm:px-6">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <p className="flex items-start gap-2.5 text-sm leading-6 text-amber-950">
          <Icon name="mail" className="mt-1 text-amber-700" />
          <span><span className="font-semibold">Confirm your email address.</span> We sent a 6-digit code to {email}.{" "}
          {userType === "CANDIDATE" ? "Employers cannot find your profile until you confirm it." : "You need to confirm it before you can unlock contact details."}</span>
        </p>
        <Link href="/verify-email" className={`${buttonClass.primary} !min-h-10 !px-4`}>Enter code</Link>
      </div>
    </div>
  );
}
