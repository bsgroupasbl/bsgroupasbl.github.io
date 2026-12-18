begin;

alter table public.profiles
  drop constraint if exists profiles_company_check;

alter table public.inventory
  drop constraint if exists inventory_company_check;

alter table public.sales
  drop constraint if exists sales_company_check;

alter table public.inventory_deletion_log
  drop constraint if exists inventory_deletion_log_company_check;

alter table public.sales_deletion_log
  drop constraint if exists sales_deletion_log_company_check;

alter table public.sales_invoice_deletion_log
  drop constraint if exists sales_invoice_deletion_log_company_check;

alter table public.sales_invoice_counters
  drop constraint if exists sales_invoice_counters_company_check;

alter table public.inventory
  drop constraint if exists inventory_pharma_fields_check;

create table if not exists public.companies (
  company_key text primary key check (char_length(btrim(company_key)) between 1 and 80),
  nom text not null,
  compagnie_mere text,
  categorie text,
  actif boolean not null default true,
  invoice_description text not null default '',
  pharma boolean not null default false,
  sous_compagnie_id uuid references public.sous_compagnies (id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.companies
  add column if not exists company_key text,
  add column if not exists nom text,
  add column if not exists compagnie_mere text,
  add column if not exists categorie text,
  add column if not exists actif boolean not null default true,
  add column if not exists invoice_description text not null default '',
  add column if not exists pharma boolean not null default false,
  add column if not exists sous_compagnie_id uuid references public.sous_compagnies (id) on delete set null,
  add column if not exists created_at timestamptz not null default now();

create unique index if not exists companies_company_key_unique
  on public.companies (company_key);

create or replace function public.company_key_from_name(p_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(
    btrim(
      regexp_replace(
        regexp_replace(
          regexp_replace(
            regexp_replace(
              regexp_replace(
                regexp_replace(
                  regexp_replace(
                    regexp_replace(
                      regexp_replace(
                        lower(coalesce(p_name, '')),
                        '[àáâãäå]', 'a', 'g'
                      ),
                      '[ç]', 'c', 'g'
                    ),
                    '[èéêë]', 'e', 'g'
                  ),
                  '[ìíîï]', 'i', 'g'
                ),
                '[ñ]', 'n', 'g'
              ),
              '[òóôõö]', 'o', 'g'
            ),
            '[ùúûü]', 'u', 'g'
          ),
          '[ýÿ]', 'y', 'g'
        ),
        '[^a-z0-9]+', '-', 'g'
      ),
      '-'
    ),
    ''
  );
$$;

revoke all on function public.company_key_from_name(text) from public;
grant execute on function public.company_key_from_name(text) to authenticated;

insert into public.companies (
  company_key, nom, compagnie_mere, categorie, actif, invoice_description, pharma
) values
  (
    'print',
    'BS PRINT',
    'BS GROUP',
    'Commerciale',
    true,
    'VENTE DES MATERIELS DE BUREAU ET ELECTRONIQUE
SERVICE DE FILMAGE, VIDEO, PHOTOGRAPHIE ET INFOGRAPHIE
IMPRESSION DES AFFICHES, CARTES DE SERVICE ET DE VISITE,
TRACTS, INSIGNES, ENVELOPPES, T-SHIRT, CHEMISE, TASSE,
AGENDA, CALENDRIER, ROLL UP ET TOUT SUPPORT',
    false
  ),
  (
    'cafe',
    'BS CAFÉ',
    'BS GROUP',
    'Commerciale',
    true,
    'VENTE DE CAFÉ, BOISSONS, RESTAURATION ET SERVICES ASSOCIÉS',
    false
  ),
  (
    'pharma',
    'BS PHARMA',
    'BS GROUP',
    'Santé',
    true,
    'VENTE DE PRODUITS PHARMACEUTIQUES, MATÉRIEL MÉDICAL ET ARTICLES DE SANTÉ',
    true
  ),
  (
    'tech',
    'BS TECH',
    'BS GROUP',
    'Commerciale',
    true,
    'VENTE DE MATÉRIEL INFORMATIQUE ET ÉLECTRONIQUE, MAINTENANCE ET SERVICES NUMÉRIQUES',
    false
  )
on conflict (company_key) do nothing;

update public.companies c
set sous_compagnie_id = sc.id,
    compagnie_mere = coalesce(c.compagnie_mere, sc.compagnie_mere),
    categorie = coalesce(c.categorie, sc.categorie)
from public.sous_compagnies sc
where c.sous_compagnie_id is null
  and c.company_key in ('print', 'cafe', 'pharma', 'tech')
  and (
    (c.company_key = 'print' and upper(sc.nom) like 'BS PRINT%')
    or (c.company_key = 'cafe' and upper(sc.nom) like 'BS CAF%')
    or (c.company_key = 'pharma' and upper(sc.nom) like 'BS PHARMA%')
    or (c.company_key = 'tech' and upper(sc.nom) like 'BS TECH%')
  );

do $$
declare
  sc record;
  v_base text;
  v_key text;
  v_suffix integer;
begin
  for sc in
    select id, nom, compagnie_mere, categorie
    from public.sous_compagnies
    order by nom
  loop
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
      v_key,
      sc.nom,
      sc.compagnie_mere,
      sc.categorie,
      true,
      'VENTE DE PRODUITS ET SERVICES',
      sc.nom ilike '%pharma%'
        or coalesce(sc.categorie, '') ilike '%sant%'
        or coalesce(sc.categorie, '') ilike '%santé%',
      sc.id
    )
    on conflict (company_key) do nothing;
  end loop;
end $$;

insert into public.companies (
  company_key, nom, compagnie_mere, actif, invoice_description, pharma
)
select distinct
  v.company,
  v.company,
  coalesce(sc.compagnie_mere, 'BS GROUP'),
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
left join public.sous_compagnies sc
  on public.company_key_from_name(v.company) = public.company_key_from_name(sc.nom)
where not exists (
  select 1 from public.companies c where c.company_key = v.company
)
and btrim(v.company) <> '';

create or replace function public.sync_company_from_sous_compagnie()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing_key text;
  v_base text;
  v_key text;
  v_suffix integer;
begin
  select company_key
  into v_existing_key
  from public.companies
  where sous_compagnie_id = new.id
  order by created_at, company_key
  limit 1;

  if v_existing_key is not null then
    update public.companies
    set nom = new.nom,
        compagnie_mere = new.compagnie_mere,
        categorie = new.categorie,
        pharma = new.nom ilike '%pharma%'
          or coalesce(new.categorie, '') ilike '%sant%'
          or coalesce(new.categorie, '') ilike '%santé%'
    where company_key = v_existing_key;
    return new;
  end if;

  v_base := left(coalesce(nullif(public.company_key_from_name(new.nom), ''), 'company'), 70);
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
    v_key,
    new.nom,
    new.compagnie_mere,
    new.categorie,
    true,
    'VENTE DE PRODUITS ET SERVICES',
    new.nom ilike '%pharma%'
      or coalesce(new.categorie, '') ilike '%sant%'
      or coalesce(new.categorie, '') ilike '%santé%',
    new.id
  )
  on conflict (company_key) do update
    set nom = excluded.nom,
        compagnie_mere = excluded.compagnie_mere,
        categorie = excluded.categorie,
        pharma = excluded.pharma,
        sous_compagnie_id = excluded.sous_compagnie_id;

  return new;
end;
$$;

revoke all on function public.sync_company_from_sous_compagnie() from public;

drop trigger if exists sync_company_from_sous_compagnie on public.sous_compagnies;
create trigger sync_company_from_sous_compagnie
after insert or update of nom, compagnie_mere, categorie on public.sous_compagnies
for each row execute function public.sync_company_from_sous_compagnie();

create or replace function public.deactivate_company_from_sous_compagnie()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.companies
  set actif = false
  where sous_compagnie_id = old.id;
  return old;
end;
$$;

revoke all on function public.deactivate_company_from_sous_compagnie() from public;

drop trigger if exists deactivate_company_from_sous_compagnie on public.sous_compagnies;
create trigger deactivate_company_from_sous_compagnie
after delete on public.sous_compagnies
for each row execute function public.deactivate_company_from_sous_compagnie();

insert into public.companies (company_key, nom, compagnie_mere, actif, invoice_description, pharma)
select distinct
  v.company,
  v.company,
  coalesce(sc.compagnie_mere, 'BS GROUP'),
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
left join public.sous_compagnies sc
  on public.company_key_from_name(v.company) = public.company_key_from_name(sc.nom)
where not exists (
  select 1 from public.companies c where c.company_key = v.company
)
and btrim(v.company) <> '';

alter table public.companies enable row level security;

drop policy if exists "Anyone can read companies" on public.companies;
create policy "Anyone can read companies"
on public.companies for select to anon, authenticated
using (true);

drop policy if exists "Admins can manage companies" on public.companies;
create policy "Admins can manage companies"
on public.companies for all to authenticated
using ((select public.current_profile_role()) = 'admin')
with check ((select public.current_profile_role()) = 'admin');

revoke all on public.companies from public;
grant select on public.companies to anon, authenticated;
grant insert, update, delete on public.companies to authenticated;
grant all on public.companies to service_role;

create table if not exists public.user_permissions (
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null,
  permission_key text not null,
  allowed boolean not null default true,
  primary key (user_id, permission_key)
);

create or replace function public.default_permission_for_role(p_role text, p_permission_key text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when p_role = 'admin' then true
    when p_role = 'manager' and p_permission_key in (
      'edit_stock', 'create_sale', 'credit_sales', 'view_inventory', 'view_sales',
      'print_invoice', 'restock'
    ) then true
    when p_role = 'viewer' and p_permission_key in (
      'create_sale', 'view_inventory', 'view_sales', 'print_invoice'
    ) then true
    else false
  end;
$$;

revoke all on function public.default_permission_for_role(text, text) from public;
grant execute on function public.default_permission_for_role(text, text) to authenticated;

create or replace function public.current_user_has_permission(p_permission_key text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_role text;
  v_allowed boolean;
begin
  if v_user_id is null
    or p_permission_key is null
    or btrim(p_permission_key) = '' then
    return false;
  end if;

  select role
  into v_role
  from public.profiles
  where user_id = v_user_id;

  if v_role is null then
    return false;
  end if;

  if v_role = 'admin' then
    return true;
  end if;

  select allowed
  into v_allowed
  from public.user_permissions
  where user_id = v_user_id
    and permission_key = p_permission_key;

  if found then
    return coalesce(v_allowed, false);
  end if;

  return public.default_permission_for_role(v_role, p_permission_key);
end;
$$;

revoke all on function public.current_user_has_permission(text) from public;
grant execute on function public.current_user_has_permission(text) to authenticated, service_role;

alter table public.user_permissions enable row level security;

drop policy if exists "Users can read their own permissions" on public.user_permissions;
create policy "Users can read their own permissions"
on public.user_permissions for select to authenticated
using (user_id = (select auth.uid()));

drop policy if exists "Admins can manage user permissions" on public.user_permissions;
create policy "Admins can manage user permissions"
on public.user_permissions for all to authenticated
using ((select public.current_profile_role()) = 'admin')
with check ((select public.current_profile_role()) = 'admin');

revoke all on public.user_permissions from public, anon;
grant select, insert, update, delete on public.user_permissions to authenticated;
grant all on public.user_permissions to service_role;

insert into public.user_permissions (user_id, role, permission_key, allowed)
select
  p.user_id,
  p.role,
  k.permission_key,
  public.default_permission_for_role(p.role, k.permission_key)
from public.profiles p
cross join (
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
where p.role in ('admin', 'manager', 'viewer')
on conflict (user_id, permission_key) do nothing;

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
  where new.role in ('admin', 'manager', 'viewer')
  on conflict (user_id, permission_key) do update
    set role = excluded.role,
        allowed = excluded.allowed;

  return new;
end;
$$;

revoke all on function public.sync_user_permission_defaults() from public;

drop trigger if exists sync_user_permission_defaults on public.profiles;
create trigger sync_user_permission_defaults
after insert or update of role on public.profiles
for each row execute function public.sync_user_permission_defaults();

create or replace function public.enforce_inventory_pharma_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.company is null then
    return new;
  end if;

  if new.company = 'pharma'
    or exists (
      select 1
      from public.companies c
      where c.company_key = new.company
        and c.pharma
    )
    or ((new.batch is null or btrim(new.batch) = '') and new.expiry is null) then
    return new;
  end if;

  raise exception using
    errcode = '23514',
    message = 'Les champs pharmacie ne sont autorises que pour les entreprises pharmacie.';
end;
$$;

revoke all on function public.enforce_inventory_pharma_fields() from public;

drop trigger if exists enforce_inventory_pharma_fields on public.inventory;
create trigger enforce_inventory_pharma_fields
before insert or update of company, batch, expiry on public.inventory
for each row execute function public.enforce_inventory_pharma_fields();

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

  if not exists (
    select 1
    from public.companies c
    where c.company_key = p_company
      and c.actif
  ) then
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

drop policy if exists "Users can read their company inventory" on public.inventory;
create policy "Users can read their company inventory"
on public.inventory for select to authenticated
using (
  (select public.current_user_has_permission('view_inventory'))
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
  deleted_at is null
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
  deleted_at is null
  and (select public.current_user_has_permission('edit_stock'))
  and (
    (select public.current_profile_role()) = 'admin'
    or company = (select public.current_profile_company())
  )
)
with check (
  deleted_at is null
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
  (select public.current_user_has_permission('view_sales'))
  and voided_at is null
  and invoice_archived_at is null
  and (
    (select public.current_profile_role()) = 'admin'
    or company = (select public.current_profile_company())
  )
);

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

drop function if exists public.record_sale(uuid, integer);
drop function if exists public.record_sale(uuid, integer, numeric);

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
  if not public.current_user_has_permission('create_sale') then
    raise exception using errcode = '42501', message = 'Vente non autorisee.';
  end if;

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
    raise exception using errcode = '42501', message = 'Accès refusé.';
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
    raise exception using errcode = '42501', message = 'Accès refusé pour cette entreprise.';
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
    raise exception using errcode = '22023', message = 'Les lignes de la vente ont des numéros de facture différents.';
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

notify pgrst, 'reload schema';

commit;
