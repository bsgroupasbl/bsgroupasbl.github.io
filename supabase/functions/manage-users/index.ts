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
const validRoles = new Set(['admin', 'manager', 'viewer']);

function isAdminRole(value: string) {
  const normalized = String(value || '').trim().toLowerCase().replace(/[\s_-]+/g, '');
  return normalized === 'admin' || normalized === 'superadmin';
}

function normalizeRole(value: string) {
  const normalized = String(value || '').trim().toLowerCase();
  if (normalized === 'administrateur gestionnaire' || normalized === 'responsable' || normalized === 'manager') return 'manager';
  if (normalized === 'consultant' || normalized === 'consultation' || normalized === 'viewer') return 'viewer';
  if (isAdminRole(normalized)) return 'admin';
  return normalized;
}
const permissionKeys = new Set([
  'edit_stock', 'create_sale', 'credit_sales', 'view_inventory', 'view_sales',
  'print_invoice', 'restock', 'manage_users', 'manage_companies', 'manage_finance',
  'manage_trash', 'manage_invoices', 'switch_company', 'delete_sale',
  'delete_invoice', 'restore_sale', 'restore_invoice',
  'create_expense', 'view_expenses'
]);

type AuthUser = {
  id: string;
  email?: string;
  banned_until?: string | null;
  created_at?: string;
  last_sign_in_at?: string;
};

type UserProfile = {
  user_id: string;
  first_name: string | null;
  last_name: string | null;
  company: string | null;
  role: string;
  sous_compagnie_id?: string | null;
  permissions?: Record<string, boolean>;
};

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

function isActive(user: AuthUser) {
  return !user.banned_until || new Date(user.banned_until).getTime() <= Date.now();
}

async function listAuthUsers(adminClient: ReturnType<typeof createClient>) {
  const users: AuthUser[] = [];
  for (let page = 1; ; page += 1) {
    const { data, error } = await adminClient.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) return { users: null, error };
    const pageUsers = data.users.map((user) => ({
      id: user.id,
      email: user.email,
      banned_until: user.banned_until,
      created_at: user.created_at,
      last_sign_in_at: user.last_sign_in_at
    }));
    users.push(...pageUsers);
    if (pageUsers.length < 1000) break;
  }
  return { users, error: null };
}

