"use client";

import Link from "next/link";
import { useState } from "react";
import { sendVerification, signInWithGoogle, signUp } from "./actions";
import { CheckEmail } from "./CheckEmail";
import { fetchAuthOptions, useAuthOptions, useForwardSignedIn, useQuery } from "./hooks";
import { explain, MIN_PASSWORD, signupsAreClosed } from "./messages";
import { withNext } from "./next-path";
import { ButtonLink, Field, FormNote, GoogleMark, PasswordField, Step, SubmitButton } from "./parts";
import { useAuthForm } from "./use-auth-form";

const FIELDS = ["name", "email", "password"] as const;
type Draft = { name: string; email: string };

export const SignUp = ({ google }: { google: boolean }) => {
  const query = useQuery();
  const options = useAuthOptions(google);
  const [closed, setClosed] = useState(false);
  const [draft, setDraft] = useState<Draft>({ name: "", email: "" });
  const [sentTo, setSentTo] = useState<string | null>(null);
  useForwardSignedIn({ again: sentTo !== null });
  const signInHref = withNext("/sign-in", query);

  if (sentTo) {
    return (
      <CheckEmail
        lead={<>We sent a link to <strong>{sentTo}</strong>. Open it to finish making your account.</>}
        resend={() => sendVerification(sentTo)}
        onBack={() => setSentTo(null)}
      >
        <p className="auth-small">Had an account already? <Link href={signInHref}>Sign in</Link></p>
      </CheckEmail>
    );
  }
  if (closed || !options.signups) {
    return (
      <Step title="Sign-ups are closed." lead="No one can make an account right now. If you already have one, you can still sign in." focus={closed}>
        <div className="auth-actions"><ButtonLink href={signInHref}>Sign in</ButtonLink></div>
      </Step>
    );
  }
  return (
    <SignUpForm
      google={options.google} draft={draft} signInHref={signInHref}
      onSent={next => { setDraft(next); setSentTo(next.email); }}
      onClosed={() => setClosed(true)}
    />
  );
};

type FormProps = { google: boolean; draft: Draft; signInHref: string; onSent: (draft: Draft) => void; onClosed: () => void };

const SignUpForm = ({ google, draft, signInHref, onSent, onClosed }: FormProps) => {
  const { formProps, noteRef, errors, note, busy, run, onSubmit } = useAuthForm(FIELDS);
  const [withGoogle, setWithGoogle] = useState(false);

  const send = onSubmit(async ({ name, email, password }) => {
    const { problem } = await signUp({ name, email, password });
    if (!problem) return void onSent({ name, email });
    if (signupsAreClosed(problem) || (problem.status === 403 && (await fetchAuthOptions())?.signups === false)) return void onClosed();
    return explain(problem, navigator.onLine);
  });

  return (
    <Step title="Create your account." lead={<>Already have one? <Link href={signInHref}>Sign in</Link></>}>
      <form {...formProps} onSubmit={send} className="auth-form">
        <Field name="name" label="First name" autoComplete="given-name" autoCapitalize="words" spellCheck={false} maxLength={80} defaultValue={draft.name} error={errors.name?.text} />
        <Field
          name="email" label="Email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false}
          defaultValue={draft.email}
          error={errors.email?.action === "sign-in" ? <>{errors.email.text} <Link href={signInHref}>Sign in</Link></> : errors.email?.text}
        />
        <PasswordField name="password" label="Password" autoComplete="new-password" hint={`At least ${MIN_PASSWORD} characters.`} error={errors.password?.text} />
        <div className="auth-actions">
          <SubmitButton busy={busy && !withGoogle}>Create account</SubmitButton>
          {google && (
            <SubmitButton type="button" quiet busy={busy && withGoogle} onClick={() => { setWithGoogle(true); run(signInWithGoogle).finally(() => setWithGoogle(false)); }}>
              <GoogleMark /> Continue with Google
            </SubmitButton>
          )}
        </div>
        <FormNote noteRef={noteRef}>{note?.text}</FormNote>
      </form>
    </Step>
  );
};
