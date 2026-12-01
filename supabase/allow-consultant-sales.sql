begin;

alter table public.sales
  add column if not exists sold_by_name text,
  add column if not exists sale_batch_id uuid not null default gen_random_uuid(),
  add column if not exists batch_position integer not null default 1 check (batch_position > 0);

update public.sales s
set sold_by_name = nullif(concat_ws(' ', nullif(btrim(p.first_name), ''), nullif(btrim(p.last_name), '')), '')
from public.profiles p
where p.user_id = s.sold_by
  and s.sold_by_name is null;

drop function if exists public.record_sale(uuid, integer);

create function public.record_sale(p_inventory_id uuid, p_quantity integer, p_unit_price numeric)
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
    company, inventory_id, item_name, quantity, unit_price, sold_by, sold_by_name
  ) values (
    v_item.company, v_item.id, v_item.name, p_quantity, p_unit_price, v_user_id,
    nullif(concat_ws(' ', nullif(btrim(v_first_name), ''), nullif(btrim(v_last_name), '')), '')
  ) returning * into v_sale;

  return v_sale;
end;
$$;

revoke all on function public.record_sale(uuid, integer, numeric) from public;
grant execute on function public.record_sale(uuid, integer, numeric) to authenticated;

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
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception using errcode = '22023', message = 'Les produits de la vente doivent être une liste.';
  end if;

  if jsonb_array_length(p_items) = 0 then
    raise exception using errcode = '22023', message = 'Ajoutez au moins un produit à la vente.';
  end if;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    select * into v_sale
    from public.record_sale(
      (v_item ->> 'inventory_id')::uuid,
      (v_item ->> 'quantity')::integer,
      (v_item ->> 'unit_price')::numeric
    );
    v_position := v_position + 1;
    update public.sales
    set sale_batch_id = v_batch_id, batch_position = v_position
    where id = v_sale.id;
    return next v_sale;
  end loop;
end;
$$;

revoke all on function public.record_sales(jsonb) from public;
grant execute on function public.record_sales(jsonb) to authenticated;

commit;