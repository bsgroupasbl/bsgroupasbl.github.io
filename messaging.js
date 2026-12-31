import { VAPID_PUBLIC_KEY } from './supabase-config.js';
import { initCalls } from './calls.js?v=calls-2';

const dialog = document.querySelector('#messaging-dialog');
const layout = document.querySelector('#messaging-layout');
const openButton = document.querySelector('#open-messaging-button');
const unreadBadge = document.querySelector('#messaging-unread-badge');
const companyLabel = document.querySelector('#messaging-company-label');
const soundToggle = document.querySelector('#messaging-sound-toggle');
const colleagueSearch = document.querySelector('#messaging-colleague-search');
const colleagueResults = document.querySelector('#messaging-colleague-results');
const conversationSearch = document.querySelector('#messaging-conversation-search');
const conversationsList = document.querySelector('#messaging-conversations-list');
const conversationsEmpty = document.querySelector('#messaging-conversations-empty');
const backButton = document.querySelector('#messaging-back-button');
const chatTitle = document.querySelector('#messaging-chat-title');
const typingIndicator = document.querySelector('#messaging-typing-indicator');
const messagesContainer = document.querySelector('#messaging-messages');
const messageList = document.querySelector('#messaging-message-list');
const loadMoreButton = document.querySelector('#messaging-load-more');
const composer = document.querySelector('#messaging-composer');
const messageInput = document.querySelector('#messaging-input');
const sendButton = document.querySelector('#messaging-send-button');
const attachButton = document.querySelector('#messaging-attach-button');
const fileInput = document.querySelector('#messaging-file-input');
const attachmentPreview = document.querySelector('#messaging-attachment-preview');
const voiceButton = document.querySelector('#messaging-voice-button');
const recordingPanel = document.querySelector('#messaging-recording-panel');
const recordingTime = document.querySelector('#messaging-recording-time');
const voicePlayButton = document.querySelector('#messaging-voice-play-button');
const voiceCancelButton = document.querySelector('#messaging-voice-cancel-button');
const voiceSendButton = document.querySelector('#messaging-voice-send-button');
const messageStatus = document.querySelector('#messaging-message');
const pushButton = document.querySelector('#messaging-push-button');
const pushBanner = document.querySelector('#messaging-push-banner');
const pushBannerEnable = document.querySelector('#messaging-push-banner-enable');
const pushBannerDismiss = document.querySelector('#messaging-push-banner-dismiss');
const iosHelp = document.querySelector('#messaging-ios-help');
const iosHelpClose = document.querySelector('#messaging-ios-help-close');
const imageDialog = document.querySelector('#messaging-image-dialog');
const imagePreview = document.querySelector('#messaging-image-preview');
const imageCaption = document.querySelector('#messaging-image-caption');
const contextBanner = document.querySelector('#messaging-context-banner');
const contextTitle = document.querySelector('#messaging-context-title');
const contextText = document.querySelector('#messaging-context-text');
const contextCancel = document.querySelector('#messaging-context-cancel');
const emojiButton = document.querySelector('#messaging-emoji-button');
const emojiPicker = document.querySelector('#messaging-emoji-picker');
const callAudioButton = document.querySelector('#messaging-call-audio-button');
const callVideoButton = document.querySelector('#messaging-call-video-button');
const callGroupButton = document.querySelector('#messaging-call-group-button');
const callGroupMenu = document.querySelector('#messaging-call-group-menu');
const callGroupAudioButton = document.querySelector('#messaging-call-group-audio');
const callGroupVideoButton = document.querySelector('#messaging-call-group-video');

const PAGE_SIZE = 30;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_VOICE_SECONDS = 300;
const TYPING_THROTTLE_MS = 2500;
const EMOJI_LIST = [
  '😀', '😁', '😂', '🤣', '😊', '😍', '😘', '😎',
  '😉', '😅', '😢', '😭', '😡', '🤔', '🤗', '🙏',
  '👍', '👎', '👏', '🙌', '👌', '✌️', '🤝', '💪',
  '❤️', '💙', '🔥', '⭐', '✨', '🎉', '✅', '❌',
  '⚠️', '📌', '📎', '📄', '📷', '🎤', '💰', '🚀'
];
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const DOCUMENT_TYPES = new Set([
  'application/pdf', 'text/plain', 'text/csv', 'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/zip'
]);
const AUDIO_TYPES = new Set(['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/wav']);
const DANGEROUS_EXTENSIONS = new Set([
  'exe', 'bat', 'cmd', 'sh', 'bash', 'ps1', 'js', 'mjs', 'jsx', 'ts', 'tsx',
  'html', 'htm', 'svg', 'php', 'phtml', 'asp', 'aspx', 'jsp', 'dll', 'msi',
  'scr', 'com', 'jar', 'py', 'rb', 'pl', 'vbs', 'lnk', 'iso', 'apk'
]);
const EXTENSION_MIME = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif',
  pdf: 'application/pdf', txt: 'text/plain', csv: 'text/csv', doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  zip: 'application/zip',
  webm: 'audio/webm', ogg: 'audio/ogg', mp4: 'audio/mp4', mp3: 'audio/mpeg', wav: 'audio/wav'
};

let getSupabaseClient = null;
let supabase = null;
let onOpenCompanyConversation = null;
let activeUserId = null;
let activeUserName = '';
let currentCompanyKey = null;
let currentCompanyName = '';
let currentConversationId = null;
let pendingOpenConversationId = null;
let companyUsers = [];
let conversations = [];
let participantsByConversation = new Map();
let messages = [];
let hasMoreMessages = false;
let loadingOlder = false;
let channel = null;
let soundEnabled = localStorage.getItem('bs_messaging_sound') !== 'off';
let unreadTotal = 0;
let pollTimer = 0;
let typingTimer = 0;
let lastTypingSentAt = 0;
let isCurrentlyTyping = false;
let replyingToMessage = null;
let editingMessage = null;
let replyCache = new Map();
let pendingAttachment = null;
let mediaRecorder = null;
let recordedChunks = [];
let recordedBlob = null;
let recordedUrl = null;
let recordedSeconds = 0;
let recordInterval = 0;
let previewAudio = null;
let activeVoicePlayer = null;
let signedUrlCache = new Map();
let busySending = false;
let refreshToken = 0;
let pushInitialized = false;
let lastConversationsSignature = '';
let callsController = null;
let pendingOpenCallId = null;
let pendingOpenCallAction = '';

function client() {
  const resolved = typeof getSupabaseClient === 'function' ? getSupabaseClient() : supabase;
  supabase = resolved || null;
  return supabase;
}

function isIosSafari() {
  const ua = navigator.userAgent || '';
  const isIos = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return isIos;
}

function isStandaloneMode() {
  return window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
  return output;
}

function syncActiveStateToServiceWorker() {
  if (!navigator.serviceWorker?.controller) return;
  try {
    navigator.serviceWorker.controller.postMessage({
      type: 'MESSAGING_ACTIVE_STATE',
      open: Boolean(dialog?.open),
      visible: document.visibilityState === 'visible',
      companyKey: currentCompanyKey,
      conversationId: currentConversationId
    });
  } catch {}
}

function updatePushUi() {
  const iosNeedsInstall = isIosSafari() && !isStandaloneMode();
  if (iosHelp) {
    const dismissed = sessionStorage.getItem('bs_messaging_ios_help_dismissed') === '1';
    iosHelp.hidden = !(iosNeedsInstall && !dismissed);
  }
  const supportsPush = 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window;
  const configured = Boolean(String(VAPID_PUBLIC_KEY || '').trim());
  if (!supportsPush || !configured || iosNeedsInstall) {
    if (pushButton) pushButton.hidden = true;
    if (pushBanner) pushBanner.hidden = true;
    return;
  }
  const permission = Notification.permission;
  if (permission === 'granted') {
    if (pushButton) pushButton.hidden = true;
    if (pushBanner) pushBanner.hidden = true;
  } else if (permission === 'denied') {
    if (pushButton) {
      pushButton.hidden = false;
      pushButton.disabled = true;
      pushButton.textContent = 'Notifications bloquées';
      pushButton.title = 'Autorisez les notifications dans les réglages du navigateur.';
    }
    if (pushBanner) pushBanner.hidden = true;
  } else {
    if (pushButton) {
      pushButton.hidden = false;
      pushButton.disabled = false;
      pushButton.textContent = 'Activer les notifications';
    }
    if (pushBanner) {
      pushBanner.hidden = localStorage.getItem('bs_messaging_push_dismissed') === '1';
    }
  }
}

