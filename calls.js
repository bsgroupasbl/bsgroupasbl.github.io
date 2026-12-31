import {
  CALL_MAX_GROUP_PARTICIPANTS,
  CALL_PUSH_INTERVAL_MS,
  CALL_PUSH_MAX_SENDS,
  CALL_RING_TIMEOUT_MS,
  DEFAULT_STUN_SERVERS,
  fetchCallIceServers
} from './calls-config.js?v=calls-2';

function initialsFor(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function formatCallDuration(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  const hours = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hours > 0) return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatCallLogSummary({ mode, kind, status, durationSeconds }) {
  const prefix = mode === 'group'
    ? (kind === 'video' ? 'Appel de groupe vidéo' : 'Appel de groupe audio')
    : (kind === 'video' ? 'Appel vidéo' : 'Appel audio');
  if (status === 'missed') return `${prefix} manqué`;
  if (status === 'declined') return `${prefix} refusé`;
  if (status === 'busy') return `${prefix} · Occupé`;
  if (status === 'failed') return `${prefix} échoué (connexion)`;
  const total = Math.max(0, Math.round(Number(durationSeconds) || 0));
  if (total === 0) return `${prefix} · 0 s`;
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  if (mins > 0) return `${prefix} · ${mins} min ${String(secs).padStart(2, '0')}`;
  return `${prefix} · ${secs} s`;
}

export function initCalls(deps = {}) {
  const incomingDialog = document.querySelector('#call-incoming-dialog');
  const incomingAvatar = document.querySelector('#call-incoming-avatar');
  const incomingName = document.querySelector('#call-incoming-name');
  const incomingType = document.querySelector('#call-incoming-type');
  const incomingAcceptButton = document.querySelector('#call-incoming-accept');
  const incomingDeclineButton = document.querySelector('#call-incoming-decline');

  const activeDialog = document.querySelector('#call-active-dialog');
  const activeTitle = document.querySelector('#call-active-title');
  const activeStatus = document.querySelector('#call-active-status');
  const activeTimer = document.querySelector('#call-active-timer');
  const activeBanner = document.querySelector('#call-active-banner');
  const activeStage = document.querySelector('#call-stage');
  const remoteGrid = document.querySelector('#call-remote-grid');
  const localVideo = document.querySelector('#call-local-video');
  const localPip = document.querySelector('#call-local-pip');
  const localAvatar = document.querySelector('#call-local-avatar');
  const muteButton = document.querySelector('#call-toggle-mute');
  const cameraButton = document.querySelector('#call-toggle-camera');
  const flipCameraButton = document.querySelector('#call-flip-camera');
  const speakerButton = document.querySelector('#call-toggle-speaker');
  const hangupButton = document.querySelector('#call-hangup');

  if (!incomingDialog || !activeDialog) return null;

  const getSb = () => deps.getSupabase?.() || null;
  const getCtx = () => deps.getContext?.() || {};
  const resolveName = (id, fallback = '') => {
    const resolved = deps.userName?.(id);
    if (resolved && resolved !== 'Utilisateur') return resolved;
    return fallback || 'Utilisateur';
  };

  let callState = 'idle'; // 'idle' | 'incoming' | 'outgoing' | 'active'
  let currentCall = null; // { id, company_key, conversation_id, initiator_id, initiator_name, kind, mode, status }
  let pendingIncoming = null;
  let localStream = null;
  let isMuted = false;
  let isVideoOff = true;
  let facingMode = 'user';
  let speakerOn = true;
  let selectedSinkId = '';
  let peers = new Map(); // peerId -> { pc, stream, name, muted, videoOff, pendingCandidates, iceRestarted, failTimer }
  let signalingChannel = null;
  let incomingChannel = null;
  let ringTimeoutTimer = 0;
  let incomingTimeoutTimer = 0;
  let durationTimer = 0;
  let callConnectedAt = 0;
  let pushLoopTimer = 0;
  let pushSendCount = 0;
  let ringtoneTimer = 0;
  let vibrationTimer = 0;
  let ringAudioCtx = null;
  let mediaSyncTimer = 0;
  let bannerTimer = 0;
  let handledCallIds = new Set();
  let lastCompanyKey = null;
  let lastUserId = null;
  let activeIceServers = [...DEFAULT_STUN_SERVERS];
  let activeTurnEnabled = false;

  function showBanner(text, isError = false, autoClearMs = 6000) {
    if (!activeBanner) return;
    window.clearTimeout(bannerTimer);
    activeBanner.textContent = text || '';
    activeBanner.classList.toggle('is-error', Boolean(isError));
    activeBanner.hidden = !text;
    if (text && autoClearMs > 0) {
      bannerTimer = window.setTimeout(() => {
        activeBanner.hidden = true;
        activeBanner.textContent = '';
      }, autoClearMs);
    }
  }

  function closeLocalNotifications(callId) {
    if (!callId || !('serviceWorker' in navigator)) return;
    try {
      navigator.serviceWorker.ready.then((reg) => {
        reg.getNotifications?.({ tag: `bs-call-${callId}` }).then((list) => {
          for (const n of list || []) n.close();
        }).catch(() => {});
      }).catch(() => {});
    } catch {}
  }

  function stopToneLoop() {
    window.clearInterval(ringtoneTimer);
    window.clearInterval(vibrationTimer);
    ringtoneTimer = 0;
    vibrationTimer = 0;
    try { navigator.vibrate?.(0); } catch {}
    if (ringAudioCtx) {
      try { void ringAudioCtx.close(); } catch {}
      ringAudioCtx = null;
    }
  }

  function playBeepSequence(frequencies, durations, volume = 0.06) {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!ringAudioCtx || ringAudioCtx.state === 'closed') {
        ringAudioCtx = new AudioCtx();
      }
      if (ringAudioCtx.state === 'suspended') {
        ringAudioCtx.resume().catch(() => {});
      }
      let offset = ringAudioCtx.currentTime;
      frequencies.forEach((freq, i) => {
        const dur = durations[i] || 0.2;
        const osc = ringAudioCtx.createOscillator();
        const gain = ringAudioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.0001, offset);
        gain.gain.exponentialRampToValueAtTime(volume, offset + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, offset + dur - 0.02);
        osc.connect(gain).connect(ringAudioCtx.destination);
        osc.start(offset);
        osc.stop(offset + dur);
        offset += dur + 0.06;
      });
    } catch {}
  }

  function startIncomingRingtone() {
    stopToneLoop();
    const ringOnce = () => playBeepSequence([523.25, 659.25, 783.99], [0.22, 0.22, 0.32], 0.08);
    ringOnce();
    ringtoneTimer = window.setInterval(ringOnce, 2400);
    const vibrateOnce = () => {
      try { navigator.vibrate?.([600, 300, 600, 300, 800]); } catch {}
    };
    vibrateOnce();
    vibrationTimer = window.setInterval(vibrateOnce, 2600);
  }

  function startOutgoingRingback() {
    stopToneLoop();
    const toneOnce = () => playBeepSequence([440], [0.65], 0.04);
    toneOnce();
    ringtoneTimer = window.setInterval(toneOnce, 3200);
  }

  function stopPushLoop(sendCancel = false) {
    window.clearInterval(pushLoopTimer);
    pushLoopTimer = 0;
    pushSendCount = 0;
    if (sendCancel && currentCall?.id) {
      void invokeCallPush(currentCall.id, 'cancel');
    }
  }

  async function invokeCallPush(callId, action) {
    const sb = getSb();
    if (!sb || !callId) return;
    try {
      await sb.functions.invoke('send-call-push', { body: { call_id: callId, action } });
    } catch {}
  }

  function startPushLoop(callId) {
    stopPushLoop(false);
    pushSendCount = 1;
    void invokeCallPush(callId, 'ring');
    pushLoopTimer = window.setInterval(() => {
      if (callState !== 'outgoing' || currentCall?.id !== callId || pushSendCount >= CALL_PUSH_MAX_SENDS) {
        stopPushLoop(false);
        return;
      }
      pushSendCount += 1;
      void invokeCallPush(callId, 'ring');
    }, CALL_PUSH_INTERVAL_MS);
  }

  function startDurationTimer() {
    window.clearInterval(durationTimer);
    if (!callConnectedAt) callConnectedAt = Date.now();
    const tick = () => {
      const secs = Math.floor((Date.now() - callConnectedAt) / 1000);
      if (activeTimer) activeTimer.textContent = formatCallDuration(secs);
    };
    tick();
    durationTimer = window.setInterval(tick, 1000);
  }

  function stopDurationTimer() {
    window.clearInterval(durationTimer);
    durationTimer = 0;
  }

  function updateControlButtons() {
    if (muteButton) {
      muteButton.setAttribute('aria-pressed', String(isMuted));
      muteButton.classList.toggle('is-off', isMuted);
      muteButton.querySelector('span')?.replaceChildren(document.createTextNode(isMuted ? 'Micro coupé' : 'Micro'));
    }
    if (cameraButton) {
      cameraButton.setAttribute('aria-pressed', String(isVideoOff));
      cameraButton.classList.toggle('is-off', isVideoOff);
      cameraButton.querySelector('span')?.replaceChildren(document.createTextNode(isVideoOff ? 'Caméra coupée' : 'Caméra'));
    }
    if (flipCameraButton) {
      flipCameraButton.hidden = isVideoOff;
    }
    if (speakerButton) {
      speakerButton.setAttribute('aria-pressed', String(speakerOn));
      speakerButton.classList.toggle('is-off', !speakerOn);
      speakerButton.querySelector('span')?.replaceChildren(document.createTextNode(speakerOn ? 'Haut-parleur' : 'Écouteur'));
    }
    if (localPip) {
      localPip.classList.toggle('video-off', isVideoOff);
      const { activeUserName } = getCtx();
      if (localAvatar) localAvatar.textContent = initialsFor(activeUserName || 'Moi');
    }
    if (activeStage) {
      activeStage.dataset.mode = currentCall?.mode || 'direct';
      activeStage.dataset.peerCount = String(peers.size);
    }
  }

  function renderRemoteTiles() {
    if (!remoteGrid) return;
    remoteGrid.dataset.count = String(peers.size);
    if (activeStage) activeStage.dataset.peerCount = String(peers.size);

    const existingIds = new Set();
    for (const [peerId, peer] of peers.entries()) {
      existingIds.add(peerId);
      let tile = remoteGrid.querySelector(`[data-peer-id="${CSS.escape(peerId)}"]`);
      if (!tile) {
        tile = document.createElement('div');
        tile.className = 'call-tile';
        tile.dataset.peerId = peerId;
        const video = document.createElement('video');
        video.autoplay = true;
        video.playsInline = true;
        const avatar = document.createElement('div');
        avatar.className = 'call-tile-avatar';
        const label = document.createElement('div');
        label.className = 'call-tile-label';
        const nameSpan = document.createElement('span');
        nameSpan.className = 'call-tile-name';
        const muteIcon = document.createElement('span');
        muteIcon.className = 'call-tile-muted';
        muteIcon.textContent = 'Micro coupé';
        muteIcon.hidden = true;
        label.append(nameSpan, muteIcon);
        tile.append(video, avatar, label);
        remoteGrid.append(tile);
      }
      const video = tile.querySelector('video');
      const avatar = tile.querySelector('.call-tile-avatar');
      const nameSpan = tile.querySelector('.call-tile-name');
      const muteIcon = tile.querySelector('.call-tile-muted');
      const displayName = peer.name || resolveName(peerId);
      if (nameSpan) nameSpan.textContent = displayName;
      if (avatar) avatar.textContent = initialsFor(displayName);
      if (muteIcon) muteIcon.hidden = !peer.muted;
      const hasLiveVideo = !peer.videoOff && peer.stream?.getVideoTracks?.().some((t) => t.readyState === 'live' && t.enabled);
      tile.classList.toggle('video-off', !hasLiveVideo);
      if (video && video.srcObject !== peer.stream && peer.stream) {
        video.srcObject = peer.stream;
        video.play?.().catch(() => {});
        if (selectedSinkId && typeof video.setSinkId === 'function') {
          video.setSinkId(selectedSinkId).catch(() => {});
        }
      }
    }

    for (const oldTile of [...remoteGrid.querySelectorAll('.call-tile')]) {
      if (!existingIds.has(oldTile.dataset.peerId)) oldTile.remove();
    }

    if (peers.size === 0 && currentCall?.mode === 'direct') {
      if (activeStatus && callState === 'outgoing') activeStatus.textContent = 'Appel en cours…';
    } else if (callState === 'active' && activeStatus) {
      activeStatus.textContent = currentCall?.mode === 'group'
        ? `${peers.size + 1}/${CALL_MAX_GROUP_PARTICIPANTS} participants`
        : 'En communication';
    }
  }

  async function acquireLocalMedia(requestVideo) {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Votre navigateur ne permet pas les appels audio/vidéo (HTTPS requis).');
    }
    const audioConstraints = {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true
    };
    const videoConstraints = {
      facingMode,
      width: { ideal: 1280 },
      height: { ideal: 720 }
    };
    if (!requestVideo) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints, video: false });
        return { stream, videoEnabled: false, fallbackNotice: '' };
      } catch (error) {
        const name = String(error?.name || '');
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          throw new Error('Accès au microphone refusé. Autorisez le microphone dans les réglages de votre navigateur.');
        }
        if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          throw new Error('Aucun microphone détecté sur cet appareil.');
        }
        throw new Error('Impossible d’accéder au microphone.');
      }
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints, video: videoConstraints });
      return { stream, videoEnabled: true, fallbackNotice: '' };
    } catch (videoErr) {
      const errName = String(videoErr?.name || '');
      // Tenter automatiquement en audio seul si la caméra est refusée ou absente
      try {
        const audioOnlyStream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints, video: false });
        const reason = (errName === 'NotAllowedError' || errName === 'PermissionDeniedError')
          ? 'Caméra refusée — l’appel continue en audio seul.'
          : 'Caméra indisponible — l’appel continue en audio seul.';
        return { stream: audioOnlyStream, videoEnabled: false, fallbackNotice: reason };
      } catch (audioErr) {
        const audioName = String(audioErr?.name || '');
        if (audioName === 'NotAllowedError' || audioName === 'PermissionDeniedError') {
          throw new Error('Accès au microphone et à la caméra refusé. Autorisez le microphone dans les paramètres du navigateur.');
        }
        throw new Error('Microphone et caméra indisponibles sur cet appareil.');
      }
    }
  }

  function attachLocalStreamToPreview() {
    if (!localVideo) return;
    localVideo.srcObject = localStream || null;
    if (localStream) localVideo.play?.().catch(() => {});
    updateControlButtons();
  }

  function stopLocalTracks() {
    if (!localStream) return;
    for (const track of localStream.getTracks()) {
      try { track.stop(); } catch {}
    }
    localStream = null;
    if (localVideo) localVideo.srcObject = null;
  }

  function sendSignal(eventName, payload) {
    if (!signalingChannel) return;
    try {
      void signalingChannel.send({ type: 'broadcast', event: eventName, payload });
    } catch {}
  }

  function scheduleMediaSync() {
    window.clearTimeout(mediaSyncTimer);
    mediaSyncTimer = window.setTimeout(() => {
      const sb = getSb();
      if (!sb || !currentCall?.id) return;
      void sb.rpc('messaging_update_call_media_state', {
        p_call_id: currentCall.id,
        p_muted: isMuted,
        p_video_off: isVideoOff
      });
    }, 180);
  }

  function broadcastMediaState() {
    const { activeUserId } = getCtx();
    sendSignal('media-state', { from: activeUserId, muted: isMuted, videoOff: isVideoOff });
    scheduleMediaSync();
  }

  function closePeer(peerId) {
    const peer = peers.get(peerId);
    if (!peer) return;
    window.clearTimeout(peer.failTimer);
    try {
      peer.pc.onicecandidate = null;
      peer.pc.ontrack = null;
      peer.pc.onconnectionstatechange = null;
      peer.pc.oniceconnectionstatechange = null;
      peer.pc.close();
    } catch {}
    peers.delete(peerId);
    renderRemoteTiles();
  }

  function closeAllPeers() {
    for (const peerId of [...peers.keys()]) closePeer(peerId);
  }

  async function flushPendingCandidates(peer) {
    if (!peer?.pc?.remoteDescription) return;
    const queue = peer.pendingCandidates.splice(0);
    for (const candidate of queue) {
      try {
        await peer.pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {}
    }
  }

  async function createOfferForPeer(peerId, { iceRestart = false } = {}) {
    const peer = peers.get(peerId);
    const { activeUserId } = getCtx();
    if (!peer || !activeUserId) return;
    try {
      peer.makingOffer = true;
      const offer = await peer.pc.createOffer({
        offerToReceiveAudio: true,
        offerToReceiveVideo: true,
        ...(iceRestart ? { iceRestart: true } : {})
      });
      await peer.pc.setLocalDescription(offer);
      sendSignal('offer', { from: activeUserId, to: peerId, sdp: peer.pc.localDescription });
    } catch (error) {
      console.warn('WebRTC offer error:', error);
    } finally {
      peer.makingOffer = false;
    }
  }

  function ensurePeer(peerId, peerName = '') {
    if (peers.has(peerId)) {
      const existing = peers.get(peerId);
      if (peerName) existing.name = peerName;
      return existing;
    }
    const { activeUserId } = getCtx();
    const pc = new RTCPeerConnection({ iceServers: activeIceServers });
    const stream = new MediaStream();
    const peer = {
      pc,
      stream,
      name: peerName || resolveName(peerId),
      muted: false,
      videoOff: currentCall?.kind !== 'video',
      pendingCandidates: [],
      makingOffer: false,
      iceRestarted: false,
      failTimer: 0
    };
    peers.set(peerId, peer);

    if (localStream) {
      for (const track of localStream.getTracks()) {
        pc.addTrack(track, localStream);
      }
    }

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        sendSignal('ice-candidate', {
          from: activeUserId,
          to: peerId,
          candidate: event.candidate.toJSON()
        });
      }
    };

    pc.ontrack = (event) => {
      const [remoteStream] = event.streams || [];
      if (remoteStream) {
        for (const track of remoteStream.getTracks()) {
          if (!peer.stream.getTracks().some((t) => t.id === track.id)) {
            peer.stream.addTrack(track);
          }
        }
      } else if (event.track) {
        if (!peer.stream.getTracks().some((t) => t.id === event.track.id)) {
          peer.stream.addTrack(event.track);
        }
      }
      if (event.track.kind === 'video') {
        peer.videoOff = false;
        event.track.onmute = () => renderRemoteTiles();
        event.track.onunmute = () => renderRemoteTiles();
      }
      renderRemoteTiles();
    };

    const handleConnectionState = () => {
      const state = pc.iceConnectionState || pc.connectionState;
      if (state === 'connected' || state === 'completed') {
        window.clearTimeout(peer.failTimer);
        peer.failTimer = 0;
        peer.iceRestarted = false;
        if (callState !== 'active') {
          callState = 'active';
          stopToneLoop();
          stopPushLoop(true);
          window.clearTimeout(ringTimeoutTimer);
          if (!callConnectedAt) callConnectedAt = Date.now();
          startDurationTimer();
        }
        renderRemoteTiles();
      } else if (state === 'failed') {
        if (!peer.iceRestarted) {
          peer.iceRestarted = true;
          showBanner('Connexion instable — nouvelle tentative…', false, 5000);
          if (activeUserId < peerId) void createOfferForPeer(peerId, { iceRestart: true });
        }
        if (!peer.failTimer) {
          peer.failTimer = window.setTimeout(() => {
            if ((pc.iceConnectionState === 'failed' || pc.connectionState === 'failed') && currentCall) {
              const turnHint = activeTurnEnabled
                ? 'Vérifiez votre connexion Internet ou l’état du relais TURN Cloudflare.'
                : 'Le relais TURN Cloudflare n’est pas actif — la connexion directe STUN peut échouer entre réseaux différents (4G/Wi-Fi).';
              showBanner(`Échec de connexion avec ${peer.name}. ${turnHint}`, true, 0);
              if (currentCall.mode === 'direct') {
                void endCall('failed');
              } else {
                closePeer(peerId);
              }
            }
          }, 6000);
        }
      }
    };
    pc.oniceconnectionstatechange = handleConnectionState;
    pc.onconnectionstatechange = handleConnectionState;

    renderRemoteTiles();
    return peer;
  }

  function teardownSignalingChannel() {
    const sb = getSb();
    if (signalingChannel && sb) {
      try { void sb.removeChannel(signalingChannel); } catch {}
    }
    signalingChannel = null;
  }

  async function joinSignalingChannel(callId) {
    const sb = getSb();
    const { activeUserId, activeUserName } = getCtx();
    if (!sb || !callId || !activeUserId) return;
    teardownSignalingChannel();

    const ch = sb.channel(`call:${callId}`, {
      config: {
        private: true,
        broadcast: { self: false }
      }
    });
    signalingChannel = ch;

    ch.on('broadcast', { event: 'peer-joined' }, async ({ payload }) => {
      if (!payload?.from || payload.from === activeUserId || !currentCall || currentCall.id !== callId) return;
      if (currentCall.mode === 'group' && peers.size >= CALL_MAX_GROUP_PARTICIPANTS - 1 && !peers.has(payload.from)) {
        showBanner(`Limite de ${CALL_MAX_GROUP_PARTICIPANTS} participants atteinte.`, true, 5000);
        return;
      }
      const peer = ensurePeer(payload.from, payload.name || resolveName(payload.from));
      peer.muted = Boolean(payload.muted);
      peer.videoOff = Boolean(payload.videoOff);
      renderRemoteTiles();
      if (callState === 'outgoing') {
        callState = 'active';
        stopToneLoop();
        stopPushLoop(true);
        window.clearTimeout(ringTimeoutTimer);
        if (!callConnectedAt) callConnectedAt = Date.now();
        startDurationTimer();
      }
      // Répondre avec notre état et initier l'offre de façon déterministe (sans collision)
      sendSignal('media-state', { from: activeUserId, name: activeUserName, muted: isMuted, videoOff: isVideoOff });
      if (activeUserId < payload.from) {
        await createOfferForPeer(payload.from);
      } else {
        // Demander à l'autre pair (ID plus petit) de créer l'offre s'il vient d'arriver
        sendSignal('peer-ready', { from: activeUserId, to: payload.from, name: activeUserName, muted: isMuted, videoOff: isVideoOff });
      }
    });

    ch.on('broadcast', { event: 'peer-ready' }, async ({ payload }) => {
      if (!payload?.from || payload.to !== activeUserId || !currentCall || currentCall.id !== callId) return;
      const peer = ensurePeer(payload.from, payload.name || resolveName(payload.from));
      peer.muted = Boolean(payload.muted);
      peer.videoOff = Boolean(payload.videoOff);
      renderRemoteTiles();
      if (activeUserId < payload.from) {
        await createOfferForPeer(payload.from);
      }
    });

    ch.on('broadcast', { event: 'offer' }, async ({ payload }) => {
      if (!payload?.from || payload.to !== activeUserId || !payload.sdp || !currentCall || currentCall.id !== callId) return;
      const peer = ensurePeer(payload.from, resolveName(payload.from));
      try {
        await peer.pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
        await flushPendingCandidates(peer);
        const answer = await peer.pc.createAnswer();
        await peer.pc.setLocalDescription(answer);
        sendSignal('answer', { from: activeUserId, to: payload.from, sdp: peer.pc.localDescription });
      } catch (error) {
        console.warn('WebRTC offer handling error:', error);
      }
    });

    ch.on('broadcast', { event: 'answer' }, async ({ payload }) => {
      if (!payload?.from || payload.to !== activeUserId || !payload.sdp || !currentCall || currentCall.id !== callId) return;
      const peer = peers.get(payload.from);
      if (!peer) return;
      try {
        await peer.pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
        await flushPendingCandidates(peer);
      } catch (error) {
        console.warn('WebRTC answer handling error:', error);
      }
    });

    ch.on('broadcast', { event: 'ice-candidate' }, async ({ payload }) => {
      if (!payload?.from || payload.to !== activeUserId || !payload.candidate || !currentCall || currentCall.id !== callId) return;
      const peer = ensurePeer(payload.from, resolveName(payload.from));
      try {
        if (peer.pc.remoteDescription) {
          await peer.pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
        } else {
          peer.pendingCandidates.push(payload.candidate);
        }
      } catch {}
    });

    ch.on('broadcast', { event: 'media-state' }, ({ payload }) => {
      if (!payload?.from || payload.from === activeUserId) return;
      const peer = peers.get(payload.from);
      if (!peer) return;
      if (typeof payload.muted === 'boolean') peer.muted = payload.muted;
      if (typeof payload.videoOff === 'boolean') peer.videoOff = payload.videoOff;
      if (payload.name) peer.name = payload.name;
      renderRemoteTiles();
    });

    ch.on('broadcast', { event: 'peer-left' }, ({ payload }) => {
      if (!payload?.from || payload.from === activeUserId) return;
      closePeer(payload.from);
      if (currentCall?.mode === 'direct' && peers.size === 0) {
        void finishLocalCall('ended', { skipRpc: true });
      }
    });

    ch.on('broadcast', { event: 'call-ended' }, ({ payload }) => {
      if (!currentCall || currentCall.id !== callId) return;
      void finishLocalCall(payload?.status || 'ended', { skipRpc: true });
    });

    await new Promise((resolve) => {
      const fallbackTimer = window.setTimeout(resolve, 4000);
      ch.subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          window.clearTimeout(fallbackTimer);
          resolve();
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          window.clearTimeout(fallbackTimer);
          showBanner('Signalisation temps réel indisponible. Vérifiez que supabase/calls.sql a bien été exécuté.', true, 8000);
          resolve();
        }
      });
    });

    sendSignal('peer-joined', { from: activeUserId, name: activeUserName, muted: isMuted, videoOff: isVideoOff });
  }

  function resetCallUi() {
    window.clearTimeout(ringTimeoutTimer);
    window.clearTimeout(incomingTimeoutTimer);
    window.clearTimeout(mediaSyncTimer);
    ringTimeoutTimer = 0;
    incomingTimeoutTimer = 0;
    stopDurationTimer();
    stopToneLoop();
    stopPushLoop(false);
    closeAllPeers();
    stopLocalTracks();
    teardownSignalingChannel();
    if (incomingDialog?.open) incomingDialog.close();
    if (activeDialog?.open) activeDialog.close();
    if (activeTimer) activeTimer.textContent = '0:00';
    if (activeStatus) activeStatus.textContent = '';
    showBanner('', false, 0);
    remoteGrid?.replaceChildren();
    callConnectedAt = 0;
    pendingIncoming = null;
    currentCall = null;
    callState = 'idle';
    isMuted = false;
    isVideoOff = true;
    facingMode = 'user';
    activeIceServers = [...DEFAULT_STUN_SERVERS];
    activeTurnEnabled = false;
    updateControlButtons();
  }

  async function logCallResult(callObj, status, durationSeconds) {
    const sb = getSb();
    if (!sb || !callObj?.id) return;
    const summary = formatCallLogSummary({
      mode: callObj.mode,
      kind: callObj.kind,
      status,
      durationSeconds
    });
    try {
      await sb.rpc('messaging_log_call_message', { p_call_id: callObj.id, p_summary: summary });
      deps.onCallMessageLogged?.(callObj.conversation_id);
    } catch {}
  }

  async function finishLocalCall(finalStatus = 'ended', { skipRpc = false, rpcAction = null, reasonBanner = '' } = {}) {
    const snapshot = currentCall ? { ...currentCall } : null;
    const duration = callConnectedAt ? Math.max(0, Math.round((Date.now() - callConnectedAt) / 1000)) : 0;
    const sb = getSb();

    if (snapshot?.id) {
      handledCallIds.add(snapshot.id);
      closeLocalNotifications(snapshot.id);
      if (finalStatus !== 'ended' || callState === 'outgoing') {
        void invokeCallPush(snapshot.id, 'cancel');
      }
      let resolvedStatus = finalStatus;
      let resolvedDuration = duration;
      if (!skipRpc && sb) {
        const action = rpcAction || (finalStatus === 'missed'
          ? 'missed'
          : finalStatus === 'declined'
            ? 'decline'
            : finalStatus === 'busy'
              ? 'busy'
              : finalStatus === 'failed'
                ? 'failed'
                : (snapshot.mode === 'group' ? 'leave' : 'end'));
        try {
          const { data } = await sb.rpc('messaging_respond_call', { p_call_id: snapshot.id, p_action: action });
          if (data?.status) resolvedStatus = data.status;
          if (typeof data?.duration_seconds === 'number') resolvedDuration = data.duration_seconds;
        } catch {}
      }
      if (snapshot.mode === 'direct' && ['ended', 'missed', 'declined', 'busy', 'failed'].includes(resolvedStatus)) {
        sendSignal('call-ended', { status: resolvedStatus });
      }
      if (['ended', 'missed', 'declined', 'busy', 'failed'].includes(resolvedStatus)) {
        await logCallResult(snapshot, resolvedStatus, resolvedDuration);
      }
    }

    resetCallUi();
    if (reasonBanner) {
      window.setTimeout(() => deps.onToast?.(reasonBanner), 50);
    }
  }

  async function endCall(statusOverride = 'ended') {
    if (!currentCall) {
      resetCallUi();
      return;
    }
    const { activeUserId } = getCtx();
    sendSignal('peer-left', { from: activeUserId });
    await finishLocalCall(statusOverride, {
      rpcAction: statusOverride === 'failed'
        ? 'failed'
        : (currentCall.status === 'ringing' && callState === 'outgoing')
          ? 'missed'
          : (currentCall.mode === 'group' ? 'leave' : 'end')
    });
  }

  async function startCall({ conversationId, mode, kind, targetLabel }) {
    const sb = getSb();
    const { activeUserId, currentCompanyKey } = getCtx();
    if (!sb || !conversationId || !activeUserId || !currentCompanyKey) {
      deps.onToast?.('Messagerie non prête pour passer un appel.');
      return;
    }
    if (callState !== 'idle') {
      deps.onToast?.('Vous êtes déjà en appel.');
      return;
    }

    let media;
    try {
      media = await acquireLocalMedia(kind === 'video');
    } catch (error) {
      deps.onToast?.(error.message || 'Impossible d’accéder au micro/caméra.');
      return;
    }

    const iceResult = await fetchCallIceServers(sb, currentCompanyKey);
    activeIceServers = iceResult.iceServers;
    activeTurnEnabled = iceResult.turnEnabled;

    localStream = media.stream;
    isMuted = false;
    isVideoOff = !media.videoEnabled;
    facingMode = 'user';

    let created;
    try {
      const { data, error } = await sb.rpc('messaging_create_call', {
        p_conversation_id: conversationId,
        p_kind: kind
      });
      if (error || !data?.call_id) throw error || new Error('Création de l’appel impossible.');
      created = data;
    } catch (error) {
      stopLocalTracks();
      deps.onToast?.(error.message || 'Impossible de lancer cet appel.');
      return;
    }

    if (created.status === 'busy') {
      stopLocalTracks();
      await logCallResult({
        id: created.call_id,
        conversation_id: conversationId,
        mode,
        kind
      }, 'busy', 0);
      deps.onToast?.(`${targetLabel || 'Votre correspondant'} est déjà en appel (occupé).`);
      return;
    }

    currentCall = {
      id: created.call_id,
      company_key: created.company_key,
      conversation_id: created.conversation_id,
      initiator_id: created.initiator_id,
      initiator_name: created.initiator_name,
      kind: created.kind,
      mode: created.mode,
      status: 'ringing'
    };
    handledCallIds.add(created.call_id);
    callState = 'outgoing';
    callConnectedAt = 0;

    if (activeTitle) {
      activeTitle.textContent = mode === 'group'
        ? `Groupe · ${kind === 'video' ? 'Vidéo' : 'Audio'}`
        : (targetLabel || 'Appel');
    }
    if (activeStatus) activeStatus.textContent = 'Appel en cours…';
    if (activeTimer) activeTimer.textContent = '0:00';
    attachLocalStreamToPreview();
    if (!activeDialog.open) activeDialog.showModal();
    if (media.fallbackNotice) showBanner(media.fallbackNotice, false, 7000);
    else if (!activeTurnEnabled) showBanner('Relais TURN indisponible — connexion directe (STUN seul).', false, 4500);

    startOutgoingRingback();
    startPushLoop(currentCall.id);
    await joinSignalingChannel(currentCall.id);

    ringTimeoutTimer = window.setTimeout(() => {
      if (callState === 'outgoing' && currentCall) {
        void finishLocalCall('missed', { rpcAction: 'missed', reasonBanner: 'Aucune réponse.' });
      }
    }, CALL_RING_TIMEOUT_MS);
  }

  function presentIncomingCall(callRow) {
    const { activeUserId } = getCtx();
    if (!callRow?.id || !activeUserId) return;
    if (callRow.initiator_id === activeUserId) return;
    if (handledCallIds.has(callRow.id)) return;
    if (callRow.status !== 'ringing') return;

    // Déjà en appel → renvoyer occupé silencieusement
    if (callState !== 'idle') {
      handledCallIds.add(callRow.id);
      const sb = getSb();
      if (sb) {
        void sb.rpc('messaging_respond_call', { p_call_id: callRow.id, p_action: 'busy' });
      }
      return;
    }

    pendingIncoming = callRow;
    callState = 'incoming';
    const caller = callRow.initiator_name || resolveName(callRow.initiator_id);
    const typeLabel = callRow.mode === 'group'
      ? (callRow.kind === 'video' ? 'Appel vidéo de groupe entrant' : 'Appel audio de groupe entrant')
      : (callRow.kind === 'video' ? 'Appel vidéo entrant' : 'Appel audio entrant');

    if (incomingAvatar) incomingAvatar.textContent = initialsFor(caller);
    if (incomingName) incomingName.textContent = caller;
    if (incomingType) incomingType.textContent = typeLabel;
    if (!incomingDialog.open) incomingDialog.showModal();
    startIncomingRingtone();

    window.clearTimeout(incomingTimeoutTimer);
    incomingTimeoutTimer = window.setTimeout(() => {
      if (callState === 'incoming' && pendingIncoming?.id === callRow.id) {
        handledCallIds.add(callRow.id);
        closeLocalNotifications(callRow.id);
        resetCallUi();
      }
    }, CALL_RING_TIMEOUT_MS);
  }

  async function acceptIncomingCall() {
    if (!pendingIncoming) return;
    const callRow = pendingIncoming;
    const sb = getSb();
    if (!sb) return;

    stopToneLoop();
    window.clearTimeout(incomingTimeoutTimer);
    closeLocalNotifications(callRow.id);

    let media;
    try {
      media = await acquireLocalMedia(callRow.kind === 'video');
    } catch (error) {
      deps.onToast?.(error.message || 'Impossible d’accéder au micro/caméra.');
      handledCallIds.add(callRow.id);
      resetCallUi();
      return;
    }

    try {
      const { data, error } = await sb.rpc('messaging_respond_call', {
        p_call_id: callRow.id,
        p_action: 'accept'
      });
      if (error) throw error;
      currentCall = {
        ...callRow,
        status: data?.status || 'active'
      };
    } catch (error) {
      for (const track of media.stream.getTracks()) { try { track.stop(); } catch {} }
      handledCallIds.add(callRow.id);
      resetCallUi();
      deps.onToast?.(error.message || 'Impossible de rejoindre cet appel.');
      return;
    }

    const iceResult = await fetchCallIceServers(sb, callRow.company_key);
    activeIceServers = iceResult.iceServers;
    activeTurnEnabled = iceResult.turnEnabled;

    handledCallIds.add(callRow.id);
    pendingIncoming = null;
    if (incomingDialog.open) incomingDialog.close();

    localStream = media.stream;
    isMuted = false;
    isVideoOff = !media.videoEnabled;
    facingMode = 'user';
    callState = 'active';
    callConnectedAt = Date.now();

    if (activeTitle) {
      activeTitle.textContent = currentCall.mode === 'group'
        ? `Groupe · ${currentCall.kind === 'video' ? 'Vidéo' : 'Audio'}`
        : (currentCall.initiator_name || resolveName(currentCall.initiator_id));
    }
    if (activeStatus) activeStatus.textContent = 'Connexion…';
    attachLocalStreamToPreview();
    if (!activeDialog.open) activeDialog.showModal();
    if (media.fallbackNotice) showBanner(media.fallbackNotice, false, 7000);
    startDurationTimer();
    void invokeCallPush(currentCall.id, 'cancel');
    await joinSignalingChannel(currentCall.id);
  }

  async function declineIncomingCall() {
    if (!pendingIncoming) return;
    const callRow = pendingIncoming;
    handledCallIds.add(callRow.id);
    closeLocalNotifications(callRow.id);
    const sb = getSb();
    resetCallUi();
    if (sb) {
      try {
        const { data } = await sb.rpc('messaging_respond_call', { p_call_id: callRow.id, p_action: 'decline' });
        if (data?.status === 'declined') {
          await logCallResult(callRow, 'declined', 0);
        }
        void invokeCallPush(callRow.id, 'cancel');
      } catch {}
    }
  }

  async function toggleMute() {
    if (!localStream) return;
    isMuted = !isMuted;
    for (const track of localStream.getAudioTracks()) {
      track.enabled = !isMuted;
    }
    updateControlButtons();
    broadcastMediaState();
  }

  async function toggleCamera() {
    if (!localStream || !currentCall) return;
    const existingVideoTracks = localStream.getVideoTracks().filter((t) => t.readyState === 'live');
    if (existingVideoTracks.length && !isVideoOff) {
      isVideoOff = true;
      for (const track of existingVideoTracks) track.enabled = false;
      updateControlButtons();
      broadcastMediaState();
      return;
    }
    if (existingVideoTracks.length && isVideoOff) {
      isVideoOff = false;
      for (const track of existingVideoTracks) track.enabled = true;
      updateControlButtons();
      broadcastMediaState();
      return;
    }
    // Appel démarré en audio seul : activer la caméra et renégocier
    try {
      const videoStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode, width: { ideal: 1280 }, height: { ideal: 720 } }
      });
      const [newTrack] = videoStream.getVideoTracks();
      if (!newTrack) throw new Error('Caméra indisponible.');
      localStream.addTrack(newTrack);
      isVideoOff = false;
      attachLocalStreamToPreview();
      for (const [peerId, peer] of peers.entries()) {
        const sender = peer.pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) {
          await sender.replaceTrack(newTrack);
        } else {
          peer.pc.addTrack(newTrack, localStream);
          await createOfferForPeer(peerId);
        }
      }
      broadcastMediaState();
    } catch (error) {
      const name = String(error?.name || '');
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        showBanner('Accès à la caméra refusé — l’appel continue en audio seul.', true, 6000);
      } else {
        showBanner('Caméra indisponible sur cet appareil.', true, 5000);
      }
    }
  }

  async function flipCamera() {
    if (!localStream || isVideoOff) return;
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: nextFacing, width: { ideal: 1280 }, height: { ideal: 720 } }
      });
      const [newTrack] = stream.getVideoTracks();
      if (!newTrack) return;
      for (const oldTrack of localStream.getVideoTracks()) {
        localStream.removeTrack(oldTrack);
        try { oldTrack.stop(); } catch {}
      }
      localStream.addTrack(newTrack);
      facingMode = nextFacing;
      attachLocalStreamToPreview();
      for (const peer of peers.values()) {
        const sender = peer.pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) await sender.replaceTrack(newTrack);
      }
    } catch {
      showBanner('Impossible de basculer la caméra sur cet appareil.', true, 4000);
    }
  }

  async function toggleSpeaker() {
    const sampleVideo = remoteGrid?.querySelector('video');
    if (!sampleVideo || typeof sampleVideo.setSinkId !== 'function') {
      showBanner('Utilisez le bouton haut-parleur de votre téléphone pour changer la sortie audio.', false, 4000);
      return;
    }
    try {
      const devices = await navigator.mediaDevices.enumerateDevices?.() || [];
      const outputs = devices.filter((d) => d.kind === 'audiooutput');
      if (outputs.length <= 1) {
        speakerOn = !speakerOn;
        updateControlButtons();
        showBanner('Sortie audio unique détectée sur cet appareil.', false, 3500);
        return;
      }
      speakerOn = !speakerOn;
      const target = speakerOn
        ? (outputs.find((d) => /speaker|haut-parleur/i.test(d.label)) || outputs[0])
        : (outputs.find((d) => /earpiece|communications|default/i.test(d.label)) || outputs[0]);
      selectedSinkId = target?.deviceId || '';
      for (const video of remoteGrid.querySelectorAll('video')) {
        await video.setSinkId(selectedSinkId);
      }
      updateControlButtons();
    } catch {
      showBanner('Impossible de changer la sortie audio.', false, 3500);
    }
  }

  async function checkIncomingCallById(callId, autoAction = '') {
    const sb = getSb();
    if (!sb || !callId) return;
    const { data, error } = await sb
      .from('messaging_calls')
      .select('*')
      .eq('id', callId)
      .maybeSingle();
    if (error || !data) return;
    if (data.status !== 'ringing' && !(data.status === 'active' && data.mode === 'group')) {
      closeLocalNotifications(callId);
      return;
    }
    presentIncomingCall(data);
    if (autoAction === 'accept' && pendingIncoming?.id === callId) {
      await acceptIncomingCall();
    } else if (autoAction === 'decline' && pendingIncoming?.id === callId) {
      await declineIncomingCall();
    }
  }

  async function pollPendingIncomingCalls() {
    const sb = getSb();
    const { activeUserId, currentCompanyKey } = getCtx();
    if (!sb || !activeUserId || !currentCompanyKey || callState !== 'idle') return;
    const sinceIso = new Date(Date.now() - 45000).toISOString();
    const { data } = await sb
      .from('messaging_call_participants')
      .select('call_id, status')
      .eq('user_id', activeUserId)
      .eq('company_key', currentCompanyKey)
      .eq('status', 'invited')
      .gte('updated_at', sinceIso)
      .order('updated_at', { ascending: false })
      .limit(1);
    if (data?.[0]?.call_id) {
      await checkIncomingCallById(data[0].call_id);
    }
  }

  function teardownIncomingChannel() {
    const sb = getSb();
    if (incomingChannel && sb) {
      try { void sb.removeChannel(incomingChannel); } catch {}
    }
    incomingChannel = null;
  }

  function subscribeIncoming(companyKey, userId) {
    const sb = getSb();
    if (!sb || !companyKey || !userId) return;
    teardownIncomingChannel();
    incomingChannel = sb.channel(`bs-calls-watch-${companyKey}-${userId}`)
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'messaging_call_participants',
        filter: `user_id=eq.${userId}`
      }, (payload) => {
        const row = payload.new;
        if (row?.status === 'invited' && row.call_id && row.company_key === companyKey) {
          void checkIncomingCallById(row.call_id);
        }
      })
      .on('postgres_changes', {
        event: 'UPDATE',
        schema: 'public',
        table: 'messaging_calls',
        filter: `company_key=eq.${companyKey}`
      }, (payload) => {
        const row = payload.new;
        if (!row) return;
        if (pendingIncoming?.id === row.id && row.status !== 'ringing') {
          closeLocalNotifications(row.id);
          handledCallIds.add(row.id);
          resetCallUi();
        } else if (currentCall?.id === row.id && ['ended', 'missed', 'declined', 'busy', 'failed'].includes(row.status)) {
          void finishLocalCall(row.status, { skipRpc: true });
        }
      })
      .subscribe();
  }

  // Liaisons UI
  incomingAcceptButton?.addEventListener('click', () => void acceptIncomingCall());
  incomingDeclineButton?.addEventListener('click', () => void declineIncomingCall());
  incomingDialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    void declineIncomingCall();
  });
  activeDialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    void endCall('ended');
  });
  muteButton?.addEventListener('click', () => void toggleMute());
  cameraButton?.addEventListener('click', () => void toggleCamera());
  flipCameraButton?.addEventListener('click', () => void flipCamera());
  speakerButton?.addEventListener('click', () => void toggleSpeaker());
  hangupButton?.addEventListener('click', () => void endCall('ended'));

  window.addEventListener('pagehide', () => {
    if (currentCall && callState !== 'idle') {
      const { activeUserId } = getCtx();
      sendSignal('peer-left', { from: activeUserId });
    }
  });

  return {
    start(companyKey, userId, options = {}) {
      if (!companyKey || !userId) return;
      if (lastCompanyKey !== companyKey || lastUserId !== userId) {
        lastCompanyKey = companyKey;
        lastUserId = userId;
        subscribeIncoming(companyKey, userId);
      }
      if (options?.initialCallId) {
        void checkIncomingCallById(options.initialCallId, options.initialCallAction || '');
      } else {
        void pollPendingIncomingCalls();
      }
    },
    startCall,
    openIncomingFromPush(callId, action = '') {
      if (callId) void checkIncomingCallById(callId, action);
    },
    poll() {
      void pollPendingIncomingCalls();
    },
    isInCall() {
      return callState !== 'idle';
    },
    destroy() {
      teardownIncomingChannel();
      if (callState !== 'idle') {
        void finishLocalCall('ended', { skipRpc: true });
      } else {
        resetCallUi();
      }
      lastCompanyKey = null;
      lastUserId = null;
      handledCallIds.clear();
    }
  };
}
