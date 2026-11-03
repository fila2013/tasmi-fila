-- Phase 7, Update 4: atomic pair swap and explicitly confirmed Tasmi-only reset.
-- No data is changed while installing this migration.
begin;

-- The slot trigger may bypass its intermediate check only for the exact two
-- changes authorized inside swap_tasmi_schedule. A caller-set GUC is not trusted.
create table private.tasmi_swap_context (
  transaction_id bigint not null,
  actor_id uuid not null,
  record_id uuid not null,
  old_date date not null,
  old_time time without time zone not null,
  new_date date not null,
  new_time time without time zone not null,
  primary key (transaction_id, actor_id, record_id)
);
alter table private.tasmi_swap_context enable row level security;
revoke all on private.tasmi_swap_context from public, anon, authenticated, service_role;

create or replace function private.guard_tasmi_slot()
returns trigger
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.tasmi_date is not distinct from old.tasmi_date
      and new.tasmi_time is not distinct from old.tasmi_time then
      return new;
    end if;
    if auth.role() = 'authenticated' and private.current_app_role() = 'admin'
      and exists (
        select 1 from private.tasmi_swap_context as permitted
        where permitted.transaction_id = txid_current()
          and permitted.actor_id = auth.uid()
          and permitted.record_id = old.id and new.id = old.id
          and permitted.old_date = old.tasmi_date and permitted.old_time = old.tasmi_time
          and permitted.new_date = new.tasmi_date and permitted.new_time = new.tasmi_time
      ) then
      return new;
    end if;
  end if;
  if new.tasmi_date is null or new.tasmi_time is null then return new; end if;
  if new.tasmi_time >= time '24:00:00'
    or extract(second from new.tasmi_time) <> 0
    or mod(extract(minute from new.tasmi_time)::integer, 5) <> 0 then
    raise exception 'Waktu Tasmi'' harus dalam kelipatan 5 menit (HH:mm).' using errcode = '23514';
  end if;
  insert into private.tasmi_slot_days as slot_day (tasmi_date, revision)
  values (new.tasmi_date, false)
  on conflict (tasmi_date) do update set revision = not slot_day.revision;
  if exists (
    select 1 from public.tasmi_records as existing
    where existing.tasmi_date = new.tasmi_date and existing.id <> new.id
      and abs(extract(epoch from existing.tasmi_time) - extract(epoch from new.tasmi_time)) < 2400
  ) then
    raise exception 'Jadwal bentrok. Jam tersebut masih dalam sesi Tasmi'' siswa lain (jeda 40 menit)' using errcode = '23P01';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_tasmi_slot() from public, anon, authenticated, service_role;

create function public.swap_tasmi_schedule(
  p_first_id uuid, p_second_id uuid,
  p_first_updated_at timestamptz, p_second_updated_at timestamptz
)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  first_record public.tasmi_records%rowtype;
  second_record public.tasmi_records%rowtype;
  slot_date date;
  changed_count integer;
