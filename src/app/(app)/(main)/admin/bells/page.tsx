import type { Metadata } from "next";
import { BellsScreen } from "@/components/admin/BellsScreen";

export const metadata: Metadata = { title: "Bells and dates" };

export default function BellsPage() {
  return <BellsScreen />;
}
