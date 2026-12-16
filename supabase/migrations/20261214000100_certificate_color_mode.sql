-- Apply once after 20261031000100_phase_8_certificate_counter_reset.sql.
begin;
alter table public.system_settings
  add column certificate_color_mode text not null default 'rgb'
  constraint system_settings_certificate_color_mode_check check (certificate_color_mode in ('rgb', 'cmyk'));

-- Keep existing active-Admin RLS and protected counter/epoch grants unchanged.
grant update (certificate_color_mode) on public.system_settings to authenticated, service_role;

-- The existing revision trigger compares all non-counter columns via to_jsonb,
-- so changing this default invalidates stale previews without touching numbers.
comment on column public.system_settings.certificate_color_mode is
  'Default PDF colour mode. Admin may override per export. RGB for screens or generic ICC-converted CMYK for print; not a printer-specific PDF/X profile.';
commit;
