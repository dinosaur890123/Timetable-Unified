import type { Metadata } from "next";
import { Ready } from "@/components/app/Ready";
import { WeekScreen, WeekSkeleton } from "@/components/app/WeekScreen";

export const metadata: Metadata = { title: "Week" };

export default function WeekPage() {
  return <Ready fallback={<WeekSkeleton />}><WeekScreen /></Ready>;
}
