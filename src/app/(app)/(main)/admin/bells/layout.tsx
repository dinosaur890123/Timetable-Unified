import { SaveBar } from "@/components/admin/SaveBar";

/** One draft and one way to save it, whichever of these pages it was changed on. */
export default function BellsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div>
      {children}
      <SaveBar />
    </div>
  );
}
