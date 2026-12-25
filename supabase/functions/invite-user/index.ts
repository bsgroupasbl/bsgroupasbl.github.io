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
const permissionKeys = new Set([
  'edit_stock', 'create_sale', 'credit_sales', 'view_inventory', 'view_sales',
  'print_invoice', 'restock', 'manage_users', 'manage_companies', 'manage_finance',
  'manage_trash', 'manage_invoices', 'switch_company', 'delete_sale',
  'delete_invoice', 'restore_sale', 'restore_invoice',
  'create_expense', 'view_expenses'
]);

function getCorsHeaders(origin: string | null) {
  const allowedOrigin = origin && allowedOrigins.has(origin) ? origin : 'https://bsgroupasbl.github.io';
  return {
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin'
  };
}

function isAdminRole(value: string) {
  const normalized = value.trim().toLowerCase().replace(/[\s_-]+/g, '');
  return normalized === 'admin' || normalized === 'superadmin';
}

function normalizeRole(value: string) {
  const normalized = value.trim().toLowerCase();
  if (normalized === 'administrateur gestionnaire' || normalized === 'responsable' || normalized === 'manager') return 'manager';
  if (normalized === 'consultant' || normalized === 'consultation' || normalized === 'viewer') return 'viewer';
  if (isAdminRole(normalized)) return 'admin';
  return normalized;
}

function normalizeName(value: string) {
  return value.replace(/\s+/g, ' ').trim();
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

  const authorization = request.headers.get('Authorization');
  if (!authorization) return jsonResponse(request, { error: 'Connexion requise.' }, 401);

  const userClient = createClient(projectUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { autoRefreshToken: false, persistSession: false }
  });
  const adminClient = createClient(projectUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  });

  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData.user) return jsonResponse(request, { error: 'Session invalide. Reconnectez-vous.' }, 401);

  const { data: callerProfile, error: profileError } = await adminClient
    .from('profiles')
    .select('role')
    .eq('user_id', userData.user.id)
    .maybeSingle();
  if (profileError) return jsonResponse(request, { error: 'Vérification du rôle impossible.' }, 500);
  if (!isAdminRole(callerProfile?.role || '')) return jsonResponse(request, { error: 'Réservé à l’administrateur.' }, 403);

  let payload: {
    email?: unknown;
    first_name?: unknown;
    last_name?: unknown;
    company?: unknown;
    role?: unknown;
    permissions?: unknown;
  };
  try {
    payload = await request.json();
  } catch {
    return jsonResponse(request, { error: 'Requête invalide.' }, 400);
  }

  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  const firstName = typeof payload.first_name === 'string' ? normalizeName(payload.first_name) : '';
  const lastName = typeof payload.last_name === 'string' ? normalizeName(payload.last_name) : '';
  const company = typeof payload.company === 'string' ? payload.company : '';
  const role = typeof payload.role === 'string' ? normalizeRole(payload.role) : '';
  const permissions: Record<string, boolean> = {};
  if (payload.permissions && typeof payload.permissions === 'object' && !Array.isArray(payload.permissions)) {
    for (const [key, value] of Object.entries(payload.permissions as Record<string, unknown>)) {
      if (permissionKeys.has(key) && typeof value === 'boolean') permissions[key] = value;
    }
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return jsonResponse(request, { error: 'Adresse e-mail invalide.' }, 400);
  }
  const validName = /^[\p{L}][\p{L} '-]{0,59}$/u;
  if (!validName.test(firstName) || !validName.test(lastName)) {
    return jsonResponse(request, { error: 'Le prénom et le nom doivent contenir entre 1 et 60 lettres.' }, 400);
  }
  const companyRecord = await resolveCompany(adminClient, company);
  if (!companyRecord) {
    return jsonResponse(request, { error: 'Entreprise invalide.' }, 400);
  }
  if (role !== 'manager' && role !== 'viewer') {
    return jsonResponse(request, { error: 'Rôle invalide.' }, 400);
  }

  const { data: existingProfile, error: nameLookupError } = await adminClient
    .from('profiles')
    .select('user_id')
    .ilike('first_name', firstName)
    .ilike('last_name', lastName)
    .maybeSingle();
  if (nameLookupError) return jsonResponse(request, { error: 'Vérification du nom impossible.' }, 500);
  if (existingProfile) return jsonResponse(request, { error: 'Ce prénom et ce nom sont déjà attribués. Vérifiez les informations saisies.' }, 409);

  const { data: inviteData, error: inviteError } = await adminClient.auth.admin.inviteUserByEmail(email, {
    redirectTo: 'https://bsgroupasbl.github.io/stock.html?invite=1'
  });
  if (inviteError || !inviteData.user) {
    return jsonResponse(request, { error: inviteError?.message || 'Invitation impossible.' }, 400);
  }

  const { error: insertError } = await adminClient.from('profiles').insert({
    user_id: inviteData.user.id,
    first_name: firstName,
    last_name: lastName,
    company: companyRecord.company_key,
    sous_compagnie_id: companyRecord.sous_compagnie_id || null,
    role
  });
  if (insertError) {
    await adminClient.auth.admin.deleteUser(inviteData.user.id);
    return jsonResponse(request, { error: 'Le compte invité n’a pas pu recevoir son nom et son rôle.' }, 500);
  }

  if (Object.keys(permissions).length) {
    const rows = Object.entries(permissions).map(([permission_key, allowed]) => ({
      user_id: inviteData.user.id,
      role,
      permission_key,
      allowed
    }));
    const { error: permissionsError } = await adminClient
      .from('user_permissions')
      .upsert(rows, { onConflict: 'user_id,permission_key' });
    if (permissionsError) {
      await adminClient.from('profiles').delete().eq('user_id', inviteData.user.id);
      await adminClient.auth.admin.deleteUser(inviteData.user.id);
      return jsonResponse(request, { error: 'Les accès du compte invité n’ont pas pu être enregistrés.' }, 500);
    }
  }

  return jsonResponse(request, { success: true });
});
