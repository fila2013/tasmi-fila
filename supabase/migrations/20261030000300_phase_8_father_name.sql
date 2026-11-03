-- Phase 8, Update 1: optional father name for input and schedule/monitoring.
-- Existing records retain NULL; existing authorization and slot rules remain.
begin;

alter table public.tasmi_records add column father_name text;

alter table public.tasmi_records
  add constraint tasmi_records_father_name_check check (
    father_name is null or (
      char_length(father_name) between 1 and 150
      and father_name = btrim(father_name, E' \t\n\r' || chr(11) || chr(12))
    )
  );

-- Normalize direct SQL/PostgREST writes as well as validated form submissions.
create function private.normalize_tasmi_father_name()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.father_name := nullif(btrim(new.father_name, E' \t\n\r' || chr(11) || chr(12)), '');
  return new;
end;
$$;

revoke all on function private.normalize_tasmi_father_name()
from public, anon, authenticated, service_role;

create trigger tasmi_records_father_name_normalize
before insert or update of father_name on public.tasmi_records
for each row execute function private.normalize_tasmi_father_name();

comment on column public.tasmi_records.father_name is
  'Optional father name, normalized to NULL when empty. Shown in Admin monitoring and Guru global schedule only.';

-- PostgreSQL cannot ALTER a table-returning function's output columns. Drop
-- without CASCADE and recreate it atomically with the same restricted access.
drop function public.get_global_tasmi_schedule(date);

create function public.get_global_tasmi_schedule(p_date date)
returns table (
  id uuid,
  tasmi_date date,
  tasmi_time time without time zone,
  student_name text,
  class_name text,
  class_color text,
  teacher_name text,
  father_name text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.role() is distinct from 'authenticated'
    or private.current_app_role() is distinct from 'guru' then
    raise exception 'Only an active Guru may read the global schedule.'
      using errcode = '42501';
  end if;

  if p_date is null or p_date not between date '1000-01-01' and date '9999-12-31' then
    raise exception 'A valid schedule date is required (years 1000 through 9999).'
      using errcode = '22023';
  end if;

  return query
    select record.id, record.tasmi_date, record.tasmi_time, record.student_name,
      school_class.name, school_class.color_code, teacher.full_name, record.father_name
    from public.tasmi_records as record
    join public.classes as school_class on school_class.id = record.class_id
    join public.users_profiles as teacher on teacher.id = record.teacher_id
    where record.tasmi_date = p_date
    order by record.tasmi_date asc, record.tasmi_time asc, record.id asc;
end;
$$;

revoke all on function public.get_global_tasmi_schedule(date)
from public, anon, authenticated, service_role;
grant execute on function public.get_global_tasmi_schedule(date) to authenticated;

comment on function public.get_global_tasmi_schedule(date) is
  'Read-only daily schedule for active Guru accounts, with optional father name. Fixed eight-column projection; no scores, account fields or write privileges. Existing table RLS remains authoritative for direct access and writes.';

commit;
