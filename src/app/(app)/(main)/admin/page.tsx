import type { Metadata } from "next";
import { OverviewScreen } from "@/components/admin/OverviewScreen";

export const metadata: Metadata = { title: { absolute: "Synchron admin" } };

export default function AdminPage() {
  return <OverviewScreen />;
}
