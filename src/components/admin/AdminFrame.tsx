"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { useAppState } from "@/lib/client/app";
import { feedback, overview, useRefused, useResource } from "@/lib/client/admin/data";
import { useUnsaved } from "@/lib/client/admin/draft";

import { Ready } from "../app/Ready";
import { Button } from "../ui/Button";
import { EmptyState, Skeleton } from "../ui/Page";
import { toast } from "../ui/Toast";
import "./admin.css";

const PLACES = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/people", label: "People" },
  { href: "/admin/bells", label: "Bells and dates" },
  { href: "/admin/announcements", label: "Announcements" },
  { href: "/admin/imports", label: "Imports" },
  { href: "/admin/feedback", label: "Feedback" },
  { href: "/admin/settings", label: "Settings" },
  { href: "/admin/log", label: "Log" },
];

/** The admin pages by name. Scrolls sideways when there isn't room, with the one you're on in view. */
const Places = () => {
  const path = usePathname();
  const strip = useRef<HTMLElement>(null);
  const { data } = useResource(overview);
  const messages = feedback.get().data?.filter((f) => f.status === "open").length ?? data?.openFeedback ?? 0;
  const unsaved = useUnsaved();
  const at = PLACES.findLast((p) => (p.href === "/admin" ? path === p.href : path.startsWith(p.href)))?.href;

  useLayoutEffect(() => {
    const el = strip.current;
    const here = el?.querySelector<HTMLElement>("[aria-current]");
    if (el && here) el.scrollLeft = here.offsetLeft - (el.clientWidth - here.offsetWidth) / 2;
  }, [at]);
  useEffect(() => {
    const el = strip.current;
    if (!el) return;
    const note = () => {
      const end = el.scrollWidth - el.clientWidth - el.scrollLeft > 4;
      el.dataset.more = [el.scrollLeft > 4 && "start", end && "end"].filter(Boolean).join(" ");
    };
    note();
    el.addEventListener("scroll", note, { passive: true });
    const size = new ResizeObserver(note);
    size.observe(el);
    return () => { el.removeEventListener("scroll", note); size.disconnect(); };
  }, []);

  return (
    <nav ref={strip} aria-label="Admin" className="places">
      {PLACES.map(({ href, label }) => (
        <Link key={href} href={href} aria-current={href === at ? "page" : undefined} className="places__item">
          {label}
          {href === "/admin/feedback" && messages > 0 && <span className="places__count">{messages}<span className="sr-only"> to read</span></span>}
          {href === "/admin/bells" && unsaved && <span className="places__count">Not saved</span>}
        </Link>
      ))}
    </nav>
  );
};

export const FrameSkeleton = () => (
  <div className="wrap" aria-hidden>
    <div className="places">{PLACES.map((p) => <span key={p.href} className="places__item"><Skeleton className="h-4 w-20" /></span>)}</div>
    <Skeleton className="h-10 w-56 max-md:h-9" />
    <Skeleton className="mt-2 h-5 w-40" />
  </div>
);

/** Leaving with changes that haven't been saved. They're kept while the tab is open, so this says so rather than getting in the way. */
const useLeavingNote = () => {
  const path = usePathname();
  const router = useRouter();
  const unsaved = useUnsaved();
  const latest = useRef({ path, unsaved });
  useEffect(() => {
    const { path: was } = latest.current;
    latest.current = { path, unsaved };
    if (unsaved && inBells(was) && !inBells(path)) warnUnsaved(() => router.push("/admin/bells"));
  }, [path, unsaved, router]);
  // Out of admin altogether, which takes this with it.
  useEffect(() => () => {
    const { path: was, unsaved: still } = latest.current;
    setTimeout(() => { if (still && inBells(was) && !window.location.pathname.startsWith("/admin")) warnUnsaved(() => router.push("/admin/bells")); });
  }, [router]);
};
const inBells = (path: string) => path.startsWith("/admin/bells");
const warnUnsaved = (back: () => void) => toast("Your bells and dates aren’t saved, so students don’t have them yet.", { action: { label: "Go back", run: back }, lasts: 9000 });

const Inside = ({ children }: { children: ReactNode }) => {
  useLeavingNote();
  return <div className="wrap"><Places />{children}</div>;
};

/** Only for admins. The server checks every request too: this is so anyone else gets a sentence instead of a page of errors. */
export const AdminFrame = ({ children }: { children: ReactNode }) => {
  const role = useAppState().bundle?.user.role;
  const refused = useRefused();
  return (
    <Ready fallback={<FrameSkeleton />}>
      {role === "admin" && !refused ? (
        <Inside>{children}</Inside>
      ) : (
        <div className="wrap">
          <EmptyState title="This part isn’t for you" action={<Button variant="primary" href="/today">Back to Today</Button>}>
            It’s where the people who run Synchron look after it. If you think you should be one of them, ask whoever does it now.
          </EmptyState>
        </div>
      )}
    </Ready>
  );
};

