import { createHero } from "./hero.js";
import { esc } from "./util.js";

const root = document.getElementById("app-root");
const nav = document.getElementById("site-nav");
const ambient = document.getElementById("ambient");
const dust = document.getElementById("dust");
const THEME_KEY = "ap-theme";
const themeToggle = document.querySelector('[data-action="toggle-theme"]');

function syncThemeToggle() {
  if (!themeToggle) return;
  const light = document.documentElement.dataset.theme === "light";
  themeToggle.setAttribute("aria-pressed", light ? "true" : "false");
  themeToggle.setAttribute("aria-label", light ? "切换到黑色主题" : "切换到纸白主题");
}

function setTheme(theme) {
  const next = theme === "light" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch {
    // The theme still works for this page if storage is unavailable.
  }
  syncThemeToggle();
}

if (themeToggle) {
  themeToggle.addEventListener("click", () => {
    setTheme(document.documentElement.dataset.theme === "light" ? "dark" : "light");
  });
}
syncThemeToggle();

let catalogPromise = null;
let currentCleanup = null;
let routeToken = 0;
const manifestCache = new Map();

function parseHash() {
  const raw = location.hash.replace(/^#/, "") || "/";
  const [pathPart, queryPart = ""] = raw.split("?", 2);
  const query = new URLSearchParams(queryPart);
  const parts = pathPart.split("/").filter(Boolean);

  if (parts.length === 0) return { name: "home" };

  try {
    if (parts[0] === "c" && parts.length === 2) {
      return {
        name: "category",
        categoryId: decodeURIComponent(parts[1]),
        roleId: query.get("role") || "",
        focusId: query.get("focus") || "",
      };
    }
    if (parts[0] === "i" && parts.length === 3) {
      return {
        name: "item",
        categoryId: decodeURIComponent(parts[1]),
        itemId: decodeURIComponent(parts[2]),
      };
    }
  } catch {
    return { name: "invalid" };
  }

  return { name: "invalid" };
}

function categoryHash(categoryId, roleId, focusId = "") {
  const query = [];
  if (roleId) query.push("role=" + encodeURIComponent(roleId));
  if (focusId) query.push("focus=" + encodeURIComponent(focusId));
  const base = "#/c/" + encodeURIComponent(categoryId);
  return query.length ? base + "?" + query.join("&") : base;
}

function replaceCategoryRole(categoryId, roleId) {
  const next = categoryHash(categoryId, roleId);
  if (location.hash === next) return;
  try {
    history.replaceState(history.state, "", next);
  } catch {
    // History state is a convenience; the category still renders without it.
  }
}

function replaceCategoryFocus(categoryId, roleId, focusId) {
  const next = categoryHash(categoryId, roleId, focusId);
  if (location.hash === next) return;
  try {
    history.replaceState(history.state, "", next);
  } catch {
    // History state is a convenience; the category still renders without it.
  }
}

function categoryScrollKey(categoryId, roleId) {
  return "azurpromilia:category-scroll:" + categoryId + "|" + roleId;
}

function saveCategoryScroll(categoryId, roleId) {
  try {
    sessionStorage.setItem(categoryScrollKey(categoryId, roleId), String(Math.max(0, window.scrollY || 0)));
  } catch {
    // Private/restricted storage just means no exact scroll restore.
  }
}

function readCategoryScroll(categoryId, roleId) {
  try {
    const raw = sessionStorage.getItem(categoryScrollKey(categoryId, roleId));
    if (raw === null) return null;
    const value = Number(raw);
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

function clearCurrent() {
  if (currentCleanup) {
    try {
      currentCleanup();
    } catch (error) {
      console.warn("cleanup failed", error);
    }
    currentCleanup = null;
  }

  if (ambient) {
    ambient.replaceChildren();
    ambient.removeAttribute("style");
  }
  if (dust) dust.replaceChildren();
  document.body.style.removeProperty("--viewer-ambient");
}

function showLoading() {
  document.body.className = "page-home";
  root.className = "page";
  root.innerHTML = '<div class="route-status">LOADING ARCHIVE...</div>';
}

function showRouteError(error) {
  const message = error instanceof Error ? error.message : String(error);
  document.body.className = "page-home";
  root.className = "page category-page";
  root.innerHTML = `
    <div class="route-error">
      <div class="eyebrow">ROUTE / UNAVAILABLE</div>
      <h1>无法打开这一页</h1>
      <p>${esc(message)}</p>
      <a class="primary-action" href="#/">返回总览</a>
    </div>`;
  document.title = "无法打开 — Azur Promilia 2D 美术档案";
  currentCleanup = null;
}

async function fetchJson(url) {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) {
    throw new Error("请求 " + url + " 失败（HTTP " + response.status + "）");
  }
  return response.json();
}

async function loadCatalog() {
  if (catalogPromise) return catalogPromise;

  catalogPromise = (async () => {
    if (location.protocol === "file:") {
      throw new Error("当前以 file:// 打开，浏览器不能读取 JSON 清单。请在站点目录运行 node serve.js，然后访问 http://127.0.0.1:8792/。");
    }

    const catalog = await fetchJson("data/catalog.json");
    if (catalog.schemaVersion !== 1 || !Array.isArray(catalog.categories)) {
      throw new Error("catalog 结构不支持：需要 schemaVersion 1 和 categories 数组。");
    }
    return catalog;
  })();

  catalogPromise.catch(() => {
    catalogPromise = null;
  });
  return catalogPromise;
}

async function loadManifest(category) {
  if (!category?.manifest) {
    throw new Error("分类缺少 manifest 路径：" + (category?.id || "unknown"));
  }

  if (!manifestCache.has(category.manifest)) {
    const promise = fetchJson(category.manifest).then((manifest) => {
      if (manifest.schemaVersion !== 1 || !Array.isArray(manifest.items)) {
        throw new Error("分类清单结构不支持：" + category.manifest);
      }
      return manifest;
    });
    manifestCache.set(category.manifest, promise);
    promise.catch(() => manifestCache.delete(category.manifest));
  }

  return manifestCache.get(category.manifest);
}

function renderNav(catalog, activeId) {
  if (!nav) return;
  nav.replaceChildren();

  const makeLink = (label, href, id, active) => {
    const link = document.createElement("a");
    link.className = "nav-item" + (active ? " is-active" : "");
    link.href = href;
    link.textContent = label;
    if (active) link.setAttribute("aria-current", "page");
    nav.append(link);
  };

  makeLink("总览", "#/", "home", activeId === "home");
  for (const category of catalog.categories) {
    makeLink(category.title, "#/c/" + encodeURIComponent(category.id), category.id, activeId === category.id);
  }
}

function countText(count) {
  return String(count).padStart(2, "0");
}

function sectionMeta(manifest) {
  const count = manifest.items?.length ?? 0;
  const unit = manifest.unit || "项";

  if (Array.isArray(manifest.collections) && manifest.collections.length > 0) {
    return count + " " + unit + " · " + manifest.collections.length + " " + (manifest.groupUnit || "组") + " · 按角色分组";
  }

  if (Array.isArray(manifest.views) && manifest.views.length > 0) {
    const counts = manifest.views.map((view) => view.title + " " + (manifest.items || []).filter((item) => item.kind === view.kind).length);
    return count + " " + unit + " · " + counts.join(" / ");
  }

  const first = manifest.items?.[0];
  if (manifest.items?.length && manifest.items.every((item) => item.kind === "spine")) {
    return count + " " + unit + " · Spine " + (first?.source?.version || "4.2");
  }

  return count + " " + unit + " · 不分组";
}

function buildFooter() {
  const footer = document.createElement("footer");
  footer.className = "site-footer";
  footer.innerHTML = '<span>AZUR PROMILIA / 2D ART ARCHIVE</span>' +
    '<span>V0.8 ACCEPTED · <a href="assets/vendor/THIRD_PARTY_NOTICES.md">THIRD-PARTY NOTICES</a></span>' +
    '<span class="site-credit site-footer-credit">素材版权归原作者 / 官方所有 · 本页仅整理展示，不作商用</span>';
  return footer;
}

function setupDust() {
  if (!dust) return;
  dust.replaceChildren();
  const count = window.innerWidth < 760 ? 24 : 32;
  for (let index = 0; index < count; index++) {
    const mote = document.createElement("i");
    mote.style.setProperty("--x", (Math.random() * 100).toFixed(2) + "%");
    mote.style.setProperty("--y", (Math.random() * 100).toFixed(2) + "%");
    mote.style.setProperty("--dur", (36 + Math.random() * 44).toFixed(1) + "s");
    mote.style.setProperty("--delay", (-Math.random() * 80).toFixed(1) + "s");
    mote.style.setProperty("--dx", (-28 + Math.random() * 56).toFixed(1) + "px");
    mote.style.setProperty("--size", (1.4 + Math.random() * 1.2).toFixed(2) + "px");
    dust.append(mote);
  }
}

function itemHref(categoryId, itemId) {
  return "#/i/" + encodeURIComponent(categoryId) + "/" + encodeURIComponent(itemId);
}

function mediaSequence(manifest, item) {
  if (item.kind !== "image" && item.kind !== "video") return null;
  const entries = (manifest.items || []).filter((entry) =>
    entry.kind === item.kind && (!item.collection || entry.collection === item.collection)
  );
  const index = entries.findIndex((entry) => entry.id === item.id);
  return index >= 0 ? { entries, index } : null;
}

let activeMediaFullscreen = null;

function openMediaFullscreen(sequence, options = {}) {
  if (!sequence || !Array.isArray(sequence.entries) || !sequence.entries.length) return;
  if (activeMediaFullscreen) activeMediaFullscreen.close({ sync: false, focus: false });
  const entries = sequence.entries;
  const categoryId = options.categoryId;
  const opener = options.opener || document.activeElement;
  const startIndex = Math.max(0, Math.min(entries.length - 1, Number(sequence.index) || 0));
  const isVideo = entries[0] && entries[0].kind === "video";
  const startScroll = window.scrollY || 0;
  const previousOverflow = document.body.style.overflow;
  const controller = new AbortController();
  const signal = controller.signal;
  let index = startIndex;
  let scale = 1;
  let tx = 0;
  let ty = 0;
  let videoPlaying = Boolean(options.videoPlaying) && isVideo;
  let closed = false;
  const pointers = new Map();
  let drag = null;
  let pinch = null;

  const overlay = document.createElement("div");
  overlay.className = isVideo ? "image-lightbox is-video" : "image-lightbox";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", isVideo ? "视频全屏查看" : "图片全屏查看");
  overlay.tabIndex = -1;
  overlay.innerHTML = [
    '<div class="image-lightbox-top">',
    '<div class="image-lightbox-heading"><span class="image-lightbox-kicker">FULLSCREEN VIEW</span><strong class="image-lightbox-title" data-lightbox-title></strong></div>',
    '<button type="button" class="image-lightbox-close" data-lightbox-close aria-label="关闭全屏查看" title="关闭（Esc）">×</button>',
    '</div>',
    '<div class="image-lightbox-stage" data-lightbox-stage>',
    '<img class="image-lightbox-image" data-lightbox-image alt="" draggable="false" decoding="async">',
    '<video class="image-lightbox-video" data-lightbox-video controls muted loop playsinline preload="metadata" hidden></video>',
    '</div>',
    '<div class="image-lightbox-bottom">',
    '<button type="button" class="image-lightbox-nav" data-lightbox-nav="prev" aria-label="上一张"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M14.5 5.5 8 12l6.5 6.5"/></svg><span>上一张</span></button>',
    '<div class="image-lightbox-center"><span class="image-lightbox-count" data-lightbox-count aria-live="polite"></span><span class="image-lightbox-zoom" data-lightbox-zoom>100%</span><button type="button" class="image-lightbox-reset" data-lightbox-reset>适应</button></div>',
    '<button type="button" class="image-lightbox-nav" data-lightbox-nav="next" aria-label="下一张"><span>下一张</span><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M9.5 5.5 16 12l-6.5 6.5"/></svg></button>',
    '</div>'
  ].join("");

  const stage = overlay.querySelector("[data-lightbox-stage]");
  const image = overlay.querySelector("[data-lightbox-image]");
  const video = overlay.querySelector("[data-lightbox-video]");
  const kicker = overlay.querySelector(".image-lightbox-kicker");
  if (isVideo) {
    image.hidden = true;
    video.hidden = false;
    if (kicker) kicker.textContent = "FULLSCREEN VIDEO";
  }
  const title = overlay.querySelector("[data-lightbox-title]");
  const count = overlay.querySelector("[data-lightbox-count]");
  const zoomLabel = overlay.querySelector("[data-lightbox-zoom]");
  const closeButton = overlay.querySelector("[data-lightbox-close]");
  const prevButton = overlay.querySelector('[data-lightbox-nav="prev"]');
  const nextButton = overlay.querySelector('[data-lightbox-nav="next"]');
  const resetButton = overlay.querySelector("[data-lightbox-reset]");
  const MAX_SCALE = 4;
  if (isVideo) {
    const prevSpan = prevButton.querySelector("span");
    const nextSpan = nextButton.querySelector("span");
    if (prevSpan) prevSpan.textContent = "上一个";
    if (nextSpan) nextSpan.textContent = "下一个";
    prevButton.setAttribute("aria-label", "上一个");
    nextButton.setAttribute("aria-label", "下一个");
  }

  document.body.append(overlay);
  document.body.style.overflow = "hidden";

  const sourceOf = (entry) => isVideo
    ? (entry.video && entry.video.src ? entry.video.src : "")
    : (entry.source && entry.source.src ? entry.source.src : entry.cover);

  function applyView() {
    image.style.transform = "translate3d(" + tx + "px," + ty + "px,0) scale(" + scale + ")";
    overlay.classList.toggle("is-zoomed", scale > 1.001);
    zoomLabel.textContent = Math.round(scale * 100) + "%";
  }

  function clampScale(next) {
    return Math.min(MAX_SCALE, Math.max(1, next));
  }

  function clampView() {
    const rect = stage.getBoundingClientRect();
    const baseWidth = image.offsetWidth;
    const baseHeight = image.offsetHeight;
    const maxX = Math.max(0, (baseWidth * scale - rect.width) / 2);
    const maxY = Math.max(0, (baseHeight * scale - rect.height) / 2);
    tx = Math.min(maxX, Math.max(-maxX, tx));
    ty = Math.min(maxY, Math.max(-maxY, ty));
  }

  function resetView() {
    if (isVideo) return;
    scale = 1;
    tx = 0;
    ty = 0;
    applyView();
  }

  function zoomAt(clientX, clientY, factor) {
    if (!Number.isFinite(factor) || factor <= 0) return;
    const rect = stage.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const qx = clientX - cx;
    const qy = clientY - cy;
    const nextScale = clampScale(scale * factor);
    if (nextScale === scale) return;
    tx = qx - (qx - tx) * (nextScale / scale);
    ty = qy - (qy - ty) * (nextScale / scale);
    scale = nextScale;
    clampView();
    applyView();
  }

  function setEntry(nextIndex, updateHistory = true) {
    index = Math.max(0, Math.min(entries.length - 1, nextIndex));
    const entry = entries[index];
    if (!entry) return;
    if (isVideo) {
      const shouldPlay = index === startIndex
        ? videoPlaying
        : Boolean(video && !video.paused && !video.ended);
      video.pause();
      video.src = sourceOf(entry);
      video.poster = entry.cover || "";
      video.setAttribute("aria-label", "播放：" + (entry.alt || entry.title || ""));
      video.load();
      if (shouldPlay) video.play().catch(() => {});
    } else {
      image.src = sourceOf(entry);
      image.alt = entry.alt || entry.title || "";
      resetView();
    }
    title.textContent = entry.title || "";
    count.textContent = String(index + 1).padStart(2, "0") + " / " + String(entries.length).padStart(2, "0");
    prevButton.disabled = index === 0;
    nextButton.disabled = index === entries.length - 1;
    if (updateHistory) history.replaceState(history.state, "", itemHref(categoryId, entry.id));
    if (document.activeElement instanceof HTMLButtonElement && document.activeElement.disabled) {
      (index === 0 ? nextButton : prevButton).focus();
    }
  }

  function go(direction) {
    const next = index + direction;
    if (next < 0 || next >= entries.length) return;
    setEntry(next);
  }

  function close(closeOptions = {}) {
    if (closed) return;
    closed = true;
    controller.abort();
    overlay.remove();
    document.body.style.overflow = previousOverflow;
    if (activeMediaFullscreen && activeMediaFullscreen.close === close) activeMediaFullscreen = null;
    const changed = index !== startIndex;
    const shouldSync = closeOptions.sync !== false && changed;
    if (closeOptions.focus === false) return;
    if (shouldSync) {
      route().then(() => {
        const current = document.querySelector(".viewer-image");
        if (current) current.focus({ preventScroll: true });
        window.scrollTo(0, startScroll);
      });
    } else if (opener && opener.focus) {
      opener.focus({ preventScroll: true });
    }
  }

  const zoomWheel = (event) => {
    if (isVideo) return;
    event.preventDefault();
    zoomAt(event.clientX, event.clientY, Math.exp(-event.deltaY * 0.0015));
  };
  stage.addEventListener("wheel", zoomWheel, { passive: false, signal });
  image.addEventListener("dblclick", resetView, { signal });
  image.addEventListener("load", resetView, { signal });
  closeButton.addEventListener("click", () => close(), { signal });
  prevButton.addEventListener("click", () => go(-1), { signal });
  nextButton.addEventListener("click", () => go(1), { signal });
  resetButton.addEventListener("click", resetView, { signal });
  stage.addEventListener("click", (event) => {
    if (event.target === stage) close();
  }, { signal });

  function stageCenter() {
    const rect = stage.getBoundingClientRect();
    return { cx: rect.left + rect.width / 2, cy: rect.top + rect.height / 2 };
  }

  function startPinch() {
    const list = Array.from(pointers.values());
    if (list.length < 2) return;
    const a = list[0];
    const b = list[1];
    pinch = {
      distance: Math.hypot(a.x - b.x, a.y - b.y),
      midX: (a.x + b.x) / 2,
      midY: (a.y + b.y) / 2,
      scale,
      tx,
      ty
    };
    drag = null;
  }

  function updatePinch() {
    if (!pinch) return;
    const list = Array.from(pointers.values());
    if (list.length < 2) return;
    const a = list[0];
    const b = list[1];
    const distance = Math.hypot(a.x - b.x, a.y - b.y);
    if (!pinch.distance) return;
    const midX = (a.x + b.x) / 2;
    const midY = (a.y + b.y) / 2;
    const center = stageCenter();
    const nextScale = clampScale(pinch.scale * (distance / pinch.distance));
    const px = (pinch.midX - center.cx - pinch.tx) / pinch.scale;
    const py = (pinch.midY - center.cy - pinch.ty) / pinch.scale;
    scale = nextScale;
    tx = midX - center.cx - px * nextScale;
    ty = midY - center.cy - py * nextScale;
    clampView();
    applyView();
  }

  stage.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 2) {
      startPinch();
    } else if (pointers.size === 1 && event.target === image) {
      drag = { x: event.clientX, y: event.clientY, tx, ty };
    }
  }, { signal });

  window.addEventListener("pointermove", (event) => {
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size >= 2 && pinch) {
      updatePinch();
      return;
    }
    if (drag && pointers.size === 1) {
      tx = drag.tx + (event.clientX - drag.x);
      ty = drag.ty + (event.clientY - drag.y);
      clampView();
      applyView();
    }
  }, { signal });

  function endPointer(event) {
    pointers.delete(event.pointerId);
    if (pointers.size < 2) pinch = null;
    if (pointers.size === 0) {
      drag = null;
    } else if (pointers.size === 1) {
      const remaining = Array.from(pointers.values())[0];
      drag = { x: remaining.x, y: remaining.y, tx, ty };
      pinch = null;
    }
  }
  window.addEventListener("pointerup", endPointer, { signal });
  window.addEventListener("pointercancel", endPointer, { signal });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      event.stopPropagation();
      go(event.key === "ArrowLeft" ? -1 : 1);
      return;
    }
    if (event.key === "0" && !isVideo) {
      event.preventDefault();
      event.stopPropagation();
      resetView();
      return;
    }
    if (event.key === "Tab") {
      const focusable = Array.from(overlay.querySelectorAll("button:not([disabled]), video[controls]:not([hidden])"));
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  }, { capture: true, signal });

  window.addEventListener("hashchange", () => close({ sync: false, focus: false }), { signal });
  window.addEventListener("resize", resetView, { signal });
  activeMediaFullscreen = { close };
  setEntry(index, false);
  requestAnimationFrame(() => closeButton.focus({ preventScroll: true }));
}

