-- Suspend and delete approved mobile registrations from the admin review screen.

alter table public.registration_requests
  drop constraint if exists registration_requests_status_check;
alter table public.registration_requests
  add constraint registration_requests_status_check
  check (status in ('pending', 'approved', 'rejected', 'suspended'));

-- Suspend an approved registration: mark request suspended and deactivate the profile.
create or replace function public.admin_suspend_registration(p_request_id uuid)
returns public.registration_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.registration_requests;
  v_updated public.registration_requests;
  v_target_role text;
begin
  if not public.is_active_gate_admin() then
    raise exception 'Not authorized' using errcode = '42501';
  end if;

  select * into v_row
  from public.registration_requests
  where id = p_request_id
  for update;

  if not found then
    raise exception 'Registration request not found' using errcode = 'P0002';
  end if;

  if v_row.status <> 'approved' then
    raise exception 'Only approved registrations can be suspended' using errcode = '22023';
  end if;

  select role into v_target_role from public.profiles where id = v_row.user_id;
  if v_target_role in ('Super Admin', 'System Admin') then
    raise exception 'Administrator accounts cannot be suspended here' using errcode = '42501';
  end if;

  update public.registration_requests
  set status = 'suspended',
      updated_at = timezone('utc', now())
  where id = p_request_id
  returning * into v_updated;

  update public.profiles
  set status = 'Inactive',
      updated_at = timezone('utc', now())
  where id = v_row.user_id;

  return v_updated;
end;
$$;

revoke all on function public.admin_suspend_registration(uuid) from public;
revoke all on function public.admin_suspend_registration(uuid) from anon;
grant execute on function public.admin_suspend_registration(uuid) to authenticated;

-- Permanently delete a registration: removes the auth user (cascades profile + request).
create or replace function public.admin_delete_registration(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.registration_requests;
  v_target_role text;
begin
  if not public.is_active_gate_admin() then
    raise exception 'Not authorized' using errcode = '42501';
  end if;

  select * into v_row
  from public.registration_requests
  where id = p_request_id
  for update;

  if not found then
    raise exception 'Registration request not found' using errcode = 'P0002';
  end if;

  select role into v_target_role from public.profiles where id = v_row.user_id;
  if v_target_role in ('Super Admin', 'System Admin') then
    raise exception 'Administrator accounts cannot be deleted here' using errcode = '42501';
  end if;

  delete from auth.users where id = v_row.user_id;
end;
$$;

revoke all on function public.admin_delete_registration(uuid) from public;
revoke all on function public.admin_delete_registration(uuid) from anon;
grant execute on function public.admin_delete_registration(uuid) to authenticated;

-- Allow active admins to remove registration documents for deleted requests.
drop policy if exists "registration_documents_delete_admin" on storage.objects;
create policy "registration_documents_delete_admin"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'registration-documents'
    and public.is_active_gate_admin()
  );
