"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { store, useAppState } from "@/lib/client/app";
import { useToday } from "@/lib/client/clock";
import { yearPatch } from "@/lib/client/year";
import { schoolYearFor, supportedYears } from "@/lib/timetable/engine";
import { DayMark } from "../ring/DayMark";
import { Button } from "../ui/Button";
import { Choice } from "../ui/Choices";
import { Field, Input } from "../ui/Field";
import { Loader } from "../ui/Loader";
import "./shell.css";

const YEARS = [7, 8, 9, 10, 11, 12];

/** Two questions, then on to the timetable. */
export const WelcomeScreen = () => {
  const router = useRouter();
  const { bundle, status, message } = useAppState();
  const user = bundle?.user;
  const [typed, setTyped] = useState<string | null>(null);
  const [year, setYear] = useState<string | null>(null);
  const [asked, setAsked] = useState(false);
  const [going, setGoing] = useState(false);
  const today = useToday();
  const supported = useMemo(() => (bundle ? supportedYears(bundle.school) : []), [bundle]);
  const name = typed ?? user?.name ?? "";
  const chosen = year ?? (supported.length === 1 ? String(supported[0]) : null);
  const finished = user ? user.yearGroup !== null : false;

  // Someone who's already done this has come back to it by accident.
  useEffect(() => { if (finished && !going) router.replace("/today"); }, [finished, going, router]);

  if (!bundle || (finished && !going)) {
    return (
      <div className="grid min-h-dvh place-items-center p-6 text-fg-3">
        {status === "failed" ? <div className="grid justify-items-center gap-4 text-center"><p className="text-fg-2">{message}</p><Button onClick={() => void store.refresh()}>Try again</Button></div> : <Loader />}
      </div>
    );
  }

  const go = async () => {
    setAsked(true);
    if (!name.trim() || !chosen) return;
    setGoing(true);
    store.patchProfile({ name: name.trim(), ...yearPatch(bundle.school, Number(chosen), today) });
    // Reading a screenshot needs to know the year, so let that arrive first. Without a connection it waits in the outbox instead.
    await Promise.race([store.settled(), new Promise((resolve) => setTimeout(resolve, 5000))]);
    router.push("/import");
  };
  // Over summer "what year are you in" has two answers, which matters once there's more than one to choose.
  const schoolYear = schoolYearFor(bundle.school, today);
  const ahead = supported.length > 1 && schoolYear > Number(today.slice(0, 4));
  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-[29rem] content-center px-5 py-12">
      <DayMark size={40} />
      <h1 className="mt-7 text-title font-semibold max-md:text-[1.875rem] max-md:leading-9">First, two things</h1>
      <p className="mt-2 text-pretty text-fg-2">Then you’ll add your timetable, from a screenshot or by hand.</p>
      <form className="mt-8 grid gap-7" onSubmit={(e) => { e.preventDefault(); void go(); }} noValidate>
        <Field label="What should we call you?" error={asked && !name.trim() ? "Type a name. It can be a nickname." : null}>
          <Input value={name} onChange={(e) => setTyped(e.target.value)} maxLength={40} autoComplete="given-name" enterKeyHint="next" />
        </Field>
        <fieldset className="grid gap-1.5">
          <legend className="mb-1.5 text-small font-medium">{ahead ? `What year are you in for ${schoolYear}?` : "What year are you in?"}</legend>
          <Choice
            label="Year" value={chosen} onChange={setYear} className="grid-cols-3 max-[29rem]:grid-cols-2"
            options={YEARS.map((y) => ({ value: String(y), label: `Year ${y}`, disabled: !supported.includes(y) }))}
          />
          {supported.length < YEARS.length && <p className="mt-1 text-small text-pretty text-fg-3">The greyed-out years run to different bells, and we don’t have those yet.</p>}
          {asked && !chosen && <p role="alert" className="text-small text-danger">Choose your year.</p>}
        </fieldset>
        <Button type="submit" variant="primary" size="lg" busy={going} className="justify-self-start">Continue</Button>
      </form>
    </main>
  );
};
