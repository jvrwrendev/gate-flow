-- Vehicle registrations and visitor passes submitted from the mobile app.
-- Both clients read and write these records through the API service using the service role.

create table if not exists public.vehicles (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  owner_id uuid not null references auth.users (id) on delete cascade,
  plate_number text not null,
  plate_normalized text not null,
  type text not null,
  brand text not null default '',
  model text not null,
  color text not null,
  photo_path text,
  status text not null default 'pending_verification'
    check (status in ('pending_verification', 'pending_approval', 'approved', 'rejected', 'suspended')),
  rejection_reason text,
  review_notes text,
  submitted_at timestamptz not null default timezone('utc', now()),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create unique index if not exists vehicles_plate_active_idx
  on public.vehicles (plate_normalized)
  where status <> 'rejected';

create index if not exists vehicles_owner_idx
  on public.vehicles (owner_id, submitted_at desc);

create index if not exists vehicles_status_idx
  on public.vehicles (status, submitted_at desc);

create table if not exists public.visitor_passes (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  host_user_id uuid not null references auth.users (id) on delete cascade,
  visitor_name text not null,
  visitor_phone text,
  purpose text not null,
  vehicle_plate text not null,
  vehicle_plate_normalized text not null,
  vehicle_type text not null,
  vehicle_brand text not null default '',
  vehicle_model text not null,
  vehicle_color text not null,
  vehicle_photo_path text not null,
  scheduled_start timestamptz not null,
  scheduled_end timestamptz not null,
  notes text,
  status text not null default 'pending'
    check (status in ('pending', 'under_review', 'approved', 'rejected', 'completed', 'expired')),
  review_notes text,
  rejection_reason text,
  requested_at timestamptz not null default timezone('utc', now()),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  check (scheduled_end > scheduled_start)
);

create index if not exists visitor_passes_host_idx
  on public.visitor_passes (host_user_id, requested_at desc);

create index if not exists visitor_passes_status_idx
  on public.visitor_passes (status, requested_at desc);

create index if not exists visitor_passes_schedule_idx
  on public.visitor_passes (scheduled_start, scheduled_end);

create index if not exists visitor_passes_expiry_idx
  on public.visitor_passes (status, scheduled_end);

alter table public.vehicles enable row level security;
alter table public.visitor_passes enable row level security;

revoke all on table public.vehicles from anon, authenticated;
revoke all on table public.visitor_passes from anon, authenticated;
grant all on table public.vehicles to service_role;
grant all on table public.visitor_passes to service_role;

-- Private bucket for vehicle and visitor-pass photos. API uploads and serves signed URLs.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'vehicle-photos',
  'vehicle-photos',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;
