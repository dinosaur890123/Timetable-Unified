import type { Metadata } from "next";
import { Ready } from "@/components/app/Ready";
import { TasksScreen, TasksSkeleton } from "@/components/app/TasksScreen";

export const metadata: Metadata = { title: "Tasks" };

export default function TasksPage() {
  return <Ready fallback={<TasksSkeleton />}><TasksScreen /></Ready>;
}
