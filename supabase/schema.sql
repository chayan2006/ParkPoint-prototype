-- ============================================================================
-- ParkPoint schema for Supabase (Postgres 15+)
-- Run in the Supabase SQL editor (or `psql`) on a fresh project, then seed.sql.
-- Safe to re-run: drops and recreates ParkPoint objects only.
-- ============================================================================

-- ---------- clean slate (ParkPoint objects only) ----------
drop view if exists public.attendant_sessions;
drop view if exists public.zone_occupancy;
drop table if exists public.occupancy_ticks cascade;
drop table if exists public.violation_reports cascade;
drop table if exists public.parking_sessions cascade;
drop table if exists public.lot_block_walk cascade;
drop table if exists public.blocks cascade;
drop table if exists public.zones cascade;
drop table if exists public.vehicles cascade;
drop table if exists public.profiles cascade;
drop table if exists public.lots cascade;
drop table if exists public.app_settings cascade;
drop function if exists public.app_role() cascade;
drop function if exists public.app_lot() cascade;
drop function if exists public.close_stale_sessions(int) cascade;
drop function if exists public.touch_lot_from_session() cascade;
drop function if exists public.touch_lot_from_zone() cascade;
drop function if exists public.handle_new_user() cascade;
drop function if exists public.zones_guard() cascade;
drop type if exists public.user_role;
drop type if exists public.vehicle_type;
drop type if exists public.session_status;

create type public.user_role as enum ('rider', 'attendant', 'admin');
create type public.vehicle_type as enum ('scooter', 'motorcycle', 'e-bike');
create type public.session_status as enum ('active', 'completed', 'auto_closed', 'moved');

-- ---------- tables ----------
create table public.lots (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique check (code = upper(code)),
  name        text not null,
  description text not null default '',
  lat         double precision not null,
  lng         double precision not null
);

-- profiles.id equals auth.users.id for real accounts. There is deliberately no
-- foreign key to auth.users so the demo seed can include background riders
-- who never log in.
create table public.profiles (
  id              uuid primary key,
  full_name       text not null,
  reg_no          text not null,
  phone           text not null default '',
  role            public.user_role not null default 'rider',
  assigned_lot_id uuid references public.lots (id) on delete set null,
  created_at      timestamptz not null default now()
);
create unique index profiles_reg_no_key on public.profiles (upper(reg_no));

create table public.vehicles (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null references public.profiles (id) on delete cascade,
  plate_no   text not null unique check (plate_no ~ '^[A-Z0-9]{6,11}$'),
  nickname   text,
  type       public.vehicle_type not null default 'scooter',
  color      text,
  created_at timestamptz not null default now()
);
create index vehicles_owner_idx on public.vehicles (owner_id);

create table public.zones (
  id                uuid primary key default gen_random_uuid(),
  lot_id            uuid not null references public.lots (id) on delete cascade,
  code              text not null unique check (code = upper(code)),
  name              text not null,
  capacity          int not null check (capacity >= 0),
  lat               double precision not null,
  lng               double precision not null,
  is_official       boolean not null default true,
  -- Attendant correction for check-in drift (e.g. +3 bikes parked without scanning).
  manual_adjustment int not null default 0,
  -- Bumped when an admin regenerates the QR; old printed codes stop verifying.
  qr_version        int not null default 1,
  updated_at        timestamptz not null default now()
);
create index zones_lot_idx on public.zones (lot_id);

create table public.blocks (
  id   uuid primary key default gen_random_uuid(),
  name text not null unique,
  lat  double precision not null,
  lng  double precision not null
);

create table public.lot_block_walk (
  lot_id       uuid not null references public.lots (id) on delete cascade,
  block_id     uuid not null references public.blocks (id) on delete cascade,
  walk_minutes int not null check (walk_minutes between 0 and 120),
  primary key (lot_id, block_id)
);

create table public.parking_sessions (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references public.profiles (id) on delete cascade,
  vehicle_id     uuid not null references public.vehicles (id) on delete cascade,
  zone_id        uuid not null references public.zones (id) on delete cascade,
  note           text check (char_length(note) <= 140),
  photo_url      text,
  status         public.session_status not null default 'active',
  checked_in_at  timestamptz not null default now(),
  checked_out_at timestamptz,
  checkin_lat    double precision,
  checkin_lng    double precision,
  constraint closed_sessions_have_end check (status = 'active' or checked_out_at is not null)
);
-- Only one active session per vehicle.
create unique index parking_sessions_one_active_per_vehicle
  on public.parking_sessions (vehicle_id) where status = 'active';
create index parking_sessions_active_zone_idx on public.parking_sessions (zone_id) where status = 'active';
create index parking_sessions_user_idx on public.parking_sessions (user_id, checked_in_at desc);
create index parking_sessions_time_idx on public.parking_sessions (checked_in_at);

