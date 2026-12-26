# Synchron's design

A timetable students open between classes, many times a day, mostly for a few seconds. It should feel like a good watch:
plain to read, nicely made, and worth looking at when nothing is happening.

Tokens are in `src/app/globals.css` and `src/app/subjects.css`. Components are in `src/components/ui` (anywhere) and
`src/components/app` (knows about timetables). In development, `/kit` shows them in both themes, and
[Working on it](#working-on-it) says how to see every state of every page.

## Principles

1. **Answer first.** Every screen has one question. Today: where am I, how long is left, what and where is next. The answer
   is the biggest thing on the page and it's there before anything animates or loads.
2. **The big number is what you need next.** In class that's the time left. Between classes it's the room to walk to. After
   school it's tomorrow's first bell. It isn't always a countdown.
3. **One dotted thing.** The day ring on Today is the signature. It says something true about the day in every state. Nothing
   else gets dots, except the small moments listed below.
4. **Ordinary controls, made well.** Sidebar, tabs, lists, switches. Nobody should have to learn this app.
5. **Paper and ink.** Two grounds, one ink, one accent. Colour otherwise belongs to subjects, so colour always means a class.
6. **Lines and space before boxes.** Rows on a page, separated by space or a hairline. A filled block means something: a class
   on the grid, or the class that's on right now.

## Colour

| Token (`bg-`, `text-`, `border-`) | Dark | Light | Use |
| --- | --- | --- | --- |
| `ground` | `#171411` warm ink | `#f7f1e6` warm paper | The page and the sidebar |
| `sunken` | `#110f0d` | `#efe7d9` | A well, for something set into the page such as a picture waiting to be read |
| `raised` | `#211d19` | `#fffcf6` | Dialogs, sheets, menus, toasts, inputs |
| `fg` | `#f4ebda` cream | `#171411` | Text that answers. Also the primary button's fill |
| `fg-2` | `#ada69a` 7.6:1 | `#56524d` 6.9:1 | Supporting text |
| `fg-3` | `#979186` 5.9:1 | `#635f59` 5.6:1 | Times, hints, finished classes. The quietest text there is |
| `line` | cream 11% | ink 12% | Hairlines |
| `edge` | `#716b62` 3.5:1 | `#8d8880` 3.1:1 | Borders of inputs, checkboxes and switches |
| `thumb` | `#3c362f` | `#fffcf6` | The part of a control that slides |
| `wash`, `wash-2` | cream 5%, 10% | ink 5%, 9% | Hover, then pressed or selected |
| `accent` | per accent | per accent | Marks and fills: the lit arc, a switch that's on, the now line |
| `accent-ink` | per accent | per accent | The same colour as readable text, and the focus ring |
| `danger`, `warn`, `ok` | | | Status text. Never a filled banner |

Never blue-black, pure black or pure white. Dark is the brand's ink, light is its cream.

**Accent.** `blue` (`#e2b84b`, `#946300` on light) is SGHS's gold. `coral`, `moss`, `plum`, `amber` and `ink` are choices in
Settings, set with `data-accent` on `<html>`. The accent means *live* or *chosen* and nothing else. The primary button is `fg`
on `ground`, so the accent never has to shout. Every `accent` is at least 3:1 on the ground and every `accent-ink` at least 4.5:1.

**Themes.** `data-theme="light"` or `"dark"` on `<html>`, set before the first paint by the only inline script
(`src/lib/client/theme-script.ts`). Both attributes work on any element, inside either theme, which is how `/kit` shows two at once.

### The twelve subject colours

`Subject.colour` is an index. Put `data-subject={colour}` on an element and use `bg-fill` (a block), `text-ink` (text on it, also
readable on the page) and `bg-solid` (dots and marks). All twelve share one lightness per role, so any two sit together and no
subject shouts. Text on a fill is at least 7:1; a solid is at least 3.3:1 on the page.

| Index | Name | OKLCH hue | Dark fill / solid | Light fill / solid |
| --- | --- | --- | --- | --- |
| 0 | Red | 26 | `.318 .052` / `.745 .124` | `.888 .047` / `.610 .131` |
| 1 | Yellow | 95 | `.353 .060` / `.795 .136` | `.908 .054` / `.590 .121` |
| 2 | Amber | 60 | `.328 .057` / `.755 .130` | `.893 .052` / `.610 .138` |
| 3 | Olive | 120 | `.323 .052` / `.755 .118` | `.888 .047` / `.605 .125` |
| 4 | Green | 150 | `.318 .049` / `.745 .112` | `.888 .045` / `.600 .119` |
| 5 | Teal | 181 | `.318 .044` / `.745 .100` | `.888 .040` / `.600 .106` |
| 6 | Cyan | 220 | `.318 .047` / `.745 .112` | `.888 .042` / `.605 .110` |
| 7 | Stone | 75, almost none | `.318 .012` / `.745 .029` | `.888 .011` / `.610 .031` |
| 8 | Periwinkle | 268 | `.318 .055` / `.745 .124` | `.888 .049` / `.610 .131` |
| 9 | Violet | 297 | `.318 .052` / `.745 .118` | `.888 .047` / `.610 .125` |
| 10 | Plum | 327 | `.318 .052` / `.745 .118` | `.888 .047` / `.610 .125` |
| 11 | Pink | 358 | `.318 .052` / `.745 .124` | `.888 .047` / `.610 .131` |

Values are `L C` at that hue. Ink is `.87 .066` on dark and `.38 .08` on light. The list, with `nearestColour(hue, chroma)` for
matching a colour from a screenshot and `freeColour(used)` for a new subject, is `src/lib/client/palette.ts`.

## Type

Geist, one family. Weights: 400 to read, 500 for names and labels, 600 for headings and the big number. Nothing heavier.

| Class | Size / line | Use |
| --- | --- | --- |
| `text-title` | 36 / 40, −0.042em, 600 | One per page: the day, or the page's name. 30px on phones |
| `text-heading` | 20 / 26, −0.022em, 600 | A section, a dialog's title |
| `text-lead` | 17 / 24, 500 | A subject's name in a list, the line under the big number |
| `text-body` | 15 / 22 | Everything |
| `text-small` | 13 / 18 | Teachers, dates, hints |
| `text-micro` | 12 / 16 | Tab bar and grid labels. The smallest size there is |

The big number is set by the ring: a quarter of its width, 600, −0.05em, always `tabular-nums`. Times, rooms and counts are
`tabular-nums` too, so nothing shivers. No uppercase labels, no letterspacing, no mono for decoration. Sizes are in `rem`, and
very large windows scale the root (17, 18, then 20px) so the app fills them instead of floating in the middle.

## Space and shape

- A 4px grid. 4 and 8 inside a control, 12 and 16 between things that belong together, 32 to 56 between groups.
- Radii: `rounded-control` 10 for buttons and inputs, `rounded-block` 12 for a class, `rounded-sheet` 18 for dialogs and sheets,
  `rounded-chip` 6 for the small things inside them.
- Only things that float have a shadow (`shadow-float`): menus, dialogs, sheets, toasts. Nothing on the page is lifted.
- Touch targets are 44px. Use `hit` to grow one without changing how it looks.
- z-index: page 0, navigation 20, toasts 60, the moon 70. Dialogs and menus are in the browser's top layer.

## Layout

| Width | Navigation | Page |
| --- | --- | --- |
| under 768 | Tab bar at the bottom, over the safe area | One column, 20px sides |
| 768 to 1023 | Rail, 80px, icon over label | One column, 40px sides. The week is a grid from here up |
| 1024 and up | Sidebar, 240px, on the page's own ground behind a hairline | 56px sides, up to 1120px, from the left |

Importing (`/import`) is the one signed-in place without navigation: a bar with a cross, the work, and on phones the next step along the
bottom. It's a job with an end, and the week and Save need the room.

A page is a `.wrap` (or `.wrap wrap--wide` for a table or a grid) starting with a `PageHeader`: title, one line under it, actions on the
right. Content is left-aligned. Text columns stop at 640px.

## Components

All in `src/components/ui` unless noted. States to keep: rest, hover (`wash`), pressed (`press`), focus (2px `accent-ink`, 2px
off), disabled (45%, and say why nearby if it isn't obvious), busy (label stays, width doesn't change).

| Component | Notes |
| --- | --- |
| `Button` | `primary` (one per view), `secondary` (wash), `ghost`, `danger`. `size="lg"` for the end of a flow. `busy` shows the arcs beside the label. `href` makes it a link |
| `IconButton` | Needs a `label`. Shows it as a tooltip, with `keys` if there's a shortcut. `tip(label, keys)` does the same for anything |
| `Field`, `Input`, `Textarea`, `Select` | `Field` joins the label, hint and error. 16px on phones so iOS doesn't zoom. `Select` is the native one |
| `Checkbox`, `Switch`, `Segmented`, `Choice` | `Switch` acts at once, `Checkbox` waits for a button (or is a task). `Segmented` is for 2 to 4 short options, `Choice` for a few that need explaining |
| `Dialog` | For a decision. Comes up as a sheet on phones |
| `Sheet` | For looking at one thing without leaving the page. Right on desktop, bottom on phones, where it can be pulled down |
| `confirm()` | `await confirm({ title, body, action, danger })`. Say what will be lost |
| `Popover`, `Menu` | Anchored, flips to fit. `Menu` has arrow keys and typeahead |
| `toast()` | One line, with an optional action such as Undo. Six seconds, waits while pointed at |
| Tooltip (`tip()`) | Only names an icon or shows a shortcut. Never the only place something is said |
| `Notice` | A sentence in the page with an optional action. `tone` info, warn or danger colours the dot, not a box |
| `EmptyState` | What goes here and the one thing to do about it. Left-aligned like everything else |
| `Table` | Hairline rows, sticky header, numbers right-aligned. Scrolls inside itself on phones |
| `Row`, `Section` | Settings-style: label and hint left, control right |
| `Loader` | Five arcs with a light going round. Never for something under 400ms |
| `Skeleton` | Same size as what's coming |
| `Kbd`, `Tag` | A key; a short status word such as Admin or Off |
| `app/SubjectTile` | Period number on the subject's fill |
| `app/Pickers` | `ColourPicker` for one of the twelve, `SubjectOptions` to fill a `Select` |
| `app/TaskFields` | `SubjectChip` and `DueChip`, for choosing in the middle of a line |
| `app/DayList` | A day as rows |
| `app/WeekGrid` | Five days in proportion to time, and `DayColumn` for one on a phone. Give it `daysOf(schedule, timetable, week, null, false)`, `onPick`, `flags` (why a class needs checking) and `emptyLabel` to edit with it |
| `app/GapNotice` | Why classes are missing, and the button that fixes it |
| `import/EditGrid` | The same grid to change: choose, paint, drag and type, with roll call as a slot of its own. `EditPager` for phones |
| `import/MiniWeek` | A whole week in miniature, just its colours |
| `admin/DayStrip` | A day's bells to scale, in greys. Always beside the times in words |
| `admin/TermCalendar` | A term by week, with B weeks shaded and days off struck through |
| `admin/FormFooter` | The buttons at the end of a form in a dialog. They stay in sight while the rest scrolls |
| `ring/DayRing` | See below |

**A class in a list** is time, tile, name over teacher, room. The room is on the right in `text-lead`, because it's what people
look for. Breaks are one quiet line. The live class is the only filled row, in its subject's colour, filling as it goes. Finished
ones drop to `fg-3`, though homework that's still to do under them doesn't. In the week, what's on now is turned inside out and fills from
the top, a day off is outlines, and a day with its own bells is drawn to them.

**The admin pages** are ordinary pages with a strip of names across the top. The overview's title is the answer ("All's well", "Two things to
check"), and what needs doing comes before any numbers. Rows that open something are the whole width with a chevron. Anything that reaches students is
drafted, summed up in sentences and saved once. Amber says what a change does to people, red says what they'd lose.

## Motion

Things move because something happened, and get out of the way quickly.

| What | How |
| --- | --- |
| Hover, colour | 150ms |
| Press | Scale .975 in 70ms, back in 260ms with a small overshoot (`press`) |
| The nav pill, segments, switches | 260ms `--ease-spring`, transform only |
| Dialog, menu, popover in / out | 180ms / 120ms: opacity, 6px, scale .98 |
| Sheet | 280ms `--ease-out`. Follows the finger, and can be caught mid-way |
| Changing page or day | New content fades in over 160ms. It doesn't slide and nothing waits for it |
| A task done | Tick draws 160ms, line strikes 220ms, then the row folds away. Undo for six seconds |
| The bell | The ring ripples once and the filled row springs down to the next class |
| A screenshot being read | It comes apart into dots, a lens passes over them while it waits, and then each class's dots become its block in the week, in under a second. Any press skips it |

Only `transform` and `opacity`, apart from folding a row. Interruptible everywhere: a dialog that's leaving doesn't block what's behind it.
Nearly all of it is CSS. The `motion` library is only for lists whose rows come and go, and only the pages that need it load it
(`LazyMotion` with `domAnimation`). The countdown changes its digits and doesn't
animate them: a big ticking number is stressful enough. With `prefers-reduced-motion` things change in place.

## The day ring

`src/components/ring`. Five arcs, like the logo, because a school day is five classes. A day with fewer halves its longest and
one with more lets short neighbours share. Light goes clockwise.

| State | The ring |
| --- | --- |
| Before school, or another day | Five quiet arcs |
| A class | That arc lit in the accent up to now. Finished arcs keep some light |
| Free period, recess, lunch | The grains loosen and drift |
| Hive | They settle into a honeycomb and warm up, then let go |
| A bell, if you're here for it | One ripple |
| The last bell | The whole ring lit for a moment |
| Weekend, day off | Loose and unlit |
| Holidays | Loose, with light for as much of the break as has gone |
| Summer holidays, late term 4 | A few fairy lights |

It's a slider. Drag it and the day follows: the words in the middle, the row in the list, the light. Let go and it returns to now.
Arrows move five minutes, Page Up and Down go bell to bell, Escape lets go.

Rules: the words are HTML and never wait for it. A static dotted SVG is there first and stays if there's no WebGL2, with reduced
motion, on a device that can't keep up, or with the ring turned off. 30 frames a second at rest, 20 when nobody's touched anything for a
while, 12 when the window isn't focused, none when hidden or scrolled away. One canvas for the whole app, let go of a minute after it was last seen.

## Little surprises

Found, not announced. Each comes from something real, never blocks, makes no sound, never repeats itself in a row, and doesn't
happen with reduced motion.

| | When |
| --- | --- |
| The Friday bell | The last bell of the week or term, if you're on Today. The digits shake loose, fall and burst |
| The moon | First open after midnight, once a night. Any press sends it away |
| Still English | The third reload in a row, when nothing has changed |
| Winding up | Hold the logo (or the Today tab) and the ring winds back. Let go |
| The honeycomb | Every Hive |
| The logo keeps time | Its lit arc is the period you're in |
| All five | Finish the last task on the list and the five arcs light one by one |

## Voice

Short, warm, plain. Sentence case. Australian spelling. Say what happened and what to do: "That needs a connection. Try again
when you're back online." Verbs on buttons: "Add a week", "Delete account". Times are "8:55 am" in a sentence and "8:55" in a list.
Nothing the app can't do, no jokes about marks, attendance or being late, no exclamation marks, no emoji, no em dashes.

## Don't

- Put dots behind text, on panels or in empty corners. If a page looks good without them, leave them out.
- Use gradients, glass, glows, coloured stripes down the side of things, or cards for things that are really a list.
- Lay out numbers as a wall of tiles. A sentence or a table says it better.
- Use a pill or badge where a word will do.
- Add a colour that isn't a token, a size that isn't in the table, or a second primary button.
- Centre a page. Only the ring centres its words.

## Working on it

`NEXT_PUBLIC_FIXTURES=1 npm run dev` runs the signed-in app on a made-up server in the browser. No account, no database.

- `?fixture=` signs in as someone: `default`, `new`, `empty`, `only-a`, `only-b`, `last-year`, `free`, `early`, `long`, `altered`, `admin`
  (and `admin-new`, `admin-trouble`, `admin-offline`, `admin-broken`, `admin-slow`), `offline`, `broken`, `slow`. They're described in `src/lib/client/fixtures/server.ts`. Changes last until the tab closes.
- `?at=2026-05-11T09:20` moves the app's clock to that time in Sydney, and it ticks on from there. `&speed=30` hurries it, `?at=now` puts it
  back. This works against the real server too. Neither exists in a production build.
- `npm run e2e:app` runs the journeys in `e2e/app.spec.ts` on that server.

Look at a change in both themes, at 390, 820 and 1440 wide at least, and at `fixture=long`.

**Adding a page.** Put it in `src/app/(app)/(main)/` for the sidebar and tab bar. The page file exports `metadata` and renders
`<Ready fallback={<Skeleton />}><Screen /></Ready>`, so the screen can assume there's a bundle. Read with the hooks in `src/lib/client/app.ts`
(`useBundle`, `useDayContext`, `useClock24`), read the time with `useNow` and `useMinute` from `clock.ts` (never `new Date()`), call the server through
`api`, and show `messageFor(error)` when it says no.

**Keep it light.** Import only types from `lib/api/contract.ts` and `lib/timetable/types.ts` in anything that runs in the browser. Their
values bring zod with them, which is 35 KB.

**Small print.** A component's own CSS file beats utility classes, so don't override one with the other. Put `data-autofocus` on what a dialog
should focus. Put `data-unsaved` on a page holding work that isn't a text box, so that a new version doesn't reload it.
