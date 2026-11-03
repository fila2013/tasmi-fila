-- Repeatable business seed. Existing administrative edits are deliberately preserved.
-- Create the default Auth admin using npm run seed:admin after this SQL.
begin;

insert into public.classes (id, name, color_code)
values
  ('10000000-0000-4000-8000-000000000001', 'Kelas 1', '#0e7b28'),
  ('10000000-0000-4000-8000-000000000002', 'Kelas 2', '#2c389a'),
  ('10000000-0000-4000-8000-000000000003', 'Kelas 3', '#b63333'),
  ('10000000-0000-4000-8000-000000000004', 'Kelas 4', '#1fa6a9'),
  ('10000000-0000-4000-8000-000000000005', 'Kelas 5', '#ff6c03'),
  ('10000000-0000-4000-8000-000000000006', 'Kelas 6', '#8815a8')
on conflict do nothing;

insert into public.system_settings (id, is_input_session_active)
values (1, false)
on conflict (id) do nothing;

commit;
