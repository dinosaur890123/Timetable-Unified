# Synchron for schools

A school timetable that knows what time it is. Students add theirs from one screenshot of the school portal, check it, and get a
live day: what's on now, how long is left, and where to go next. The first school is Sydney Girls High, at
`sghs.synchron.work`, with Year 9's bells to start with.

It's independent, and not run by the school.

## Running it

You need Node 22 or newer.

```bash
npm install
```

```bash
npm run dev
```

Nothing else is needed. With no settings there's a small database in `.data/`, emails are printed in the terminal, and importing gives a
made-up timetable. To be an admin, put your address in `ADMIN_EMAILS` in `.env.local` before you sign up.

To put it online, follow [docs/SETUP.md](docs/SETUP.md).

## Finding your way around

| | |
| --- | --- |
| `src/lib/timetable` | Works out what any day looks like: bells, terms, week A or B. No clock, no network |
| `src/lib/schools` | Each school's bells, terms and subjects. A subject's other names go in `sghs-subjects.ts`, so it reads neatly however it's printed |
| `src/lib/api/contract.ts` | What the browser and server say to each other. Routes are listed in [docs/CONTRACT.md](docs/CONTRACT.md) |
| `src/server` | Accounts, database, admin, and reading screenshots (`import/`) |
| `src/lib/client` | The copy kept on the device, working offline, the app's one clock |
| `src/components` | `ui` is for anywhere. `ring` is the day ring. The rest are named after their pages |
| [DESIGN.md](DESIGN.md) | How it should look, move and sound. Read it before changing anything visible |

## Checking it

| Command | Checks |
| --- | --- |
| `npm run typecheck`, `npm run lint`, `npm test` | Types, style, and the logic and server, against a real database in memory |
| `npm run e2e:app` | The app and importing, in a browser, on a made-up server |
| `npm run e2e:admin` | Admin, on the real server with made-up people |
| `npm run e2e landing auth` | The landing page and signing in |

Working on a page? `NEXT_PUBLIC_FIXTURES=1 npm run dev` signs you in as a made-up student. Add `?at=2026-05-11T09:20` to any address to set
the time, `&speed=30` to hurry it, and `?fixture=empty` (or `admin`, `only-a`, `offline` and others) to change who you are. `/kit` shows every
component. None of that exists in production.

## Licence

[AGPL-3.0](LICENSE), like Synchron.
