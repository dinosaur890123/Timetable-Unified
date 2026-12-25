"use client";

import { Bell, Plus, Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { SUBJECT_PALETTE } from "@/lib/client/palette";
import { DayMark } from "../ring/DayMark";
import {
  Button, Checkbox, Choice, confirm, Dialog, EmptyState, Field, IconButton, Input, Kbd, Loader, Menu, Notice, Row, Section, Segmented, Select, Sheet, Skeleton, Switch, Table, Tag, Td, Textarea, Th, toast,
} from "../ui";
import { ColourPicker } from "./Pickers";
import { SubjectTile } from "./SubjectTile";

const Part = ({ name, children }: { name: string; children: ReactNode }) => (
  <section className="grid gap-3 border-t border-line py-6">
    <h2 className="text-small font-medium text-fg-3">{name}</h2>
    <div className="flex flex-wrap items-center gap-3">{children}</div>
  </section>
);

const Everything = () => {
  const [on, setOn] = useState(true);
  const [week, setWeek] = useState<"a" | "b">("a");
  const [choice, setChoice] = useState<"one" | "two" | "three">("one");
  const [colour, setColour] = useState(3);
  const [open, setOpen] = useState<"dialog" | "sheet" | null>(null);
  return (
    <div className="bg-ground p-8 text-fg">
      <h1 className="text-title font-semibold">Kit</h1>
      <p className="mt-1 mb-6 text-fg-2">Everything in src/components/ui. Rules are in DESIGN.md.</p>
      <Part name="Type">
        <div className="grid gap-1">
          <span className="text-title font-semibold">Title, one per page</span><span className="text-heading font-semibold">Heading, a section or dialog</span>
          <span className="text-lead font-medium">Lead, a subject’s name</span><span>Body, everything else</span>
          <span className="text-small text-fg-2">Small, supporting</span><span className="text-micro text-fg-3">Micro, tab labels</span>
        </div>
      </Part>
      <Part name="Button">
        <Button variant="primary">Primary</Button><Button>Secondary</Button><Button variant="ghost">Ghost</Button><Button variant="danger">Danger</Button>
        <Button size="sm" icon={<Plus size={15} />}>Small</Button><Button variant="primary" size="lg">Large</Button><Button busy>Saving</Button><Button disabled>Disabled</Button>
        <IconButton label="Notify" keys="B"><Bell size={18} /></IconButton>
      </Part>
      <Part name="Form">
        <div className="grid w-full max-w-md gap-4">
          <Field label="Name" hint="It can be a nickname."><Input defaultValue="Imogen" /></Field>
          <Field label="Room" error="That’s longer than a room usually is."><Input defaultValue="The third door past the canteen" /></Field>
          <Field label="Subject"><Select defaultValue="m"><option value="m">Mathematics</option><option value="s">Science</option></Select></Field>
          <Field label="Notes"><Textarea placeholder="Anything to remember" /></Field>
        </div>
      </Part>
      <Part name="Checkbox, Switch, Segmented">
        <Checkbox checked={on} onChange={setOn} label="Square" /><Checkbox round checked={on} onChange={setOn} label="Round" /><Switch checked={on} onChange={setOn} label="Switch" />
        <Segmented label="Week" value={week} onChange={setWeek} options={[{ value: "a", label: "A" }, { value: "b", label: "B" }]} className="w-28" />
      </Part>
      <Part name="Choice">
        <Choice className="w-full max-w-md" label="Pick" value={choice} onChange={setChoice} options={[{ value: "one", label: "From a screenshot", hint: "Quickest. You check it before it’s saved." }, { value: "two", label: "By hand", hint: "About five minutes." }, { value: "three", label: "Not yet", disabled: true }]} />
      </Part>
      <Part name="ColourPicker"><ColourPicker value={colour} onChange={setColour} className="w-full max-w-sm" /></Part>
      <Part name="Subject colours">
        {SUBJECT_PALETTE.map((c, i) => (
          <div key={c.name} data-subject={i} className="flex w-36 items-center gap-2 rounded-block bg-fill p-2 text-ink">
            <SubjectTile colour={i} strong>{i}</SubjectTile><span className="flex-1 text-small font-medium">{c.name}</span><span className="size-2.5 rounded-full bg-solid" />
          </div>
        ))}
      </Part>
      <Part name="Overlays">
        <Button onClick={() => setOpen("dialog")}>Dialog</Button><Button onClick={() => setOpen("sheet")}>Sheet</Button>
        <Button onClick={() => void confirm({ title: "Remove week B?", body: "Its 30 classes go. Week A stays.", action: "Remove week B", danger: true })}>Confirm</Button>
        <Button onClick={() => toast("Task deleted", { action: { label: "Undo", run: () => {} } })}>Toast</Button>
        <Menu label="More" items={[{ label: "Edit", onSelect: () => {}, keys: "E" }, { label: "Delete", icon: <Trash2 size={16} />, danger: true, apart: true, onSelect: () => {} }]} trigger={(props) => <button {...props} type="button" className="press h-10 rounded-control bg-wash-2 px-4 font-medium">Menu</button>} />
      </Part>
      <Part name="Notice, Tag, Kbd, Loader, Skeleton, mark">
        <div className="grid w-full max-w-xl gap-4">
          <Notice action={<Button size="sm" variant="primary">Add week B</Button>}>Week B isn’t here yet, so only the bells are shown.</Notice>
          <Notice tone="warn">Two classes need checking.</Notice><Notice tone="danger">That picture couldn’t be read.</Notice>
        </div>
        <Tag>Admin</Tag><Tag tone="ok">On</Tag><Tag tone="warn">Paused</Tag><Tag tone="danger">Disabled</Tag><Kbd>Ctrl K</Kbd><Loader /><Skeleton className="h-5 w-32" /><DayMark lit={2} size={32} />
      </Part>
      <Part name="Table">
        <Table label="People" className="w-full max-w-2xl">
          <thead><tr><Th>Name</Th><Th>Year</Th><Th number>Imports</Th></tr></thead>
          <tbody>{[["Priya Raman", 9, 4], ["Tess Holloway", 9, 12]].map(([n, y, i]) => <tr key={n}><Td className="font-medium">{n}</Td><Td>{y}</Td><Td number>{i}</Td></tr>)}</tbody>
        </Table>
      </Part>
      <Section title="Section and Row" description="How Settings is laid out.">
        <Row label="Imports" hint="Turns off reading screenshots for everyone."><Switch checked={on} onChange={setOn} label="Imports" /></Row>
        <Row label="Limit"><Input className="w-24" inputMode="numeric" defaultValue="5" /></Row>
      </Section>
      <EmptyState title="No feedback yet" action={<Button>Do the one thing</Button>}>When someone sends some, it turns up here.</EmptyState>
      <Dialog open={open === "dialog"} onClose={() => setOpen(null)} title="A dialog" footer={<Button variant="primary" onClick={() => setOpen(null)}>Done</Button>}>For a decision or a short form.</Dialog>
      <Sheet open={open === "sheet"} onClose={() => setOpen(null)} title="A sheet">For looking at one thing without leaving the page.</Sheet>
    </div>
  );
};

/** Both themes, side by side when there's room. */
export const Kit = () => (
  <div className="grid 2xl:grid-cols-2">
    <div data-theme="dark" data-accent="blue"><Everything /></div>
    <div data-theme="light" data-accent="blue"><Everything /></div>
  </div>
);
