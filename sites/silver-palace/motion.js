(() => {
  const dustCanvas = document.getElementById("dust");
  const sheenCanvas = document.getElementById("sheen");
  const art = document.querySelector(".art");
  const dustCtx = dustCanvas && dustCanvas.getContext("2d");
  const sheenCtx = sheenCanvas && sheenCanvas.getContext("2d");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

  let width = 0;
  let height = 0;
  let dpr = 1;
  let seed = 0x5eed1234;
  let dust = [];
  let rafId = 0;
  let running = false;

  const DUST_SPEED = 1.42;

  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const makeDust = () => Array.from({ length: 28 }, () => ({
    x: rand() * width,
    y: rand() * height,
    r: 0.5 + rand() * 1.2,
    a: 0.14 + rand() * 0.38,
    vx: (rand() - 0.5) * 0.034 * DUST_SPEED,
    vy: (-0.018 - rand() * 0.038) * DUST_SPEED,
    warm: rand() > 0.68,
    phase: rand() * Math.PI * 2
  }));

  const resize = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;

    if (dustCanvas && dustCtx) {
      dustCanvas.width = Math.floor(width * dpr);
      dustCanvas.height = Math.floor(height * dpr);
      dustCanvas.style.width = width + "px";
      dustCanvas.style.height = height + "px";
      dustCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      dust = makeDust();
    }

    sizeSheen();
  };

  const paintDust = (time) => {
    if (!dustCtx) return;
    dustCtx.clearRect(0, 0, width, height);

    for (const p of dust) {
      p.x += p.vx;
      p.y += p.vy;

      if (p.y < -10) {
        p.y = height + 10;
        p.x = rand() * width;
      }
      if (p.x < -10) p.x = width + 10;
      if (p.x > width + 10) p.x = -10;

      const twinkle = 0.72 + Math.sin(time * 0.00062 + p.phase) * 0.28;
      dustCtx.beginPath();
      dustCtx.fillStyle = p.warm
        ? "rgba(255, 209, 164, " + (p.a * twinkle).toFixed(3) + ")"
        : "rgba(210, 225, 255, " + (p.a * twinkle).toFixed(3) + ")";
      dustCtx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      dustCtx.fill();
    }
  };

  function sizeSheen() {
    if (!sheenCanvas || !sheenCtx) return;
    const w = sheenCanvas.clientWidth;
    const h = sheenCanvas.clientHeight;
    if (!w || !h) return;
    const d = Math.min(window.devicePixelRatio || 1, 2);
    sheenCanvas.width = Math.floor(w * d);
    sheenCanvas.height = Math.floor(h * d);
    sheenCtx.setTransform(d, 0, 0, d, 0, 0);
  }

  const paintSheen = (time) => {
    if (!sheenCanvas || !sheenCtx || !art || !art.complete || !art.naturalWidth) return;
    const w = sheenCanvas.clientWidth;
    const h = sheenCanvas.clientHeight;
    if (!w || !h) return;

    const ctx = sheenCtx;
    ctx.clearRect(0, 0, w, h);
    ctx.globalCompositeOperation = "source-over";
    ctx.drawImage(art, 0, 0, w, h);

    ctx.globalCompositeOperation = "source-in";
    const duration = 18000;
    const phase = (0.38 + (time / duration)) % 1;
    const band = w * 0.48;
    const x = -w * 0.72 + phase * w * 1.44;

    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(-22 * Math.PI / 180);
    const gradient = ctx.createLinearGradient(x - band / 2, 0, x + band / 2, 0);
    gradient.addColorStop(0, "rgba(0, 0, 0, 0)");
    gradient.addColorStop(0.12, "rgba(255, 246, 231, 0)");
    gradient.addColorStop(0.28, "rgba(255, 246, 231, 0.025)");
    gradient.addColorStop(0.38, "rgba(255, 246, 231, 0.085)");
    gradient.addColorStop(0.46, "rgba(255, 248, 238, 0.175)");
    gradient.addColorStop(0.50, "rgba(255, 252, 246, 0.245)");
    gradient.addColorStop(0.54, "rgba(255, 248, 238, 0.175)");
    gradient.addColorStop(0.62, "rgba(255, 246, 231, 0.085)");
    gradient.addColorStop(0.72, "rgba(255, 246, 231, 0.025)");
    gradient.addColorStop(0.88, "rgba(255, 246, 231, 0)");
    gradient.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = gradient;
    ctx.fillRect(x - band / 2, -h, band, h * 2);
    ctx.restore();
    ctx.globalCompositeOperation = "source-over";
  };

  const paint = (time) => {
    paintDust(time);
    paintSheen(time);
  };

  const loop = (time) => {
    if (!running) return;
    if (document.hidden) {
      running = false;
      rafId = 0;
      return;
    }
    paint(time);
    rafId = window.requestAnimationFrame(loop);
  };

  const stop = () => {
    running = false;
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };

  const start = () => {
    if (running || reduced.matches || document.hidden) return;
    running = true;
    rafId = window.requestAnimationFrame(loop);
  };

  const sync = () => {
    if (reduced.matches) {
      stop();
      if (!document.hidden) paint(0);
      return;
    }
    if (document.hidden) {
      stop();
      return;
    }
    start();
  };

  if (art) {
    if (art.complete) paintSheen(0);
    art.addEventListener("load", () => paintSheen(0));
  }

  resize();
  window.addEventListener("resize", () => {
    resize();
    if (!document.hidden) paint(performance.now());
  });
  reduced.addEventListener("change", sync);
  document.addEventListener("visibilitychange", sync);
  sync();
})();