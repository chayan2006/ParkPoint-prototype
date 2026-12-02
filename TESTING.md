# Manual test script (10 steps)

Run in demo mode (`npm run dev`, no `.env.local`). Use a phone, or desktop Chrome with device mode set to about 390 px wide. Start each run from **/demo → Reset demo data**.

| # | Do this | Expect |
|---|---|---|
| 1 | Logged out, open **/** | Hero card and live occupancy: Main ~90% (red, "Nearly full"), Southern ~45% and Eastern ~40% (green, "Space"). Every lot shows its percentage, free/total and "based on QR check-ins". |
| 2 | Open **/demo**, tap **Main Parking → A** under "Simulate a scan" | You land on Log in with "Log in to park in this zone…". Tap **Rider (student) → Use**. You return to the Main Parking, Zone A scan page. |
| 3 | On the scan page, check the details, then tap **Park Here** (one tap) | Zone name, live "5 free of 50", "Blue scooter" preselected. Success screen: "Parked: Main Parking, Zone A, <time>". |
| 4 | Tap **Done** (or the Home tab) | Top card: "Your bike is at Main Parking, Zone A", time since parking, mini-map with the bike pin, **Navigate** (opens Google Maps walking directions). Finding the bike took 0 taps from opening the app; Navigate is 1. |
| 5 | Open **/demo**, tap **Southern Gate → B** | "Move your bike here?" dialog naming Main Parking, Zone A. Tap **Move here**: you are parked in Southern Gate, Zone B and Main A has one more free spot. |
| 6 | Log out (Profile → Log out). Log in as **Attendant**. Open **/attendant** and search `PB08` | Lot is fixed to Main Parking. Overstays (more than 8 h) are listed first, highlighted. In **Counts**, enter a number in a zone's "Counted" box and save: the zone's occupancy changes to that number. In **Report**, file a report with a plate and location: it appears under "Recent reports". |
| 7 | Log in as **Rider** again, open **/demo**, tap **Southern Gate → B** again | "Leaving?" with the time parked. Tap **Release spot**: "Spot released. You parked for …". Home shows "You haven't parked yet" with "Where should I park?". |
| 8 | Tap **Where should I park?**, pick **Blk 28** | Top pick is Southern Gate (or Eastern), with a reason like "Southern Gate: 5 min longer walk, but 55% free. Main is 90% full." All three lots are listed with free spots, walk time and an occupancy bar. |
| 9 | Log in as **Admin**. **Admin → QR codes**: set the address to your LAN IP and download a zone PDF. Then **Analytics** and **Lots & zones** | A4 PDF with a large QR, zone name and "Scan to park. Scan again when leaving." Analytics: occupancy by hour (Main peaks ~98% around 10:00), weekday × hour heatmap (class-change peaks before 9:00), lot use compared, daily check-ins, reports by lot, and three CSV downloads. Editing a zone's capacity changes the live numbers on Home. |
| 10 | Open **/demo**, tap **Simulate class-change rush**, and watch **/** in another tab for 30 s. Then toggle dark mode, and finally **Profile → Delete my data** (as a new sign-up) | Occupancy drops (class ends), then Main fills to 100% and the rest spills into the other lots, updating live. Dark mode keeps every colour readable with the percentage shown. Delete my data logs you out and the account can no longer log in. |

Automated equivalents: `npm test` (20 unit tests), `npm run db:check` (24 SQL/RLS checks) and `npm run test:acceptance -- http://localhost:3000` (the brief's acceptance test, 15 steps).
