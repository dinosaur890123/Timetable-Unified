import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { LandingPage } from "@/components/landing/LandingPage";
import { hasSessionCookie } from "@/components/auth/session-cookie";
import { sydneyTime } from "@/lib/timetable/time";

const description = "Your timetable, live. Add it with one screenshot, for Sydney Girls High School.";

export const metadata: Metadata = {
  description,
  alternates: { canonical: "/" },
};

export default async function Home() {
  // Only a hint that someone may be signed in. The app does the real check, and sends a stale session to /sign-in.
  if (hasSessionCookie((await cookies()).getAll())) redirect("/today");
  return <LandingPage year={Number(sydneyTime().date.slice(0, 4))} />;
}
