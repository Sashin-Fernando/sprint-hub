# Sprint Hub

A web app for Sri Lankan youth sprinting (100m, 200m, 400m, U12 to U19) across schools and clubs.

- **Sign in** with e-mail and password. Athletes and staff never sign themselves up: they are invited.
- **Leaderboards**: top 20 for every board (platform × age group × event × sex, e.g. *U12 schools 100m girls*), by season or all-time. They are computed live from results, so every board re-ranks as soon as a meet's results are imported (the page also refreshes itself over Supabase Realtime).
- **Scouting**: every athlete whose best legal time is at or under a threshold, filtered by age groups, platform, season and district, exportable as CSV.
- **Records**: the Sri Lankan record and the Olympic record for each event, shown on leaderboards, scouting results and athlete profiles as a gap in seconds and as "% of record speed".
- **Bulk registration**: the data entry officer uploads a CSV; every valid row gets a permanent athlete ID (`SLA-100001`, …); invitations go out by e-mail (with the ID and a set-password link) and SMS (with the ID).
  A school or club can be chosen for the whole file, and invitations can go out automatically as soon as the athletes are registered.
- **Inviting athletes** (`/invite`): filter by school or club, account status, age group and sex, then invite one athlete, the selected ones, or everyone not yet invited. **Export CSV** downloads the list with athlete IDs and contact details; a school or club fills in missing e-mails or phone numbers, and uploading the file back saves those contacts and sends the invitations. Athlete profiles also have a resend button.
- **Results import**: upload a meet's results sheet; each row is matched by athlete ID (`SLA-100001`, `SLA100001` and `100001` all work), the age group is worked out from the meet date, and the athlete's results, bests and leaderboard places update immediately. The preview shows which rows are new and which replace an earlier time (re-uploading a corrected sheet updates rather than duplicates). For one-race sheets the event and round can be chosen once instead of being columns; a blank time with no status is treated as DNS; rows with problems can be downloaded as a CSV to fix.
- **Athlete profile**: name, ID, age group, school, club, personal and season bests, a progression chart, comparison with the records, leaderboard places and full results history.
- **Schools and clubs** platforms, each with its own leaderboards, athletes and bests.

## Tech stack

| Layer | Choice |
|---|---|
| Frontend | React 19, TypeScript, Vite, React Router, Tailwind CSS 4 |
| Backend | Supabase: Auth, PostgreSQL with row-level security, data API (PostgREST + RPC), Realtime, one Edge Function (`invite`) |

## Roles

| Role | Can do |
|---|---|
| `admin` | Everything, including users and roles, and editing the record marks |
| `data_officer` | Register athletes, send invitations, create competitions, import results, scout |
| `coach` | View everything, scout, see contact details for athletes of their own school or club |
| `athlete` | View leaderboards, records, competitions and other athletes' public profiles; see their own contact details |

Access is enforced in the database with row-level security (deny by default), not only in the UI. Contact details live in a separate table so leaderboards never expose them.

## Rules worth knowing

- **Age group** = age on 31 December of the competition year. 11 or younger → U12, 12 → U13, … 18 → U19, 19+ → OPEN (not on youth boards). One SQL function, `public.age_group_for`, defines this; change it there to change it everywhere.
- **Which board?** A *school* competition feeds the school boards, a *club* competition feeds the club boards. An athlete can belong to one school and one club.
- **Each athlete counts once** per board with their best time. Ties share a rank.
- **Wind**: 100m and 200m times with wind over +2.0 m/s are stored and shown (marked *w*) but do not count for bests, leaderboards or scouting. Missing wind counts as legal.
- **Re-importing** the same athlete + event + round for a competition updates the earlier result instead of duplicating it.

## Run it locally

Needs Node 20+, Docker and the Supabase CLI (`npm i -g supabase` or use `npx supabase`).

```bash
npm install
```

```bash
npx supabase start
```

That applies `supabase/migrations` and loads `supabase/seed.sql` (sample schools, clubs, 180 fictional athletes, 12 meets, ~1,700 results and four demo accounts). Copy the printed `API URL` and `anon key` into `.env`:

