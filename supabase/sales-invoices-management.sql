begin;

alter table public.sales
  add column if not exists voided_at timestamptz,
  add column if not exists invoice_archived_at timestamptz;

create index if not exists sales_active_batch_idx
  on public.sales (sale_batch_id, batch_position)
  where voided_at is null;

create table if not exists public.sales_deletion_log (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales (id) on delete restrict,
  sale_batch_id uuid not null,
  inventory_id uuid,
  item_name text not null,
  company text not null check (company in ('print', 'cafe', 'pharma', 'tech')),
  quantity integer not null check (quantity > 0),
  unit text not null,
  unit_price numeric(12, 2) not null check (unit_price >= 0),
  total_amount numeric(14, 2) not null check (total_amount >= 0),
  invoice_number text,
  sold_at timestamptz not null,
  sold_by_name text,
  reason text not null check (char_length(btrim(reason)) between 1 and 500),
  deleted_by uuid not null,
  deleted_by_name text not null,
  deleted_at timestamptz not null,
  restored_by uuid,
  restored_by_name text,
  restored_at timestamptz,
  constraint sales_deletion_log_restoration_check check (
    (restored_at is null and restored_by is null and restored_by_name is null)
    or (restored_at is not null and restored_by is not null and restored_by_name is not null)
  )
);

create unique index if not exists sales_deletion_log_one_open_per_sale_idx
  on public.sales_deletion_log (sale_id)
  where restored_at is null;

create table if not exists public.sales_invoice_deletion_log (
  id uuid primary key default gen_random_uuid(),
  sale_batch_id uuid not null,
  company text not null check (company in ('print', 'cafe', 'pharma', 'tech')),
  invoice_number text not null,
  sold_at timestamptz not null,
  sold_by_name text,
  item_count integer not null check (item_count >= 0),
  total_amount numeric(14, 2) not null check (total_amount >= 0),
  reason text not null check (char_length(btrim(reason)) between 1 and 500),
  deleted_by uuid not null,
  deleted_by_name text not null,
  deleted_at timestamptz not null,
  restored_by uuid,
  restored_by_name text,
  restored_at timestamptz,
  constraint sales_invoice_deletion_log_restoration_check check (
    (restored_at is null and restored_by is null and restored_by_name is null)
    or (restored_at is not null and restored_by is not null and restored_by_name is not null)
  )
);

create unique index if not exists sales_invoice_deletion_log_one_open_per_batch_idx
  on public.sales_invoice_deletion_log (sale_batch_id)
  where restored_at is null;

alter table public.sales_deletion_log enable row level security;
alter table public.sales_invoice_deletion_log enable row level security;

revoke all on public.sales_deletion_log from public, anon, authenticated;
revoke all on public.sales_invoice_deletion_log from public, anon, authenticated;
grant select on public.sales_deletion_log to authenticated;
grant select on public.sales_invoice_deletion_log to authenticated;

drop policy if exists "Admins can read sales deletion history" on public.sales_deletion_log;
create policy "Admins can read sales deletion history"
on public.sales_deletion_log for select to authenticated
using ((select public.current_profile_role()) = 'admin');

drop policy if exists "Admins can read invoice deletion history" on public.sales_invoice_deletion_log;
create policy "Admins can read invoice deletion history"
on public.sales_invoice_deletion_log for select to authenticated
using ((select public.current_profile_role()) = 'admin');

revoke insert, update, delete on public.sales from public, anon, authenticated;
grant select on public.sales to authenticated;

drop policy if exists "Users can read authorized company sales" on public.sales;
create policy "Users can read authorized company sales"
on public.sales for select to authenticated
using (
  (select public.current_profile_role()) = 'admin'
  or (
    company = (select public.current_profile_company())
    and voided_at is null
    and invoice_archived_at is null
  )
);

create or replace function public.prevent_sales_hard_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception using
    errcode = '42501',
    message = 'Les ventes doivent etre archivees, pas supprimees definitivement.';
end;
$$;

