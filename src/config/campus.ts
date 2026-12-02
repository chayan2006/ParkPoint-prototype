/**
 * ============================================================================
 *  PLACEHOLDER CAMPUS DATA. REPLACE BEFORE ANY REAL USE.
 * ============================================================================
 *  Every capacity, coordinate and walking time below is an estimate made for
 *  the prototype. None of it was counted or measured on campus.
 *  Replace it with real figures (zone counts from the estates office or a
 *  manual count, GPS points taken at each zone, timed walks to each block).
 *
 *  This is the only file you need to edit. After editing:
 *    - demo mode picks it up on the next "Reset demo data" (or server restart)
 *    - for Supabase, run `npm run db:seed-sql` to regenerate supabase/seed.sql
 * ============================================================================
 */

/** Campus time zone. Used for class-change times and analytics. */
export const CAMPUS_TZ = "Asia/Kolkata";
/** Fixed UTC offset for CAMPUS_TZ in minutes (India has no daylight saving). */
export const CAMPUS_UTC_OFFSET_MIN = 330;

/** PLACEHOLDER: rough centre of the LPU campus, Phagwara. */
export const CAMPUS_CENTER = { lat: 31.2536, lng: 75.7037 };

export interface ZoneConfig {
  code: string;
  name: string;
  /** PLACEHOLDER capacity (two-wheeler spots). */
  capacity: number;
  lat: number;
  lng: number;
  isOfficial?: boolean;
}

export interface LotConfig {
  code: string;
  name: string;
  description: string;
  lat: number;
  lng: number;
  zones: ZoneConfig[];
}

/** PLACEHOLDER lots and zones. Codes are printed on the QR posters. */
export const LOTS: LotConfig[] = [
  {
    code: "MAIN",
    name: "Main Parking",
    description: "In front of Block 28",
    lat: 31.2541,
    lng: 75.7004,
    zones: [
      { code: "MAIN-A", name: "Zone A", capacity: 50, lat: 31.25435, lng: 75.70005 },
      { code: "MAIN-B", name: "Zone B", capacity: 40, lat: 31.25410, lng: 75.70075 },
      { code: "MAIN-C", name: "Zone C", capacity: 30, lat: 31.25380, lng: 75.70020 },
    ],
  },
  {
    code: "SOUTH",
    name: "Southern Gate Parking",
    description: "Near Blocks 55 to 58",
    lat: 31.2493,
    lng: 75.7046,
    zones: [
      { code: "SOUTH-A", name: "Zone A", capacity: 40, lat: 31.24955, lng: 75.70430 },
      { code: "SOUTH-B", name: "Zone B", capacity: 40, lat: 31.24930, lng: 75.70500 },
      { code: "SOUTH-C", name: "Zone C", capacity: 30, lat: 31.24900, lng: 75.70445 },
    ],
  },
  {
    code: "EAST",
    name: "Eastern Gate Parking",
    description: "Near Block 1",
    lat: 31.2552,
    lng: 75.7093,
    zones: [
      { code: "EAST-A", name: "Zone A", capacity: 40, lat: 31.25545, lng: 75.70905 },
      { code: "EAST-B", name: "Zone B", capacity: 30, lat: 31.25520, lng: 75.70965 },
      { code: "EAST-C", name: "Zone C", capacity: 30, lat: 31.25495, lng: 75.70915 },
    ],
  },
];

/** PLACEHOLDER academic blocks (only the ones riders ask about most). */
export const BLOCKS: { name: string; lat: number; lng: number }[] = [
  { name: "Block 1", lat: 31.2557, lng: 75.7083 },
  { name: "Block 2", lat: 31.2562, lng: 75.7075 },
  { name: "Block 13", lat: 31.2566, lng: 75.7048 },
  { name: "Block 25", lat: 31.2531, lng: 75.7032 },
  { name: "Block 26", lat: 31.2535, lng: 75.7025 },
  { name: "Block 27", lat: 31.2540, lng: 75.7018 },
  { name: "Block 28", lat: 31.2546, lng: 75.7010 },
  { name: "Block 32", lat: 31.2525, lng: 75.7045 },
  { name: "Block 34", lat: 31.2519, lng: 75.7055 },
  { name: "Block 36", lat: 31.2512, lng: 75.7062 },
  { name: "Block 38", lat: 31.2506, lng: 75.7070 },
  { name: "Block 55", lat: 31.2500, lng: 75.7040 },
  { name: "Block 56", lat: 31.2498, lng: 75.7052 },
  { name: "Block 57", lat: 31.2493, lng: 75.7060 },
  { name: "Block 58", lat: 31.2488, lng: 75.7050 },
];

/**
 * PLACEHOLDER walking minutes from each lot to each block
 * (lot_block_walk table). Rows are lot codes, keys are block names.
 */
export const WALK_MINUTES: Record<string, Record<string, number>> = {
  MAIN: {
    "Block 1": 12, "Block 2": 11, "Block 13": 8, "Block 25": 5, "Block 26": 4,
    "Block 27": 3, "Block 28": 2, "Block 32": 6, "Block 34": 7, "Block 36": 8,
    "Block 38": 9, "Block 55": 9, "Block 56": 10, "Block 57": 11, "Block 58": 11,
  },
  SOUTH: {
    "Block 1": 12, "Block 2": 12, "Block 13": 11, "Block 25": 6, "Block 26": 6,
    "Block 27": 7, "Block 28": 7, "Block 32": 4, "Block 34": 4, "Block 36": 5,
    "Block 38": 5, "Block 55": 2, "Block 56": 2, "Block 57": 3, "Block 58": 3,
  },
  EAST: {
    "Block 1": 2, "Block 2": 3, "Block 13": 6, "Block 25": 8, "Block 26": 9,
    "Block 27": 9, "Block 28": 10, "Block 32": 7, "Block 34": 7, "Block 36": 7,
    "Block 38": 8, "Block 55": 10, "Block 56": 10, "Block 57": 10, "Block 58": 11,
  },
};

/** Target occupancy for the demo seed, so the crowding problem is visible. */
export const SEED_OCCUPANCY_TARGET: Record<string, number> = {
  MAIN: 0.9,
  SOUTH: 0.45,
  EAST: 0.4,
};

/** Default admin settings (editable on /admin). */
export const DEFAULT_SETTINGS = {
  geofence_enabled: false,
  geofence_radius_m: 300,
  auto_close_hours: 12,
  reminder_hours: 8,
  overstay_hours: 8,
};

/** Sort helper: lots in the order listed above, unknown codes after (A-Z). */
export function lotOrder(a: { code: string }, b: { code: string }): number {
  const ia = LOTS.findIndex((l) => l.code === a.code);
  const ib = LOTS.findIndex((l) => l.code === b.code);
  return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib) || a.code.localeCompare(b.code);
}
