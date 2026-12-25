"use client";

import { domMax, LazyMotion, MotionConfig } from "motion/react";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { onRefused, runStore, useAppState } from "@/lib/client/app";
import { applyLook } from "@/lib/client/theme-script";
import { startWorker } from "@/lib/client/worker";
import { ConfirmHost } from "../ui/Confirm";
import { toast, Toaster } from "../ui/Toast";
import { TooltipHost } from "../ui/Tooltip";

// Things that open on request, fetched once the page has settled.
const Overlays = dynamic(() => import("./Overlays").then((m) => m.Overlays), { ssr: false });

/** Runs the app: the store, the theme, the service worker, and everything that floats above a page. */
export const AppProvider = ({ children }: { children: ReactNode }) => {
  const { bundle } = useAppState();
  const router = useRouter();
  const path = usePathname();
  const prefs = bundle?.user.prefs;
  const theme = prefs?.theme;
  const accent = prefs?.accent;

  useEffect(() => {
    onRefused((message) => toast(message, { tone: "danger" }));
    const stop = runStore();
    startWorker();
    return stop;
  }, []);

  useEffect(() => {
    if (!theme || !accent) return;
    applyLook({ theme, accent });
    if (theme !== "system") return;
    const media = window.matchMedia("(prefers-color-scheme: light)");
    const change = () => applyLook({ theme, accent });
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, [theme, accent]);

  // Someone who hasn't said what year they're in has nowhere else to be yet.
  const unfinished = bundle ? bundle.user.yearGroup === null : false;
  useEffect(() => {
    if (unfinished && path !== "/welcome") router.replace("/welcome");
  }, [unfinished, path, router]);

  return (
    <LazyMotion features={domMax} strict>
      <MotionConfig reducedMotion="user">
        {children}
        {bundle && <Overlays />}
        <ConfirmHost />
        <Toaster />
        <TooltipHost />
      </MotionConfig>
    </LazyMotion>
  );
};

