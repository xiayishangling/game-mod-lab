import { esc } from "../util.js";

let runtimePromise = null;
let mediabunnyPromise = null;
let zipPromise = null;
let gifPromise = null;

const EXPORT_BASE_WIDTH = 720;
const EXPORT_BASE_HEIGHT = 520;
const EXPORT_FPS = 30;
const GIF_FPS = 20;

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const existing = [...document.scripts].find((script) => script.src === src);
    if (existing) {
      if (window.PIXI && window.spine) return resolve();
      existing.addEventListener("load", resolve, { once: true });
      existing.addEventListener("error", () => reject(new Error("无法载入运行时：" + src)), { once: true });
      return;
    }

    const script = document.createElement("script");
    script.src = src;
    script.async = false;
    script.dataset.vendor = "spine";
    script.onload = resolve;
    script.onerror = () => {
      script.remove();
      reject(new Error("无法载入运行时：" + src));
    };
    document.head.append(script);
  });
}

async function loadRuntime() {
  if (runtimePromise) return runtimePromise;
  runtimePromise = (async () => {
    if (!window.PIXI) await loadScript(new URL("../vendor/pixi.min.js", import.meta.url).href);
    if (!window.spine) await loadScript(new URL("../vendor/spine-pixi-v7.min.js", import.meta.url).href);
    if (!window.PIXI || !window.spine) throw new Error("PIXI 或 Spine 运行时未就绪。");

    if (window.PIXI.extensions?.add && window.spine.DarkTintRenderer) {
      try {
        window.PIXI.extensions.add(window.spine.DarkTintRenderer);
      } catch {
        // Already registered.
      }
    }

    return { PIXI: window.PIXI, spine: window.spine };
  })();
  runtimePromise.catch(() => {
    runtimePromise = null;
  });
  return runtimePromise;
}

async function loadMediaBunny() {
  if (!mediabunnyPromise) {
    mediabunnyPromise = import(new URL("../vendor/mediabunny.min.mjs", import.meta.url).href);
    mediabunnyPromise.catch(() => {
      mediabunnyPromise = null;
    });
  }
  return mediabunnyPromise;
}

async function loadZip() {
  if (!zipPromise) {
    zipPromise = import(new URL("../vendor/zip.min.js", import.meta.url).href);
    zipPromise.catch(() => {
      zipPromise = null;
    });
  }
  return zipPromise;
}

async function loadGifenc() {
  if (!gifPromise) {
    gifPromise = import(new URL("../vendor/gifenc.esm.js", import.meta.url).href);
    gifPromise.catch(() => {
      gifPromise = null;
    });
  }
  return gifPromise;
}

function videoSettings(width, height, fps, mp4) {
  const bitrate = Math.min(80000000, Math.max(10000000, Math.round(width * height * fps * 0.08)));
  if (!mp4) return { bitrate, fullCodecString: undefined };

  const blocks = Math.ceil(width / 16) * Math.ceil(height / 16);
  const levels = [
    { level: "28", frame: 8192, second: 245760, bitrate: 25000000 },
    { level: "2a", frame: 8704, second: 522240, bitrate: 62500000 },
    { level: "32", frame: 22080, second: 589824, bitrate: 168750000 },
    { level: "33", frame: 36864, second: 983040, bitrate: 300000000 },
    { level: "34", frame: 36864, second: 2073600, bitrate: 300000000 },
    { level: "3c", frame: 139264, second: 4177920, bitrate: 300000000 },
  ];
  const selected = levels.find((item) => blocks <= item.frame && blocks * fps <= item.second && bitrate <= item.bitrate);
  if (width < 48 || height < 48 || width > 4096 || height > 4096 || !selected) {
    throw new Error("画面尺寸或帧率超过 MP4 支持范围；请改用 WebM、缩小画面或帧 ZIP。");
  }
  return { bitrate, fullCodecString: "avc1.6400" + selected.level };
}

