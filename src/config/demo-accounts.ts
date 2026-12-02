import type { Role } from "@/lib/types";

/** One demo login per role. Shown on the login page; created by the seed. */
export const DEMO_ACCOUNTS: { role: Role; regNo: string; password: string; label: string }[] = [
  { role: "rider", regNo: "12300001", password: "rider123", label: "Rider (student)" },
  { role: "attendant", regNo: "EMP4001", password: "attend123", label: "Attendant, Main Parking" },
  { role: "admin", regNo: "ADM0001", password: "admin123", label: "Admin" },
];
