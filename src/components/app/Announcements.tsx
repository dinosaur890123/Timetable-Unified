"use client";

import { X } from "lucide-react";
import type { Announcement } from "@/lib/api/contract";
import { store } from "@/lib/client/app";
import { cx } from "../ui/cx";
import { IconButton } from "../ui/IconButton";

/** What the school or Synchron wants to say, at the top of Today. Plain text, and gone once it's been read. */
export const Announcements = ({ items, className }: { items: Announcement[]; className?: string }) =>
  items.length === 0 ? null : (
    <ul className={cx("grid gap-1", className)}>
      {items.map((item) => (
        <li key={item.id} className="flex items-start gap-3">
          <span aria-hidden className={cx("mt-[0.4375rem] size-2 shrink-0 rounded-full", item.tone === "warning" ? "bg-warn" : "bg-accent")} />
          <p className="min-w-0 flex-1 text-pretty [overflow-wrap:anywhere]">
            <span className="font-medium">{/[.!?]$/.test(item.title) ? item.title : `${item.title}.`}</span>
            {item.body && <span className="text-fg-2"> {item.body}</span>}
          </p>
          <IconButton size="sm" label={`Dismiss “${item.title}”`} onClick={() => store.dismiss(item.id)} className="-mt-1"><X size={16} /></IconButton>
        </li>
      ))}
    </ul>
  );