function mediaNavMarkup(sequence, categoryId) {
  if (!sequence || sequence.entries.length < 2) return "";
  const { entries, index } = sequence;
  const mediaKind = entries[0] ? entries[0].kind : "image";
  const itemWord = mediaKind === "video" ? "个" : "张";
  const prev = entries[index - 1] || null;
  const next = entries[index + 1] || null;
  const arrow = (direction) =>
    '<svg class="image-nav-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="' +
    (direction === "prev" ? "M14.5 5.5 8 12l6.5 6.5" : "M9.5 5.5 16 12l-6.5 6.5") +
    '"/></svg>';
  const control = (entry, direction) => {
    const label = direction === "prev" ? "上一" + itemWord : "下一" + itemWord;
    const inner = direction === "prev"
      ? arrow(direction) + "<span>" + label + "</span>"
      : "<span>" + label + "</span>" + arrow(direction);
    if (!entry) {
      return '<span class="image-nav-button is-disabled" aria-disabled="true">' + inner + "</span>";
    }
    return '<a class="image-nav-button" data-image-nav="' + direction + '" href="' +
      esc(itemHref(categoryId, entry.id)) + '" aria-label="' + label + "：" + esc(entry.title) + '">' + inner + "</a>";
  };
  const position = String(index + 1).padStart(2, "0") + " / " + String(entries.length).padStart(2, "0");
  return '<nav class="image-nav" id="media-nav" aria-label="' + (mediaKind === "video" ? "视频序列" : "图片序列") + '">' +
    control(prev, "prev") +
    '<span class="image-nav-count">' + position + "</span>" +
    control(next, "next") +
    "</nav>";
}

