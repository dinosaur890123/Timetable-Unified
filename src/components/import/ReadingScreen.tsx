"use client";

import { useEffect, useState, type Ref } from "react";
import { curly } from "@/lib/client/format";
import type { Week } from "@/lib/timetable/types";
import { Button } from "../ui/Button";
import { cx } from "../ui/cx";
import { Loader } from "../ui/Loader";
import { Bar, useArrive } from "./Bar";
import type { Shown } from "./PictureView";
import { PortalDrawing } from "./PortalDrawing";

/** What went wrong, in the server's own words, and what can be done about it. */
export type Trouble = {
  /** `again` is worth trying with the same picture, `another` needs a different one, and `hand` means screenshots can't be read at all for now. */
  kind: "again" | "another" | "hand" | "sign-in" | "waiting";
  message: string;
  offline?: boolean;
};

/** "We couldn't read that one. A sharp screenshot works best." is a heading and then what to do. */
const split = (message: string) => {
  const at = message.search(/[.?] /);
  return at < 0 ? { title: message.replace(/\.$/, ""), rest: "" } : { title: message.slice(0, at), rest: message.slice(at + 2) };
};

const useSeconds = (running: boolean) => {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [running]);
  return seconds;
};

type Props = {
  picture: Shown;
  stage: Ref<HTMLImageElement>;
  letter: Week | null;
  trouble: Trouble | null;
  /** Another one of theirs has to finish first. */
  queued: boolean;
  /** The dots are drawing it, so it only has to hold its place. */
  covered: boolean;
  /** Nothing's moving, so something else has to say it's working. */
  still: boolean;
  onCancel: () => void;
  onAgain: () => void;
  onAnother: () => void;
  onByHand: () => void;
  onSignIn: () => void;
};

/** The picture while it's being read, and if that doesn't work, why. The picture stays where it is, so trying again is one press. */
export const ReadingScreen = ({ picture, stage, letter, trouble, queued, covered, still, onCancel, onAgain, onAnother, onByHand, onSignIn }: Props) => {
  const seconds = useSeconds(!trouble);
  const heading = useArrive();
  const said = trouble && split(curly(trouble.message));
  const pace = queued ? "Your last one is still finishing, so this one’s next." : seconds < 16 ? "It takes about ten seconds." : seconds < 35 ? "This one’s taking a little longer than usual." : "Still going. You can wait, or cancel and try again.";
  const kind = trouble?.kind;
  return (
    <div className="reading">
      <Bar onClose={onCancel} closeLabel={trouble ? "Back" : "Cancel"} />
      <div className={cx("reading__words", !trouble && "reading__words--busy")}>
        <div>
        <h1 ref={heading} tabIndex={-1} className="text-title font-semibold text-balance outline-none max-md:text-[1.875rem] max-md:leading-9">{said ? said.title : letter ? `Reading week ${letter}` : "Reading your week"}</h1>
        <p role="status" className="mt-2 max-w-[34rem] text-pretty text-fg-2">{said ? said.rest : pace}</p>
        </div>
        {trouble ? (
          <div className="mt-6 flex flex-wrap gap-2">
            {kind === "waiting" && <Button variant="primary" onClick={onAgain}>Read it</Button>}
            {kind === "again" && <Button variant="primary" onClick={onAgain}>Try again</Button>}
            {kind === "sign-in" && <Button variant="primary" onClick={onSignIn}>Sign in</Button>}
            {kind === "hand" && <Button variant="primary" onClick={onByHand}>Type it in</Button>}
            {kind !== "hand" && kind !== "sign-in" && <Button variant={kind === "another" ? "primary" : "secondary"} onClick={onAnother}>Choose another picture</Button>}
            {kind !== "hand" && kind !== "sign-in" && <Button variant="ghost" onClick={onByHand}>Type it in</Button>}
            {kind === "another" && <Button variant="ghost" onClick={onAgain}>Read this one again</Button>}
          </div>
        ) : (
          <div className="flex items-center gap-4 max-md:mt-5">
            {still && <Loader size={22} decorative className="text-fg-2 max-md:order-1" />}
            <Button onClick={onCancel}>Cancel</Button>
          </div>
        )}
        {trouble?.offline && <p className="mt-3 text-small text-fg-3">We’ve kept your picture. It starts again by itself when you’re back online.</p>}
      </div>
      <div className="reading__stage">
        {/* eslint-disable-next-line @next/next/no-img-element -- it's the student's own file, straight from this device */}
        <img ref={stage} src={picture.url} alt="Your picture of the timetable" width={picture.width} height={picture.height} className={cx("reading__picture", covered && "reading__picture--covered", trouble && "reading__picture--trouble")} style={{ "--shape": picture.width / picture.height, "--natural": `${picture.width}px` } as React.CSSProperties} />
        {kind === "another" && (
          <figure className="reading__example">
            <PortalDrawing />
            <figcaption className="mt-3 text-small text-pretty text-fg-3">This is what works best: the whole week, with the days along the top.</figcaption>
          </figure>
        )}
      </div>
    </div>
  );
};
