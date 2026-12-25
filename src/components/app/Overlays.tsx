"use client";

import { useState } from "react";
import { api, messageFor } from "@/lib/client/api";
import { useBundle } from "@/lib/client/app";
import { Button } from "../ui/Button";
import { Segmented, Switch } from "../ui/Choices";
import { Field, Textarea } from "../ui/Field";
import { Kbd } from "../ui/Kbd";
import { Dialog } from "../ui/Modal";
import { Row } from "../ui/Page";
import { toast } from "../ui/Toast";
import { setHotkeys, useHotkeys, useHotkeysOn } from "./hotkeys";
import { Palette } from "./Palette";
import { openQuickAdd } from "./quick-add-state";
import { QuickAddDialog } from "./QuickAdd";
import { SubjectSheet } from "./SubjectSheet";
import { setUi, useUi } from "./ui-state";

const SHORTCUTS: [string, string[]][] = [
  ["Search", ["Ctrl", "K"]], ["New task", ["N"]], ["Today", ["T"]], ["Week", ["W"]], ["Tasks", ["K"]], ["Settings", ["S"]],
  ["Previous or next day", ["←", "→"]], ["Move through the day, with the ring focused", ["←", "→"]], ["This list", ["?"]],
];

const Shortcuts = () => {
  const open = useUi("shortcuts");
  const on = useHotkeysOn();
  const mac = typeof navigator !== "undefined" && /Mac|iP/.test(navigator.platform);
  return (
    <Dialog open={open} onClose={() => setUi({ shortcuts: false })} title="Keyboard shortcuts">
      <dl className="grid gap-0.5">
        {SHORTCUTS.map(([what, keys]) => (
          <div key={what} className="flex min-h-9 items-center justify-between gap-4">
            <dt>{what}</dt>
            <dd className="flex gap-1">{keys.map((k) => <Kbd key={k}>{k === "Ctrl" && mac ? "⌘" : k}</Kbd>)}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 border-t border-line pt-4">
        <Row label="Single-key shortcuts" hint="Turn these off if they get in the way. Search still works.">
          <Switch checked={on} onChange={setHotkeys} label="Single-key shortcuts" />
        </Row>
      </div>
    </Dialog>
  );
};

type Kind = "problem" | "idea" | "other";
const FeedbackForm = ({ onDone }: { onDone: () => void }) => {
  const { user } = useBundle();
  const [kind, setKind] = useState<Kind>("idea");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async () => {
    if (message.trim().length < 3) return setError("Say a little more.");
    setBusy(true);
    setError(null);
    try {
      await api.sendFeedback({ kind, message: message.trim(), page: window.location.pathname });
      onDone();
      toast("Thanks. It’s been sent.");
    } catch (e) {
      setError(messageFor(e));
      setBusy(false);
    }
  };
  return (
    <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void send(); }}>
      <Segmented label="What is it?" value={kind} onChange={setKind} options={[{ value: "problem", label: "Problem" }, { value: "idea", label: "Idea" }, { value: "other", label: "Other" }]} />
      <Field label="Message" hint={`It goes to the people who make Synchron, with your name and ${user.email}.`} error={error}>
        <Textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={5} maxLength={2000} autoFocus className="min-h-32" placeholder={kind === "problem" ? "What happened, and what did you expect?" : ""} />
      </Field>
      <div className="flex justify-end"><Button type="submit" variant="primary" busy={busy}>Send</Button></div>
    </form>
  );
};

const Feedback = () => {
  const open = useUi("feedback");
  const close = () => setUi({ feedback: false });
  return <Dialog open={open} onClose={close} title="Send feedback"><FeedbackForm onDone={close} /></Dialog>;
};

/** Everything that opens over a page. Loaded once the page is up. */
export const Overlays = () => {
  useHotkeys({ n: () => openQuickAdd() });
  return (
    <>
      <Palette />
      <SubjectSheet />
      <QuickAddDialog />
      <Shortcuts />
      <Feedback />
    </>
  );
};
