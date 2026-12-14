(() => {
  const canvas = document.getElementById('auth-wave-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const authScreen = canvas.closest('.auth-screen');
  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

  const palette = [
    [139, 92, 246],  // violet
    [192, 72, 164],  // magenta-rose
    [229, 104, 75],  // coral
    [217, 146, 38],  // warm gold
    [61, 145, 118],  // emerald-sage
    [45, 130, 181]   // ocean blue
  ];

  // Anchor points covering corners, edges, and center
  const anchors = [
    [0.12, 0.14], // top-left
    [0.88, 0.14], // top-right
    [0.12, 0.86], // bottom-left
    [0.88, 0.86], // bottom-right
    [0.50, 0.50], // center
    [0.50, 0.12], // top-center
    [0.50, 0.88], // bottom-center
    [0.10, 0.50], // left-center
    [0.90, 0.50]  // right-center
  ];

  let width = 0;
  let height = 0;
  let dpr = 1;
  let rafId = 0;
  let globalTime = 0;
  let lastTimestamp = 0;

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smoothstep(t) {
    const c = Math.max(0, Math.min(1, t));
    return c * c * (3 - 2 * c);
  }

  function samplePalette(t) {
    const wrapped = ((t % 1) + 1) % 1;
    const scaled = wrapped * palette.length;
    const idx = Math.floor(scaled);
    const next = (idx + 1) % palette.length;
    const frac = scaled - idx;
    const c1 = palette[idx];
    const c2 = palette[next];
    return [
      Math.round(lerp(c1[0], c2[0], frac)),
      Math.round(lerp(c1[1], c2[1], frac)),
      Math.round(lerp(c1[2], c2[2], frac))
    ];
  }

  function pickDistinctAnchors() {
    const startIdx = Math.floor(Math.random() * anchors.length);
    let endIdx = Math.floor(Math.random() * anchors.length);
    if (endIdx === startIdx) {
      endIdx = (startIdx + 1 + Math.floor(Math.random() * (anchors.length - 1))) % anchors.length;
    }
    return [anchors[startIdx], anchors[endIdx]];
  }

  function createRibbon(initialProgress = 0) {
    const [start, end] = pickDistinctAnchors();
    const duration = 9 + Math.random() * 6; // seconds before fading out & respawning
    return {
      startX: start[0] + (Math.random() - 0.5) * 0.14,
      startY: start[1] + (Math.random() - 0.5) * 0.14,
      endX: end[0] + (Math.random() - 0.5) * 0.14,
      endY: end[1] + (Math.random() - 0.5) * 0.14,
      age: initialProgress * duration,
      duration,
      orbitRadius: 0.08 + Math.random() * 0.12,
      orbitSpeed: (Math.random() < 0.5 ? -1 : 1) * (0.7 + Math.random() * 0.9),
      orbitPhase: Math.random() * Math.PI * 2,
      lineAngle: Math.random() * Math.PI * 2,
      lineSpin: (Math.random() < 0.5 ? -1 : 1) * (0.18 + Math.random() * 0.28),
      waveFreq: 3.2 + Math.random() * 2.4,
      colorOffset: Math.random(),
      colorSpeed: 0.06 + Math.random() * 0.08,
      cols: 18,
      rows: 7
    };
  }

  const ribbonCount = 6;
  const ribbons = Array.from({ length: ribbonCount }, (_, i) =>
    createRibbon(i / ribbonCount)
  );

  function resize() {
    const rect = canvas.parentElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = rect.width;
    height = rect.height;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function resetRibbon(ribbon) {
    const fresh = createRibbon(0);
    Object.assign(ribbon, fresh);
  }

  function drawFrame(dt) {
    if (!width || !height) return;
    ctx.clearRect(0, 0, width, height);

    const minDim = Math.min(width, height);

    for (let i = 0; i < ribbons.length; i++) {
      const rb = ribbons[i];
      rb.age += dt;
      if (rb.age >= rb.duration) {
        resetRibbon(rb);
      }

      const life = rb.age / rb.duration;

      // Smooth fade-in then gradual fade-out before disappearing
      const fadeIn = smoothstep(life / 0.22);
      const fadeOut = 1 - smoothstep((life - 0.72) / 0.28);
      const lifeAlpha = fadeIn * fadeOut;
      if (lifeAlpha <= 0.01) continue;

      // Base travel across corners / edges / center + circular orbital sweep
      const travel = smoothstep(life);
      const orbitTheta = rb.orbitPhase + rb.age * rb.orbitSpeed;
      const orbitScale = Math.sin(life * Math.PI);
      const centerX =
        lerp(rb.startX, rb.endX, travel) * width +
        Math.cos(orbitTheta) * rb.orbitRadius * minDim * orbitScale;
      const centerY =
        lerp(rb.startY, rb.endY, travel) * height +
        Math.sin(orbitTheta) * rb.orbitRadius * minDim * orbitScale;

      const rot = rb.lineAngle + rb.age * rb.lineSpin;
      const cosR = Math.cos(rot);
      const sinR = Math.sin(rot);

      const spanU = minDim * 0.56;
      const spanV = minDim * 0.22;

      for (let r = 0; r < rb.rows; r++) {
        const v = rb.rows > 1 ? r / (rb.rows - 1) - 0.5 : 0;
        for (let c = 0; c < rb.cols; c++) {
          const u = rb.cols > 1 ? c / (rb.cols - 1) - 0.5 : 0;

          // Circular/arc curving along the lined ribbon
          const arcAngle = u * Math.PI * 1.15 + globalTime * 0.8 + rb.orbitPhase;
          const localX = u * spanU + Math.cos(arcAngle) * 14;
          const localY =
            v * spanV +
            Math.sin(u * rb.waveFreq + v * 3.1 + globalTime * 1.4) * 20 +
            Math.sin(arcAngle) * 12;

          const x = centerX + localX * cosR - localY * sinR;
          const y = centerY + localX * sinR + localY * cosR;

          const edgeU = 1 - Math.abs(u) * 1.7;
          const edgeV = 1 - Math.abs(v) * 1.5;
          const taper = Math.max(0.15, Math.min(1, (edgeU + edgeV) * 0.55));

          const pulse = (Math.sin(arcAngle + v * 2.5) + 1) * 0.5;
          const radius = (1.2 + pulse * 2.4) * taper;
          const alpha = lifeAlpha * (0.16 + pulse * 0.56) * taper;

          const colorPos =
            rb.colorOffset +
            (u + 0.5) * 0.45 +
            (v + 0.5) * 0.25 +
            globalTime * rb.colorSpeed;
          const [cr, cg, cb] = samplePalette(colorPos);

          ctx.fillStyle = `rgba(${cr}, ${cg}, ${cb}, ${alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.ellipse(x, y, radius * 1.2, radius * 0.85, rot + arcAngle * 0.35, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  function isVisible() {
    if (!authScreen) return false;
    return getComputedStyle(authScreen).display !== 'none';
  }

  function loop(timestamp) {
    rafId = 0;
    if (!isVisible()) return;
    const dt = lastTimestamp ? Math.min(0.05, (timestamp - lastTimestamp) / 1000) : 0.016;
    lastTimestamp = timestamp;
    globalTime += dt;
    drawFrame(dt);
    if (!reducedMotionQuery.matches) {
      rafId = window.requestAnimationFrame(loop);
    }
  }

  function start() {
    resize();
    lastTimestamp = 0;
    drawFrame(0);
    if (!rafId && !reducedMotionQuery.matches && isVisible()) {
      rafId = window.requestAnimationFrame(loop);
    }
  }

  if (typeof ResizeObserver !== 'undefined' && canvas.parentElement) {
    new ResizeObserver(start).observe(canvas.parentElement);
  }
  if (typeof MutationObserver !== 'undefined' && authScreen) {
    new MutationObserver(start).observe(authScreen, {
      attributes: true,
      subtree: true,
      attributeFilter: ['hidden']
    });
  }
  window.addEventListener('resize', start);
  reducedMotionQuery.addEventListener?.('change', start);

  start();
})();
