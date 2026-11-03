-- Phase 1: application schema and authorization foundation.
-- Run once through Supabase migrations or the Dashboard SQL Editor.
-- Auth users are deliberately created with the Auth Admin API, never by this SQL.
begin;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

create table public.users_profiles (
  id uuid primary key references auth.users (id) on delete restrict,
  full_name text not null check (char_length(btrim(full_name)) between 1 and 150),
  username text not null unique
    check (username = lower(btrim(username)) and username ~ '^[a-z0-9][a-z0-9._@+-]{2,99}$'),
  role text not null default 'guru' check (role in ('admin', 'guru')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.classes (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(btrim(name)) between 1 and 100),
  color_code text not null check (color_code ~ '^#[0-9A-Fa-f]{6}$'),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.system_settings (
  id smallint primary key default 1 check (id = 1),
  is_input_session_active boolean not null default false,
  school_name text not null default 'SDIT FITRAH INSANI LANGKAPURA',
  school_tagline text not null default 'Qur’ani, Cerdas & Mandiri',
  school_logo_url text,
  certificate_number_prefix text not null default 'STT/421.2-SDIT FIL',
  headmaster_name text not null default 'Ade Erma Agustina, M.Pd.',
  headmaster_nik text not null default '20170722 12 008',
  quran_coordinator_name text not null default 'Ida Fithriyana ABM, S.Pd.I.',
  quran_coordinator_nik text not null default '20170722 12 011',
  certificate_city text not null default 'Bandar Lampung',
  paper_size text not null default 'A4' check (paper_size in ('A4', 'F4')),
  updated_at timestamptz not null default now()
);

-- A CHECK may not contain a subquery, so validate array contents in an immutable helper.
-- Mutqin permits one or more juz, as the PRD says it allows (not requires) multiple juz.
create function private.is_valid_juz_details(juz_values smallint[], mutqin boolean)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    array_ndims(juz_values) = 1
    and cardinality(juz_values) between 1 and 30
    and (mutqin or cardinality(juz_values) = 1)
    and not exists (
      select 1 from unnest(juz_values) as item(juz)
      where item.juz is null or item.juz not between 1 and 30
    )
    and cardinality(juz_values) = (
      select count(distinct item.juz) from unnest(juz_values) as item(juz)
    ),
    false
  );
$$;

create table public.tasmi_records (
  id uuid primary key default gen_random_uuid(),
  student_name text not null check (char_length(btrim(student_name)) between 1 and 150),
  class_id uuid not null references public.classes (id) on delete restrict,
  tasmi_date date not null,
  tasmi_time time without time zone not null,
  juz_details smallint[] not null,
  is_mutqin boolean not null default false,
  score_fashohah integer not null check (score_fashohah between 86 and 95),
  score_tajwid integer not null check (score_tajwid between 86 and 95),
  score_kelancaran integer not null check (score_kelancaran between 86 and 95),
  score_kompilasi integer not null check (score_kompilasi between 86 and 95),
  teacher_id uuid not null references public.users_profiles (id) on delete restrict,
  status text not null default 'pending' check (status in ('pending', 'telah_tertasmi')),
  verified_at timestamptz,
  verified_by uuid references public.users_profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tasmi_records_valid_juz check (private.is_valid_juz_details(juz_details, is_mutqin)),
  constraint tasmi_records_verification_consistent check (
    (status = 'pending' and verified_at is null and verified_by is null)
    or (status = 'telah_tertasmi' and verified_at is not null and verified_by is not null)
  )
);

create index tasmi_records_teacher_id_idx on public.tasmi_records (teacher_id);
create index tasmi_records_class_id_idx on public.tasmi_records (class_id);
create index tasmi_records_status_date_idx on public.tasmi_records (status, tasmi_date desc);
create index tasmi_records_verified_by_idx on public.tasmi_records (verified_by);

-- Non-exposed definer helpers avoid recursive profile/settings RLS lookups.
-- They accept no caller-supplied identity or role; authorization is always from auth.uid().
create function private.current_app_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select profile.role
  from public.users_profiles as profile
  where profile.id = (select auth.uid()) and profile.is_active;
$$;

create function private.is_input_session_active()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select settings.is_input_session_active
    from public.system_settings as settings
    where settings.id = 1
  ), false);
$$;

create function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.id is distinct from old.id then
    raise exception 'Primary identifiers cannot be changed.' using errcode = '23514';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger users_profiles_updated_at before update on public.users_profiles
for each row execute function private.set_updated_at();
create trigger classes_updated_at before update on public.classes
for each row execute function private.set_updated_at();
create trigger system_settings_updated_at before update on public.system_settings
for each row execute function private.set_updated_at();

create function private.guard_tasmi_record()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  actor_role text := private.current_app_role();
begin
  if tg_op = 'UPDATE' then
    if new.id is distinct from old.id or new.teacher_id is distinct from old.teacher_id then
      raise exception 'Record identity and original teacher cannot be changed.' using errcode = '23514';
    end if;
    new.created_at := old.created_at;
  end if;

  if tg_op = 'INSERT' then
    new.created_at := now();
    if not exists (
      select 1 from public.users_profiles as teacher
      where teacher.id = new.teacher_id and teacher.role = 'guru' and teacher.is_active
    ) then
      raise exception 'The input teacher must be an active guru.' using errcode = '23514';
    end if;
  end if;

  -- Never accept client-supplied verifier metadata, even when status remains pending.
  if new.status = 'pending' then
    if (new.verified_at is not null or new.verified_by is not null)
      and actor_role is distinct from 'admin' then
      raise exception 'Only an active admin may verify records.' using errcode = '42501';
    end if;
    new.verified_at := null;
    new.verified_by := null;
  elsif tg_op = 'INSERT' or old.status is distinct from new.status then
    if actor_role is distinct from 'admin' then
      raise exception 'Only an active admin may verify records.' using errcode = '42501';
    end if;
    new.verified_at := now();
    new.verified_by := actor_id;
  else
    -- Preserve the original audit trail on updates of an already verified record.
    new.verified_at := old.verified_at;
    new.verified_by := old.verified_by;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

