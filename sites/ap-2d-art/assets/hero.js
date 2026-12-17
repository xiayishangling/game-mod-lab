export function createHero({ artEl, ambientEl, categoryId, items, intervalMs = 8000 }) {
  if (!artEl || !Array.isArray(items) || items.length === 0) {
    return { dispose() {} };
  }

  const doc = artEl.ownerDocument;
  const reduceQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const abort = new AbortController();
  const signal = abort.signal;
  const ambientImages = items.map((item) => {
    const img = new Image();
    img.src = item.cover;
    return img;
  });
  const ambientLayers = [];

  let disposed = false;
  let index = 0;
  let started = false;
  let timer = null;
  let autoAllowed = items.length > 1 && !reduceQuery.matches;
  let userPaused = !autoAllowed;
  let focusPaused = false;
  let focusOverride = false;
  let offscreen = false;
  let ambientActive = -1;
  let ambientToken = 0;

  artEl.replaceChildren();
  artEl.setAttribute("role", "region");
  artEl.setAttribute("aria-roledescription", "carousel");
  artEl.setAttribute("aria-label", "首页精选过场图");

  if (ambientEl) {
    ambientEl.replaceChildren();
    ambientEl.removeAttribute("style");
    for (let layer = 0; layer < 2; layer++) {
      const node = doc.createElement("div");
      node.className = "ambient-layer";
      ambientEl.append(node);
      ambientLayers.push(node);
    }
  }

  const media = doc.createElement("div");
  media.className = "art-frame art-frame--hero hero-media";

  const slides = items.map((item, slideIndex) => {
    const image = doc.createElement("img");
    image.className = "hero-slide";
    image.src = item.cover;
    image.alt = item.alt || item.title;
    image.loading = slideIndex === 0 ? "eager" : "lazy";
    image.decoding = "async";
    if (slideIndex === 0) image.classList.add("is-active");
    image.setAttribute("aria-hidden", slideIndex === 0 ? "false" : "true");
    media.append(image);
    return image;
  });

  const tag = doc.createElement("span");
  tag.className = "art-tag";
  media.append(tag);

  const caption = doc.createElement("figcaption");
  caption.className = "art-caption";
  const title = doc.createElement("span");
  const dims = doc.createElement("span");
  caption.append(title, dims);

  const controls = doc.createElement("div");
  controls.className = "hero-controls";
  const dots = doc.createElement("div");
  dots.className = "hero-dots";
  dots.setAttribute("role", "group");
  dots.setAttribute("aria-label", "选择首页精选过场图");
  const right = doc.createElement("div");
  right.className = "hero-controls-right";

  const openLink = doc.createElement("a");
  openLink.className = "hero-open quiet-link";
  openLink.innerHTML = '<span class="quiet-link-label">打开条目</span><svg class="quiet-link-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M9.5 5.5 16 12l-6.5 6.5"/></svg>';

  const playButton = doc.createElement("button");
  playButton.type = "button";
  playButton.className = "hero-play";

  right.append(openLink, playButton);
  controls.append(dots, right);
  artEl.append(media, caption, controls);

  const dotButtons = items.map((item, slideIndex) => {
    const button = doc.createElement("button");
    button.type = "button";
    button.className = "hero-dot";
    button.setAttribute("aria-label", "显示第 " + (slideIndex + 1) + " 张：" + item.title);
    button.dataset.slide = String(slideIndex);
    button.addEventListener("click", () => {
      setSlide(slideIndex, true);
      userPaused = true;
      updatePlayButton();
      schedule();
    }, { signal });
    dots.append(button);
    return button;
  });

  function setAmbient(slideIndex, immediate = false) {
    if (!ambientEl || ambientLayers.length !== 2) return;
    const token = ++ambientToken;
    const image = ambientImages[slideIndex];

    const apply = () => {
      if (disposed || token !== ambientToken) return;
      const next = ambientActive === 0 ? 1 : 0;
      const layer = ambientLayers[next];
      layer.style.backgroundImage = "url(\"" + items[slideIndex].cover.replace(/"/g, "%22") + "\")";
      layer.classList.add("is-active");
      if (ambientActive >= 0) ambientLayers[ambientActive].classList.remove("is-active");
      ambientActive = next;
    };

    if (immediate || image.complete) {
      apply();
    } else {
      Promise.resolve(image.decode?.()).then(apply).catch(() => {});
    }
  }

  function setSlide(nextIndex, manual = false) {
    if (disposed) return;
    index = (nextIndex + items.length) % items.length;

    slides.forEach((slide, slideIndex) => {
      const active = slideIndex === index;
      slide.classList.toggle("is-active", active);
      slide.setAttribute("aria-hidden", active ? "false" : "true");
    });

    dotButtons.forEach((dot, dotIndex) => {
      const active = dotIndex === index;
      dot.classList.toggle("is-active", active);
      dot.setAttribute("aria-current", active ? "true" : "false");
    });

    const item = items[index];
    tag.textContent = "FEATURED / " + (item.badge || item.label || item.title);
    title.textContent = item.title;
    dims.textContent = item.source && Number.isFinite(item.source.width)
      ? item.source.width + " × " + item.source.height
      : "";
    openLink.href = "#/i/" + encodeURIComponent(categoryId) + "/" + encodeURIComponent(item.id);
    setAmbient(index);

    if (manual) {
      userPaused = true;
      focusOverride = false;
    }

    updatePlayButton();
  }

  function running() {
    return !disposed && started && autoAllowed && !userPaused &&
      (!focusPaused || focusOverride) && !offscreen && !document.hidden;
  }

  function schedule() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (!running()) return;
    timer = setTimeout(() => {
      timer = null;
      if (!running()) return;
      setSlide((index + 1) % items.length, false);
      schedule();
    }, Math.max(1000, Number(intervalMs) || 8000));
  }

  function updatePlayButton() {
    if (!autoAllowed) {
      playButton.hidden = true;
      return;
    }
    playButton.hidden = false;
    playButton.disabled = !started;
    playButton.textContent = userPaused ? "继续轮播" : "暂停轮播";
    playButton.setAttribute("aria-label", userPaused ? "继续自动轮播" : "暂停自动轮播");
    playButton.setAttribute("aria-pressed", userPaused ? "true" : "false");
  }

  playButton.addEventListener("click", () => {
    if (!autoAllowed) return;
    userPaused = !userPaused;
    if (!userPaused) focusOverride = true;
    updatePlayButton();
    schedule();
  }, { signal });

  artEl.addEventListener("focusin", () => {
    focusPaused = true;
    focusOverride = false;
    schedule();
  }, { signal });
  artEl.addEventListener("focusout", (event) => {
    if (artEl.contains(event.relatedTarget)) return;
    focusPaused = false;
    focusOverride = false;
    schedule();
  }, { signal });

  document.addEventListener("visibilitychange", schedule, { signal });

  const observer = "IntersectionObserver" in window
    ? new IntersectionObserver((entries) => {
        const entry = entries[0];
        offscreen = !entry.isIntersecting;
        schedule();
      }, { threshold: 0.15 })
    : null;
  observer?.observe(artEl);

  const onMotionChange = () => {
    autoAllowed = items.length > 1 && !reduceQuery.matches;
    if (!autoAllowed) userPaused = true;
    updatePlayButton();
    schedule();
  };
  reduceQuery.addEventListener?.("change", onMotionChange);

  setSlide(0, false);

  const firstImage = slides[0];
  Promise.resolve(firstImage.decode?.()).catch(() => {}).then(() => {
    if (disposed) return;
    started = true;
    updatePlayButton();
    schedule();
  });

  return {
    dispose() {
      if (disposed) return;
      disposed = true;
      abort.abort();
      if (timer) clearTimeout(timer);
      observer?.disconnect();
      reduceQuery.removeEventListener?.("change", onMotionChange);
      if (ambientEl) {
        ambientEl.replaceChildren();
        ambientEl.removeAttribute("style");
      }
      artEl.replaceChildren();
    },
  };
}
