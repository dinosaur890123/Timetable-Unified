"use client";

import Link from "next/link";
import { useState } from "react";
import { sendReset } from "./actions";
import { CheckEmail } from "./CheckEmail";
import { Field, FormNote, Step, SubmitButton } from "./parts";
import { useAuthForm } from "./use-auth-form";

const FIELDS = ["email"] as const;

export const ForgotPassword = () => {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);

  // The same words whether or not there's an account, so this can't be used to find out who has one.
  if (sent) {
    return (
      <CheckEmail
        lead={<>If there’s an account for <strong>{email}</strong>, a link to choose a new password is on its way.</>}
        resend={() => sendReset(email)}
        onBack={() => setSent(false)}
      />
    );
  }
  return <ForgotForm email={email} onSent={address => { setEmail(address); setSent(true); }} />;
};

const ForgotForm = ({ email, onSent }: { email: string; onSent: (email: string) => void }) => {
  const { formProps, noteRef, errors, note, busy, onSubmit } = useAuthForm(FIELDS);
  const send = onSubmit(async ({ email }) => {
    const message = await sendReset(email);
    if (!message) onSent(email);
    return message;
  });
  return (
    <Step title="Reset your password." lead="We’ll email you a link to choose a new one.">
      <form {...formProps} onSubmit={send} className="auth-form">
        <Field
          name="email" label="Email" type="email" inputMode="email" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false}
          defaultValue={email} error={errors.email?.text}
        />
        <div className="auth-actions">
          <SubmitButton busy={busy}>Send the link</SubmitButton>
          <Link href="/sign-in" className="auth-link">Back to sign in</Link>
        </div>
        <FormNote noteRef={noteRef}>{note?.text}</FormNote>
      </form>
    </Step>
  );
};
