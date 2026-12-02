begin;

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

revoke all on function public.get_invoice_management() from public, anon, authenticated;
grant execute on function public.get_invoice_management() to authenticated;

notify pgrst, 'reload schema';

commit;