```bash
cp .env.example .env
```

```bash
npx supabase functions serve invite --env-file supabase/functions/.env.example
```

```bash
npm run dev
```

Open http://localhost:5173. Demo accounts (password `SprintHub2026!`): `admin@sprinthub.demo`, `officer@sprinthub.demo`, `coach@sprinthub.demo`, `athlete@sprinthub.demo`. Locally, invitation e-mails land in the mail catcher at http://127.0.0.1:54324; SMS are written to the function log (`SMS_PROVIDER=none`).

## Deploy

1. Create a Supabase project. Link it and push the schema:
   ```bash
   npx supabase link --project-ref YOUR_REF
   ```
   ```bash
   npx supabase db push
   ```
   For sample data, run `supabase/seed.sql` in the SQL editor. **For production, don't load the seed** (it creates demo accounts) — create your first admin as described below.
2. Deploy the Edge Function and set its secrets:
   ```bash
   npx supabase functions deploy invite
   ```
   ```bash
   npx supabase secrets set APP_URL=https://your-app.example SMS_PROVIDER=notifylk NOTIFYLK_USER_ID=... NOTIFYLK_API_KEY=... NOTIFYLK_SENDER_ID=...
   ```
   For Twilio use `SMS_PROVIDER=twilio` with `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM`.
3. In the Supabase dashboard → Authentication:
   - **URL configuration**: Site URL = your app URL; add `https://your-app.example/set-password` to redirect URLs.
   - **Sign in / providers**: turn *Allow new users to sign up* **off** (invitations still work).
   - **Emails → Invite user**: paste `supabase/templates/invite.html` (it shows the athlete ID); do the same for *Magic link* with `magic_link.html`.
   - **SMTP**: set up your own SMTP server; Supabase's built-in sender is rate-limited and meant only for testing.
4. Deploy the frontend (Vercel, Netlify, …) with `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and `VITE_SHOW_DEMO_ACCOUNTS=false`. Add a rewrite of all paths to `/index.html` (single-page app). `vercel.json` is included.
5. **First admin**: invite yourself from the dashboard (Authentication → Users → Invite), then run in the SQL editor:
   ```sql
   update public.profiles set role = 'admin' where email = 'you@example.lk';
   ```

## Record marks

Olympic records are as of the Paris 2024 Games. **The Sri Lankan record marks in the seed are placeholders marked "needs checking"** — confirm them with Sri Lanka Athletics and update them on the Records page (admin only); saving marks them as checked.

## CSV formats

Templates are in `public/templates/` and downloadable from the app. Headers are case-insensitive; common aliases (`uid`, `surname`, `gender`, `mobile`, `date_of_birth`, …) are accepted.

**Athletes** — `first_name, last_name, dob, sex, email, phone, guardian_name, guardian_phone, school_code, club_code, primary_event`
- `dob`: `YYYY-MM-DD` or `DD/MM/YYYY`. `sex`: `F` or `M`. `school_code`/`club_code`: the code shown on the Schools/Clubs pages.
- Each row needs an e-mail or a phone so the invitation can reach the athlete. A row with the same name and date of birth as an existing athlete, or an e-mail already in use, is rejected.

**Results** — `athlete_uid, event, time, wind, place, round, status`
- `time`: `12.34` or `1:02.34`. `status`: `OK` (default), `DNF`, `DNS`, `DQ` (no time needed). `round` defaults to `Final`.

Both uploads are checked in the browser first (you see every problem before saving) and again in the database; rows with problems are skipped and listed, the rest are saved.

## Project layout

```
supabase/
  migrations/…_init.sql   tables, RLS policies, leaderboard/scout/import functions
  seed.sql                sample data + demo accounts
  functions/invite/       Edge Function: e-mail invitation + SMS
  templates/              invitation e-mail templates
  config.toml             local Supabase settings
src/
  pages/                  one file per screen
  components/             layout, UI kit, chart, record comparison
  lib/                    Supabase client, types, CSV, time formatting
  auth/                   session + role guards
```
