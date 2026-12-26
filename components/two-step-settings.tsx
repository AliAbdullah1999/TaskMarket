import QRCode from "qrcode";
import { cancelTwoStep, confirmTwoStep, disableTwoStep, startTwoStep } from "@/app/actions/account";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { PasswordInput } from "@/components/password-input";
import { Badge, Card, Field, Notice, inputClass } from "@/components/ui";
import { formatDate } from "@/lib/format";
import type { TwoFactorState } from "@/lib/services/two-factor";

/** Account-settings card for turning two-step sign-in (authenticator app) on and off. */
export async function TwoStepSettings({ state, required, notice }: { state: TwoFactorState; required: boolean; notice?: string }) {
  return (
    <Card id="two-step">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-semibold text-slate-950">Two-step sign-in</h2>
        {state.status === "on" ? <Badge tone="green">On</Badge> : <Badge tone="slate">Off</Badge>}
      </div>
      {notice === "on" ? (
        <Notice tone="success" className="mt-4">Two-step sign-in is on. From now on, signing in needs your password and a code from your authenticator app.</Notice>
      ) : notice === "off" ? (
        <Notice tone="info" className="mt-4">Two-step sign-in is off. Signing in now needs only your password.</Notice>
      ) : notice === "required" && state.status !== "on" ? (
        <Notice tone="warning" className="mt-4">Administrator accounts must use two-step sign-in. Set it up here to open the admin console.</Notice>
      ) : null}

      {state.status === "off" ? (
        <>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Protect your account even if someone learns your password. After your password, you enter a 6-digit code from an authenticator app on your phone, such as Google Authenticator, Microsoft Authenticator or Authy.
          </p>
          <ActionForm action={startTwoStep} className="mt-4">
            <SubmitButton pendingLabel="Preparing…">Set up two-step sign-in</SubmitButton>
          </ActionForm>
        </>
      ) : state.status === "pending" ? (
        <PendingSetup state={state} />
      ) : (
        <>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            On since {formatDate(state.enabledAt)}. You have {state.recoveryCodesLeft} unused recovery {state.recoveryCodesLeft === 1 ? "code" : "codes"}.
            {state.recoveryCodesLeft <= 2 ? " To get a fresh set, turn two-step sign-in off and set it up again." : ""}
          </p>
          {required ? (
            <p className="mt-3 text-sm font-medium text-slate-700">Two-step sign-in is required for administrator accounts and cannot be turned off.</p>
          ) : (
            <ActionForm action={disableTwoStep} className="mt-5 space-y-4">
              <Field label="Current password" hint="Needed to turn two-step sign-in off." className="sm:max-w-xs">
                <PasswordInput name="password" autoComplete="current-password" />
              </Field>
              <SubmitButton variant="danger" pendingLabel="Turning off…">Turn off two-step sign-in</SubmitButton>
            </ActionForm>
          )}
        </>
      )}
    </Card>
  );
}

async function PendingSetup({ state }: { state: Extract<TwoFactorState, { status: "pending" }> }) {
  const svg = await QRCode.toString(state.uri, { type: "svg", margin: 1, width: 192, errorCorrectionLevel: "M" });
  const qr = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
  return (
    <div className="mt-4 space-y-6">
      <ol className="space-y-6 text-sm leading-6 text-slate-700">
        <li>
          <p className="font-semibold text-slate-900">1. Add this account to your authenticator app</p>
          <p className="mt-1 text-slate-600">Scan the QR code, or type the setup key into the app.</p>
          <div className="mt-3 flex flex-wrap items-center gap-5">
            {/* A data: image generated on the server; nothing is fetched from another site. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr} alt="QR code for your authenticator app" width={192} height={192} className="rounded-lg border border-slate-200 bg-surface p-2" />
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Setup key</p>
              <code data-setup-key={state.secret} className="mt-1 block break-all rounded-lg bg-slate-100 px-3 py-2 font-mono text-sm text-slate-900">
                {state.secret.match(/.{1,4}/g)?.join(" ")}
              </code>
            </div>
          </div>
        </li>
        <li>
          <p className="font-semibold text-slate-900">2. Save your recovery codes</p>
          <p className="mt-1 text-slate-600">
            Each code signs you in once if you lose your phone. Keep them somewhere safe, such as a password manager or a printed copy. They are not shown again after setup.
          </p>
          <ul data-recovery-codes={state.recoveryCodes.join(",")} className="mt-3 grid max-w-md grid-cols-2 gap-2 font-mono text-sm text-slate-900">
            {state.recoveryCodes.map((code) => <li key={code} className="rounded-lg bg-slate-100 px-3 py-2">{code}</li>)}
          </ul>
        </li>
        <li>
          <p className="font-semibold text-slate-900">3. Enter the code your app shows</p>
          <ActionForm action={confirmTwoStep} className="mt-3 space-y-4">
            <Field label="6-digit code" className="max-w-[12rem]">
              <input name="code" inputMode="numeric" pattern="[0-9 ]*" required maxLength={7} autoComplete="one-time-code" className={`${inputClass} font-mono tracking-widest`} />
            </Field>
            <SubmitButton pendingLabel="Checking…">Turn on two-step sign-in</SubmitButton>
          </ActionForm>
        </li>
      </ol>
      <ActionForm action={cancelTwoStep}>
        <SubmitButton variant="secondary" className="px-4 py-2" pendingLabel="Cancelling…">Cancel setup</SubmitButton>
      </ActionForm>
    </div>
  );
}
