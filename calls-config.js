// Configuration WebRTC (STUN / Cloudflare Realtime TURN) pour les appels BS TEAM.
// Aucun identifiant ni secret TURN n'est stocké dans le code du site ou le dépôt Git :
// les identifiants temporaires (TTL 7200 s) sont générés à la demande par l'Edge Function
// Supabase "turn-credentials" à partir des secrets TURN_KEY_ID et TURN_KEY_API_TOKEN.

export const CALL_MAX_GROUP_PARTICIPANTS = 6;
export const CALL_RING_TIMEOUT_MS = 30000;
export const CALL_PUSH_INTERVAL_MS = 5000;
export const CALL_PUSH_MAX_SENDS = 6;
export const TURN_FETCH_TIMEOUT_MS = 4500;

export const DEFAULT_STUN_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' }
];

// Les URLs TURN sur le port 53 sont bloquées par Chrome et Firefox.
export function isBlockedPort53Url(rawUrl) {
  const value = String(rawUrl || '').trim();
  if (!/^turns?:/i.test(value)) return false;
  return /^turns?:[^/?#]+:53(?:$|[/?#])/i.test(value);
}

export function filterIceServers(raw) {
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const filtered = [];
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const urlsList = Array.isArray(entry.urls)
      ? entry.urls.map((u) => String(u || '').trim()).filter((u) => u && !isBlockedPort53Url(u))
      : typeof entry.urls === 'string' && entry.urls.trim() && !isBlockedPort53Url(entry.urls.trim())
        ? [entry.urls.trim()]
        : [];
    if (!urlsList.length) continue;
    const normalized = {
      urls: urlsList.length === 1 ? urlsList[0] : urlsList
    };
    if (typeof entry.username === 'string' && entry.username) normalized.username = entry.username;
    if (typeof entry.credential === 'string' && entry.credential) normalized.credential = entry.credential;
    filtered.push(normalized);
  }
  return filtered;
}

export function hasTurnServer(iceServers) {
  return (Array.isArray(iceServers) ? iceServers : []).some((entry) => {
    const urls = Array.isArray(entry?.urls) ? entry.urls : [entry?.urls];
    return urls.some((u) => /^turns?:/i.test(String(u || '').trim()));
  });
}

export function buildIceServers(dynamicServers = []) {
  const cleaned = filterIceServers(dynamicServers);
  if (cleaned.length && hasTurnServer(cleaned)) {
    return [...DEFAULT_STUN_SERVERS, ...cleaned];
  }
  return [...DEFAULT_STUN_SERVERS, ...cleaned];
}

export async function fetchCallIceServers(supabase, companyKey = '') {
  if (!supabase?.functions?.invoke) {
    return { iceServers: [...DEFAULT_STUN_SERVERS], turnEnabled: false };
  }
  let timeoutId = 0;
  try {
    const invokePromise = supabase.functions.invoke('turn-credentials', {
      body: companyKey ? { company_key: companyKey } : {}
    });
    const timeoutPromise = new Promise((_, reject) => {
      timeoutId = window.setTimeout(() => reject(new Error('turn-timeout')), TURN_FETCH_TIMEOUT_MS);
    });
    const result = await Promise.race([invokePromise, timeoutPromise]);
    if (result?.error || !result?.data?.iceServers) {
      return { iceServers: [...DEFAULT_STUN_SERVERS], turnEnabled: false };
    }
    const merged = buildIceServers(result.data.iceServers);
    return {
      iceServers: merged,
      turnEnabled: hasTurnServer(merged)
    };
  } catch {
    return { iceServers: [...DEFAULT_STUN_SERVERS], turnEnabled: false };
  } finally {
    if (timeoutId) window.clearTimeout(timeoutId);
  }
}
