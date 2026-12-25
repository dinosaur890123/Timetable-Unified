import type { MetadataRoute } from "next";
import { GROUND } from "@/lib/client/theme-script";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/today",
    name: "Synchron",
    short_name: "Synchron",
    description: "Your school timetable, live.",
    lang: "en-AU",
    start_url: "/today",
    scope: "/",
    display: "standalone",
    background_color: GROUND.dark,
    theme_color: GROUND.dark,
    categories: ["education", "productivity"],
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Week", url: "/week" },
      { name: "Tasks", url: "/tasks" },
    ],
  };
}
