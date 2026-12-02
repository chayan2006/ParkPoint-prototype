# ParkPoint

A mobile-first web app prototype for two-wheeler parking at LPU (Main Parking at Block 28, Southern Gate Parking near Blocks 55–58, Eastern Gate Parking near Block 1).

Riders scan a QR code at their parking zone to check in. The app remembers where the bike is and shows it on a map later. Live occupancy and a "Where should I park?" suggestion steer riders toward lots that have space. Attendants see who is parked in their lot and fix count drift. Admins manage lots, zones and QR codes, and get analytics.

**Live:** https://park-point-prototype.vercel.app (Vercel + Supabase)

> **All campus figures are placeholders.** Capacities, coordinates and walking times live in one file, `src/config/campus.ts`, and must be replaced with real counts before any real use.

---

## Quick start (no setup)

```bash
npm install
npm run dev
```

Open http://localhost:3000. With no Supabase settings the app uses built-in demo data held in server memory: 3 lots, 9 zones, 20 demo riders plus a background crowd, Main about 90% full, Southern about 45%, Eastern about 40%, and 21 days of history.

**Demo logins** (also shown on the login page):

| Role | ID | Password |
|---|---|---|
| Rider (student) | `12300001` | `rider123` |
| Attendant (Main Parking) | `EMP4001` | `attend123` |
| Admin | `ADM0001` | `admin123` |

`/demo` has "Simulate scan" buttons for every zone, "Simulate class-change rush" (about 30 seconds of live changes) and "Reset demo data". Restarting the server also resets the demo data. On the live (Supabase) site, `/demo` is for the admin login only.

> **Before a demo on the live site, log in as admin and press /demo → Reset demo data.** The seeded "parked now" bikes auto-close after 12 hours, so a day later the lots look nearly empty.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build and server |
| `npm test` | Unit tests (recommendation, QR signatures, seed targets, check-in rules, attendant access, analytics) |
| `npm run test:acceptance -- http://localhost:3000` | The acceptance test from the brief, against a running server in demo mode |
| `npm run db:seed-sql` | Regenerate `supabase/seed.sql` from `src/config/campus.ts` |
| `npm run db:check` | Run `schema.sql` + `seed.sql` in an embedded Postgres (PGlite) and check RLS, the view, triggers and the one-active-session index |
| `npm run db:demo-users` | Create the three demo logins in Supabase Auth |
| `npm run db:setup` | Run schema + seed + demo logins from your computer (needs a real database URL and service key in `.env.local`) |
| `npm run lint`, `npm run typecheck` | ESLint and TypeScript |

## Environment variables

Copy `.env.example` to `.env.local`. Every value is optional.

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | All three switch the app from demo data to Supabase. The publishable/secret key names also work. |
| `QR_SECRET` | Signs the zone QR codes. **Set it for any shared deployment.** Changing it invalidates every printed QR. |
| `AUTH_SECRET` | Signs demo-mode login cookies. |
| `AUTH_EMAIL_DOMAIN` | Synthetic email domain for Supabase Auth (default `riders.parkpoint.test`). |
| `ENABLE_DEMO_TOOLS` | Set to `false` to hide `/demo` (on Supabase it is admin-only anyway). |

## Deploying (Vercel + Supabase), as the live site does

1. Import the GitHub repo in Vercel (framework: Next.js, root `./`).
2. Under **Environment Variables**, add `QR_SECRET` and `AUTH_SECRET` (two long random strings).
3. Under **Optional Integrations**, click **Add** next to **Supabase**. Vercel creates the database and sets the Supabase variables (URL, keys and Postgres connection strings).
4. Deploy. The database is empty at first, so load it once:
   ```bash
   curl -X POST https://<your-site>.vercel.app/api/setup -H "Authorization: Bearer <AUTH_SECRET>"
   ```
   This creates the tables, loads the demo data and makes the demo logins. It refuses to run once the tables exist, so it can't wipe data later.
