-- Let the Auth Admin API delete an unused account and its profile atomically.
-- Keep tasmi_records.teacher_id / verified_by ON DELETE RESTRICT: any history
-- aborts the entire Auth deletion, retaining both the user and its profile.
-- The application restricts this operation to Guru; use is_active = false
-- instead when historical records must remain attributed to that account.
begin;

alter table public.users_profiles
  drop constraint users_profiles_id_fkey;

alter table public.users_profiles
  add constraint users_profiles_id_fkey
  foreign key (id) references auth.users (id) on delete cascade;

commit;
