import type { Metadata } from "next";
import { AdminFrame } from "@/components/admin/AdminFrame";

export const metadata: Metadata = { title: { default: "Admin", template: "%s · Synchron admin" }, robots: { index: false } };

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AdminFrame>{children}</AdminFrame>;
}
