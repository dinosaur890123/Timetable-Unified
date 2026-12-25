"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useRing } from "./AuthShell";
import { checkField, type Field, type Message } from "./messages";

type Values = Record<Field, string>;
type Sending = Promise<Message | undefined>;

/**
 * What every form here does: check the fields, say what's wrong next to the one that's wrong and put you in it, and show
 * that it's working. The inputs hold their own values, so nothing typed or filled in before the page woke up gets lost.
 */
export const useAuthForm = (fields: readonly Field[], { signingIn = false } = {}) => {
  const ring = useRing();
  const formRef = useRef<HTMLFormElement>(null);
  const noteRef = useRef<HTMLDivElement>(null);
  const [errors, setErrors] = useState<Partial<Record<Field, Message>>>({});
  const [note, setNote] = useState<Message | null>(null);
  const [busy, setBusy] = useState(false);
  const order = fields.join();

  const input = (field: string) => formRef.current?.elements.namedItem(field) as HTMLInputElement | null;

  const showProgress = useCallback(() => {
    const names = order.split(",") as Field[];
    const ready = names.filter(field => !checkField(field, (formRef.current?.elements.namedItem(field) as HTMLInputElement | null)?.value ?? "", signingIn));
    ring({ progress: ready.length / names.length });
  }, [order, ring, signingIn]);

  useEffect(() => {
    ring({ done: false });
    showProgress();
    // Start in the first empty field, but only with a real keyboard: on a phone that would throw one up over the page.
    if (window.matchMedia("(pointer: fine)").matches) {
      const inputs = [...formRef.current!.querySelectorAll("input")];
      inputs.find(el => !el.value)?.focus();
    }
    // Coming back with the Back button can bring the page back exactly as it was left, mid-send.
    const revive = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      setBusy(false);
      ring({ busy: false });
    };
    window.addEventListener("pageshow", revive);
    return () => {
      window.removeEventListener("pageshow", revive);
      ring({ progress: 0, busy: false });
    };
  }, [ring, showProgress]);

  const tell = (message: Message) => {
    if (message.field && order.split(",").includes(message.field)) {
      const { field } = message;
      setErrors({ [field]: message });
      requestAnimationFrame(() => { input(field)?.focus(); input(field)?.select(); });
    } else {
      setNote(message);
      requestAnimationFrame(() => noteRef.current?.focus());
    }
  };

  /** Runs something that can fail with a message. If it doesn't, it's left working: the page is about to change. */
  const run = async (send: () => Sending) => {
    if (busy) return;
    setErrors({});
    setNote(null);
    setBusy(true);
    ring({ busy: true });
    const message = await send();
    if (!message) return;
    setBusy(false);
    ring({ busy: false });
    tell(message);
  };

  const onSubmit = (send: (values: Values) => Sending) => (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const values = Object.fromEntries(fields.map(field => [field, input(field)?.value ?? ""])) as Values;
    const wrong: Partial<Record<Field, Message>> = {};
    for (const field of fields) {
      const text = checkField(field, values[field], signingIn);
      if (text) wrong[field] = { text, field };
    }
    const first = fields.find(field => wrong[field]);
    setNote(null);
    setErrors(wrong);
    if (first) requestAnimationFrame(() => input(first)?.focus());
    else run(() => send({ ...values, name: values.name?.trim(), email: values.email?.trim() }));
  };

  /** Once a field has been marked wrong, it's cleared as soon as it's put right. */
  const onInput = (event: FormEvent<HTMLFormElement>) => {
    showProgress();
    const { name, value } = event.target as HTMLInputElement;
    const field = name as Field;
    if (errors[field] && (errors[field].action || !checkField(field, value, signingIn))) setErrors(now => ({ ...now, [field]: undefined }));
  };

  return { formProps: { ref: formRef, onInput, noValidate: true, method: "post" as const }, noteRef, errors, note, setNote, busy, run, onSubmit };
};
