import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { addAccount } from "@/app/actions/account";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { PasswordInput } from "@/components/password-input";
import { Card, Field, Notice, PageHeader, buttonClass, inputClass } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getLinkedAccount, isLinkRole, otherLinkRole } from "@/lib/services/linked-accounts";

export const metadata: Metadata = { title: "Add an account" };

export default async function AddAccountPage() {
  const user = await requireUser();
  if (!isLinkRole(user.userType)) redirect("/account");
  if (await getLinkedAccount(user)) redirect("/account");
  const role = otherLinkRole(user.userType);
  const employer = role === "EMPLOYER";

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-8 lg:py-10">
      <PageHeader
        eyebrow="Account"
        title={employer ? "Add an employer account" : "Add a worker account"}
        description={employer ? "Search for workers and unlock contacts with the same email and password you use now." : "Create a worker profile that employers can find, with the same email and password you use now."}
      />
      <Card>
        <Notice className="mb-5">
          Your two accounts stay separate: each has its own profile, activity and membership. You sign in with the same email ({user.email}) and password, and switch between them from the account menu.
        </Notice>
        <ActionForm action={addAccount} className="space-y-5">
          {employer ? (
            <Field label="Company name">
              <input name="businessName" required minLength={2} maxLength={120} autoComplete="organization" className={inputClass} />
            </Field>
          ) : null}
          <Field label="Your current password" hint="Asked again to confirm it is you.">
            <PasswordInput name="currentPassword" autoComplete="current-password" />
          </Field>
          <div className="flex flex-wrap gap-3">
            <SubmitButton pendingLabel="Creating account…">{employer ? "Create employer account" : "Create worker account"}</SubmitButton>
            <Link href="/account" className={buttonClass.secondary}>Cancel</Link>
          </div>
        </ActionForm>
      </Card>
    </main>
  );
}
