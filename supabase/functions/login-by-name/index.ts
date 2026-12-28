import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const projectUrl = Deno.env.get('SUPABASE_URL')!;
const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const allowedOrigins = new Set([
  'https://bsgroupasbl.github.io',
  'http://localhost:5500',
  'http://127.0.0.1:5500',
  'http://localhost:5501',
  'http://127.0.0.1:5501'
]);
const builtinCompanies = new Set(['print', 'cafe', 'pharma', 'tech']);

function isAdminRole(value: string) {
  const normalized = String(value || '').trim().toLowerCase().replace(/[\s_-]+/g, '');
  return normalized === 'admin' || normalized === 'superadmin';
}

function getCorsHeaders(origin: string | null) {
  const allowedOrigin = origin && allowedOrigins.has(origin) ? origin : 'https://bsgroupasbl.github.io';
  return {
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin'
  };
}

function jsonResponse(request: Request, body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...getCorsHeaders(request.headers.get('Origin')), 'Content-Type': 'application/json' }
  });
}

async function resolveCompany(adminClient: ReturnType<typeof createClient>, raw: string) {
  const value = raw.trim();
  if (!value) return null;
  const columns = 'company_key, nom, sous_compagnie_id, actif';
  const { data: byKey } = await adminClient
    .from('companies')
    .select(columns)
    .eq('company_key', value)
    .maybeSingle();
  if (byKey) return byKey.actif === false ? null : byKey;
  const { data: byName } = await adminClient
    .from('companies')
    .select(columns)
    .ilike('nom', value)
    .limit(1)
    .maybeSingle();
  if (byName) return byName.actif === false ? null : byName;
  if (builtinCompanies.has(value.toLowerCase())) {
    return { company_key: value.toLowerCase(), nom: value, sous_compagnie_id: null, actif: true };
  }
  return null;
}

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: getCorsHeaders(request.headers.get('Origin')) });
  if (request.method !== 'POST') return jsonResponse(request, { error: 'Méthode non autorisée.' }, 405);

  let payload: {
    full_name?: unknown;
    first_name?: unknown;
    last_name?: unknown;
    company?: unknown;
    sous_compagnie?: unknown;
    password?: unknown;
  };
  try {
    payload = await request.json();
  } catch {
    return jsonResponse(request, { error: 'Nom, entreprise ou mot de passe incorrect.' }, 401);
  }

  const isLegacyPayload = typeof payload.full_name !== 'string'
    && typeof payload.first_name === 'string'
    && typeof payload.last_name === 'string';
  const fullName = typeof payload.full_name === 'string' ? payload.full_name.trim().replace(/\s+/g, ' ') : '';
  const firstName = typeof payload.first_name === 'string' ? payload.first_name.trim() : '';
  const lastName = typeof payload.last_name === 'string' ? payload.last_name.trim() : '';
  const companyValue = typeof payload.company === 'string' ? payload.company : '';
  const sousCompagnieName = typeof payload.sous_compagnie === 'string' ? payload.sous_compagnie.trim() : '';
  const password = typeof payload.password === 'string' ? payload.password : '';
  const validName = /^[\p{L}][\p{L} '-]{0,59}$/u;
  const validFullName = /^[\p{L}][\p{L} '-]{1,120}$/u;
  let nameCandidates: { firstName: string; lastName: string }[] = [];
  if (isLegacyPayload) {
    if (validName.test(firstName) && validName.test(lastName)) nameCandidates = [{ firstName, lastName }];
  } else if (validFullName.test(fullName)) {
    const nameParts = fullName.split(' ');
    nameCandidates = nameParts.flatMap((_, index) => {
      if (index === 0) return [];
      const candidateFirstName = nameParts.slice(0, index).join(' ');
      const candidateLastName = nameParts.slice(index).join(' ');
      return validName.test(candidateFirstName) && validName.test(candidateLastName)
        ? [{ firstName: candidateFirstName, lastName: candidateLastName }]
        : [];
    });
  }
  if (nameCandidates.length === 0 || password.length < 1 || password.length > 256) {
    return jsonResponse(request, { error: 'Nom, entreprise ou mot de passe incorrect.' }, 401);
  }
  if (!isLegacyPayload && !companyValue) {
    return jsonResponse(request, { error: 'Nom, entreprise ou mot de passe incorrect.' }, 401);
  }

  const adminClient = createClient(projectUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  });
  const loginClient = createClient(projectUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  });

  const company = companyValue ? await resolveCompany(adminClient, companyValue) : null;
  if (companyValue && !company) {
    return jsonResponse(request, { error: 'Nom, entreprise ou mot de passe incorrect.' }, 401);
  }

  let sousCompagnieId: string | null = company?.sous_compagnie_id ?? null;
  if (sousCompagnieName) {
    const { data: sc } = await adminClient
      .from('sous_compagnies')
      .select('id')
      .ilike('nom', sousCompagnieName)
      .maybeSingle();
    sousCompagnieId = sc?.id ?? sousCompagnieId;
    if (!sousCompagnieId) {
      return jsonResponse(request, { error: 'Nom, entreprise ou mot de passe incorrect.' }, 401);
    }
  }

  const profiles: { user_id: string; company: string | null; role: string; sous_compagnie_id: string | null }[] = [];
  for (const { firstName, lastName } of nameCandidates) {
    const { data: candidateProfiles, error: profileError } = await adminClient
      .from('profiles')
      .select('user_id, company, role, sous_compagnie_id')
      .ilike('first_name', firstName)
      .ilike('last_name', lastName);
    if (profileError) {
      return jsonResponse(request, { error: 'Impossible de vérifier le compte pour le moment.' }, 500);
    }
    profiles.push(...(candidateProfiles || []));
  }

  const matchingProfiles = new Map<string, { user_id: string; company: string | null; role: string; sous_compagnie_id: string | null }>();
  for (const profile of profiles || []) {
    if (sousCompagnieId) {
      if (profile.sous_compagnie_id === sousCompagnieId || isAdminRole(profile.role)) matchingProfiles.set(profile.user_id, profile);
    } else if (company) {
      if (isAdminRole(profile.role) || profile.company === company.company_key) matchingProfiles.set(profile.user_id, profile);
    } else if (isLegacyPayload) {
      matchingProfiles.set(profile.user_id, profile);
    }
  }
  if (matchingProfiles.size !== 1) {
    return jsonResponse(request, { error: 'Nom, entreprise ou mot de passe incorrect.' }, 401);
  }
  const profile = matchingProfiles.values().next().value as {
    user_id: string;
    company: string | null;
    role: string;
    sous_compagnie_id: string | null;
  } | undefined;
  if (!profile) {
    return jsonResponse(request, { error: 'Nom, entreprise ou mot de passe incorrect.' }, 401);
  }
  if (!isAdminRole(profile.role) && profile.company) {
    const profileCompany = await resolveCompany(adminClient, profile.company);
    if (!profileCompany) {
      return jsonResponse(request, { error: 'Nom, entreprise ou mot de passe incorrect.' }, 401);
    }
  }

  const { data: authUser, error: authUserError } = await adminClient.auth.admin.getUserById(profile.user_id);
  if (authUserError) {
    return jsonResponse(request, { error: 'Impossible de vérifier le compte pour le moment.' }, 500);
  }
  const email = authUser.user?.email;
  if (!email) {
    return jsonResponse(request, { error: 'Nom, entreprise ou mot de passe incorrect.' }, 401);
  }

  const { data: login, error: loginError } = await loginClient.auth.signInWithPassword({ email, password });
  if (loginError || !login.session) {
    if (loginError?.code === 'email_not_confirmed'
      || String(loginError?.message || '').toLowerCase().includes('email not confirmed')) {
      return jsonResponse(request, { error: 'Nom, entreprise ou mot de passe incorrect.' }, 401);
    }
    return jsonResponse(request, { error: 'Nom, entreprise ou mot de passe incorrect.' }, 401);
  }

  return jsonResponse(request, {
    session: {
      access_token: login.session.access_token,
      refresh_token: login.session.refresh_token
    }
  });
});
