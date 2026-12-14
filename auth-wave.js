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

  let width = 0;
  let height = 0;
  let dpr = 1;
  let rafId = 0;
  let time = 0;

  function lerp(a, b, t) {
    return a + (b - a) * t;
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

  function drawFrame(t) {
    if (!width || !height) return;
    ctx.clearRect(0, 0, width, height);

    const cols = 38;
    const rows = 26;
    const startX = width * 0.08;
    const spanX = width * 0.98;
    const startY = -height * 0.06;
    const spanY = height * 1.12;

    for (let r = 0; r < rows; r++) {
      const v = r / (rows - 1);
      for (let c = 0; c < cols; c++) {
        const u = c / (cols - 1);

        // Undulating 3D-like ribbon displacement matching halftone wave motion
        const waveA = Math.sin(u * 4.8 + v * 2.6 + t * 0.9);
        const waveB = Math.cos(v * 5.2 - u * 3.1 + t * 0.65);
        const waveC = Math.sin((u + v) * 6.0 - t * 0.5);

        const swayX = waveA * 22 + waveB * 14;
        const swayY = waveB * 18 + waveC * 12;

        // Curve the mesh horizontally like a flowing ribbon along the panel
        const ribbonCurve = Math.sin(v * Math.PI * 1.45 + t * 0.35) * (width * 0.14);
        const x = startX + u * spanX + ribbonCurve + swayX;
        const y = startY + v * spanY + swayY;

        // Depth factor controls dot size and fade
        const depth = (waveA + waveB) * 0.25 + 0.5;
        const edgeFade = Math.sin(u * Math.PI) * 0.65 + 0.35;
        const radius = Math.max(0.8, (1.1 + depth * 2.6) * edgeFade);
        const alpha = Math.min(0.68, Math.max(0.1, (0.16 + depth * 0.5) * edgeFade));

        // Shifting color across space and time
        const colorPos = u * 0.55 + v * 0.35 + t * 0.08 + waveC * 0.08;
        const [cr, cg, cb] = samplePalette(colorPos);

        ctx.fillStyle = `rgba(${cr}, ${cg}, ${cb}, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(x, y, radius * 1.15, radius * 0.85, waveA * 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function isVisible() {
    if (!authScreen) return false;
    return getComputedStyle(authScreen).display !== 'none';
  }

  function loop() {
    rafId = 0;
    if (!isVisible()) return;
    time += 0.016;
    drawFrame(time);
    if (!reducedMotionQuery.matches) {
      rafId = window.requestAnimationFrame(loop);
    }
  }

  function start() {
    resize();
    drawFrame(time);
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
