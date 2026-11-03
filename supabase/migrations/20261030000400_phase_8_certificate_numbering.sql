-- Phase 8, Update 2: one permanent sequence number per verified Tasmi record.
-- Run once after the father-name migration. No certificate is issued by this SQL.
begin;

-- Strip only the complete legacy wrapper pair, then keep the middle text.
-- Unexpected parentheses/control characters fail the constraint below instead
-- of silently discarding part of a customized school identifier.
with old_setting as (
  select id, btrim(certificate_number_prefix,
    U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF') as value
  from public.system_settings
), middle_setting as (
  select id, case
    when value ~ '^\([0-9]+\)(.*)\([IVXLCDM]+/[0-9]{4}\)$'
      then regexp_replace(value, '^\([0-9]+\)(.*)\([IVXLCDM]+/[0-9]{4}\)$', '\1')
    else value
  end as value
  from old_setting
)
update public.system_settings as settings
set certificate_number_prefix = '/' || btrim(btrim(middle.value,
  U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF'), '/') || '/'
from middle_setting as middle
where settings.id = middle.id;

alter table public.system_settings
  alter column certificate_number_prefix set default '/STT/421.2-SDIT FIL/',
  add constraint system_settings_certificate_middle_check check (
    char_length(certificate_number_prefix) between 3 and 100
    and left(certificate_number_prefix, 1) = '/'
    and right(certificate_number_prefix, 1) = '/'
    and btrim(replace(certificate_number_prefix, '/', ''),
      U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF') <> ''
    and certificate_number_prefix !~ '[()[:cntrl:]]'
  );

create sequence private.tasmi_certificate_number_seq as bigint
  minvalue 1 start with 1 no cycle;

-- Deliberately no FK: deleting/truncating Tasmi records cannot discard issued
-- numbers or restart the sequence. Only UUID + number + first issue time remain.
create table private.tasmi_certificate_numbers (
  record_id uuid primary key,
  sequence_number bigint not null unique check (sequence_number > 0)
    default nextval('private.tasmi_certificate_number_seq'::regclass),
  first_issued_at timestamptz not null default clock_timestamp()
);
alter sequence private.tasmi_certificate_number_seq
  owned by private.tasmi_certificate_numbers.sequence_number;
alter table private.tasmi_certificate_numbers enable row level security;
revoke all on table private.tasmi_certificate_numbers
from public, anon, authenticated, service_role;
revoke all on sequence private.tasmi_certificate_number_seq
from public, anon, authenticated, service_role;

create function public.issue_tasmi_certificate_number(
  p_record_id uuid,
  p_record_updated_at timestamptz,
  p_settings_updated_at timestamptz,
  p_class_name text,
  p_class_color text
)
returns table (
  sequence_number text,
  issued_at timestamptz,
  certificate_number_prefix text
)
language plpgsql volatile security definer set search_path = ''
as $$
declare
  selected_record public.tasmi_records%rowtype;
  selected_settings public.system_settings%rowtype;
  selected_class public.classes%rowtype;
  assigned_number bigint;
begin
  if auth.role() is distinct from 'authenticated' then
    raise exception 'Only an active Admin may issue certificate numbers.' using errcode = '42501';
  end if;
  -- Hold the actor's active Admin status through the transaction. Identity is
  -- always auth.uid(), never a caller-supplied user/role or metadata field.
  perform 1 from public.users_profiles as profile
  where profile.id = auth.uid() and profile.role = 'admin' and profile.is_active
  for share;
  if not found then
    raise exception 'Only an active Admin may issue certificate numbers.' using errcode = '42501';
  end if;
  if p_record_id is null or p_record_updated_at is null
    or p_settings_updated_at is null or p_class_name is null or p_class_color is null then
    raise exception 'Certificate identity and original preview revisions are required.' using errcode = '22023';
  end if;

  -- Duplicate clicks for one record serialize here. Distinct records still use
  -- PostgreSQL nextval(), whose values cannot collide across transactions.
  select * into selected_record from public.tasmi_records as record
  where record.id = p_record_id for update;
  if not found or selected_record.status is distinct from 'telah_tertasmi' then
    raise exception 'A verified Tasmi record is required.' using errcode = '22023';
  end if;
  select * into selected_settings from public.system_settings as settings
  where settings.id = 1 for share;
  if not found then
    raise exception 'Certificate settings are unavailable.' using errcode = '22023';
  end if;
  select * into selected_class from public.classes as school_class
  where school_class.id = selected_record.class_id for share;
  if not found then
    raise exception 'The certificate class is unavailable.' using errcode = '22023';
  end if;

  if selected_record.updated_at is distinct from p_record_updated_at
    or selected_settings.updated_at is distinct from p_settings_updated_at
    or selected_class.name is distinct from p_class_name
    or selected_class.color_code is distinct from p_class_color then
    raise exception 'Certificate content changed. Reload its preview.' using errcode = '40001';
  end if;

  select ledger.sequence_number into assigned_number
  from private.tasmi_certificate_numbers as ledger where ledger.record_id = p_record_id;
  if not found then
    insert into private.tasmi_certificate_numbers as ledger (record_id)
    values (p_record_id) returning ledger.sequence_number into assigned_number;
  end if;
  -- A reprint retains its sequence number but the suffix follows this click's
  -- database clock, converted to Asia/Jakarta by the application utility.
  return query select assigned_number::text, clock_timestamp(), selected_settings.certificate_number_prefix;
end;
$$;

revoke all on function public.issue_tasmi_certificate_number(uuid, timestamptz, timestamptz, text, text)
from public, anon, authenticated, service_role;
grant execute on function public.issue_tasmi_certificate_number(uuid, timestamptz, timestamptz, text, text)
to authenticated;

comment on table private.tasmi_certificate_numbers is
  'Permanent numbering ledger. No FK or client privileges; Tasmi deletion/reset must never reuse issued numbers. Gaps after rollback are expected.';
comment on function public.issue_tasmi_certificate_number(uuid, timestamptz, timestamptz, text, text) is
  'Active Admin only: lock and revalidate verified preview, assign or reuse its permanent sequence, return current database time and static middle. Does not change Tasmi record revision.';

commit;
