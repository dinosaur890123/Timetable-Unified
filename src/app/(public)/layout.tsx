import type { Metadata, Viewport } from "next";
import { Stage } from "@/components/landing/Stage";

export const viewport: Viewport = { themeColor: "#171411", colorScheme: "dark" };

export const metadata: Metadata = {
  openGraph: { type: "website", siteName: "Synchron", locale: "en_AU" },
  twitter: { card: "summary_large_image" },
};

export default function PublicLayout({ children }: LayoutProps<"/">) {
  return <Stage>{children}</Stage>;
}
