/* boot.js —— 唯一入口。装载数据 → 首次渲染 → 绑交互 */
(function (APP) {
  "use strict";
  var S = APP.state;

  function say(text, bad) {
    var el = document.getElementById("status");
    if (!el) return;
    el.textContent = text;
    el.classList.toggle("bad", !!bad);
  }

  /* 素材失败的唯一展示口：状态条一行字 + 点一下重试，不遮挡画面 */
  var FAIL_TEXT = {
    "static-err": "卡面没加载出来", "no-art": "这张卡没有卡面",
    "spine-fail": "骨架加载失败", "cubism-fail": "Cubism 模型加载失败",
    "blank": "这张卡没有独立卡面"
  };
  APP.notifyArt = function (kind, detail) {
    var cur = S.cur();
    if (detail && detail.id && cur && detail.id !== cur.id) return;   /* 旧卡的失败别贴到新卡上 */
    var txt = FAIL_TEXT[kind] || "素材加载失败";
    if (cur) txt += "：" + cur.id;
    if (kind === "static-err" && detail && detail.url) txt += "（" + String(detail.url).split("/").pop() + "）";
    say(txt + "　点这里重试", true);
    var el = document.getElementById("status");
    if (el && !el.dataset.wired) {
      el.dataset.wired = "1";
      el.style.pointerEvents = "auto";
      el.style.cursor = "pointer";
      el.addEventListener("click", function () {
        el.classList.remove("bad"); el.textContent = "";
        if (S.cur()) APP.CardShell.show(S.cur());
      });
    }
  };
  if (APP.ArtSlot && APP.ArtSlot.onState) APP.ArtSlot.onState(APP.notifyArt);

  function hitRoles(q) {
    var out = [];
    S.shown.forEach(function (c) {
      (c.characters || []).forEach(function (name) {
        if (String(name).toLowerCase().indexOf(q) >= 0 && out.indexOf(name) < 0) out.push(name);
      });
    });
    return out;
  }

  function countText() {
    var base = "全部 " + S.items.length +
      " · 2 档 " + S.items.filter(function (x) { return x.stars === 2; }).length +
      " · 3 档 " + S.items.filter(function (x) { return x.stars === 3; }).length +
      " · 4 档 " + S.items.filter(function (x) { return x.stars === 4; }).length;
    var q = (S.q || "").trim();
    if (!q) return base;
    var hit = hitRoles(q.toLowerCase());
    var prefix = hit.length ? "角色 " + hit.join(" / ") : "匹配 " + S.shown.length + " / " + S.items.length;
    var line = prefix +
      " · 2 档 " + S.shown.filter(function (x) { return x.stars === 2; }).length +
      " · 3 档 " + S.shown.filter(function (x) { return x.stars === 3; }).length +
      " · 4 档 " + S.shown.filter(function (x) { return x.stars === 4; }).length;
    return hit.length ? line : line + " · 搜「" + q + "」";
  }

  function paint() {
    var c = S.cur();
    var cnt = document.getElementById("count"); if (cnt) cnt.textContent = countText();
    var who = document.getElementById("who");
    if (!c) {
      if (who) who.textContent = "";
      APP.CardShell.hide(); say((S.q || "").trim() ? "没有匹配的卡" : "这一档没有卡", true); return;
    }
    APP.CardShell.show(c);
    APP.list.mark();
    var m = (APP.Spine && APP.Spine.modelOf) ? APP.Spine.modelOf(c.id) : null;
    var m0 = (APP._models && APP._models[c.id]) || null;
    var anim = (!APP._models) ? "加载中…"
      : (m0 && m0.engine === "cubism") ? "Cubism 动效"
      : (m && m.fit) ? "Spine 动效"
      : c.blank ? "无独立卡面（空置）" : "静图";
    if (who) who.textContent = (c.characters && c.characters.length)
      ? "角色 · " + c.characters.join(" / ")
      : "通用 · 无特定角色";
    document.getElementById("name").textContent = c.name;
    document.getElementById("meta").textContent = c.id + " · " + c.stars + " 档（" +
      (c.stars === 2 ? "蓝" : c.stars === 3 ? "紫" : "金") + "） · " + anim;
    S.writeHash();
    say("");
    if (APP.hud) APP.hud.tick();
  }

  function step(d) {
    if (!S.shown.length) return;
    S.set({ idx: (S.idx + d + S.shown.length) % S.shown.length });
    paint();
  }

  function syncGradeUI() {
    document.querySelectorAll("#grades button").forEach(function (b) {
      b.classList.toggle("on", b.dataset.g === String(S.grade));
    });
  }
  function grade(g) {
    S.grade = g; S.idx = 0;
    S.set({});
    syncGradeUI();
    APP.list.paint(); paint();
  }

  function wire() {
    document.querySelectorAll("#grades button").forEach(function (b) {
      b.addEventListener("click", function () { grade(b.dataset.g); });
    });
    /* 搜索：角色/名字/编号包含即可。只过滤，不排序不高亮不记历史。Esc 清空 */
    var q = document.getElementById("q");
    if (q) {
      q.value = S.q || "";
      /* 搜索：200ms 防抖 + 输入法合成期不刷新 + 保住当前卡的位置 */
      var timer = 0, composing = false;
      function applyQuery() {
        var curId = (S.cur() && S.cur().id) || null;
        S.set({ q: q.value });
        var at = -1;
        for (var i = 0; i < S.shown.length; i++) { if (S.shown[i].id === curId) { at = i; break; } }
        S.set({ idx: at >= 0 ? at : 0 });
        APP.list.paint(); paint();
      }
      q.addEventListener("compositionstart", function () { composing = true; });
      q.addEventListener("compositionend", function () { composing = false; clearTimeout(timer); timer = setTimeout(applyQuery, 0); });
      q.addEventListener("input", function () {
        if (composing) return;                  /* 拼音还没上屏，别刷 */
        clearTimeout(timer);
        timer = setTimeout(applyQuery, 200);
      });
      q.addEventListener("keydown", function (e) {
        if (e.key === "Escape") { e.preventDefault(); q.value = ""; S.set({ q: "", idx: 0 }); APP.list.paint(); paint(); q.blur(); }
        e.stopPropagation();            /* 别让方向键抢到翻卡 */
      });
    }
    document.getElementById("prev").addEventListener("click", function () { step(-1); });
    document.getElementById("next").addEventListener("click", function () { step(1); });
    var strip = document.getElementById("strip");
    strip.addEventListener("click", function (e) {
      var b = e.target.closest(".th"); if (!b) return;
      S.set({ idx: +b.dataset.idx }); paint();
    });
    /* 滚轮：上下滚 = 横向滚动缩略条（原来完全没绑，只能点两边箭头） */
    strip.addEventListener("wheel", function (e) {
      if (!e.deltaY) return;
      var before = strip.scrollLeft;
      strip.scrollLeft = before + (e.deltaY + (e.deltaX || 0));
      if (strip.scrollLeft !== before) e.preventDefault();
    }, { passive: false });
    document.addEventListener("keydown", function (e) {
      if (e.key === "ArrowLeft") { step(-1); e.preventDefault(); }
      else if (e.key === "ArrowRight") { step(1); e.preventDefault(); }
      else if (e.key === "g" || e.key === "G") {
        var order = ["all", "2", "3", "4"];
        grade(order[(order.indexOf(String(S.grade)) + 1) % 4]);
      } else if (e.key === "Escape") { document.activeElement.blur(); }
    });
    addEventListener("hashchange", function () { S.readHash(); syncGradeUI(); APP.list.paint(); paint(); });
  }

  function fail(err) {
    var box = document.getElementById("fail");
    box.hidden = false;
    var p = box.querySelector("p");
    /* file:// 直接双击打开时 fetch 必被打断：给出提示 */
    if (location.protocol === "file:") {
      p.textContent = "这个页面要用 http 打开，双击 html 不行。用任意静态服务器托管本目录，再访问对应地址";
    } else {
      p.textContent = "读不到 cards.json：" + (err && err.message ? err.message : err);
    }
    box.querySelector("button").onclick = function () { box.hidden = true; load(); };
    say("装载失败", true);
  }

  /* 模型表提前拉：Spine 与 Cubism 都要用它判引擎 */
  function preloadModels() {
    if (APP._models) return Promise.resolve(APP._models);
    return fetch("_mod/models.json", { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (j) { APP._models = j; document.dispatchEvent(new Event("spine-models")); }
        else say("模型表（models.json）载入失败：动效不可用", true);
        return j;
      })
      .catch(function (e) { say("模型表（models.json）载入失败：" + ((e && e.message) || "网络错误"), true); return null; });
  }

  function load() {
    say("装载中…");
    preloadModels();
    fetch("cards.json", { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (j) {
        S.load(j.cards);
        S.readHash();                      /* 数据到位后再解 hash，否则深链会被首张覆盖 */
        syncGradeUI();                     /* 深链里的 g= 必须落到按钮和列表上 */
        APP.list.paint();
        paint();
        S.subscribe(function () { S.writeHash(); });   /* 订阅放在首帧之后：否则装载时就把 hash 改写成首张 */
        document.addEventListener("spine-models", function () { var c = S.cur(); if (c) paint(); });
        if (APP.ui) APP.ui.init();
        if (APP.hud) APP.hud.init();
      })
      .catch(fail);
  }

  document.addEventListener("DOMContentLoaded", function () { wire(); load(); });
})(window.APP = window.APP || {});
