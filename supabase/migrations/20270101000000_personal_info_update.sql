-- Allow mobile users to maintain the personal information captured during registration.

alter table public.profiles
  add column if not exists unit text;

create or replace function public.update_own_personal_info(
  p_full_name text,
  p_contact_number text,
  p_gender text,
  p_profile_image_path text,
  p_unit text default null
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

  if p_gender is not null and p_gender not in ('Male', 'Female', 'Other', 'Prefer not to say') then
    raise exception 'Invalid gender.' using errcode = '22023';
  end if;

  if p_profile_image_path is not null
     and p_profile_image_path not like auth.uid()::text || '/%' then
    raise exception 'Invalid profile image path.' using errcode = '22023';
  end if;

  update public.profiles
  set full_name = btrim(p_full_name),
      contact_number = btrim(p_contact_number),
      gender = p_gender,
      profile_image_path = p_profile_image_path,
      unit = nullif(btrim(coalesce(p_unit, '')), ''),
      updated_at = now()
  where id = auth.uid()
    and status = 'Active'
  returning * into v_updated;

  if not found then
    raise exception 'Active profile not found' using errcode = '42501';
  end if;

  update public.registration_requests
  set full_name = v_updated.full_name,
      contact_number = v_updated.contact_number,
      gender = coalesce(v_updated.gender, gender),
      profile_image_path = v_updated.profile_image_path,
      updated_at = now()
  where user_id = auth.uid();

  return v_updated;
end;
$$;

revoke all on function public.update_own_personal_info(text, text, text, text, text) from public;
revoke all on function public.update_own_personal_info(text, text, text, text, text) from anon;
grant execute on function public.update_own_personal_info(text, text, text, text, text) to authenticated;
