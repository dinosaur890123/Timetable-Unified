import "@/components/app/shell.css";

/**
 * No sidebar or tab bar here. It's one job with a beginning and an end, often someone's first minute with Synchron: the week needs the
 * room, a phone needs the bottom of the screen for Save, and there's nothing in Today or Tasks yet to go to. The cross goes back.
 */
export default function ImportLayout({ children }: { children: React.ReactNode }) {
  return <main id="page" tabIndex={-1} className="import outline-none">{children}</main>;
}
