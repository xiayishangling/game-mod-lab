(() => {
  const hint = document.getElementById("interaction-hint");
  if (!hint) return;

  const mobile = window.matchMedia("(max-width: 900px) and (orientation: portrait), (orientation: landscape) and (max-height: 500px)").matches;
  const KEY = mobile ? "sp.interaction-hint.mobile.v1" : "sp.interaction-hint.v1";
  let seen = false;

  if (mobile) {
    const spans = hint.querySelectorAll("span");
    if (spans[0]) spans[0].textContent = "点节点或左右滑 · 换命座";
    if (spans[1]) spans[1].textContent = "点右上「角色」看全册 · 双指缩放";
  }

  try {
    seen = window.localStorage.getItem(KEY) === "1";
  } catch {}

  if (seen) return;

  window.setTimeout(() => {
    hint.hidden = false;
    window.requestAnimationFrame(() => hint.classList.add("is-visible"));

    try {
      window.localStorage.setItem(KEY, "1");
    } catch {}

    window.setTimeout(() => {
      hint.classList.remove("is-visible");
      window.setTimeout(() => { hint.hidden = true; }, 850);
    }, 6000);
  }, 650);
})();