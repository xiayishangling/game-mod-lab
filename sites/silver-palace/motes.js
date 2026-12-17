(() => {
  const canvas = document.getElementById("motes");
  const stage = document.querySelector(".stage");
  const ctx = canvas && canvas.getContext("2d");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

  if (!canvas || !ctx) return;

  const COUNT = 18;
  const SPEED = 1.4;
  let width = 0;
  let height = 0;
  let dpr = 1;
  let motes = [];
  let rafId = 0;
  let running = false;
  let pointerRaf = 0;
  let pendingPointer = null;

  const rand = () => Math.random();

  const makeSprite = (inner, edge) => {
    const sprite = document.createElement("canvas");
    sprite.width = 64;
    sprite.height = 64;
    const s = sprite.getContext("2d");
    const g = s.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, inner);
    g.addColorStop(0.28, edge);
    g.addColorStop(1, "rgba(0, 0, 0, 0)");
    s.fillStyle = g;
    s.fillRect(0, 0, 64, 64);
    return sprite;
  };

  const warmSprite = makeSprite("rgba(255,222,180,1)", "rgba(255,206,150,.38)");
  const coolSprite = makeSprite("rgba(208,224,255,1)", "rgba(164,190,255,.34)");

  const makeMotes = () => Array.from({ length: COUNT }, () => ({
    x: rand() * width,
    y: rand() * height,
    r: 1.15 + rand() * 2.25,
    a: 0.06 + rand() * 0.14,
    vx: (rand() - 0.5) * 0.06 * SPEED,
    vy: (-0.008 - rand() * 0.05) * SPEED,
    warm: rand() > 0.62,
    phase: rand() * Math.PI * 2
  }));

  const resize = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = width + "px";
    canvas.style.height = height + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    motes = makeMotes();
  };

  const paint = (time) => {
    ctx.clearRect(0, 0, width, height);
    ctx.globalCompositeOperation = "lighter";

    for (const p of motes) {
      p.x += p.vx;
      p.y += p.vy;

      if (p.y < -30) {
        p.y = height + 30;
        p.x = rand() * width;
      }
      if (p.x < -30) p.x = width + 30;
      if (p.x > width + 30) p.x = -30;

      const twinkle = 0.68 + Math.sin(time * 0.00034 + p.phase) * 0.32;
      const size = p.r * 8;
      ctx.globalAlpha = p.a * twinkle;
      ctx.drawImage(p.warm ? warmSprite : coolSprite, p.x - size / 2, p.y - size / 2, size, size);
    }

    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  };

  const setPointer = (event) => {
    if (!stage || reduced.matches) return;
    pendingPointer = { x: event.clientX, y: event.clientY };
    if (pointerRaf) return;
    pointerRaf = window.requestAnimationFrame(() => {
      pointerRaf = 0;
      if (!stage || !pendingPointer || reduced.matches) return;
      stage.style.setProperty("--px", ((pendingPointer.x / window.innerWidth) * 2 - 1).toFixed(3));
      stage.style.setProperty("--py", ((pendingPointer.y / window.innerHeight) * 2 - 1).toFixed(3));
      pendingPointer = null;
    });
  };

  const resetPointer = () => {
    if (pointerRaf) {
      window.cancelAnimationFrame(pointerRaf);
      pointerRaf = 0;
    }
    pendingPointer = null;
    if (!stage) return;
    stage.style.setProperty("--px", "0");
    stage.style.setProperty("--py", "0");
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
      resetPointer();
      if (!document.hidden) paint(0);
      return;
    }
    if (document.hidden) {
      stop();
      return;
    }
    start();
  };

  resize();
  window.addEventListener("resize", resize);
  window.addEventListener("pointermove", setPointer, { passive: true });
  window.addEventListener("pointerleave", resetPointer);
  reduced.addEventListener("change", sync);
  document.addEventListener("visibilitychange", sync);
  sync();
})();