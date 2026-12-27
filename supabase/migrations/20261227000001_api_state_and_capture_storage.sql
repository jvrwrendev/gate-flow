-- API runtime/config state in Supabase (replaces remaining SQLite tables).
-- Additive only: does not delete or modify existing Supabase data.

create table if not exists public.ai_models (
  id text primary key,
  provider text not null,
  model_id text not null,
  version text not null,
  workspace text,
  status text not null default 'Active',
  supported_classes text not null default '[]',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.app_settings (
  key text primary key,
  value_json jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.cameras (
  id text primary key,
  name text not null,
  location text not null,
  gate_id text not null,
  source_type text not null default 'http-snapshot',
  source_url text not null default '',
  enabled boolean not null default true,
  last_status text not null default 'Unknown',
  last_seen_at timestamptz,
  last_error text
);

create table if not exists public.camera_runtime_status (
  camera_id text primary key references public.cameras(id) on delete cascade,
  connected boolean not null default false,
  last_frame_at timestamptz,
  last_error text,
  last_inference_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.gates (
  id text primary key,
  name text not null,
  location text not null,
  camera_id text not null,
  status text not null default 'Online',
  barrier text not null default 'CLOSED',
  mode text not null default 'AUTOMATIC',
  vehicle_presence_detected boolean not null default false,
  safety_sensor_status text not null default 'Clear',
  last_activity timestamptz
);

create table if not exists public.gate_events (
  id text primary key,
  timestamp timestamptz not null,
  gate_id text not null,
  action text not null,
  source text not null,
  actor text,
  result text not null,
  details text not null,
  detection_event_id text
);

create index if not exists idx_gate_events_gate_ts on public.gate_events(gate_id, timestamp desc, id desc);
create index if not exists idx_gate_events_ts on public.gate_events(timestamp desc, id desc);
create index if not exists idx_cameras_id on public.cameras(id);
create index if not exists idx_gates_id on public.gates(id);

alter table public.ai_models enable row level security;
alter table public.app_settings enable row level security;
alter table public.cameras enable row level security;
alter table public.camera_runtime_status enable row level security;
alter table public.gates enable row level security;
alter table public.gate_events enable row level security;

-- Server-only API access via service-role key.
revoke all on table public.ai_models from anon, authenticated;
revoke all on table public.app_settings from anon, authenticated;
revoke all on table public.cameras from anon, authenticated;
revoke all on table public.camera_runtime_status from anon, authenticated;
revoke all on table public.gates from anon, authenticated;
revoke all on table public.gate_events from anon, authenticated;

grant all on table public.ai_models to service_role;
grant all on table public.app_settings to service_role;
grant all on table public.cameras to service_role;
grant all on table public.camera_runtime_status to service_role;
grant all on table public.gates to service_role;
grant all on table public.gate_events to service_role;

-- Private bucket for captured vehicle/plate/frame images (API proxies reads).
insert into storage.buckets (id, name, public)
values ('detection-captures', 'detection-captures', false)
on conflict (id) do nothing;