function buildCard(item, categoryId, mode) {
  const cardClass = mode === "chibi" ? "chibi-card" : mode === "ding" ? "ding-card" : "scene-card";
  const stageClass = mode === "chibi" ? "chibi-stage" : "art-frame";
  const wrapper = document.createElement("div");
  wrapper.innerHTML = `
    <a class="card-link" href="${itemHref(categoryId, item.id)}" data-item-id="${esc(item.id)}" data-kind="${esc(item.kind)}" data-collection="${esc(item.collection || "")}" data-label="${esc(item.label || "")}">
      <article class="${cardClass}">
        <div class="${stageClass}">
          <img src="${esc(item.cover)}" alt="${esc(item.alt || item.title)}" loading="lazy" decoding="async">
          ${item.kind === "video" ? '<span class="video-mark" aria-hidden="true"></span>' : ""}
        </div>
        <div class="card-meta">
          <span>${esc(item.label || item.title)}</span>
          <span>${esc(item.badge || item.kind.toUpperCase())}</span>
        </div>
      </article>
    </a>`;
  return wrapper.firstElementChild;
}

function buildGrid(items, categoryId, mode) {
  const grid = document.createElement("div");
  grid.className = mode === "chibi" ? "chibi-grid" : mode === "ding" ? "group-grid" : "scene-grid";
  for (const item of items) grid.append(buildCard(item, categoryId, mode));
  return grid;
}

