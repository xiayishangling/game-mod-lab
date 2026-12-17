(() => {
  const button = document.getElementById("fullscreen-toggle");
  if (!button) return;

  const root = document.documentElement;
  const enabled = document.fullscreenEnabled || document.webkitFullscreenEnabled;
  const request = root.requestFullscreen || root.webkitRequestFullscreen;
  const exit = document.exitFullscreen || document.webkitExitFullscreen;
  const fullscreenElement = () => document.fullscreenElement || document.webkitFullscreenElement;

  if (!enabled || !request || !exit) {
    button.hidden = true;
    return;
  }

  const sync = () => {
    const active = fullscreenElement() === root;
    button.classList.toggle("is-fullscreen", active);
    button.setAttribute("aria-pressed", String(active));
    button.setAttribute("aria-label", active ? "退出全屏" : "进入全屏");
    button.title = active ? "退出全屏" : "全屏";
  };

  button.addEventListener("click", () => {
    if (fullscreenElement()) {
      const result = exit.call(document);
      if (result && result.catch) result.catch(() => {});
      return;
    }

    const result = request.call(root);
    if (result && result.catch) result.catch(() => {});
  });

  document.addEventListener("fullscreenchange", sync);
  document.addEventListener("webkitfullscreenchange", sync);
  sync();
})();