begin;

create or replace function public.current_profile_sous_compagnie_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select sous_compagnie_id from public.profiles where user_id = (select auth.uid());
$$;

revoke all on function public.current_profile_sous_compagnie_id() from public, anon;
grant execute on function public.current_profile_sous_compagnie_id() to authenticated;

do $$
declare
  sc record;
  v_existing_key text;
  v_base text;
  v_key text;
  v_suffix integer;
begin
  for sc in
    select id, nom, compagnie_mere, categorie
    from public.sous_compagnies
    order by created_at, nom
  loop
    select company_key
    into v_existing_key
    from public.companies
    where sous_compagnie_id = sc.id
    order by actif desc, created_at, company_key
    limit 1;

    if v_existing_key is not null then
      update public.companies
      set nom = sc.nom,
          compagnie_mere = sc.compagnie_mere,
          categorie = sc.categorie,
          pharma = sc.nom ilike '%pharma%'
            or coalesce(sc.categorie, '') ilike '%sant%'
      where company_key = v_existing_key;
      continue;
    end if;

    v_base := left(coalesce(nullif(public.company_key_from_name(sc.nom), ''), 'company'), 70);
    v_key := v_base;
    v_suffix := 2;

    while exists (
      select 1 from public.companies where company_key = v_key
    ) loop
      v_key := left(v_base, greatest(1, 70 - length(v_suffix::text) - 1)) || '-' || v_suffix::text;
      v_suffix := v_suffix + 1;
    end loop;

    insert into public.companies (
      company_key, nom, compagnie_mere, categorie, actif, invoice_description, pharma, sous_compagnie_id
    ) values (
      v_key, sc.nom, sc.compagnie_mere, sc.categorie, true,
      'VENTE DE PRODUITS ET SERVICES',
      sc.nom ilike '%pharma%' or coalesce(sc.categorie, '') ilike '%sant%',
      sc.id
    );
  end loop;
end $$;

insert into public.companies (company_key, nom, compagnie_mere, actif, invoice_description, pharma)
select
  v.company,
  v.company,
  coalesce((
    select sc.compagnie_mere
    from public.sous_compagnies sc
    where public.company_key_from_name(v.company) = public.company_key_from_name(sc.nom)
    limit 1
  ), 'BS GROUP'),
  true,
  'VENTE DE PRODUITS ET SERVICES',
  false
from (
  select company from public.profiles where company is not null
  union
  select company from public.inventory where company is not null
  union
  select company from public.sales where company is not null
) as v(company)
where not exists (
  select 1 from public.companies c where c.company_key = v.company
)
and btrim(v.company) <> ''
and v.company <> 'team'
group by v.company;

update public.inventory i
set company = c.company_key,
    sous_compagnie_id = c.sous_compagnie_id
from public.companies c
where i.sous_compagnie_id = c.sous_compagnie_id
  and i.sous_compagnie_id is not null
  and (i.company is distinct from c.company_key
       or i.sous_compagnie_id is distinct from c.sous_compagnie_id);

update public.sales s
set company = coalesce(i.company, s.company),
    sous_compagnie_id = coalesce(s.sous_compagnie_id, i.sous_compagnie_id)
from public.inventory i
where s.inventory_id = i.id
  and (s.company is distinct from coalesce(i.company, s.company)
       or s.sous_compagnie_id is distinct from coalesce(s.sous_compagnie_id, i.sous_compagnie_id));

update public.sales s
set company = c.company_key,
    sous_compagnie_id = c.sous_compagnie_id
from public.companies c
where s.sous_compagnie_id = c.sous_compagnie_id
  and s.sous_compagnie_id is not null
  and s.company is distinct from c.company_key;

update public.credit_sales cs
set company = batch.company
from (
  select sale_batch_id, min(company) as company
  from public.sales
  where sale_batch_id is not null
  group by sale_batch_id
) as batch
where cs.sale_batch_id = batch.sale_batch_id
  and cs.company is distinct from batch.company;

