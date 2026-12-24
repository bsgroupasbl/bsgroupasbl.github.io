begin;

alter table public.inventory
  add column if not exists expiry_alert_months smallint not null default 1,
  add column if not exists deleted_at timestamptz;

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

create table if not exists public.inventory_deletion_log (
  id uuid primary key default gen_random_uuid(),
  inventory_id uuid not null references public.inventory (id) on delete restrict,
  item_name text not null,
  sku text not null default '',
  company text not null check (company in ('print', 'cafe', 'pharma', 'tech')),
  quantity integer not null check (quantity >= 0),
  unit text not null,
  unit_price numeric(12, 2) not null check (unit_price >= 0),
  threshold integer not null check (threshold >= 0),
  batch text not null default '',
  expiry date,
  reason text not null check (char_length(btrim(reason)) between 1 and 500),
  deleted_by uuid not null,
  deleted_by_name text not null,
  deleted_at timestamptz not null,
  restored_by uuid,
  restored_by_name text,
  restored_at timestamptz,
  constraint inventory_deletion_log_restoration_check check (
    (restored_at is null and restored_by is null and restored_by_name is null)
    or (restored_at is not null and restored_by is not null and restored_by_name is not null)
  )
);

alter table public.inventory_deletion_log enable row level security;

create index if not exists inventory_trash_deleted_at_idx
  on public.inventory (deleted_at desc)
  where deleted_at is not null;

create unique index if not exists inventory_deletion_log_one_open_per_item_idx
  on public.inventory_deletion_log (inventory_id)
  where restored_at is null;

revoke all on public.inventory from public, anon, authenticated;
grant select on public.inventory to authenticated;
grant insert (company, name, sku, quantity, unit, unit_price, price_currency, threshold, batch, expiry, expiry_alert_months, sous_compagnie_id)
  on public.inventory to authenticated;
grant update (name, sku, quantity, unit, unit_price, price_currency, threshold, batch, expiry, expiry_alert_months, sous_compagnie_id)
  on public.inventory to authenticated;

drop policy if exists "Users can read their company inventory" on public.inventory;
create policy "Users can read their company inventory"
on public.inventory for select to authenticated
using (
  (select public.current_profile_role()) = 'admin'
  or (
    company = (select public.current_profile_company())
    and deleted_at is null
  )
);

drop policy if exists "Managers can add company inventory" on public.inventory;
create policy "Managers can add company inventory"
on public.inventory for insert to authenticated
with check (
  deleted_at is null
  and (
    (select public.current_profile_role()) = 'admin'
    or (
      (select public.current_profile_role()) = 'manager'
      and company = (select public.current_profile_company())
    )
  )
);

drop policy if exists "Managers can update company inventory" on public.inventory;
create policy "Managers can update company inventory"
on public.inventory for update to authenticated
using (
  deleted_at is null
  and (
    (select public.current_profile_role()) = 'admin'
    or (
      (select public.current_profile_role()) = 'manager'
      and company = (select public.current_profile_company())
    )
  )
)
with check (
  deleted_at is null
  and (
    (select public.current_profile_role()) = 'admin'
    or (
      (select public.current_profile_role()) = 'manager'
      and company = (select public.current_profile_company())
    )
  )
);

drop policy if exists "Managers can delete company inventory" on public.inventory;

revoke all on public.inventory_deletion_log from public, anon, authenticated;
grant select on public.inventory_deletion_log to authenticated;

drop policy if exists "Admins can read inventory deletion history" on public.inventory_deletion_log;
create policy "Admins can read inventory deletion history"
on public.inventory_deletion_log for select to authenticated
using ((select public.current_profile_role()) = 'admin');

create or replace function public.prevent_inventory_hard_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception using
    errcode = '42501',
    message = 'Les articles doivent etre archives dans la corbeille, pas supprimes definitivement.';
end;
$$;

revoke all on function public.prevent_inventory_hard_delete() from public, anon, authenticated;
drop trigger if exists prevent_inventory_hard_delete on public.inventory;
create trigger prevent_inventory_hard_delete
before delete on public.inventory
for each row execute function public.prevent_inventory_hard_delete();

create or replace function public.prevent_inventory_deletion_log_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception using
    errcode = '42501',
    message = 'L historique de la corbeille ne peut pas etre supprime.';
end;
$$;

revoke all on function public.prevent_inventory_deletion_log_delete() from public, anon, authenticated;
drop trigger if exists prevent_inventory_deletion_log_delete on public.inventory_deletion_log;
create trigger prevent_inventory_deletion_log_delete
before delete on public.inventory_deletion_log
for each row execute function public.prevent_inventory_deletion_log_delete();

