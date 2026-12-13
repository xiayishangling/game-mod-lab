/* hud.js —— 调试出口，只在 ?dbg=1/2/3 时干活 */
(function (APP) {
  "use strict";
  var q = new URLSearchParams(location.search);
  var dbg = q.get("dbg");
  var box = null, raf = 0, last = performance.now(), frames = 0, fps = 0;

  function init() {
    if (!dbg) return;
    box = document.createElement("div");
    box.id = "hud";
    document.body.appendChild(box);
    if (dbg === "1") {
      var s = document.createElement("style");
      s.textContent = "#shSlot{outline:2px solid #ff2d55}";
      document.head.appendChild(s);
    }
    if (dbg === "2") {
      var b = document.createElement("div");
      b.id = "blackprobe";
      b.style.cssText = "position:absolute;inset:0;background:#000;z-index:-1";
      document.getElementById("shSlot").appendChild(b);
    }
    loop();
  }

  function loop() {
    frames++;
    var now = performance.now();
    if (now - last >= 1000) { fps = frames; frames = 0; last = now; }
    raf = requestAnimationFrame(loop);
    if (now - last0 > 220) { last0 = now; tick(); }
  }
  var last0 = 0;

  function tick() {
    if (!box) return;
    var d = document.documentElement.dataset;
    box.textContent = [
      "dbg=" + dbg + "   fps≈" + fps,
      "槽位 " + (d.slotRect || "-") + "   素材 " + (d.slotSrc || "-"),
      "覆盖判定 " + (d.slotDev || "-") + " px（≤2 为过）",
      "heap " + (performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) + " MB" : "-")
    ].join("\n");
  }

  APP.hud = { init: init, tick: function () { last0 = 0; } };
})(window.APP = window.APP || {});
