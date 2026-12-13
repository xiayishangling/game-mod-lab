/* spine.js —— Spine 动图适配器（绕开 SpinePlayer，直接用 spine-core 渲染）
 * 依据：_动图/00-t134（骨架里没有卡框）、_动图/00-t118（cover 铺满）、_Frontend/03（播放器接法）
 * 素材：_动图/_spine/<dir>/{*skel.txt,*atlas.txt,*.png}
 * 取景：先用 DL* 层的顶点求粗框 → 渲染一帧读像素求真实 alpha 包围盒 → 按真实框 cover
 */
(function (APP) {
  "use strict";
  var libP = null, models = null, cur = null;

  function loadLib() {
    if (window.spine && window.spine.SceneRenderer) return Promise.resolve();
    if (libP) return libP;
    libP = new Promise(function (res, rej) {
      var s = document.createElement("script");
      s.src = "_动图/_probe/spine-player.js";
      s.onload = res; s.onerror = function () { rej(new Error("spine-player.js 载入失败")); };
      document.head.appendChild(s);
    });
    return libP;
  }
  function loadModels() {
    if (models) return Promise.resolve(models);
    return fetch("_mod/models.json", { cache: "no-store" }).then(function (r) { return r.json(); })
      .then(function (j) { models = j; APP._models = j; document.dispatchEvent(new Event("spine-models")); return j; });
  }

  var _PM = !/[?&]pm=0/.test(location.search);   /* 图集是预乘 alpha，必须按预乘渲染，否则每片贴图边缘都是暗边（作者看到的一圈圈黑线） */
  var HIDE_RE = new RegExp("[?&]hide=([a-z0-9,]+)".replace(/[?&]hide=([a-z0-9,]+)/, function (m, v) { return m; }));
  var HIDE_PAT = /[?&]hide=([a-z0-9,]+)/.exec(location.search);
  var FRAME_RE = HIDE_PAT ? new RegExp("^(" + HIDE_PAT[1].split(",").join("|") + ")") : /^(2gg|gg)/;
  function hideFrameSlots(sk) {
    for (var i = 0; i < sk.slots.length; i++) {
      var s = sk.slots[i];
      if (FRAME_RE.test(s.data.name)) { s.setAttachment(null); if (s.color) s.color.a = 0; }
    }
  }
  function uw(sk) {
    try { sk.updateWorldTransform(spine.Physics.update); } catch (e) { try { sk.updateWorldTransform(); } catch (e2) {} }
  }

  /* 粗框：只算 DL*（大灵子美术层）。bgyun/bghl 是跨画布的云与光，会把框撑到 5819×4286 */
  function roughBounds(sk, all) {
    var minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9, hit = 0;
    for (var i = 0; i < sk.slots.length; i++) {
      var slot = sk.slots[i];
      if (FRAME_RE.test(slot.data.name)) continue;
      var att = slot.getAttachment();
      if (!att || typeof att.computeWorldVertices !== "function") continue;
      var n = att.worldVerticesLength || (att.vertices ? att.vertices.length : 0);
      if (!n) continue;
      var arr = new Float32Array(n);
      try { att.computeWorldVertices(slot, 0, n, arr, 0, 2); } catch (e) { continue; }
      var sMinX = 1e9, sMinY = 1e9, sMaxX = -1e9, sMaxY = -1e9, ok = 0;
      for (var k = 0; k < n; k += 2) {
        var x = arr[k], y = arr[k + 1];
        if (!isFinite(x) || !isFinite(y)) continue;
        if (x < sMinX) sMinX = x; if (x > sMaxX) sMaxX = x;
        if (y < sMinY) sMinY = y; if (y > sMaxY) sMaxY = y;
        ok++;
      }
      if (!ok) continue;
      if (!all && !/^DL/.test(slot.data.name)) continue;   /* all=true 时连 bgyun/bghl 一起算，保证内容一定落在视野内 */
      hit++;
      if (sMinX < minX) minX = sMinX; if (sMaxX > maxX) maxX = sMaxX;
      if (sMinY < minY) minY = sMinY; if (sMaxY > maxY) maxY = sMaxY;
    }
    if (!hit) return { x: 0, y: 0, w: 1200, h: 697 };
    return { x: minX, y: minY, w: Math.max(1, maxX - minX), h: Math.max(1, maxY - minY) };
  }

  /* 定框：取「面积最大且长宽比 1.45~1.95」的槽位包围盒 —— 那就是背景全幅层（名字各卡不同：beij / bgyun2 …）
     骨架每张尺度不同，所以只能按各自背景层定框，不能共用、也不能用内容并集。 */
  function backdropBounds(sk) {
    var best = null, bestArea = 0;
    for (var i = 0; i < sk.slots.length; i++) {
      var slot = sk.slots[i];
      if (FRAME_RE.test(slot.data.name)) continue;
      var att = slot.getAttachment();
      if (!att || typeof att.computeWorldVertices !== "function") continue;
      var n = att.worldVerticesLength || (att.vertices ? att.vertices.length : 0);
      if (!n) continue;
      var arr = new Float32Array(n);
      try { att.computeWorldVertices(slot, 0, n, arr, 0, 2); } catch (e) { continue; }
      var a = 1e9, b = 1e9, c = -1e9, d = -1e9, ok = 0;
      for (var k = 0; k < n; k += 2) {
        var x = arr[k], y = arr[k + 1];
        if (!isFinite(x) || !isFinite(y)) continue;
        if (x < a) a = x; if (x > c) c = x; if (y < b) b = y; if (y > d) d = y; ok++;
      }
      if (!ok) continue;
      var w = c - a, h = d - b;
      if (w < 1 || h < 1) continue;
      var ar = w / h;
      if (ar < 1.45 || ar > 1.95) continue;
      var area = w * h;
      if (area > bestArea) { bestArea = area; best = { x: a, y: b, w: w, h: h, name: slot.data.name }; }
    }
    return best;
  }

  /* 精框：按给定相机画一帧，读 alpha 求真实可见范围，再反算世界坐标 */
  function pixelBounds(renderer, gl, sk, cam, W, H) {
    var zoom = cam.zoom;
    var left = cam.position.x - zoom * cam.viewportWidth / 2;
    var bottom = cam.position.y - zoom * cam.viewportHeight / 2;
    renderer.begin();
    renderer.drawSkeleton(sk, _PM);
    renderer.end();
    var buf = new Uint8Array(W * H * 4);
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    var minX = W, minY = H, maxX = -1, maxY = -1;
    for (var y = 0; y < H; y++) {
      for (var x = 0; x < W; x++) {
        if (buf[((y * W + x) << 2) + 3] > 8) {
          if (x < minX) minX = x; if (x > maxX) maxX = x;
          if (y < minY) minY = y; if (y > maxY) maxY = y;
        }
      }
    }
    window.__spineLit = window.__spineLit || [];
    if (maxX < 0) { window.__spineLit.push([W, H, zoom, Math.round(cam.position.x), Math.round(cam.position.y)]); return null; }
    window.__spineLit.push(['hit', maxX - minX + 1, maxY - minY + 1]);
    var sx = zoom * cam.viewportWidth / W, sy = zoom * cam.viewportHeight / H;
    return {
      x: left + minX * sx,
      y: bottom + minY * sy,
      w: Math.max(1, (maxX - minX + 1) * sx),
      h: Math.max(1, (maxY - minY + 1) * sy)
    };
  }

  function show(card, host, token) {
    hide();   /* 先释放上一个实例：否则每切一张就多留一个 WebGL 上下文，累积到 16 就黑屏 */
    show.token = token;
    return Promise.all([loadLib(), loadModels()]).then(function (r) {
      if (token != null && token !== show.token) return false;
      var m = r[1][card.id];
      /* 只有「已解算取景框」的模型才走动图：models.json 里另有 34 个卡对应的小图骨架，
         直接播会把画槽切成 canvas 而画面空白（现象：切档后图不换） */
      var force = /[?&]force=1/.test(location.search);   /* 调试：绕过 fit 门槛，看未解算模型的默认取景 */
      if (!m || m.engine !== "spine" || (!m.fit && !force)) { hide(); return false; }
      var base = "_动图/_spine/" + m.dir + "/";
      /* 只清掉旧 canvas，绝不能清 textContent —— 画槽里的 <img> 是同父级，清掉就永久空白（P0） */
      Array.prototype.slice.call(host.querySelectorAll("canvas")).forEach(function (n) { n.parentNode.removeChild(n); });
      var canvas = document.createElement("canvas");
      canvas.style.cssText = "width:100%;height:100%;display:block";
      host.appendChild(canvas);

      var mg = new spine.ManagedWebGLRenderingContext(canvas, { alpha: true, premultipliedAlpha: false });
      var am = new spine.AssetManager(mg);
      var atlasUrl = base + m.atlas, skelUrl = base + m.skel;
      var atlasObj = null;
      am.loadTextureAtlas(atlasUrl, function (p, at) { atlasObj = at || p; }, function () {});
      /* skel 是 .skel.txt：AssetManager 按扩展名当文本、回调不来 —— 自己抓二进制 */
      var binP = fetch(skelUrl, { cache: "no-store" }).then(function (res) {
        if (!res.ok) throw new Error("skel HTTP " + res.status);
        return res.arrayBuffer();
      }).then(function (buf) { return new Uint8Array(buf); });

      return binP.then(function (bin) {
        return new Promise(function (res, rej) {
          var tries = 0;
          (function wait() {
            if (!atlasObj && tries++ < 600) return setTimeout(wait, 50);
            if (!atlasObj) return rej(new Error("atlas 没载入完"));
            try {
              /* 图集没有任何 padding，零件紧贴；线性采样会在边缘吃到邻件 → 脸上出现一圈圈幽灵弧线。
                 办法：每个 region 的 UV 往内收半个纹素。 */
              try {
                for (var ri = 0; ri < atlasObj.regions.length; ri++) {
                  var rg = atlasObj.regions[ri], pg = rg.page;
                  if (!pg || !pg.width || !pg.height) continue;
                  var dx = 0.5 / pg.width, dy = 0.5 / pg.height;
                  if (rg.u < rg.u2) { rg.u += dx; rg.u2 -= dx; } else { rg.u -= dx; rg.u2 += dx; }
                  if (rg.v < rg.v2) { rg.v += dy; rg.v2 -= dy; } else { rg.v -= dy; rg.v2 += dy; }
                }
              } catch (e) {}
              var loader = new spine.SkeletonBinary(new spine.AtlasAttachmentLoader(atlasObj));
              var data = loader.readSkeletonData(bin);
              var sk = new spine.Skeleton(data);
              var state = new spine.AnimationState(new spine.AnimationStateData(data));
              var renderer = new spine.SceneRenderer(canvas, mg, false);
              var redBg = /[?&]bg=red/.test(location.search);
              renderer.backgroundColor = redBg ? new spine.Color(1, 0, 0, 1) : new spine.Color(0, 0, 0, 0);
              var premult = /[?&]pm=1/.test(location.search);
              hideFrameSlots(sk);
              uw(sk);
              var anim = data.animations && data.animations.length ? data.animations[0].name : null;
              if (anim) state.setAnimation(0, anim, true);

              /* 单会话调试接口：列出槽位 / 开关槽位，用同一 WebGL 上下文逐槽排除 */
              window.__spineSlots = sk.slots.map(function (s) { return s.data.name; });
              window.__spineToggle = function (name, off) {
                for (var i = 0; i < sk.slots.length; i++) {
                  if (sk.slots[i].data.name !== name) continue;
                  if (off === false) { sk.slots[i].setAttachment(sk.slots[i].data.attachment || null); }
                  else { sk.slots[i].setAttachment(null); }
                  return true;
                }
                return false;
              };
              window.__spineSkeleton = sk;
              window.__spineSetFit = function (x, y, w, h) { fit = { x: x, y: y, w: w, h: h }; return fit; };
              window.__spineBoxes = function () {
                var out = [];
                for (var i = 0; i < sk.slots.length; i++) {
                  var slot = sk.slots[i], att = slot.getAttachment();
                  if (!att || typeof att.computeWorldVertices !== "function") continue;
                  var n = att.worldVerticesLength || (att.vertices ? att.vertices.length : 0);
                  if (!n) continue;
                  var arr = new Float32Array(n);
                  try { att.computeWorldVertices(slot, 0, n, arr, 0, 2); } catch (e) { continue; }
                  var a = 1e9, b = 1e9, c = -1e9, d = -1e9, ok = 0;
                  for (var k = 0; k < n; k += 2) { var x = arr[k], y = arr[k + 1]; if (!isFinite(x) || !isFinite(y)) continue; if (x < a) a = x; if (x > c) c = x; if (y < b) b = y; if (y > d) d = y; ok++; }
                  if (!ok) continue;
                  out.push([slot.data.name, Math.round(a), Math.round(b), Math.round(c - a), Math.round(d - b), +(  (c - a) / Math.max(1, d - b) ).toFixed(3)]);
                }
                return out;
              };
              window.__spineBBoxOf = function (name) {
                for (var i = 0; i < sk.slots.length; i++) {
                  var slot = sk.slots[i];
                  if (slot.data.name !== name) continue;
                  var att = slot.getAttachment();
                  if (!att || !att.computeWorldVertices) return null;
                  var n = att.worldVerticesLength || (att.vertices ? att.vertices.length : 0);
                  if (!n) return null;
                  var arr = new Float32Array(n);
                  att.computeWorldVertices(slot, 0, n, arr, 0, 2);
                  var a = 1e9, b = 1e9, c = -1e9, d = -1e9;
                  for (var k = 0; k < n; k += 2) { var x = arr[k], y = arr[k + 1]; if (!isFinite(x) || !isFinite(y)) continue; if (x < a) a = x; if (x > c) c = x; if (y < b) b = y; if (y > d) d = y; }
                  return [Math.round(a), Math.round(b), Math.round(c - a), Math.round(d - b)];
                }
                return null;
              };
              var dpr = Math.min(window.devicePixelRatio || 1, 2);
              var cam = renderer.camera;
              var fit = null;          /* 精框结果，卡尺寸变化时重算 */
              var last = performance.now(), raf = 0, alive = true, lastStart = performance.now();

              function sizeCanvas() {
                var r0 = canvas.getBoundingClientRect();
                var w = Math.max(1, Math.round(r0.width * dpr)), h = Math.max(1, Math.round(r0.height * dpr));
                if (canvas.width !== w || canvas.height !== h) {
                  canvas.width = w; canvas.height = h;
                  /* 改 canvas 尺寸会重建 drawing buffer，必须重设 GL viewport，否则只画在旧尺寸那块 */
                  try { mg.gl.viewport(0, 0, w, h); } catch (e) {}
                }
                cam.viewportWidth = w; cam.viewportHeight = h;
                return { w: w, h: h };
              }

              var frozen = null;   /* 回归测试用：冻结到固定姿态，避免每次截图姿态不同 */
              window.__spineFreeze = function (t) {
                frozen = (t === undefined || t === null) ? 0.5 : t;
                var tr = state.getCurrent(0); if (tr) tr.trackTime = frozen;
                state.update(0); state.apply(sk); uw(sk); return frozen;
              };
              window.__spineThaw = function () { frozen = null; return true; };
              function frame(now) {
                if (!alive) return;
                var dt = Math.min((now - last) / 1000, 0.05); last = now;
                var sz = sizeCanvas();
                if (frozen !== null) { var trF = state.getCurrent(0); if (trF) trF.trackTime = frozen; state.update(0); }
                else state.update(dt);
                state.apply(sk); uw(sk);
                var ovq = /[?&]fit=([\d.\-,]+)/.exec(location.search);   /* 命令行覆盖优先，便于调试 */
                if (!fit && ovq) { var qq = ovq[1].split(",").map(Number); fit = { x: qq[0], y: qq[1], w: qq[2], h: qq[3] }; }
                if (!fit && m.fit) fit = { x: m.fit[0], y: m.fit[1], w: m.fit[2], h: m.fit[3] };   /* 已解算的取景框（与 large.png 对齐） */
                if (!fit) {   /* 兜底：按背景全幅层 */
                  var rb = backdropBounds(sk) || roughBounds(sk, true);
                  cam.position.x = rb.x + rb.w / 2; cam.position.y = rb.y + rb.h / 2; cam.position.z = 50;
                  cam.zoom = Math.max(rb.w / sz.w, rb.h / sz.h);
                  cam.update();
                  var pb = null;
                  fit = rb;
                  document.documentElement.dataset.spineBbox = [fit.x, fit.y, fit.w, fit.h].map(Math.round).join(",");
                }
                var use = fit || backdropBounds(sk) || roughBounds(sk, true);
                cam.position.x = use.x + use.w / 2; cam.position.y = use.y + use.h / 2; cam.position.z = 50;
                cam.zoom = Math.max(use.w / sz.w, use.h / sz.h) * 0.94;   /* 微放 6%，把软边留白挤出框 */
                cam.update();
                renderer.begin();
                /* 每帧必须先清：不清则上一帧残留在缓冲里，画面上出现半透明重影（人物的“重像”就是这么来的） */
                var g2 = mg.gl;
                if (redBg) g2.clearColor(1, 0, 0, 1); else g2.clearColor(0, 0, 0, 0);
                g2.clear(g2.COLOR_BUFFER_BIT);
                renderer.drawSkeleton(sk, _PM);
                renderer.end();
                raf = requestAnimationFrame(frame);
              }
              raf = requestAnimationFrame(frame);
              cur = { stop: function () { alive = false; cancelAnimationFrame(raf); }, mg: mg, canvas: canvas };
              document.documentElement.dataset.spineDir = m.dir;
              res(true);
            } catch (e) {
              document.documentElement.dataset.spineErr = String(e && e.message || e);
              if (APP.notifyArt) APP.notifyArt('spine-fail', { id: card && card.id, msg: String(e && e.message || e) });
              rej(e);
            }
          })();
        });
      }).catch(function (err) {
        document.documentElement.dataset.spineErr = String((err && (err.stack || err.message)) || err).slice(0, 300);
        throw err;
      });
    });
  }

  function hide() {
    /* 作废所有在飞的加载链：hide 后旧链既不许挂 canvas，也不许再写画面（审查 BL-5） */
    show.token = (show.token || 0) + 1;
    if (cur) {
      try { cur.stop(); } catch (e) {}
      /* 释放 WebGL 上下文：浏览器上限约 16 个，不释放的话点十几张缩略图就整页卡死 */
      try {
        var ext = cur.mg.gl.getExtension("WEBGL_lose_context");
        if (ext) ext.loseContext();
      } catch (e) {}
      try { if (cur.canvas && cur.canvas.parentNode) cur.canvas.parentNode.removeChild(cur.canvas); } catch (e) {}
      delete window.__spineToggle; delete window.__spineBoxes; delete window.__spineSetFit;
    }
    cur = null;
  }

  APP.Spine = {
    enabled: !/[?&]spine=0/.test(location.search),   /* 默认开；?spine=0 可退回静图 */
    show: show, hide: hide,
    /* 供右栏显示「动效/静图」：命中已解算模型才算动效 */
    modelOf: function (id) {
      try {
        var c = APP._models;
        return c && c[id] ? c[id] : null;
      } catch (e) { return null; }
    }
  };
})(window.APP = window.APP || {});
