import type { Metadata } from "next";
import { AnnouncementsScreen } from "@/components/admin/AnnouncementsScreen";

export const metadata: Metadata = { title: "Announcements" };

export default function AnnouncementsPage() {
  return <AnnouncementsScreen />;
}
