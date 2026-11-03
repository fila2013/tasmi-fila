-- Phase 7, Update 1: a read-only, limited projection of every Guru's schedule.
-- Keep tasmi_records/users_profiles RLS unchanged: other teachers' scores,
-- account fields and write permissions are not exposed by this RPC.
begin;

create index tasmi_records_schedule_date_time_id_idx
on public.tasmi_records (tasmi_date, tasmi_time, id);

create function public.get_global_tasmi_schedule(p_date date)
returns table (
  id uuid,
  tasmi_date date,
  tasmi_time time without time zone,
  student_name text,
  class_name text,
  class_color text,
  teacher_name text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  -- The identity comes only from the verified request JWT. User metadata and
  -- caller-supplied identities are never accepted as authorization inputs.
  if auth.role() is distinct from 'authenticated'
    or private.current_app_role() is distinct from 'guru' then
    raise exception 'Only an active Guru may read the global schedule.'
      using errcode = '42501';
  end if;

  -- Match the existing form's supported Gregorian years; reject NULL and
  -- PostgreSQL special dates such as infinity rather than returning all data.
  if p_date is null or p_date not between date '1000-01-01' and date '9999-12-31' then
    raise exception 'A valid schedule date is required (years 1000 through 9999).'
      using errcode = '22023';
  end if;

  return query
    select record.id, record.tasmi_date, record.tasmi_time, record.student_name,
      school_class.name, school_class.color_code, teacher.full_name
    from public.tasmi_records as record
    join public.classes as school_class on school_class.id = record.class_id
    join public.users_profiles as teacher on teacher.id = record.teacher_id
    where record.tasmi_date = p_date
    order by record.tasmi_date asc, record.tasmi_time asc, record.id asc;
  -- Deliberately retain pending/verified rows and inactive teacher/class
  -- history. Closing the input session affects writes, not this read.
end;
$$;

revoke all on function public.get_global_tasmi_schedule(date)
from public, anon, authenticated, service_role;
grant execute on function public.get_global_tasmi_schedule(date) to authenticated;

comment on function public.get_global_tasmi_schedule(date) is
  'Read-only daily schedule for active Guru accounts. Fixed projection only; paginate and order the returned rows through PostgREST. Existing table RLS remains authoritative for all direct access and writes.';

commit;