export async function mount(host, item, context = {}) {
  const controls = context.controls || null;
  const externalSignal = context.signal || null;
  const abort = new AbortController();
  const source = item.source || {};
  let disposed = false;
  let mounted = false;
  let app = null;
  let atlas = null;
  let spineObj = null;
  let tick = null;
  let observer = null;
  let runtime = null;
  const textures = [];

  function cleanup() {
    if (disposed) return;
    disposed = true;
    abort.abort();
    externalSignal?.removeEventListener("abort", onExternalAbort);
    observer?.disconnect();
    if (app) {
      if (tick) app.ticker.remove(tick);
      app.destroy(true, { children: true, texture: false, baseTexture: false });
    }
    if (atlas?.dispose) atlas.dispose();
    for (const texture of textures) {
      if (!texture.destroyed) texture.destroy();
    }
    host.replaceChildren();
    controls?.replaceChildren();
  }

  function onExternalAbort() {
    abort.abort();
    if (mounted) cleanup();
  }

  if (externalSignal) {
    if (externalSignal.aborted) abort.abort();
    else externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }

  function assertActive() {
    if (disposed || abort.signal.aborted) throw new DOMException("Viewer disposed", "AbortError");
  }

  try {
    if (!source.skel || !source.atlas) throw new Error("Q版条目缺少 Spine 数据或图集路径。");

    runtime = await loadRuntime();
    assertActive();
    const { PIXI, spine } = runtime;
    const skelUrl = new URL(source.skel, document.baseURI).href;
    const atlasUrl = new URL(source.atlas, document.baseURI).href;
    const [skelResponse, atlasResponse] = await Promise.all([
      fetch(skelUrl, { signal: abort.signal }),
      fetch(atlasUrl, { signal: abort.signal }),
    ]);
    assertActive();
    if (!skelResponse.ok) throw new Error("无法读取 Spine 数据（HTTP " + skelResponse.status + "）。");
    if (!atlasResponse.ok) throw new Error("无法读取 Spine 图集（HTTP " + atlasResponse.status + "）。");

    const [skelBuffer, atlasText] = await Promise.all([
      skelResponse.arrayBuffer(),
      atlasResponse.text(),
    ]);
    assertActive();

    atlas = new spine.TextureAtlas(atlasText);
    for (const page of atlas.pages) {
      const pageUrl = new URL(page.name, atlasUrl).href;
      const image = new Image();
      image.decoding = "async";
      image.src = pageUrl;
      if (image.decode) await image.decode();
      assertActive();

      const texture = new PIXI.BaseTexture(image, {
        alphaMode: page.pma ? PIXI.ALPHA_MODES.PMA : PIXI.ALPHA_MODES.UNPACK,
      });
      textures.push(texture);

      const spineTexture = spine.SpineTexture.from(texture);
      const uvSize = new Image(Math.max(1, Math.round(page.width)), Math.max(1, Math.round(page.height)));
      spineTexture.getImage = () => uvSize;
      page.setTexture(spineTexture);
    }

    const attachmentLoader = new spine.AtlasAttachmentLoader(atlas);
    const binary = new spine.SkeletonBinary(attachmentLoader);
    const data = binary.readSkeletonData(new Uint8Array(skelBuffer));
    if (!/^4\.2\./.test(data.version || "")) throw new Error("Spine 版本不支持：" + (data.version || "unknown"));
    if (!data.animations?.length) throw new Error("Spine 数据没有动画。");

    const available = new Map(data.animations.map((animation) => [animation.name, animation]));
    let animationNames = Array.isArray(source.animations) && source.animations.length > 0
      ? source.animations.slice()
      : [...available.keys()];
    animationNames = animationNames.filter((name) => name !== "HL_FadeIN" && available.has(name));
    if (animationNames.length === 0) throw new Error("Spine 数据没有可用动画。");

    let selected = typeof source.defaultAnimation === "string" && animationNames.includes(source.defaultAnimation)
      ? source.defaultAnimation
      : animationNames[0];
    const layers = data.slots.filter((slot) => slot.attachmentName).map((slot) => slot.name);
    const hiddenSlots = new Set();

    class LayeredSpine extends spine.Spine {
      constructor(skeletonData, options) {
        super(skeletonData, options);
        this.hiddenSlots = new Set();
        this.layerMeshes = new Map();
      }

      getMeshForSlot(slot) {
        const mesh = super.getMeshForSlot(slot);
        this.layerMeshes.set(slot.data.name, mesh);
        return mesh;
      }

      updateTransform() {
        for (const mesh of this.layerMeshes.values()) mesh.renderable = true;
        super.updateTransform();
        for (const [name, mesh] of this.layerMeshes) mesh.renderable = !this.hiddenSlots.has(name);
      }

      destroy(...args) {
        this.layerMeshes.clear();
        this.hiddenSlots.clear();
        super.destroy(...args);
      }
    }

    const stageWrap = document.createElement("div");
    stageWrap.className = "spine-stage";
    host.replaceChildren(stageWrap);

    const initialWidth = Math.max(1, Math.round(stageWrap.clientWidth) || 720);
    const initialHeight = Math.max(1, Math.round(stageWrap.clientHeight) || 560);
    app = new PIXI.Application({
      width: initialWidth,
      height: initialHeight,
      backgroundAlpha: 0,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      preserveDrawingBuffer: true,
      autoStart: true,
      sharedTicker: false,
    });
    app.view.setAttribute("role", "img");
    app.view.setAttribute("aria-label", item.title + " Spine 动画预览");
    stageWrap.append(app.view);

    spineObj = new LayeredSpine(data, { autoUpdate: false });
    spineObj.hiddenSlots = hiddenSlots;
    if (data.findSkin("default")) spineObj.skeleton.setSkinByName("default");
    spineObj.skeleton.setToSetupPose();
    spineObj.state.data.defaultMix = 0.12;
    app.stage.addChild(spineObj);

    const baseBounds = {
      x: Number.isFinite(data.x) ? data.x : 0,
      y: Number.isFinite(data.y) ? -data.y - data.height : -data.height,
      width: data.width,
      height: data.height,
    };
    if (!(baseBounds.width > 0 && baseBounds.height > 0)) throw new Error("Spine 数据没有有效画布范围。");

    function fit() {
      if (!app || !spineObj) return;
      const width = app.screen.width;
      const height = app.screen.height;
      if (width < 2 || height < 2) return;
      const scale = Math.min(width / baseBounds.width, height / baseBounds.height) * 0.82;
      spineObj.scale.set(scale);
      spineObj.position.set(
        width / 2 - (baseBounds.x + baseBounds.width / 2) * scale,
        height / 2 - (baseBounds.y + baseBounds.height / 2) * scale,
      );
      app.renderer.render(app.stage);
    }

    let playing = true;
    let exporting = false;

    function playAnimation(name) {
      selected = name;
      spineObj.state.clearTracks();
      spineObj.skeleton.setToSetupPose();
      spineObj.skeleton.physicsConstraints?.forEach((constraint) => constraint.reset());
      spineObj.state.setAnimation(0, name, true);
      spineObj.update(0);
      app.renderer.render(app.stage);
    }

    fit();
    playAnimation(selected);

    tick = () => {
      if (disposed || exporting || !playing) return;
      const delta = Math.min(app.ticker.deltaMS / 1000, 0.05);
      spineObj.update(delta);
    };
    app.ticker.add(tick);

    observer = new ResizeObserver(() => {
      if (disposed) return;
      const width = stageWrap.clientWidth;
      const height = stageWrap.clientHeight;
      if (width < 2 || height < 2) return;
      if (app.screen.width !== width || app.screen.height !== height) {
        app.renderer.resize(Math.round(width), Math.round(height));
        fit();
      }
    });
    observer.observe(stageWrap);

    const controlsRoot = controls || document.createElement("div");
    const panelMeta = context.panelMeta || null;
    const stageFoot = context.stageFoot || null;
    const shortLayerName = (name) => name.startsWith("tex_mallshop_diamond_")
      ? name.slice("tex_mallshop_diamond_".length)
      : name;

    const animationHtml = animationNames.map((name) => `
      <button type="button" class="anim${name === selected ? " is-active" : ""}" data-animation="${esc(name)}" aria-pressed="${name === selected}">${esc(name)}</button>`
    ).join("");

    const layerHtml = layers.map((name, index) => `
      <button type="button" class="layer-row" data-layer="${esc(name)}" aria-label="切换图层 ${esc(name)}" aria-pressed="true">
        <span class="layer-eye"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#icon-eye"></use></svg></span>
        <span class="layer-name" title="${esc(name)}">${esc(shortLayerName(name))}</span>
        <span class="layer-index">${String(index + 1).padStart(2, "0")}</span>
      </button>`
    ).join("");

    controlsRoot.innerHTML = `
      <div class="panel-section">
        <div class="panel-label"><span>ANIMATION</span><span data-role="duration">${(data.findAnimation(selected)?.duration || 0).toFixed(1)} s</span></div>
        <div class="anim-row">${animationHtml}</div>
        <div class="mini-actions">
          <button type="button" class="mini-action" data-action="toggle-play">暂停</button>
          <button type="button" class="mini-action" data-action="reset-view">重置视角</button>
        </div>
      </div>
      <div class="panel-section">
        <div class="panel-label"><span>LAYERS</span><span>${layers.length} / ${data.slots.length} · <button type="button" class="mini-link" data-action="show-all">全部显示</button></span></div>
        <div class="layer-list">${layerHtml}</div>
      </div>
      <div class="panel-section">
        <div class="panel-label"><span>EXPORT</span><span>720×520 / 2×</span></div>
        <div class="export-row">
          <button type="button" class="format is-active" data-format="png" aria-pressed="true">PNG</button>
          <button type="button" class="format" data-format="gif" aria-pressed="false">GIF</button>
          <button type="button" class="format" data-format="webm" aria-pressed="false">WebM</button>
          <button type="button" class="format" data-format="mp4" aria-pressed="false">MP4</button>
          <button type="button" class="format" data-format="zip" aria-pressed="false">帧 ZIP</button>
        </div>
        <div class="export-scale" role="group" aria-label="导出倍率">
          <button type="button" class="scale is-active" data-scale="1" aria-pressed="true">1× 720×520</button>
          <button type="button" class="scale" data-scale="2" aria-pressed="false">2× 1440×1040</button>
        </div>
        <button type="button" class="primary-action" data-action="export">导出当前视图</button>
        <div class="panel-status" data-role="status" role="status" aria-live="polite"></div>
        <div class="panel-note">PNG/WebM 透明；MP4/GIF 黑底；GIF 20 fps；帧 ZIP 30 fps；每次只导出当前一套 / 一个动画。<br>导出反映当前图层与动画。</div>
      </div>`;

    const statusEl = controlsRoot.querySelector('[data-role="status"]');
    const exportButton = controlsRoot.querySelector('[data-action="export"]');
    const formatButtons = [...controlsRoot.querySelectorAll("[data-format]")];
    const scaleButtons = [...controlsRoot.querySelectorAll("[data-scale]")];
    const animButtons = [...controlsRoot.querySelectorAll("[data-animation]")];
    const playButton = controlsRoot.querySelector('[data-action="toggle-play"]');
    const resetButton = controlsRoot.querySelector('[data-action="reset-view"]');
    const showAllButton = controlsRoot.querySelector('[data-action="show-all"]');
    const layerList = controlsRoot.querySelector(".layer-list");
    const layerButtons = [...controlsRoot.querySelectorAll("[data-layer]")];
    const durationLabel = controlsRoot.querySelector('[data-role="duration"]');
    const layerButtonMap = new Map(layerButtons.map((button) => [button.dataset.layer, button]));
    let selectedFormat = "png";
    let exportScale = 1;

    function updatePlayButton() {
      if (!playButton) return;
      playButton.textContent = playing ? "暂停" : "继续";
      playButton.setAttribute("aria-pressed", playing ? "false" : "true");
    }

    function updateChrome() {
      const duration = data.findAnimation(selected)?.duration || 0;
      if (durationLabel) durationLabel.textContent = duration.toFixed(1) + " s";
      animButtons.forEach((button) => {
        const active = button.dataset.animation === selected;
        button.classList.toggle("is-active", active);
        button.setAttribute("aria-pressed", active ? "true" : "false");
      });
      if (panelMeta) {
        panelMeta.innerHTML = "SPINE " + esc(data.version) + "<br>" + layers.length + " / " + data.slots.length + " LAYERS";
      }
      if (stageFoot) {
        stageFoot.replaceChildren();
        for (const text of [selected + " · " + duration.toFixed(1) + " s", layers.length + " LAYERS", "SHARED ATLAS"]) {
          const span = document.createElement("span");
          span.textContent = text;
          stageFoot.append(span);
        }
      }
    }

    function updateLayerUI() {
      for (const [name, button] of layerButtonMap) {
        const hidden = hiddenSlots.has(name);
        button.classList.toggle("is-hidden", hidden);
        button.setAttribute("aria-pressed", hidden ? "false" : "true");
      }
    }

    function setLayerVisible(name, visible) {
      if (visible) hiddenSlots.delete(name);
      else hiddenSlots.add(name);
      updateLayerUI();
      app.renderer.render(app.stage);
    }

    function setStatus(text, kind = "") {
      if (!statusEl) return;
      statusEl.className = "panel-status" + (kind ? " " + kind : "");
      statusEl.textContent = text;
    }

    function setBusy(busy) {
      for (const button of controlsRoot.querySelectorAll("button")) button.disabled = busy;
    }

    function exportDimensions() {
      return {
        width: EXPORT_BASE_WIDTH * exportScale,
        height: EXPORT_BASE_HEIGHT * exportScale,
      };
    }

    function prepareExportStage() {
      const { width, height } = exportDimensions();
      if (app.screen.width !== width || app.screen.height !== height) {
        app.renderer.resize(width, height);
      }
      fit();
    }

    function restoreStage() {
      if (!app || disposed) return;
      const width = Math.max(2, Math.round(stageWrap.clientWidth));
      const height = Math.max(2, Math.round(stageWrap.clientHeight));
      if (app.screen.width !== width || app.screen.height !== height) {
        app.renderer.resize(width, height);
      }
      fit();
    }

    function setAnimation(name) {
      if (!animationNames.includes(name)) return;
      playAnimation(name);
      updateChrome();
    }

    function setPlaying(next) {
      playing = Boolean(next);
      updatePlayButton();
    }

    animButtons.forEach((button) => {
      button.addEventListener("click", () => setAnimation(button.dataset.animation));
    });
    playButton?.addEventListener("click", () => setPlaying(!playing));
    resetButton?.addEventListener("click", () => fit());
    showAllButton?.addEventListener("click", () => {
      hiddenSlots.clear();
      updateLayerUI();
      app.renderer.render(app.stage);
    });
    layerList?.addEventListener("click", (event) => {
      const target = event.target instanceof Element
        ? event.target.closest("button[data-layer]")
        : null;
      if (!target) return;
      setLayerVisible(target.dataset.layer, hiddenSlots.has(target.dataset.layer));
    });
    formatButtons.forEach((button) => {
      button.addEventListener("click", () => {
        selectedFormat = button.dataset.format;
        formatButtons.forEach((entry) => {
          const active = entry === button;
          entry.classList.toggle("is-active", active);
          entry.setAttribute("aria-pressed", active ? "true" : "false");
        });
      });
    });
    scaleButtons.forEach((button) => {
      button.addEventListener("click", () => {
        exportScale = Number(button.dataset.scale) === 2 ? 2 : 1;
        scaleButtons.forEach((entry) => {
          const active = entry === button;
          entry.classList.toggle("is-active", active);
          entry.setAttribute("aria-pressed", active ? "true" : "false");
        });
      });
    });
    exportButton?.addEventListener("click", () => handleExport());

    updateChrome();
    updateLayerUI();
    updatePlayButton();

    const exportFps = EXPORT_FPS;

    function getDuration() {
      return data.findAnimation(selected)?.duration || 0;
    }

    function makeExportCanvas() {
      const { width, height } = exportDimensions();
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("浏览器无法创建导出画布。");
      return { canvas, ctx, width, height };
    }

    function drawExportFrame(canvas, ctx, opaque = false) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (opaque) {
        ctx.fillStyle = "#000";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.drawImage(app.view, 0, 0, canvas.width, canvas.height);
    }

    function renderAt(time) {
      abort.signal.throwIfAborted();
      spineObj.state.clearTracks();
      spineObj.skeleton.setToSetupPose();
      spineObj.skeleton.physicsConstraints?.forEach((constraint) => constraint.reset());
      const entry = spineObj.state.setAnimation(0, selected, true);
      entry.trackTime = time;
      spineObj.update(0);
      app.renderer.render(app.stage);
    }

    function blobFromCanvas(canvas, type) {
      return new Promise((resolve, reject) => {
        canvas.toBlob((blob) => {
          if (blob) resolve(blob);
          else reject(new Error("无法生成图片。"));
        }, type);
      });
    }

    function downloadBlob(blob, filename) {
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.rel = "noopener";
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    }

    function safeName(value) {
      const cleaned = String(value || "spine").replace(/[^a-z0-9._-]+/gi, "-").replace(/^-+|-+$/g, "");
      return cleaned || "spine";
    }

    async function exportPng() {
      app.renderer.render(app.stage);
      const { canvas, ctx } = makeExportCanvas();
      drawExportFrame(canvas, ctx, false);
      return blobFromCanvas(canvas, "image/png");
    }

    async function exportFrames() {
      const zipModule = await loadZip();
      const destination = new zipModule.BlobWriter("application/zip");
      const zip = new zipModule.ZipWriter(destination, {
        level: 0,
        bufferedWrite: false,
        useWebWorkers: false,
        signal: abort.signal,
      });
      const duration = getDuration();
      const frameCount = Math.max(1, Math.ceil(duration * exportFps - 1e-9));
      const { canvas, ctx, width, height } = makeExportCanvas();

      try {
        for (let frame = 0; frame < frameCount; frame++) {
          abort.signal.throwIfAborted();
          renderAt(frame / exportFps);
          drawExportFrame(canvas, ctx);
          const blob = await blobFromCanvas(canvas, "image/png");
          abort.signal.throwIfAborted();
          await zip.add(
            "frames/" + String(frame).padStart(6, "0") + ".png",
            new zipModule.BlobReader(blob),
          );
          setStatus("帧 " + (frame + 1) + " / " + frameCount, "is-busy");
          if (frame % 5 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
        }

        await zip.add("animation.json", new zipModule.TextReader(JSON.stringify({
          width,
          height,
          fps: exportFps,
          frames: frameCount,
          durationSeconds: duration,
          animation: selected,
          visibleLayers: layers.length - hiddenSlots.size,
          baseWidth: EXPORT_BASE_WIDTH,
          baseHeight: EXPORT_BASE_HEIGHT,
          exportScale,
        }, null, 2)));

        const result = await zip.close();
        return result;
      } catch (error) {
        await destination.writable.abort(error).catch(() => {});
        throw error;
      }
    }

    async function exportVideo(format) {
      if (!globalThis.isSecureContext) {
        throw new Error("视频导出需要 HTTPS 或 localhost；当前可改用 PNG 帧 ZIP。");
      }

      const media = await loadMediaBunny();
      const {
        Output,
        BufferTarget,
        Mp4OutputFormat,
        WebMOutputFormat,
        CanvasSource,
        Quality,
        canEncodeVideo,
      } = media;
      const { canvas, ctx, width, height } = makeExportCanvas();
      const settings = videoSettings(width, height, exportFps, format === "mp4");
      const quality = new Quality({ bitrate: settings.bitrate });
      const alpha = format === "webm" ? "keep" : "discard";
      const encoding = {
        quality,
        alpha,
        fullCodecString: settings.fullCodecString,
        latencyMode: "quality",
      };
      const candidates = format === "mp4" ? ["avc"] : ["vp9", "vp8"];
      let codec = null;

      for (const candidate of candidates) {
        if (await canEncodeVideo(candidate, {
          width,
          height,
          frameRate: exportFps,
          ...encoding,
        })) {
          codec = candidate;
          break;
        }
      }
      abort.signal.throwIfAborted();
      if (!codec) {
        throw new Error("当前浏览器不能编码所选格式与尺寸；请改用 WebM、缩小画面或帧 ZIP。");
      }

      const duration = getDuration();
      const frameCount = Math.max(1, Math.ceil(duration * exportFps - 1e-9));
      const target = new BufferTarget();
      const output = new Output({
        format: format === "mp4" ? new Mp4OutputFormat() : new WebMOutputFormat(),
        target,
      });
      const video = new CanvasSource(canvas, { codec, ...encoding });
      output.addVideoTrack(video, { frameRate: exportFps });

      const cancel = () => {
        void output.cancel().catch(() => {});
      };
      abort.signal.addEventListener("abort", cancel, { once: true });

      try {
        abort.signal.throwIfAborted();
        await output.start();

        for (let frame = 0; frame < frameCount; frame++) {
          abort.signal.throwIfAborted();
          renderAt(frame / exportFps);
          drawExportFrame(canvas, ctx, format === "mp4");
          await video.add(frame / exportFps, 1 / exportFps);
          setStatus("编码 " + (frame + 1) + " / " + frameCount, "is-busy");
          if (frame % 5 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
        }

        abort.signal.throwIfAborted();
        await output.finalize();
        abort.signal.throwIfAborted();
        if (!target.buffer) throw new Error("编码器没有产出视频数据。");

        return new Blob([target.buffer], {
          type: format === "mp4" ? "video/mp4" : "video/webm",
        });
      } finally {
        abort.signal.removeEventListener("abort", cancel);
        if (output.state !== "finalized" && output.state !== "canceled") {
          await output.cancel().catch(() => {});
        }
      }
    }

    function makePaletteMapper(palette) {
      const length = palette.length;
      const lut = new Uint8Array(65536);
      for (let code = 0; code < 65536; code++) {
        const r = ((code >> 11) & 31) * (255 / 31);
        const g = ((code >> 5) & 63) * (255 / 63);
        const b = (code & 31) * (255 / 31);
        let best = 0;
        let bestDistance = Infinity;
        for (let i = 0; i < length; i++) {
          const color = palette[i];
          const dr = r - color[0];
          const dg = g - color[1];
          const db = b - color[2];
          const distance = dr * dr + dg * dg + db * db;
          if (distance < bestDistance) {
            bestDistance = distance;
            best = i;
          }
        }
        lut[code] = best;
      }
      return (rgba) => {
        const indexed = new Uint8Array(rgba.length / 4);
        for (let i = 0, j = 0; i < rgba.length; i += 4, j++) {
          const code = ((rgba[i] & 0xf8) << 8) | ((rgba[i + 1] & 0xfc) << 3) | (rgba[i + 2] >> 3);
          indexed[j] = lut[code];
        }
        return indexed;
      };
    }

    async function exportGif() {
      const { GIFEncoder, quantize } = await loadGifenc();
      const duration = getDuration();
      const frameCount = Math.max(1, Math.ceil(duration * GIF_FPS - 1e-9));
      const { canvas, ctx, width, height } = makeExportCanvas();
      const gif = GIFEncoder({ initialCapacity: 1 << 20 });

      setStatus("GIF 调色板…", "is-busy");
      const cols = 4;
      const rows = 4;
      const tileW = Math.floor(width / cols);
      const tileH = Math.floor(height / rows);
      const sheet = document.createElement("canvas");
      sheet.width = tileW * cols;
      sheet.height = tileH * rows;
      const sheetCtx = sheet.getContext("2d");
      if (!sheetCtx) throw new Error("浏览器无法创建 GIF 调色板。");
      for (let sample = 0; sample < cols * rows; sample++) {
        abort.signal.throwIfAborted();
        renderAt((sample / (cols * rows)) * duration);
        drawExportFrame(canvas, ctx, true);
        sheetCtx.drawImage(
          canvas,
          0,
          0,
          width,
          height,
          (sample % cols) * tileW,
          Math.floor(sample / cols) * tileH,
          tileW,
          tileH
        );
      }
      const sampleData = sheetCtx.getImageData(0, 0, sheet.width, sheet.height).data;
      const palette = quantize(sampleData, 256, { format: "rgb565" });
      const mapPalette = makePaletteMapper(palette);

      for (let frame = 0; frame < frameCount; frame++) {
        abort.signal.throwIfAborted();
        renderAt(frame / GIF_FPS);
        drawExportFrame(canvas, ctx, true);
        const rgba = ctx.getImageData(0, 0, width, height).data;
        const indexed = mapPalette(rgba);
        gif.writeFrame(indexed, width, height, {
          palette: frame === 0 ? palette : undefined,
          delay: 1000 / GIF_FPS,
          repeat: 0,
        });
        setStatus("GIF " + (frame + 1) + " / " + frameCount, "is-busy");
        if (frame % 4 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
      }

      gif.finish();
      return new Blob([gif.bytes()], { type: "image/gif" });
    }

    async function handleExport() {
      if (exporting || disposed) return;
      const format = selectedFormat;
      const wasPlaying = playing;
      const baseName = safeName(item.id) + "-" + safeName(selected);
      exporting = true;
      setBusy(true);

      try {
        prepareExportStage();
        if (format === "png") {
          setStatus("生成 PNG…", "is-busy");
          const blob = await exportPng();
          downloadBlob(blob, baseName + ".png");
          setStatus("PNG 已生成。", "");
          return;
        }

        if (format === "gif") {
          setStatus(exportScale === 2 ? "准备 GIF（2×，体积会明显增大）…" : "准备 GIF…", "is-busy");
          const blob = await exportGif();
          downloadBlob(blob, baseName + ".gif");
          setStatus("GIF 已生成。", "");
          return;
        }

        setStatus(format === "zip" ? "准备帧 ZIP…" : "准备视频…", "is-busy");
        let blob;
        let filename;
        if (format === "zip") {
          blob = await exportFrames();
          filename = baseName + "-frames.zip";
        } else {
          blob = await exportVideo(format);
          filename = baseName + "." + format;
        }
        downloadBlob(blob, filename);
        setStatus("导出完成。", "");
      } catch (error) {
        if (!disposed) {
          console.error(error);
          setStatus(error instanceof Error ? error.message : "导出失败。", "is-error");
        }
      } finally {
        if (!disposed) {
          if (format !== "png") {
            playAnimation(selected);
            updateChrome();
            setPlaying(wasPlaying);
          }
          restoreStage();
          setBusy(false);
        }
        exporting = false;
      }
    }

    mounted = true;
    return {
      getCapabilities() {
        return {
          kind: "spine",
          animations: animationNames.slice(),
          animation: selected,
          layers: layers.length,
          export: ["png", "webm", "mp4", "zip", "gif"],
          spineVersion: data.version,
        };
      },
      resize: fit,
      resetView: fit,
      dispose: cleanup,
    };
  } catch (error) {
    cleanup();
    throw error;
  }
}






