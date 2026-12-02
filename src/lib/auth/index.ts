import "server-only";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getMemoryRepo, getRepo } from "@/lib/data";
import { serviceClient } from "@/lib/data/supabase-repo";
import { env } from "@/lib/env";
import { AppError, badRequest, forbidden, unauthorized } from "@/lib/errors";
import type { Profile, PublicUser, Role } from "@/lib/types";
import { hashPassword, verifyPassword } from "./password";

// Riders log in with their registration / employee ID and a password.
//  - Demo mode: passwords are scrypt-hashed in memory; the session is a signed cookie.
//  - Supabase mode: Supabase Auth. The reg no maps to a synthetic email
//    (<regno>@AUTH_EMAIL_DOMAIN) because Supabase Auth needs an email or phone.

const COOKIE = "pp_session";
const MAX_AGE_S = 60 * 60 * 24 * 30;

// ---------- demo-mode cookie ----------
function sign(payload: string) {
  return createHmac("sha256", env.authSecret).update(payload).digest("base64url");
}

function encodeSession(userId: string) {
  const exp = Date.now() + MAX_AGE_S * 1000;
  const payload = `${userId}.${exp}`;
  return `${payload}.${sign(payload)}`;
}

function decodeSession(value: string | undefined): string | null {
  if (!value) return null;
  const [userId, exp, sig] = value.split(".");
  if (!userId || !exp || !sig) return null;
  const expected = Buffer.from(sign(`${userId}.${exp}`));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  if (Number(exp) < Date.now()) return null;
  return userId;
}

// ---------- Supabase helpers ----------
export async function supabaseServer() {
  const store = await cookies();
  return createServerClient(env.supabaseUrl, env.supabaseAnonKey, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) store.set(name, value, options);
        } catch {
          // Server Components cannot set cookies; src/proxy.ts refreshes them.
        }
      },
    },
  });
}

const regNoEmail = (regNo: string) => `${regNo.trim().toLowerCase().replace(/[^a-z0-9._-]/g, "")}@${env.authEmailDomain}`;

export function toPublicUser(p: Profile): PublicUser {
  return { id: p.id, full_name: p.full_name, reg_no: p.reg_no, phone: p.phone, role: p.role, assigned_lot_id: p.assigned_lot_id };
}

// ---------- public API ----------
export async function getCurrentProfile(): Promise<Profile | null> {
  if (env.mode === "supabase") {
    const sb = await supabaseServer();
    const { data } = await sb.auth.getUser();
    if (!data.user) return null;
    return getRepo().getProfile(data.user.id);
  }
  const store = await cookies();
  const userId = decodeSession(store.get(COOKIE)?.value);
  return userId ? getRepo().getProfile(userId) : null;
}

/** For API routes: throws 401/403 instead of redirecting. */
export async function requireUser(roles?: Role[]): Promise<Profile> {
  const p = await getCurrentProfile();
  if (!p) throw unauthorized();
  if (roles && !roles.includes(p.role)) throw forbidden();
  return p;
}

/** For pages: sends logged-out users to /login and back to `nextPath` afterwards. */
export async function requirePageUser(nextPath: string, roles?: Role[]): Promise<Profile> {
  const p = await getCurrentProfile();
  if (!p) redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  if (roles && !roles.includes(p.role)) redirect("/?denied=1");
  return p;
}

export async function signIn(regNo: string, password: string): Promise<Profile> {
  if (!regNo.trim() || !password) throw badRequest("Enter your ID and password.");
  const wrong = new AppError(401, "bad_credentials", "Wrong ID or password.");
  if (env.mode === "supabase") {
    const sb = await supabaseServer();
    const { data, error } = await sb.auth.signInWithPassword({ email: regNoEmail(regNo), password });
    if (error || !data.user) throw wrong;
    const profile = await getRepo().getProfile(data.user.id);
    if (!profile) throw new AppError(409, "no_profile", "Account has no profile. Sign up again.");
    return profile;
  }
  const repo = getRepo();
  const profile = await repo.getProfileByRegNo(regNo);
  if (!profile || !verifyPassword(password, getMemoryRepo()!.getPasswordHash(profile.id))) throw wrong;
  (await cookies()).set(COOKIE, encodeSession(profile.id), {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: MAX_AGE_S,
  });
  return profile;
}

export interface SignUpInput {
  fullName: string;
  regNo: string;
  phone: string;
  password: string;
}

export async function signUp(input: SignUpInput): Promise<Profile> {
  const fullName = input.fullName.trim();
  const regNo = input.regNo.trim().toUpperCase();
  const phone = input.phone.replace(/[^\d+]/g, "");
  if (fullName.length < 2) throw badRequest("Enter your full name.");
  if (!/^[A-Z0-9]{4,15}$/.test(regNo)) throw badRequest("Registration / employee ID should be 4 to 15 letters or digits.");
  if (phone.replace(/\D/g, "").length < 10) throw badRequest("Enter a 10-digit phone number.");
  if (input.password.length < 6) throw badRequest("Password needs at least 6 characters.");

  const repo = getRepo();
  if (await repo.getProfileByRegNo(regNo)) throw new AppError(409, "exists", "That ID already has an account. Log in instead.");

  if (env.mode === "supabase") {
    const admin = serviceClient().auth.admin;
    const { data, error } = await admin.createUser({
      email: regNoEmail(regNo), password: input.password, email_confirm: true,
      user_metadata: { full_name: fullName, reg_no: regNo, phone },
    });
    if (error || !data.user) throw new AppError(400, "signup_failed", error?.message ?? "Could not create the account.");
    const profile = await repo.insertProfile({
      id: data.user.id, full_name: fullName, reg_no: regNo, phone, role: "rider", assigned_lot_id: null,
      created_at: new Date().toISOString(),
    });
    await signIn(regNo, input.password);
    return profile;
  }

  const profile = await repo.insertProfile({
    id: randomUUID(), full_name: fullName, reg_no: regNo, phone, role: "rider", assigned_lot_id: null,
    created_at: new Date().toISOString(),
  });
  getMemoryRepo()!.setPasswordHash(profile.id, hashPassword(input.password));
  await signIn(regNo, input.password);
  return profile;
}

export async function signOut() {
  if (env.mode === "supabase") {
    const sb = await supabaseServer();
    await sb.auth.signOut();
    return;
  }
  (await cookies()).delete(COOKIE);
}

/** "Delete my data": removes everything about the user, then the login itself. */
export async function deleteAccount(userId: string) {
  await getRepo().deleteUserData(userId);
  if (env.mode === "supabase") {
    await signOut();
    await serviceClient().auth.admin.deleteUser(userId);
    return;
  }
  (await cookies()).delete(COOKIE);
}
