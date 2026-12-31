// Configuration WebRTC (STUN / TURN) pour les appels audio et vidéo BS TEAM.
// Remplissez la section TURN ci-dessous avec les identifiants de votre fournisseur
// (ex. Metered, Twilio Network Traversal, Xirsys ou serveur Coturn auto-hébergé).
// Sans serveur TURN, les appels entre réseaux différents (4G/5G ↔ Wi-Fi, NAT stricts)
// peuvent échouer.

export const CALL_MAX_GROUP_PARTICIPANTS = 6;
export const CALL_RING_TIMEOUT_MS = 30000;
export const CALL_PUSH_INTERVAL_MS = 5000;
export const CALL_PUSH_MAX_SENDS = 6;

// Laissez urls vide tant que vous n'avez pas configuré de serveur TURN.
export const TURN_CONFIG = {
  urls: '',       // ex. 'turn:global.relay.metered.ca:80' ou ['turn:...', 'turns:...']
  username: '',   // identifiant TURN
  credential: ''  // mot de passe TURN
};

export function buildIceServers() {
  const servers = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ];
  const hasUrls = Array.isArray(TURN_CONFIG.urls)
    ? TURN_CONFIG.urls.some((url) => String(url || '').trim())
    : Boolean(String(TURN_CONFIG.urls || '').trim());
  if (hasUrls && TURN_CONFIG.username && TURN_CONFIG.credential) {
    servers.push({
      urls: TURN_CONFIG.urls,
      username: TURN_CONFIG.username,
      credential: TURN_CONFIG.credential
    });
  }
  return servers;
}

export function isTurnConfigured() {
  const hasUrls = Array.isArray(TURN_CONFIG.urls)
    ? TURN_CONFIG.urls.some((url) => String(url || '').trim())
    : Boolean(String(TURN_CONFIG.urls || '').trim());
  return Boolean(hasUrls && TURN_CONFIG.username && TURN_CONFIG.credential);
}
