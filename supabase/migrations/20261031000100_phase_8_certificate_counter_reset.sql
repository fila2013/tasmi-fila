-- Additional feature 1. Apply once after 20261030000400.
begin;
alter table public.system_settings
  add column current_certificate_sequence integer not null default 0 check (current_certificate_sequence >= 0),
  add column certificate_sequence_epoch uuid not null default gen_random_uuid();

-- Continue from known issued numbers; a deliberate reset is a separate action.
do $$
declare previous_number bigint;
begin
  select coalesce(max(sequence_number),0) into previous_number from private.tasmi_certificate_numbers;
  if previous_number > 2147483647 then
    raise exception 'Existing certificate numbers exceed the integer counter range.';
  end if;
  update public.system_settings set current_certificate_sequence=previous_number::integer where id=1;
end;
$$;

-- Counter bookkeeping must not invalidate the static certificate settings revision.
create function private.set_certificate_settings_revision() returns trigger
language plpgsql set search_path='' as $$
begin
  if (to_jsonb(new)-'current_certificate_sequence'-'certificate_sequence_epoch'-'updated_at')
     is distinct from (to_jsonb(old)-'current_certificate_sequence'-'certificate_sequence_epoch'-'updated_at') then
    new.updated_at := clock_timestamp();
  else new.updated_at := old.updated_at;
  end if;
  return new;
end;
$$;
revoke all on function private.set_certificate_settings_revision() from public,anon,authenticated,service_role;
drop trigger system_settings_updated_at on public.system_settings;
create trigger system_settings_updated_at before update on public.system_settings
for each row execute function private.set_certificate_settings_revision();

-- Keep existing RLS. Counter/epoch are writable only through the RPCs below.
revoke update on public.system_settings from public,anon,authenticated,service_role;
grant update (is_input_session_active,school_name,school_tagline,school_logo_url,
 certificate_number_prefix,headmaster_name,headmaster_nik,quran_coordinator_name,
 quran_coordinator_nik,certificate_city,paper_size) on public.system_settings to authenticated,service_role;

create table private.certificate_print_receipts (
  request_id uuid primary key,
  actor_id uuid not null,
  epoch uuid not null,
  snapshot jsonb not null,
  sequence_number integer not null check(sequence_number > 0),
  committed_at timestamptz not null default clock_timestamp()
);
alter table private.certificate_print_receipts enable row level security;
revoke all on private.certificate_print_receipts from public,anon,authenticated,service_role;

create function private.assert_certificate_admin() returns void
language plpgsql set search_path='' as $$
begin
  if auth.role() is distinct from 'authenticated' then
    raise exception 'Active Admin required.' using errcode='42501';
  end if;
  perform 1 from public.users_profiles where id=auth.uid() and role='admin' and is_active for share;
  if not found then raise exception 'Active Admin required.' using errcode='42501'; end if;
end;
$$;
create function private.check_certificate_snapshot(p_record_id uuid,p_record_updated_at timestamptz,
 p_settings_updated_at timestamptz,p_class_name text,p_class_color text) returns void
language plpgsql set search_path='' as $$
declare r public.tasmi_records%rowtype; c public.classes%rowtype; s public.system_settings%rowtype;
begin
  if p_record_id is null or p_record_updated_at is null or p_settings_updated_at is null
    or p_class_name is null or p_class_color is null then
    raise exception 'Snapshot required.' using errcode='22023';
  end if;
  select * into s from public.system_settings where id=1 for share;
  if not found then raise exception 'Settings unavailable.' using errcode='22023'; end if;
  select * into r from public.tasmi_records where id=p_record_id for share;
  if not found or r.status is distinct from 'telah_tertasmi' then
    raise exception 'Verified record required.' using errcode='22023';
  end if;
  select * into c from public.classes where id=r.class_id for share;
  if not found then raise exception 'Class unavailable.' using errcode='22023'; end if;
  if r.updated_at is distinct from p_record_updated_at or s.updated_at is distinct from p_settings_updated_at
    or c.name is distinct from p_class_name or c.color_code is distinct from p_class_color then
    raise exception 'Preview changed.' using errcode='40001';
  end if;
end;
$$;
revoke all on function private.assert_certificate_admin() from public,anon,authenticated,service_role;
revoke all on function private.check_certificate_snapshot(uuid,timestamptz,timestamptz,text,text) from public,anon,authenticated,service_role;

-- Retire per-record issuance. Its private ledger remains historical/read-protected.
drop function public.issue_tasmi_certificate_number(uuid,timestamptz,timestamptz,text,text);
create function public.prepare_tasmi_certificate_number(p_record_id uuid,p_record_updated_at timestamptz,
 p_settings_updated_at timestamptz,p_class_name text,p_class_color text)