async function savePushSubscription(subscription) {
  const sb = client();
  if (!sb || !activeUserId || !subscription) return;
  const json = subscription.toJSON();
  if (!json?.endpoint || !json?.keys?.p256dh || !json?.keys?.auth) return;
  await sb.from('messaging_push_subscriptions').upsert({
    user_id: activeUserId,
    endpoint: json.endpoint,
    p256dh: json.keys.p256dh,
    auth: json.keys.auth,
    user_agent: String(navigator.userAgent || '').slice(0, 240),
    updated_at: new Date().toISOString()
  }, { onConflict: 'endpoint' });
}

async function ensurePushSubscription({ askPermission = false } = {}) {
  if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) return;
  if (!String(VAPID_PUBLIC_KEY || '').trim()) return;
  if (isIosSafari() && !isStandaloneMode()) return;
  let permission = Notification.permission;
  if (permission === 'default' && askPermission) {
    try {
      permission = await Notification.requestPermission();
    } catch {
      return;
    }
  }
  updatePushUi();
  if (permission !== 'granted') return;
  try {
    const registration = await navigator.serviceWorker.ready;
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(String(VAPID_PUBLIC_KEY).trim())
      });
    }
    await savePushSubscription(subscription);
  } catch (error) {
    if (askPermission) showStatus(`Activation des notifications impossible : ${error.message || error}`, true);
  }
}

async function notifyPushRecipients(messageId) {
  const sb = client();
  if (!sb || !messageId) return;
  try {
    await sb.functions.invoke('send-messaging-push', { body: { message_id: messageId } });
  } catch {}
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
}

function showStatus(message, isError = false) {
  if (!messageStatus) return;
  messageStatus.textContent = message;
  messageStatus.classList.toggle('error', Boolean(isError) && Boolean(message));
}

