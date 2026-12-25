import type { Metadata } from "next";
import { ScheduleEditor } from "@/components/admin/ScheduleEditor";

export const metadata: Metadata = { title: "Bells" };

export default async function SchedulePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ScheduleEditor id={decodeURIComponent(id)} />;
}
