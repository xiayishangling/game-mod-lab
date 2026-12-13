/* cardshell.js —— 大图六层版式（CardShell）。只吃 state 当前卡，不碰数据装载 */
(function (APP) {
  "use strict";
  var C = APP.C, S = APP.state;
  var built = false, slot = null, els = {};

  function build() {
    if (built) return;
    var css = [
      "#shStage{position:absolute;inset:0;display:none;align-items:center;justify-content:center;perspective:1200px}",
      "#shStage.on{display:flex}",
      "#shFit{transform-origin:50% 50%;will-change:transform}",
      "#shCard{position:relative;width:" + C.W + "px;height:" + C.H + "px;transform-style:preserve-3d;will-change:transform}",
      "#shCard .l{position:absolute;user-select:none;-webkit-user-drag:none}",
      "#shCard .bk{inset:0;width:100%;height:100%;object-fit:fill}",
      "#shBk2{transform:" + C.PAD_B2 + "}",
      "#shBk1{transform:" + C.PAD_B1 + "}",
      "#shFrame{inset:0;width:100%;height:100%}",
      box("#shDec", C.DEC_BOX, "translate3d(0,0,14px)"),
      box("#shLogo", C.LOGO_BOX, "translate3d(0,0,40px)"),
      box("#shTr", C.TR_BOX, "translate3d(0,0,54px)"),
      box("#shBl", C.BL_BOX, "translate3d(0,0,54px) rotate(180deg)"),
      box("#shSlot", C.SLOT_BOX, "translate3d(0,0,0px)")   /* 与卡框同 z：否则 art 会被透视放大 1.35%，与框错位 */
    ].join("\n");
    var st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);

    var stage = document.createElement("div"); stage.id = "shStage";
    var fit = document.createElement("div"); fit.id = "shFit";
    var card = document.createElement("div"); card.id = "shCard";
    [["shBk2", "img", "l bk"], ["shBk1", "img", "l bk"], ["shFrame", "img", "l"],
     ["shDec", "img", "l"], ["shSlot", "div", "l"], ["shLogo", "img", "l"],
     ["shTr", "img", "l"], ["shBl", "img", "l"]].forEach(function (d) {
      var e = document.createElement(d[1]); e.id = d[0]; e.className = d[2]; card.appendChild(e); els[d[0]] = e;
    });
    fit.appendChild(card);
    stage.appendChild(fit);
    els.fit = fit;
    /* 卡片按舞台可用区 contain 缩放：窗口再小也不裁切 */
    function refit() {
      var r = stage.getBoundingClientRect();
      if (!r.width || !r.height) return;
      var k = Math.min((r.width - 96) / C.W, (r.height - 76) / C.H) * 0.75;   /* 20261213：按作者「再缩一成」折算，可见宽度约 1120 */
      els.fit.style.transform = "scale(" + Math.max(0.25, Math.min(1.04, k)).toFixed(4) + ")";
    }
    addEventListener("resize", refit);
    refit();
    els.refit = refit;
    APP.CardShell = APP.CardShell || {};
    APP.CardShell.refit = refit;
    var host = document.getElementById("stage") || document.body;
    host.appendChild(stage);
    els.stage = stage; els.card = card;

    els.shBk2.src = C.FRAME_DARK; els.shBk1.src = C.FRAME_DARK;
    els.shFrame.src = C.FRAME; els.shTr.src = C.CORNER; els.shBl.src = C.CORNER;   /* build 里给默认，show 里按档位换色 */
    slot = (APP.ArtSlot || window.ArtSlot).mount(els.shSlot, { fit: "cover" });
    makeTilt();
    built = true;
  }

  function box(sel, b, tf) {
    return sel + "{left:" + b[0] + "%;top:" + b[1] + "%;width:" + b[2] + "%;height:" + b[3] + "%;transform:" + tf + "}";
  }

  /* 伪3D 倾斜：死区 + 平滑斜坡 + 时间无关的缓动 + 对称限幅
     旧版四个毛病：①以 stage 中心为准（卡片有偏移，正中心也不归零）②无死区，手抖即晃
     ③X 限幅 6°、Y 限幅 12° 不对称，到中间会“跳”一档 ④固定 0.14 步进，帧率变化时节奏不同 */
  function makeTilt() {
    /* spring 跟随（有惯性、有回弹），不再用指数趋近；角度收到 ±8° —— 越大越假 */
    /* EFF_MAX = 指针到卡边缘时的实际角度（旧代码 MAX*FALLOFF*2=6.72°，clamp 到 MAX 那行永远不生效）
       对角映射可切换实测：?tilt=rect|ellipse|soft|atan（默认 ellipse） */
    var MODE = (/[?&]tilt=(rect|ellipse|soft|atan|vt)/.exec(location.search) || [0, "vt"])[1];
    var VT_MAX = +((/[?&]tmax=(\d+(?:\.\d+)?)/.exec(location.search) || [0, "5.0"])[1]);   /* 幅度上限（灵敏度） */
    var SMOOTH = 0.25;                                                                        /* 映射曲线：0 线性（最跟手）→ 1 全 S 形（最柔） */
    var EASE_MS = +((/[?&]ease=(\d+)/.exec(location.search) || [0, "110"])[1]);              /* CSS 补间，越小越跟手 */
    /* 曲线：inout 起手慢（会显得僵）；out 起手快、收尾软（更自然）；linear 最硬 */
    var CURVE_NAME = (/[?&]curve=(inout|out|linear)/.exec(location.search) || [0, "out"])[1];
    var CURVE = CURVE_NAME === "linear" ? "linear" : CURVE_NAME === "inout" ? "cubic-bezier(.4,0,.2,1)" : "cubic-bezier(.16,.84,.24,1)";
    var USE_SPRING = false;   /* 平滑交给 τ 低通 / spring，两者都在 rAF 里做，不用 CSS 补间 */
    var NO_PERF = /[?&]perf=0/.test(location.search);   /* 仅调试：跳过每帧阴影与高光写入，测重绘代价 */
    /* 平滑方案：A = 短补间交给合成层插值（写入按 30ms 节流）；B = JS 逐帧跟随 + will-change */
    var SMOOTH = (/[?&]smooth=(A|B)/.exec(location.search) || [0, "A"])[1];
    var A_TRANS = +((/[?&]at=(\d+)/.exec(location.search) || [0, "90"])[1]);    /* A 的补间时长 ms：短=跟手，长=柔 */
    var A_THROTTLE = +((/[?&]th=(\d+)/.exec(location.search) || [0, "0"])[1]);  /* A 的写入节流：0=每次事件都写（最跟手），30=节流（更省） */
    var lastWrite = 0;
    /* 默认 spring 跟随：起手快、收尾带一点惯性，比 CSS 缓动自然；?spring=0 退回 CSS 补间 */
    /* 两个旋钮故意拆开：τ 只管「多快跟上」，dead/sm/max 只管「转多少」 */
    var FOLLOW_TAU = +((/[?&]tau=(\d+)/.exec(location.search) || [0, "45"])[1]);   /* 跟手速度：45 干脆不拖尾 */
    var DEAD_R = +((/[?&]dead=(\d+(?:\.\d+)?)/.exec(location.search) || [0, "0.34"])[1]);   /* 灵敏度：死区 = 半宽比例 */
    var SMOOTH2 = +((/[?&]sm=(\d+(?:\.\d+)?)/.exec(location.search) || [0, "0.95"])[1]);      /* 灵敏度：曲线柔和度 */
    var USE_FOLLOW = !/[?&]spk=/.test(location.search);   /* 默认走 τ 跟随；给 spk 才用 spring */
    var SPR_K = +((/[?&]spk=(\d+)/.exec(location.search) || [0, "260"])[1]);   /* 刚度（仅 spring 模式用） */
    var SPR_D = +((/[?&]spd=(\d+)/.exec(location.search) || [0, "26"])[1]);    /* 阻尼：越小越弹，26 接近临界不弹 */
    if (MODE === "vt") document.body.classList.add("tilt-vt");
    var EFF_MAX = 12, EFF_Y = MODE === "soft" || MODE === "ellipse" ? 6 : 12, DEAD = 0.06, K = SPR_K, DMP = SPR_D;
    function mapAngles(u, v) {
      if (MODE === "ellipse") {
        var L = Math.hypot(u, v);
        if (L > 1) { u /= L; v /= L; }        /* 椭圆归一：对角线不吃满两轴 */
        return [-u * EFF_MAX, v * EFF_Y];   /* 横向取负：指针在右时右边缘向后缩（作者定的方向） */
      }
      if (MODE === "atan") {
        var s = 1.15;
        return [-Math.atan(u * s) / Math.atan(s) * EFF_MAX, Math.atan(v * s) / Math.atan(s) * EFF_Y];
      }
      return [-u * EFF_MAX, v * EFF_Y];      /* rect / soft：各轴独立（横向同样取负） */
    }
    var tx = 0, ty = 0, cx = 0, cy = 0, vx = 0, vy = 0, raf = 0, t0 = 0;
    var hl = null;
    function ensureHL() {
      if (hl || !els.card) return;
      hl = document.createElement("div");
      hl.style.cssText = "position:absolute;inset:0;pointer-events:none;border-radius:6px;z-index:9;" +
        "background:radial-gradient(240px 240px at 50% 50%, rgba(255,255,255,.55), rgba(255,255,255,0) 70%);" +
        "opacity:0;transition:opacity .18s;mix-blend-mode:screen";
      els.card.appendChild(hl);
    }
    function apply() {
      if (MODE === "vt") {
        /* 缓入缓出交给 CSS transition（cubic-bezier(.4,0,.2,1) 是标准的 ease-in-out），指针乱扫也不会突跳 */
        /* 关键：rAF 每帧改 transform 时绝不能同时开 CSS transition，否则每帧都重启补间，
         位移被切成一堆 16ms 碎片，看起来就是一顿一顿、一抖一抖 */
      if (SMOOTH === "A") {
        /* A：位移只按 30ms 节流写入，中间由浏览器在合成层插值，图片不重新栅格 */
        els.card.style.transition = "transform " + A_TRANS + "ms cubic-bezier(.25,.8,.35,1)";
      } else {
        els.card.style.transition = "none";
      }
        els.card.style.willChange = "transform";   /* 让浏览器把这张卡放进合成层，插值交给 GPU */
        /* vanilla-tilt 1.8.1 原式：tiltX 给 rotateY、tiltY 给 rotateX，透视写在 transform 里 */
        els.card.style.transform = "perspective(1000px) rotateX(" + cy.toFixed(2) + "deg) rotateY(" + cx.toFixed(2) + "deg) scale3d(1.01,1.01,1.01)";
      } else {
        els.card.style.transform = "rotateX(" + cx.toFixed(2) + "deg) rotateY(" + cy.toFixed(2) + "deg)";
      }
      /* A：只写 transform，阴影与高光保持静态（不进每帧路径） */
      if (SMOOTH === "A") {
        if (hl && !hl.dataset.fixed) { hl.dataset.fixed = "1"; hl.style.opacity = "0.10"; }
      } else if (!NO_PERF) {
        els.card.style.boxShadow = Math.round(-cy * 3.2) + "px " + Math.round(cx * 3.2 + 18) + "px " +
          Math.round(30 + Math.abs(cx) * 3 + Math.abs(cy) * 3) + "px rgba(0,0,0," + (0.22 + Math.abs(cy) * 0.012).toFixed(3) + ")";
      }
      if (hl && !NO_PERF && SMOOTH !== "A") {
        var px = 50 - cy / EFF_MAX * 34, py = 50 + cx / EFF_MAX * 34;
        hl.style.background = "radial-gradient(420px 420px at " + px.toFixed(1) + "% " + py.toFixed(1) + "%, rgba(255,255,255,.5), rgba(255,255,255,0) 70%)";
        hl.style.opacity = (0.12 * Math.min(1, (Math.abs(cx) + Math.abs(cy)) / EFF_MAX)).toFixed(3);   /* 0.55 像手电筒，压到 0.12 */
      }
    }
    function step(now) {
      var dt = Math.min(48, now - t0 || 16) / 1000; t0 = now;
      if (USE_FOLLOW) {
        var kf = 1 - Math.exp(-dt * 1000 / FOLLOW_TAU);   /* 指数低通：没有过冲，起手就动 */
        cx += (tx - cx) * kf; cy += (ty - cy) * kf;
      } else {
        vx += (-K * (cx - tx) - DMP * vx) * dt; cx += vx * dt;
        vy += (-K * (cy - ty) - DMP * vy) * dt; cy += vy * dt;
      }
      apply();
      if (Math.abs(tx - cx) > 0.03 || Math.abs(ty - cy) > 0.03 || Math.abs(vx) > 0.4 || Math.abs(vy) > 0.4) {
        raf = requestAnimationFrame(step);
      } else { cx = tx; cy = ty; vx = vy = 0; apply(); raf = 0; }   /* 阈值 0.03°：不留「爬行 → 急停」的尾巴 */
    }
    function kick() { if (!raf) { t0 = performance.now(); raf = requestAnimationFrame(step); } }
    /* 归一化到 -1..1，扣掉死区后再用平滑曲线映射到角度 */
    function curve(v) {
      var a = Math.abs(v);
      if (a <= DEAD) return 0;
      var t = Math.min(1, (a - DEAD) / (1 - DEAD));
      var s = t * t * (3 - 2 * t);              /* smoothstep */
      return (v < 0 ? -1 : 1) * s * EFF_MAX;
    }
    function aim(px, py) {
      var r = els.card.getBoundingClientRect();  /* 以卡片自身为准，槽位中心 = 零度 */
      if (!r.width || !r.height) return;
      if (MODE === "vt") {
        /* 映射区 = 卡片矩形外扩 INFLATE（卡缩小后区间自动跟着缩，不会一出手就见底），
           死区按「半宽的比例」定义，所以换卡尺寸也不用改常数。
           符号沿用 vanilla-tilt：指针在右 → rotateY 为负（右边缘向后）；指针在上 → rotateX 为负。 */
        var INFLATE = 0.00;                  /* 映射区=卡矩形；死区 DEAD_R 是半宽的比例，卡缩自动跟随 */
        var cxp = r.left + r.width / 2, cyp = r.top + r.height / 2;
        var hw = (r.width / 2) * (1 + INFLATE), hh = (r.height / 2) * (1 + INFLATE);
        var u = Math.max(-1, Math.min(1, (px - cxp) / hw));
        var v = Math.max(-1, Math.min(1, (cyp - py) / hh));
        var L = Math.hypot(u, v);
        if (L <= DEAD_R) { cx = tx = 0; cy = ty = 0; kick(); return; }   /* 中心不抖 */
        var kk = Math.min(1, (L - DEAD_R) / (1 - DEAD_R));
            var e = kk * kk * (3 - 2 * kk) * SMOOTH2 + kk * (1 - SMOOTH2);    /* 1=全 S 形(柔)，0=线性(直) */
        var s2 = L > 1 ? 1 / L : 1;                                      /* 椭圆归一：对角不吃满两轴 */
        tx = -u * s2 * VT_MAX * e;   /* → rotateY 目标 */
        ty = -v * s2 * VT_MAX * e;   /* → rotateX 目标 */
        if (SMOOTH === "A") {
          cx = tx; cy = ty;
          var nowT = performance.now();
          if (nowT - lastWrite >= A_THROTTLE) { lastWrite = nowT; apply(); }
          return;
        }
        if (!USE_SPRING) { cx = tx; cy = ty; }
        kick(); return;
      }
      var u = ((px - r.left) / r.width - 0.5) * 2;      /* -1..1 */
      var v = (0.5 - (py - r.top) / r.height) * 2;      /* -1..1 */
      var L = Math.hypot(u, v);
      if (L <= DEAD) { tx = 0; ty = 0; }                /* 圆心死区 */
      else {
        var k = Math.min(1, (L - DEAD) / (1 - DEAD));
        var e = k * k * (3 - 2 * k);                    /* smoothstep */
        var a = mapAngles(u, v);
        tx = a[0] * e; ty = a[1] * e;
      }
      kick();
    }
    ensureHL();
    els.stage.addEventListener("pointermove", function (e) { aim(e.clientX, e.clientY); });
    els.stage.addEventListener("pointerleave", function () { tx = 0; ty = 0; kick(); });
    apply();
  }

  function show(c) {
    build();
    var tone = C.TONE[c.stars] || "gold";
    els.shDec.src = C.DEC[tone];
    var corner = (C.CORNER_TONE && C.CORNER_TONE[tone]) || C.CORNER;   /* 档位角件：R/SR/SSR 三张真图 */
    els.shTr.src = corner; els.shBl.src = corner;
    /* comp 卡的插图里自带烤死的签名 → 不再叠我们的大字层，避免双签 */
    els.shLogo.hidden = (c.sign === "baked");
    if (!els.shLogo.hidden) els.shLogo.src = (C.SIGN_IMG && C.SIGN_IMG[C.SIGN[c.stars]]) || C.LOGO(5);
    /* 三态：空置（无大图无骨架）/ 动图（真骨架）/ 静图（大图）
       口径见 00-现状-卡页 §〇之三：加载失败一律空置并报状态，禁止静默回落合成图 */
    var seq = (show.seq = (show.seq || 0) + 1);
    function alive() { return seq === show.seq; }
    var cm = (APP._models && APP._models[c.id]) || null;
    if (APP.Cubism && APP.Cubism.enabled && cm && cm.engine === 'cubism') {
      slot.clearImg();
      if (APP.Spine) APP.Spine.hide();
      APP.Cubism.show(c, els.shSlot, seq).then(function (ok) {
        if (!alive()) return;
        if (!ok) { APP.Cubism.hide(); slot.blank('cubism-fail'); }
      }).catch(function () { if (alive()) slot.blank('cubism-fail'); });
      els.stage.classList.add('on');
      if (els.refit) els.refit();
      return;
    }
    if (APP.Cubism) APP.Cubism.hide();
    if (c.blank) {
      if (APP.Spine) APP.Spine.hide();
      slot.blank('no-art');
      els.stage.classList.add('on'); if (els.refit) els.refit();
      return;
    }
    if (APP.Spine && APP.Spine.enabled && c.spine) {
      slot.clearImg();                       /* 切到动图：先清旧静图，避免残留上一张 */
      APP.Spine.show(c, els.shSlot, seq).then(function (ok) {
        if (!alive()) return;
        if (!ok) { APP.Spine.hide(); slot.blank('spine-fail'); }
      }).catch(function () { if (alive()) slot.blank('spine-fail'); });
    } else {
      if (APP.Spine) APP.Spine.hide();
      slot.setStatic(c.art || C.ART(c.id));    /* 静图：large 2560×1440 */
    }
    els.stage.classList.add("on");
    if (els.refit) els.refit();
  }
  function hide() { if (built) els.stage.classList.remove("on"); }

  APP.CardShell = { show: show, hide: hide, rect: function () { return slot && slot.rect(); } };
})(window.APP = window.APP || {});
