import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Kit } from "@/components/app/Kit";

export const metadata: Metadata = { title: "Kit", robots: { index: false } };

/** Every component in both themes, for working on them. Doesn't exist in production. */
export default function KitPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <Kit />;
}
