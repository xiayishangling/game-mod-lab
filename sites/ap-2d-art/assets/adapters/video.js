import { esc } from "../util.js";

export async function mount(host, item, context = {}) {
  const { signal, controls, stageFoot, panelMeta } = context;
  const info = item.video || {};
  const source = item.source || {};
  const src = info.src || "";
  const width = Number(info.width) || 1600;
  const height = Number(info.height) || 902;
  const fps = Number(info.fps) || 60;
  if (!src) throw new Error("条目缺少视频地址：" + item.id);

  host.replaceChildren();
  const video = document.createElement("video");
  video.className = "viewer-video";
  video.controls = true;
  video.muted = true;
  video.loop = true;
  video.playsInline = true;
  video.preload = "metadata";
  video.poster = item.cover || "";
  video.src = src;
  video.setAttribute("playsinline", "");
  video.setAttribute("aria-label", "播放：" + (item.alt || item.title));
  video.title = "点击播放";
  let autoplayRequested = false;
  try {
    if (sessionStorage.getItem("ap-lingzi-autoplay") === item.id) {
      sessionStorage.removeItem("ap-lingzi-autoplay");
      autoplayRequested = true;
    }
  } catch {}
  if (autoplayRequested) video.autoplay = true;
  host.append(video);
  if (autoplayRequested) video.play().catch(() => { video.autoplay = false; });

  if (controls) {
    controls.innerHTML = `
      <div class="panel-section">
        <div class="panel-label"><span>MOTION</span><span>${esc(String(item.engine || "video").toUpperCase())}</span></div>
        <div class="image-info">
          <strong>${esc(item.title)}</strong>
          <small>${width} × ${height} / ${fps} FPS / MP4</small>
          <span>本批已验收循环视频；列表不自动播放，点击播放。</span>
        </div>
        <button type="button" class="image-fullscreen-button" data-action="open-fullscreen" aria-label="全屏查看：${esc(item.title)}">
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5"/></svg>
          <span>全屏查看</span>
        </button>
        <div class="download-actions">
          <a class="primary-action" href="${esc(src)}" download>下载 MP4</a>
          <a class="secondary-action" href="${esc(source.src)}" download>下载 PNG</a>
        </div>
        <div class="panel-note">MP4 无音轨；原 PNG 为同场景完整画面。</div>
      </div>`;
  }

  if (panelMeta) {
    panelMeta.innerHTML = "VIDEO<br>" + width + " × " + height;
  }

  if (stageFoot) {
    stageFoot.replaceChildren();
    const values = [width + " × " + height, "MP4", fps + " FPS", "LOOP"];
    for (const value of values) {
      const node = document.createElement("span");
      node.textContent = value;
      stageFoot.append(node);
    }
  }

  const abort = () => {
    try { video.pause(); } catch {}
    video.remove();
  };
  signal?.addEventListener("abort", abort, { once: true });

  return {
    getCapabilities() {
      return { kind: "video", downloadOriginal: true, layers: false, export: ["png", "mp4"], sequence: true, fullscreen: true, zoom: false };
    },
    resize() {},
    resetView() {},
    dispose() {
      signal?.removeEventListener("abort", abort);
      try { video.pause(); } catch {}
      video.remove();
      controls?.replaceChildren();
    },
  };
}