begin
  if auth.role() is distinct from 'authenticated' or private.current_app_role() is distinct from 'admin' then
    raise exception 'Only an active Admin may swap Tasmi schedules.' using errcode = '42501';
  end if;
  if p_first_id is null or p_second_id is null or p_first_id = p_second_id
    or p_first_updated_at is null or p_second_updated_at is null then
    raise exception 'Two distinct records and their original revisions are required.' using errcode = '22023';
  end if;

  -- Every pair uses the same row-lock order. Readers see either the old pair or
  -- the committed new pair, never a partially committed swap.
  perform 1 from public.tasmi_records as record
  where record.id in (p_first_id, p_second_id) order by record.id for update;
  select * into first_record from public.tasmi_records where id = p_first_id;
  if not found then raise exception 'First Tasmi record no longer exists.' using errcode = '22023'; end if;
  select * into second_record from public.tasmi_records where id = p_second_id;
  if not found then raise exception 'Second Tasmi record no longer exists.' using errcode = '22023'; end if;
  if first_record.updated_at is distinct from p_first_updated_at
    or second_record.updated_at is distinct from p_second_updated_at then
    raise exception 'The selected records changed. Reload before swapping.' using errcode = '40001';
  end if;

  -- Reuse Update 2's real row mutexes. VOLATILE queries after the wait use a
  -- fresh READ COMMITTED snapshot; stricter isolation rejects stale versions.
  for slot_date in select distinct day from (values (first_record.tasmi_date), (second_record.tasmi_date)) as dates(day) order by day loop
    insert into private.tasmi_slot_days as slot_day (tasmi_date, revision)
    values (slot_date, false)
    on conflict (tasmi_date) do update set revision = not slot_day.revision;
  end loop;

  insert into private.tasmi_swap_context (transaction_id, actor_id, record_id, old_date, old_time, new_date, new_time)
  values
    (txid_current(), auth.uid(), first_record.id, first_record.tasmi_date, first_record.tasmi_time, second_record.tasmi_date, second_record.tasmi_time),
    (txid_current(), auth.uid(), second_record.id, second_record.tasmi_date, second_record.tasmi_time, first_record.tasmi_date, first_record.tasmi_time);

  update public.tasmi_records as record set
    tasmi_date = case when record.id = first_record.id then second_record.tasmi_date else first_record.tasmi_date end,
    tasmi_time = case when record.id = first_record.id then second_record.tasmi_time else first_record.tasmi_time end
  where record.id in (first_record.id, second_record.id);
  get diagnostics changed_count = row_count;
  if changed_count <> 2 then raise exception 'Both Tasmi records must be swapped.' using errcode = '40001'; end if;

  delete from private.tasmi_swap_context
  where transaction_id = txid_current() and actor_id = auth.uid()
    and record_id in (first_record.id, second_record.id);

  -- Validate the final arrangement, including a historical overlap with a third
  -- record or between the selected pair. Any exception rolls back BOTH updates.
  if exists (
    select 1 from public.tasmi_records as selected
    join public.tasmi_records as other on other.tasmi_date = selected.tasmi_date
      and other.id <> selected.id
      and abs(extract(epoch from other.tasmi_time) - extract(epoch from selected.tasmi_time)) < 2400
    where selected.id in (first_record.id, second_record.id)
  ) then
    raise exception 'Hasil pertukaran masih bertabrakan dengan slot Tasmi'' lain (jeda 40 menit).' using errcode = '23P01';
  end if;
  return changed_count;
end;
$$;

create function public.truncate_tasmi_records(p_confirmation text)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare deleted_count integer;
begin
  if auth.role() is distinct from 'authenticated' or private.current_app_role() is distinct from 'admin' then
    raise exception 'Only an active Admin may reset Tasmi records.' using errcode = '42501';
  end if;
  if p_confirmation is distinct from 'HAPUS SEMUA' then
    raise exception 'Type HAPUS SEMUA exactly to reset Tasmi records.' using errcode = '22023';
  end if;
  -- A historical repeatable-read snapshot could undercount rows committed
  -- before this ACCESS EXCLUSIVE lock is acquired even though TRUNCATE removes
  -- them. Require the normal PostgREST READ COMMITTED transaction for reset.
  if current_setting('transaction_isolation') in ('repeatable read', 'serializable') then
    raise exception 'Reload and reset in a READ COMMITTED transaction.' using errcode = '40001';
  end if;
  lock table public.tasmi_records in access exclusive mode;
  select count(*)::integer into deleted_count from public.tasmi_records;
  truncate table only public.tasmi_records;
  return deleted_count;
end;
$$;

revoke all on function public.swap_tasmi_schedule(uuid, uuid, timestamptz, timestamptz) from public, anon, authenticated, service_role;
revoke all on function public.truncate_tasmi_records(text) from public, anon, authenticated, service_role;
grant execute on function public.swap_tasmi_schedule(uuid, uuid, timestamptz, timestamptz) to authenticated;
grant execute on function public.truncate_tasmi_records(text) to authenticated;
comment on table private.tasmi_swap_context is 'Transaction-scoped exact swap allowlist. Never exposed to API roles; removed before each successful RPC returns.';
comment on function public.swap_tasmi_schedule(uuid, uuid, timestamptz, timestamptz) is 'Active Admin only: atomically exchange two original date/time slots after revision checks and final 40-minute validation.';
comment on function public.truncate_tasmi_records(text) is 'Active Admin only with exact HAPUS SEMUA: lock, count, and TRUNCATE ONLY tasmi_records without CASCADE. Master data and Storage remain untouched.';
commit;
