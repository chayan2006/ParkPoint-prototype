// Domain types. Field names match the Postgres columns (snake_case) so the
// Supabase repo can pass rows through without mapping.

export type Role = "rider" | "attendant" | "admin";
export type VehicleType = "scooter" | "motorcycle" | "e-bike";
export type SessionStatus = "active" | "completed" | "auto_closed" | "moved";

export interface Profile {
  id: string;
  full_name: string;
  reg_no: string;
  phone: string;
  role: Role;
  assigned_lot_id: string | null;
  created_at: string;
}

export interface Vehicle {
  id: string;
  owner_id: string;
  plate_no: string;
  nickname: string | null;
  type: VehicleType;
  color: string | null;
  created_at: string;
}

export interface Lot {
  id: string;
  code: string;
  name: string;
  description: string;
  lat: number;
  lng: number;
}

export interface Zone {
  id: string;
  lot_id: string;
  code: string;
  name: string;
  capacity: number;
  lat: number;
  lng: number;
  is_official: boolean;
  manual_adjustment: number;
  /** Bumped when an admin regenerates the zone's QR (old prints stop working). */
  qr_version: number;
  updated_at: string;
}

export interface Block {
  id: string;
  name: string;
  lat: number;
  lng: number;
}

export interface Walk {
  lot_id: string;
  block_id: string;
  walk_minutes: number;
}

export interface ParkingSession {
  id: string;
  user_id: string;
  vehicle_id: string;
  zone_id: string;
  note: string | null;
  photo_url: string | null;
  status: SessionStatus;
  checked_in_at: string;
  checked_out_at: string | null;
  checkin_lat: number | null;
  checkin_lng: number | null;
}

export interface ViolationReport {
  id: string;
  reported_by: string;
  plate_no: string;
  lot_id: string;
  location_text: string;
  photo_url: string | null;
  created_at: string;
}

export interface Settings {
  geofence_enabled: boolean;
  geofence_radius_m: number;
  auto_close_hours: number;
  reminder_hours: number;
  overstay_hours: number;
}

// ---------- derived / API shapes ----------

export type OccupancyLevel = "low" | "mid" | "high";

export interface ZoneOccupancy {
  zone_id: string;
  code: string;
  name: string;
  lot_id: string;
  capacity: number;
  active: number;
  manual_adjustment: number;
  occupied: number;
  free: number;
  pct: number;
  level: OccupancyLevel;
  is_official: boolean;
  lat: number;
  lng: number;
}

export interface LotOccupancy {
  lot_id: string;
  code: string;
  name: string;
  description: string;
  lat: number;
  lng: number;
  capacity: number;
  occupied: number;
  free: number;
  pct: number;
  level: OccupancyLevel;
  zones: ZoneOccupancy[];
  last_updated: string | null;
}

/** A parking session joined with what the rider needs to see. */
export interface SessionView {
  id: string;
  status: SessionStatus;
  note: string | null;
  photo_url: string | null;
  checked_in_at: string;
  checked_out_at: string | null;
  duration_min: number | null;
  vehicle: { id: string; plate_no: string; nickname: string | null; type: VehicleType } | null;
  zone: { id: string; code: string; name: string; lat: number; lng: number } | null;
  lot: { id: string; code: string; name: string } | null;
}

/** What an attendant may see about a session: plate, name and zone only. */
export interface AttendantSessionRow {
  id: string;
  plate_no: string;
  rider_name: string;
  zone_code: string;
  zone_name: string;
  checked_in_at: string;
  overstay: boolean;
}

export interface PublicUser {
  id: string;
  full_name: string;
  reg_no: string;
  phone: string;
  role: Role;
  assigned_lot_id: string | null;
}
