export const PUBLIC_SITE_URL = 'https://bsgroupasbl.github.io';

export function stripAccents(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function normalizeSearchText(value) {
  return stripAccents(value).toLocaleLowerCase('fr').trim();
}

export function slugify(value) {
  return normalizeSearchText(value)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'entreprise';
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const LOGO_POSITIONS = new Set(['center', 'full', 'right', 'left']);
export const SECTION_IMAGE_EMPLACEMENTS = new Set(['apres_titre', 'apres_sous_titre', 'apres_paragraphe']);
export const SECTION_IMAGE_POSITIONS = new Set(['right', 'left', 'center', 'full']);
export const SECTION_IMAGE_DIMENSIONS = new Set([25, 40, 60, 80, 100]);

export function normalizeLogo(raw) {
  if (typeof raw !== 'string' || !raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.src === 'string' && parsed.src.startsWith('data:image/')) {
      return {
        src: parsed.src,
        position: LOGO_POSITIONS.has(parsed.position) ? parsed.position : 'full'
      };
    }
  } catch {}
  if (raw.startsWith('data:image/')) return { src: raw, position: 'full' };
  return null;
}

export function normalizeSectionImages(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((image) => image && typeof image.src === 'string' && image.src.startsWith('data:image/'))
    .slice(0, 3)
    .map((image) => {
      const dimension = Number(image.dimension);
      const normalized = {
        src: image.src,
        emplacement: SECTION_IMAGE_EMPLACEMENTS.has(image.emplacement) ? image.emplacement : 'apres_paragraphe',
        position: SECTION_IMAGE_POSITIONS.has(image.position) ? image.position : 'full'
      };
      if (SECTION_IMAGE_DIMENSIONS.has(dimension)) normalized.dimension = dimension;
      return normalized;
    });
}

export function normalizeDetailSections(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => ({
      titre: String(item?.titre || '').trim(),
      sous_titre: String(item?.sous_titre || '').trim(),
      paragraphe: String(item?.paragraphe || '').trim(),
      images: normalizeSectionImages(item?.images)
    }))
    .filter((section) => section.titre || section.sous_titre || section.paragraphe || section.images.length);
}

export function buildPublicCompanies(sousCompagnies, companies) {
  const activeCompanies = Array.isArray(companies) ? companies.filter((company) => company.actif !== false) : [];
  const byId = new Map();
  const bySlug = new Map();
  for (const company of activeCompanies) {
    if (company.sous_compagnie_id) byId.set(company.sous_compagnie_id, company);
    bySlug.set(slugify(company.nom), company);
  }
  const results = [];
  for (const row of Array.isArray(sousCompagnies) ? sousCompagnies : []) {
    if (row.visible_publiquement !== true) continue;
    const company = byId.get(row.id) || bySlug.get(slugify(row.nom)) || null;
    const address = [row.avenue, row.quartier, row.commune, row.ville, row.province, row.pays]
      .map((part) => String(part || '').trim())
      .filter(Boolean)
      .join(', ');
    results.push({
      slug: slugify(row.nom),
      nom: String(row.nom || '').trim(),
      detail: String(company?.invoice_description || '').trim(),
      compagnieMere: String(row.compagnie_mere || 'BS TEAM'),
      categorie: String(row.categorie || '').trim(),
      sousCategorie: String(row.sous_categorie || '').trim(),
      telephone: String(row.public_phone || '').trim(),
      adresse: address,
      avenue: String(row.avenue || '').trim(),
      ville: String(row.ville || '').trim(),
      province: String(row.province || '').trim(),
      pays: String(row.pays || '').trim(),
      logo: normalizeLogo(row.logo),
      detailSections: normalizeDetailSections(row.detail_sections)
    });
  }
  return results.sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
}

export function filterPublicCompanies(records, term) {
  const needle = normalizeSearchText(term);
  if (!needle) return records;
  return records.filter((record) => normalizeSearchText([
    record.nom,
    record.detail,
    record.categorie,
    record.sousCategorie,
    record.adresse
  ].join(' ')).includes(needle));
}

export function companyPageUrl(slug) {
  return `./${encodeURIComponent(slug)}/`;
}