revoke all on function public.prevent_sales_hard_delete() from public, anon, authenticated;
drop trigger if exists prevent_sales_hard_delete on public.sales;
create trigger prevent_sales_hard_delete
before delete on public.sales
for each row execute function public.prevent_sales_hard_delete();

create or replace function public.prevent_sales_audit_hard_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception using
    errcode = '42501',
    message = 'L historique des ventes et factures ne peut pas etre supprime.';
end;
$$;

revoke all on function public.prevent_sales_audit_hard_delete() from public, anon, authenticated;
drop trigger if exists prevent_sales_deletion_log_hard_delete on public.sales_deletion_log;
create trigger prevent_sales_deletion_log_hard_delete
before delete on public.sales_deletion_log
for each row execute function public.prevent_sales_audit_hard_delete();

drop trigger if exists prevent_invoice_deletion_log_hard_delete on public.sales_invoice_deletion_log;
create trigger prevent_invoice_deletion_log_hard_delete
before delete on public.sales_invoice_deletion_log
for each row execute function public.prevent_sales_audit_hard_delete();

create or replace function public.cancel_sale_line(p_sale_id uuid, p_reason text)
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
  v_sale public.sales%rowtype;
  v_unit text;
  v_deleted_at timestamptz := clock_timestamp();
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
    raise exception using errcode = '42501', message = 'Seul l administrateur peut annuler une vente.';
  end if;

  if p_reason is null or char_length(btrim(p_reason)) not between 1 and 500 then
    raise exception using errcode = '22023', message = 'Le motif doit contenir entre 1 et 500 caracteres.';
  end if;

  select *
  into v_sale
  from public.sales
  where id = p_sale_id
    and voided_at is null
    and invoice_archived_at is null
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Ligne de vente introuvable ou deja annulee.';
  end if;

  if v_sale.inventory_id is null then
    raise exception using errcode = 'P0002', message = 'Article de stock introuvable; la vente ne peut pas etre annulee.';
  end if;

  select unit
  into v_unit
  from public.inventory
  where id = v_sale.inventory_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Article de stock introuvable; la vente ne peut pas etre annulee.';
  end if;

  v_actor_name := nullif(
    btrim(concat_ws(' ', nullif(btrim(v_first_name), ''), nullif(btrim(v_last_name), ''))),
    ''
  );
  if v_actor_name is null then
    raise exception using errcode = '22023', message = 'Renseignez le prenom et le nom du profil avant d annuler une vente.';
  end if;

  update public.inventory
  set quantity = quantity + v_sale.quantity
  where id = v_sale.inventory_id;

  insert into public.sales_deletion_log (
    sale_id, sale_batch_id, inventory_id, item_name, company, quantity, unit,
    unit_price, total_amount, invoice_number, sold_at, sold_by_name, reason,
    deleted_by, deleted_by_name, deleted_at
  )
  values (
    v_sale.id, v_sale.sale_batch_id, v_sale.inventory_id, v_sale.item_name,
    v_sale.company, v_sale.quantity, v_unit, v_sale.unit_price, v_sale.total_amount,
    v_sale.invoice_number, v_sale.sold_at, v_sale.sold_by_name, btrim(p_reason),
    v_user_id, v_actor_name, v_deleted_at
  );

  update public.sales
  set voided_at = v_deleted_at
  where id = v_sale.id;
end;
$$;

drop function if exists public.restore_cancelled_sale(uuid);