function buildFlat(manifest, categoryId, limit) {
  const items = manifest.items || [];
  const shown = Number.isInteger(limit) && limit > 0 ? items.slice(0, limit) : items;
  if (shown.length === 0) {
    const empty = document.createElement("div");
    empty.className = "route-status";
    empty.textContent = "该分类暂无条目";
    return empty;
  }
  const mode = shown.every((item) => item.kind === "spine") ? "chibi" : "scene";
  return buildGrid(shown, categoryId, mode);
}

function buildLingziPreview(manifest, categoryId, limit) {
  const views = Array.isArray(manifest.views) ? manifest.views : [];
  const view = views[0];
  const source = (manifest.items || []).filter((item) => !view || item.kind === view.kind);
  const shown = Number.isInteger(limit) && limit > 0 ? source.slice(0, limit) : source;
  if (shown.length === 0) {
    const empty = document.createElement("div");
    empty.className = "route-status";
    empty.textContent = "该分类暂无条目";
    return empty;
  }
  return buildGrid(shown, categoryId, "scene");
}

function buildLingzi(manifest, categoryId, options = {}) {
  const items = Array.isArray(manifest.items) ? manifest.items : [];
  const views = Array.isArray(manifest.views) ? manifest.views : [];
  if (views.length === 0) return buildFlat(manifest, categoryId, null);
  const searchEnabled = Boolean(manifest.search && manifest.search.enabled);
  const placeholder = (manifest.search && manifest.search.placeholder) || "搜角色 / 名字 / 编号";
  const initial = views.find((view) => view.id === options.initialView || view.kind === options.initialView) || views[0];
  let activeViewId = initial ? initial.id : "";
  let query = "";

  const browser = document.createElement("div");
  browser.className = "lingzi-browser";

  const toolbar = document.createElement("div");
  toolbar.className = "lingzi-toolbar";

  const tablist = document.createElement("div");
  tablist.className = "lingzi-tabs";
  tablist.setAttribute("role", "tablist");
  tablist.setAttribute("aria-label", "灵子卡类型");
  const tabButtons = new Map();
  const countNodes = new Map();
  for (const view of views) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "lingzi-tab";
    button.dataset.lingziView = view.id;
    button.setAttribute("role", "tab");
    const label = document.createElement("span");
    label.textContent = view.title;
    const count = document.createElement("b");
    count.dataset.lingziCount = view.id;
    count.textContent = "0";
    button.append(label, count);
    tablist.append(button);
    tabButtons.set(view.id, button);
    countNodes.set(view.id, count);
  }
  toolbar.append(tablist);

  let searchInput = null;
  if (searchEnabled) {
    const searchLabel = document.createElement("label");
    searchLabel.className = "lingzi-search";
    searchLabel.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"></circle><path d="m16 16 4.2 4.2"></path></svg>';
    searchInput = document.createElement("input");
    searchInput.type = "search";
    searchInput.dataset.lingziSearch = "true";
    searchInput.placeholder = placeholder;
    searchInput.setAttribute("aria-label", placeholder);
    searchInput.autocomplete = "off";
    searchInput.spellcheck = false;
    searchLabel.append(searchInput);
    toolbar.append(searchLabel);
  }

  const summary = document.createElement("div");
  summary.className = "lingzi-summary";
  summary.dataset.lingziSummary = "true";
  summary.setAttribute("aria-live", "polite");
  const results = document.createElement("div");
  results.className = "lingzi-results";
  results.dataset.lingziResults = "true";
  browser.append(toolbar, summary, results);

  const searchIndex = new Map(items.map((item) => {
    const terms = [
      item.id,
      String(item.id || "").replace(/^lingzi-/, ""),
      item.title,
      item.label,
      item.engine,
      item.badge,
      ...(Array.isArray(item.characters) ? item.characters : []),
      ...(Array.isArray(item.tags) ? item.tags : []),
      item.stars === null || item.stars === undefined ? "" : String(item.stars) + "星"
    ].filter(Boolean);
    return [item.id, terms.join(" ").toLowerCase()];
  }));

  function getMatches() {
    const needle = query.trim().toLowerCase();
    if (!needle) return items;
    return items.filter((item) => (searchIndex.get(item.id) || "").includes(needle));
  }

  function draw() {
    const matches = getMatches();
    const counts = {};
    for (const view of views) {
      counts[view.id] = matches.filter((item) => item.kind === view.kind).length;
    }
    for (const [id, button] of tabButtons) {
      button.setAttribute("aria-selected", String(id === activeViewId));
    }
    for (const [id, node] of countNodes) {
      node.textContent = String(counts[id] || 0);
    }
    const view = views.find((entry) => entry.id === activeViewId) || views[0];
    const shown = matches.filter((item) => item.kind === view.kind);
    summary.textContent = query.trim()
      ? "全量命中 " + matches.length + " 张 · " + views.map((entry) => entry.title + " " + (counts[entry.id] || 0)).join(" / ")
      : items.length + " 张 · " + views.map((entry) => entry.title + " " + (counts[entry.id] || 0)).join(" / ");
    results.replaceChildren();
    if (shown.length === 0) {
      const empty = document.createElement("div");
      empty.className = "lingzi-empty";
      empty.textContent = query.trim() ? "没有匹配“" + query.trim() + "”的灵子卡" : "该类型暂无条目";
      results.append(empty);
      return;
    }
    results.append(buildGrid(shown, categoryId, "scene"));
  }

  tablist.addEventListener("click", (event) => {
    const button = event.target instanceof Element ? event.target.closest("button[data-lingzi-view]") : null;
    if (!button) return;
    activeViewId = button.dataset.lingziView || activeViewId;
    draw();
  });

  if (searchInput) {
    let timer = 0;
    let composing = false;
    function applyQuery() {
      query = searchInput.value;
      const matches = getMatches();
      if (query.trim()) {
        const activeView = views.find((entry) => entry.id === activeViewId) || views[0];
        const activeMatches = matches.filter((item) => activeView && item.kind === activeView.kind);
        if (activeMatches.length === 0) {
          const fallback = views.find((entry) => matches.some((item) => item.kind === entry.kind));
          if (fallback) activeViewId = fallback.id;
        }
      }
      draw();
    }
    searchInput.addEventListener("compositionstart", () => { composing = true; });
    searchInput.addEventListener("compositionend", () => {
      composing = false;
      clearTimeout(timer);
      timer = setTimeout(applyQuery, 0);
    });
    searchInput.addEventListener("input", () => {
      if (composing) return;
      clearTimeout(timer);
      timer = setTimeout(applyQuery, 200);
    });
    searchInput.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        searchInput.value = "";
        query = "";
        draw();
        searchInput.blur();
        return;
      }
      event.stopPropagation();
    });
  }

  draw();
  return browser;
}

