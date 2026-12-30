import { buildPublicCompanies, filterPublicCompanies, slugify } from './public-companies-data.js';

const publicRoot = document.body.dataset.publicRoot || './';
const { SUPABASE_URL, SUPABASE_ANON_KEY } = await import(new URL(`${publicRoot}supabase-config.js`, document.baseURI).href);
const { createClient } = await import(new URL(`${publicRoot}supabase-js.bundle.mjs`, document.baseURI).href);
const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const FALLBACK_LOGO = new URL(`${publicRoot}BS%20TEAM.png`, document.baseURI).href;

async function fetchPublicCompanies() {
  const [sousCompagnies, companies] = await Promise.all([
    supabase.from('sous_compagnies').select('*').eq('visible_publiquement', true).order('nom'),
    supabase.from('companies').select('company_key, nom, compagnie_mere, actif, invoice_description, sous_compagnie_id').eq('actif', true)
  ]);
  if (sousCompagnies.error) throw sousCompagnies.error;
  return buildPublicCompanies(sousCompagnies.data || [], companies.data || []);
}

function makeLogoBox(record, extraClass = '') {
  const box = document.createElement('div');
  box.className = `public-company-logo-box${extraClass ? ` ${extraClass}` : ''}`;
  if (record.logo) {
    const img = document.createElement('img');
    img.src = record.logo;
    img.alt = `Logo ${record.nom}`;
    box.append(img);
  } else {
    const fallback = document.createElement('span');
    fallback.className = 'public-company-name-fallback';
    fallback.textContent = record.nom;
    box.append(fallback);
  }
  return box;
}

function renderCard(record) {
  const card = document.createElement('a');
  card.className = 'public-company-card';
  card.href = `./${encodeURIComponent(record.slug)}/`;
  const meta = document.createElement('span');
  meta.className = 'public-company-meta';
  meta.textContent = [record.categorie, record.sousCategorie, record.compagnieMere]
    .filter(Boolean)
    .join(' · ');
  const title = document.createElement('h2');
  title.textContent = record.nom;
  const detail = document.createElement('p');
  detail.textContent = record.detail || record.adresse || 'Découvrez cette entreprise.';
  const more = document.createElement('span');
  more.className = 'public-company-more';
  more.textContent = 'En savoir plus ↗';
  card.append(makeLogoBox(record), meta, title, detail, more);
  return card;
}

function initList() {
  const listEl = document.querySelector('[data-public-companies-list]');
  if (!listEl) return;
  const searchEl = document.querySelector('[data-public-companies-search]');
  const emptyEl = document.querySelector('[data-public-companies-empty]');
  let records = [];
  let term = '';

  function render() {
    const visible = filterPublicCompanies(records, term);
    listEl.replaceChildren(...visible.map(renderCard));
    if (emptyEl) {
      emptyEl.hidden = visible.length > 0;
      emptyEl.textContent = records.length
        ? 'Aucune entreprise ne correspond à votre recherche.'
        : 'Aucune entreprise n’est publiée pour le moment.';
    }
  }

  searchEl?.addEventListener('input', () => {
    term = searchEl.value;
    render();
  });

  fetchPublicCompanies()
    .then((data) => { records = data; render(); })
    .catch(() => {
      if (emptyEl) {
        emptyEl.hidden = false;
        emptyEl.textContent = 'Impossible de charger les entreprises pour le moment.';
      }
    });
}

function setMeta(selector, content) {
  const el = document.querySelector(selector);
  if (el) el.setAttribute('content', content);
}

function updateSeo(record, available) {
  const title = available ? `${record.nom} | BS TEAM` : 'Entreprise non disponible | BS TEAM';
  const description = available
    ? (record.detail || `Découvrez ${record.nom}, entreprise du groupe BS TEAM à Goma.`)
    : 'Cette entreprise n’est pas disponible publiquement.';
  document.title = title;
  setMeta('meta[name="description"]', description);
  setMeta('meta[property="og:title"]', title);
  setMeta('meta[property="og:description"]', description);
  setMeta('meta[property="og:image"]', available ? (record.logo || FALLBACK_LOGO) : FALLBACK_LOGO);
  const canonical = document.querySelector('link[rel="canonical"]');
  if (canonical && available) {
    canonical.href = `https://bsgroupasbl.github.io/entreprise/${encodeURIComponent(record.slug)}/`;
  }
  const jsonLd = document.querySelector('script[type="application/ld+json"]');
  if (jsonLd) {
    const data = available ? {
      '@context': 'https://schema.org',
      '@type': 'LocalBusiness',
      name: record.nom,
      description: description,
      url: `https://bsgroupasbl.github.io/entreprise/${encodeURIComponent(record.slug)}/`,
      image: record.logo || FALLBACK_LOGO,
      telephone: record.telephone || undefined,
      address: record.adresse ? {
        '@type': 'PostalAddress',
        streetAddress: record.avenue || undefined,
        addressLocality: record.ville || undefined,
        addressRegion: record.province || undefined,
        addressCountry: record.pays || 'CD'
      } : undefined
    } : {};
    jsonLd.textContent = JSON.stringify(data);
  }
}

