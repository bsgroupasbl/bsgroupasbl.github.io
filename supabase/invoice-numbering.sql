begin;

alter table public.sales
  add column if not exists invoice_number text;

create table if not exists public.sales_invoice_counters (
  company text not null check (company in ('print', 'cafe', 'pharma', 'tech')),
  period_year integer not null check (period_year between 2000 and 9999),
  period_month integer not null check (period_month between 1 and 12),
  last_number bigint not null check (last_number > 0),
  primary key (company, period_year, period_month)
);

alter table public.sales_invoice_counters enable row level security;
revoke all on table public.sales_invoice_counters from public, anon, authenticated;

with unnumbered_batches as (
  select
    s.company,
    s.sale_batch_id,
    min(s.sold_at at time zone 'Africa/Lubumbashi') as local_sold_at
  from public.sales s
  where not exists (
    select 1
    from public.sales numbered
    where numbered.company = s.company
      and numbered.sale_batch_id = s.sale_batch_id
      and numbered.invoice_number is not null
  )
  group by s.company, s.sale_batch_id
),
numbered_batches as (
  select
    b.company,
    b.sale_batch_id,
    extract(year from b.local_sold_at)::integer as period_year,
    extract(month from b.local_sold_at)::integer as period_month,
    coalesce(c.last_number, 0)
      + row_number() over (
        partition by b.company, extract(year from b.local_sold_at), extract(month from b.local_sold_at)
        order by b.local_sold_at, b.sale_batch_id
      ) as invoice_sequence
  from unnumbered_batches b
  left join public.sales_invoice_counters c
    on c.company = b.company
    and c.period_year = extract(year from b.local_sold_at)::integer
    and c.period_month = extract(month from b.local_sold_at)::integer
)
update public.sales s
set invoice_number =
  case
    when n.invoice_sequence < 1000 then lpad(n.invoice_sequence::text, 3, '0')
    else n.invoice_sequence::text
  end
  || '/' || lpad(n.period_month::text, 2, '0')
  || '/' || right(n.period_year::text, 2)
from numbered_batches n
where s.company = n.company
  and s.sale_batch_id = n.sale_batch_id
  and s.invoice_number is null;

insert into public.sales_invoice_counters (company, period_year, period_month, last_number)
select
  s.company,
  extract(year from s.sold_at at time zone 'Africa/Lubumbashi')::integer,
  extract(month from s.sold_at at time zone 'Africa/Lubumbashi')::integer,
  max(split_part(s.invoice_number, '/', 1)::bigint)
from public.sales s
where s.invoice_number is not null
group by
  s.company,
  extract(year from s.sold_at at time zone 'Africa/Lubumbashi')::integer,
  extract(month from s.sold_at at time zone 'Africa/Lubumbashi')::integer
on conflict (company, period_year, period_month)
do update set last_number = greatest(
  public.sales_invoice_counters.last_number,
  excluded.last_number
);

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
  if p_company not in ('print', 'cafe', 'pharma', 'tech') or p_sold_at is null then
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

create or replace function public.assign_invoice_number_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.invoice_number is null
    and coalesce(pg_catalog.current_setting('app.recording_sales_batch', true), '') <> 'on' then
    new.invoice_number := public.next_company_invoice_number(new.company, new.sold_at);
  end if;
  return new;
end;
$$;

revoke all on function public.assign_invoice_number_before_insert() from public, anon, authenticated;

drop trigger if exists sales_assign_invoice_number on public.sales;
create trigger sales_assign_invoice_number
before insert on public.sales
for each row execute function public.assign_invoice_number_before_insert();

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
      (v_item ->> 'unit_price')::numeric
    );

    if v_position = 0 then
      v_company := v_sale.company;
      v_invoice_number := public.next_company_invoice_number(v_company, v_sale.sold_at);
    elsif v_sale.company <> v_company then
      raise exception using errcode = '22023', message = 'Une facture ne peut pas regrouper plusieurs entreprises.';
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

revoke all on function public.record_sales(jsonb) from public, anon, authenticated;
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

  if not found or v_role not in ('admin', 'manager', 'viewer') then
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
