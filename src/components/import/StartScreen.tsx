"use client";

import { Camera, ImageUp, PencilLine } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { useAppState, useBundle } from "@/lib/client/app";
import { curly, plural } from "@/lib/client/format";
import { countClasses, type WeekDraft } from "@/lib/client/import/editor";
import type { Week } from "@/lib/timetable/types";
import { Button } from "../ui/Button";
import { Kbd } from "../ui/Kbd";
import { Notice } from "../ui/Page";
import { TOUCH_ONLY, useMedia } from "../ui/useMedia";
import { Bar } from "./Bar";
import type { GridSlot } from "./grid";
import { MiniWeek } from "./MiniWeek";
import { PortalDrawing } from "./PortalDrawing";

type Props = {
  /** The week they asked for, if they did. */
  letter: Week | null;
  schoolYear: number;
  /** One they started and didn't finish. */
  unfinished: { letter: Week; week: WeekDraft; slots: GridSlot[] } | null;
  /** What was wrong with the last file. */
  problem: string | null;
  onFile: (file: File) => void;
  onByHand: () => void;
  onCarryOn: () => void;
  onDiscard: () => void;
  onClose: () => void;
};

/** The keys that put part of the screen on the clipboard, ready to paste. */
const captureKeys = (): string[][] | null => {
  const platform = navigator.platform ?? "";
  if (/Mac/.test(platform)) return [["Ctrl", "Shift", "⌘", "4"], ["⌘", "V"]];
  if (/Win/.test(platform)) return [["⊞ Win", "Shift", "S"], ["Ctrl", "V"]];
  if (/CrOS/.test(navigator.userAgent)) return [["Ctrl", "Shift", "Show windows"], ["Ctrl", "V"]];
  return null;
};
const Keys = ({ keys }: { keys: string[] }) => <span className="inline-flex gap-1 align-baseline whitespace-nowrap">{keys.map((key) => <Kbd key={key}>{key}</Kbd>)}</span>;

export const StartScreen = ({ letter, schoolYear, unfinished, problem, onFile, onByHand, onCarryOn, onDiscard, onClose }: Props) => {
  const { timetable, imports } = useBundle();
  const { offline } = useAppState();
  const touch = useMedia(TOUCH_ONLY);
  const choose = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const [keys] = useState(captureKeys);

  const current = timetable?.schoolYear === schoolYear ? timetable : null;
  const has = (week: Week) => Boolean(current?.lessons.some((l) => l.week === week));
  const old = timetable && !current ? timetable.schoolYear : null;
  const replacing = letter && has(letter);
  const both = has("A") && has("B");
  // With one week in, the other is what's missing, whether or not they came here for it.
  const wanted = letter ?? (has("A") !== has("B") ? (has("A") ? "B" : "A") : null);
  const title = replacing ? `Replace week ${letter}` : wanted ? `Add week ${wanted}` : both ? "Replace a week" : "Add your timetable";
  const other = wanted === "A" ? "B" : "A";
  const about = replacing ? `The new one takes its place when you save. ${has(other) ? `Week ${other} stays as it is.` : ""}`
    : wanted && has(other) ? `Week ${other} is in already. The subjects you have keep their names and colours.`
    : both ? "The picture usually says which week it is. If it doesn’t, we’ll ask."
    : old ? `This is for ${schoolYear}. It takes the place of your ${old} timetable when you save.`
    : "One screenshot of your week is all it takes. You check it before anything’s saved.";

  const working = imports.enabled && imports.remainingToday > 0;
  const off = !imports.enabled ? "Reading screenshots is switched off at the moment, but typing your week in is quick." : "That’s all your screenshots for today. Try again tomorrow, or type your week in now.";
  const picked = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = ""; // so choosing the same one again still counts
    if (file) onFile(file);
  };
  const byHand = <Button variant={working ? "secondary" : "primary"} size="lg" icon={<PencilLine size={18} />} onClick={onByHand}>Type it in</Button>;

  return (
    <div className="start">
      <Bar onClose={onClose} />
      {unfinished && (
        <section aria-label="Unfinished" className="start__unfinished">
          <MiniWeek week={unfinished.week} slots={unfinished.slots} className="mini--card" />
          <div className="min-w-0 flex-[1_1_9rem]">
            <h2 className="font-medium">Week {unfinished.letter} isn’t finished</h2>
            <p className="text-small text-fg-2">{plural(countClasses(unfinished.week), "class", "classes")} so far, kept on this device.</p>
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant="ghost" onClick={onDiscard}>Discard</Button>
            <Button size="sm" onClick={onCarryOn}>Carry on</Button>
          </div>
        </section>
      )}
      <div className="start__body">
        <div className="start__words">
          <h1 className="text-title font-semibold text-balance max-md:text-[1.875rem] max-md:leading-9">{title}</h1>
          <p className="mt-2 max-w-[27rem] text-pretty text-fg-2">{about}</p>
          {problem && <div role="alert" className="mt-5 max-w-[27rem]"><Notice tone="danger">{curly(problem)}</Notice></div>}
          {!working && <Notice className="mt-5 max-w-[27rem]">{off}</Notice>}
          {offline && working && <Notice className="mt-5 max-w-[27rem]">You’re offline. Reading a screenshot needs a connection, but you can type your week in now and save it later.</Notice>}
          <div className="start__actions">
            {working && <Button variant="primary" size="lg" icon={<ImageUp size={18} />} onClick={() => choose.current?.click()}>Choose a screenshot</Button>}
            {byHand}
          </div>
          {working && touch && <Button variant="ghost" className="-ml-3 mt-1" icon={<Camera size={17} />} onClick={() => camera.current?.click()}>Take a photo of it</Button>}
          {working && !touch && (
            <p className="mt-5 max-w-[27rem] text-small leading-6 text-pretty text-fg-2">
              Or drop it anywhere on this page.
              {keys ? <> Quicker still: press <Keys keys={keys[0]} /> to select it on your screen, then <Keys keys={keys[1]} /> here.</> : <> Or paste it with <Keys keys={["Ctrl", "V"]} />.</>}
            </p>
          )}
          {working && (
            <p className="mt-5 max-w-[27rem] text-small text-pretty text-fg-3">
              OpenAI reads the picture for us, and we don’t keep it. <Link href="/privacy" className="hit underline underline-offset-3 hover:text-fg">Privacy</Link>
              {imports.remainingToday <= 2 && <span className="mt-1 block text-fg-2">{imports.remainingToday === 1 ? "This is your last screenshot for today." : `You have ${imports.remainingToday} screenshots left today.`}</span>}
            </p>
          )}
        </div>
        <figure className="start__example">
          <PortalDrawing />
          <figcaption className="mt-3 text-small text-pretty text-fg-3">The whole week from your school’s portal, with the days along the top.</figcaption>
        </figure>
      </div>
      <input ref={choose} type="file" accept="image/*" hidden onChange={picked} aria-label="Choose a screenshot" />
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={picked} aria-label="Take a photo" />
    </div>
  );
};
