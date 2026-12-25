<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# Synchron for schools

A timetable app for students. One codebase serves every school by hostname; Sydney Girls High (`sghs.synchron.work`) is the
first, with Year 9 bells only for now. Students upload a screenshot of their timetable and check it, or type it in.

- `docs/CONTRACT.md`, `src/lib/api/contract.ts` and `src/lib/timetable/types.ts` are the agreement between the server and
  the app. Change them deliberately, and both sides together.
- `src/lib/timetable/engine.ts` decides what a day looks like. Don't work out weeks, bells or terms anywhere else.
- Dates are `YYYY-MM-DD` strings in Sydney time. Use `src/lib/timetable/time.ts`, never the device's own time zone.
- `DESIGN.md` is the design system. Read it before touching anything visible.
- Never commit real students' or teachers' names, or a real screenshot. Test data is made up (`fixtures.ts`).
- Words in the app: short, plain, sentence case, Australian spelling. No emoji, no exclamation marks doing the work.
- `npm run typecheck`, `npm run lint`, `npm test` and `npm run build` all have to pass.
