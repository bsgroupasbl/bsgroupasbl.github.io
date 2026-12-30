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

function previewForMessage(message: {
  kind?: string;
  content?: string | null;
  attachment_name?: string | null;
  voice_duration?: number | null;
}) {
  if (message.kind === 'image') return 'Photo envoyée';
  if (message.kind === 'document') return `Document : ${message.attachment_name || 'fichier'}`;
  if (message.kind === 'voice') {
    const secs = Math.max(0, Math.round(Number(message.voice_duration) || 0));
    return `Message vocal (${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')})`;
  }
  const text = String(message.content || '').replace(/\s+/g, ' ').trim();
  return text.length > 140 ? `${text.slice(0, 137)}…` : (text || 'Nouveau message');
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

  let payload: { message_id?: unknown };
  try {
    payload = await request.json();
  } catch {
    return jsonResponse(request, { error: 'Requête invalide.' }, 400);
  }

  const messageId = typeof payload.message_id === 'string' ? payload.message_id.trim() : '';
  if (!messageId) {
    return jsonResponse(request, { error: 'message_id manquant.' }, 400);
  }

  const { data: message, error: msgError } = await adminClient
    .from('messaging_messages')
    .select('id, conversation_id, company_key, sender_id, sender_name, kind, content, attachment_name, voice_duration')
    .eq('id', messageId)
    .maybeSingle();

  if (msgError || !message) {
    return jsonResponse(request, { error: 'Message introuvable.' }, 404);
  }
  if (message.sender_id !== userData.user.id) {
    return jsonResponse(request, { error: 'Action non autorisée.' }, 403);
  }

  const { data: participants, error: partError } = await adminClient
    .from('messaging_participants')
    .select('user_id')
    .eq('conversation_id', message.conversation_id)
    .neq('user_id', message.sender_id);

  if (partError || !participants?.length) {
    return jsonResponse(request, { sent: 0 }, 200);
  }

  const recipientIds = participants.map((p) => p.user_id);
  const { data: subscriptions, error: subError } = await adminClient
    .from('messaging_push_subscriptions')
    .select('id, endpoint, p256dh, auth, user_id')
    .in('user_id', recipientIds);

  if (subError || !subscriptions?.length) {
    return jsonResponse(request, { sent: 0 }, 200);
  }

  webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);

  const notificationBody = JSON.stringify({
    title: message.sender_name || 'Nouveau message',
    body: previewForMessage(message),
    company_key: message.company_key,
    conversation_id: message.conversation_id,
    message_id: message.id,
    url: `./stock.html?org=bs-team&company=${encodeURIComponent(message.company_key)}&conversation=${encodeURIComponent(message.conversation_id)}`
  });

  let sent = 0;
  const expiredIds: string[] = [];

  await Promise.all(subscriptions.map(async (sub) => {
    try {
      await webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh, auth: sub.auth }
        },
        notificationBody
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

  return jsonResponse(request, { sent, cleaned: expiredIds.length }, 200);
});