function buildGrouped(manifest, categoryId, limit, options = {}) {
  const collections = Array.isArray(manifest.collections) ? manifest.collections : [];
  const itemsById = new Map((manifest.items || []).map((item) => [item.id, item]));
  const mode = (manifest.items || []).some((item) => item.kind === "spine") ? "chibi" : "ding";
  const unit = manifest.unit || "项";
  const preview = Boolean(options.preview);
  const onSelect = typeof options.onSelect === "function" ? options.onSelect : null;

  const layout = document.createElement("div");
  layout.className = preview ? "role-layout role-layout--preview" : "role-layout";

  let rail = null;
  let roleButtons = [];
  if (!preview) {
    rail = document.createElement("aside");
    rail.className = "role-rail glass";
    rail.setAttribute("aria-label", "角色分组");

    rail.innerHTML = `
      <div class="rail-head"><span>ROLE INDEX</span><strong>${collections.length}</strong></div>
      <ol></ol>
      <div class="rail-foot">${esc(manifest.items?.length ?? 0)} ${esc(unit)} / ${collections.length} ${esc(manifest.groupUnit || "组")}</div>`;

    const list = rail.querySelector("ol");
    roleButtons = collections.map((collection, collectionIndex) => {
      const li = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "role-button";
      button.textContent = collection.title;
      button.dataset.collectionIndex = String(collectionIndex);
      li.append(button);
      list.append(li);
      return button;
    });
  }

  const group = document.createElement("div");
  group.className = "role-group";
  if (rail) layout.append(rail);
  layout.append(group);

  function drawGroup(collectionIndex) {
    const collection = collections[collectionIndex] || collections[0];
    if (!collection) return;

    roleButtons.forEach((button, buttonIndex) => {
      const active = buttonIndex === collectionIndex;
      button.parentElement.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    });

    const collectionItems = (collection.itemIds || [])
      .map((itemId) => itemsById.get(itemId))
      .filter(Boolean);
    const shown = Number.isInteger(limit) && limit > 0
      ? collectionItems.slice(0, limit)
      : collectionItems;

    const meta = document.createElement("div");
    meta.className = "group-head";
    const countLabel = shown.length === collectionItems.length
      ? collectionItems.length + " " + unit + "官方图"
      : shown.length + " / " + collectionItems.length + " " + unit;

    meta.innerHTML = `
      <div>
        <small>${esc(collection.code || collection.id)} / ${preview ? "ROLE PREVIEW" : "SELECTED ROLE"}</small>
        <h3>${esc(collection.title)}</h3>
      </div>
      <div class="group-count">${esc(countLabel)}</div>`;

    group.replaceChildren(meta);
    if (shown.length === 0) {
      const empty = document.createElement("div");
      empty.className = "route-status";
      empty.textContent = "该角色暂无条目";
      group.append(empty);
      return;
    }
    group.append(buildGrid(shown, categoryId, mode));
  }

  rail?.addEventListener("click", (event) => {
    const target = event.target instanceof Element
      ? event.target.closest("button[data-collection-index]")
      : null;
    if (!target) return;
    const collectionIndex = Number(target.dataset.collectionIndex);
    drawGroup(collectionIndex);
    if (onSelect) onSelect(collections[collectionIndex]);
  });

  const initialIndex = collections.findIndex((collection) =>
    collection.id === options.initialCollection || collection.code === options.initialCollection
  );
  drawGroup(initialIndex >= 0 ? initialIndex : 0);
  return layout;
}

function buildSection(manifest, categoryId, index, limit) {
  const section = document.createElement("section");
  section.className = "archive-section" + (Array.isArray(manifest.views) && manifest.views.length > 0 ? " archive-section--lingzi" : "");
  const titleId = "section-title-" + index;
  section.setAttribute("aria-labelledby", titleId);

  const header = document.createElement("header");
  header.className = "section-head";
  header.innerHTML = `
    <div>
      <div class="section-kicker">${String(index + 1).padStart(2, "0")} / ${esc(manifest.kicker || manifest.id)}</div>
      <h2 id="${titleId}">${esc(manifest.title)}</h2>
    </div>
    <div class="section-side">
      <p class="section-meta">${esc(sectionMeta(manifest))}</p>
      <a class="section-more quiet-link" href="#/c/${encodeURIComponent(categoryId)}"><span class="quiet-link-label">查看全部</span><svg class="quiet-link-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M9.5 5.5 16 12l-6.5 6.5"/></svg></a>
    </div>`;

  const content = Array.isArray(manifest.views) && manifest.views.length > 0
    ? buildLingziPreview(manifest, categoryId, limit)
    : Array.isArray(manifest.collections) && manifest.collections.length > 0
      ? buildGrouped(manifest, categoryId, limit, { preview: Number.isInteger(limit) && limit > 0 })
      : buildFlat(manifest, categoryId, limit);

  section.append(header, content);
  return section;
}

function buildEmptyHero(artEl) {
  const media = document.createElement("div");
  media.className = "art-frame art-frame--hero hero-media";
  const tag = document.createElement("span");
  tag.className = "art-tag";
  tag.textContent = "FEATURED / EMPTY";
  media.append(tag);

  const caption = document.createElement("figcaption");
  caption.className = "art-caption";
  caption.textContent = "暂无首页精选";

  artEl.append(media, caption);
}

