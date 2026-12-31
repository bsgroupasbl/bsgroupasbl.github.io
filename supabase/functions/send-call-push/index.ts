import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const projectUrl = Deno.env.get('SUPABASE_URL')!;
const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const vapidPublicKey = Deno.env.get('VAPID_PUBLIC_KEY') || '';
const vapidPrivateKey = Deno.env.get('VAPID_PRIVATE_KEY') || '';
const vapidSubject = Deno.env.get('VAPID_SUBJECT') || 'mailto:contact@bsgroupasbl.github.io';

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

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: getCorsHeaders(request.headers.get('Origin')) });
  }
  if (request.method !== 'POST') {
    return jsonResponse(request, { error: 'Méthode non autorisée.' }, 405);
  }
  if (!vapidPublicKey || !vapidPrivateKey) {
    return jsonResponse(request, { skipped: true, reason: 'vapid_not_configured' }, 200);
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

  let payload: { call_id?: unknown; action?: unknown };
  try {
    payload = await request.json();
  } catch {
    return jsonResponse(request, { error: 'Requête invalide.' }, 400);
  }

  const callId = typeof payload.call_id === 'string' ? payload.call_id.trim() : '';
  const action = payload.action === 'cancel' ? 'cancel' : 'ring';
  if (!callId) {
    return jsonResponse(request, { error: 'call_id manquant.' }, 400);
  }

  const { data: call, error: callError } = await adminClient
    .from('messaging_calls')
    .select('id, company_key, conversation_id, initiator_id, initiator_name, kind, mode, status')
    .eq('id', callId)
    .maybeSingle();

  if (callError || !call) {
    return jsonResponse(request, { error: 'Appel introuvable.' }, 404);
  }

  const { data: callerPart } = await adminClient
    .from('messaging_call_participants')
    .select('user_id')
    .eq('call_id', callId)
    .eq('user_id', userData.user.id)
    .maybeSingle();

  if (!callerPart) {
    return jsonResponse(request, { error: 'Action non autorisée.' }, 403);
  }

  if (action === 'ring' && call.status !== 'ringing') {
    return jsonResponse(request, { skipped: true, status: call.status }, 200);
  }

  // Cibles: uniquement les participants invités de cet appel (et de la même entreprise)
  const targetStatuses = action === 'ring' ? ['invited'] : ['invited', 'accepted', 'declined', 'missed', 'busy'];
  const { data: participants } = await adminClient
    .from('messaging_call_participants')
    .select('user_id')
    .eq('call_id', callId)
    .eq('company_key', call.company_key)
    .neq('user_id', call.initiator_id)
    .in('status', targetStatuses);

  const recipientIds = (participants || []).map((p) => p.user_id);
  if (!recipientIds.length) {
    return jsonResponse(request, { sent: 0 }, 200);
  }

  const { data: subscriptions } = await adminClient
    .from('messaging_push_subscriptions')
    .select('id, endpoint, p256dh, auth, user_id')
    .in('user_id', recipientIds);

  if (!subscriptions?.length) {
    return jsonResponse(request, { sent: 0 }, 200);
  }

  webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);

  const callTypeLabel = call.mode === 'group'
    ? (call.kind === 'video' ? 'Appel vidéo de groupe' : 'Appel audio de groupe')
    : (call.kind === 'video' ? 'Appel vidéo entrant' : 'Appel audio entrant');

  const notificationBody = JSON.stringify(
    action === 'cancel'
      ? {
          type: 'CALL_ENDED',
          call_id: call.id,
          tag: `bs-call-${call.id}`
        }
      : {
          type: 'CALL_INCOMING',
          call_id: call.id,
          company_key: call.company_key,
          conversation_id: call.conversation_id,
          kind: call.kind,
          mode: call.mode,
          caller_name: call.initiator_name || 'Collègue BS TEAM',
          title: call.initiator_name || 'Appel BS TEAM',
          body: `${callTypeLabel} · BS TEAM`,
          tag: `bs-call-${call.id}`,
          url: `./stock.html?org=bs-team&company=${encodeURIComponent(call.company_key)}&conversation=${encodeURIComponent(call.conversation_id)}&call=${encodeURIComponent(call.id)}`
        }
  );

  let sent = 0;
  const expiredIds: string[] = [];

  await Promise.all(subscriptions.map(async (sub) => {
    try {
      await webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh, auth: sub.auth }
        },
        notificationBody,
        { TTL: action === 'ring' ? 10 : 30, urgency: 'high' }
      );
      sent += 1;
    } catch (error) {
      const statusCode = (error as { statusCode?: number })?.statusCode;
      if (statusCode === 404 || statusCode === 410) {
        expiredIds.push(sub.id);
      }
    }
  }));

  if (expiredIds.length) {
    await adminClient
      .from('messaging_push_subscriptions')
      .delete()
      .in('id', expiredIds);
  }

  return jsonResponse(request, { sent, action, cleaned: expiredIds.length }, 200);
});
