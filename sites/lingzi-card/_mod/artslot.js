/* ArtSlot —— 画槽：只认一个矩形。
   职责：裁切 / DPR / contain 计算 / 静图↔动图切换 / 离屏暂停 / bbox 自检上报。
   不认 --hole、不认 quads、不含任何旋转 —— 坐标系只有一套：槽位矩形（CSS 百分比 → px）。 */
(function (global) {
  'use strict';

  var DEFAULTS = { fit: 'contain', pad: 0, dprCap: 2 };
  /* 失败可见性唯一出口：谁加载失败都走这里，页面把它接到状态条（审查 BL-4） */
  var stateCb = null;
  function notify(kind, detail) {
    var cb = (global.APP && global.APP.notifyArt) || stateCb;   /* 优先用 APP 上的总口，避免脚本顺序依赖 */
    if (cb) { try { cb(kind, detail || {}); } catch (e) {} }
  }

  function ArtSlot(el, opts) {
    this.el = el;
    this.o = Object.assign({}, DEFAULTS, opts || {});
    this.canvas = null;
    this.img = null;
    this._raf = 0;
    this._visible = true;
    this._draw = null;
    this.el.style.overflow = 'hidden';
    if (!this.el.style.position) this.el.style.position = 'absolute';
    var self = this;
    if ('IntersectionObserver' in global) {
      this._io = new IntersectionObserver(function (es) {
        self._visible = es[0].isIntersecting;
        self._sync();
      }, { threshold: 0 });
      this._io.observe(el);
    }
    global.addEventListener('resize', function () { self._sync(); });
  }

  /* 槽位在页面里的像素矩形（含 DPR 无关的 CSS 尺寸） */
  ArtSlot.prototype.rect = function () {
    var r = this.el.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  };

  ArtSlot.prototype.dpr = function () {
    return Math.min(global.devicePixelRatio || 1, this.o.dprCap);
  };

  /* contain/cover 计算：把 srcW×srcH 塞进 w×h，返回缩放与居中偏移 */
  ArtSlot.prototype.fit = function (srcW, srcH) {
    var r = this.rect(), pad = this.o.pad;
    var w = Math.max(0, r.w - pad * 2), h = Math.max(0, r.h - pad * 2);
    if (!srcW || !srcH || !w || !h) return { k: 1, dx: 0, dy: 0, w: w, h: h };
    if (this.o.fit === 'fill') return { k: 1, dx: pad, dy: pad, w: w, h: h };
    var k = this.o.fit === 'cover' ? Math.max(w / srcW, h / srcH) : Math.min(w / srcW, h / srcH);
    var dw = srcW * k, dh = srcH * k;
    return { k: k, dx: (w - dw) / 2 + pad, dy: (h - dh) / 2 + pad, w: dw, h: dh };
  };

  /* 静图 */
  ArtSlot.prototype.setStatic = function (url) {
    var self = this;
    /* 每次换静图递增序号：上一次的重试定时器/回调不许再写这一张（复审 t172 blocker ①） */
    var mySeq = this._seq = (this._seq || 0) + 1;
    var stale = function () { return self._seq !== mySeq; };
    if (!this.img) {
      this.img = document.createElement('img');
      this.img.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;object-fit:' + this.o.fit + ';display:block';
      this.el.appendChild(this.img);
    }
    /* 大图 2~4.5 MB：加载期间保留上一张，避免闪白；失败重试一次（本地服务偶发中断） */
    if (!this.img.dataset.ready) this.img.style.visibility = 'hidden';
    this.img.onload = function () {
      if (stale()) return;
      self.img.style.visibility = 'visible'; self.img.dataset.ready = '1';
      self.report('static', self.img.naturalWidth, self.img.naturalHeight);
    };
    this.img.onerror = function () {
      if (stale()) return;
      var n = +(self.img.dataset.retry || 0);
      if (n >= 1) { self.report('static-err', 0, 0); document.documentElement.dataset.artErr = url; notify('static-err', { url: url }); return; }
      self.img.dataset.retry = String(n + 1);
      setTimeout(function () {
        if (stale()) return;                       /* 已经切走了，别再改新卡的 src */
        self.img.src = url + (url.indexOf('?') < 0 ? '?' : '&') + 'r=' + Date.now();
      }, 400);
    };
    this.img.dataset.retry = '0';
    this.img.src = url;
    this.img.style.display = 'block';
    if (this.canvas) this.canvas.style.display = 'none';
  };

  /* 空置：既无大图又无骨架时用。清掉 img/canvas，槽位留空并报状态，禁止拿合成图充数 */
  ArtSlot.prototype.clearImg = function () {
    this._seq = (this._seq || 0) + 1;     /* 走静图→动图：作废在飞的静图重试（三审 t174 ①） */
    if (this.img) { this.img.style.display = 'none'; this.img.removeAttribute('src'); this.img.dataset.ready = ''; }
  };

  ArtSlot.prototype.blank = function (reason) {
    this._seq = (this._seq || 0) + 1;     /* 同上：空置也作废在飞的重试 */
    if (this.img) { this.img.style.display = 'none'; this.img.removeAttribute('src'); this.img.dataset.ready = ''; }
    if (this.canvas) this.canvas.style.display = 'none';
    this.report('blank', 0, 0);
    document.documentElement.dataset.artState = reason || 'blank';
    notify(reason === 'no-art' ? 'no-art' : (reason || 'blank'), { reason: reason });
  };

  /* 动图：给一个 canvas，由外部 draw(ctx, w, h) 负责本帧 */
  ArtSlot.prototype.attachCanvas = function (draw) {
    this._seq = (this._seq || 0) + 1;     /* 同上：挂 canvas 也作废在飞的重试 */
    if (!this.canvas) {
      this.canvas = document.createElement('canvas');
      this.canvas.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;display:block';
      this.el.appendChild(this.canvas);
    }
    if (this.img) this.img.style.display = 'none';
    this._draw = draw;
    this.canvas.style.display = 'block';
    this._sync();
    this._loop();
    return this.canvas;
  };

  ArtSlot.prototype.sizeCanvas = function () {
    if (!this.canvas) return null;
    var r = this.rect(), d = this.dpr();
    var W = Math.max(1, Math.round(r.w * d)), H = Math.max(1, Math.round(r.h * d));
    if (this.canvas.width !== W || this.canvas.height !== H) {
      this.canvas.width = W; this.canvas.height = H;
    }
    return { W: W, H: H, d: d };
  };

  ArtSlot.prototype._loop = function () {
    var self = this;
    if (this._raf) return;
    function step(t) {
      self._raf = requestAnimationFrame(step);
      if (!self._visible || document.hidden) return;
      var s = self.sizeCanvas();
      if (s && self._draw) {
        var ctx = self.canvas.getContext('2d');
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, s.W, s.H);
        self._draw(ctx, s.W, s.H, s.d, t);
      }
    }
    this._raf = requestAnimationFrame(step);
  };

  ArtSlot.prototype._sync = function () { if (this._draw) this.sizeCanvas(); };

  /* bbox 自检：把「画面实际占的矩形」与「槽位矩形」比对，偏差写进 dataset，页面可读可判 */
  ArtSlot.onState = function (cb) { stateCb = cb; };

  ArtSlot.prototype.report = function (kind, srcW, srcH, bbox) {
    var r = this.rect(), f = this.fit(srcW, srcH);
    var box = bbox || { x: f.dx, y: f.dy, w: f.w, h: f.h };
    /* cover 时画面本来就该溢出，判据改成「有没有盖不满的地方」；contain/fill 仍按四边偏差 */
    var dev = this.o.fit === 'cover'
      ? Math.max(0, box.x, box.y, (r.w - (box.x + box.w)), (r.h - (box.y + box.h)))
      : Math.max(Math.abs(box.x), Math.abs(box.y), Math.abs(box.x + box.w - r.w), Math.abs(box.y + box.h - r.h));
    var d = document.documentElement.dataset;
    d.slotRect = Math.round(r.w) + 'x' + Math.round(r.h);
    d.slotKind = kind;
    d.slotSrc = Math.round(srcW) + 'x' + Math.round(srcH);
    d.slotFit = this.o.fit;
    d.slotK = f.k.toFixed(4);
    d.slotBox = [box.x, box.y, box.w, box.h].map(function (v) { return Math.round(v); }).join(',');
    d.slotDev = dev.toFixed(1);
    return dev;
  };

  ArtSlot.prototype.dispose = function () {
    if (this._raf) cancelAnimationFrame(this._raf);
    this._raf = 0;
    if (this._io) this._io.disconnect();
    if (this.img && this.img.parentNode) this.img.parentNode.removeChild(this.img);
    if (this.canvas && this.canvas.parentNode) this.canvas.parentNode.removeChild(this.canvas);
  };

  ArtSlot.mount = function (el, opts) { return new ArtSlot(el, opts); };
  global.ArtSlot = ArtSlot;
})(window);