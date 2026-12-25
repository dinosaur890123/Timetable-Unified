"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { next, sendVerification, signIn, signInWithGoogle } from "./actions";
import { useRing } from "./AuthShell";
import { CheckEmail } from "./CheckEmail";
import { useAuthOptions, useForwardSignedIn, useQuery } from "./hooks";
import { explain, explainGoogle } from "./messages";
import { withNext } from "./next-path";
import { Field, FormNote, GoogleMark, PasswordField, Step, SubmitButton } from "./parts";
import { useAuthForm } from "./use-auth-form";

const FIELDS = ["email", "password"] as const;

export const SignIn = ({ google }: { google: boolean }) => {
  const [unconfirmed, setUnconfirmed] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  useForwardSignedIn({ again: unconfirmed !== null });

  if (unconfirmed) {
    return (
      <CheckEmail
        ready
        lead={<>Before you can sign in, open the link we sent to <strong>{unconfirmed}</strong>. If it’s old, get a new one.</>}
        resend={() => sendVerification(unconfirmed)}
        onBack={() => { setEmail(unconfirmed); setUnconfirmed(null); }}
      />
    );
  }
  return <SignInForm google={google} email={email} onUnconfirmed={setUnconfirmed} />;
};

const SignInForm = ({ google, email, onUnconfirmed }: { google: boolean; email: string; onUnconfirmed: (email: string) => void }) => {
  const router = useRouter();
  const ring = useRing();
  const query = useQuery();
  const options = useAuthOptions(google);
  const [tried, setTried] = useState(false);
  const { formProps, noteRef, errors, note, busy, run, onSubmit } = useAuthForm(FIELDS, { signingIn: true });
  const [withGoogle, setWithGoogle] = useState(false);
  const params = new URLSearchParams(query);
  const googleError = tried ? null : params.get("error");
  // They opened the link in their email somewhere they hadn't signed up. Their password finishes the job.
  const confirming = params.has("confirm");

  const send = onSubmit(async ({ email, password }) => {
    setTried(true);
    const { problem } = await signIn({ email, password });
    if (problem?.code === "EMAIL_NOT_VERIFIED") return void onUnconfirmed(email);
    if (problem) return explain(problem, navigator.onLine);
    ring({ busy: false, done: true });
    router.replace(next());
  });

  return (
    <Step
      title="Sign in."
      lead={confirming ? "Sign in here to confirm your email." : <>New here? <Link href={withNext("/sign-up", query)}>Create an account</Link></>}
    >
      <form {...formProps} onSubmit={send} className="auth-form">
        <Field
          name="email" label="Email" type="email" inputMode="email" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false}
          defaultValue={email} error={errors.email?.text}
        />
        <PasswordField
          name="password" label="Password" autoComplete="current-password" error={errors.password?.text}
          aside={<Link href="/forgot-password" className="auth-aside">Forgot password?</Link>}
        />
        <div className="auth-actions">
          <SubmitButton busy={busy && !withGoogle}>Sign in</SubmitButton>
          {options.google && (
            <SubmitButton type="button" quiet busy={busy && withGoogle} onClick={() => { setWithGoogle(true); setTried(true); run(signInWithGoogle).finally(() => setWithGoogle(false)); }}>
              <GoogleMark /> Continue with Google
            </SubmitButton>
          )}
        </div>
        <FormNote noteRef={noteRef}>{note?.text ?? (googleError && explainGoogle(googleError).text)}</FormNote>
      </form>
    </Step>
  );
};