returns table(sequence_number text,issued_at timestamptz,certificate_number_prefix text,sequence_epoch uuid)
language plpgsql volatile security definer set search_path='' as $$
declare s public.system_settings%rowtype;
begin
  perform private.assert_certificate_admin();
  select * into s from public.system_settings where id=1 for share;
  perform private.check_certificate_snapshot(p_record_id,p_record_updated_at,p_settings_updated_at,p_class_name,p_class_color);
  if s.current_certificate_sequence=2147483647 then raise exception 'Counter exhausted.' using errcode='22003'; end if;
  return query select (s.current_certificate_sequence+1)::text,clock_timestamp(),s.certificate_number_prefix,s.certificate_sequence_epoch;
end;
$$;

create function public.commit_tasmi_certificate_print(p_request_id uuid,p_expected_sequence integer,p_sequence_epoch uuid,
 p_record_id uuid,p_record_updated_at timestamptz,p_settings_updated_at timestamptz,p_class_name text,p_class_color text)
returns integer language plpgsql volatile security definer set search_path='' as $$
declare s public.system_settings%rowtype; receipt private.certificate_print_receipts%rowtype; snapshot jsonb;
begin
  perform private.assert_certificate_admin();
  if p_request_id is null or p_expected_sequence is null or p_expected_sequence < 0 or p_sequence_epoch is null then
    raise exception 'Print request required.' using errcode='22023';
  end if;
  select * into s from public.system_settings where id=1 for update;
  if not found then raise exception 'Settings unavailable.' using errcode='22023'; end if;
  if s.certificate_sequence_epoch is distinct from p_sequence_epoch then
    raise exception 'Counter reset. Discard this PDF.' using errcode='40001';
  end if;
  snapshot := jsonb_build_array(p_expected_sequence,p_record_id,p_record_updated_at,p_settings_updated_at,p_class_name,p_class_color);
  select * into receipt from private.certificate_print_receipts where request_id=p_request_id;
  if found then
    if receipt.actor_id is distinct from auth.uid() or receipt.epoch is distinct from p_sequence_epoch
      or receipt.snapshot is distinct from snapshot then
      raise exception 'Print request mismatch.' using errcode='22023';
    end if;
    return receipt.sequence_number;
  end if;
  perform private.check_certificate_snapshot(p_record_id,p_record_updated_at,p_settings_updated_at,p_class_name,p_class_color);
  if s.current_certificate_sequence is distinct from p_expected_sequence then
    raise exception 'Another PDF finished first. Generate again.' using errcode='40001';
  end if;
  if s.current_certificate_sequence=2147483647 then raise exception 'Counter exhausted.' using errcode='22003'; end if;
  update public.system_settings set current_certificate_sequence=current_certificate_sequence+1 where id=1;
  insert into private.certificate_print_receipts(request_id,actor_id,epoch,snapshot,sequence_number)
    values(p_request_id,auth.uid(),p_sequence_epoch,snapshot,s.current_certificate_sequence+1);
  return s.current_certificate_sequence+1;
end;
$$;

create function public.reset_tasmi_certificate_sequence(p_expected_sequence integer,p_sequence_epoch uuid,p_confirmation text)
returns integer language plpgsql volatile security definer set search_path='' as $$
declare s public.system_settings%rowtype;
begin
  perform private.assert_certificate_admin();
  if p_confirmation is distinct from 'RESET NOMOR' then raise exception 'Confirmation required.' using errcode='22023'; end if;
  select * into s from public.system_settings where id=1 for update;
  if not found then raise exception 'Settings unavailable.' using errcode='22023'; end if;
  if s.current_certificate_sequence is distinct from p_expected_sequence or s.certificate_sequence_epoch is distinct from p_sequence_epoch then
    raise exception 'Counter changed. Reload settings.' using errcode='40001';
  end if;
  update public.system_settings set current_certificate_sequence=0,certificate_sequence_epoch=gen_random_uuid() where id=1;
  return 0;
end;
$$;
revoke all on function public.prepare_tasmi_certificate_number(uuid,timestamptz,timestamptz,text,text) from public,anon,authenticated,service_role;
revoke all on function public.commit_tasmi_certificate_print(uuid,integer,uuid,uuid,timestamptz,timestamptz,text,text) from public,anon,authenticated,service_role;
revoke all on function public.reset_tasmi_certificate_sequence(integer,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.prepare_tasmi_certificate_number(uuid,timestamptz,timestamptz,text,text),
 public.commit_tasmi_certificate_print(uuid,integer,uuid,uuid,timestamptz,timestamptz,text,text),
 public.reset_tasmi_certificate_sequence(integer,uuid,text) to authenticated;
commit;
