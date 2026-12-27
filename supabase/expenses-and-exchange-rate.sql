begin;

-- General membership check for any active company (no hardcoded names or IDs).
create or replace function public.is_company_member(p_company text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(btrim(p_company), '') <> ''
    and exists (
      select 1
      from public.profiles p
      join public.companies c
        on c.company_key = p_company
       and c.actif = true
      where p.user_id = (select auth.uid())
        and (
          p.role = 'admin'
          or p.company = c.company_key
          or (
            c.sous_compagnie_id is not null
            and p.sous_compagnie_id = c.sous_compagnie_id
          )
        )
    );
$$;

revoke all on function public.is_company_member(text) from public, anon;
grant execute on function public.is_company_member(text) to authenticated;

-- Leave public.finances untouched (unused legacy ASBL/members table).
-- Dedicated multi-company expenses table isolated by company_key / sous_compagnie_id.
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  company text not null references public.companies (company_key),
  sous_compagnie_id uuid references public.sous_compagnies (id) on delete set null,
  motif text not null check (char_length(btrim(motif)) between 1 and 300),
  amount numeric(14, 2) not null check (amount > 0),
  currency text not null check (currency in ('USD', 'CDF')),
  expense_date date not null default current_date,
  created_by uuid not null default auth.uid() references auth.users (id),
  created_by_name text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists expenses_company_date_created_idx
  on public.expenses (company, expense_date desc, created_at desc);

create or replace function public.sync_expense_metadata()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sc_id uuid;
  v_actor_name text;
  v_user_id uuid := auth.uid();
begin
  if v_user_id is not null then
    new.created_by := v_user_id;
  end if;

  if new.motif is not null then
    new.motif := btrim(new.motif);
  end if;

  if new.currency is not null then
    new.currency := upper(btrim(new.currency));
  end if;

  if new.company is not null then
    select sous_compagnie_id
    into v_sc_id
    from public.companies
    where company_key = new.company
    limit 1;

    new.sous_compagnie_id := v_sc_id;
  end if;

  if new.created_by is not null then
    select nullif(btrim(concat_ws(' ', nullif(btrim(first_name), ''), nullif(btrim(last_name), ''))), '')
    into v_actor_name
    from public.profiles
    where user_id = new.created_by;

    new.created_by_name := coalesce(v_actor_name, '');
  else
    new.created_by_name := '';
  end if;

  return new;
end;
$$;

revoke all on function public.sync_expense_metadata() from public;

drop trigger if exists sync_expense_metadata on public.expenses;
create trigger sync_expense_metadata
before insert or update of company, sous_compagnie_id, motif, currency on public.expenses
for each row execute function public.sync_expense_metadata();

alter table public.expenses enable row level security;

revoke all on public.expenses from public, anon, authenticated;
grant select, insert (company, sous_compagnie_id, motif, amount, currency, expense_date, created_by_name), delete
  on public.expenses to authenticated;
grant all on public.expenses to service_role;

drop policy if exists "Authorized users can read company expenses" on public.expenses;
create policy "Authorized users can read company expenses"
on public.expenses for select to authenticated
using (
  (select public.current_profile_role()) = 'admin'
  or (
    public.is_company_member(company)
    and (
      (select public.current_user_has_permission('view_expenses'))
      or (select public.current_user_has_permission('create_expense'))
      or (select public.current_user_has_permission('manage_finance'))
    )
  )
);

drop policy if exists "Authorized users can create company expenses" on public.expenses;
create policy "Authorized users can create company expenses"
on public.expenses for insert to authenticated
with check (
  (select public.current_profile_role()) = 'admin'
  or (
    public.is_company_member(company)
    and (select public.current_user_has_permission('create_expense'))
  )
);

drop policy if exists "Authorized users can delete company expenses" on public.expenses;
create policy "Authorized users can delete company expenses"
on public.expenses for delete to authenticated
using (
  (select public.current_profile_role()) = 'admin'
  or (
    public.is_company_member(company)
    and (select public.current_user_has_permission('manage_finance'))
  )
);

-- Shared USD -> CDF exchange rate per company.
-- Readable by all members of the active company; editable only by finance-authorized users / admins.
create table if not exists public.company_exchange_rates (
  company text primary key references public.companies (company_key) on delete cascade,
  usd_to_cdf_rate numeric(14, 4) not null check (usd_to_cdf_rate > 0),
  updated_by uuid default auth.uid() references auth.users (id),
  updated_by_name text not null default '',
  updated_at timestamptz not null default now()
);

create or replace function public.sync_exchange_rate_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_actor_name text;
begin
  new.updated_at := now();
  if v_user_id is not null then
    new.updated_by := v_user_id;
    select nullif(btrim(concat_ws(' ', nullif(btrim(first_name), ''), nullif(btrim(last_name), ''))), '')
    into v_actor_name
    from public.profiles
    where user_id = v_user_id;

    if v_actor_name is not null then
      new.updated_by_name := v_actor_name;
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.sync_exchange_rate_audit() from public;

drop trigger if exists sync_exchange_rate_audit on public.company_exchange_rates;
create trigger sync_exchange_rate_audit
before insert or update on public.company_exchange_rates
for each row execute function public.sync_exchange_rate_audit();

alter table public.company_exchange_rates enable row level security;

revoke all on public.company_exchange_rates from public, anon, authenticated;
grant select,
      insert (company, usd_to_cdf_rate, updated_by_name),
      update (company, usd_to_cdf_rate, updated_by_name)
  on public.company_exchange_rates to authenticated;
grant all on public.company_exchange_rates to service_role;

drop policy if exists "Company members can read exchange rate" on public.company_exchange_rates;
create policy "Company members can read exchange rate"
on public.company_exchange_rates for select to authenticated
using (
  (select public.current_profile_role()) = 'admin'
  or public.is_company_member(company)
);

drop policy if exists "Finance users can insert exchange rate" on public.company_exchange_rates;
create policy "Finance users can insert exchange rate"
on public.company_exchange_rates for insert to authenticated
with check (
  (select public.current_profile_role()) = 'admin'
  or (
    public.is_company_member(company)
    and (select public.current_user_has_permission('manage_finance'))
  )
);

drop policy if exists "Finance users can update exchange rate" on public.company_exchange_rates;
create policy "Finance users can update exchange rate"
on public.company_exchange_rates for update to authenticated
using (
  (select public.current_profile_role()) = 'admin'
  or (
    public.is_company_member(company)
    and (select public.current_user_has_permission('manage_finance'))
  )
)
with check (
  (select public.current_profile_role()) = 'admin'
  or (
    public.is_company_member(company)
    and (select public.current_user_has_permission('manage_finance'))
  )
);

-- Register create_expense and view_expenses in default user permission sync trigger.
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
      ('restore_invoice'::text),
      ('create_expense'::text),
      ('view_expenses'::text)
  ) as k(permission_key)
  on conflict (user_id, permission_key) do nothing;

  return new;
end;
$$;

revoke all on function public.sync_user_permission_defaults() from public;

-- Backfill the two new permissions for existing accounts (admin=true, others=false).
insert into public.user_permissions (user_id, role, permission_key, allowed)
select
  p.user_id,
  p.role,
  k.permission_key,
  public.default_permission_for_role(p.role, k.permission_key)
from public.profiles p
cross join (
  values
    ('create_expense'::text),
    ('view_expenses'::text)
) as k(permission_key)
on conflict (user_id, permission_key) do nothing;

notify pgrst, 'reload schema';

commit;