create trigger tasmi_records_guard before insert or update on public.tasmi_records
for each row execute function private.guard_tasmi_record();

alter table public.users_profiles enable row level security;
alter table public.classes enable row level security;
alter table public.system_settings enable row level security;
alter table public.tasmi_records enable row level security;

-- Be explicit rather than relying on project's default public-schema privileges.
revoke all on public.users_profiles, public.classes, public.system_settings, public.tasmi_records
from anon, authenticated;
grant select, insert, update, delete
on public.users_profiles, public.classes, public.tasmi_records to authenticated;
grant select, insert, update on public.system_settings to authenticated;
grant all on public.users_profiles, public.classes, public.system_settings, public.tasmi_records to service_role;

revoke all on function private.current_app_role() from public, anon;
revoke all on function private.is_input_session_active() from public, anon;
revoke all on function private.is_valid_juz_details(smallint[], boolean) from public, anon;
revoke all on function private.set_updated_at() from public, anon, authenticated;
revoke all on function private.guard_tasmi_record() from public, anon, authenticated;
grant execute on function private.current_app_role() to authenticated, service_role;
grant execute on function private.is_input_session_active() to authenticated, service_role;
grant execute on function private.is_valid_juz_details(smallint[], boolean) to authenticated, service_role;

create policy profiles_select on public.users_profiles
for select to authenticated using (
  (select private.current_app_role()) = 'admin'
  or (id = (select auth.uid()) and (select private.current_app_role()) = 'guru')
);
create policy profiles_insert_admin on public.users_profiles
for insert to authenticated with check ((select private.current_app_role()) = 'admin');
create policy profiles_update_admin on public.users_profiles
for update to authenticated using ((select private.current_app_role()) = 'admin')
with check ((select private.current_app_role()) = 'admin');
create policy profiles_delete_admin on public.users_profiles
for delete to authenticated using ((select private.current_app_role()) = 'admin');

create policy classes_select on public.classes
for select to authenticated using ((select private.current_app_role()) in ('admin', 'guru'));
create policy classes_insert_admin on public.classes
for insert to authenticated with check ((select private.current_app_role()) = 'admin');
create policy classes_update_admin on public.classes
for update to authenticated using ((select private.current_app_role()) = 'admin')
with check ((select private.current_app_role()) = 'admin');
create policy classes_delete_admin on public.classes
for delete to authenticated using ((select private.current_app_role()) = 'admin');

create policy settings_select on public.system_settings
for select to authenticated using ((select private.current_app_role()) in ('admin', 'guru'));
create policy settings_insert_admin on public.system_settings
for insert to authenticated with check ((select private.current_app_role()) = 'admin');
create policy settings_update_admin on public.system_settings
for update to authenticated using ((select private.current_app_role()) = 'admin')
with check ((select private.current_app_role()) = 'admin');
-- No DELETE policy/grant: the singleton cannot disappear through the application API.

create policy records_select on public.tasmi_records
for select to authenticated using (
  (select private.current_app_role()) = 'admin'
  or ((select private.current_app_role()) = 'guru' and teacher_id = (select auth.uid()))
);
create policy records_insert on public.tasmi_records
for insert to authenticated with check (
  (select private.current_app_role()) = 'admin'
  or (
    (select private.current_app_role()) = 'guru'
    and (select private.is_input_session_active())
    and teacher_id = (select auth.uid())
    and status = 'pending' and verified_at is null and verified_by is null
  )
);
create policy records_update on public.tasmi_records
for update to authenticated using (
  (select private.current_app_role()) = 'admin'
  or (
    (select private.current_app_role()) = 'guru'
    and (select private.is_input_session_active())
    and teacher_id = (select auth.uid()) and status = 'pending'
  )
) with check (
  (select private.current_app_role()) = 'admin'
  or (
    (select private.current_app_role()) = 'guru'
    and (select private.is_input_session_active())
    and teacher_id = (select auth.uid())
    and status = 'pending' and verified_at is null and verified_by is null
  )
);
create policy records_delete_admin on public.tasmi_records
for delete to authenticated using ((select private.current_app_role()) = 'admin');

comment on table public.users_profiles is
  'Closed accounts: create Auth users using the Admin API, then insert profiles as an admin/service_role. Never derive role from user_metadata.';
comment on column public.tasmi_records.teacher_id is
  'Original input teacher, immutable. Deactivate a referenced profile instead of deleting it, to preserve reporting and audit history.';
comment on column public.tasmi_records.juz_details is
  'Distinct juz numbers 1..30. Non-mutqin requires exactly one juz; mutqin permits one or more.';
comment on column public.tasmi_records.tasmi_time is
  'Local event time in Asia/Jakarta; audit timestamps use timestamptz.';
comment on column public.system_settings.school_logo_url is
  'Optional logo location; configure a Storage bucket and policies when logo upload is implemented.';

commit;
