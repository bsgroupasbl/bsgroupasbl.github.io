-- Presentation publique des entreprises (visibilite, logo, photos produits, detail en sections)
do $$
begin
  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'sous_compagnies'
      and column_name = 'visible_publiquement'
  ) then
    alter table public.sous_compagnies
      add column visible_publiquement boolean not null default true;
    update public.sous_compagnies set visible_publiquement = false;
  end if;

  alter table public.sous_compagnies
    add column if not exists public_phone text,
    add column if not exists product_images jsonb not null default '[]'::jsonb,
    add column if not exists detail_sections jsonb not null default '[]'::jsonb;
end $$;

create index if not exists sous_compagnies_visible_publiquement_idx
  on public.sous_compagnies (visible_publiquement)
  where visible_publiquement;

alter table public.sous_compagnies enable row level security;

drop policy if exists "Public can read visible sous_compagnies" on public.sous_compagnies;
create policy "Public can read visible sous_compagnies"
  on public.sous_compagnies for select to anon
  using (visible_publiquement = true);

drop policy if exists "Anyone can read sous_compagnies" on public.sous_compagnies;
create policy "Anyone can read sous_compagnies"
  on public.sous_compagnies for select to authenticated
  using (true);

drop policy if exists "Admins can manage sous_compagnies" on public.sous_compagnies;
create policy "Admins can manage sous_compagnies"
  on public.sous_compagnies for all to authenticated
  using ((select public.current_profile_role()) = 'admin')
  with check ((select public.current_profile_role()) = 'admin');

revoke all on public.sous_compagnies from public;
grant select on public.sous_compagnies to anon, authenticated;
grant insert, update, delete on public.sous_compagnies to authenticated;
grant all on public.sous_compagnies to service_role;
