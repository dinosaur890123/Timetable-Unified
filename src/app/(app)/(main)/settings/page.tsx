import type { Metadata } from "next";
import { Ready } from "@/components/app/Ready";
import { SettingsScreen, SettingsSkeleton } from "@/components/app/SettingsScreen";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return <Ready fallback={<SettingsSkeleton />}><SettingsScreen /></Ready>;
}
