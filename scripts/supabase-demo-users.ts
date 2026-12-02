// Creates the demo logins (rider / attendant / admin) in Supabase Auth with the
// same ids as the seeded profiles, so seed.sql data belongs to them.
//   npm run db:demo-users        (reads .env.local)
import { existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { DEMO_ACCOUNTS } from "../src/config/demo-accounts";
import { generateSeed } from "../src/lib/data/seed";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY;
const domain = process.env.AUTH_EMAIL_DOMAIN || "riders.parkpoint.test";
if (!url || !key) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local first.");
  process.exit(1);
}

const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }).auth.admin;
const seed = generateSeed();

async function main() {
  for (const acct of DEMO_ACCOUNTS) {
    const profile = seed.profiles.find((p) => p.reg_no === acct.regNo);
    if (!profile) throw new Error(`No seeded profile for ${acct.regNo}`);
    const email = `${acct.regNo.toLowerCase()}@${domain}`;
    const { error } = await admin.createUser({
      id: profile.id, email, password: acct.password, email_confirm: true,
      user_metadata: { full_name: profile.full_name, reg_no: profile.reg_no, phone: profile.phone },
    });
    if (error && !/already|exists|registered/i.test(error.message)) throw error;
    if (error) {
      const { error: upd } = await admin.updateUserById(profile.id, { password: acct.password, email_confirm: true });
      if (upd) throw upd;
      console.log(`updated  ${acct.label}: ${acct.regNo} / ${acct.password}`);
    } else {
      console.log(`created  ${acct.label}: ${acct.regNo} / ${acct.password}`);
    }
  }
  console.log("Done. Run supabase/seed.sql if you have not yet (it links the demo data to these ids).");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