function formatClock(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

function formatDay(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  const sameDay = (a, b) => a.getFullYear() === b.getFullYear()
    && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  if (sameDay(date, today)) return 'Aujourd’hui';
  if (sameDay(date, yesterday)) return 'Hier';
  return date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
}

function formatDuration(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function formatBytes(bytes) {
  const size = Number(bytes) || 0;
  if (size < 1024) return `${size} o`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} Ko`;
  return `${(size / (1024 * 1024)).toFixed(1)} Mo`;
}

function userName(userId) {
  const user = companyUsers.find((item) => item.user_id === userId);
  if (user) {
    return [user.first_name, user.last_name].map((part) => String(part || '').trim()).filter(Boolean).join(' ') || 'Utilisateur';
  }
  return 'Utilisateur';
}

function fileExtension(name) {
  return String(name || '').split('.').pop().toLowerCase();
}

function classifyFile(file) {
  const ext = fileExtension(file.name);
  if (DANGEROUS_EXTENSIONS.has(ext)) return { error: `Type de fichier refusé : .${ext}.` };
  const mime = String(file.type || '').split(';')[0].trim() || EXTENSION_MIME[ext] || '';
  if (IMAGE_TYPES.has(mime)) return { kind: 'image', mime, ext: ext || mime.split('/')[1] };
  if (DOCUMENT_TYPES.has(mime) || AUDIO_TYPES.has(mime)) return { kind: 'document', mime, ext: ext || 'bin' };
  return { error: 'Type de fichier non autorisé. Utilisez une image ou un document.' };
}

function playNotificationSound() {
  if (!soundEnabled) return;
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    const context = new AudioContextClass();
    const now = context.currentTime;
    for (const [index, frequency] of [660, 880].entries()) {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, now + index * 0.13);
      gain.gain.exponentialRampToValueAtTime(0.05, now + index * 0.13 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + index * 0.13 + 0.12);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(now + index * 0.13);
      oscillator.stop(now + index * 0.13 + 0.14);
    }
    window.setTimeout(() => void context.close(), 600);
  } catch {}
}

function updateSoundButton() {
  soundToggle.textContent = soundEnabled ? 'Son : activé' : 'Son : coupé';
  soundToggle.setAttribute('aria-pressed', String(soundEnabled));
}

function updateUnreadBadge() {
  unreadBadge.textContent = unreadTotal > 99 ? '99+' : String(unreadTotal);
  unreadBadge.hidden = unreadTotal <= 0;
}

function conversationTitle(conversation) {
  if (conversation.kind === 'group') return 'Groupe de l’entreprise';
  const participantIds = participantsByConversation.get(conversation.id) || [];
  const otherId = participantIds.find((id) => id !== activeUserId);
  return otherId ? userName(otherId) : 'Conversation privée';
}

function previewFor(message) {
  if (!message) return 'Aucun message';
  if (message.kind === 'call') return String(message.content || '').trim() || 'Appel';
  if (message.kind === 'image') return 'Image';
  if (message.kind === 'document') return `Document : ${message.attachment_name || 'fichier'}`;
  if (message.kind === 'voice') return `Message vocal (${formatDuration(message.voice_duration)})`;
  return String(message.content || '').replace(/\s+/g, ' ').trim() || 'Message';
}

async function getSignedUrl(path) {
  if (!path || !supabase) return '';
  const cached = signedUrlCache.get(path);
  if (cached && cached.expiresAt > Date.now() + 60000) return cached.url;
  const { data, error } = await supabase.storage.from('messaging-private').createSignedUrl(path, 3600);
  if (error || !data?.signedUrl) return '';
  signedUrlCache.set(path, { url: data.signedUrl, expiresAt: Date.now() + 3500000 });
  return data.signedUrl;
}

async function fetchCompanyUsers() {
  if (!supabase || !currentCompanyKey) return;
  const { data, error } = await supabase.rpc('messaging_company_users', { p_company_key: currentCompanyKey });
  if (error) {
    showStatus(`Impossible de charger les collègues : ${error.message}`, true);
    companyUsers = [];
    return;
  }
  companyUsers = Array.isArray(data) ? data : [];
  renderColleagueResults();
}

async function fetchParticipants() {
  if (!supabase || !currentCompanyKey) return;
  const { data, error } = await supabase
    .from('messaging_participants')
    .select('conversation_id, user_id, last_read_at')
    .eq('company_key', currentCompanyKey);
  if (error) {
    showStatus(`Impossible de charger les participants : ${error.message}`, true);
    return;
  }
  const grouped = new Map();
  for (const row of data || []) {
    if (!grouped.has(row.conversation_id)) grouped.set(row.conversation_id, []);
    grouped.get(row.conversation_id).push(row.user_id);
  }
  participantsByConversation = grouped;
}

async function fetchLatestMessage(conversationId) {
  const { data, error } = await supabase
    .from('messaging_messages')
    .select('conversation_id, content, kind, attachment_name, voice_duration, created_at, sender_id')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) return null;
  return data || null;
}

async function fetchUnreadCount(conversationId, readAt) {
  const sb = client();
  if (!sb || !activeUserId) return 0;
  let query = sb
    .from('messaging_messages')
    .select('id', { count: 'exact', head: true })
    .eq('conversation_id', conversationId)
    .neq('sender_id', activeUserId);
  if (readAt) query = query.gt('created_at', readAt);
  const { count, error } = await query;
  if (error) return 0;
  return Number(count) || 0;
}

async function fetchConversations() {
  if (!client() || !currentCompanyKey || !activeUserId) return;
  const token = ++refreshToken;
  const [{ data: conversationRows, error: conversationError }, { data: participantRows, error: participantError }] = await Promise.all([
    supabase.from('messaging_conversations').select('*').eq('company_key', currentCompanyKey),
    supabase.from('messaging_participants').select('*').eq('company_key', currentCompanyKey)
  ]);
  if (token !== refreshToken || conversationError || participantError) return;

  const myMemberships = new Map();
  const grouped = new Map();
  for (const row of participantRows || []) {
    if (!grouped.has(row.conversation_id)) grouped.set(row.conversation_id, []);
    grouped.get(row.conversation_id).push(row.user_id);
    if (row.user_id === activeUserId) myMemberships.set(row.conversation_id, row);
  }
  participantsByConversation = grouped;

  const allowed = (conversationRows || []).filter((conversation) => myMemberships.has(conversation.id));
  const [latestEntries, unreadEntries] = await Promise.all([
    Promise.all(allowed.map((conversation) => fetchLatestMessage(conversation.id))),
    Promise.all(allowed.map((conversation) => {
      const readAt = myMemberships.get(conversation.id)?.last_read_at || conversation.created_at;
      return fetchUnreadCount(conversation.id, readAt);
    }))
  ]);
  if (token !== refreshToken) return;

  let totalUnread = 0;
  const enriched = allowed.map((conversation, index) => {
    const latest = latestEntries[index] || null;
    const unread = conversation.id === currentConversationId && dialog?.open && document.visibilityState === 'visible'
      ? 0
      : (unreadEntries[index] || 0);
    totalUnread += unread;
    return {
      ...conversation,
      latest,
      unread,
      lastActivity: latest?.created_at || conversation.created_at
    };
  });
  enriched.sort((a, b) => new Date(b.lastActivity) - new Date(a.lastActivity));
  conversations = enriched;
  unreadTotal = totalUnread;
  updateUnreadBadge();
  const signature = `${currentConversationId || ''}|${String(conversationSearch?.value || '')}|`
    + enriched.map((c) => `${c.id}:${c.lastActivity}:${c.unread}:${c.latest?.content || c.latest?.kind || ''}`).join(';');
  if (signature !== lastConversationsSignature) {
    lastConversationsSignature = signature;
    renderConversations();
  }
  if (currentConversationId) await fetchTypingState(currentConversationId);
}

function renderConversations() {
  const query = String(conversationSearch?.value || '').trim().toLowerCase();
  const visible = conversations.filter((conversation) => {
    if (!query) return true;
    return conversationTitle(conversation).toLowerCase().includes(query)
      || previewFor(conversation.latest).toLowerCase().includes(query);
  });
  conversationsEmpty.hidden = visible.length > 0;
  conversationsList.replaceChildren();
  for (const conversation of visible) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `messaging-conversation-item${conversation.id === currentConversationId ? ' active' : ''}`;
    button.dataset.conversationId = conversation.id;
    button.innerHTML = `
      <span class="messaging-conversation-name">${escapeHtml(conversationTitle(conversation))}</span>
      <span class="messaging-conversation-time">${escapeHtml(formatClock(conversation.lastActivity))}</span>
      <span class="messaging-conversation-preview">${escapeHtml(previewFor(conversation.latest))}</span>
      ${conversation.unread ? `<span class="messaging-conversation-unread">${conversation.unread}</span>` : ''}
    `;
    button.addEventListener('click', () => void selectConversation(conversation.id));
    conversationsList.append(button);
  }
}

function renderColleagueResults() {
  if (!colleagueSearch || !colleagueResults) return;
  const query = String(colleagueSearch.value || '').trim().toLowerCase();
  if (!query) {
    colleagueResults.hidden = true;
    colleagueResults.replaceChildren();
    return;
  }
  const matches = companyUsers
    .filter((user) => user.user_id !== activeUserId)
    .filter((user) => `${user.first_name || ''} ${user.last_name || ''}`.toLowerCase().includes(query));
  colleagueResults.replaceChildren();
  if (!matches.length) {
    const empty = document.createElement('p');
    empty.className = 'empty-state';
    empty.textContent = 'Aucun collègue trouvé.';
    colleagueResults.append(empty);
    colleagueResults.hidden = false;
    return;
  }
  for (const user of matches) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'messaging-colleague-item';
    button.textContent = userName(user.user_id);
    button.addEventListener('click', () => void startPrivateConversation(user.user_id));
    colleagueResults.append(button);
  }
  colleagueResults.hidden = false;
}

async function startPrivateConversation(otherUserId) {
  if (!supabase || !currentCompanyKey) return;
  try {
    const { data, error } = await supabase.rpc('messaging_start_private', {
      p_other_user_id: otherUserId,
      p_company_key: currentCompanyKey
    });
    if (error || !data) throw error || new Error('Conversation impossible.');
    colleagueSearch.value = '';
    colleagueResults.hidden = true;
    await fetchConversations();
    await selectConversation(data);
  } catch (error) {
    showStatus(`Impossible de démarrer cette conversation : ${error.message || error}`, true);
  }
}

function quoteSnippet(message) {
  if (!message) return 'Message';
  if (message.kind === 'image') return message.content ? `Image · ${String(message.content).replace(/\s+/g, ' ').trim()}` : 'Image';
  if (message.kind === 'document') return message.attachment_name ? `Document : ${message.attachment_name}` : 'Document';
  if (message.kind === 'voice') return `Message vocal (${formatDuration(message.voice_duration)})`;
  return String(message.content || '').replace(/\s+/g, ' ').trim() || 'Message';
}

function updateContextBanner() {
  if (!contextBanner || !contextTitle || !contextText) return;
  if (editingMessage) {
    contextTitle.textContent = 'Modification du message';
    contextText.textContent = quoteSnippet(editingMessage);
    contextBanner.hidden = false;
    if (attachButton) attachButton.hidden = true;
    if (voiceButton) voiceButton.hidden = true;
    if (sendButton) sendButton.textContent = 'Enregistrer';
  } else if (replyingToMessage) {
    const author = replyingToMessage.sender_id === activeUserId
      ? 'Vous'
      : (replyingToMessage.sender_name || userName(replyingToMessage.sender_id));
    contextTitle.textContent = `Réponse à ${author}`;
    contextText.textContent = quoteSnippet(replyingToMessage);
    contextBanner.hidden = false;
    if (attachButton) attachButton.hidden = false;
    if (voiceButton && recordingPanel?.hidden) voiceButton.hidden = false;
    if (sendButton) sendButton.textContent = 'Envoyer';
  } else {
    contextBanner.hidden = true;
    contextTitle.textContent = '';
    contextText.textContent = '';
    if (attachButton) attachButton.hidden = false;
    if (voiceButton && recordingPanel?.hidden) voiceButton.hidden = false;
    if (sendButton) sendButton.textContent = 'Envoyer';
  }
}

function clearComposerContext({ clearInputIfEditing = false } = {}) {
  const wasEditing = Boolean(editingMessage);
  editingMessage = null;
  replyingToMessage = null;
  if (wasEditing && clearInputIfEditing && messageInput) messageInput.value = '';
  updateContextBanner();
}

function startReply(message) {
  if (!message) return;
  if (editingMessage) clearComposerContext({ clearInputIfEditing: true });
  replyingToMessage = message;
  updateContextBanner();
  messageInput?.focus();
}

function startEdit(message) {
  if (!message || message.sender_id !== activeUserId || message.kind === 'voice') return;
  clearAttachment();
  replyingToMessage = null;
  editingMessage = message;
  if (messageInput) {
    messageInput.value = message.content || '';
    messageInput.focus();
    messageInput.setSelectionRange(messageInput.value.length, messageInput.value.length);
  }
  updateContextBanner();
}

async function resolveReplyTarget(replyId) {
  if (!replyId) return null;
  const inMemory = messages.find((item) => item.id === replyId);
  if (inMemory) {
    replyCache.set(replyId, inMemory);
    return inMemory;
  }
  if (replyCache.has(replyId)) return replyCache.get(replyId);
  const sb = client();
  if (!sb) return null;
  const { data } = await sb
    .from('messaging_messages')
    .select('id, sender_id, sender_name, kind, content, attachment_name, voice_duration, created_at')
    .eq('id', replyId)
    .maybeSingle();
  if (data) replyCache.set(replyId, data);
  return data || null;
}

async function jumpToMessage(messageId) {
  if (!messageId || !messagesContainer) return;
  let target = messageList?.querySelector(`[data-message-id="${CSS.escape(messageId)}"]`);
  let attempts = 0;
  while (!target && hasMoreMessages && attempts < 5 && messages.length) {
    attempts += 1;
    await loadMessages(currentConversationId, { before: messages[0].created_at });
    target = messageList?.querySelector(`[data-message-id="${CSS.escape(messageId)}"]`);
  }
  if (!target) {
    showStatus('Message d’origine non trouvé dans l’historique chargé.');
    return;
  }
  target.scrollIntoView({ behavior: 'smooth', block: 'center' });
  target.classList.remove('highlight');
  void target.offsetWidth;
  target.classList.add('highlight');
  window.setTimeout(() => target.classList.remove('highlight'), 1800);
}

function closeEmojiPicker() {
  if (!emojiPicker) return;
  emojiPicker.hidden = true;
  emojiButton?.setAttribute('aria-expanded', 'false');
}

function buildEmojiPicker() {
  if (!emojiPicker || emojiPicker.childElementCount) return;
  for (const emoji of EMOJI_LIST) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'messaging-emoji-item';
    btn.textContent = emoji;
    btn.setAttribute('aria-label', `Insérer ${emoji}`);
    btn.addEventListener('click', (event) => {
      event.stopPropagation();
      if (!messageInput) return;
      const start = messageInput.selectionStart ?? messageInput.value.length;
      const end = messageInput.selectionEnd ?? messageInput.value.length;
      const value = messageInput.value;
      messageInput.value = `${value.slice(0, start)}${emoji}${value.slice(end)}`;
      const nextPos = start + emoji.length;
      messageInput.focus();
      try { messageInput.setSelectionRange(nextPos, nextPos); } catch {}
    });
    emojiPicker.append(btn);
  }
}

function syncViewportHeight() {
  if (!dialog?.open || !window.visualViewport) return;
  const isMobile = window.matchMedia('(max-width: 760px)').matches;
  if (!isMobile) {
    dialog.style.removeProperty('height');
    dialog.style.removeProperty('top');
    return;
  }
  dialog.style.height = `${window.visualViewport.height}px`;
  dialog.style.top = `${window.visualViewport.offsetTop}px`;
}

function closeCallGroupMenu() {
  if (!callGroupMenu) return;
  callGroupMenu.hidden = true;
  callGroupButton?.setAttribute('aria-expanded', 'false');
}

function updateCallButtons(conversation) {
  closeCallGroupMenu();
  const isGroup = conversation?.kind === 'group';
  const isDirect = conversation?.kind === 'private';
  if (callAudioButton) callAudioButton.hidden = !isDirect;
  if (callVideoButton) callVideoButton.hidden = !isDirect;
  if (callGroupButton) callGroupButton.hidden = !isGroup;
}

async function selectConversation(conversationId) {
  if (!conversationId || !currentCompanyKey) return;
  void setTyping(false);
  clearComposerContext({ clearInputIfEditing: true });
  closeEmojiPicker();
  currentConversationId = conversationId;
  const conversation = conversations.find((item) => item.id === conversationId);
  chatTitle.textContent = conversation ? conversationTitle(conversation) : 'Conversation';
  updateCallButtons(conversation);
  layout.classList.add('chat-open');
  composer.hidden = false;
  messages = [];
  hasMoreMessages = false;
  messageList.replaceChildren();
  renderConversations();
  syncActiveStateToServiceWorker();
  await Promise.all([loadMessages(conversationId, { initial: true }), markRead(conversationId)]);
  await fetchTypingState(conversationId);
  messageInput.focus();
}

async function markRead(conversationId) {
  if (!supabase || !conversationId) return;
  const myRow = (participantsByConversation.get(conversationId) || [])
    .includes(activeUserId)
    ? conversations.find((item) => item.id === conversationId)
    : null;
  if (myRow && !myRow.unread) return;
  const { error } = await supabase.rpc('messaging_mark_read', { p_conversation_id: conversationId });
  if (error) return;
  const conversation = conversations.find((item) => item.id === conversationId);
  if (conversation) conversation.unread = 0;
  unreadTotal = conversations.reduce((sum, item) => sum + (item.unread || 0), 0);
  updateUnreadBadge();
  renderConversations();
  await fetchParticipants();
}

async function loadMessages(conversationId, { initial = false, before = null } = {}) {
  if (!supabase || !conversationId || loadingOlder) return;
  loadingOlder = true;
  loadMoreButton.hidden = true;
  try {
    let query = supabase
      .from('messaging_messages')
      .select('*')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(PAGE_SIZE + 1);
    if (before) query = query.lt('created_at', before);
    const { data, error } = await query;
    if (error) throw error;
    const rows = data || [];
    hasMoreMessages = rows.length > PAGE_SIZE;
    const batch = rows.slice(0, PAGE_SIZE).reverse();
    const previousHeight = messagesContainer.scrollHeight;
    const previousTop = messagesContainer.scrollTop;
    if (initial) {
      messages = batch;
    } else {
      const known = new Set(messages.map((item) => item.id));
      messages = [...batch.filter((item) => !known.has(item.id)), ...messages];
    }
    await renderMessages();
    if (initial) {
      messagesContainer.scrollTop = messagesContainer.scrollHeight;
    } else {
      messagesContainer.scrollTop = previousTop + (messagesContainer.scrollHeight - previousHeight);
    }
    loadMoreButton.hidden = !hasMoreMessages;
  } catch (error) {
    showStatus(`Impossible de charger les messages : ${error.message || error}`, true);
  } finally {
    loadingOlder = false;
  }
}

async function createMessageBubble(message, conversation, readCutoff) {
  if (message.kind === 'call') {
    const systemRow = document.createElement('div');
    systemRow.className = 'messaging-call-log';
    systemRow.dataset.messageId = message.id;
    const text = String(message.content || '').trim() || 'Appel';
    const isMissedOrDeclined = /manqué|refusé|occupé|échoué/i.test(text);
    if (isMissedOrDeclined) systemRow.classList.add('is-missed');
    const label = document.createElement('span');
    label.textContent = text;
    const time = document.createElement('time');
    time.textContent = formatClock(message.created_at);
    systemRow.append(label, time);
    return systemRow;
  }
  const isOwn = message.sender_id === activeUserId;
  const bubble = document.createElement('div');
  bubble.className = `messaging-bubble${isOwn ? ' own' : ''}`;
  bubble.dataset.messageId = message.id;

  const showSender = conversation?.kind === 'group' && !isOwn;
  const senderLine = showSender
    ? `<div class="messaging-bubble-sender">${escapeHtml(message.sender_name || userName(message.sender_id))}</div>`
    : '';

  let quoteHtml = '';
  if (message.reply_to_id) {
    const target = await resolveReplyTarget(message.reply_to_id);
    const quoteAuthor = target
      ? (target.sender_id === activeUserId ? 'Vous' : (target.sender_name || userName(target.sender_id)))
      : 'Message';
    const quoteText = target ? quoteSnippet(target) : 'Message d’origine';
    quoteHtml = `<button class="messaging-bubble-quote" type="button" data-reply-target="${escapeHtml(message.reply_to_id)}"><strong>${escapeHtml(quoteAuthor)}</strong><span>${escapeHtml(quoteText)}</span></button>`;
  }

  let body = '';
  if (message.kind === 'image' || message.kind === 'document' || message.kind === 'voice') {
    const url = await getSignedUrl(message.attachment_path);
    if (message.kind === 'image') {
      body = url
        ? `<img class="messaging-bubble-image" src="${escapeHtml(url)}" alt="${escapeHtml(message.attachment_name || 'Image')}" loading="lazy" decoding="async" data-image-url="${escapeHtml(url)}" data-image-caption="${escapeHtml(message.content || '')}">`
        : `<span>Pièce jointe indisponible : ${escapeHtml(message.attachment_name || 'image')}</span>`;
    } else if (message.kind === 'document') {
      body = url
        ? `<a class="messaging-bubble-document" href="${escapeHtml(url)}" download="${escapeHtml(message.attachment_name || 'document')}" target="_blank" rel="noopener"><strong>${escapeHtml(message.attachment_name || 'Document')}</strong><span>${escapeHtml(formatBytes(message.attachment_size))} · Télécharger</span></a>`
        : `<span>Pièce jointe indisponible : ${escapeHtml(message.attachment_name || 'document')}</span>`;
    } else {
      body = `<div class="messaging-voice-player" data-url="${escapeHtml(url)}" data-duration="${Number(message.voice_duration) || 0}">
        <button class="messaging-voice-play" type="button">Lecture</button>
        <input class="messaging-voice-progress" type="range" min="0" max="100" value="0" step="0.1" aria-label="Progression du message vocal">
        <span class="messaging-voice-duration">${escapeHtml(formatDuration(message.voice_duration))}</span>
      </div>`;
    }
  }

  const text = message.content
    ? `<div class="messaging-bubble-text${message.kind === 'text' ? ' messaging-bubble-text-inline' : ''}">${escapeHtml(message.content)}</div>`
    : '';
  const editedTag = message.edited_at ? '<span>modifié</span>' : '';
  const seen = isOwn && readCutoff && new Date(message.created_at) <= new Date(readCutoff);
  const canEdit = isOwn && (message.kind === 'text' || message.kind === 'image' || message.kind === 'document');
  const metaHtml = `<span class="messaging-bubble-meta"><span>${escapeHtml(formatClock(message.created_at))}</span>${editedTag}${seen ? '<span>Vu</span>' : ''}</span>`;
  const actionsHtml = `<div class="messaging-bubble-actions">
    <button class="messaging-bubble-action" type="button" data-action="reply">Répondre</button>
    ${canEdit ? '<button class="messaging-bubble-action" type="button" data-action="edit">Modifier</button>' : ''}
  </div>`;

  bubble.innerHTML = `${actionsHtml}${senderLine}${quoteHtml}${body}${text}${metaHtml}`;

  const quoteBtn = bubble.querySelector('[data-reply-target]');
  quoteBtn?.addEventListener('click', () => void jumpToMessage(quoteBtn.dataset.replyTarget));
  const replyBtn = bubble.querySelector('[data-action="reply"]');
  replyBtn?.addEventListener('click', (event) => {
    event.stopPropagation();
    bubble.classList.remove('actions-open');
    startReply(message);
  });
  const editBtn = bubble.querySelector('[data-action="edit"]');
  editBtn?.addEventListener('click', (event) => {
    event.stopPropagation();
    bubble.classList.remove('actions-open');
    startEdit(message);
  });
  const img = bubble.querySelector('.messaging-bubble-image');
  img?.addEventListener('click', () => openImage(img.dataset.imageUrl, img.alt, img.dataset.imageCaption || ''));
  const player = bubble.querySelector('.messaging-voice-player');
  if (player) setupVoicePlayer(player);

  let pressTimer = 0;
  bubble.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'touch') return;
    if (event.target.closest('button, a, input, img')) return;
    pressTimer = window.setTimeout(() => {
      for (const other of messageList?.querySelectorAll('.messaging-bubble.actions-open') || []) {
        other.classList.remove('actions-open');
      }
      bubble.classList.add('actions-open');
    }, 420);
  });
  const clearPress = () => { if (pressTimer) { window.clearTimeout(pressTimer); pressTimer = 0; } };
  bubble.addEventListener('pointerup', clearPress);
  bubble.addEventListener('pointercancel', clearPress);
  bubble.addEventListener('pointermove', clearPress);

  return bubble;
}

async function getPrivateReadCutoff(conversation) {
  if (conversation?.kind !== 'private') return null;
  const { data } = await supabase
    .from('messaging_participants')
    .select('user_id, last_read_at')
    .eq('conversation_id', currentConversationId);
  const other = (data || []).find((row) => row.user_id !== activeUserId);
  return other?.last_read_at || null;
}

async function renderMessages() {
  const conversation = conversations.find((item) => item.id === currentConversationId);
  const readCutoff = await getPrivateReadCutoff(conversation);
  const fragment = document.createDocumentFragment();
  let lastDay = '';
  for (const message of messages) {
    replyCache.set(message.id, message);
    const day = formatDay(message.created_at);
    if (day !== lastDay) {
      lastDay = day;
      const separator = document.createElement('div');
      separator.className = 'messaging-day-separator';
      separator.textContent = day;
      fragment.append(separator);
    }
    const bubble = await createMessageBubble(message, conversation, readCutoff);
    fragment.append(bubble);
  }
  messageList.replaceChildren(fragment);
}

async function appendMessageIfMissing(row) {
  if (!row || row.conversation_id !== currentConversationId) return;
  if (messages.some((item) => item.id === row.id)) return;
  const isNearBottom = messagesContainer
    ? (messagesContainer.scrollHeight - messagesContainer.scrollTop - messagesContainer.clientHeight < 140)
    : true;
  const prevDay = messages.length ? formatDay(messages[messages.length - 1].created_at) : '';
  messages.push(row);
  replyCache.set(row.id, row);
  const conversation = conversations.find((item) => item.id === currentConversationId);
  const readCutoff = await getPrivateReadCutoff(conversation);
  const nextDay = formatDay(row.created_at);
  if (nextDay !== prevDay) {
    const separator = document.createElement('div');
    separator.className = 'messaging-day-separator';
    separator.textContent = nextDay;
    messageList.append(separator);
  }
  const bubble = await createMessageBubble(row, conversation, readCutoff);
  messageList.append(bubble);
  if (isNearBottom && messagesContainer) {
    messagesContainer.scrollTop = messagesContainer.scrollHeight;
  }
}

async function updateMessageInPlace(row) {
  if (!row || row.conversation_id !== currentConversationId) return;
  const idx = messages.findIndex((item) => item.id === row.id);
  if (idx === -1) return;
  messages[idx] = { ...messages[idx], ...row };
  replyCache.set(row.id, messages[idx]);
  const existing = messageList?.querySelector(`[data-message-id="${CSS.escape(row.id)}"]`);
  if (!existing) return;
  const conversation = conversations.find((item) => item.id === currentConversationId);
  const readCutoff = await getPrivateReadCutoff(conversation);
  const replacement = await createMessageBubble(messages[idx], conversation, readCutoff);
  existing.replaceWith(replacement);
}

function openImage(url, alt, caption = '') {
  if (!url) return;
  imagePreview.src = url;
  imagePreview.alt = alt || 'Image du message';
  if (imageCaption) {
    const clean = String(caption || '').trim();
    imageCaption.textContent = clean;
    imageCaption.hidden = !clean;
  }
  if (!imageDialog.open) imageDialog.showModal();
}

function stopActiveVoicePlayer() {
  if (!activeVoicePlayer) return;
  if (activeVoicePlayer.audio) {
    activeVoicePlayer.audio.pause();
    activeVoicePlayer.audio.currentTime = 0;
  }
  activeVoicePlayer.button.textContent = 'Lecture';
  activeVoicePlayer = null;
}

function setupVoicePlayer(player) {
  const button = player.querySelector('.messaging-voice-play');
  const range = player.querySelector('.messaging-voice-progress');
  const durationLabel = player.querySelector('.messaging-voice-duration');
  const url = player.dataset.url;
  if (!url) {
    button.disabled = true;
    range.disabled = true;
    return;
  }
  const audio = new Audio(url);
  audio.preload = 'metadata';
  const state = { audio, button, range, player };
  const duration = Number(player.dataset.duration) || 0;
  audio.addEventListener('loadedmetadata', () => {
    if (Number.isFinite(audio.duration) && audio.duration > 0) {
      durationLabel.textContent = formatDuration(Math.min(audio.duration, duration || audio.duration));
    }
  });
  audio.addEventListener('timeupdate', () => {
    const total = audio.duration || duration || 1;
    range.value = String(Math.min(100, (audio.currentTime / total) * 100));
    durationLabel.textContent = formatDuration(audio.currentTime);
  });
  audio.addEventListener('ended', () => {
    range.value = '0';
    durationLabel.textContent = formatDuration(duration);
    button.textContent = 'Lecture';
    if (activeVoicePlayer === state) activeVoicePlayer = null;
  });
  range.addEventListener('input', () => {
    const total = audio.duration || duration || 1;
    audio.currentTime = (Number(range.value) / 100) * total;
  });
  button.addEventListener('click', async () => {
    if (activeVoicePlayer === state) {
      stopActiveVoicePlayer();
      durationLabel.textContent = formatDuration(duration);
      range.value = '0';
      return;
    }
    stopActiveVoicePlayer();
    try {
      await audio.play();
      button.textContent = 'Pause';
      activeVoicePlayer = state;
    } catch {
      showStatus('Impossible de lire ce message vocal.', true);
    }
  });
}

async function fetchTypingState(conversationId) {
  if (!supabase || !conversationId) return;
  const { data, error } = await supabase
    .from('messaging_typing')
    .select('user_id, typing_at')
    .eq('conversation_id', conversationId);
  if (error) return;
  const active = (data || []).filter((row) => row.user_id !== activeUserId
    && Date.now() - new Date(row.typing_at).getTime() < 8000);
  typingIndicator.hidden = active.length === 0;
  typingIndicator.textContent = active.length
    ? `${active.map((row) => userName(row.user_id)).join(', ')} · en train d’écrire…`
    : '';
}

async function setTyping(typing) {
  if (!supabase || !currentConversationId || !activeUserId) return;
  if (typing) {
    const now = Date.now();
    if (isCurrentlyTyping && now - lastTypingSentAt < TYPING_THROTTLE_MS) return;
    isCurrentlyTyping = true;
    lastTypingSentAt = now;
  } else {
    if (!isCurrentlyTyping) return;
    isCurrentlyTyping = false;
    lastTypingSentAt = 0;
  }
  try {
    await supabase.rpc('messaging_set_typing', {
      p_conversation_id: currentConversationId,
      p_typing: typing
    });
  } catch {}
}

function notifyTypingActivity() {
  if (!currentConversationId) return;
  const now = Date.now();
  if (!isCurrentlyTyping || now - lastTypingSentAt >= TYPING_THROTTLE_MS) {
    void setTyping(true);
  }
  scheduleTypingOff();
}

function scheduleTypingOff() {
  window.clearTimeout(typingTimer);
  typingTimer = window.setTimeout(() => void setTyping(false), 3000);
}

async function processAttachment(file, forcedKind = null) {
  if (!file) return;
  if (file.size > MAX_FILE_BYTES) {
    showStatus('Fichier trop volumineux : limite de 5 Mo.', true);
    return;
  }
  const classification = forcedKind === 'voice'
    ? { kind: 'voice', mime: String(file.type || 'audio/webm').split(';')[0], ext: fileExtension(file.name) || 'webm' }
    : classifyFile(file);
  if (classification.error) {
    showStatus(classification.error, true);
    return;
  }
  if (pendingAttachment?.previewUrl) URL.revokeObjectURL(pendingAttachment.previewUrl);
  const previewUrl = classification.kind === 'image' ? URL.createObjectURL(file) : '';
  pendingAttachment = { file, classification, previewUrl };
  renderAttachmentPreview();
  showStatus('');
}

function renderAttachmentPreview() {
  if (!pendingAttachment) {
    attachmentPreview.hidden = true;
    attachmentPreview.replaceChildren();
    return;
  }
  attachmentPreview.replaceChildren();
  if (pendingAttachment.previewUrl) {
    const img = document.createElement('img');
    img.src = pendingAttachment.previewUrl;
    img.alt = pendingAttachment.file.name;
    attachmentPreview.append(img);
  }
  const label = document.createElement('span');
  label.textContent = `${pendingAttachment.file.name} (${formatBytes(pendingAttachment.file.size)})`;
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'quiet-button';
  remove.textContent = 'Retirer';
  remove.addEventListener('click', clearAttachment);
  attachmentPreview.append(label, remove);
  attachmentPreview.hidden = false;
}

function clearAttachment() {
  if (pendingAttachment?.previewUrl) URL.revokeObjectURL(pendingAttachment.previewUrl);
  pendingAttachment = null;
  fileInput.value = '';
  renderAttachmentPreview();
}

async function sendMessage({ text = '', attachment = null, voiceDuration = null, replyToId = null } = {}) {
  if (!supabase || !currentConversationId || busySending) return;
  const content = String(text || '').trim();
  if (!content && !attachment) return;
  busySending = true;
  sendButton.disabled = true;
  voiceSendButton.disabled = true;
  showStatus('Envoi en cours…');
  try {
    let payload = {
      conversation_id: currentConversationId,
      company_key: currentCompanyKey,
      sender_id: activeUserId,
      sender_name: activeUserName || userName(activeUserId),
      kind: 'text',
      content,
      voice_duration: voiceDuration,
      reply_to_id: replyToId || null
    };
    if (attachment) {
      const { classification, file } = attachment;
      const objectName = `${currentCompanyKey}/${currentConversationId}/${crypto.randomUUID()}.${classification.ext}`;
      const { error: uploadError } = await supabase.storage
        .from('messaging-private')
        .upload(objectName, file, { contentType: classification.mime, upsert: false });
      if (uploadError) throw new Error(`Envoi du fichier impossible : ${uploadError.message}`);
      payload = {
        ...payload,
        kind: classification.kind,
        attachment_path: objectName,
        attachment_name: file.name,
        attachment_size: file.size,
        attachment_mime: classification.mime
      };
    }
    const { data: inserted, error } = await client()
      .from('messaging_messages')
      .insert(payload)
      .select('*')
      .single();
    if (error) throw error;
    void setTyping(false);
    showStatus('');
    if (inserted) {
      await appendMessageIfMissing(inserted);
      if (inserted.id) void notifyPushRecipients(inserted.id);
    }
    void fetchConversations();
  } catch (error) {
    showStatus(error.message || String(error), true);
  } finally {
    busySending = false;
    sendButton.disabled = false;
    voiceSendButton.disabled = false;
  }
}

async function saveEditedMessage(targetMessage, newText) {
  const sb = client();
  if (!sb || !targetMessage || busySending) return;
  const content = String(newText || '').trim();
  if (targetMessage.kind === 'text' && !content) {
    showStatus('Un message texte ne peut pas être vide.', true);
    return;
  }
  busySending = true;
  sendButton.disabled = true;
  showStatus('Modification en cours…');
  try {
    const { data: updated, error } = await sb
      .from('messaging_messages')
      .update({ content, edited_at: new Date().toISOString() })
      .eq('id', targetMessage.id)
      .select('*')
      .single();
    if (error) throw error;
    showStatus('');
    clearComposerContext({ clearInputIfEditing: true });
    if (updated) await updateMessageInPlace(updated);
    void fetchConversations();
  } catch (error) {
    showStatus(`Modification impossible : ${error.message || error}`, true);
  } finally {
    busySending = false;
    sendButton.disabled = false;
  }
}

async function sendComposer() {
  closeEmojiPicker();
  if (editingMessage) {
    const target = editingMessage;
    const text = messageInput.value;
    await saveEditedMessage(target, text);
    messageInput.focus();
    return;
  }
  const text = messageInput.value;
  const attachment = pendingAttachment;
  if (!String(text).trim() && !attachment) return;
  const replyToId = replyingToMessage?.id || null;
  messageInput.value = '';
  clearAttachment();
  clearComposerContext();
  await sendMessage({ text, attachment, replyToId });
  messageInput.focus();
}

function stopRecording() {
  return new Promise((resolve) => {
    if (!mediaRecorder || mediaRecorder.state === 'inactive') {
      resolve(recordedBlob);
      return;
    }
    mediaRecorder.addEventListener('stop', () => resolve(recordedBlob), { once: true });
    mediaRecorder.stop();
  });
}

function clearRecording() {
  window.clearInterval(recordInterval);
  if (previewAudio) {
    previewAudio.pause();
    previewAudio = null;
  }
  if (recordedUrl) URL.revokeObjectURL(recordedUrl);
  recordedUrl = null;
  recordedBlob = null;
  recordedSeconds = 0;
  mediaRecorder = null;
  recordingTime.textContent = '0:00';
  voicePlayButton.textContent = 'Écouter';
  recordingPanel.hidden = true;
  voiceButton.hidden = false;
  composer.querySelector('.messaging-composer-row').hidden = false;
}

async function startRecording() {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
    showStatus('Enregistrement vocal indisponible sur ce navigateur.', true);
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const preferred = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
    const mimeType = preferred.find((type) => MediaRecorder.isTypeSupported(type)) || '';
    mediaRecorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
    recordedChunks = [];
    recordedBlob = null;
    recordedSeconds = 0;
    recordingTime.textContent = '0:00';
    mediaRecorder.addEventListener('dataavailable', (event) => {
      if (event.data?.size) recordedChunks.push(event.data);
    });
    mediaRecorder.addEventListener('stop', () => {
      window.clearInterval(recordInterval);
      recordInterval = 0;
      for (const track of stream.getTracks()) track.stop();
      const mime = String(mediaRecorder?.mimeType || mimeType || 'audio/webm').split(';')[0];
      recordedBlob = new Blob(recordedChunks, { type: mime });
      if (recordedUrl) URL.revokeObjectURL(recordedUrl);
      recordedUrl = URL.createObjectURL(recordedBlob);
    });
    mediaRecorder.start();
    voiceButton.hidden = true;
    composer.querySelector('.messaging-composer-row').hidden = true;
    recordingPanel.hidden = false;
    showStatus('');
    const startedAt = Date.now();
    window.clearInterval(recordInterval);
    recordInterval = window.setInterval(() => {
      recordedSeconds = Math.floor((Date.now() - startedAt) / 1000);
      recordingTime.textContent = formatDuration(recordedSeconds);
      if (recordedSeconds >= MAX_VOICE_SECONDS) {
        window.clearInterval(recordInterval);
        recordInterval = 0;
        void stopRecording();
        showStatus('Durée maximale de 5 minutes atteinte. Vous pouvez écouter ou envoyer.');
      }
    }, 250);
  } catch (error) {
    const name = String(error?.name || '');
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      showStatus('Accès au microphone refusé. Autorisez le microphone dans les paramètres du navigateur pour enregistrer un message vocal.', true);
    } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      showStatus('Aucun microphone détecté sur cet appareil.', true);
    } else {
      showStatus('Microphone indisponible ou autorisation refusée. Vérifiez les permissions du navigateur.', true);
    }
  }
}

function teardownRealtime() {
  if (channel && supabase) {
    void supabase.removeChannel(channel);
  }
  channel = null;
}

function subscribeRealtime() {
  if (!supabase || !currentCompanyKey) return;
  teardownRealtime();
  channel = supabase.channel(`bs-messaging-${currentCompanyKey}-${activeUserId}`)
    .on('postgres_changes', {
      event: 'INSERT', schema: 'public', table: 'messaging_messages',
      filter: `company_key=eq.${currentCompanyKey}`
    }, (payload) => {
      const row = payload.new;
      if (!row || row.sender_id === activeUserId) {
        if (row?.conversation_id === currentConversationId) void appendMessageIfMissing(row);
        void fetchConversations();
        return;
      }
      const isDifferentConversation = row.conversation_id !== currentConversationId;
      const isAway = !dialog.open || isDifferentConversation || document.visibilityState !== 'visible';
      if (isAway) playNotificationSound();
      if (row.conversation_id === currentConversationId) {
        void appendMessageIfMissing(row);
        if (!isAway) void markRead(currentConversationId);
      }
      void fetchConversations();
    })
    .on('postgres_changes', {
      event: 'UPDATE', schema: 'public', table: 'messaging_messages',
      filter: `company_key=eq.${currentCompanyKey}`
    }, (payload) => {
      const row = payload.new;
      if (!row) return;
      if (row.conversation_id === currentConversationId) void updateMessageInPlace(row);
      void fetchConversations();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'messaging_typing' }, (payload) => {
      const row = payload.new || payload.old;
      if (row?.conversation_id === currentConversationId) void fetchTypingState(currentConversationId);
    })
    .on('postgres_changes', {
      event: '*', schema: 'public', table: 'messaging_participants',
      filter: `company_key=eq.${currentCompanyKey}`
    }, (payload) => {
      if (payload.new?.user_id === activeUserId && payload.new.conversation_id === currentConversationId) return;
      void fetchConversations();
      if (currentConversationId && !activeVoicePlayer) void renderMessages();
    })
    .subscribe();
}

function startPolling() {
  window.clearInterval(pollTimer);
  pollTimer = window.setInterval(() => {
    if (!currentCompanyKey || !activeUserId || document.hidden) return;
    void fetchConversations();
    callsController?.poll();
    if (currentConversationId) {
      void fetchTypingState(currentConversationId);
    }
  }, 15000);
}

export function initMessaging(clientProvider, options = {}) {
  if (!dialog) return null;
  getSupabaseClient = typeof clientProvider === 'function' ? clientProvider : () => clientProvider;
  onOpenCompanyConversation = typeof options.onOpenCompanyConversation === 'function' ? options.onOpenCompanyConversation : null;
  updateSoundButton();
  updatePushUi();

  callsController = initCalls({
    getSupabase: () => client(),
    getContext: () => ({
      activeUserId,
      activeUserName: activeUserName || userName(activeUserId),
      currentCompanyKey,
      currentCompanyName,
      companyUsers
    }),
    userName,
    onToast: (message) => showStatus(message, /refus|indisponible|échec|impossible|limite|occupé/i.test(String(message || ''))),
    onCallMessageLogged: (conversationId) => {
      void fetchConversations();
      if (conversationId && conversationId === currentConversationId) {
        void loadMessages(conversationId, { initial: true });
      }
    }
  });

  const triggerCall = (kind) => {
    const conversation = conversations.find((item) => item.id === currentConversationId);
    if (!conversation) return;
    closeCallGroupMenu();
    void callsController?.startCall({
      conversationId: conversation.id,
      mode: conversation.kind === 'group' ? 'group' : 'direct',
      kind,
      targetLabel: conversationTitle(conversation)
    });
  };
  callAudioButton?.addEventListener('click', () => triggerCall('audio'));
  callVideoButton?.addEventListener('click', () => triggerCall('video'));
  callGroupButton?.addEventListener('click', (event) => {
    event.stopPropagation();
    if (!callGroupMenu) return;
    const willOpen = callGroupMenu.hidden;
    callGroupMenu.hidden = !willOpen;
    callGroupButton.setAttribute('aria-expanded', String(willOpen));
  });
  callGroupAudioButton?.addEventListener('click', () => triggerCall('audio'));
  callGroupVideoButton?.addEventListener('click', () => triggerCall('video'));

  if (!pushInitialized && 'serviceWorker' in navigator) {
    pushInitialized = true;
    navigator.serviceWorker.addEventListener('message', (event) => {
      if (event.data?.type === 'CALL_OPEN') {
        const targetCompany = event.data.companyKey || currentCompanyKey;
        const targetConversation = event.data.conversationId || null;
        const targetCall = event.data.callId || null;
        const callAction = event.data.callAction || '';
        if (onOpenCompanyConversation && targetCompany) {
          void onOpenCompanyConversation(targetCompany, targetConversation, { callId: targetCall, callAction });
        } else if (targetCall) {
          callsController?.openIncomingFromPush(targetCall, callAction);
        }
        return;
      }
      if (event.data?.type === 'MESSAGING_OPEN_CONVERSATION') {
        const targetCompany = event.data.companyKey || currentCompanyKey;
        const targetConversation = event.data.conversationId || null;
        if (onOpenCompanyConversation && targetCompany) {
          void onOpenCompanyConversation(targetCompany, targetConversation);
        } else if (targetConversation) {
          pendingOpenConversationId = targetConversation;
          if (!dialog.open) dialog.showModal();
          void selectConversation(targetConversation);
        }
      }
    });
    document.addEventListener('visibilitychange', () => {
      syncActiveStateToServiceWorker();
      if (document.visibilityState === 'visible') {
        callsController?.poll();
        if (dialog.open && currentConversationId) void markRead(currentConversationId);
      }
    });
  }

  pushButton?.addEventListener('click', () => void ensurePushSubscription({ askPermission: true }));
  pushBannerEnable?.addEventListener('click', () => {
    localStorage.setItem('bs_messaging_push_dismissed', '0');
    void ensurePushSubscription({ askPermission: true });
  });
  pushBannerDismiss?.addEventListener('click', () => {
    localStorage.setItem('bs_messaging_push_dismissed', '1');
    if (pushBanner) pushBanner.hidden = true;
  });
  iosHelpClose?.addEventListener('click', () => {
    sessionStorage.setItem('bs_messaging_ios_help_dismissed', '1');
    if (iosHelp) iosHelp.hidden = true;
  });

  openButton?.addEventListener('click', () => {
    updatePushUi();
    syncActiveStateToServiceWorker();
    if (currentCompanyKey && activeUserId) {
      void fetchConversations();
      void fetchCompanyUsers();
    }
  });
  dialog.addEventListener('close', () => {
    void setTyping(false);
    stopActiveVoicePlayer();
    syncActiveStateToServiceWorker();
    if (imageDialog?.open) imageDialog.close();
  });
  soundToggle?.addEventListener('click', () => {
    soundEnabled = !soundEnabled;
    localStorage.setItem('bs_messaging_sound', soundEnabled ? 'on' : 'off');
    updateSoundButton();
  });
  backButton?.addEventListener('click', () => {
    layout?.classList.remove('chat-open');
    void setTyping(false);
    currentConversationId = null;
    updateCallButtons(null);
    syncActiveStateToServiceWorker();
  });
  colleagueSearch?.addEventListener('input', renderColleagueResults);
  conversationSearch?.addEventListener('input', renderConversations);
  loadMoreButton?.addEventListener('click', () => {
    if (currentConversationId && messages.length) {
      void loadMessages(currentConversationId, { before: messages[0].created_at });
    }
  });
  messagesContainer?.addEventListener('scroll', () => {
    if (messagesContainer.scrollTop < 60 && hasMoreMessages && !loadingOlder && currentConversationId && messages.length) {
      void loadMessages(currentConversationId, { before: messages[0].created_at });
    }
  });
  messageInput?.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void sendComposer();
    } else if (event.key === 'Escape' && emojiPicker && !emojiPicker.hidden) {
      event.preventDefault();
      closeEmojiPicker();
    }
  });
  messageInput?.addEventListener('input', () => {
    notifyTypingActivity();
  });
  messageInput?.addEventListener('blur', () => {
    window.clearTimeout(typingTimer);
    void setTyping(false);
  });
  contextCancel?.addEventListener('click', () => clearComposerContext({ clearInputIfEditing: true }));
  buildEmojiPicker();
  emojiButton?.addEventListener('click', (event) => {
    event.stopPropagation();
    if (!emojiPicker) return;
    const willOpen = emojiPicker.hidden;
    emojiPicker.hidden = !willOpen;
    emojiButton.setAttribute('aria-expanded', String(willOpen));
  });
  document.addEventListener('click', (event) => {
    if (emojiPicker && !emojiPicker.hidden && !emojiPicker.contains(event.target) && !emojiButton?.contains(event.target)) {
      closeEmojiPicker();
    }
    if (callGroupMenu && !callGroupMenu.hidden && !callGroupMenu.contains(event.target) && !callGroupButton?.contains(event.target)) {
      closeCallGroupMenu();
    }
    if (!event.target.closest?.('.messaging-bubble.actions-open')) {
      for (const openBubble of messageList?.querySelectorAll('.messaging-bubble.actions-open') || []) {
        openBubble.classList.remove('actions-open');
      }
    }
  });
  dialog.addEventListener('cancel', (event) => {
    if (emojiPicker && !emojiPicker.hidden) {
      event.preventDefault();
      closeEmojiPicker();
    }
  });
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', syncViewportHeight);
    window.visualViewport.addEventListener('scroll', syncViewportHeight);
  }
  openButton?.addEventListener('click', () => {
    window.setTimeout(syncViewportHeight, 0);
  });
  sendButton?.addEventListener('click', () => void sendComposer());
  attachButton?.addEventListener('click', () => fileInput.click());
  fileInput?.addEventListener('change', () => void processAttachment(fileInput.files?.[0]));
  voiceButton?.addEventListener('click', () => void startRecording());
  voicePlayButton?.addEventListener('click', () => {
    if (!recordedUrl) return;
    if (previewAudio) {
      previewAudio.pause();
      previewAudio = null;
      voicePlayButton.textContent = 'Écouter';
      return;
    }
    previewAudio = new Audio(recordedUrl);
    previewAudio.addEventListener('ended', () => {
      previewAudio = null;
      voicePlayButton.textContent = 'Écouter';
    });
    void previewAudio.play().then(() => { voicePlayButton.textContent = 'Pause'; }).catch(() => {
      previewAudio = null;
      showStatus('Impossible de lire l’enregistrement.', true);
    });
  });
  voiceCancelButton?.addEventListener('click', async () => {
    await stopRecording();
    clearRecording();
    showStatus('Enregistrement annulé.');
  });
  voiceSendButton?.addEventListener('click', async () => {
    await stopRecording();
    const blob = recordedBlob;
    const seconds = Math.min(MAX_VOICE_SECONDS, Math.max(1, recordedSeconds));
    const kind = String(blob?.type || 'audio/webm').split(';')[0];
    const ext = kind === 'audio/ogg' ? 'ogg' : kind === 'audio/mp4' ? 'm4a' : kind === 'audio/mpeg' ? 'mp3' : kind === 'audio/wav' ? 'wav' : 'webm';
    const file = blob ? new File([blob], `vocal-${Date.now()}.${ext}`, { type: kind }) : null;
    clearRecording();
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      showStatus('Message vocal trop volumineux : limite de 5 Mo.', true);
      return;
    }
    await sendMessage({
      attachment: { file, classification: { kind: 'voice', mime: kind, ext } },
      voiceDuration: seconds,
      replyToId: replyingToMessage?.id || null
    });
    clearComposerContext();
  });
  for (const closeButton of imageDialog?.querySelectorAll('[data-dialog-close]') || []) {
    closeButton.addEventListener('click', () => imageDialog.close());
  }
  imageDialog?.addEventListener('click', (event) => {
    if (event.target === imageDialog || event.target.classList?.contains('messaging-image-dialog-inner')) {
      imageDialog.close();
    }
  });

  return {
    start(companyKey, companyName, userId, displayName = '', startOptions = {}) {
      const requestedConv = startOptions?.initialConversationId || null;
      const requestedCall = startOptions?.initialCallId || null;
      const requestedCallAction = startOptions?.initialCallAction || '';
      const shouldAutoOpen = Boolean(startOptions?.autoOpen && requestedConv);
      if (currentCompanyKey === companyKey && activeUserId === userId) {
        if (displayName) activeUserName = displayName;
        if (requestedConv) {
          if (shouldAutoOpen && !dialog.open) dialog.showModal();
          void selectConversation(requestedConv);
        }
        if (requestedCall) {
          callsController?.openIncomingFromPush(requestedCall, requestedCallAction);
        }
        return;
      }
      this.destroy();
      client();
      activeUserId = userId;
      activeUserName = displayName;
      currentCompanyKey = companyKey;
      currentCompanyName = companyName || '';
      pendingOpenConversationId = requestedConv;
      pendingOpenCallId = requestedCall;
      pendingOpenCallAction = requestedCallAction;
      if (companyLabel) companyLabel.textContent = `Messagerie interne · ${currentCompanyName}`;
      messages = [];
      conversations = [];
      companyUsers = [];
      currentConversationId = null;
      layout?.classList.remove('chat-open');
      if (composer) composer.hidden = true;
      unreadTotal = 0;
      updateUnreadBadge();
      updatePushUi();
      syncActiveStateToServiceWorker();
      startPolling();
      void (async () => {
        const sb = client();
        if (!sb) {
          showStatus('Messagerie indisponible : client non initialisé.', true);
          return;
        }
        const { error } = await sb.rpc('messaging_join_group', { p_company_key: companyKey });
        if (error) {
          showStatus(`Messagerie indisponible : ${error.message}`, true);
          return;
        }
        await Promise.all([fetchCompanyUsers(), fetchConversations()]);
        subscribeRealtime();
        callsController?.start(companyKey, userId, {
          initialCallId: pendingOpenCallId,
          initialCallAction: pendingOpenCallAction
        });
        pendingOpenCallId = null;
        pendingOpenCallAction = '';
        void ensurePushSubscription({ askPermission: false });
        if (pendingOpenConversationId) {
          const targetId = pendingOpenConversationId;
          pendingOpenConversationId = null;
          if (shouldAutoOpen && !dialog.open) dialog.showModal();
          await selectConversation(targetId);
        }
      })();
    },
    refresh() {
      if (!currentCompanyKey || !activeUserId) return;
      void Promise.all([fetchCompanyUsers(), fetchConversations()]);
    },
    destroy() {
      window.clearInterval(pollTimer);
      window.clearTimeout(typingTimer);
      teardownRealtime();
      callsController?.destroy();
      updateCallButtons(null);
      stopActiveVoicePlayer();
      clearRecording();
      clearAttachment();
      clearComposerContext({ clearInputIfEditing: true });
      closeEmojiPicker();
      replyCache.clear();
      isCurrentlyTyping = false;
      lastTypingSentAt = 0;
      if (dialog?.open) dialog.close();
      activeUserId = null;
      activeUserName = '';
      currentCompanyKey = null;
      currentConversationId = null;
      conversations = [];
      messages = [];
      companyUsers = [];
      unreadTotal = 0;
      lastConversationsSignature = '';
      updateUnreadBadge();
      syncActiveStateToServiceWorker();
    }
  };
}
