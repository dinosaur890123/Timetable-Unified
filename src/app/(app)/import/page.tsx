import type { Metadata } from "next";
import { Suspense } from "react";
import { Ready } from "@/components/app/Ready";
import { ImportScreen } from "@/components/import/ImportScreen";
import { ImportSkeleton } from "@/components/import/ImportSkeleton";

export const metadata: Metadata = { title: "Add your timetable" };

export default function ImportPage() {
  return (
    <Suspense fallback={<ImportSkeleton />}>
      <Ready fallback={<ImportSkeleton />}><ImportScreen /></Ready>
    </Suspense>
  );
}
