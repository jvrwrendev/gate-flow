-- Support "Other Valid ID" and back-of-ID image for mobile registrations.

alter table public.registration_requests
  add column if not exists id_back_image_path text;

-- Widen the allowed ID types.
alter table public.registration_requests
  drop constraint if exists registration_requests_id_type_check;
alter table public.registration_requests
  add constraint registration_requests_id_type_check
  check (id_type in ('national_id', 'drivers_license', 'other_valid_id'));

-- Recreate the signup trigger so "other_valid_id" creates a pending request too.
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

  if v_self and v_id_type in ('national_id', 'drivers_license', 'other_valid_id') then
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
