import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const projectUrl = Deno.env.get('SUPABASE_URL')!;
const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const turnKeyId = (Deno.env.get('TURN_KEY_ID') || '').trim();
const turnKeyApiToken = (Deno.env.get('TURN_KEY_API_TOKEN') || '').trim();

const TURN_TTL_SECONDS = 7200;

const allowedOrigins = new Set([
  'https://bsgroupasbl.github.io',
  'http://localhost:5500',
  'http://127.0.0.1:5500',
  'http://localhost:5501',
  'http://127.0.0.1:5501'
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

function jsonResponse(request: Request, body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...getCorsHeaders(request.headers.get('Origin')), 'Content-Type': 'application/json' }
  });
}

function isBlockedPort53Url(rawUrl: string): boolean {
  const value = String(rawUrl || '').trim();
  if (!/^turns?:/i.test(value)) return false;
  return /^turns?:[^/?#]+:53(?:$|[/?#])/i.test(value);
}

interface IceServerEntry {
  urls: string | string[];
  username?: string;
  credential?: string;
}

function filterIceServers(raw: unknown): IceServerEntry[] {
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const filtered: IceServerEntry[] = [];
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as { urls?: unknown; username?: unknown; credential?: unknown };
    const urlsList = Array.isArray(item.urls)
      ? item.urls.map((u) => String(u || '').trim()).filter((u) => u && !isBlockedPort53Url(u))
      : typeof item.urls === 'string' && item.urls.trim() && !isBlockedPort53Url(item.urls.trim())
        ? [item.urls.trim()]
        : [];
    if (!urlsList.length) continue;
    const normalized: IceServerEntry = {
      urls: urlsList.length === 1 ? urlsList[0] : urlsList
    };
    if (typeof item.username === 'string' && item.username) normalized.username = item.username;
    if (typeof item.credential === 'string' && item.credential) normalized.credential = item.credential;
    filtered.push(normalized);
  }
  return filtered;
}

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: getCorsHeaders(request.headers.get('Origin')) });
  }
  if (request.method !== 'POST') {
    return jsonResponse(request, { error: 'Méthode non autorisée.' }, 405);
  }

  const authorization = request.headers.get('Authorization');
  if (!authorization) {
    return jsonResponse(request, { error: 'Connexion requise.' }, 401);
  }

  const userClient = createClient(projectUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { autoRefreshToken: false, persistSession: false }
  });
  const adminClient = createClient(projectUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  });

  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData.user) {
    return jsonResponse(request, { error: 'Session invalide.' }, 401);
  }

  const userId = userData.user.id;
  let requestedCompanyKey = '';
  try {
    const body = await request.json();
    if (body && typeof body.company_key === 'string') {
      requestedCompanyKey = body.company_key.trim();
    }
  } catch {
    // Corps vide accepté
  }

  // Vérifier que l'utilisateur appartient bien à une entreprise active
  let allowed = false;
  if (requestedCompanyKey) {
    const { data: inCompany } = await adminClient.rpc('messaging_user_in_company', {
      p_user_id: userId,
      p_company_key: requestedCompanyKey
    });
    allowed = inCompany === true;
  } else {
    const { data: profile } = await adminClient
      .from('profiles')
      .select('user_id, role, company, sous_compagnie_id')
      .eq('user_id', userId)
      .maybeSingle();
    if (profile) {
      if (profile.role === 'admin') {
        allowed = true;
      } else if (profile.company) {
        const { data: company } = await adminClient
          .from('companies')
          .select('company_key')
          .eq('company_key', profile.company)
          .eq('actif', true)
          .maybeSingle();
        allowed = Boolean(company);
      } else if (profile.sous_compagnie_id) {
        const { data: company } = await adminClient
          .from('companies')
          .select('company_key')
          .eq('sous_compagnie_id', profile.sous_compagnie_id)
          .eq('actif', true)
          .limit(1)
          .maybeSingle();
        allowed = Boolean(company);
      }
    }
  }

  if (!allowed) {
    return jsonResponse(request, { error: 'Accès refusé : vous devez être membre d’une entreprise active.' }, 403);
  }

  if (!turnKeyId || !turnKeyApiToken) {
    return jsonResponse(request, { configured: false, reason: 'turn_not_configured', iceServers: [] }, 200);
  }

  try {
    const cfResponse = await fetch(
      `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(turnKeyId)}/credentials/generate-ice-servers`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${turnKeyApiToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ ttl: TURN_TTL_SECONDS })
      }
    );

    if (!cfResponse.ok) {
      return jsonResponse(request, {
        configured: false,
        reason: 'cloudflare_error',
        status: cfResponse.status,
        iceServers: []
      }, 200);
    }

    const cfData = await cfResponse.json() as { iceServers?: unknown };
    const filteredServers = filterIceServers(cfData?.iceServers);
    return jsonResponse(request, {
      configured: filteredServers.length > 0,
      ttl: TURN_TTL_SECONDS,
      iceServers: filteredServers
    }, 200);
  } catch {
    return jsonResponse(request, {
      configured: false,
      reason: 'network_error',
      iceServers: []
    }, 200);
  }
});
