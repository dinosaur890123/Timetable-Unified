"use client";

import { Check, Mail, RotateCcw } from "lucide-react";
import { useState } from "react";
import type { AdminFeedback } from "@/lib/api/contract";
import { api } from "@/lib/client/api";
import { useClock24 } from "@/lib/client/app";
import { asApiError, audit, feedback, noteRefusal, overview, useResource } from "@/lib/client/admin/data";
import { ago, mid } from "@/lib/client/admin/words";
import { nowMs } from "@/lib/client/clock";
import { plural } from "@/lib/client/format";
import { Button } from "../ui/Button";
import { Segmented } from "../ui/Choices";
import { PageHeader, Skeleton } from "../ui/Page";
import { toast } from "../ui/Toast";
import { Loaded } from "./Loaded";

const KINDS = { problem: "Problem", idea: "Idea", other: "Other" } as const;
const PLACES: Record<string, string> = { "/today": "Today", "/week": "Week", "/tasks": "Tasks", "/settings": "Settings", "/import": "Import", "/welcome": "Welcome" };

/** Opens their own email app, with what was said underneath, so it's clear what's being answered. */
const replyTo = ({ userEmail, userName, message }: AdminFeedback) => {
  const quoted = message.slice(0, 1200).split("\n").map((line) => `> ${line}`).join("\n");
  const body = `Hi ${userName?.split(" ")[0] || "there"},\n\n\n\n${quoted}\n`;
  return `mailto:${userEmail}?subject=${encodeURIComponent("Your message about Synchron")}&body=${encodeURIComponent(body)}`;
};

const mark = async (item: AdminFeedback, status: AdminFeedback["status"], undo = true) => {
  const set = (to: AdminFeedback["status"]) => feedback.put((list) => list.map((f) => (f.id === item.id ? { ...f, status: to } : f)));
  set(status);
  try {
    await api.admin.patchFeedback(item.id, status);
    void overview.refresh();
    void audit.refresh();
    if (undo) toast(status === "done" ? "Marked as done" : "Back on the list", { action: { label: "Undo", run: () => void mark(item, item.status, false) } });
  } catch (failure) {
    set(item.status);
    noteRefusal(failure);
    toast(asApiError(failure).message, { tone: "danger" });
  }
};

const Message = ({ item, clock24 }: { item: AdminFeedback; clock24: boolean }) => (
  <li className="border-b border-line py-5 first:border-t">
    <p className="text-small text-fg-3 tabular-nums">
      <span className="font-medium text-fg-2">{KINDS[item.kind]}</span>, {mid(ago(item.createdAt, nowMs(), clock24))}{item.page && `, from ${PLACES[item.page] ?? item.page}`}
    </p>
    <p className="mt-1.5 whitespace-pre-line text-pretty [overflow-wrap:anywhere]">{item.message}</p>
    <div className="mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <p className="min-w-0 text-small text-fg-2 [overflow-wrap:anywhere]">{item.userName ?? "Someone who’s since left"}{item.userEmail && <span className="text-fg-3"> {item.userEmail}</span>}</p>
      <div className="ml-auto flex gap-2">
        {item.userEmail && <Button size="sm" variant="ghost" icon={<Mail size={15} />} onClick={() => { window.location.href = replyTo(item); }}>Reply</Button>}
        {item.status === "open"
          ? <Button size="sm" icon={<Check size={15} />} onClick={() => void mark(item, "done")}>Done</Button>
          : <Button size="sm" icon={<RotateCcw size={14} />} onClick={() => void mark(item, "open")}>Put back</Button>}
      </div>
    </div>
  </li>
);

const Contents = ({ show }: { show: AdminFeedback["status"] }) => {
  const { data } = useResource(feedback);
  const clock24 = useClock24();
  if (!data) return null;
  const items = data.filter((f) => f.status === show);
  if (!items.length) {
    return <p className="max-w-[40rem] py-4 text-pretty text-fg-2">{show === "done" ? "Nothing’s been marked as done yet." : data.length ? "You’re all caught up." : "Nobody’s written in yet. Students can from their account menu or Settings, and it comes here."}</p>;
  }
  return <ul className="max-w-[46rem]">{items.map((item) => <Message key={item.id} item={item} clock24={clock24} />)}</ul>;
};

/** What students have said, until someone's dealt with it. */
export const FeedbackScreen = () => {
  const list = useResource(feedback);
  const [show, setShow] = useState<AdminFeedback["status"]>("open");
  const open = list.data?.filter((f) => f.status === "open").length ?? 0;
  return (
    <>
      <PageHeader
        className="mb-6 max-md:mb-5" title="Feedback" subtitle={list.data ? (open ? `${plural(open, "message")} to deal with` : "Nothing to deal with") : " "}
        actions={<Segmented label="Show" size="sm" value={show} onChange={setShow} options={[{ value: "open", label: "Open" }, { value: "done", label: "Done" }]} />}
      />
      <Loaded parts={[list]} retry={() => void feedback.refresh()} skeleton={<div className="grid max-w-[46rem] gap-4"><Skeleton className="h-28" /><Skeleton className="h-28" /></div>}>
        <Contents show={show} />
      </Loaded>
    </>
  );
};