create table public.violation_reports (
  id            uuid primary key default gen_random_uuid(),
  reported_by   uuid not null references public.profiles (id) on delete cascade,
  plate_no      text not null,
  lot_id        uuid not null references public.lots (id) on delete cascade,
  location_text text not null,
  photo_url     text,
  created_at    timestamptz not null default now()
);
create index violation_reports_time_idx on public.violation_reports (created_at desc);

-- Single-row settings table (admin toggles).
create table public.app_settings (
  id                int primary key default 1 check (id = 1),
  geofence_enabled  boolean not null default false,
  geofence_radius_m int not null default 300 check (geofence_radius_m between 20 and 5000),
  auto_close_hours  int not null default 12 check (auto_close_hours between 1 and 72),
  reminder_hours    int not null default 8 check (reminder_hours between 1 and 72),
  overstay_hours    int not null default 8 check (overstay_hours between 1 and 72)
);

-- One row per lot, touched whenever its occupancy changes. Public and
-- published to Realtime, so clients learn "something changed" without ever
-- receiving session rows (which stay private under RLS).
create table public.occupancy_ticks (
  lot_id     uuid primary key references public.lots (id) on delete cascade,
  updated_at timestamptz not null default now()
);

-- ---------- helper functions ----------
create function public.app_role() returns public.user_role
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid()
$$;

create function public.app_lot() returns uuid
language sql stable security definer set search_path = public as $$
  select assigned_lot_id from public.profiles where id = auth.uid()
$$;

-- Auto-close forgotten sessions (default 12 h). The app calls this lazily;
-- you can also schedule it with pg_cron (see the bottom of this file).
create function public.close_stale_sessions(p_hours int default 12) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update public.parking_sessions
     set status = 'auto_closed',
         checked_out_at = checked_in_at + make_interval(hours => p_hours)
   where status = 'active'
     and checked_in_at < now() - make_interval(hours => p_hours);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.close_stale_sessions(int) from public;

-- ---------- occupancy view ----------
-- Counts only: active sessions + manual_adjustment per zone. This view runs
-- with its owner's rights on purpose, so anyone can read counts while session
-- rows stay protected by RLS. It exposes no personal data.
create view public.zone_occupancy as
select z.id                                    as zone_id,
       z.lot_id,
       z.code,
       z.name,
       z.capacity,
       z.is_official,
       z.lat,
       z.lng,
       z.manual_adjustment,
       count(s.id)::int                        as active_count,
       greatest(count(s.id)::int + z.manual_adjustment, 0) as occupied,
       greatest(z.capacity - greatest(count(s.id)::int + z.manual_adjustment, 0), 0) as free
  from public.zones z
  left join public.parking_sessions s on s.zone_id = z.id and s.status = 'active'
 group by z.id;

-- What an attendant may see: plate, rider name and zone, for their lot only.
create view public.attendant_sessions as
select s.id,
       v.plate_no,
       p.full_name as rider_name,
       z.code      as zone_code,
       z.name      as zone_name,
       z.lot_id,
       s.checked_in_at
  from public.parking_sessions s
  join public.vehicles v on v.id = s.vehicle_id
  join public.profiles p on p.id = s.user_id
  join public.zones z on z.id = s.zone_id
 where s.status = 'active'
   and (public.app_role() = 'admin'
        or (public.app_role() = 'attendant' and z.lot_id = public.app_lot()));

-- ---------- triggers ----------
create function public.touch_lot_from_session() returns trigger
language plpgsql security definer set search_path = public as $$
declare zid uuid;
begin
  foreach zid in array array_remove(array[
      case when tg_op <> 'INSERT' then old.zone_id end,
      case when tg_op <> 'DELETE' then new.zone_id end], null)
  loop
    insert into public.occupancy_ticks (lot_id, updated_at)
    select z.lot_id, now() from public.zones z where z.id = zid
    on conflict (lot_id) do update set updated_at = excluded.updated_at;
  end loop;
  return null;
end $$;

create trigger parking_sessions_touch_lot
after insert or update or delete on public.parking_sessions
for each row execute function public.touch_lot_from_session();

create function public.touch_lot_from_zone() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.occupancy_ticks (lot_id, updated_at)
  values (coalesce(new.lot_id, old.lot_id), now())
  on conflict (lot_id) do update set updated_at = excluded.updated_at;
  return null;
end $$;

create trigger zones_touch_lot
after insert or update of capacity, manual_adjustment, lot_id on public.zones
for each row execute function public.touch_lot_from_zone();

-- If someone signs up through Supabase Auth directly (not via the app's API),
-- create their profile from the sign-up metadata.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, reg_no, phone)
  values (new.id,
          coalesce(new.raw_user_meta_data ->> 'full_name', 'Rider'),
          coalesce(new.raw_user_meta_data ->> 'reg_no', split_part(new.email, '@', 1)),
          coalesce(new.raw_user_meta_data ->> 'phone', ''))
  on conflict (id) do nothing;
  return new;
end $$;

-- Optional: some Supabase projects don't allow triggers on auth tables. The app
-- creates profiles itself, so skip quietly if this is not permitted.
do $$
begin
  drop trigger if exists on_auth_user_created on auth.users;
  create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
