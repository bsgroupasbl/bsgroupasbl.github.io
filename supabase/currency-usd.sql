begin;

alter table public.inventory
  add column if not exists price_currency text not null default 'CDF'
  check (price_currency in ('CDF', 'USD'));

grant insert (price_currency) on public.inventory to authenticated;
grant update (price_currency) on public.inventory to authenticated;

alter table public.sales
  add column if not exists currency text not null default 'CDF'
  check (currency in ('CDF', 'USD'));

alter table public.sales_deletion_log
  add column if not exists currency text not null default 'CDF'
  check (currency in ('CDF', 'USD'));

alter table public.sales_invoice_deletion_log
  add column if not exists currency text not null default 'CDF'
  check (currency in ('CDF', 'USD'));

drop function if exists public.record_sale(uuid, integer, numeric);
drop function if exists public.record_sale(uuid, integer, numeric, text);

create or replace function public.record_sale(
  p_inventory_id uuid,
  p_quantity integer,
  p_unit_price numeric,
  p_currency text default 'CDF'
)
returns public.sales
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
  v_currency text := upper(coalesce(nullif(btrim(p_currency), ''), 'CDF'));
  v_item public.inventory%rowtype;
  v_sale public.sales%rowtype;
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Connexion requise.';
  end if;

  select role, company, first_name, last_name
  into v_role, v_company, v_first_name, v_last_name
  from public.profiles
  where user_id = v_user_id;

  if not found or v_role not in ('admin', 'manager', 'viewer') then
    raise exception using errcode = '42501', message = 'Vente non autorisee.';
  end if;

  if p_quantity is null or p_quantity <= 0 then
    raise exception using errcode = '22023', message = 'La quantite doit etre superieure a zero.';
  end if;

  if p_unit_price is null or p_unit_price < 0 then
    raise exception using errcode = '22023', message = 'Le prix unitaire doit etre positif ou nul.';
  end if;

  if v_currency not in ('CDF', 'USD') then
    raise exception using errcode = '22023', message = 'Devise invalide. Utilisez CDF ou USD.';
  end if;

  select * into v_item
  from public.inventory
  where id = p_inventory_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Article introuvable.';
  end if;

  if v_role <> 'admin' and v_item.company <> v_company then
    raise exception using errcode = '42501', message = 'Acces refuse pour cette entreprise.';
  end if;

  if v_item.quantity < p_quantity then
    raise exception using errcode = '22003', message = 'Stock insuffisant.';
  end if;

  update public.inventory
  set quantity = quantity - p_quantity
  where id = v_item.id;

  insert into public.sales (
    company, inventory_id, item_name, quantity, unit_price, currency, sold_by, sold_by_name
  ) values (
    v_item.company, v_item.id, v_item.name, p_quantity, p_unit_price, v_currency, v_user_id,
    nullif(concat_ws(' ', nullif(btrim(v_first_name), ''), nullif(btrim(v_last_name), '')), '')
  ) returning * into v_sale;

  return v_sale;
end;
$$;

revoke all on function public.record_sale(uuid, integer, numeric, text) from public, anon;
grant execute on function public.record_sale(uuid, integer, numeric, text) to authenticated;

create or replace function public.record_sales(p_items jsonb)
returns setof public.sales
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_sale public.sales%rowtype;
  v_batch_id uuid := gen_random_uuid();
  v_position integer := 0;
  v_company text;
  v_currency text;
  v_invoice_number text;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception using errcode = '22023', message = 'Les produits de la vente doivent être une liste.';
  end if;

  if jsonb_array_length(p_items) = 0 then
    raise exception using errcode = '22023', message = 'Ajoutez au moins un produit à la vente.';
  end if;

  perform pg_catalog.set_config('app.recording_sales_batch', 'on', true);

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    select * into v_sale
    from public.record_sale(
      (v_item ->> 'inventory_id')::uuid,
      (v_item ->> 'quantity')::integer,
      (v_item ->> 'unit_price')::numeric,
      coalesce(nullif(btrim(v_item ->> 'currency'), ''), 'CDF')
    );

    if v_position = 0 then
      v_company := v_sale.company;
      v_currency := v_sale.currency;
      v_invoice_number := public.next_company_invoice_number(v_company, v_sale.sold_at);
    elsif v_sale.company <> v_company then
      raise exception using errcode = '22023', message = 'Une facture ne peut pas regrouper plusieurs entreprises.';
    elsif v_sale.currency <> v_currency then
      raise exception using errcode = '22023', message = 'Une facture ne peut pas regrouper plusieurs devises.';
    end if;

    v_position := v_position + 1;
    update public.sales
    set sale_batch_id = v_batch_id,
        batch_position = v_position,
        invoice_number = v_invoice_number
    where id = v_sale.id
    returning * into v_sale;
    return next v_sale;
  end loop;

  perform pg_catalog.set_config('app.recording_sales_batch', 'off', true);
end;
$$;

revoke all on function public.record_sales(jsonb) from public, anon;
grant execute on function public.record_sales(jsonb) to authenticated;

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
    unit_price, total_amount, currency, invoice_number, sold_at, sold_by_name, reason,
    deleted_by, deleted_by_name, deleted_at
  )
  values (
    v_sale.id, v_sale.sale_batch_id, v_sale.inventory_id, v_sale.item_name,
    v_sale.company, v_sale.quantity, v_unit, v_sale.unit_price, v_sale.total_amount,
    v_sale.currency, v_sale.invoice_number, v_sale.sold_at, v_sale.sold_by_name, btrim(p_reason),
    v_user_id, v_actor_name, v_deleted_at
  );

  update public.sales
  set voided_at = v_deleted_at
  where id = v_sale.id;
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
  v_currency text;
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
         min(currency),
         min(invoice_number),
         min(sold_at),
         max(sold_by_name),
         count(distinct company),
         count(distinct invoice_number),
         count(*) filter (where voided_at is null),
         coalesce(sum(total_amount) filter (where voided_at is null), 0)
  into v_company, v_currency, v_invoice_number, v_sold_at, v_sold_by_name,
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
    sale_batch_id, company, currency, invoice_number, sold_at, sold_by_name,
    item_count, total_amount, reason, deleted_by, deleted_by_name, deleted_at
  )
  values (
    p_sale_batch_id, v_company, coalesce(v_currency, 'CDF'), v_invoice_number, v_sold_at, v_sold_by_name,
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

drop function if exists public.get_invoice_management();

create or replace function public.get_invoice_management()
returns table (
  sale_batch_id uuid,
  invoice_number text,
  company text,
  currency text,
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
         coalesce(min(s.currency), 'CDF'),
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

revoke all on function public.cancel_sale_line(uuid, text) from public, anon;
revoke all on function public.archive_sales_invoice(uuid, text) from public, anon;
revoke all on function public.get_invoice_management() from public, anon;

grant execute on function public.cancel_sale_line(uuid, text) to authenticated;
grant execute on function public.archive_sales_invoice(uuid, text) to authenticated;
grant execute on function public.get_invoice_management() to authenticated;

notify pgrst, 'reload schema';

commit;