update public.credit_sales cs
set company = c.company_key
from public.companies c
where cs.company = 'team'
  and c.company_key = (
    select c2.company_key
    from public.companies c2
    where c2.compagnie_mere = 'BS TEAM' and c2.actif
    order by c2.created_at desc, c2.company_key
    limit 1
  )
  and c.company_key is not null;

update public.profiles p
set company = c.company_key,
    sous_compagnie_id = c.sous_compagnie_id
from public.companies c
where p.sous_compagnie_id = c.sous_compagnie_id
  and p.sous_compagnie_id is not null
  and p.role <> 'admin'
  and p.company is distinct from c.company_key;

update public.profiles p
set sous_compagnie_id = c.sous_compagnie_id
from public.companies c
where p.company = c.company_key
  and p.role <> 'admin'
  and p.sous_compagnie_id is distinct from c.sous_compagnie_id;

update public.inventory_deletion_log l
set company = i.company
from public.inventory i
where l.inventory_id = i.id
  and l.company is distinct from i.company;

update public.sales_deletion_log l
set company = s.company
from public.sales s
where l.sale_id = s.id
  and l.company is distinct from s.company;

update public.sales_invoice_deletion_log l
set company = batch.company
from (
  select sale_batch_id, min(company) as company
  from public.sales
  where sale_batch_id is not null
  group by sale_batch_id
) as batch
where l.sale_batch_id = batch.sale_batch_id
  and l.company is distinct from batch.company;

create or replace function public.company_access_allowed(p_company text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(p_company, '') <> ''
    and exists (
      select 1
      from public.companies c
      where c.company_key = p_company
        and c.actif = true
    );
$$;

create or replace function public.current_company_access_allowed()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select public.current_profile_role()) = 'admin'
    or public.company_access_allowed((select public.current_profile_company()));
$$;

revoke all on function public.company_access_allowed(text) from public, anon;
revoke all on function public.current_company_access_allowed() from public, anon;
grant execute on function public.company_access_allowed(text) to authenticated;
grant execute on function public.current_company_access_allowed() to authenticated;

create or replace function public.sync_user_permission_defaults()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.user_permissions (user_id, role, permission_key, allowed)
  select
    new.user_id,
    new.role,
    k.permission_key,
    public.default_permission_for_role(new.role, k.permission_key)
  from (
    values
      ('edit_stock'::text),
      ('create_sale'::text),
      ('credit_sales'::text),
      ('view_inventory'::text),
      ('view_sales'::text),
      ('print_invoice'::text),
      ('restock'::text),
      ('manage_users'::text),
      ('manage_companies'::text),
      ('manage_finance'::text),
      ('manage_trash'::text),
      ('manage_invoices'::text),
      ('switch_company'::text),
      ('delete_sale'::text),
      ('delete_invoice'::text),
      ('restore_sale'::text),
      ('restore_invoice'::text)
  ) as k(permission_key)
  on conflict (user_id, permission_key) do nothing;

  return new;
end;
$$;

revoke all on function public.sync_user_permission_defaults() from public;

drop trigger if exists sync_user_permission_defaults on public.profiles;
create trigger sync_user_permission_defaults
after insert on public.profiles
for each row execute function public.sync_user_permission_defaults();

alter table public.inventory enable row level security;
alter table public.sales enable row level security;
alter table public.sous_compagnies enable row level security;

drop policy if exists "Users can read their company inventory" on public.inventory;
create policy "Users can read their company inventory"
on public.inventory for select to authenticated
using (
  (select public.current_company_access_allowed())
  and (select public.current_user_has_permission('view_inventory'))
  and deleted_at is null
  and (
    (select public.current_profile_role()) = 'admin'
    or company = (select public.current_profile_company())
  )
);

drop policy if exists "Managers can add company inventory" on public.inventory;
create policy "Managers can add company inventory"
on public.inventory for insert to authenticated
with check (
  (select public.current_company_access_allowed())
  and deleted_at is null
  and (select public.current_user_has_permission('edit_stock'))
  and (
    (select public.current_profile_role()) = 'admin'
    or company = (select public.current_profile_company())
  )
);