function renderInfo(record) {
  const infoEl = document.querySelector('[data-public-company-info]');
  if (!infoEl) return;
  const items = [
    ['Catégorie', [record.categorie, record.sousCategorie].filter(Boolean).join(' · ')],
    ['Adresse', record.adresse],
    ['Téléphone', record.telephone]
  ].filter(([, value]) => value);
  infoEl.replaceChildren();
  for (const [label, value] of items) {
    const item = document.createElement('div');
    item.className = 'public-company-info-item';
    const span = document.createElement('span');
    span.textContent = label;
    const strong = document.createElement('strong');
    strong.textContent = value;
    item.append(span, strong);
    infoEl.append(item);
  }
  infoEl.hidden = items.length === 0;
}

function renderDetailSections(record) {
  const container = document.querySelector('[data-public-company-sections]');
  if (!container) return;
  container.replaceChildren();
  const sections = Array.isArray(record.detailSections) ? record.detailSections : [];
  if (!sections.length) {
    container.hidden = true;
    return;
  }
  for (const section of sections) {
    const article = document.createElement('article');
    article.className = 'public-company-detail-section';
    if (section.titre) {
      const h2 = document.createElement('h2');
      h2.textContent = section.titre;
      article.append(h2);
    }
    if (section.sous_titre) {
      const h3 = document.createElement('h3');
      h3.textContent = section.sous_titre;
      article.append(h3);
    }
    if (section.paragraphe) {
      const p = document.createElement('p');
      p.textContent = section.paragraphe;
      article.append(p);
    }
    container.append(article);
  }
  container.hidden = false;
}

function renderImages(record) {
  const section = document.querySelector('[data-public-company-images-section]');
  const grid = document.querySelector('[data-public-company-images]');
  if (!section || !grid) return;
  grid.replaceChildren();
  if (!record.images.length) {
    section.hidden = true;
    return;
  }
  section.hidden = false;
  for (const image of record.images) {
    const figure = document.createElement('figure');
    figure.className = 'public-company-image';
    const img = document.createElement('img');
    img.src = image.src;
    img.alt = image.caption || record.nom;
    figure.append(img);
    if (image.caption) {
      const caption = document.createElement('figcaption');
      caption.textContent = image.caption;
      figure.append(caption);
    }
    grid.append(figure);
  }
}

function initDetail() {
  const slugEl = document.querySelector('[data-public-company-slug]');
  if (!slugEl) return;
  const slug = slugEl.dataset.publicCompanySlug;
  const hero = document.querySelector('[data-public-company-hero]');
  const titleEl = document.querySelector('[data-public-company-title]');
  const detailEl = document.querySelector('[data-public-company-detail]');
  const logoSlot = document.querySelector('[data-public-company-logo-slot]');

  fetchPublicCompanies()
    .then((records) => {
      const record = records.find((item) => item.slug === slugify(slug));
      if (!record) {
        updateSeo({ nom: '' }, false);
        if (logoSlot) logoSlot.replaceChildren();
        if (titleEl) titleEl.textContent = 'Entreprise non disponible';
        if (detailEl) detailEl.textContent = 'Cette entreprise n’est pas publiée ou n’existe plus.';
        renderInfo({});
        renderDetailSections({ detailSections: [] });
        renderImages({ images: [] });
        return;
      }
      updateSeo(record, true);
      if (logoSlot) logoSlot.replaceChildren(makeLogoBox(record));
      if (titleEl) titleEl.textContent = record.nom;
      if (detailEl) {
        detailEl.textContent = record.detail || `Découvrez les activités de ${record.nom}.`;
        detailEl.hidden = false;
      }
      if (hero) hero.hidden = false;
      renderInfo(record);
      renderDetailSections(record);
      renderImages(record);
    })
    .catch(() => {
      if (detailEl) detailEl.textContent = 'Impossible de charger cette entreprise pour le moment.';
    });
}

initList();
initDetail();
