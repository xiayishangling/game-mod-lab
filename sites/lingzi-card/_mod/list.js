/* list.js —— 底部缩略条：节点复用、懒加载、保游标 */
(function (APP) {
  "use strict";
  var S = APP.state, box = null, io = null;
  var THUMB_V = "20261219a";     /* 缩略图版本：重出缩略图就改这里，破浏览器缓存 */

  function buildStrip() {
    box = document.getElementById("strip");
    io = new IntersectionObserver(function (rows) {
      rows.forEach(function (r) {
        if (!r.isIntersecting) return;
        var img = r.target.querySelector("img");
        if (img && img.dataset.src) { img.src = img.dataset.src; delete img.dataset.src; }
        io.unobserve(r.target);
      });
    }, { root: box, rootMargin: "300px" });
  }

  /* 节点复用：数量不足才补建，多余的隐藏不删；只在换卡（id 变）时换图。
     避免搜索每敲一个字就重建 76 个 DOM 与 76 个观察目标 */
  function paint() {
    if (!box) buildStrip();
    var n = S.shown.length;
    while (box.children.length < n) {
      var b = document.createElement("button");
      b.className = "th";
      var img = document.createElement("img");
      img.alt = ""; img.loading = "lazy"; img.decoding = "async";
      b.appendChild(img);
      box.appendChild(b);
    }
    Array.prototype.forEach.call(box.children, function (c, i) {
      if (i >= n) {
        if (!c.hidden) { c.hidden = true; io.unobserve(c); }
        return;
      }
      var card = S.shown[i];
      var wasHidden = c.hidden;
      if (wasHidden) c.hidden = false;
      c.dataset.idx = i;
      c.title = card.id + " " + ((card.characters && card.characters.length) ? card.characters.join(" / ") + " · " : "") + card.name + " · " + card.stars + " 档";
      if (c.dataset.id !== card.id) {
        c.dataset.id = card.id;
        var im = c.firstChild;
        im.alt = card.name;
        im.removeAttribute("src");
        im.dataset.src = card.thumb + "?v=" + THUMB_V;
        io.observe(c);
      } else if (wasHidden) {
        io.observe(c);                             /* 从隐藏恢复：重新纳入观察，否则图永远不加载 */
      }
    });
    mark();
  }

  function mark() {
    if (!box) return;
    Array.prototype.forEach.call(box.children, function (node, i) {
      node.classList.toggle("on", i === S.idx);
    });
    var cur = box.children[S.idx];
    if (cur && !cur.hidden) cur.scrollIntoView({ block: "nearest", inline: "center" });
  }

  APP.list = { paint: paint, mark: mark };
})(window.APP = window.APP || {});
