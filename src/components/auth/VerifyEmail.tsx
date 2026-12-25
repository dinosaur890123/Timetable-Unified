"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { next, sendVerification, verifyEmail } from "./actions";
import { useRing } from "./AuthShell";
import { CheckEmail } from "./CheckEmail";
import { hasSession, useQuery } from "./hooks";
import { explain, type Message } from "./messages";
import { withNext } from "./next-path";
import { ButtonLink, Field, FormNote, Step, SubmitButton } from "./parts";
import { useAuthForm } from "./use-auth-form";

const FIELDS = ["email"] as const;
/** Long enough to read two words and see the ring light up. */
const MOMENT = 1200;

export type VerifyStep = "checking" | "confirmed" | "expired" | "ask";

/**
 * Where the link in a verification email ends up. It either brings a `token` to check here, or the server has checked it
 * already and says how that went.
 */
export const VerifyEmail = ({ start, token }: { start: VerifyStep; token: string | null }) => {
  const router = useRouter();
  const ring = useRing();
  const query = useQuery();
  const [step, setStep] = useState(start);
  const [signedIn, setSignedIn] = useState<boolean | null>(null); // null until we know
  const [trouble, setTrouble] = useState<Message | null>(null);
  const [tries, setTries] = useState(0);
  const [sentTo, setSentTo] = useState<string | null>(null);

  useEffect(() => {
    if (step !== "checking" || !token) return;
    let current = true;
    ring({ busy: true });
    verifyEmail(token).then(({ problem }) => {
      if (!current) return;
      ring({ busy: false });
      if (!problem) setStep("confirmed");
      else if (problem.status === 429 || problem.status === 0 || problem.status >= 500) setTrouble(explain(problem, navigator.onLine));
      else setStep("expired");
    });
    return () => { current = false; };
  }, [step, token, tries, ring]);

  useEffect(() => {
    if (step !== "confirmed") return;
    let timer: ReturnType<typeof setTimeout>;
    let current = true;
    ring({ busy: false, done: true });
    hasSession().then(yes => {
      if (!current) return;
      setSignedIn(yes);
      if (yes) timer = setTimeout(() => router.replace(next()), MOMENT);
    });
    return () => { current = false; clearTimeout(timer); };
  }, [step, ring, router]);

  if (sentTo) {
    return (
      <CheckEmail
        lead={<>If <strong>{sentTo}</strong> still needs confirming, a new link is on its way.</>}
        resend={() => sendVerification(sentTo)}
        onBack={() => setSentTo(null)}
      />
    );
  }
  if (step === "checking") {
    return (
      <Step title="Confirming your email." lead={trouble ? trouble.text : "One moment."}>
        {trouble && (
          <div className="auth-actions">
            <SubmitButton type="button" onClick={() => { setTrouble(null); setTries(n => n + 1); }}>Try again</SubmitButton>
          </div>
        )}
      </Step>
    );
  }
  if (step === "confirmed") {
    return (
      <Step title="Email confirmed." lead={signedIn === null ? "One moment." : signedIn ? "Taking you in now." : "Sign in, then add your timetable."} focus={start === "checking"}>
        <div className="auth-actions">
          {signedIn && <ButtonLink href={next()}>Continue</ButtonLink>}
          {signedIn === false && <ButtonLink href={withNext("/sign-in", query)}>Sign in</ButtonLink>}
        </div>
      </Step>
    );
  }
  return <AgainForm expired={step === "expired"} onSent={setSentTo} />;
};

const AgainForm = ({ expired, onSent }: { expired: boolean; onSent: (email: string) => void }) => {
  const { formProps, noteRef, errors, note, busy, onSubmit } = useAuthForm(FIELDS);
  const send = onSubmit(async ({ email }) => {
    const message = await sendVerification(email);
    if (!message) onSent(email);
    return message;
  });
  return (
    <Step
      title={expired ? "That link has expired." : "Confirm your email."}
      lead={expired ? "They only work for a short time. Enter your email and we’ll send a new one." : "Enter the email you signed up with and we’ll send you a link."}
    >
      <form {...formProps} onSubmit={send} className="auth-form">
        <Field
          name="email" label="Email" type="email" inputMode="email" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false}
          error={errors.email?.text}
        />
        <div className="auth-actions"><SubmitButton busy={busy}>Send a new link</SubmitButton></div>
        <FormNote noteRef={noteRef}>{note?.text}</FormNote>
      </form>
    </Step>
  );
};