5. `vercel.json` pins the server region to `sin1` (Singapore) because the database is in ap-southeast-1. If your database is elsewhere, change the region to match (e.g. `bom1` for Mumbai, `iad1` for US East); a mismatch makes every page slow.

Note: `vercel env pull` writes `[SENSITIVE]` instead of secret values, so you can't copy the database password or service key that way. The app treats those placeholders as unset and falls back to demo data locally.

## Using your own Supabase project

1. Create a Supabase project. In **Authentication → Providers → Email**, you can leave "Confirm email" on: the app creates users through the admin API, already confirmed.
2. In the SQL editor, run `supabase/schema.sql`, then `supabase/seed.sql`.
3. Put the three Supabase values in `.env.local`, then run `npm run db:demo-users` to create the demo logins.
4. `npm run dev`. The "Demo data" badge disappears and occupancy updates arrive over Realtime (the `occupancy_ticks` table).

How the data layer is built:

- One interface, `src/lib/data/repo.ts`, with two implementations: `memory-repo.ts` (demo) and `supabase-repo.ts`. All rules live in `src/lib/services/*` and only use the interface.
- The server checks who the user is (Supabase Auth or the signed demo cookie), then reads and writes with the service-role key. Authorisation is enforced in the services; the RLS policies in `schema.sql` are a second line of defence for any direct client access. `npm run db:check` tests them.
- `zone_occupancy` (a view) = active sessions + `manual_adjustment` per zone. It exposes counts only, so anyone can read it.
- Riders see only their own sessions. Attendants read their own lot, and get names only through `attendant_sessions` (plate, name, zone). Clients cannot insert sessions at all: check-in goes through the server, which verifies the QR signature and rate-limits first.
- A partial unique index allows one active session per vehicle.
- Forgotten sessions auto-close after 12 hours (configurable). The app calls `close_stale_sessions()`; a pg_cron schedule is included as a comment at the end of `schema.sql`.

## Printing and testing the QR codes

1. Log in as admin and open **Admin → QR codes**.
2. Set **"Address printed in the QR codes"** to an address phones can reach:
   - Same Wi-Fi as your computer: use the "Network" address that `npm run dev` prints, e.g. `http://192.168.1.20:3000` (phones cannot open `localhost`).
   - Deployed: your https URL. The in-app camera scanner needs https; phone camera apps work over plain http on a LAN.
3. Download **"All zones (A4 PDF)"** (one A4 page per zone: large vector QR, lot and zone name, "Scan to park. Scan again when leaving.") or a single zone's PDF. Print at 100% scale.
4. Test: scan with the phone camera → log in → **Park Here**. Scan the same poster again → **Release spot**.
5. **New** (regenerate) makes a fresh signature. The old poster then shows "QR code not recognised".

No printer? `/demo` → "Simulate scan" opens exactly the link the QR holds.

The QR link format is `https://<app>/s/<ZONE-CODE>?k=<signature>`, where the signature is a truncated HMAC-SHA256 of `<ZONE-CODE>:<qr_version>` under `QR_SECRET`.

## Routes

`/` home (my bike + live occupancy) · `/s/[zoneCode]` scan / check-in / check-out · `/park` in-app QR scanner · `/suggest` · `/map` · `/history` · `/profile` · `/vehicles` · `/login` · `/signup` · `/attendant` · `/admin` · `/admin/lots` · `/admin/qr` · `/admin/analytics` · `/demo`

## Assumptions

