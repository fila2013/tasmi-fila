-- Phase 7, Update 2: serialize new/changed bookings per day and enforce 40 minutes.
-- Existing overlapping or non-five-minute records remain untouched. They still
-- reserve their original 40-minute interval for subsequent bookings.
begin;

-- This private row is a write mutex, not a second copy of the schedule. A real
-- UPDATE (rather than advisory locking alone) also rejects stale snapshots in
-- REPEATABLE READ/SERIALIZABLE transactions with SQLSTATE 40001.
create table private.tasmi_slot_days (
  tasmi_date date primary key,
  revision boolean not null default false
);
alter table private.tasmi_slot_days enable row level security;
revoke all on private.tasmi_slot_days from public, anon, authenticated, service_role;

create function private.guard_tasmi_slot()
returns trigger
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    -- Verification and corrections unrelated to the slot must keep working for
    -- historical records that predate the new scheduling rules.
    if new.tasmi_date is not distinct from old.tasmi_date
      and new.tasmi_time is not distinct from old.tasmi_time then
      return new;
    end if;
  end if;

  -- Leave mandatory-field failures to the existing NOT NULL constraints.
  if new.tasmi_date is null or new.tasmi_time is null then
    return new;
  end if;

  if new.tasmi_time >= time '24:00:00'
    or extract(second from new.tasmi_time) <> 0
    or mod(extract(minute from new.tasmi_time)::integer, 5) <> 0 then
    raise exception 'Waktu Tasmi'' harus dalam kelipatan 5 menit (HH:mm).'
      using errcode = '23514';
  end if;

  insert into private.tasmi_slot_days as slot_day (tasmi_date, revision)
  values (new.tasmi_date, false)
  on conflict (tasmi_date) do update set revision = not slot_day.revision;

  -- Keep this as a separate query after acquiring the day-row lock. VOLATILE
  -- PL/pgSQL takes a fresh snapshot per query at READ COMMITTED, so a waiter
  -- sees the booking committed by its predecessor. Under stricter isolation,
  -- updating that predecessor's row version fails rather than accepting stale
  -- availability. Do not mark this helper STABLE or replace the row UPDATE
  -- with an advisory lock without revisiting snapshot safety.
  if exists (
    select 1 from public.tasmi_records as existing
    where existing.tasmi_date = new.tasmi_date
      and existing.id <> new.id
      and abs(extract(epoch from existing.tasmi_time)
        - extract(epoch from new.tasmi_time)) < 2400
  ) then
    raise exception 'Jadwal bentrok. Jam tersebut masih dalam sesi Tasmi'' siswa lain (jeda 40 menit)'
      using errcode = '23P01';
  end if;

  return new;
end;
$$;

revoke all on function private.guard_tasmi_slot()
from public, anon, authenticated, service_role;

create trigger tasmi_records_slot_guard
before insert or update on public.tasmi_records
for each row execute function private.guard_tasmi_slot();

comment on table private.tasmi_slot_days is
  'Internal per-date write mutex for slot validation. No student data and no Data API access.';
comment on function private.guard_tasmi_slot() is
  'Serialize same-date new/changed bookings, then reject starts less than 40 minutes apart. Existing slot values are not rewritten; unrelated legacy updates remain valid.';

-- Snapshot/UPSERT semantics:
-- https://www.postgresql.org/docs/current/xfunc-volatility.html
-- https://www.postgresql.org/docs/current/transaction-iso.html
commit;
