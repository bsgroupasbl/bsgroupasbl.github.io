begin;

alter table public.inventory
  add column if not exists expiry_alert_months smallint not null default 1;

do $$
begin
  if not exists (
    select 1
    from pg_catalog.pg_constraint
    where conrelid = 'public.inventory'::regclass
      and conname = 'inventory_expiry_alert_months_check'
  ) then
    alter table public.inventory
      add constraint inventory_expiry_alert_months_check
      check (expiry_alert_months between 1 and 4);
  end if;
end;
$$;

notify pgrst, 'reload schema';

commit;
