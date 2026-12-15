create table if not exists public.sous_compagnies (
  id uuid primary key default gen_random_uuid(),
  nom text not null check (char_length(nom) between 1 and 80),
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

drop policy if exists "Anyone can read sous_compagnies" on public.sous_compagnies;
create policy "Anyone can read sous_compagnies"
on public.sous_compagnies for select to authenticated
using (true);

drop policy if exists "Admins can manage sous_compagnies" on public.sous_compagnies;
create policy "Admins can manage sous_compagnies"
on public.sous_compagnies for all to authenticated
using ((select public.current_profile_role()) = 'admin')
with check ((select public.current_profile_role()) = 'admin');

grant select on public.sous_compagnies to authenticated;
grant insert, update, delete on public.sous_compagnies to authenticated;
