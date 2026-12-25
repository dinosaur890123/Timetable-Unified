"use client";

import Link from "next/link";
import { ArrowRight, CircleAlert } from "lucide-react";
import { useEffect, useId, useRef, useState, type ComponentProps, type ReactNode, type Ref } from "react";

/** One step of a page: a heading, a line about it, and whatever's needed. A new step takes focus, so it gets read out. */
export const Step = ({ title, lead, focus = false, children }: { title: string; lead?: ReactNode; focus?: boolean; children?: ReactNode }) => {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focus) headingRef.current?.focus();
  }, [focus]);
  return (
    <div className="auth-step">
      <h1 ref={headingRef} tabIndex={-1} className="auth-title">{title}</h1>
      {lead && <p className="auth-lead">{lead}</p>}
      {children}
    </div>
  );
};

type FieldProps = Omit<ComponentProps<"input">, "id" | "ref"> & {
  name: string;
  label: string;
  hint?: string;
  error?: ReactNode;
  aside?: ReactNode;
  inputRef?: Ref<HTMLInputElement>;
  children?: ReactNode;
};

/** The line under a field is always there, so an error has somewhere to go without anything moving. */
export const Field = ({ name, label, hint, error, aside, inputRef, children, ...input }: FieldProps) => {
  const id = useId();
  const describes = `${id}-note`;
  return (
    <div className="auth-field" data-wrong={error ? "" : undefined}>
      <div className="auth-field__top">
        <label htmlFor={id}>{label}</label>
        {aside}
      </div>
      <div className="auth-field__box">
        <input
          ref={inputRef}
          id={id}
          name={name}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? describes : undefined}
          {...input}
        />
        {children}
      </div>
      <p id={describes} className="auth-field__note">
        {error ? <><CircleAlert size={14} aria-hidden="true" /><span>{error}</span></> : hint}
      </p>
    </div>
  );
};

export const PasswordField = (props: Omit<FieldProps, "type" | "children">) => {
  const [shown, setShown] = useState(false);
  return (
    <Field {...props} type={shown ? "text" : "password"} autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={200}>
      <button type="button" className="auth-field__show" aria-pressed={shown} aria-label="Show password" onClick={() => setShown(on => !on)}>
        {shown ? "Hide" : "Show"}
      </button>
    </Field>
  );
};

const DOTS = [0, 1, 2, 3, 4];

/** Five dots in a ring with a light going round, the way the logo does it. */
export const Working = () => (
  <span className="auth-working" aria-hidden="true">
    {DOTS.map(i => <span key={i} style={{ rotate: `${36 + 72 * i}deg` }}><i style={{ animationDelay: `${(i - 5) * 0.22}s` }} /></span>)}
  </span>
);

type ActionProps = { children: ReactNode; busy?: boolean; quiet?: boolean };

/** While it's working the words stay in place, unseen, so the button keeps its width. */
export const SubmitButton = ({ children, busy = false, quiet = false, ...rest }: ActionProps & ComponentProps<"button">) => (
  <button type="submit" className={`lp-button ${quiet ? "auth-quiet" : ""}`} aria-disabled={busy || undefined} data-busy={busy ? "" : undefined} {...rest}>
    <span className="auth-button__words">
      {children}
      {!quiet && <ArrowRight size={18} aria-hidden="true" />}
    </span>
    {busy && <Working />}
    <span className="lp-sr" role="status">{busy ? "Working on it" : ""}</span>
  </button>
);

export const ButtonLink = ({ children, href }: { children: ReactNode; href: string }) => (
  <Link href={href} className="lp-button">
    {children}
    <ArrowRight size={18} aria-hidden="true" />
  </Link>
);

/** For anything that isn't about one field. Its two lines are kept free, so nothing moves when it speaks. */
export const FormNote = ({ children, noteRef }: { children?: ReactNode; noteRef?: Ref<HTMLDivElement> }) => (
  <div ref={noteRef} className="auth-note" role="alert" tabIndex={-1}>
    {children && <><CircleAlert size={14} aria-hidden="true" /><span>{children}</span></>}
  </div>
);

export const GoogleMark = () => (
  <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
    <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z" />
    <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18z" />
    <path fill="#FBBC05" d="M3.97 10.71a5.4 5.4 0 0 1 0-3.42V4.96H.96a9 9 0 0 0 0 8.08l3.01-2.33z" />
    <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.59A9 9 0 0 0 .96 4.96l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z" />
  </svg>
);