create or replace function public.restore_cancelled_sale(p_sale_id uuid, p_company text default null)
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
  v_sale public.sales%rowtype;
  v_log_id uuid;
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
    raise exception using errcode = '42501', message = 'Seul l administrateur peut restaurer une vente.';
  end if;

  if p_company is not null and not public.company_access_allowed(p_company) then
    raise exception using errcode = '42501', message = 'Acces refuse pour cette entreprise.';
  end if;

  select *
  into v_sale
  from public.sales
  where id = p_sale_id
    and voided_at is not null
    and (p_company is null or company = p_company)
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Vente annulee introuvable.';
  end if;

  select id
  into v_log_id
  from public.sales_deletion_log
  where sale_id = p_sale_id
    and deleted_at = v_sale.voided_at
    and restored_at is null
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Historique d annulation introuvable.';
  end if;

  if v_sale.inventory_id is null then
    raise exception using errcode = 'P0002', message = 'Article de stock introuvable; la vente ne peut pas etre restauree.';
  end if;

  v_actor_name := nullif(
    btrim(concat_ws(' ', nullif(btrim(v_first_name), ''), nullif(btrim(v_last_name), ''))),
    ''
  );
  if v_actor_name is null then
    raise exception using errcode = '22023', message = 'Renseignez le prenom et le nom du profil avant de restaurer une vente.';
  end if;

  update public.inventory
  set quantity = quantity - v_sale.quantity
  where id = v_sale.inventory_id
    and quantity >= v_sale.quantity;
  get diagnostics v_updated_rows = row_count;

  if v_updated_rows <> 1 then
    raise exception using errcode = '22003', message = 'Stock insuffisant pour restaurer cette vente. Reapprovisionnez l article avant de reessayer.';
  end if;

  update public.sales
  set voided_at = null
  where id = v_sale.id
    and voided_at = v_sale.voided_at;
  get diagnostics v_updated_rows = row_count;

  if v_updated_rows <> 1 then
    raise exception using errcode = 'P0002', message = 'La vente a deja ete restauree.';
  end if;

  update public.sales_deletion_log
  set restored_by = v_user_id,
      restored_by_name = v_actor_name,
      restored_at = clock_timestamp()
  where id = v_log_id
    and restored_at is null;
  get diagnostics v_updated_rows = row_count;

  if v_updated_rows <> 1 then
    raise exception using errcode = 'P0002', message = 'La vente a deja ete restauree.';
  end if;
end;
$$;

create or replace function public.archive_sales_invoice(p_sale_batch_id uuid, p_reason text)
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
  v_company text;
  v_invoice_number text;
  v_sold_at timestamptz;
  v_sold_by_name text;
  v_company_count integer;
  v_invoice_count integer;
  v_item_count integer;
  v_total_amount numeric(14, 2);
  v_deleted_at timestamptz := clock_timestamp();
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
    raise exception using errcode = '42501', message = 'Seul l administrateur peut retirer une facture.';
  end if;

  if p_reason is null or char_length(btrim(p_reason)) not between 1 and 500 then
    raise exception using errcode = '22023', message = 'Le motif doit contenir entre 1 et 500 caracteres.';
  end if;

  perform 1
  from public.sales
  where sale_batch_id = p_sale_batch_id
    and invoice_archived_at is null
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Facture introuvable ou deja dans la corbeille.';
  end if;

  select min(company),
         min(invoice_number),
         min(sold_at),
         max(sold_by_name),
         count(distinct company),
         count(distinct invoice_number),
         count(*) filter (where voided_at is null),
         coalesce(sum(total_amount) filter (where voided_at is null), 0)
  into v_company, v_invoice_number, v_sold_at, v_sold_by_name,
       v_company_count, v_invoice_count, v_item_count, v_total_amount
  from public.sales
  where sale_batch_id = p_sale_batch_id
    and invoice_archived_at is null;

  if v_company_count <> 1 or v_invoice_count <> 1 or v_invoice_number is null then
    raise exception using errcode = '22023', message = 'Les lignes de cette vente n ont pas une facture valide unique.';
  end if;

  v_actor_name := nullif(
    btrim(concat_ws(' ', nullif(btrim(v_first_name), ''), nullif(btrim(v_last_name), ''))),
    ''
  );
  if v_actor_name is null then
    raise exception using errcode = '22023', message = 'Renseignez le prenom et le nom du profil avant de retirer une facture.';
  end if;

  insert into public.sales_invoice_deletion_log (
    sale_batch_id, company, invoice_number, sold_at, sold_by_name,
    item_count, total_amount, reason, deleted_by, deleted_by_name, deleted_at
  )
  values (
    p_sale_batch_id, v_company, v_invoice_number, v_sold_at, v_sold_by_name,
    v_item_count, v_total_amount, btrim(p_reason), v_user_id, v_actor_name, v_deleted_at
  );

  update public.sales
  set invoice_archived_at = v_deleted_at
  where sale_batch_id = p_sale_batch_id
    and invoice_archived_at is null;
  get diagnostics v_updated_rows = row_count;

  if v_updated_rows = 0 then
    raise exception using errcode = 'P0002', message = 'Facture introuvable ou deja dans la corbeille.';
  end if;
