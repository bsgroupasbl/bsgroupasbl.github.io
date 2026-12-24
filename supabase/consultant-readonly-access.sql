begin;

-- General membership check: authenticated user belongs to the active requested
-- company and has the consultant role ('viewer' in public.profiles).
-- Never hardcodes any company key, company ID, or user ID.
create or replace function public.is_company_consultant(p_company text)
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
        and p.role = 'viewer'
        and (
          p.company = c.company_key
          or (
            c.sous_compagnie_id is not null
            and p.sous_compagnie_id = c.sous_compagnie_id
          )
        )
    );
$$;

revoke all on function public.is_company_consultant(text) from public, anon;
grant execute on function public.is_company_consultant(text) to authenticated;

-- Keep profiles.company and profiles.sous_compagnie_id aligned automatically
-- for non-admin users, including newly created companies and direct SQL inserts.
create or replace function public.sync_profile_company_link()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_company record;
begin
  if new.role = 'admin' then
    return new;
  end if;

  if new.company is not null and btrim(new.company) <> '' and new.sous_compagnie_id is null then
    select company_key, sous_compagnie_id
    into v_company
    from public.companies
    where company_key = new.company
    limit 1;

    if found and v_company.sous_compagnie_id is not null then
      new.sous_compagnie_id := v_company.sous_compagnie_id;
    end if;
  elsif new.sous_compagnie_id is not null and (new.company is null or btrim(new.company) = '') then
    select company_key, sous_compagnie_id
    into v_company
    from public.companies
    where sous_compagnie_id = new.sous_compagnie_id
    order by actif desc, created_at desc, company_key
    limit 1;

    if found then
      new.company := v_company.company_key;
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.sync_profile_company_link() from public;

drop trigger if exists sync_profile_company_link on public.profiles;
create trigger sync_profile_company_link
before insert or update of company, sous_compagnie_id, role on public.profiles
for each row execute function public.sync_profile_company_link();

-- Ensure RLS is enabled on the three target tables.
alter table public.inventory enable row level security;
alter table public.credit_sales enable row level security;
alter table public.credit_payments enable row level security;

-- Remove overly broad bypass policies on the three target tables only so that
-- membership-based and read-only policies are actually enforced.
drop policy if exists "allow_all_for_anon" on public.inventory;
drop policy if exists "allow_all_for_authenticated" on public.inventory;

drop policy if exists "allow_all_for_anon" on public.credit_sales;
drop policy if exists "allow_all_for_authenticated" on public.credit_sales;

drop policy if exists "allow_all_for_anon" on public.credit_payments;
drop policy if exists "allow_all_for_authenticated" on public.credit_payments;

-- Credit tables are written exclusively via SECURITY DEFINER RPCs
-- (register_credit_sale / record_credit_payment); authenticated gets SELECT only.
revoke all on public.credit_sales from public, anon, authenticated;
revoke all on public.credit_payments from public, anon, authenticated;
grant select on public.credit_sales to authenticated;
grant select on public.credit_payments to authenticated;

-- inventory: preserve existing admin/manager policies and enforce active company
-- check for non-admin reads. Add general read-only SELECT policy for consultants.
drop policy if exists "Users can read their company inventory" on public.inventory;
create policy "Users can read their company inventory"
on public.inventory for select to authenticated
using (
  (select public.current_company_access_allowed())
  and (
    (select public.current_profile_role()) = 'admin'
    or (
      (select public.current_user_has_permission('view_inventory'))
      and deleted_at is null
      and company = (select public.current_profile_company())
    )
  )
);

drop policy if exists "Consultants can read their company inventory" on public.inventory;
create policy "Consultants can read their company inventory"
on public.inventory for select to authenticated
using (
  deleted_at is null
  and public.is_company_consultant(company)
);

-- Align inventory INSERT/UPDATE policies with dynamic-companies-permissions /
-- repair-company-isolation so permission-based access (edit_stock) works for
-- users explicitly granted edit_stock, while default consultants
-- (edit_stock = false) remain strictly read-only.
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

-- credit_sales: preserve existing policy for admin and credit_sales permission
-- holders, and add general read-only SELECT policy for consultants of the company.
drop policy if exists "Consultants can read their company credit sales" on public.credit_sales;
create policy "Consultants can read their company credit sales"
on public.credit_sales for select to authenticated
using (
  public.is_company_consultant(company)
);

-- credit_payments: preserve existing policy for admin and credit_sales permission
-- holders, and add general read-only SELECT policy for consultants of the company.
drop policy if exists "Consultants can read their company credit payments" on public.credit_payments;
create policy "Consultants can read their company credit payments"
on public.credit_payments for select to authenticated
using (
  exists (
    select 1
    from public.credit_sales cs
    where cs.id = credit_payments.credit_sale_id
      and public.is_company_consultant(cs.company)
  )
);

notify pgrst, 'reload schema';

commit;