drop policy if exists "Managers can update company inventory" on public.inventory;
create policy "Managers can update company inventory"
on public.inventory for update to authenticated
using (
  (select public.current_company_access_allowed())
  and deleted_at is null
  and (select public.current_user_has_permission('edit_stock'))
  and (
    (select public.current_profile_role()) = 'admin'
    or company = (select public.current_profile_company())
  )
)
with check (
  (select public.current_company_access_allowed())
  and deleted_at is null
  and (select public.current_user_has_permission('edit_stock'))
  and (
    (select public.current_profile_role()) = 'admin'
    or company = (select public.current_profile_company())
  )
);

drop policy if exists "Users can read authorized company sales" on public.sales;
create policy "Users can read authorized company sales"
on public.sales for select to authenticated
using (
  (select public.current_company_access_allowed())
  and (select public.current_user_has_permission('view_sales'))
  and voided_at is null
  and invoice_archived_at is null
  and (
    (select public.current_profile_role()) = 'admin'
    or company = (select public.current_profile_company())
  )
);

drop policy if exists "Anyone can read sous_compagnies" on public.sous_compagnies;
create policy "Anyone can read sous_compagnies"
on public.sous_compagnies for select to authenticated
using ((select public.current_company_access_allowed()));

create or replace function public.add_inventory_stock(p_inventory_id uuid, p_quantity integer)
returns public.inventory
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_role text;
  v_company text;
  v_item public.inventory%rowtype;
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Connexion requise.';
  end if;

  select role, company into v_role, v_company
  from public.profiles
  where user_id = v_user_id;

  if not found or not public.current_user_has_permission('edit_stock') then
    raise exception using errcode = '42501', message = 'Modification du stock non autorisee.';
  end if;

  if not public.current_company_access_allowed() then
    raise exception using errcode = '42501', message = 'Entreprise desactivee.';
  end if;

  if p_quantity is null or p_quantity <= 0 then
    raise exception using errcode = '22023', message = 'La quantite entree doit etre superieure a zero.';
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

  update public.inventory
  set quantity = quantity + p_quantity
  where id = v_item.id
  returning * into v_item;

  return v_item;
end;
$$;

revoke all on function public.add_inventory_stock(uuid, integer) from public, anon;
grant execute on function public.add_inventory_stock(uuid, integer) to authenticated;

create or replace function public.next_company_invoice_number(p_company text, p_sold_at timestamptz)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_local_sold_at timestamp without time zone;
  v_year integer;
  v_month integer;
  v_sequence bigint;
begin
  if p_company is null or btrim(p_company) = '' or p_sold_at is null then
    raise exception using errcode = '22023', message = 'Entreprise ou date de facture invalide.';
  end if;

  if not public.company_access_allowed(p_company) then
    raise exception using errcode = '22023', message = 'Entreprise ou date de facture invalide.';
  end if;

  v_local_sold_at := p_sold_at at time zone 'Africa/Lubumbashi';
  v_year := extract(year from v_local_sold_at)::integer;
  v_month := extract(month from v_local_sold_at)::integer;

  insert into public.sales_invoice_counters as counter (
    company, period_year, period_month, last_number
  ) values (
    p_company, v_year, v_month, 1
  )
  on conflict (company, period_year, period_month)
  do update set last_number = counter.last_number + 1
  returning last_number into v_sequence;

  return (case
    when v_sequence < 1000 then lpad(v_sequence::text, 3, '0')
    else v_sequence::text
  end)
    || '/' || lpad(v_month::text, 2, '0')
    || '/' || right(v_year::text, 2);
end;
$$;

