/* cubism.js —— Cubism 卡动效适配（PIXI + pixi-live2d-display cubism4）
   口径：模型按「cover」铺满画面槽；默认动作取 models.json 的 motion；
   失败一律返回 false，由 cardshell 走空置态，禁止静默回落静图。
   ?cubism=0 可整体关闭。 */
(function (APP) {
  "use strict";
  var app = null, model = null, tok = 0, hostEl = null;
  /* 三个库共 783 KB：首屏不付这个钱，第一次遇到 Cubism 卡才拉（审查 C8） */
  var LIB_V = '20261213a';   /* 换 SDK 就改这里：文件名固定，靠查询串破 immutable 缓存 */
  var LIBS = ['_cubism/live2dcubismcore.min.js', '_cubism/pixi.min.js', '_cubism/cubism4.min.js']
    .map(function (p) { return p + '?v=' + LIB_V; });
  var libsP = null;
  function ensureLibs() {
    if (libsP) return libsP;
    libsP = LIBS.reduce(function (p, src) {
      return p.then(function () {
        return new Promise(function (res, rej) {
          var s = document.createElement('script');
          s.src = src;
          s.onload = function () { res(); };
          s.onerror = function () { rej(new Error(src.split('/').pop() + ' 载入失败')); };
          document.head.appendChild(s);
        });
      });
    }, Promise.resolve());
    libsP.catch(function () { libsP = null; });      /* 失败可重试 */
    return libsP;
  }
  function enabled() { return !/[?&]cubism=0/.test(location.search); }
  function destroy() {
    try { if (model) model.destroy(); } catch (e) {}
    try { if (app) app.destroy(true, { children: true }); } catch (e) {}
    model = null; app = null;
    if (hostEl) { var c = hostEl.querySelector('canvas.__l2d'); if (c) c.remove(); }
    hostEl = null;
  }
  function hide() { tok++; destroy(); }
  function fit() {
    if (!app || !model) return;
    var W = app.renderer.width / app.renderer.resolution;
    var H = app.renderer.height / app.renderer.resolution;
    var im = model.internalModel;
    var mw = (im.width || im.originalWidth || 1), mh = (im.height || im.originalHeight || 1);
    var s = Math.max(W / mw, H / mh);        /* cover：铺满，不拉伸 */
    model.scale.set(s);
    model.anchor.set(0.5, 0.5);
    model.position.set(W / 2, H / 2);
  }
  function show(c, el, seq) {
    hide();
    if (!enabled()) return Promise.resolve(false);
    var m = (APP._models && APP._models[c.id]) || null;
    if (!m || m.engine !== 'cubism' || !m.model) return Promise.resolve(false);
    var my = tok;                                  /* 必须在 await 库之前取号，否则并发切卡串台（复审 t172 blocker ③） */
    return ensureLibs().then(function () { return run(c, el, m, my); })
      .catch(function () { return false; });
  }

  function run(c, el, m, my) {
    if (!window.PIXI || !PIXI.live2d || !PIXI.live2d.Live2DModel) return Promise.resolve(false);
    if (my !== tok) return Promise.resolve(false);  /* 库加载期间已被切走 */
    var W = el.clientWidth || 977, H = el.clientHeight || 585;
    var canvas = document.createElement('canvas');
    canvas.className = '__l2d';
    canvas.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none';
    el.appendChild(canvas);
    hostEl = el;
    try {
      app = new PIXI.Application({ view: canvas, width: W, height: H, backgroundAlpha: 0,
        antialias: true, autoStart: true, resolution: Math.min(window.devicePixelRatio || 1, 2) });
    } catch (e) { destroy(); return Promise.resolve(false); }
    var url = '_动图/model/' + m.model + '/model.model3.json';   /* 相对路径：子路径托管也能用 */
    return PIXI.live2d.Live2DModel.from(url, { autoInteract: false }).then(function (mm) {
      if (my !== tok) { try { mm.destroy(); } catch (e) {} return false; }
      model = mm;
      app.stage.addChild(model);
      fit();
      var mv = m.motion || null;
      if (mv) { try { model.motion(mv[0], mv[1]); } catch (e) { try { model.motion(mv[0]); } catch (e2) {} } }
      return true;
    }).catch(function (e) {
      if (my === tok && window.APP && APP.notifyArt) APP.notifyArt('cubism-fail', { id: c && c.id, msg: String(e && e.message || e) });
      destroy(); return false;
    });
  }
  APP.Cubism = { enabled: enabled, show: show, hide: hide, refit: fit };
})(window.APP = window.APP || {});