1. **The scan is the booking.** There are no reservations ahead of time; checking in at the zone is what claims a spot.
2. **Login uses reg/employee ID + password.** On Supabase the ID maps to `<id>@riders.parkpoint.test`, because Supabase Auth needs an email or phone. There is no LPU UMS/SSO link (out of scope).
3. **New sign-ups are riders.** Attendant and admin roles are set in the `profiles` table (or seeded).
4. **Attendants with an assigned lot see only that lot.** Unassigned attendants and admins can pick any lot.
5. **"Zone full" blocks check-in** and points to the nearest zone with space (same lot first, then the nearest lot). If the count is wrong, the attendant corrects it.
6. **Occupancy = active check-ins + the attendant's manual correction**, capped at 0–100%. Temporary (non-official) zones count toward totals but are never recommended.
7. **The recommendation score** = walking minutes + a crowding penalty: 0 up to 60% full, rising to 3 minutes at 85%, then steeply to 15 minutes at 100%. Full lots are skipped. The penalty stands in for time spent circling.
8. **The geofence warns but does not block.** When it's on, the app reads GPS once at check-in and asks "Park anyway?" if the phone is further than N metres (default 300) from the zone. If location is denied, check-in still works. Off by default.
9. **Location privacy:** GPS is read at check-in (geofence on) and while a map is open, and only starts on its own if permission was already granted. Never in the background.
10. **Photos** are shrunk in the browser to about 100 KB and stored inline with the session (no separate file storage). The offline "my bike" cache keeps the location, not the photo.
11. **Auto-close** at 12 hours and a "Still parked?" prompt at 8 hours (both configurable in Admin). Overstay highlighting for attendants starts at 8 hours.
12. **Seed size.** 20 named demo riders cannot fill lots of a realistic size, so the seed adds 380 background riders (no logins) as the crowd. The 21-day history is simulated in time order against real capacity: when Main is full, 60% of those riders park unofficially (no check-in) and the rest ride on to another lot. That makes Main peak near 98% while the other lots stay around half full, matching the problem statement.
13. **Campus time is IST (UTC+5:30).** Class-change peaks and analytics use it, whatever the server's time zone.
14. **Plates** are stored without spaces (`PB08AB1234`) and must be unique; they are shown as `PB08 AB 1234`.
15. **"Delete my data"** removes the account, vehicles, sessions and reports. Analytics only ever export anonymous session rows.
16. **Visual design** takes its look (navy and blue palette, Outfit display type, card and sidebar layout, split-hero login) from the PARK-MATE student project by Pratik Rao (github.com/pr7tik/PARKMATE) at your request. No code, images or logo were copied, and the concept and flows are ParkPoint's own. Credit it in your project's references and AI-use statement.

## Known limitations

- **Demo data lives in server memory.** It resets when the server restarts and isn't shared between server instances, so demo mode doesn't suit serverless hosting with many instances. Use Supabase for that.
- **Rate limiting runs in process memory**, so on Vercel each server copy counts separately. A shared store (e.g. Redis or a Postgres table) would make it exact.
- **Live data ages:** seeded "parked now" sessions auto-close after 12 hours. Reset the demo data before presenting.
- **Settings, zones and lots are cached for a few seconds per server copy** (zones 5 s, others up to 60 s), so an admin edit can take that long to show everywhere.
- **Check-in capacity isn't transactional on Supabase.** Two riders racing for the last spot could both get it. The one-active-session-per-vehicle rule is enforced by the database.
- **Supabase is tested on the live site** (the acceptance flow passes there), and `schema.sql`/`seed.sql` are also checked in PGlite. Features such as the camera scanner, photos, the geofence and installing the PWA still need testing on real phones.
- **Counts depend on riders scanning.** People who don't scan, or forget to check out, cause drift until an attendant corrects it or auto-close runs.
- **A photographed QR still works if the geofence is off,** and GPS indoors or near tall blocks can be 20–50 m out.
- **No push notifications.** The "Still parked?" reminder only shows when the app is opened.
- **Photos are stored inline** (data URLs). Fine for a prototype; use Supabase Storage at scale.
- **Map tiles come from OpenStreetMap's public servers**, which ask for light use. A real deployment should use its own tile provider.
- **Walking times are straight-line estimates** in "distance to your bike", and the placeholder table in "Where should I park?".

## Troubleshooting

- **A page keeps reloading in `npm run dev`** (the browser console shows "HMR hash mismatch"): stop the server, delete the `.next` folder and start again. The dev cache can go stale after a restart.
- **Phones can't open the QR link:** see "Printing and testing the QR codes" (use the LAN address, not localhost).
- **In-app scanner says the camera needs https:** use the phone's camera app, or deploy behind https.

See `TESTING.md` for the 10-step manual test script.