revoke all on function public.next_company_invoice_number(text, timestamptz) from public, anon, authenticated;
grant execute on function public.next_company_invoice_number(text, timestamptz) to authenticated;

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

  if not found or not public.current_user_has_permission('create_sale') then
    raise exception using errcode = '42501', message = 'Vente non autorisee.';
  end if;

  if not public.current_company_access_allowed() then
    raise exception using errcode = '42501', message = 'Entreprise desactivee.';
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

  if not public.company_access_allowed(v_item.company) then
    raise exception using errcode = '42501', message = 'Entreprise desactivee.';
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
    company, sous_compagnie_id, inventory_id, item_name, quantity, unit_price, currency, sold_by, sold_by_name
  ) values (
    v_item.company, v_item.sous_compagnie_id, v_item.id, v_item.name, p_quantity, p_unit_price, v_currency, v_user_id,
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
  if not public.current_user_has_permission('create_sale') then
    raise exception using errcode = '42501', message = 'Vente non autorisee.';
  end if;

  if not public.current_company_access_allowed() then
    raise exception using errcode = '42501', message = 'Entreprise desactivee.';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception using errcode = '22023', message = 'Les produits de la vente doivent etre une liste.';
  end if;

  if jsonb_array_length(p_items) = 0 then
    raise exception using errcode = '22023', message = 'Ajoutez au moins un produit a la vente.';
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

  if not public.current_company_access_allowed() then
    raise exception using errcode = '42501', message = 'Entreprise desactivee.';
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

revoke all on function public.soft_delete_inventory_item(uuid, text) from public, anon;
grant execute on function public.soft_delete_inventory_item(uuid, text) to authenticated;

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

  if not public.current_company_access_allowed() then
    raise exception using errcode = '42501', message = 'Entreprise desactivee.';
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

revoke all on function public.get_invoice_management() from public, anon;
grant execute on function public.get_invoice_management() to authenticated;

create or replace function public.get_or_assign_invoice_number(p_sale_batch_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_role text;
  v_profile_company text;
  v_company text;
  v_sold_at timestamptz;
  v_invoice_number text;
  v_distinct_invoice_numbers integer;
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Connexion requise.';
  end if;

  select p.role, p.company
  into v_role, v_profile_company
  from public.profiles p
  where p.user_id = v_user_id;

  if not found or not public.current_user_has_permission('print_invoice') then
    raise exception using errcode = '42501', message = 'Acces refuse.';
  end if;

  if not public.current_company_access_allowed() then
    raise exception using errcode = '42501', message = 'Entreprise desactivee.';
  end if;

  select s.company, s.sold_at
  into v_company, v_sold_at
  from public.sales s
  where s.sale_batch_id = p_sale_batch_id
  order by s.batch_position, s.id
  limit 1
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Vente introuvable.';
  end if;

  if v_role <> 'admin' and v_company <> v_profile_company then
    raise exception using errcode = '42501', message = 'Acces refuse pour cette entreprise.';
  end if;

  if exists (
    select 1 from public.sales s
    where s.sale_batch_id = p_sale_batch_id
      and s.company <> v_company
  ) then
    raise exception using errcode = '22023', message = 'La vente contient plusieurs entreprises.';
  end if;

  select count(distinct s.invoice_number), min(s.invoice_number)
  into v_distinct_invoice_numbers, v_invoice_number
  from public.sales s
  where s.sale_batch_id = p_sale_batch_id
    and s.company = v_company;

  if v_distinct_invoice_numbers > 1 then
    raise exception using errcode = '22023', message = 'Les lignes de la vente ont des numeros de facture differents.';
  end if;

  if v_invoice_number is null then
    v_invoice_number := public.next_company_invoice_number(v_company, v_sold_at);
  end if;

  update public.sales
  set invoice_number = v_invoice_number
  where sale_batch_id = p_sale_batch_id
    and company = v_company
    and invoice_number is null;

  return v_invoice_number;
end;
$$;

revoke all on function public.get_or_assign_invoice_number(uuid) from public, anon;
grant execute on function public.get_or_assign_invoice_number(uuid) to authenticated;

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

  if not public.current_company_access_allowed() then
    raise exception using errcode = '42501', message = 'Entreprise desactivee.';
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

revoke all on function public.prepare_invoice_number_for_print(uuid) from public, anon;
grant execute on function public.prepare_invoice_number_for_print(uuid) to authenticated;

notify pgrst, 'reload schema';

commit;
