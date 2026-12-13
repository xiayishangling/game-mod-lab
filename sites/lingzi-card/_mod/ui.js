/* ui.js —— 底色主题 / 收起 / 粒子层。只做界面外壳，不碰数据与卡面 */
(function (APP) {
  "use strict";
  var THEMES = ["black", "navy", "light"];
  var LS = "lz_ui_v1";
  var st = { theme: "black", hide: { rail: 0 } };

  /* 只记主题；收起状态不持久化 —— 作者误触一次不该变成永久默认 */
  try {
    var saved = JSON.parse(localStorage.getItem(LS) || "null");
    if (saved && saved.theme && THEMES.indexOf(saved.theme) >= 0) st.theme = saved.theme;
  } catch (e) {}

  function save() { try { localStorage.setItem(LS, JSON.stringify({ theme: st.theme })); } catch (e) {} }

  function applyTheme() {
    document.body.dataset.theme = st.theme;
    var dot = document.getElementById("themeDot");
    if (dot) dot.style.background = st.theme === "black" ? "#14121a" : st.theme === "navy" ? "#101826" : "#eef3f8";
    if (APP.fx) APP.fx.theme(st.theme);
  }

  function applyHide() {
    document.body.classList.toggle("hide-rail", !!st.hide.rail);
    var b = document.getElementById("cRail");
    if (b) b.classList.toggle("off", !!st.hide.rail);
    requestAnimationFrame(function () { if (APP.CardShell && APP.CardShell.refit) APP.CardShell.refit(); });
  }

  function toggle(key) {
    if (key === "all") st.hide.rail = st.hide.rail ? 0 : 1;
    else st.hide[key] = st.hide[key] ? 0 : 1;
    save(); applyHide();
  }

  function cycleTheme() {
    var i = THEMES.indexOf(st.theme);
    st.theme = THEMES[(i + 1) % THEMES.length];
    save(); applyTheme();
  }

  function wire() {
    var rail = document.getElementById("cRail");
    if (rail) rail.addEventListener("click", function () { toggle("rail"); });
    var full = document.getElementById("cAll");
    if (full) full.addEventListener("click", function () {
      if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(function () { });
      else document.exitFullscreen().catch(function () { });
    });
    var t = document.getElementById("cTheme");
    if (t) t.addEventListener("click", cycleTheme);
    document.addEventListener("keydown", function (e) {
      if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      /* 只留 T 换底色；Tab 与 1-4 是作者的键，不抢 */
      if (e.key === "t" || e.key === "T") cycleTheme();
    });
  }

  /* 粒子层：柔光点随机上浮，按主题换色与混合 */
  function FX() {
    this.cv = document.getElementById("fx");
    this.themeName = "black";
    this.ps = [];
    this.run = /[?&]fx=0/.test(location.search) ? false : true;
    this.t0 = 0;
    if (!this.cv || !this.run) return;
    this.ctx = this.cv.getContext("2d");
    this.img = new Image(); this.img.src = "_卡框_详情/glow_dot.png";
    this.ready = false;
    var self = this;
    this.img.onload = function () { self.ready = true; };
    this.size();
    addEventListener("resize", function () { self.size(); });
  }
  FX.prototype.theme = function (n) {
    this.themeName = n;
    var c = n === "light" ? { n: 44, col: "138,106,42", blend: "source-over", a: 0.65 }
      : n === "navy" ? { n: 70, col: "232,244,255", blend: "lighter", a: 1.0 }
        : { n: 70, col: "255,246,224", blend: "lighter", a: 1.0 };
    this.conf = c;
    this.build(c.n);
  };
  FX.prototype.size = function () {
    if (!this.cv) return;
    var d = Math.min(devicePixelRatio || 1, 2);
    var r = this.cv.getBoundingClientRect();
    this.cv.width = Math.max(1, Math.round(r.width * d));
    this.cv.height = Math.max(1, Math.round(r.height * d));
    this.dpr = d;
    this.w = r.width; this.h = r.height;
    this.build((this.conf && this.conf.n) || 60);
  };
  FX.prototype.build = function (n) {
    this.ps = [];
    for (var i = 0; i < n; i++) this.ps.push(this.spawn(true));
  };
  FX.prototype.spawn = function (init) {
    var w = this.w || 800, h = this.h || 600;
    return {
      x: Math.random() * w,
      y: init ? Math.random() * h : h + 20,
      r: 3 + Math.random() * 12,
      vy: -(8 + Math.random() * 14),
      vx: (Math.random() - 0.5) * 20,
      ph: Math.random() * Math.PI * 2,
      sp: 0.6 + Math.random() * 1.8,
      a: 0.15 + Math.random() * 0.5
    };
  };
  FX.prototype.loop = function (now) {
    if (!this.run || !this.ctx) return;
    var dt = Math.min(64, now - this.t0 || 16); this.t0 = now;
    var c = this.conf || { col: "255,246,224", blend: "lighter", a: 0.6 };
    var g = this.ctx;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.cv.width, this.cv.height);
    g.scale(this.dpr, this.dpr);
    g.globalCompositeOperation = c.blend;
    for (var i = 0; i < this.ps.length; i++) {
      var p = this.ps[i];
      p.y += p.vy * dt / 1000; p.x += p.vx * dt / 1000; p.ph += p.sp * dt / 1000;
      if (p.y < -30 || p.x < -40 || p.x > this.w + 40) { this.ps[i] = this.spawn(false); continue; }
      var a = (0.45 + 0.55 * Math.sin(p.ph)) * p.a * (c.a / 0.65);
      var r = p.r * (0.75 + 0.25 * Math.sin(p.ph));
      g.globalAlpha = Math.max(0, Math.min(1, a));
      if (this.ready && this.img.width) {
        g.drawImage(this.img, p.x - r, p.y - r, r * 2, r * 2);
      } else {
        g.fillStyle = "rgba(" + c.col + ",1)";
        g.beginPath(); g.arc(p.x, p.y, r, 0, 6.284); g.fill();
      }
    }
    g.globalAlpha = 1;
    requestAnimationFrame(this.loop.bind(this));
  };

  APP.ui = {
    init: function () { wire(); applyTheme(); applyHide(); APP.fx = new FX(); APP.fx.theme(st.theme); APP.fx.loop(performance.now()); },
    theme: function () { return st.theme; }
  };
})(window.APP = window.APP || {});
