import { buildPublicCompanies, filterPublicCompanies, LOGO_POSITIONS, SECTION_IMAGE_DIMENSIONS, slugify } from './public-companies-data.js';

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

function resolveLogo(record) {
  const logo = record?.logo;
  if (!logo) return null;
  if (typeof logo === 'string') {
    const value = logo.trim();
    return value.startsWith('data:image/') ? { src: value, position: 'full' } : null;
  }
  if (typeof logo.src === 'string' && logo.src.startsWith('data:image/')) {
    return {
      src: logo.src,
      position: LOGO_POSITIONS.has(logo.position) ? logo.position : 'full'
    };
  }
  return null;
}

function makeLogoBox(record, extraClass = '') {
  const logo = resolveLogo(record);
  if (!logo) return null;
  const box = document.createElement('div');
  box.className = `public-company-logo-box${extraClass ? ` ${extraClass}` : ''}`;
  const img = document.createElement('img');
  img.src = logo.src;
  img.alt = `Logo ${record.nom}`;
  box.append(img);
  return box;
}

function makeDetailLogo(record) {
  const logo = resolveLogo(record);
  if (!logo) return null;
  const box = document.createElement('div');
  box.className = `public-company-detail-logo position-${logo.position}`;
  const img = document.createElement('img');
  img.src = logo.src;
  img.alt = `Logo ${record.nom}`;
  box.append(img);
  return box;
}

async function shareCompany(name, url) {
  const text = `${name} — ${url}`;
  const isTouchDevice = window.matchMedia('(hover: none)').matches || navigator.maxTouchPoints > 0;
  if (isTouchDevice && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: name, text: `${name} — BS TEAM`, url });
      return;
    } catch (error) {
      if (error?.name === 'AbortError') return;
    }
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
}

function renderCard(record) {
  const slug = encodeURIComponent(record.slug);
  const pageUrl = new URL(`./${slug}/`, document.baseURI).href;
  const card = document.createElement('div');
  card.className = 'public-company-card';
  card.dataset.publicCompanyCard = '';
  const body = document.createElement('div');
  body.className = 'public-company-card-body';
  const meta = document.createElement('span');
  meta.className = 'public-company-meta';
  meta.textContent = [record.categorie, record.sousCategorie, record.compagnieMere]
    .filter(Boolean)
    .join(' · ');
  const title = document.createElement('h2');
  title.textContent = record.nom;
  const detail = document.createElement('p');
  detail.textContent = record.detail || record.adresse || 'Découvrez cette entreprise.';
  const links = document.createElement('div');
  links.className = 'public-company-card-links';
  const open = document.createElement('a');
  open.className = 'public-company-open';
  open.href = `./${slug}/`;
  open.textContent = `Ouvrir la page ${record.nom} ↗`;
  const share = document.createElement('button');
  share.type = 'button';
  share.className = 'public-company-share';
  share.textContent = 'Partager le lien de l’entreprise';
  share.setAttribute('aria-label', 'Partager le lien de l’entreprise');
  share.dataset.shareName = record.nom;
  share.dataset.shareUrl = pageUrl;
  links.append(open, share);
  body.append(meta, title, detail, links);
  const logo = makeLogoBox(record);
  if (logo) card.append(logo);
  card.append(body);
  return card;
}

function initList() {
  const listEl = document.querySelector('[data-public-companies-list]');
  if (!listEl) return;
  const searchEl = document.querySelector('[data-public-companies-search]');
  const emptyEl = document.querySelector('[data-public-companies-empty]');
  let records = [];
  let term = '';

  listEl.addEventListener('click', (event) => {
    const button = event.target.closest('.public-company-share');
    if (!button) return;
    event.preventDefault();
    event.stopPropagation();
    shareCompany(button.dataset.shareName || '', button.dataset.shareUrl || window.location.href);
  });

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
  const logoSrc = available ? (resolveLogo(record)?.src || FALLBACK_LOGO) : FALLBACK_LOGO;
  setMeta('meta[property="og:image"]', logoSrc);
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
      image: logoSrc,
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
  const alt = [record.nom, record.compagnieMere].filter(Boolean).join(' · ');
  for (const section of sections) {
    const appendImages = (article, slot) => {
      for (const image of (Array.isArray(section.images) ? section.images : []).filter((item) => item.emplacement === slot)) {
        const box = document.createElement('div');
        const dim = Number(image.dimension);
        const dimClass = SECTION_IMAGE_DIMENSIONS.has(dim) ? ` dimension-${dim}` : '';
        box.className = `public-company-section-image position-${image.position}${dimClass}`;
        const img = document.createElement('img');
        img.src = image.src;
        img.alt = alt;
        box.append(img);
        article.append(box);
      }
    };
    const article = document.createElement('article');
    article.className = 'public-company-detail-section';
    if (section.titre) {
      const h2 = document.createElement('h2');
      h2.textContent = section.titre;
      article.append(h2);
    }
    appendImages(article, 'apres_titre');
    if (section.sous_titre) {
      const h3 = document.createElement('h3');
      h3.textContent = section.sous_titre;
      article.append(h3);
    }
    appendImages(article, 'apres_sous_titre');
    if (section.paragraphe) {
      const p = document.createElement('p');
      p.textContent = section.paragraphe;
      article.append(p);
    }
    appendImages(article, 'apres_paragraphe');
    container.append(article);
  }
  container.hidden = false;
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
        return;
      }
      updateSeo(record, true);
      const detailLogo = makeDetailLogo(record);
      if (logoSlot) logoSlot.replaceChildren(...(detailLogo ? [detailLogo] : []));
      if (titleEl) titleEl.textContent = record.nom;
      if (detailEl) {
        detailEl.textContent = record.detail || `Découvrez les activités de ${record.nom}.`;
        detailEl.hidden = false;
      }
      if (hero) hero.hidden = false;
      renderInfo(record);
      renderDetailSections(record);
    })
    .catch(() => {
      if (detailEl) detailEl.textContent = 'Impossible de charger cette entreprise pour le moment.';
    });
}

initList();
initDetail();