async function renderHome(token) {
  const catalog = await loadCatalog();
  if (token !== routeToken) return;

  const home = catalog.home || {};
  const sectionSpecs = Array.isArray(home.sections) && home.sections.length > 0
    ? home.sections
    : catalog.categories.slice(0, 3).map((category) => ({ category: category.id, limit: 4 }));

  const sectionsData = (await Promise.all(sectionSpecs.map(async (spec) => {
    const category = catalog.categories.find((entry) => entry.id === spec.category);
    if (!category) return null;
    const manifest = await loadManifest(category);
    return { spec, category, manifest };
  }))).filter(Boolean);
  if (token !== routeToken) return;

  const manifestByCategory = new Map(sectionsData.map((data) => [data.category.id, data.manifest]));
  let heroSpec = home.hero;
  if (!heroSpec && sectionsData[0]) {
    heroSpec = {
      category: sectionsData[0].category.id,
      itemIds: sectionsData[0].manifest.items.slice(0, 3).map((item) => item.id),
    };
  }

  let heroCategory = null;
  let heroItems = [];
  if (heroSpec?.category) {
    heroCategory = catalog.categories.find((entry) => entry.id === heroSpec.category) || null;
    if (heroCategory) {
      const heroManifest = manifestByCategory.get(heroCategory.id) || await loadManifest(heroCategory);
      if (token !== routeToken) return;
      const ids = Array.isArray(heroSpec.itemIds) && heroSpec.itemIds.length > 0
        ? heroSpec.itemIds
        : heroManifest.items.slice(0, 3).map((item) => item.id);
      heroItems = ids
        .map((id) => heroManifest.items.find((item) => item.id === id))
        .filter(Boolean);
    }
  }

  document.body.className = "page-home";
  root.className = "page";
  root.replaceChildren();
  renderNav(catalog, "home");
  document.title = "Azur Promilia — 2D 美术档案";

  const hero = document.createElement("section");
  hero.className = "hero";

  const copy = document.createElement("div");
  copy.className = "hero-copy";
  const statsHtml = sectionsData.map((data) => `
    <div>
      <span class="stat-value">${countText(data.manifest.items.length)}</span>
      <span class="stat-label">${esc(data.manifest.title)}</span>
    </div>`).join("");
  copy.innerHTML = `
    <div class="eyebrow">AZUR PROMILIA / ARCHIVE</div>
    <h1 class="display-serif">
      <span class="display-en">2D</span>
      <span class="display-cn">美术档案</span>
    </h1>
    <p class="hero-copy-text">充值Q版、过场图、定弦图与灵子卡的原始档案。<br><span>先看作品，再看信息。</span></p>
    <div class="hero-stats">${statsHtml}</div>
    <div class="hero-cue"><i></i><span>SCROLL TO BROWSE</span></div>`;

  const art = document.createElement("figure");
  art.className = "hero-art";
  art.id = "hero-art";
  hero.append(copy, art);
  root.append(hero);

  let heroHandle = null;
  if (heroItems.length > 0) {
    heroHandle = createHero({
      artEl: art,
      ambientEl: ambient,
      categoryId: heroCategory.id,
      items: heroItems,
      intervalMs: home.hero?.intervalMs || 8000,
    });
  } else {
    buildEmptyHero(art);
  }

  for (let index = 0; index < sectionsData.length; index++) {
    const data = sectionsData[index];
    root.append(buildSection(data.manifest, data.category.id, index, data.spec.limit));
  }
  root.append(buildFooter());

  setupDust();
  window.scrollTo(0, 0);

  currentCleanup = () => {
    heroHandle?.dispose();
    heroHandle = null;
  };
}

async function renderCategory(categoryId, token, requestedRoleId = "", requestedFocusId = "") {
  const catalog = await loadCatalog();
  if (token !== routeToken) return;
  const category = catalog.categories.find((entry) => entry.id === categoryId);
  if (!category) throw new Error("分类不存在：" + categoryId);

  const manifest = await loadManifest(category);
  if (token !== routeToken) return;

  document.body.className = "page-category";
  root.className = "page category-page";
  root.replaceChildren();
  renderNav(catalog, category.id);
  document.title = manifest.title + " — Azur Promilia 2D 美术档案";

  const head = document.createElement("header");
  head.className = "category-head";
  head.innerHTML = `
    <div>
      <div class="eyebrow">CATEGORY / ${esc(manifest.kicker || manifest.id)}</div>
      <h1>${esc(manifest.title)}</h1>
      <p class="category-description">${esc(manifest.description || "")}</p>
    </div>
    <div class="category-meta">${esc(sectionMeta(manifest))}</div>`;

  const collections = Array.isArray(manifest.collections) ? manifest.collections : [];
  const focusItem = requestedFocusId
    ? (manifest.items || []).find((entry) => entry.id === requestedFocusId)
    : null;
  const requestedCollection = requestedRoleId
    ? collections.find((collection) => collection.id === requestedRoleId || collection.code === requestedRoleId)
    : null;
  const focusCollection = focusItem?.collection
    ? collections.find((collection) => collection.id === focusItem.collection || collection.code === focusItem.collection)
    : null;
  const selectedCollection = requestedCollection || focusCollection || collections[0] || null;
  let selectedRoleId = selectedCollection ? (selectedCollection.id || selectedCollection.code || "") : "";

  let scrollSavedOnExit = false;
  const content = document.createElement("div");
  content.className = "category-content";
  if (Array.isArray(manifest.views) && manifest.views.length > 0) {
    content.append(buildLingzi(manifest, category.id, { initialView: focusItem?.kind || "" }));
  } else if (collections.length > 0) {
    content.append(buildGrouped(manifest, category.id, null, {
      initialCollection: selectedRoleId,
      onSelect: (collection) => {
        selectedRoleId = collection.id || collection.code || "";
        if (selectedRoleId) replaceCategoryRole(category.id, selectedRoleId);
      },
    }));
  } else {
    content.append(buildFlat(manifest, category.id, null));
  }
  content.addEventListener("click", (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target instanceof Element
      ? event.target.closest("a.card-link[data-item-id]")
      : null;
    if (!link) return;
    const focusId = link.dataset.itemId || "";
    const roleId = link.dataset.collection || selectedRoleId || "";
    if (!focusId) return;
    if (link.dataset.kind === "video") {
      try { sessionStorage.setItem("ap-lingzi-autoplay", focusId); } catch {}
    }
    saveCategoryScroll(category.id, selectedRoleId);
    scrollSavedOnExit = true;
    replaceCategoryFocus(category.id, roleId, focusId);
  });

  root.append(head, content, buildFooter());

  const firstItem = manifest.items?.[0];
  if (firstItem?.cover) {
    ambient.style.backgroundImage = 'url("' + firstItem.cover + '")';
  }

  const activeRoleButton = content.querySelector(".role-button[aria-pressed='true']");
  const focusTarget = requestedFocusId
    ? [...content.querySelectorAll("a[data-item-id]")].find((link) => link.dataset.itemId === requestedFocusId) || null
    : null;
  const hasListState = Boolean(requestedCollection) || Boolean(focusTarget);
  if (hasListState) {
    const savedScroll = readCategoryScroll(category.id, selectedRoleId);
    if (savedScroll !== null) {
      window.scrollTo(0, savedScroll);
      if (focusTarget) {
        const rect = focusTarget.getBoundingClientRect();
        if (rect.top < 0 || rect.bottom > window.innerHeight) {
          focusTarget.scrollIntoView({ block: "nearest" });
        }
      }
    } else if (focusTarget) {
      focusTarget.scrollIntoView({ block: "center" });
    } else if (activeRoleButton) {
      activeRoleButton.scrollIntoView({ block: "center" });
    }
    if (focusTarget) {
      focusTarget.focus({ preventScroll: true });
    } else {
      activeRoleButton?.focus({ preventScroll: true });
    }
  } else {
    window.scrollTo(0, 0);
  }

  currentCleanup = () => {
    if (!scrollSavedOnExit) saveCategoryScroll(category.id, selectedRoleId);
  };
}

