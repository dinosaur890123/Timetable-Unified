import type { Metadata } from "next";
import { Ready } from "@/components/app/Ready";
import { TodayScreen, TodaySkeleton } from "@/components/app/TodayScreen";

export const metadata: Metadata = { title: "Today" };

export default function TodayPage() {
  return <Ready fallback={<TodaySkeleton />}><TodayScreen /></Ready>;
}
