import { AuthShell } from "@/components/auth/AuthShell";
import { sydneyTime } from "@/lib/timetable/time";

export default function FormsLayout({ children }: LayoutProps<"/">) {
  return <AuthShell year={Number(sydneyTime().date.slice(0, 4))}>{children}</AuthShell>;
}