async function hasAnotherActiveAdmin(
  adminClient: ReturnType<typeof createClient>,
  targetId: string
) {
  const { data: profiles, error: profilesError } = await adminClient
    .from('profiles')
    .select('user_id, role')
    .neq('user_id', targetId);
  if (profilesError) return { allowed: false, error: 'Impossible de vérifier les administrateurs actifs.' };

  const adminIds = new Set((profiles || []).filter((profile) => isAdminRole(profile.role)).map((profile) => profile.user_id));
  if (adminIds.size === 0) return { allowed: false, error: 'Impossible de retirer le dernier administrateur actif.' };

  const { users, error } = await listAuthUsers(adminClient);
  if (error || !users) return { allowed: false, error: 'Impossible de vérifier les comptes administrateurs.' };
  const activeAdminExists = users.some((user) => adminIds.has(user.id) && isActive(user));
  return activeAdminExists
    ? { allowed: true, error: '' }
    : { allowed: false, error: 'Il faut conserver au moins un autre administrateur actif.' };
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
  const { data: authData, error: authError } = await userClient.auth.getUser();
  if (authError || !authData.user) return jsonResponse(request, { error: 'Session invalide. Reconnectez-vous.' }, 401);

  const { data: callerProfile, error: callerProfileError } = await adminClient
    .from('profiles')
    .select('role')
    .eq('user_id', authData.user.id)
    .maybeSingle();
  if (callerProfileError) return jsonResponse(request, { error: 'Vérification du rôle impossible.' }, 500);
  if (!isAdminRole(callerProfile?.role || '')) return jsonResponse(request, { error: 'Réservé à l’administrateur.' }, 403);

  let payload: {
    action?: unknown;
    user_id?: unknown;
    email?: unknown;
    first_name?: unknown;
    last_name?: unknown;
    company?: unknown;
    role?: unknown;
    permissions?: unknown;
    active?: unknown;
    password?: unknown;
  };
  try {
    payload = await request.json();
  } catch {
    return jsonResponse(request, { error: 'Requête invalide.' }, 400);
  }

  if (payload.action === 'list') {
    const [{ data: profiles, error: profilesError }, authUsersResult, permissionsResult] = await Promise.all([
      adminClient.from('profiles').select('user_id, first_name, last_name, company, role, sous_compagnie_id').order('last_name'),
      listAuthUsers(adminClient),
      adminClient.from('user_permissions').select('user_id, permission_key, allowed')
    ]);
    if (profilesError || authUsersResult.error || !profiles || !authUsersResult.users) {
      return jsonResponse(request, { error: 'Impossible de charger la liste des utilisateurs.' }, 500);
    }

    const permissionsByUser = new Map<string, Record<string, boolean>>();
    for (const row of permissionsResult.data || []) {
      if (!permissionKeys.has(row.permission_key)) continue;
      const current = permissionsByUser.get(row.user_id) || {};
      current[row.permission_key] = Boolean(row.allowed);
      permissionsByUser.set(row.user_id, current);
    }

    const authUsers = new Map<string, AuthUser>();
    for (const user of authUsersResult.users) authUsers.set(user.id, user);
    const users = profiles.flatMap((profile: UserProfile) => {
      const authUser = authUsers.get(profile.user_id);
      if (!authUser) return [];
      return [{
        id: profile.user_id,
        first_name: profile.first_name || '',
        last_name: profile.last_name || '',
        email: authUser.email || '',
        company: profile.company,
        sous_compagnie_id: profile.sous_compagnie_id || null,
        role: normalizeRole(profile.role),
        permissions: permissionsByUser.get(profile.user_id) || {},
        active: isActive(authUser),
        created_at: authUser.created_at || '',
        last_sign_in_at: authUser.last_sign_in_at || ''
      }];
    });
    return jsonResponse(request, { users });
  }

  const userId = typeof payload.user_id === 'string' ? payload.user_id : '';
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId)) {
    return jsonResponse(request, { error: 'Utilisateur invalide.' }, 400);
  }
  const { data: targetProfile, error: targetProfileError } = await adminClient
    .from('profiles')
    .select('user_id, first_name, last_name, company, role, sous_compagnie_id')
    .eq('user_id', userId)
    .maybeSingle();
  if (targetProfileError) return jsonResponse(request, { error: 'Impossible de vérifier le profil utilisateur.' }, 500);
  if (!targetProfile) return jsonResponse(request, { error: 'Utilisateur introuvable.' }, 404);

  if (payload.action === 'update') {
    const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
    const firstName = typeof payload.first_name === 'string' ? payload.first_name.replace(/\s+/g, ' ').trim() : '';
    const lastName = typeof payload.last_name === 'string' ? payload.last_name.replace(/\s+/g, ' ').trim() : '';
    const role = typeof payload.role === 'string' ? normalizeRole(payload.role) : '';
    const submittedCompany = typeof payload.company === 'string' ? payload.company : '';
    const company = role === 'admin' ? null : submittedCompany;
    const permissions: Record<string, boolean> = {};
    if (payload.permissions && typeof payload.permissions === 'object' && !Array.isArray(payload.permissions)) {
      for (const [key, value] of Object.entries(payload.permissions as Record<string, unknown>)) {
        if (permissionKeys.has(key) && typeof value === 'boolean') permissions[key] = value;
      }
    }
    const validName = /^[\p{L}][\p{L} '-]{0,59}$/u;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return jsonResponse(request, { error: 'Adresse e-mail invalide.' }, 400);
    if (!validName.test(firstName) || !validName.test(lastName)) return jsonResponse(request, { error: 'Le prénom et le nom doivent contenir entre 1 et 60 lettres.' }, 400);
    if (!validRoles.has(role)) return jsonResponse(request, { error: 'Rôle invalide.' }, 400);
    const companyRecord = role === 'admin' ? null : await resolveCompany(adminClient, String(company));
    if (role !== 'admin' && !companyRecord) return jsonResponse(request, { error: 'Emplacement invalide.' }, 400);
    if (userId === authData.user.id && role !== 'admin') {
      return jsonResponse(request, { error: 'Vous ne pouvez pas retirer votre propre rôle administrateur.' }, 400);
    }

    if (isAdminRole(targetProfile.role) && role !== 'admin') {
      const check = await hasAnotherActiveAdmin(adminClient, userId);
      if (!check.allowed) return jsonResponse(request, { error: check.error }, 409);
    }

    const { data: profiles, error: nameError } = await adminClient
      .from('profiles')
      .select('user_id, first_name, last_name')
      .neq('user_id', userId);
    if (nameError) return jsonResponse(request, { error: 'Impossible de vérifier les noms des utilisateurs.' }, 500);
    const normalizedName = `${firstName} ${lastName}`.toLocaleLowerCase();
    const duplicateName = (profiles || []).some((profile) =>
      `${String(profile.first_name || '').trim()} ${String(profile.last_name || '').trim()}`
        .replace(/\s+/g, ' ')
        .toLocaleLowerCase() === normalizedName
    );
    if (duplicateName) return jsonResponse(request, { error: 'Ce prénom et ce nom sont déjà attribués à un autre compte.' }, 409);

    const { data: existingAuthUser, error: existingAuthError } = await adminClient.auth.admin.getUserById(userId);
    if (existingAuthError || !existingAuthUser.user) return jsonResponse(request, { error: 'Utilisateur Auth introuvable.' }, 404);
    const previousProfile = {
      first_name: targetProfile.first_name,
      last_name: targetProfile.last_name,
      company: targetProfile.company,
      role: targetProfile.role,
      sous_compagnie_id: targetProfile.sous_compagnie_id
    };
    const { error: profileUpdateError } = await adminClient
      .from('profiles')
      .update({
        first_name: firstName,
        last_name: lastName,
        company: companyRecord?.company_key ?? null,
        sous_compagnie_id: companyRecord?.sous_compagnie_id ?? null,
        role
      })
      .eq('user_id', userId);
    if (profileUpdateError) return jsonResponse(request, { error: 'Les données du profil n’ont pas pu être enregistrées.' }, 400);

    if (Object.keys(permissions).length) {
      const rows = Object.entries(permissions).map(([permission_key, allowed]) => ({
        user_id: userId,
        role,
        permission_key,
        allowed
      }));
      const { error: permissionsError } = await adminClient
        .from('user_permissions')
        .upsert(rows, { onConflict: 'user_id,permission_key' });
      if (permissionsError) {
        await adminClient.from('profiles').update(previousProfile).eq('user_id', userId);
        return jsonResponse(request, { error: 'Les accès de l’utilisateur n’ont pas pu être enregistrés.' }, 400);
      }
    }

    if (email !== (existingAuthUser.user.email || '').toLowerCase()) {
      const { error: authUpdateError } = await adminClient.auth.admin.updateUserById(userId, {
        email,
        email_confirm: true
      });
      if (authUpdateError) {
        await adminClient.from('profiles').update(previousProfile).eq('user_id', userId);
        const rollbackDetail = ' La restauration du profil a également échoué.';
        return jsonResponse(request, { error: `L’adresse e-mail n’a pas pu être modifiée : ${authUpdateError.message}.${rollbackDetail}` }, 400);
      }
    }
    return jsonResponse(request, { success: true });
  }

  if (payload.action === 'status') {
    if (typeof payload.active !== 'boolean') return jsonResponse(request, { error: 'État du compte invalide.' }, 400);
    if (!payload.active && userId === authData.user.id) return jsonResponse(request, { error: 'Vous ne pouvez pas désactiver votre propre compte.' }, 400);
    if (!payload.active && isAdminRole(targetProfile.role)) {
      const check = await hasAnotherActiveAdmin(adminClient, userId);
      if (!check.allowed) return jsonResponse(request, { error: check.error }, 409);
    }
    const { error } = await adminClient.auth.admin.updateUserById(userId, {
      ban_duration: payload.active ? 'none' : '876000h',
      ...(payload.active ? { email_confirm: true } : {})
    });
    if (error) return jsonResponse(request, { error: `Le statut du compte n’a pas pu être modifié : ${error.message}` }, 400);
    return jsonResponse(request, { success: true });
  }

  if (payload.action === 'set-password') {
    const password = typeof payload.password === 'string' ? payload.password : '';
    if (password.length < 8 || password.length > 256) return jsonResponse(request, { error: 'Le mot de passe doit contenir entre 8 et 256 caractères.' }, 400);
    const { error } = await adminClient.auth.admin.updateUserById(userId, { password, email_confirm: true });
    if (error) return jsonResponse(request, { error: `Le mot de passe n’a pas pu être modifié : ${error.message}` }, 400);
    return jsonResponse(request, { success: true });
  }

  if (payload.action === 'send-reset') {
    const { data: authUser, error: authUserError } = await adminClient.auth.admin.getUserById(userId);
    if (authUserError || !authUser.user?.email) return jsonResponse(request, { error: 'Adresse e-mail utilisateur introuvable.' }, 404);
    const emailClient = createClient(projectUrl, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false }
    });
    const { error } = await emailClient.auth.resetPasswordForEmail(authUser.user.email, {
      redirectTo: 'https://bsgroupasbl.github.io/stock.html?invite=1'
    });
    if (error) return jsonResponse(request, { error: `L’e-mail de réinitialisation n’a pas pu être envoyé : ${error.message}` }, 400);
    return jsonResponse(request, { success: true });
  }

  return jsonResponse(request, { error: 'Action de gestion inconnue.' }, 400);
});
