import type { Metadata } from "next";
import { ImportsScreen } from "@/components/admin/ImportsScreen";

export const metadata: Metadata = { title: "Imports" };

export default function ImportsPage() {
  return <ImportsScreen />;
}