function showViewerError(host, controls, panelMeta, stageFoot, item, category, error) {
  const message = error instanceof Error ? error.message : String(error);
  host.innerHTML = `
    <div class="viewer-error">
      <img src="${esc(item.cover)}" alt="">
      <strong>无法载入 ${esc(item.title)}</strong>
      <p>${esc(message)}</p>
    </div>`;

  if (controls) {
    controls.innerHTML = `
      <div class="panel-section">
        <div class="panel-label"><span>VIEWER</span><span>ERROR</span></div>
        <div class="panel-note">${esc(message)}</div>
        <a class="primary-action" href="#/c/${encodeURIComponent(category.id)}">返回分类</a>
      </div>`;
  }

  if (panelMeta) panelMeta.textContent = "ERROR";
  if (stageFoot) {
    stageFoot.replaceChildren();
    const span = document.createElement("span");
    span.textContent = "LOAD ERROR";
    stageFoot.append(span);
  }
}

function setupSheet(panel, signal) {
  if (!panel) return;
  const grip = panel.querySelector("[data-sheet-toggle]");
  const head = panel.querySelector(".panel-head");
  if (!grip) return;
  const mq = window.matchMedia("(max-width:760px) and (orientation:portrait)");
  let drag = null;

  const sheetStops = () => [56, window.innerHeight * 0.48, window.innerHeight * 0.82];
  const currentStop = () => {
    if (panel.classList.contains("is-collapsed")) return "collapsed";
    if (panel.classList.contains("is-tall")) return "tall";
    return "default";
  };
  const setStop = (stop) => {
    panel.classList.toggle("is-collapsed", stop === "collapsed");
    panel.classList.toggle("is-tall", stop === "tall");
    panel.style.height = "";
    grip.setAttribute("aria-expanded", String(stop !== "collapsed"));
  };
  const begin = (event) => {
    if (!mq.matches || drag) return;
    if (event.button !== undefined && event.button !== 0) return;
    drag = { startY: event.clientY, startHeight: panel.getBoundingClientRect().height, moved: false, grip: event.currentTarget === grip };
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch {}
    event.preventDefault();
  };
  const move = (event) => {
    if (!drag) return;
    const dy = event.clientY - drag.startY;
    if (Math.abs(dy) > 4) drag.moved = true;
    if (!drag.moved) return;
    const stops = sheetStops();
    const next = Math.max(stops[0], Math.min(stops[2], drag.startHeight - dy));
    panel.classList.remove("is-collapsed", "is-tall");
    panel.style.height = next + "px";
    grip.setAttribute("aria-expanded", "true");
    event.preventDefault();
  };
  const end = (event) => {
    if (!drag) return;
    const current = drag;
    drag = null;
    try { if (event.currentTarget?.hasPointerCapture?.(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); } catch {}
    if (!current.moved) {
      if (current.grip) {
        const stop = currentStop();
        setStop(stop === "collapsed" ? "default" : stop === "tall" ? "default" : "collapsed");
      }
      return;
    }
    const height = panel.getBoundingClientRect().height;
    const stops = sheetStops();
    let nearest = 0;
    for (let index = 1; index < stops.length; index += 1) {
      if (Math.abs(stops[index] - height) < Math.abs(stops[nearest] - height)) nearest = index;
    }
    setStop(["collapsed", "default", "tall"][nearest]);
  };

  for (const node of [grip, head]) {
    if (!node) continue;
    node.addEventListener("pointerdown", begin, { signal });
    node.addEventListener("pointermove", move, { signal });
    node.addEventListener("pointerup", end, { signal });
    node.addEventListener("pointercancel", end, { signal });
  }
  grip.addEventListener("click", (event) => {
    if (!mq.matches || event.detail !== 0) return;
    const stop = currentStop();
    setStop(stop === "collapsed" ? "default" : stop === "tall" ? "default" : "collapsed");
  }, { signal });
  mq.addEventListener("change", () => {
    if (!mq.matches) setStop("default");
  }, { signal });
}

async function renderItem(categoryId, itemId, token) {
  const catalog = await loadCatalog();
  if (token !== routeToken) return;
  const category = catalog.categories.find((entry) => entry.id === categoryId);
  if (!category) throw new Error("分类不存在：" + categoryId);

  const manifest = await loadManifest(category);
  if (token !== routeToken) return;
  const item = (manifest.items || []).find((entry) => entry.id === itemId);
  if (!item) throw new Error("条目不存在：" + itemId);
  const sequence = mediaSequence(manifest, item);

  document.body.className = "page-viewer";
  root.className = "viewer-shell";
  window.scrollTo(0, 0);
  const backHref = categoryHash(category.id, item.collection, item.id);
  root.innerHTML = `
    <section class="viewer-stage" data-kind="${esc(item.kind)}" data-presentation="${esc(item.presentation || "")}" aria-labelledby="stage-title">
      <div class="stage-copy">
        <a class="stage-back" href="${esc(backHref)}">
          <svg class="stage-back-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M14.5 5.5 8 12l6.5 6.5"/></svg>
          <span class="stage-back-label">返回 ${esc(category.title)}</span>
        </a>
        <small>${esc(category.title)} / ${esc(item.label || item.kind)}</small>
        <h1 id="stage-title">${esc(item.title)}</h1>
        <button class="fs-toggle fs-stage" type="button" data-fullscreen-toggle aria-label="进入全屏" title="进入全屏" hidden><span class="fs-label">全屏</span></button>
      </div>
      <div class="viewer-host" id="viewer-host"><div class="viewer-loading">LOADING...</div></div>
      <div class="stage-foot" id="stage-foot"></div>
      <p class="site-credit site-credit-stage">素材版权归原作者 / 官方所有 · 本页仅整理展示，不作商用</p>
    </section>
    <aside class="viewer-panel" aria-label="作品工具面板">
      <button class="sheet-grip" type="button" data-sheet-toggle aria-label="收起或展开面板" aria-expanded="true"><span aria-hidden="true"></span></button>
      <div class="panel-head">
        <div>
          <div class="panel-kicker">${esc((category.kicker || category.id) + " VIEWER / v0.8")}</div>
          <h2>${esc(item.title)}</h2>
        </div>
        <div class="panel-meta" id="panel-meta">LOADING</div>
      </div>
      ${mediaNavMarkup(sequence, category.id)}
      <div id="viewer-controls"></div>
    </aside>`;

  renderNav(catalog, category.id);
  document.title = item.title + " — Azur Promilia 2D 美术档案";

  ambient.replaceChildren();
  ambient.removeAttribute("style");
  if (dust) dust.replaceChildren();
  document.body.style.setProperty("--viewer-ambient", 'url("' + item.cover + '")');

  const host = document.getElementById("viewer-host");
  const controls = document.getElementById("viewer-controls");
  const panelMeta = document.getElementById("panel-meta");
  const stageFoot = document.getElementById("stage-foot");
  const mediaNav = document.getElementById("media-nav");

  const abortController = new AbortController();
  const panel = root.querySelector(".viewer-panel");
  setupSheet(panel, abortController.signal);
  const viewerState = { disposed: false, adapter: null, abortController };
  const goToMedia = (link) => {
    if (!link) return;
    const href = link.getAttribute("href");
    if (!href) return;
    history.replaceState(history.state, "", href);
    route();
  };
  if (mediaNav) {
    mediaNav.addEventListener("click", (event) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element
        ? event.target.closest("a[data-image-nav]")
        : null;
      if (!link) return;
      event.preventDefault();
      goToMedia(link);
    });
    window.addEventListener("keydown", (event) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || /^(?:INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      const direction = event.key === "ArrowLeft" ? "prev" : event.key === "ArrowRight" ? "next" : "";
      if (!direction) return;
      const link = mediaNav.querySelector('a[data-image-nav="' + direction + '"]');
      if (!link) return;
      event.preventDefault();
      goToMedia(link);
    }, { signal: abortController.signal });
  }
  currentCleanup = () => {
    if (viewerState.disposed) return;
    viewerState.disposed = true;
    abortController.abort();
    viewerState.adapter?.dispose();
    viewerState.adapter = null;
  };

  const adapters = {
    image: "./adapters/image.js?v=0804",
    video: "./adapters/video.js?v=0804",
    spine: "./adapters/spine.js?v=0804",
  };
  const adapterPath = adapters[item.kind];

  try {
    if (!adapterPath) throw new Error("未知的条目类型：" + item.kind);
    const module = await import(adapterPath);
    if (viewerState.disposed || token !== routeToken) return;
    const adapter = await module.mount(host, item, {
      controls,
      stageFoot,
      panelMeta,
      category,
      item,
      signal: abortController.signal,
    });
    if (viewerState.disposed || token !== routeToken) {
      adapter.dispose();
      return;
    }
    viewerState.adapter = adapter;
    const capabilities = adapter.getCapabilities();
    if (capabilities.fullscreen && sequence) {
      const openFrom = (opener) => {
        const detailVideo = host.querySelector(".viewer-video");
        openMediaFullscreen(sequence, {
          categoryId: category.id,
          opener,
          videoPlaying: Boolean(detailVideo && !detailVideo.paused && !detailVideo.ended),
        });
      };
      const imageTrigger = host.querySelector(".viewer-image");
      const fullscreenButton = controls ? controls.querySelector('[data-action="open-fullscreen"]') : null;
      if (imageTrigger) {
        imageTrigger.addEventListener("click", () => openFrom(imageTrigger), { signal: abortController.signal });
        imageTrigger.addEventListener("keydown", (event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            openFrom(imageTrigger);
          }
        }, { signal: abortController.signal });
      }
      if (fullscreenButton) {
        fullscreenButton.addEventListener("click", () => openFrom(fullscreenButton), { signal: abortController.signal });
      }
    }
  } catch (error) {
    if (viewerState.disposed || token !== routeToken) return;
    console.error(error);
    showViewerError(host, controls, panelMeta, stageFoot, item, category, error);
  }
}

