begin;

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

create table if not exists public.credit_sales (
  id uuid primary key,
  sale_batch_id uuid,
  company text not null,
  client text not null default '',
  phone text not null default '',
  sold_by_name text not null default '',
  total_amount numeric(14, 2) not null check (total_amount >= 0),
  paid_amount numeric(14, 2) not null default 0 check (paid_amount >= 0 and paid_amount <= total_amount),
  currency text not null default 'CDF' check (currency in ('CDF', 'USD')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.credit_payments (
  id uuid primary key default gen_random_uuid(),
  credit_sale_id uuid not null references public.credit_sales (id) on delete cascade,
  amount numeric(14, 2) not null check (amount > 0),
  currency text not null default 'USD' check (currency in ('CDF', 'USD')),
  paid_by_name text not null default '',
  paid_at timestamptz not null default now()
);

create index if not exists credit_sales_company_created_idx
on public.credit_sales (company, created_at desc);

create index if not exists credit_sales_batch_idx
on public.credit_sales (sale_batch_id);

create index if not exists credit_payments_sale_paid_idx
on public.credit_payments (credit_sale_id, paid_at);

alter table public.credit_sales enable row level security;
alter table public.credit_payments enable row level security;

revoke all on public.credit_sales from public, anon;
revoke all on public.credit_payments from public, anon;
grant select on public.credit_sales to authenticated;
grant select on public.credit_payments to authenticated;

drop policy if exists "Users can read authorized company credit sales" on public.credit_sales;
create policy "Users can read authorized company credit sales"
on public.credit_sales for select to authenticated
using (
  (select public.current_company_access_allowed())
  and (select public.current_user_has_permission('credit_sales'))
  and (
    (select public.current_profile_role()) = 'admin'
    or company = (select public.current_profile_company())
  )
);

drop policy if exists "Users can read authorized company credit payments" on public.credit_payments;
create policy "Users can read authorized company credit payments"
on public.credit_payments for select to authenticated
using (
  (select public.current_company_access_allowed())
  and (select public.current_user_has_permission('credit_sales'))
  and exists (
    select 1
    from public.credit_sales cs
    where cs.id = credit_payments.credit_sale_id
      and (
        (select public.current_profile_role()) = 'admin'
        or cs.company = (select public.current_profile_company())
      )
  )
);

create or replace function public.register_credit_sale(
  p_id uuid,
  p_sale_batch_id uuid,
  p_company text,
  p_client text default '',
  p_phone text default '',
  p_sold_by_name text default '',
  p_total_amount numeric default 0,
  p_paid_amount numeric default 0,
  p_currency text default 'CDF'
)
returns public.credit_sales
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_company text := coalesce(nullif(btrim(p_company), ''), (select public.current_profile_company()));
  v_currency text := case when upper(coalesce(btrim(p_currency), '')) = 'USD' then 'USD' else 'CDF' end;
  v_row public.credit_sales;
begin
  if not public.current_user_has_permission('credit_sales') then
    raise exception using errcode = '42501', message = 'Vente a credit non autorisee.';
  end if;

  if not public.current_company_access_allowed()
     or ((select public.current_profile_role()) <> 'admin' and v_company <> (select public.current_profile_company())) then
    raise exception using errcode = '42501', message = 'Entreprise desactivee.';
  end if;

  if p_id is null or p_total_amount is null or p_total_amount < 0
     or p_paid_amount is null or p_paid_amount < 0 or p_paid_amount > p_total_amount then
    raise exception using errcode = '22023', message = 'Montants de credit invalides.';
  end if;

  insert into public.credit_sales (
    id, sale_batch_id, company, client, phone, sold_by_name,
    total_amount, paid_amount, currency
  )
  values (
    p_id, p_sale_batch_id, v_company, coalesce(p_client, ''), coalesce(p_phone, ''),
    coalesce(p_sold_by_name, ''), p_total_amount, p_paid_amount, v_currency
  )
  on conflict (id) do update
  set sale_batch_id = coalesce(public.credit_sales.sale_batch_id, excluded.sale_batch_id)
  returning * into v_row;

  return v_row;
end;
$$;

create or replace function public.record_credit_payment(
  p_credit_sale_id uuid,
  p_amount numeric,
  p_payment_id uuid default null,
  p_currency text default 'USD',
  p_paid_by_name text default ''
)
returns public.credit_sales
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sale public.credit_sales;
  v_remaining numeric;
  v_currency text := case when upper(coalesce(btrim(p_currency), '')) = 'CDF' then 'CDF' else 'USD' end;
  v_paid_by text := coalesce(
    nullif(btrim(p_paid_by_name), ''),
    (select nullif(concat_ws(' ', p.first_name, p.last_name), '')
     from public.profiles p where p.user_id = (select auth.uid())),
    'Utilisateur'
  );
begin
  if not public.current_user_has_permission('credit_sales') then
    raise exception using errcode = '42501', message = 'Paiement de credit non autorise.';
  end if;

  if not public.current_company_access_allowed() then
    raise exception using errcode = '42501', message = 'Entreprise desactivee.';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception using errcode = '22023', message = 'Le montant doit etre superieur a zero.';
  end if;

  select * into v_sale from public.credit_sales where id = p_credit_sale_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'Vente a credit introuvable.';
  end if;

  if (select public.current_profile_role()) <> 'admin'
     and v_sale.company <> (select public.current_profile_company()) then
    raise exception using errcode = '42501', message = 'Vente a credit non autorisee.';
  end if;

  if p_payment_id is not null
     and exists (select 1 from public.credit_payments where id = p_payment_id) then
    return v_sale;
  end if;

  v_remaining := v_sale.total_amount - v_sale.paid_amount;
  if p_amount > v_remaining then
    raise exception using errcode = '22023', message = 'Le montant depasse le reste a payer.';
  end if;

  update public.credit_sales
  set paid_amount = paid_amount + p_amount,
      updated_at = now()
  where id = p_credit_sale_id
  returning * into v_sale;

  insert into public.credit_payments (id, credit_sale_id, amount, currency, paid_by_name)
  values (coalesce(p_payment_id, gen_random_uuid()), p_credit_sale_id, p_amount, v_currency, v_paid_by);

  return v_sale;
end;
$$;

revoke all on function public.register_credit_sale(uuid, uuid, text, text, text, text, numeric, numeric, text) from public, anon;
grant execute on function public.register_credit_sale(uuid, uuid, text, text, text, text, numeric, numeric, text) to authenticated;

revoke all on function public.record_credit_payment(uuid, numeric, uuid, text, text) from public, anon;
grant execute on function public.record_credit_payment(uuid, numeric, uuid, text, text) to authenticated;

commit;
