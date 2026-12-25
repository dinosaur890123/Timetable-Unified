import type { Metadata } from "next";
import { FeedbackScreen } from "@/components/admin/FeedbackScreen";

export const metadata: Metadata = { title: "Feedback" };

export default function FeedbackPage() {
  return <FeedbackScreen />;
}
