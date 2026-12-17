-- Entreprises BS TEAM de démonstration
insert into public.sous_compagnies (nom, compagnie_mere, categorie, sous_categorie)
select 'BISHOVU GOOD NEWS', 'BS TEAM', 'Éducation', 'École'
where not exists (
  select 1 from public.sous_compagnies
  where compagnie_mere = 'BS TEAM' and upper(nom) = 'BISHOVU GOOD NEWS'
);

insert into public.sous_compagnies (nom, compagnie_mere, categorie, sous_categorie)
select 'DICAPRIO', 'BS TEAM', 'Commerciale', 'Boutique'
where not exists (
  select 1 from public.sous_compagnies
  where compagnie_mere = 'BS TEAM' and upper(nom) = 'DICAPRIO'
);