exception when insufficient_privilege then
  raise notice 'Skipping auth.users trigger (not permitted on this project).';
end $$;

-- ---------- row level security ----------
alter table public.lots              enable row level security;
alter table public.profiles          enable row level security;
alter table public.vehicles          enable row level security;
alter table public.zones             enable row level security;
alter table public.blocks            enable row level security;
alter table public.lot_block_walk    enable row level security;
alter table public.parking_sessions  enable row level security;
alter table public.violation_reports enable row level security;
alter table public.app_settings      enable row level security;
alter table public.occupancy_ticks   enable row level security;

-- Campus data and settings: public read, admin write.
create policy "lots: public read"    on public.lots           for select using (true);
create policy "lots: admin write"    on public.lots           for all using (public.app_role() = 'admin') with check (public.app_role() = 'admin');
create policy "zones: public read"   on public.zones          for select using (true);
create policy "zones: admin write"   on public.zones          for all using (public.app_role() = 'admin') with check (public.app_role() = 'admin');
create policy "zones: attendant corrects own lot" on public.zones for update
  using (public.app_role() = 'attendant' and lot_id = public.app_lot())
  with check (public.app_role() = 'attendant' and lot_id = public.app_lot());
create policy "blocks: public read"  on public.blocks         for select using (true);
create policy "blocks: admin write"  on public.blocks         for all using (public.app_role() = 'admin') with check (public.app_role() = 'admin');
create policy "walks: public read"   on public.lot_block_walk for select using (true);
create policy "walks: admin write"   on public.lot_block_walk for all using (public.app_role() = 'admin') with check (public.app_role() = 'admin');
create policy "settings: public read" on public.app_settings  for select using (true);
create policy "settings: admin write" on public.app_settings  for update using (public.app_role() = 'admin') with check (public.app_role() = 'admin');
create policy "ticks: public read"   on public.occupancy_ticks for select using (true);

-- Attendants may only change manual_adjustment on their zones.
create function public.zones_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if public.app_role() = 'attendant'
     and (new.lot_id, new.code, new.name, new.capacity, new.lat, new.lng, new.is_official, new.qr_version)
         is distinct from
         (old.lot_id, old.code, old.name, old.capacity, old.lat, old.lng, old.is_official, old.qr_version) then
    raise exception 'Attendants can only correct the count (manual_adjustment).';
  end if;
  return new;
end $$;
create trigger zones_guard before update on public.zones
for each row execute function public.zones_guard();

-- Profiles: you see yourself; admins see everyone. Attendants get names only
-- through attendant_sessions.
create policy "profiles: read own"   on public.profiles for select using (id = auth.uid() or public.app_role() = 'admin');
create policy "profiles: update own" on public.profiles for update using (id = auth.uid())
  with check (id = auth.uid() and role = (select p.role from public.profiles p where p.id = auth.uid()));
create policy "profiles: admin all"  on public.profiles for all using (public.app_role() = 'admin') with check (public.app_role() = 'admin');

-- Vehicles: owners manage their own; admins see all.
create policy "vehicles: owner all"  on public.vehicles for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "vehicles: admin read" on public.vehicles for select using (public.app_role() = 'admin');

-- Sessions: riders read their own; attendants read their lot; admins read all.
-- No client insert/update policy: check-in and check-out go through the app
-- server, which verifies the signed QR and rate-limits first.
create policy "sessions: rider reads own" on public.parking_sessions for select using (user_id = auth.uid());
create policy "sessions: attendant reads lot" on public.parking_sessions for select
  using (public.app_role() = 'attendant'
         and zone_id in (select z.id from public.zones z where z.lot_id = public.app_lot()));
create policy "sessions: admin all" on public.parking_sessions for all using (public.app_role() = 'admin') with check (public.app_role() = 'admin');

-- Unofficial-parking reports: attendants file and read for their lot; admins all.
create policy "reports: attendant insert" on public.violation_reports for insert
  with check (public.app_role() = 'attendant' and reported_by = auth.uid() and lot_id = public.app_lot());
create policy "reports: attendant read lot" on public.violation_reports for select
  using (public.app_role() = 'attendant' and lot_id = public.app_lot());
create policy "reports: admin all" on public.violation_reports for all using (public.app_role() = 'admin') with check (public.app_role() = 'admin');

-- Views
grant select on public.zone_occupancy to anon, authenticated;
revoke all on public.attendant_sessions from anon;
grant select on public.attendant_sessions to authenticated;
grant execute on function public.close_stale_sessions(int) to service_role;

-- ---------- realtime ----------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.occupancy_ticks;
  end if;
end $$;

-- ---------- optional: scheduled auto-close with pg_cron ----------
-- create extension if not exists pg_cron;
-- select cron.schedule('parkpoint-auto-close', '*/10 * * * *',
--   $$select public.close_stale_sessions((select auto_close_hours from public.app_settings where id = 1))$$);
