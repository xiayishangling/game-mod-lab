/* log.js —— 更新日志：读取 changelog.json，只负责弹层与展示。 */
(function (APP) {
  "use strict";
  var data = null, promise = null;

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function load() {
    if (data) return Promise.resolve(data);
    if (promise) return promise;
    promise = fetch("changelog.json", { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (j) { data = j; return j; })
      .catch(function (e) { promise = null; throw e; });
    return promise;
  }

  function render() {
    var body = document.getElementById("logBody");
    if (!body) return;
    var entries = (data && data.entries) || [];
    if (!entries.length) {
      body.innerHTML = '<div class="lg-msg">还没有更新记录。</div>';
      return;
    }
    body.innerHTML = entries.map(function (e) {
      var items = (e.items || []).map(function (it) { return "<li>" + esc(it) + "</li>"; }).join("");
      return '<section class="lg-entry">' +
        '<div class="lg-date">' + esc(e.date || "") + '</div>' +
        (e.title ? '<div class="lg-title">' + esc(e.title) + "</div>" : "") +
        (items ? '<ul class="lg-items">' + items + "</ul>" : "") +
        "</section>";
    }).join("");
  }

  function open() {
    var wrap = document.getElementById("logWrap");
    if (!wrap || !wrap.hidden) return;
    wrap.hidden = false;
    var body = document.getElementById("logBody");
    if (data) { render(); }
    else if (body) {
      body.innerHTML = '<div class="lg-msg">载入中…</div>';
      load().then(render).catch(function (e) {
        body.innerHTML = '<div class="lg-msg">更新日志读取失败：' + esc((e && e.message) || "网络错误") + "</div>";
      });
    }
    var close = document.getElementById("logClose");
    if (close) close.focus();
  }

  function close() {
    var wrap = document.getElementById("logWrap");
    if (wrap) wrap.hidden = true;
  }

  function boot() {
    var btn = document.getElementById("btnLog");
    if (btn) btn.addEventListener("click", open);
    var wrap = document.getElementById("logWrap");
    var closeBtn = document.getElementById("logClose");
    if (closeBtn) closeBtn.addEventListener("click", close);
    if (wrap) wrap.addEventListener("click", function (e) { if (e.target === wrap) close(); });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && wrap && !wrap.hidden) close();
    });
    load().catch(function () {});
  }

  APP.log = { open: open, close: close, load: load };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})(window.APP = window.APP || {});
