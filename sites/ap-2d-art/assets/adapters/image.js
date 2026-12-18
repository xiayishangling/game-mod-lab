import { esc } from "../util.js";

export async function mount(host, item, context = {}) {
  const { signal, controls, stageFoot, panelMeta } = context;
  const source = item.source || {};
  const width = Number(source.width) || 0;
  const height = Number(source.height) || 0;

  host.replaceChildren();
  const image = new Image();
  image.className = "viewer-image";
  image.alt = item.alt || item.title;
  image.decoding = "async";
  image.tabIndex = 0;
  image.setAttribute("role", "button");
  image.setAttribute("aria-label", "全屏查看：" + (item.alt || item.title));
  image.title = "点击或按回车全屏查看";
  image.src = source.src;
  host.append(image);

  if (controls) {
    controls.innerHTML = `
      <div class="panel-section">
        <div class="panel-label"><span>ARTWORK</span><span>ORIGINAL</span></div>
        <div class="image-info">
          <strong>${esc(item.title)}</strong>
          <small>${width ? width + " × " + height : "STATIC IMAGE"} / PNG</small>
          <span>原始文件直出查看，不裁切、不重采样。</span>
        </div>
        <button type="button" class="image-fullscreen-button" data-action="open-fullscreen" aria-label="全屏查看：${esc(item.title)}">
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5"/></svg>
          <span>全屏查看</span>
        </button>
        <a class="primary-action" href="${esc(source.src)}" download>下载原图</a>
        <div class="panel-note">静态图没有隐藏图层；原图下载保留原始分辨率。</div>
      </div>`;
  }

  if (panelMeta) {
    panelMeta.innerHTML = `IMAGE<br>${width ? width + " × " + height : "STATIC"}`;
  }

  if (stageFoot) {
    stageFoot.replaceChildren();
    const values = [width ? width + " × " + height : "IMAGE", "PNG", "ORIGINAL"];
    for (const value of values) {
      const node = document.createElement("span");
      node.textContent = value;
      stageFoot.append(node);
    }
  }

  const abort = () => image.remove();
  signal?.addEventListener("abort", abort, { once: true });

  try {
    await image.decode();
  } catch (error) {
    image.remove();
    if (signal?.aborted) throw new DOMException("Viewer disposed", "AbortError");
    throw error;
  }

  if (signal?.aborted) {
    image.remove();
    throw new DOMException("Viewer disposed", "AbortError");
  }

  return {
    getCapabilities() {
      return { kind: "image", downloadOriginal: true, layers: false, export: ["png"], sequence: true, fullscreen: true, zoom: true };
    },
    resize() {},
    resetView() {},
    dispose() {
      signal?.removeEventListener("abort", abort);
      image.remove();
      controls?.replaceChildren();
    },
  };
}
