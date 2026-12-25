import { Shell } from "@/components/app/Shell";

/** Everything with the sidebar and tab bar around it. */
export default function MainLayout({ children }: { children: React.ReactNode }) {
  return <Shell>{children}</Shell>;
}
