"use client";

import { useState } from "react";
import { resetPassword } from "./actions";
import { useRing } from "./AuthShell";
import { explain, MIN_PASSWORD } from "./messages";
import { ButtonLink, FormNote, PasswordField, Step, SubmitButton } from "./parts";
import { useAuthForm } from "./use-auth-form";

const FIELDS = ["password"] as const;

/** `token` comes from the emailed link. Without one, or with one that's been used, all there is to do is ask again. */
export const ResetPassword = ({ token }: { token: string | null }) => {
  const [step, setStep] = useState<"form" | "expired" | "changed">(token ? "form" : "expired");

  if (step === "changed") {
    return (
      <Step title="Password changed." lead="Sign in with your new one." focus>
        <div className="auth-actions"><ButtonLink href="/sign-in">Sign in</ButtonLink></div>
      </Step>
    );
  }
  if (step === "expired" || !token) {
    return (
      <Step title="That link has expired." lead="Each one works once, and only for a short time. Get a new one and we’ll email it to you." focus={Boolean(token)}>
        <div className="auth-actions"><ButtonLink href="/forgot-password">Get a new link</ButtonLink></div>
      </Step>
    );
  }
  return <ResetForm token={token} onDone={setStep} />;
};

const ResetForm = ({ token, onDone }: { token: string; onDone: (step: "expired" | "changed") => void }) => {
  const ring = useRing();
  const { formProps, noteRef, errors, note, busy, onSubmit } = useAuthForm(FIELDS);
  const send = onSubmit(async ({ password }) => {
    const { problem } = await resetPassword(token, password);
    if (problem && /TOKEN|USER_NOT_FOUND/.test(problem.code)) return void onDone("expired");
    if (problem) return explain(problem, navigator.onLine);
    ring({ done: true });
    onDone("changed");
  });
  return (
    <Step title="New password." lead="Choose one you don’t use anywhere else.">
      <form {...formProps} onSubmit={send} className="auth-form">
        <PasswordField name="password" label="New password" autoComplete="new-password" hint={`At least ${MIN_PASSWORD} characters.`} error={errors.password?.text} />
        <div className="auth-actions"><SubmitButton busy={busy}>Save password</SubmitButton></div>
        <FormNote noteRef={noteRef}>{note?.text}</FormNote>
      </form>
    </Step>
  );
};
