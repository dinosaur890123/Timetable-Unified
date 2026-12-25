import type { Metadata } from "next";
import { ForgotPassword } from "@/components/auth/ForgotPassword";

export const metadata: Metadata = {
  title: "Reset your password",
  description: "Get a link to choose a new password for your Synchron account.",
  alternates: { canonical: "/forgot-password" },
};

export default function ForgotPasswordPage() {
  return <ForgotPassword />;
}
