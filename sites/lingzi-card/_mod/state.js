/* state.js —— 唯一状态源。别的文件只读它、只通过 set() 改它 */
(function (APP) {
  "use strict";
  var S = APP.state = {
    items: [],          /* cards.json 的 cards */
    grade: "all",       /* all | 2 | 3 | 4 */
    q: "",              /* 搜索词：名字或编号包含即可，空串=不过滤 */
    idx: 0,             /* 当前卡在 shown 里的下标 */
    shown: [],
    viewers: {},        /* 播放器句柄（第 2/4 步填） */
    sub: []             /* 订阅者 */
  };
  function apply() {
    var q = (S.q || "").trim().toLowerCase();
    S.shown = S.items.filter(function (c) {
      if (S.grade !== "all" && String(c.stars) !== S.grade) return false;
      if (!q) return true;
      return (c.name || "").toLowerCase().indexOf(q) >= 0 || String(c.id).indexOf(q) >= 0;
    });
    if (S.idx >= S.shown.length) S.idx = 0;
  }
  function notify() { S.sub.forEach(function (f) { try { f(); } catch (e) { console.error(e); } }); }
  S.set = function (patch) {
    for (var k in patch) if (Object.prototype.hasOwnProperty.call(patch, k)) S[k] = patch[k];
    apply(); notify();
  };
  S.subscribe = function (f) { S.sub.push(f); return function () { S.sub = S.sub.filter(function (g) { return g !== f; }); }; };
  S.cur = function () { return S.shown[S.idx] || null; };
  S.load = function (items) { S.items = items; apply(); notify(); };

  /* hash：#id=10237&g=all */
  S.readHash = function () {
    var h = new URLSearchParams(location.hash.replace(/^#/, ""));
    var g = h.get("g"); if (g && (g === "all" || /^[234]$/.test(g))) S.grade = g;
    apply();
    var id = h.get("id");
    if (id) { var i = S.shown.findIndex(function (c) { return c.id === id; }); if (i >= 0) S.idx = i; }
  };
  S.writeHash = function () {
    var c = S.cur(); if (!c) return;
    var s = "#id=" + c.id + "&g=" + S.grade;
    if (location.hash !== s) history.replaceState(null, "", s);
  };
})(window.APP = window.APP || {});
