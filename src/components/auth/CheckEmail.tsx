"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Message } from "./messages";
import { FormNote, Step, SubmitButton } from "./parts";

const COOL_DOWN = 30;

type Props = {
  lead: ReactNode;
  /** Sends the email again. */
  resend: () => Promise<Message | undefined>;
  /** Back to the form, to put the address right. */
  onBack: () => void;
  /** Nothing has been sent just now, so there's no need to hold off. */
  ready?: boolean;
  /** Anything else worth saying, under the lead. */
  children?: ReactNode;
};

/** The wait between pressing a button here and opening an email over there. */
export const CheckEmail = ({ lead, resend, onBack, ready = false, children }: Props) => {
  const [left, setLeft] = useState(ready ? 0 : COOL_DOWN);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [problem, setProblem] = useState<Message | null>(null);
  const noteRef = useRef<HTMLDivElement>(null);

  const waiting = left > 0;
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => setLeft(seconds => seconds - 1), 1000);
    return () => clearInterval(timer);
  }, [waiting]);

  const again = async () => {
    if (busy || waiting) return;
    setBusy(true);
    setProblem(null);
    setSent(false);
    const message = await resend();
    setBusy(false);
    if (message) {
      setProblem(message);
      requestAnimationFrame(() => noteRef.current?.focus());
    } else {
      setSent(true);
      setLeft(COOL_DOWN);
    }
  };

  return (
    <Step title="Check your email." lead={lead} focus>
      <p className="auth-small">It can take a minute. If it isn’t there, look in junk.</p>
      {children}
      <div className="auth-actions">
        <SubmitButton type="button" quiet busy={busy} aria-disabled={busy || waiting || undefined} onClick={again}>
          <span className="auth-swap">
            <span data-on={waiting ? undefined : ""}>Send it again</span>
            <span data-on={waiting ? "" : undefined} aria-hidden={!waiting}>Again in {Math.max(1, left)}s</span>
          </span>
        </SubmitButton>
        <button type="button" className="auth-link" onClick={onBack}>Use a different email</button>
      </div>
      <p className="lp-sr" role="status">{sent ? "Sent again." : ""}</p>
      <FormNote noteRef={noteRef}>{problem?.text}</FormNote>
    </Step>
  );
};
