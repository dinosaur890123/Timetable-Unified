import type { Metadata } from "next";
import { AdminSettingsScreen } from "@/components/admin/AdminSettingsScreen";

export const metadata: Metadata = { title: "Settings" };

export default function AdminSettingsPage() {
  return <AdminSettingsScreen />;
}
