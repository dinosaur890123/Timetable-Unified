import type { Metadata } from "next";
import { ResetPassword } from "@/components/auth/ResetPassword";

export const metadata: Metadata = {
  title: "Choose a new password",
  robots: { index: false },
  // The address has a one-time token in it. Don't pass it on to anywhere else.
  referrer: "strict-origin",
};

export default async function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  const { token, error } = await searchParams;
  return <ResetPassword token={typeof token === "string" && token && !error ? token : null} />;
}