create or replace function public.soft_delete_inventory_item(p_inventory_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_role text;
  v_company text;
  v_first_name text;
  v_last_name text;
  v_actor_name text;
  v_item public.inventory%rowtype;
  v_deleted_at timestamptz := clock_timestamp();
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Connexion requise.';
  end if;

  select role, company, first_name, last_name
  into v_role, v_company, v_first_name, v_last_name
  from public.profiles
  where user_id = v_user_id;

  if v_role is null or v_role not in ('admin', 'manager') then
    raise exception using errcode = '42501', message = 'Vous n avez pas le droit de supprimer cet article.';
  end if;

  if p_reason is null or char_length(btrim(p_reason)) not between 1 and 500 then
    raise exception using errcode = '22023', message = 'Le motif doit contenir entre 1 et 500 caracteres.';
  end if;

  select *
  into v_item
  from public.inventory
  where id = p_inventory_id
    and deleted_at is null
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Article introuvable ou deja dans la corbeille.';
  end if;

  if v_role <> 'admin' and v_item.company <> v_company then
    raise exception using errcode = '42501', message = 'Acces refuse pour cette entreprise.';
  end if;

  v_actor_name := nullif(
    btrim(concat_ws(' ', nullif(btrim(v_first_name), ''), nullif(btrim(v_last_name), ''))),
    ''
  );
  if v_actor_name is null then
    raise exception using errcode = '22023', message = 'Renseignez le prenom et le nom du profil avant de supprimer un article.';
  end if;

  insert into public.inventory_deletion_log (
    inventory_id, item_name, sku, company, quantity, unit, unit_price, threshold,
    batch, expiry, reason, deleted_by, deleted_by_name, deleted_at
  )
  values (
    v_item.id, v_item.name, v_item.sku, v_item.company, v_item.quantity, v_item.unit,
    v_item.unit_price, v_item.threshold, v_item.batch, v_item.expiry, btrim(p_reason),
    v_user_id, v_actor_name, v_deleted_at
  );

  update public.inventory
  set deleted_at = v_deleted_at
  where id = v_item.id;
end;
$$;

create or replace function public.get_inventory_trash()
returns table (
  inventory_id uuid,
  item_name text,
  sku text,
  company text,
  quantity integer,
  unit text,
  unit_price numeric,
  batch text,
  expiry date,
  reason text,
  deleted_by_name text,
  deleted_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception using errcode = '42501', message = 'Connexion requise.';
  end if;

  if (select public.current_profile_role()) is distinct from 'admin' then
    raise exception using errcode = '42501', message = 'Seul l administrateur peut consulter la corbeille.';
  end if;

  return query
  select i.id, l.item_name, l.sku, l.company, l.quantity, l.unit, l.unit_price,
         l.batch, l.expiry, l.reason, l.deleted_by_name, l.deleted_at
  from public.inventory as i
  join public.inventory_deletion_log as l
    on l.inventory_id = i.id
   and l.deleted_at = i.deleted_at
  where i.deleted_at is not null
    and l.restored_at is null
  order by l.deleted_at desc;
end;
$$;

drop function if exists public.restore_inventory_item(uuid);

create or replace function public.restore_inventory_item(p_inventory_id uuid, p_company text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_first_name text;
  v_last_name text;
  v_actor_name text;
  v_log_id uuid;
  v_deleted_at timestamptz;
  v_updated_rows integer;
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Connexion requise.';
  end if;

  select first_name, last_name
  into v_first_name, v_last_name
  from public.profiles
  where user_id = v_user_id
    and role = 'admin';

  if not found then
    raise exception using errcode = '42501', message = 'Seul l administrateur peut restaurer un article.';
  end if;

  if p_company is not null and not public.company_access_allowed(p_company) then
    raise exception using errcode = '42501', message = 'Acces refuse pour cette entreprise.';
  end if;

  select deleted_at
  into v_deleted_at
  from public.inventory
  where id = p_inventory_id
    and deleted_at is not null
    and (p_company is null or company = p_company)
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Article introuvable dans la corbeille.';
  end if;

  select id
  into v_log_id
  from public.inventory_deletion_log
  where inventory_id = p_inventory_id
    and deleted_at = v_deleted_at
    and restored_at is null
  order by deleted_at desc
  limit 1
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Historique de suppression introuvable.';
  end if;

  v_actor_name := nullif(
    btrim(concat_ws(' ', nullif(btrim(v_first_name), ''), nullif(btrim(v_last_name), ''))),
    ''
  );
  if v_actor_name is null then
    raise exception using errcode = '22023', message = 'Renseignez le prenom et le nom du profil avant de restaurer un article.';
  end if;

  update public.inventory_deletion_log
  set restored_by = v_user_id,
      restored_by_name = v_actor_name,
      restored_at = clock_timestamp()
  where id = v_log_id
    and restored_at is null;
  get diagnostics v_updated_rows = row_count;

  if v_updated_rows <> 1 then
    raise exception using errcode = 'P0002', message = 'L article a deja ete restaure.';
  end if;

  update public.inventory
  set deleted_at = null
  where id = p_inventory_id
    and deleted_at = v_deleted_at;
  get diagnostics v_updated_rows = row_count;

  if v_updated_rows <> 1 then
    raise exception using errcode = 'P0002', message = 'L article a deja ete restaure.';
  end if;
end;
$$;

revoke all on function public.soft_delete_inventory_item(uuid, text) from public, anon;
revoke all on function public.get_inventory_trash() from public, anon;
revoke all on function public.restore_inventory_item(uuid, text) from public, anon;
grant execute on function public.soft_delete_inventory_item(uuid, text) to authenticated;
grant execute on function public.get_inventory_trash() to authenticated;
grant execute on function public.restore_inventory_item(uuid, text) to authenticated;

notify pgrst, 'reload schema';

commit;
