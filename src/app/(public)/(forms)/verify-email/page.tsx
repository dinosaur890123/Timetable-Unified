import type { Metadata } from "next";
import { VerifyEmail, type VerifyStep } from "@/components/auth/VerifyEmail";

export const metadata: Metadata = {
  title: "Confirm your email",
  robots: { index: false },
  referrer: "strict-origin",
};

export default async function VerifyEmailPage({ searchParams }: PageProps<"/verify-email">) {
  const { token, error, done } = await searchParams;
  const start: VerifyStep = error ? "expired" : typeof token === "string" && token ? "checking" : done ? "confirmed" : "ask";
  return <VerifyEmail start={start} token={typeof token === "string" ? token : null} />;
}
