-- Recognition log captures stored in Supabase (replaces SQLite detection_events/detection_boxes).
-- Apply before running API with Supabase detection storage.

create table if not exists public.detection_events (
  id text primary key,
  timestamp timestamptz not null,
  camera_id text not null,
  gate_id text not null default '',
  provider text not null,
  model_id text not null,
  model_version text not null,
  decision text not null,
  reason text not null,
  confidence double precision,
  primary_class text,
  snapshot_path text,
  raw_payload_json jsonb,
  dedupe_key text,
  camera_name text,
  direction text,
  vehicle_type text,
  vehicle_color text,
  plate_number text,
  plate_number_normalized text,
  ocr_status text,
  plate_detection_confidence double precision,
  ocr_confidence double precision,
  vehicle_image_path text,
  plate_image_path text,
  track_id text,
  source text,
  image_width integer,
  image_height integer,
  capture_status text,
  updated_at timestamptz
);

create table if not exists public.detection_boxes (
  id bigint generated always as identity primary key,
  event_id text not null references public.detection_events(id) on delete cascade,
  class_label text not null,
  confidence double precision not null,
  x double precision not null,
  y double precision not null,
  width double precision not null,
  height double precision not null
);

create index if not exists idx_detection_events_ts on public.detection_events(timestamp desc, id desc);
create index if not exists idx_detection_events_camera_ts on public.detection_events(camera_id, timestamp desc, id desc);
create index if not exists idx_detection_events_dedupe on public.detection_events(dedupe_key, timestamp desc);
create unique index if not exists idx_detection_events_track_unique
  on public.detection_events(camera_id, track_id)
  where track_id is not null;
create index if not exists idx_detection_events_plate
  on public.detection_events(plate_number_normalized, timestamp desc);
create index if not exists idx_detection_boxes_event on public.detection_boxes(event_id, id);

alter table public.detection_events enable row level security;
alter table public.detection_boxes enable row level security;

-- No anon/authenticated policies: API uses service-role key server-side.
grant usage on schema public to service_role;
revoke all on table public.detection_events from anon, authenticated;
revoke all on table public.detection_boxes from anon, authenticated;
grant all on table public.detection_events to service_role;
grant all on table public.detection_boxes to service_role;
grant usage, select on sequence public.detection_boxes_id_seq to service_role;
