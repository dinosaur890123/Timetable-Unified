import type { Metadata } from "next";
import { googleIsSetUp } from "@/components/auth/google";
import { ReadingShell } from "@/components/auth/ReadingShell";
import { sydneyTime } from "@/lib/timetable/time";

export const metadata: Metadata = {
  title: "Privacy",
  description: "What Synchron keeps about you, who handles it, and how to take it with you or delete it.",
  alternates: { canonical: "/privacy" },
};

const EMAIL = "synchron.work@gmail.com";

const Part = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section>
    <h2>{title}</h2>
    <div>{children}</div>
  </section>
);

export default function PrivacyPage() {
  return (
    <ReadingShell year={Number(sydneyTime().date.slice(0, 4))}>
      <h1 className="auth-headline">Privacy.</h1>
      <p className="auth-lead">What Synchron keeps about you, who handles it, and how to get rid of it. For students and parents.</p>

      <Part title="What’s in your account">
        <ul>
          <li>Your name, email and year group.</li>
          <li>Your timetable, with the subjects, rooms and teachers’ names that are on it.</li>
          <li>Your tasks, and how you’ve set up the app.</li>
          <li>Any feedback you send.</li>
        </ul>
        <p>Your device keeps a copy of your timetable and tasks, so the app opens offline. Signing out removes it.</p>
      </Part>

      <Part title="What we note down">
        <ul>
          <li>When you last used the app.</li>
          <li>Which browser you used, each time you sign in.</li>
          <li>Each screenshot you add: when it was, whether it worked and what it cost us. Never the picture, or what was in it.</li>
        </ul>
        <p>We don’t keep your IP address.</p>
      </Part>

      <Part title="Screenshots">
        <p>If you add your timetable with a screenshot, the picture is sent to OpenAI to be read. Synchron doesn’t store it.</p>
        <p>OpenAI may keep it for up to 30 days to check for misuse, or longer if the law requires it or to prevent harm.</p>
        <p>Only the timetable you check and save goes in your account.</p>
        <p>Crop out anything you don’t want to send, or type your timetable in and there’s no picture to send.</p>
      </Part>

      <Part title="Who handles it">
        <dl>
          <div><dt>Vercel</dt><dd>runs the website.</dd></div>
          <div><dt>Neon</dt><dd>stores your account.</dd></div>
          <div><dt>Resend</dt><dd>sends our emails.</dd></div>
          <div><dt>OpenAI</dt><dd>reads the screenshots.</dd></div>
          {googleIsSetUp() && <div><dt>Google</dt><dd>signs you in, if you choose to use it.</dd></div>}
        </dl>
      </Part>

      <Part title="What we don’t do">
        <p>There are no ads, and we don’t sell your data.</p>
      </Part>

      <Part title="Download or delete it">
        <p>In Settings you can download everything in your account, or delete it all.</p>
        <p>The one thing left after that is what your screenshots cost us, with nothing to say they were yours.</p>
      </Part>

      <Part title="Who we are">
        <p>Synchron is independent. It isn’t affiliated with Sydney Girls High School or the NSW Department of Education.</p>
        <p>Questions? Email <a href={`mailto:${EMAIL}`}>{EMAIL}</a>.</p>
      </Part>

      <p className="auth-small">Last changed 25 December 2026.</p>
    </ReadingShell>
  );
}
