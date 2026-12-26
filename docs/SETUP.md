# Putting Synchron online

About an hour, mostly waiting for DNS. You'll use five websites: GitHub, Vercel (runs the site), Neon (the database),
Resend (emails) and OpenAI (reads screenshots). Everything but OpenAI is free at this size.

Prices and limits below were checked on 25 December 2026.

| | Free plan | What happens past it |
| --- | --- | --- |
| Vercel Hobby | 1 million requests, 100 GB of traffic and 4 hours of processor time a month | The site is paused, and doesn't always come back by itself |
| Neon Free | 1 GB stored, 100 compute hours and 5 GB sent a month | The database stops until next month |
| Resend Free | **100 emails a day**, 3,000 a month, 3 domains | Emails aren't sent until midnight UTC (10 or 11 am in Sydney) |
| OpenAI | Nothing free. About US$0.004 a screenshot | Whatever limit you set in step 5 |

**Vercel's free plan is for personal, non-commercial use only.** Ads, payments or a paid sponsor would need their Pro plan.

## 1. Import the project into Vercel

1. Sign in to [vercel.com](https://vercel.com) with the GitHub account that owns the repository.
2. **Add New… → Project**, choose the repository, and press **Deploy**. Leave every setting alone: `vercel.json` already
   says how to build it, and to run it in Sydney.

The first deploy works, but signing in won't until the next steps are done.

If the repository is private, Vercel's free plan only deploys commits whose author is the owner of the Vercel account. If a
deploy is blocked for that reason, make the repository public, or make the last commit yourself.

## 2. Add the database

1. In the project, open **Storage → Create Database → Neon**. (Or start from [Neon in the Marketplace](https://vercel.com/marketplace/neon).)
2. Choose the **Sydney** region (`ap-southeast-2`) and the **Free** plan. Turn **Auth** off: Synchron has its own.
3. Connect it to this project for **Production**. Leave **Preview** unticked, unless you follow "Previews" below. Don't add a prefix.

That sets `DATABASE_URL` and `DATABASE_URL_UNPOOLED` for you. The tables are made by the next deploy.

Then open the database in Neon (**Open in Neon**), find its compute, and set the size to **0.25 CU, with 0.25 as the maximum too**.
At that size 100 hours is really 400 hours of being awake a month. If it's allowed to grow, a busy day can use the month up.

## 3. Set the variables

**Settings → Environment Variables**, for **Production**:

| Name | What to put | |
| --- | --- | --- |
| `BETTER_AUTH_SECRET` | 32 or more random characters. In a terminal: `openssl rand -base64 32` | Needed |
| `NEXT_PUBLIC_APP_URL` | `https://sghs.synchron.work` (no slash on the end) | Needed |
| `ADMIN_EMAILS` | Your own email address. More than one goes `like@this.com,and@this.com` | Needed |
| `RESEND_API_KEY` | From step 4 | Needed |
| `EMAIL_FROM` | `Synchron <hello@synchron.work>`. The part after @ has to be the domain you verify in step 4 | Needed |
| `OPENAI_API_KEY` | From step 5 | For screenshots |
| `OPENAI_MODEL` | Leave it out. It's for trying another model | |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | From step 8. The Google button appears when both are there | Later |

Tick **Sensitive** for the secret and the keys. Changing `BETTER_AUTH_SECRET` later signs everyone out. Leave **Automatically
expose System Environment Variables** on.

A change only takes effect after a new deploy: **Deployments → ⋯ → Redeploy**.

## 4. Emails

1. Sign up at [resend.com](https://resend.com) and open **Domains → Add Domain**. Enter `synchron.work`.
2. Resend shows a few DNS records: a DKIM record, and `MX` and `TXT` records for `send.synchron.work`. Add each one exactly as shown
   wherever `synchron.work`'s DNS is managed. They sit beside what's already there and don't affect the existing site or its email.
   On Cloudflare, set them to **DNS only** (grey cloud).
3. Wait for **Verified**. Then add a DMARC record so school mail filters trust it: a `TXT` record named `_dmarc` with
   `v=DMARC1; p=none;`. Skip this if there's already one.
4. **API Keys → Create**, with **Sending access** for this domain only. That's `RESEND_API_KEY`.

100 emails a day is about 80 to 100 new students, because each needs one to confirm their address. If a whole year is joining at once, spread
it over a few days, turn on Google sign-in (which sends none), or pay for a month of Resend.

## 5. Reading screenshots

1. At [platform.openai.com](https://platform.openai.com), add a payment method and buy the smallest amount of credit.
2. Create a **project** for Synchron, so its key and limits are separate from anything else.
3. In that project's **Limits → Spend → Edit spend limit**, enter US$10 and turn on **Enforce a hard limit**. Without that switch
   it only sends you an email.
4. **API keys → Create**, in that project. That's `OPENAI_API_KEY`.

Synchron has its own monthly cap too (US$5 to start with, in **Admin → Settings**), checked before every import. A year group of 150 adding
both weeks, twice each, costs about US$2.50.

What to know about students' data: requests are sent with storage off, and OpenAI doesn't train on them, but it keeps what's sent for up to 30
days to look for abuse. OpenAI's rules say not to send personal data of **children under 13** without a "zero data retention" agreement. Year 9
is fine. Sort that out, or leave importing off for them, before adding Year 7.

## 6. The address

1. In the Vercel project: **Settings → Domains → Add**, and enter `sghs.synchron.work`.
2. Vercel shows a `CNAME` record made for this project, such as `d1d4fc829fe7bc7c.vercel-dns-017.com`. Where `synchron.work`'s DNS is
   managed, add it: type `CNAME`, name `sghs`, value exactly what Vercel shows. On Cloudflare, **DNS only**.
3. Wait until Vercel shows it as valid. The certificate is automatic. Then redeploy once, so everything from step 3 is in use.

Only `sghs` changes. The site already on `synchron.work` isn't touched.

## 7. Become the first admin

Sign up at `https://sghs.synchron.work` with an address in `ADMIN_EMAILS`, and open the link in the email **in the same browser**. The
admin pages are at `/admin`. From there you can make others admins. Anyone in `ADMIN_EMAILS` is an owner: other admins can't demote,
disable or delete them.

Before you tell anyone about it, open **Admin → Bells and dates** and answer the question at the top: is the first week back an A week or a B week? The
app starts with a guess, and if it's wrong everyone sees the other week's classes. It asks again before each term.

## 8. Google sign-in (whenever you like)

1. In [Google Cloud Console](https://console.cloud.google.com), make a project. Under **Google Auth Platform**, fill in the app's name and
   your email, and choose **External**.
2. **Clients → Create client → Web application**:
   - Authorised JavaScript origin: `https://sghs.synchron.work`
   - Authorised redirect URI: `https://sghs.synchron.work/api/auth/callback/google`
3. Copy the client ID and secret into the two variables, and redeploy.
4. Under **Audience**, press **Publish app**. Until then only testers you've listed can use it. Synchron asks only for name and email, so
   Google doesn't need to review it.

Some schools stop students' school Google accounts from being used on other sites. They can use email and a password, or their own account.

## Check it works

- `https://sghs.synchron.work/api/auth-options` says `{"google":false,"signups":true}`. If it says `unavailable`, look at **Logs** in Vercel:
  the message names the variable that's missing.
- Sign up with a second address, on a phone. Does the email arrive, and not in junk? Try a school address as well.
- Reset that account's password.
- Import a real screenshot. In **Admin → Imports** it should show as OK, for about 0.4 cents.
- Delete the second account in Settings.
- [securityheaders.com](https://securityheaders.com) should give an A.

## Looking after it

**Once a week or so**, look at **Admin** for imports and spending, Neon's **Usage** for compute hours and network transfer, and Resend for emails sent.

**If something's being abused**: switch off sign-ups or importing in **Admin → Settings** (it takes effect at once), disable the account, and for a
flood of traffic turn on **Attack Mode** under **Firewall** in Vercel.

**Backups**: Neon's free plan can only go back 6 hours. Now and then, and before anything risky, save a copy with the address from Neon's **Connect**
button (connection pooling off): `pg_dump "postgresql://…" > synchron.sql`. It holds students' details, so keep it somewhere private and delete it when it's old.

**What's kept, and for how long.** Old things are cleared out once a day by the day's first visitor, so there's no scheduled job to set up.

| | Kept |
| --- | --- |
| Account, timetable, tasks, feedback | Until the student deletes their account, or an admin does |
| Accounts whose address was never confirmed | 30 days |
| Sign-ins, with the browser's name but no IP address | 30 days after they were last used |
| Import history: the time, cost and result, never the picture or what was in it | 100 days |
| The admin log | A year. It names people only while they have an account |
| Screenshots | Never kept |

### Changing the database

Change `src/server/db/schema.ts`, run `npm run db:generate`, and commit the SQL it writes. Every production deploy runs `scripts/migrate.mjs` first. If a
change fails, the build fails and the site that's already live carries on. Two deploys at once wait for each other. The old version is still running while
the new tables go in, so add things in one deploy and only remove what's unused in a later one.

### Previews

Every branch gets its own address on Vercel. Out of the box a preview has no database, so signing in there says it isn't set up. That's on purpose: a
half-finished change shouldn't touch real students. To give previews a database of their own:

1. **Storage → your database → Projects → ⋮ → Update Project Connection**: tick **Preview**, and under **Create database branch for deployment** tick
   **Preview**. Each branch then gets a separate copy, made from the real one.
2. Add the variables from step 3 for **Preview** as well, with a different `BETTER_AUTH_SECRET`, and `MIGRATE_PREVIEWS` set to `1`.

Only do this if you alone can open previews (**Settings → Deployment Protection**), because each copy has real students' details in it. Never set `MIGRATE_PREVIEWS` while
previews share the real database.

### Working on it

`npm install`, then `npm run dev`. With nothing set there's a database in `.data/` (delete the folder to start again), emails are printed in the terminal, and importing
returns a made-up timetable after a few seconds. `npm run seed` fills that database with a few hundred made-up people, for working on the admin pages (stop the
server first, and set `ADMIN_EMAILS=owner@example.com`). `npm run e2e:admin` tests those pages on a database of its own. `npm run try-import -- picture.png` reads a real picture and shows the result, cost and time, once `OPENAI_API_KEY`
is in `.env.local`.

### Adding a school

Write its bells, terms and subjects in a file next to `src/lib/schools/sghs.ts`, list it in `index.ts`, and add its hostname in Vercel. Its students, admins, settings, spending
and announcements are kept apart from the others'.
