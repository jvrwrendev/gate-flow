-- Mobile self-registration requests + admin review workflow.
-- Adds gender/profile fields and a private document bucket.

alter table public.profiles
  add column if not exists gender text,
  add column if not exists profile_image_path text;

-- Allow pending/rejected states used by mobile registration review.
alter table public.profiles drop constraint if exists profiles_status_check;
alter table public.profiles
  add constraint profiles_status_check
  check (status in ('Active', 'Inactive', 'Pending', 'Rejected'));

create table if not exists public.registration_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  email text not null,
  full_name text not null default '',
  contact_number text not null default '',
  gender text check (gender in ('Male', 'Female', 'Other', 'Prefer not to say')),
  profile_image_path text,
  id_type text not null check (id_type in ('national_id', 'drivers_license')),
  id_image_path text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  rejection_reason text,
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists registration_requests_status_created_idx
  on public.registration_requests (status, created_at desc);

alter table public.registration_requests enable row level security;

-- New self-registered auth users start as Pending Viewer profiles until reviewed.
-- If self-registration metadata is present, also create a pending registration_requests row.
create or replace function public.handle_new_user_profile()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_self boolean := coalesce(new.raw_user_meta_data ->> 'self_registration', '') = 'true';
  v_gender text := nullif(coalesce(new.raw_user_meta_data ->> 'gender', ''), '');
  v_id_type text := nullif(coalesce(new.raw_user_meta_data ->> 'id_type', ''), '');
begin
  insert into public.profiles (id, email, full_name, contact_number, gender, role, status)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    coalesce(new.raw_user_meta_data ->> 'contact_number', ''),
    v_gender,
    'Viewer',
    case when v_self then 'Pending' else 'Active' end
  )
  on conflict (id) do update
    set email = excluded.email,
        full_name = case when excluded.full_name = '' then public.profiles.full_name else excluded.full_name end,
        contact_number = case when excluded.contact_number = '' then public.profiles.contact_number else excluded.contact_number end,
        gender = coalesce(excluded.gender, public.profiles.gender),
        updated_at = timezone('utc', now());

  if v_self and v_id_type in ('national_id', 'drivers_license') then
    insert into public.registration_requests (
      user_id, email, full_name, contact_number, gender, id_type, status
    ) values (
      new.id,
      new.email,
      coalesce(new.raw_user_meta_data ->> 'full_name', ''),
      coalesce(new.raw_user_meta_data ->> 'contact_number', ''),
      v_gender,
      v_id_type,
      'pending'
    )
    on conflict (user_id) do update
      set email = excluded.email,
          full_name = excluded.full_name,
          contact_number = excluded.contact_number,
          gender = excluded.gender,
          id_type = excluded.id_type,
          updated_at = timezone('utc', now());
  end if;

  return new;
end;
$$;

drop policy if exists "registration_requests_select_own_or_admin" on public.registration_requests;
create policy "registration_requests_select_own_or_admin"
  on public.registration_requests
  for select
  to authenticated
  using (user_id = auth.uid() or public.is_active_gate_admin());

drop policy if exists "registration_requests_insert_own" on public.registration_requests;
create policy "registration_requests_insert_own"
  on public.registration_requests
  for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and status = 'pending'
    and reviewed_by is null
    and reviewed_at is null
  );

drop policy if exists "registration_requests_update_own_pending" on public.registration_requests;
create policy "registration_requests_update_own_pending"
  on public.registration_requests
  for update
  to authenticated
  using (user_id = auth.uid() and status = 'pending')
  with check (user_id = auth.uid() and status = 'pending');

revoke all on table public.registration_requests from anon;
revoke insert, update, delete, truncate, references, trigger on table public.registration_requests from authenticated;
grant select, insert, update on table public.registration_requests to authenticated;
grant all on table public.registration_requests to service_role;

-- Admin review RPC.
create or replace function public.review_registration_request(
  p_request_id uuid,
  p_decision text,
  p_rejection_reason text default null
)
returns public.registration_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.registration_requests;
  v_updated public.registration_requests;
  v_status text;
  v_reason text;
begin
  if not public.is_active_gate_admin() then
    raise exception 'Not authorized' using errcode = '42501';
  end if;

  v_status := lower(trim(coalesce(p_decision, '')));
  v_reason := nullif(trim(coalesce(p_rejection_reason, '')), '');

  if v_status not in ('approved', 'rejected') then
    raise exception 'Decision must be approved or rejected' using errcode = '22023';
  end if;
  if v_status = 'rejected' and v_reason is null then
    raise exception 'Rejection reason is required' using errcode = '22023';
  end if;

  select * into v_row
  from public.registration_requests
  where id = p_request_id
  for update;

  if not found then
    raise exception 'Registration request not found' using errcode = 'P0002';
  end if;

  if v_row.status <> 'pending' then
    raise exception 'Only pending requests can be reviewed' using errcode = '22023';
  end if;

  update public.registration_requests
  set status = v_status,
      rejection_reason = case when v_status = 'rejected' then v_reason else null end,
      reviewed_by = auth.uid(),
      reviewed_at = timezone('utc', now()),
      updated_at = timezone('utc', now())
  where id = p_request_id
  returning * into v_updated;

  update public.profiles
  set status = case when v_status = 'approved' then 'Active' else 'Rejected' end,
      full_name = coalesce(v_updated.full_name, full_name),
      contact_number = coalesce(v_updated.contact_number, contact_number),
      gender = coalesce(v_updated.gender, gender),
      profile_image_path = coalesce(v_updated.profile_image_path, profile_image_path),
      updated_at = timezone('utc', now())
  where id = v_updated.user_id;

  return v_updated;
end;
$$;

revoke all on function public.review_registration_request(uuid, text, text) from public;
revoke all on function public.review_registration_request(uuid, text, text) from anon;
grant execute on function public.review_registration_request(uuid, text, text) to authenticated;

-- Private bucket for registration documents.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'registration-documents',
  'registration-documents',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "registration_documents_insert_own" on storage.objects;
create policy "registration_documents_insert_own"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'registration-documents'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "registration_documents_select_own_or_admin" on storage.objects;
create policy "registration_documents_select_own_or_admin"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'registration-documents'
    and ((storage.foldername(name))[1] = auth.uid()::text or public.is_active_gate_admin())
  );

drop policy if exists "registration_documents_update_own" on storage.objects;
create policy "registration_documents_update_own"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'registration-documents'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'registration-documents'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "registration_documents_delete_own" on storage.objects;
create policy "registration_documents_delete_own"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'registration-documents'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
