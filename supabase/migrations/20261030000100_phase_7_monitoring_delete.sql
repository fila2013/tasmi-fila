-- Phase 7, Update 3: active Admin may delete all records on one confirmed date.
-- This is not a truncate/global delete. Existing table RLS remains authoritative.
begin;

create function public.delete_tasmi_records_for_date(p_date date, p_confirmation text)
returns integer
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  deleted_count integer;
begin
  if auth.role() is distinct from 'authenticated'
    or private.current_app_role() is distinct from 'admin' then
    raise exception 'Only an active Admin may delete Tasmi records.' using errcode = '42501';
  end if;

  if p_date is null or p_date not between date '1000-01-01' and date '9999-12-31' then
    raise exception 'One valid finite Gregorian date is required.' using errcode = '22023';
  end if;
  if p_confirmation is distinct from to_char(p_date, 'YYYY-MM-DD') then
    raise exception 'Type the selected date exactly as YYYY-MM-DD.' using errcode = '22023';
  end if;

  delete from public.tasmi_records as record where record.tasmi_date = p_date;
  get diagnostics deleted_count = row_count;
  return deleted_count;
end;
$$;

revoke all on function public.delete_tasmi_records_for_date(date, text)
from public, anon, authenticated, service_role;
grant execute on function public.delete_tasmi_records_for_date(date, text) to authenticated;

comment on function public.delete_tasmi_records_for_date(date, text) is
  'Delete every pending/verified record on exactly one typed-confirmed date for an active authenticated Admin. SECURITY INVOKER preserves table RLS; other filters and pagination do not restrict this operation.';

commit;