function fullscreenElement() {
  return document.fullscreenElement || document.webkitFullscreenElement || null;
}

function fullscreenSupported() {
  return Boolean(document.fullscreenEnabled || document.webkitFullscreenEnabled);
}

function updateFullscreenButtons() {
  const active = Boolean(fullscreenElement());
  const supported = fullscreenSupported();
  document.querySelectorAll("[data-fullscreen-toggle]").forEach((button) => {
    button.hidden = !supported;
    if (!supported) return;
    const label = button.querySelector(".fs-label");
    if (label) label.textContent = active ? "退出" : "全屏";
    button.setAttribute("aria-label", active ? "退出全屏" : "进入全屏");
    button.title = active ? "退出全屏" : "进入全屏";
    button.dataset.fullscreen = active ? "true" : "false";
  });
}

async function toggleFullscreen() {
  if (!fullscreenSupported()) return;
  try {
    if (fullscreenElement()) {
      if (document.exitFullscreen) await document.exitFullscreen();
      else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
      return;
    }
    const root = document.documentElement;
    if (root.requestFullscreen) await root.requestFullscreen();
    else if (root.webkitRequestFullscreen) root.webkitRequestFullscreen();
  } catch {}
}

function setupFullscreen() {
  document.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target.closest("[data-fullscreen-toggle]") : null;
    if (!target || target.hidden) return;
    toggleFullscreen();
  });
  document.addEventListener("fullscreenchange", updateFullscreenButtons);
  document.addEventListener("webkitfullscreenchange", updateFullscreenButtons);
  updateFullscreenButtons();
}

function updateToTop() {
  const button = document.querySelector("[data-to-top]");
  if (!button) return;
  const longPage = document.body.classList.contains("page-home") || document.body.classList.contains("page-category");
  const show = longPage && (window.scrollY || window.pageYOffset || 0) > window.innerHeight;
  button.hidden = !show;
}

function setupToTop() {
  const button = document.querySelector("[data-to-top]");
  if (!button) return;
  window.addEventListener("scroll", updateToTop, { passive: true });
  window.addEventListener("resize", updateToTop);
  button.addEventListener("click", () => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
  });
  updateToTop();
}

async function route() {
  const token = ++routeToken;
  clearCurrent();

  const parsed = parseHash();
  if (parsed.name === "invalid") {
    showRouteError(new Error("无效的页面路径：" + (location.hash || "(empty)")));
    return;
  }

  showLoading();

  try {
    if (parsed.name === "home") {
      await renderHome(token);
    } else if (parsed.name === "category") {
      await renderCategory(parsed.categoryId, token, parsed.roleId, parsed.focusId);
    } else if (parsed.name === "item") {
      await renderItem(parsed.categoryId, parsed.itemId, token);
    }
  } catch (error) {
    if (token !== routeToken) return;
    clearCurrent();
    console.error(error);
    showRouteError(error);
  }
  updateToTop();
  updateFullscreenButtons();
}

function setupChangelog() {
  const openButton = document.querySelector('[data-action="open-changelog"]');
  const dialog = document.getElementById("changelogDialog");
  if (!openButton || !dialog) return;
  const body = document.getElementById("changelogBody");
  const closeButton = dialog.querySelector('[data-action="close-changelog"]');
  let loaded = false;
  let loading = false;

  function renderLog(data) {
    const entries = Array.isArray(data?.entries) ? data.entries : [];
    if (!entries.length) {
      body.innerHTML = '<p class="changelog-status">暂无更新记录。</p>';
      return;
    }
    body.innerHTML = entries.map((entry) => {
      const items = Array.isArray(entry.items) ? entry.items : [];
      const list = items.length
        ? "<ul>" + items.map((item) => "<li>" + esc(String(item)) + "</li>").join("") + "</ul>"
        : "";
      return '<article class="changelog-entry">' +
        '<div class="changelog-entry-head"><time class="changelog-date">' + esc(String(entry.date || "")) +
        '</time><h3>' + esc(String(entry.title || "")) + '</h3></div>' + list + "</article>";
    }).join("");
  }

  async function loadLog() {
    if (loading) return;
    loading = true;
    if (!loaded) body.innerHTML = '<p class="changelog-status">正在载入更新日志…</p>';
    try {
      const response = await fetch("changelog.json", { cache: "no-store" });
      if (!response.ok) throw new Error("changelog.json " + response.status);
      const data = await response.json();
      renderLog(data);
      loaded = true;
    } catch {
      body.innerHTML = '<p class="changelog-status">更新日志暂不可用。</p>';
    } finally {
      loading = false;
    }
  }

  openButton.addEventListener("click", () => {
    if (!dialog.open) dialog.showModal();
    if (!loaded && !loading) loadLog();
  });
  if (closeButton) closeButton.addEventListener("click", () => { if (dialog.open) dialog.close(); });
  dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });
}

function init() {
  if (!root) return;
  window.addEventListener("hashchange", route);
  window.addEventListener("beforeunload", clearCurrent);
  setupToTop();
  setupFullscreen();
  setupChangelog();
  route();
}

init();