end;
$$;

drop function if exists public.restore_sales_invoice(uuid);

create or replace function public.restore_sales_invoice(p_sale_batch_id uuid, p_company text default null)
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
  v_archived_at timestamptz;
  v_log_id uuid;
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
    raise exception using errcode = '42501', message = 'Seul l administrateur peut restaurer une facture.';
  end if;

  if p_company is not null and not public.company_access_allowed(p_company) then
    raise exception using errcode = '42501', message = 'Acces refuse pour cette entreprise.';
  end if;

  perform 1
  from public.sales
  where sale_batch_id = p_sale_batch_id
    and invoice_archived_at is not null
    and (p_company is null or company = p_company)
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Facture introuvable dans la corbeille.';
  end if;

  select min(invoice_archived_at)
  into v_archived_at
  from public.sales
  where sale_batch_id = p_sale_batch_id
    and invoice_archived_at is not null;

  select id
  into v_log_id
  from public.sales_invoice_deletion_log
  where sale_batch_id = p_sale_batch_id
    and deleted_at = v_archived_at
    and restored_at is null
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Historique de retrait de la facture introuvable.';
  end if;

  v_actor_name := nullif(
    btrim(concat_ws(' ', nullif(btrim(v_first_name), ''), nullif(btrim(v_last_name), ''))),
    ''
  );
  if v_actor_name is null then
    raise exception using errcode = '22023', message = 'Renseignez le prenom et le nom du profil avant de restaurer une facture.';
  end if;

  update public.sales
  set invoice_archived_at = null
  where sale_batch_id = p_sale_batch_id
    and invoice_archived_at = v_archived_at;
  get diagnostics v_updated_rows = row_count;

  if v_updated_rows = 0 then
    raise exception using errcode = 'P0002', message = 'La facture a deja ete restauree.';
  end if;

  update public.sales_invoice_deletion_log
  set restored_by = v_user_id,
      restored_by_name = v_actor_name,
      restored_at = clock_timestamp()
  where id = v_log_id
    and restored_at is null;
  get diagnostics v_updated_rows = row_count;

  if v_updated_rows <> 1 then
    raise exception using errcode = 'P0002', message = 'La facture a deja ete restauree.';
  end if;
end;
$$;

