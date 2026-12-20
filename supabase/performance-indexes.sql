begin;

create index if not exists companies_active_name_idx
  on public.companies (nom)
  where actif = true;

create index if not exists companies_mother_name_idx
  on public.companies (compagnie_mere, nom);

create index if not exists inventory_company_active_name_idx
  on public.inventory (company, name)
  where deleted_at is null;

create index if not exists inventory_sous_compagnie_active_name_idx
  on public.inventory (sous_compagnie_id, name)
  where deleted_at is null;

create index if not exists sales_active_company_period_order_idx
  on public.sales (company, sold_at desc, sale_batch_id desc, batch_position asc)
  where voided_at is null and invoice_archived_at is null;

create index if not exists sales_active_sous_compagnie_period_order_idx
  on public.sales (sous_compagnie_id, sold_at desc, sale_batch_id desc, batch_position asc)
  where voided_at is null and invoice_archived_at is null;

commit;
