import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../supabase-config.js';
import { buildPublicCompanies, escapeHtml, LOGO_POSITIONS, PUBLIC_SITE_URL, SECTION_IMAGE_DIMENSIONS } from '../public-companies-data.js';

const rootDir = fileURLToPath(new URL('..', import.meta.url));
const entrepriseDir = path.join(rootDir, 'entreprise');

async function fetchTable(table, select, extra = '') {
  const url = `${SUPABASE_URL.replace(/\/+$/, '')}/rest/v1/${table}?select=${encodeURIComponent(select)}${extra}`;
  const response = await fetch(url, {
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`
    }
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`${table}: HTTP ${response.status} ${text}`);
  }
  return response.json();
}

function seoScript(data) {
  return `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
}

function layout({ title, description, ogImage, canonical, body, root, jsonLd }) {
  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="theme-color" content="#17313a">
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}">
  <link rel="canonical" href="${escapeHtml(canonical)}">
  <meta property="og:type" content="website">
  <meta property="og:locale" content="fr_CD">
  <meta property="og:site_name" content="BS TEAM">
  <meta property="og:title" content="${escapeHtml(title)}">
  <meta property="og:description" content="${escapeHtml(description)}">
  <meta property="og:image" content="${escapeHtml(ogImage)}">
  <link rel="stylesheet" href="${root}public-companies.css?v=public-companies-8">
  ${jsonLd}
</head>
<body class="public-companies-body" data-public-root="${root}">
${body}
  <script type="module" src="${root}public-companies.js?v=public-companies-8"></script>
</body>
</html>
`;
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

function logoBanner(record) {
  const logo = resolveLogo(record);
  if (!logo) return '';
  return `<div class="public-company-logo-box"><img src="${escapeHtml(logo.src)}" alt="Logo ${escapeHtml(record.nom)}"></div>`;
}

function detailLogoHtml(record) {
  const logo = resolveLogo(record);
  if (!logo) return '';
  return `<div class="public-company-detail-logo position-${logo.position}"><img src="${escapeHtml(logo.src)}" alt="Logo ${escapeHtml(record.nom)}"></div>`;
}

export function listingPage(records) {
  const cards = records.map((record) => {
    const slug = encodeURIComponent(record.slug);
    const pageUrl = `${PUBLIC_SITE_URL}/entreprise/${slug}/`;
    return `      <div class="public-company-card" data-public-company-card>
        ${logoBanner(record)}
        <div class="public-company-card-body">
          <span class="public-company-meta">${escapeHtml([record.categorie, record.sousCategorie, record.compagnieMere].filter(Boolean).join(' · '))}</span>
          <h2>${escapeHtml(record.nom)}</h2>
          <p>${escapeHtml(record.detail || record.adresse || 'Découvrez cette entreprise.')}</p>
          <div class="public-company-card-links">
            <a class="public-company-open" href="./${slug}/">Ouvrir la page ${escapeHtml(record.nom)} <span aria-hidden="true">↗</span></a>
            <button type="button" class="public-company-share" data-share-name="${escapeHtml(record.nom)}" data-share-url="${escapeHtml(pageUrl)}" aria-label="Partager le lien de l’entreprise">Partager le lien de l’entreprise</button>
          </div>
        </div>
      </div>`;
  }).join('\n');
  const body = `  <main class="public-companies-wrap">
    <a class="public-companies-breadcrumb" href="../index.html#activites"><span aria-hidden="true">←</span> Retour au site BS GROUP</a>
    <p class="public-companies-eyebrow">Nos activités · BS TEAM</p>
    <h1 class="public-companies-title">Nos entreprises</h1>
    <p class="public-companies-intro">Découvrez les entreprises publiques du groupe BS TEAM : leur activité, leur localisation et leurs produits.</p>
    <input class="public-companies-search" type="search" data-public-companies-search placeholder="Rechercher une entreprise" aria-label="Rechercher une entreprise">
    <div class="public-companies-grid" data-public-companies-list>
${cards}
    </div>
    <p class="public-companies-empty" data-public-companies-empty${records.length ? ' hidden' : ''}>Aucune entreprise n’est publiée pour le moment.</p>
    <div class="public-company-actions">
      <a class="public-company-action" href="../bs-team-login.html?org=bs-team">Connexion à BS TEAM <span aria-hidden="true">→</span></a>
      <a class="public-company-action secondary" href="../index.html#activites">Retour au site</a>
    </div>
    <footer class="public-companies-footer">BS TEAM · Christ en nous, l’espérance de la gloire.</footer>
  </main>`;
  return layout({
    title: 'Nos entreprises | BS TEAM',
    description: 'Découvrez les entreprises publiques du groupe BS TEAM : activités, adresses et produits.',
    ogImage: `${PUBLIC_SITE_URL}/BS%20TEAM.png`,
    canonical: `${PUBLIC_SITE_URL}/entreprise/`,
    body,
    root: '../',
    jsonLd: seoScript({
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: 'Nos entreprises | BS TEAM',
      url: `${PUBLIC_SITE_URL}/entreprise/`
    })
  });
}

function sectionImagesForSlot(images, slot, alt) {
  return (Array.isArray(images) ? images : [])
    .filter((image) => image.emplacement === slot)
    .map((image) => {
      const dim = Number(image.dimension);
      const dimClass = SECTION_IMAGE_DIMENSIONS.has(dim) ? ` dimension-${dim}` : '';
      return `        <div class="public-company-section-image position-${escapeHtml(image.position)}${dimClass}"><img src="${escapeHtml(image.src)}" alt="${escapeHtml(alt)}"></div>`;
    })
    .join('\n');
}

export function renderDetailSections(record) {
  const sections = Array.isArray(record.detailSections) ? record.detailSections : [];
  if (!sections.length) return '    <section class="public-company-detail-sections" data-public-company-sections hidden></section>';
  const alt = [record.nom, record.compagnieMere].filter(Boolean).join(' · ');
  const articles = sections.map((section) => {
    const lines = [];
    if (section.titre) lines.push(`        <h2>${escapeHtml(section.titre)}</h2>`);
    lines.push(sectionImagesForSlot(section.images, 'apres_titre', alt));
    if (section.sous_titre) lines.push(`        <h3>${escapeHtml(section.sous_titre)}</h3>`);
    lines.push(sectionImagesForSlot(section.images, 'apres_sous_titre', alt));
    if (section.paragraphe) lines.push(`        <p>${escapeHtml(section.paragraphe).replace(/\r?\n/g, '<br>')}</p>`);
    lines.push(sectionImagesForSlot(section.images, 'apres_paragraphe', alt));
    return `      <article class="public-company-detail-section">\n${lines.filter(Boolean).join('\n')}\n      </article>`;
  });
  return `    <section class="public-company-detail-sections" data-public-company-sections>\n${articles.join('\n')}\n    </section>`;
}

export function companyPage(record) {
  const canonical = `${PUBLIC_SITE_URL}/entreprise/${encodeURIComponent(record.slug)}/`;
  const description = record.detail || `Découvrez ${record.nom}, entreprise du groupe BS TEAM à Goma.`;
  const image = resolveLogo(record)?.src || `${PUBLIC_SITE_URL}/BS%20TEAM.png`;
  const infoItems = [
    ['Catégorie', [record.categorie, record.sousCategorie].filter(Boolean).join(' · ')],
    ['Adresse', record.adresse],
    ['Téléphone', record.telephone]
  ].filter(([, value]) => value);
  const infoHtml = infoItems.length ? `    <section class="public-company-info" data-public-company-info>
${infoItems.map(([label, value]) => `      <div class="public-company-info-item"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`).join('\n')}
    </section>` : '    <section class="public-company-info" data-public-company-info hidden></section>';
  const detailSectionsHtml = renderDetailSections(record);
  const body = `  <main class="public-companies-wrap" data-public-company-slug="${escapeHtml(record.slug)}">
    <a class="public-companies-breadcrumb" href="../index.html"><span aria-hidden="true">←</span> Toutes les entreprises</a>
    <section class="public-company-hero" data-public-company-hero>
      <div data-public-company-logo-slot>${detailLogoHtml(record)}</div>
      <div class="public-company-hero-copy">
        <p class="public-companies-eyebrow">${escapeHtml([record.compagnieMere, record.categorie].filter(Boolean).join(' · '))}</p>
        <h1 data-public-company-title>${escapeHtml(record.nom)}</h1>
        <p data-public-company-detail>${escapeHtml(description)}</p>
      </div>
    </section>
${infoHtml}
${detailSectionsHtml}
    <div class="public-company-actions">
      <a class="public-company-action" href="../../bs-team-login.html?org=bs-team">Connexion à BS TEAM <span aria-hidden="true">→</span></a>
      <a class="public-company-action secondary" href="../index.html">Toutes les entreprises</a>
    </div>
    <footer class="public-companies-footer">BS TEAM · Christ en nous, l’espérance de la gloire.</footer>
  </main>`;
  const jsonLdData = {
    '@context': 'https://schema.org',
    '@type': 'LocalBusiness',
    name: record.nom,
    description,
    url: canonical,
    image,
    ...(record.telephone ? { telephone: record.telephone } : {}),
    ...(record.adresse ? {
      address: {
        '@type': 'PostalAddress',
        ...(record.avenue ? { streetAddress: record.avenue } : {}),
        ...(record.ville ? { addressLocality: record.ville } : {}),
        ...(record.province ? { addressRegion: record.province } : {}),
        addressCountry: record.pays || 'CD'
      }
    } : {})
  };
  return layout({
    title: `${record.nom} | BS TEAM`,
    description,
    ogImage: image,
    canonical,
    body,
    root: '../../',
    jsonLd: seoScript(jsonLdData)
  });
}

function sitemap(records) {
  const lastmod = new Date().toISOString().slice(0, 10);
  const urls = [
    `${PUBLIC_SITE_URL}/`,
    `${PUBLIC_SITE_URL}/index.html`,
    `${PUBLIC_SITE_URL}/bs-team-login.html`,
    `${PUBLIC_SITE_URL}/entreprise/`,
    ...records.map((record) => `${PUBLIC_SITE_URL}/entreprise/${encodeURIComponent(record.slug)}/`)
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((url) => `  <url><loc>${escapeHtml(url)}</loc><lastmod>${lastmod}</lastmod></url>`).join('\n')}
</urlset>
`;
}

async function main() {
  const [sousCompagnies, companies] = await Promise.all([
    fetchTable('sous_compagnies', '*', '&visible_publiquement=eq.true&order=nom'),
    fetchTable('companies', 'company_key,nom,compagnie_mere,actif,invoice_description,sous_compagnie_id', '&actif=eq.true')
  ]);
  const records = buildPublicCompanies(sousCompagnies, companies);
  const usedSlugs = new Set();
  for (const record of records) {
    let candidate = record.slug || 'entreprise';
    let suffix = 2;
    while (usedSlugs.has(candidate)) {
      candidate = `${record.slug}-${suffix}`;
      suffix += 1;
    }
    usedSlugs.add(candidate);
    record.slug = candidate;
  }
  await fs.rm(entrepriseDir, { recursive: true, force: true });
  await fs.mkdir(entrepriseDir, { recursive: true });
  await fs.writeFile(path.join(entrepriseDir, 'index.html'), listingPage(records), 'utf8');
  for (const record of records) {
    const dir = path.join(entrepriseDir, record.slug);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'index.html'), companyPage(record), 'utf8');
  }
  await fs.writeFile(path.join(rootDir, 'sitemap.xml'), sitemap(records), 'utf8');
  console.log(`Generated ${records.length} public company page(s) and sitemap.xml.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
