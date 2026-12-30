const DEFAULT_MESSAGE = 'Veuillez patienter…';
const SHOW_DELAY_MS = 120;
const MINIMUM_VISIBLE_MS = 320;
const activeLoads = new Map();
const overlay = createOverlay();
let nextLoadId = 0;
let showTimer;
let hideTimer;
let visibleSince = 0;

export function beginLoading(message = DEFAULT_MESSAGE) {
  if (document.getElementById('app-loader')) return () => {};
  const loadId = ++nextLoadId;
  activeLoads.set(loadId, message);
  window.clearTimeout(hideTimer);
  updateMessage();

  if (activeLoads.size === 1) {
    visibleSince = Date.now();
    showTimer = window.setTimeout(() => {
      if (activeLoads.size === 0) return;
      showOverlay();
    }, SHOW_DELAY_MS);
  }

  let finished = false;
  return () => {
    if (finished) return;
    finished = true;
    activeLoads.delete(loadId);

    if (activeLoads.size > 0) {
      updateMessage();
      return;
    }

    window.clearTimeout(showTimer);
    const hideDelay = overlay.hidden
      ? 0
      : Math.max(0, MINIMUM_VISIBLE_MS - (Date.now() - visibleSince));
    hideTimer = window.setTimeout(() => {
      if (activeLoads.size > 0) return;
      hideOverlay();
    }, hideDelay);
  };
}

export async function withLoading(message, operation) {
  const finishLoading = beginLoading(message);
  try {
    return await operation();
  } finally {
    finishLoading();
  }
}

function isSilentBackgroundRequest(parsedUrl) {
  const path = parsedUrl.pathname;
  if (path.endsWith('/auth/v1/token') && parsedUrl.searchParams.get('grant_type') === 'refresh_token') {
    return true;
  }
  if (
    path.includes('/rest/v1/messaging_conversations')
    || path.includes('/rest/v1/messaging_participants')
    || path.includes('/rest/v1/messaging_messages')
    || path.includes('/rest/v1/messaging_typing')
    || path.includes('/rest/v1/messaging_push_subscriptions')
    || path.includes('/rest/v1/rpc/messaging_')
    || path.includes('/functions/v1/send-messaging-push')
    || path.includes('/storage/v1/object/sign/messaging-private/')
  ) {
    return true;
  }
  return false;
}

export function loadingFetch(input, init) {
  const requestUrl = input instanceof Request
    ? input.url
    : input instanceof URL ? input.href : String(input);
  const parsedUrl = new URL(requestUrl, window.location.href);
  if (isSilentBackgroundRequest(parsedUrl)) return fetch(input, init);

  const finishLoading = beginLoading();
  return Promise.resolve().then(() => fetch(input, init)).finally(finishLoading);
}

function updateMessage() {
  let message = DEFAULT_MESSAGE;
  for (const activeMessage of activeLoads.values()) message = activeMessage;
  overlay.querySelector('.app-loading-message').textContent = message;
}

function showOverlay() {
  if (document.getElementById('app-loader')) return;
  if (!overlay.open) overlay.showModal();
  overlay.hidden = false;
  document.body.classList.add('app-loading-active');
}

function hideOverlay() {
  overlay.hidden = true;
  document.body.classList.remove('app-loading-active');
  if (overlay.open) overlay.close();
}

function createOverlay() {
  const loadingOverlay = document.createElement('dialog');
  loadingOverlay.className = 'app-loading-overlay';
  loadingOverlay.hidden = true;
  loadingOverlay.setAttribute('aria-hidden', 'false');

  const content = document.createElement('div');
  content.className = 'app-loading-content';

  const spinner = document.createElement('div');
  spinner.className = 'app-loading-spinner';
  spinner.setAttribute('aria-hidden', 'true');

  const message = document.createElement('p');
  message.className = 'app-loading-message';
  message.setAttribute('role', 'status');
  message.setAttribute('aria-live', 'polite');
  message.setAttribute('aria-atomic', 'true');
  message.textContent = DEFAULT_MESSAGE;

  loadingOverlay.addEventListener('cancel', (event) => event.preventDefault());
  content.append(spinner, message);
  loadingOverlay.append(content);
  document.body.append(loadingOverlay);
  return loadingOverlay;
}
