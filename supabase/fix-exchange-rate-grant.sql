begin;

grant update (company, usd_to_cdf_rate, updated_by_name)
  on public.company_exchange_rates to authenticated;

commit;
