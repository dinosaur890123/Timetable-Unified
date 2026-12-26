# Routes

Shapes are in `src/lib/api/contract.ts` and `src/lib/timetable/types.ts`. Errors are always `{ error: { code, message } }`
with a matching HTTP status, and `message` can be shown to the student. Everything except auth needs a session cookie.
Mutating routes check the `Origin` header.

| Route | Does | Body | Returns |
| --- | --- | --- | --- |
| `ALL /api/auth/*` | Better Auth: email and password, verification, reset, Google when configured | | |
| `GET /api/auth-options` | What the sign-in pages should offer (no session needed) | | `{ google: boolean, signups: boolean }` |
| `GET /api/bundle` | Everything the app needs | | `Bundle` |
| `PATCH /api/profile` | Name, year group, preferences. Only supported year groups are accepted. A new year group takes this school year's timetable with it | `ProfilePatch` | `{ user }` |
| `PUT /api/timetable` | Saves the whole timetable. Every `slotId` must exist in the year's bells | `{ timetable }` | `{ timetable }` |
| `DELETE /api/timetable` | Removes it | | `204` |
| `POST /api/import` | Reads a screenshot. Saves nothing. Multipart field `image`, and optionally `week` (`A`/`B`) | multipart | `ImportResponse` |
| `PUT /api/tasks/:id` | Creates or updates. An older `updatedAt` than the saved one is ignored | `Task` | `{ task }` |
| `DELETE /api/tasks/:id` | Removes it. Deleting something already gone is fine | | `204` |
| `POST /api/announcements/:id/dismiss` | Hides it for this student | | `204` |
| `POST /api/feedback` | Sends feedback | `feedbackPostSchema` | `204` |
| `GET /api/account/export` | Everything held about the student, as a JSON download | | file |
| `DELETE /api/account` | Deletes the account and everything with it | `{ confirm: "DELETE" }` | `204` |

Signing up, in and out keeps Better Auth's own format, `{ code, message }`. Besides its codes there are `SIGNUPS_CLOSED`,
`ACCOUNT_DISABLED`, `EMAIL_UNAVAILABLE`, `INVALID_NAME`, `TOO_LARGE` and `NOT_SET_UP`. Google comes back to `errorCallbackURL` with the
same codes in `?error=`. The link in a verification email signs in the browser that signed up and goes to `callbackURL`. In any other
browser it goes to `/sign-in?confirm=1`, where the right password finishes confirming the address.

## Admin (role `admin`, otherwise `403`). Every change is written to the audit log.

| Route | Does | Body | Returns |
| --- | --- | --- | --- |
| `GET /api/admin/overview` | Headline numbers, and whether emails and importing are working | | `AdminOverview` |
| `GET /api/admin/users?q=&show=&cursor=` | Search by name or email, newest first, 30 at a time. `show` is `admins`, `off` or `unconfirmed` | | `adminUsersSchema` |
| `PATCH /api/admin/users/:id` | Role, disable. Can't be used on yourself. Disabling ends their sessions | `adminUserPatchSchema` | `{ user }` |
| `DELETE /api/admin/users/:id` | Deletes someone. Can't be used on yourself | | `204` |
| `GET /api/admin/school` | Bells, terms and calendar days, their `version`, and how many students each year and slot has | | `adminSchoolSchema` |
| `PUT /api/admin/school` | Saves all of it. With the `version` it was opened at, it's refused with `conflict` if someone else has saved since | `adminSchoolPutSchema` | `{ school, version }` |
| `GET /api/admin/settings` / `PUT` | Switches and limits | `{ settings: AdminSettings }` | `{ settings }` |
| `GET /api/admin/imports` | The latest 100 imports. Never the pictures: they aren't kept | | `{ imports }` |
| `GET /api/admin/announcements` / `POST` | All of them, newest first | `announcementInputSchema` | `{ announcements }` / `{ announcement }` |
| `PATCH` / `DELETE /api/admin/announcements/:id` | Edit or remove | partial input | `{ announcement }` / `204` |
| `GET /api/admin/feedback` | Newest first | | `{ feedback }` |
| `PATCH /api/admin/feedback/:id` | Open or done | `{ status }` | `{ feedback }` |
| `GET /api/admin/audit` | The latest 200 | | `{ entries }` |

# Pages

| Path | Who | Owner |
| --- | --- | --- |
| `/` | Landing page. Someone signed in goes straight to `/today` | landing |
| `/sign-in`, `/sign-up`, `/forgot-password`, `/reset-password`, `/verify-email`, `/privacy` | Anyone | landing |
| `/welcome` | Signed in with no year group yet: name, year, then on to importing | app |
| `/today`, `/week`, `/tasks`, `/settings` | Students | app |
| `/import` | Add or replace a week: from a screenshot or by hand | import |
| `/admin/*` | Admins | admin |
