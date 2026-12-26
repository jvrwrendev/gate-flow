-- GATEGUARD administrator profiles backed by Supabase Auth.
-- Apply this migration before running the user seed script.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text not null default '',
  contact_number text not null default '',
  role text not null default 'Viewer'
    check (role in ('Super Admin', 'System Admin', 'Security Personnel', 'Gate Operator', 'Viewer')),
  status text not null default 'Active'
    check (status in ('Active', 'Inactive')),
  created_at timestamptz not null default timezone('utc', now()),
  last_login timestamptz,
  updated_at timestamptz not null default timezone('utc', now())
);

create unique index if not exists profiles_email_lower_idx on public.profiles (lower(email));

alter table public.profiles enable row level security;

-- Only active Super Admin / System Admin profiles can read other profiles.
create or replace function public.is_active_gate_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.status = 'Active'
      and p.role in ('Super Admin', 'System Admin')
  );
$$;

revoke all on function public.is_active_gate_admin() from public;
revoke all on function public.is_active_gate_admin() from anon;
grant execute on function public.is_active_gate_admin() to authenticated;

drop policy if exists "profiles_select_self_or_admin" on public.profiles;
create policy "profiles_select_self_or_admin"
  on public.profiles
  for select
  to authenticated
  using (id = auth.uid() or public.is_active_gate_admin());

-- New Auth users always start as active Viewers. Roles/status are assigned
-- server-side (seed script/service role) or by an active administrator RPC.
create or replace function public.handle_new_user_profile()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, contact_number)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    coalesce(new.raw_user_meta_data ->> 'contact_number', '')
  )
  on conflict (id) do update
    set email = excluded.email,
        updated_at = timezone('utc', now());
  return new;
end;
$$;

revoke all on function public.handle_new_user_profile() from public;
revoke all on function public.handle_new_user_profile() from anon;

drop trigger if exists on_auth_user_created_profile on auth.users;
create trigger on_auth_user_created_profile
  after insert on auth.users
  for each row execute function public.handle_new_user_profile();

create or replace function public.touch_last_login()
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := now();
begin
  if auth.uid() is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;

  update public.profiles
  set last_login = v_now,
      updated_at = v_now
  where id = auth.uid()
    and status = 'Active';

  if not found then
    raise exception 'Active profile not found' using errcode = '42501';
  end if;

  return v_now;
end;
$$;

revoke all on function public.touch_last_login() from public;
revoke all on function public.touch_last_login() from anon;
grant execute on function public.touch_last_login() to authenticated;

create or replace function public.update_own_profile(
  p_full_name text,
  p_contact_number text
)
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  v_updated public.profiles;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;

  if length(btrim(coalesce(p_full_name, ''))) < 2 then
    raise exception 'Full name must be at least 2 characters.' using errcode = '22023';
  end if;

  if length(btrim(coalesce(p_contact_number, ''))) < 7 then
    raise exception 'A valid contact number is required.' using errcode = '22023';
  end if;

  update public.profiles
  set full_name = btrim(p_full_name),
      contact_number = btrim(p_contact_number),
      updated_at = now()
  where id = auth.uid()
    and status = 'Active'
  returning * into v_updated;

  if not found then
    raise exception 'Active profile not found' using errcode = '42501';
  end if;

  return v_updated;
end;
$$;

revoke all on function public.update_own_profile(text, text) from public;
revoke all on function public.update_own_profile(text, text) from anon;
grant execute on function public.update_own_profile(text, text) to authenticated;

create or replace function public.admin_update_user_profile(
  p_user_id uuid,
  p_full_name text,
  p_contact_number text,
  p_role text,
  p_status text
)
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor_role text;
  v_actor_status text;
  v_target public.profiles;
  v_updated public.profiles;
  v_active_super_admins integer;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;

  select role, status
    into v_actor_role, v_actor_status
  from public.profiles
  where id = auth.uid();

  if v_actor_role is null
     or v_actor_status is distinct from 'Active'
     or v_actor_role not in ('Super Admin', 'System Admin') then
    raise exception 'Permission denied' using errcode = '42501';
  end if;

  if p_role is null
     or p_role not in ('Super Admin', 'System Admin', 'Security Personnel', 'Gate Operator', 'Viewer') then
    raise exception 'Invalid role.' using errcode = '22023';
  end if;

  if p_status is null or p_status not in ('Active', 'Inactive') then
    raise exception 'Invalid account status.' using errcode = '22023';
  end if;

  if length(btrim(coalesce(p_full_name, ''))) < 2 then
    raise exception 'Full name must be at least 2 characters.' using errcode = '22023';
  end if;

  if length(btrim(coalesce(p_contact_number, ''))) < 7 then
    raise exception 'A valid contact number is required.' using errcode = '22023';
  end if;

  select * into v_target
  from public.profiles
  where id = p_user_id;

  if not found then
    raise exception 'User not found.' using errcode = 'P0002';
  end if;

  if v_actor_role = 'System Admin'
     and (v_target.role = 'Super Admin' or p_role = 'Super Admin') then
    raise exception 'System Admins cannot manage or assign the Super Admin role.' using errcode = '42501';
  end if;

  if v_target.role = 'Super Admin'
     and v_target.status = 'Active'
     and (p_role <> 'Super Admin' or p_status <> 'Active') then
    select count(*) into v_active_super_admins
    from public.profiles
    where role = 'Super Admin'
      and status = 'Active';

    if v_active_super_admins <= 1 then
      raise exception 'The last active Super Admin cannot be demoted or deactivated.' using errcode = '23514';
    end if;
  end if;

  update public.profiles
  set full_name = btrim(p_full_name),
      contact_number = btrim(p_contact_number),
      role = p_role,
      status = p_status,
      updated_at = now()
  where id = p_user_id
  returning * into v_updated;

  return v_updated;
end;
$$;

revoke all on function public.admin_update_user_profile(uuid, text, text, text, text) from public;
revoke all on function public.admin_update_user_profile(uuid, text, text, text, text) from anon;
grant execute on function public.admin_update_user_profile(uuid, text, text, text, text) to authenticated;

-- Browsers may only read profiles. Writes go through the guarded RPCs above,
-- the auth trigger, or the service-role seed script.
revoke all on table public.profiles from anon;
revoke insert, update, delete, truncate, references, trigger on table public.profiles from authenticated;
grant select on table public.profiles to authenticated;
grant all on table public.profiles to service_role;
