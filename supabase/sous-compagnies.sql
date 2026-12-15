-- Table des sous-compagnies (BS GROUP et BS TEAM)
create table if not exists public.sous_compagnies (
  id uuid primary key default gen_random_uuid(),
  nom text not null unique check (char_length(nom) between 1 and 80),
  compagnie_mere text not null check (compagnie_mere in ('BS GROUP', 'BS TEAM')),
  pays text,
  province text,
  ville text,
  commune text,
  quartier text,
  avenue text,
  categorie text check (categorie in ('Éducation', 'Santé', 'Commerciale', 'Finance')),
  sous_categorie text,
  logo text,
  created_at timestamptz not null default now()
);

alter table public.sous_compagnies enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname='public' and tablename='sous_compagnies' and policyname='Anyone can read sous_compagnies'
  ) then
    create policy "Anyone can read sous_compagnies"
    on public.sous_compagnies for select to authenticated using (true);
  end if;

  if not exists (
    select 1 from pg_policies where schemaname='public' and tablename='sous_compagnies' and policyname='Admins can manage sous_compagnies'
  ) then
    create policy "Admins can manage sous_compagnies"
    on public.sous_compagnies for all to authenticated
    using ((select public.current_profile_role()) = 'admin')
    with check ((select public.current_profile_role()) = 'admin');
  end if;
end $$;

grant select on public.sous_compagnies to authenticated;
grant insert, update, delete on public.sous_compagnies to authenticated;

-- Sous-compagnies BS GROUP
insert into public.sous_compagnies (nom, compagnie_mere, categorie, sous_categorie) values
  ('BS PHARMA', 'BS GROUP', 'Santé', 'Pharmacie'),
  ('BS PRINT', 'BS GROUP', 'Commerciale', 'Boutique'),
  ('BS TECH', 'BS GROUP', 'Commerciale', 'Boutique'),
  ('BS CAFÉ', 'BS GROUP', 'Commerciale', 'Boutique'),
  ('BS SCHOOL', 'BS GROUP', 'Éducation', 'École'),
  ('BS ACTION HUMANITAIRE', 'BS GROUP', NULL, NULL)
on conflict (nom) do nothing;

-- Sous-compagnies BS TEAM
insert into public.sous_compagnies (nom, compagnie_mere, categorie, sous_categorie) values
  ('DiCaprio', 'BS TEAM', 'Commerciale', 'Boutique'),
  ('Bishovu Good News', 'BS TEAM', 'Éducation', 'École'),
  ('Wokovu ni Mali', 'BS TEAM', 'Commerciale', 'Boutique')
on conflict (nom) do nothing;
