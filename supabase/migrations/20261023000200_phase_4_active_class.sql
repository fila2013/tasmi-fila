-- Phase 4: new Tasmi submissions may use only an active master-data class.
-- Existing records retain their historical class when it is later deactivated.
begin;

create function private.guard_tasmi_active_class()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.class_id is distinct from old.class_id then
    -- SHARE also conflicts with a concurrent is_active UPDATE. A class cannot
    -- be deactivated between this check and the record's transaction commit.
    -- The definer is needed only for this lock: a Guru has SELECT access to
    -- classes but cannot pass their admin-only UPDATE policy for row locking.
    perform 1
    from public.classes as selected_class
    where selected_class.id = new.class_id and selected_class.is_active
    for share;

    if not found then
      raise exception 'The selected class must be active.' using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;

-- Trigger functions cannot be invoked as ordinary RPCs. Keep this helper
-- inaccessible to API roles as an additional boundary around its definer.
revoke all on function private.guard_tasmi_active_class()
from public, anon, authenticated, service_role;

create trigger tasmi_records_active_class_guard
before insert or update on public.tasmi_records
for each row execute function private.guard_tasmi_active_class();

commit;
