/** A new page fades in. It's there straight away, so nothing waits for this. */
export default function PageTemplate({ children }: { children: React.ReactNode }) {
  return <div className="page">{children}</div>;
}
