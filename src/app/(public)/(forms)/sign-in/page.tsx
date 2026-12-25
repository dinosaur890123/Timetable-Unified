import type { Metadata } from "next";
import { googleIsSetUp } from "@/components/auth/google";
import { SignIn } from "@/components/auth/SignIn";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to Synchron to see your timetable.",
  alternates: { canonical: "/sign-in" },
};

export default function SignInPage() {
  return <SignIn google={googleIsSetUp()} />;
}
