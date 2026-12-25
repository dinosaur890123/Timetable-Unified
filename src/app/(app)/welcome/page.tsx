import type { Metadata } from "next";
import { WelcomeScreen } from "@/components/app/WelcomeScreen";

export const metadata: Metadata = { title: "Welcome" };

export default function WelcomePage() {
  return <WelcomeScreen />;
}