create or replace function public.get_invoice_management()
returns table (
  sale_batch_id uuid,
  invoice_number text,
  company text,
  sold_at timestamptz,
  sold_by_name text,
  total_amount numeric,
  active_item_count bigint,
  cancelled_item_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_role text;
  v_company text;
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Connexion requise.';
  end if;

  select p.role, p.company
  into v_role, v_company
  from public.profiles as p
  where p.user_id = v_user_id;

  if v_role is null or v_role not in ('admin', 'manager', 'viewer') then
    raise exception using errcode = '42501', message = 'Acces refuse.';
  end if;

  return query
  select s.sale_batch_id,
         min(s.invoice_number),
         min(s.company),
         min(s.sold_at),
         max(s.sold_by_name),
         coalesce(sum(s.total_amount) filter (where s.voided_at is null), 0),
         count(*) filter (where s.voided_at is null),
         count(*) filter (where s.voided_at is not null)
  from public.sales as s
  where s.invoice_number is not null
    and s.invoice_archived_at is null
    and (v_role = 'admin' or s.company = v_company)
  group by s.sale_batch_id
  order by min(s.sold_at) desc, min(s.company), s.sale_batch_id;
end;
$$;

create or replace function public.prepare_invoice_number_for_print(p_sale_batch_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_role text;
  v_profile_company text;
  v_company text;
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Connexion requise.';
  end if;

  select role, company
  into v_role, v_profile_company
  from public.profiles
  where user_id = v_user_id;

  if v_role is null or v_role not in ('admin', 'manager', 'viewer') then
    raise exception using errcode = '42501', message = 'Acces refuse.';
  end if;

  select company
  into v_company
  from public.sales
  where sale_batch_id = p_sale_batch_id
  order by batch_position, id
  limit 1
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Facture introuvable ou indisponible.';
  end if;

  if not exists (
    select 1
    from public.sales
    where sale_batch_id = p_sale_batch_id
      and voided_at is null
      and invoice_archived_at is null
  ) then
    raise exception using errcode = 'P0002', message = 'Facture introuvable ou indisponible.';
  end if;

  if v_role <> 'admin' and v_company <> v_profile_company then
    raise exception using errcode = '42501', message = 'Acces refuse pour cette entreprise.';
  end if;

  return public.get_or_assign_invoice_number(p_sale_batch_id);
end;
$$;

drop function if exists public.get_all_trash();

create or replace function public.get_all_trash(p_company text default null)
returns table (
  source text,
  company text,
  item_id uuid,
  title text,
  reference text,
  quantity integer,
  unit text,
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

  if p_company is null or not public.company_access_allowed(p_company) then
    raise exception using errcode = '42501', message = 'Acces refuse pour cette entreprise.';
  end if;

  return query
  select items.source, items.company, items.item_id, items.title, items.reference,
         items.quantity, items.unit, items.reason, items.deleted_by_name, items.deleted_at
  from (
    select 'stock'::text as source,
           l.company,
           l.inventory_id as item_id,
           l.item_name as title,
           nullif(concat_ws(' / ', nullif(l.sku, ''), nullif(l.batch, '')), '') as reference,
           l.quantity,
           l.unit,
           l.reason,
           l.deleted_by_name,
           l.deleted_at
    from public.inventory_deletion_log as l
    join public.inventory as i
      on i.id = l.inventory_id
     and i.deleted_at = l.deleted_at
    where l.restored_at is null

    union all

    select 'sale'::text,
           l.company,
           l.sale_id,
           l.item_name,
           l.invoice_number,
           l.quantity,
           l.unit,
           l.reason,
           l.deleted_by_name,
           l.deleted_at
    from public.sales_deletion_log as l
    join public.sales as s
      on s.id = l.sale_id
     and s.voided_at = l.deleted_at
    where l.restored_at is null

    union all

    select 'invoice'::text,
           l.company,
           l.sale_batch_id,
           'Facture N° ' || l.invoice_number,
           l.invoice_number,
           null::integer,
           null::text,
           l.reason,
           l.deleted_by_name,
           l.deleted_at
    from public.sales_invoice_deletion_log as l
    where l.restored_at is null
      and exists (
        select 1
        from public.sales as s
        where s.sale_batch_id = l.sale_batch_id
          and s.invoice_archived_at = l.deleted_at
      )
  ) as items
  where items.company = p_company
  order by case items.source when 'stock' then 1 when 'sale' then 2 else 3 end,
           items.deleted_at desc;
end;
$$;

revoke all on function public.cancel_sale_line(uuid, text) from public, anon;
revoke all on function public.restore_cancelled_sale(uuid, text) from public, anon;
revoke all on function public.archive_sales_invoice(uuid, text) from public, anon;
revoke all on function public.restore_sales_invoice(uuid, text) from public, anon;
revoke all on function public.get_invoice_management() from public, anon;
revoke all on function public.prepare_invoice_number_for_print(uuid) from public, anon;
revoke all on function public.get_all_trash(text) from public, anon;
revoke all on function public.get_or_assign_invoice_number(uuid) from public, anon, authenticated;

grant execute on function public.cancel_sale_line(uuid, text) to authenticated;
grant execute on function public.restore_cancelled_sale(uuid, text) to authenticated;
grant execute on function public.archive_sales_invoice(uuid, text) to authenticated;
grant execute on function public.restore_sales_invoice(uuid, text) to authenticated;
grant execute on function public.get_invoice_management() to authenticated;
grant execute on function public.prepare_invoice_number_for_print(uuid) to authenticated;
grant execute on function public.get_all_trash(text) to authenticated;

notify pgrst, 'reload schema';

commit;
