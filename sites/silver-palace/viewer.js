(() => {
  const characters = window.SILVER_CHARACTERS || [];
  const byId = new Map(characters.map((character) => [character.id, character]));
  const fallback = window.SILVER_DEFAULT || { id: characters[0] && characters[0].id, node: 1 };

  const body = document.body;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const mobileLayout = window.matchMedia("(max-width: 900px) and (orientation: portrait), (orientation: landscape) and (max-height: 500px)");
  const artDelay = 380;

  const stage = document.querySelector(".stage");
  const list = document.getElementById("char-list");
  const art = document.getElementById("main-art");
  const artNext = document.getElementById("art-next");
  const artZoom = document.getElementById("art-zoom");
  const ambient = document.getElementById("ambient");
  const metaRight = document.getElementById("meta-right");
  const nameEl = document.getElementById("character-name");
  const latinEl = document.getElementById("character-latin");
  const eyebrowEl = document.getElementById("node-eyebrow");
  const titleEl = document.getElementById("node-title");
  const nodeList = document.getElementById("node-list");
  const zoomLock = document.getElementById("zoom-lock");
  const zoomReset = document.getElementById("zoom-reset");
  const statusEl = document.getElementById("a11y-status");
  const artWrap = document.querySelector(".art-wrap");
  const charPanel = document.getElementById("char-panel");
  const charToggle = document.getElementById("char-toggle");
  const charPanelClose = document.getElementById("char-panel-close");
  const charBackdrop = document.getElementById("char-backdrop");

  if (!characters.length || !list || !art || !artZoom || !nodeList) return;

  const nodeButtons = Array.from(nodeList.querySelectorAll(".node"));
  const MIN_ZOOM = 1;
  const MAX_ZOOM = 2;
  const ZOOM_STEP = 0.1;
  let activeId = fallback.id;
  let activeNode = Number(fallback.node) || 1;
  let artToken = 0;
  let breathTimer = 0;
  let zoom = 1;
  let zoomLocked = false;

  const getCharacter = (id) => byId.get(id) || characters[0];
  const getNode = (character, index) => character.nodes.find((node) => node.index === index) || character.nodes[0];

  list.innerHTML = characters.map((character) => {
    const current = character.id === activeId;
    return [
      '<button type="button" class="char-item' + (current ? " is-current" : "") + '" data-character="' + character.id + '"' + (current ? ' aria-current="true"' : '') + '>',
      '  <img class="char-thumb" src="' + character.thumb + '" alt="" decoding="async" loading="lazy">',
      '  <span class="char-name">' + character.name + '</span>',
      '</button>'
    ].join("");
  }).join("");

  const charItems = Array.from(list.querySelectorAll(".char-item"));

  const animateSwap = (el, delay) => {
    if (!el || reducedMotion.matches) return;
    el.style.setProperty("--swap-delay", String(delay || 0) + "ms");
    el.classList.remove("is-swapping");
    void el.offsetWidth;
    el.classList.add("is-swapping");
  };

  const setText = (el, value, delay) => {
    if (!el || el.textContent === value) return;
    el.textContent = value;
    animateSwap(el, delay);
  };

  const breatheArt = () => {
    if (!art || reducedMotion.matches) return;
    window.clearTimeout(breathTimer);
    art.classList.remove("is-breathing");
    void art.offsetWidth;
    art.classList.add("is-breathing");
    breathTimer = window.setTimeout(() => art.classList.remove("is-breathing"), 280);
  };

  const changeArt = (source) => {
    if (!source || !artNext) return;
    if (art.getAttribute("src") === source) {
      breatheArt();
      return;
    }

    if (reducedMotion.matches) {
      window.clearTimeout(breathTimer);
      art.classList.remove("is-breathing");
      artNext.classList.remove("is-visible");
      artToken += 1;
      art.src = source;
      return;
    }

    window.clearTimeout(breathTimer);
    art.classList.remove("is-breathing");

    const token = ++artToken;
    artNext.classList.remove("is-visible");
    artNext.src = source;

    const begin = () => {
      if (token !== artToken) return;
      requestAnimationFrame(() => artNext.classList.add("is-visible"));

      window.setTimeout(() => {
        if (token !== artToken) return;

        const handover = () => {
          if (token !== artToken) return;
          art.src = source;
          artNext.classList.remove("is-visible");
        };

        art.addEventListener("load", handover, { once: true });
        art.src = source;
        if (art.complete) handover();
      }, artDelay);
    };

    if (artNext.complete) begin();
    else artNext.addEventListener("load", begin, { once: true });
  };

  const applyZoom = () => {
    artZoom.style.setProperty("--zoom", zoom.toFixed(3));
    if (zoomReset) zoomReset.hidden = zoom <= MIN_ZOOM + 0.001;
  };

  const setZoom = (value) => {
    zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));
    applyZoom();
  };

  const parseHash = () => {
    const match = location.hash.match(/^#(\d{4})-([1-6])$/);
    if (!match || !byId.has(match[1])) return null;
    return { id: match[1], node: Number(match[2]) };
  };

  const setHash = (id, node, replace) => {
    const hash = "#" + id + "-" + node;
    if (location.hash === hash) return;
    if (replace) {
      try {
        history.replaceState(null, "", hash);
        return;
      } catch (error) {
        // file:// fallback
      }
    }
    location.hash = hash;
  };

  const render = () => {
    const character = getCharacter(activeId);
    const node = getNode(character, activeNode);
    activeId = character.id;
    activeNode = node.index;

    changeArt(node.image);
    if (art) art.alt = character.name + "，" + "第 " + node.roman + " 本性：" + node.title;
    if (ambient) {
      if (ambient.getAttribute("src") !== node.image) ambient.src = node.image;
      ambient.alt = "";
    }

    setText(metaRight, String(node.index).padStart(2, "0") + " / 06", 0);
    setText(nameEl, character.name, 30);
    setText(latinEl, character.latin.toUpperCase(), 50);
    setText(eyebrowEl, "第 " + node.roman + " 本性", 20);
    setText(titleEl, node.title, 60);
    if (stage) stage.setAttribute("aria-label", character.name + "，" + "第 " + node.roman + " 本性，" + node.title);
    document.title = "本性 · " + character.name + "｜Silver Palace";

    if (statusEl) {
      const summary = character.name + "，第 " + node.roman + " 本性，" + node.title;
      if (statusEl.textContent !== summary) statusEl.textContent = summary;
    }

    nodeButtons.forEach((button) => {
      const buttonNode = getNode(character, Number(button.dataset.node));
      const current = buttonNode.index === node.index;
      button.setAttribute("aria-label", "第 " + buttonNode.roman + " 本性：" + buttonNode.title);
      button.classList.toggle("is-current", current);
      if (current) button.setAttribute("aria-current", "true");
      else button.removeAttribute("aria-current");
    });

    charItems.forEach((item) => {
      const current = item.dataset.character === character.id;
      item.classList.toggle("is-current", current);
      if (current) item.setAttribute("aria-current", "true");
      else item.removeAttribute("aria-current");
    });
  };

  const navigate = (id, node) => {
    const character = getCharacter(id);
    const nextNode = getNode(character, Number(node) || 1);
    if (character.id === activeId && nextNode.index === activeNode) return;
    activeId = character.id;
    activeNode = nextNode.index;
    render();
    setHash(activeId, activeNode, false);
  };

  list.addEventListener("click", (event) => {
    const item = event.target instanceof Element && event.target.closest(".char-item");
    if (!item || !byId.has(item.dataset.character)) return;
    navigate(item.dataset.character, activeNode);
  });

  nodeList.addEventListener("click", (event) => {
    const button = event.target instanceof Element && event.target.closest(".node");
    if (!button) return;
    navigate(activeId, Number(button.dataset.node));
  });

  window.addEventListener("hashchange", () => {
    const parsed = parseHash();
    if (!parsed) return;
    activeId = parsed.id;
    activeNode = parsed.node;
    render();
  });

  window.addEventListener("popstate", () => {
    const parsed = parseHash();
    if (!parsed) return;
    activeId = parsed.id;
    activeNode = parsed.node;
    render();
  });

  const SAFE_TOP = 80;
  const SAFE_BOTTOM = 60;
  const EDGE = 220;
  const TRIGGER_TOP = 114;
  const TRIGGER_LEFT = 0.20;
  const TRIGGER_RIGHT = 0.80;
  const ZOOM_WHEEL_MS = 2200;
  let hideTimer = 0;
  let zoomPinTimer = 0;
  let zoomPinUntil = 0;
  let pointerX = -1;
  let pointerY = -1;
  let pointerInPanel = false;
  let pointerInTopBand = false;

  const inTrigger = () => (
    pointerX >= window.innerWidth - EDGE &&
    pointerY >= SAFE_TOP &&
    pointerY <= window.innerHeight - SAFE_BOTTOM
  );

  const scheduleHide = () => {
    window.clearTimeout(hideTimer);
    hideTimer = window.setTimeout(() => {
      if (!mobileLayout.matches && (pointerInPanel || inTrigger())) return;
      if (mobileLayout.matches && drawerOpen()) setDrawer(false);
      body.classList.remove("ui-awake", "sidebar-open");
    }, mobileLayout.matches ? 1800 : 2600);
  };

  const updateZoomHud = () => {
    const now = performance.now();
    const pinned = pointerInTopBand && !pointerInPanel;
    const active = !pointerInPanel && (pinned || now < zoomPinUntil);
    body.classList.toggle("zoom-awake", active);

    window.clearTimeout(zoomPinTimer);
    if (now < zoomPinUntil && !pointerInPanel) {
      zoomPinTimer = window.setTimeout(updateZoomHud, Math.max(0, zoomPinUntil - now) + 40);
    }
  };

  const showZoomForWheel = () => {
    zoomPinUntil = performance.now() + ZOOM_WHEEL_MS;
    updateZoomHud();
  };

  const hideZoom = () => {
    window.clearTimeout(zoomPinTimer);
    zoomPinUntil = 0;
    pointerInTopBand = false;
    body.classList.remove("zoom-awake");
  };

  const wakeUI = () => {
    body.classList.add("ui-awake");
    scheduleHide();
  };

  const hideUI = () => {
    window.clearTimeout(hideTimer);
    pointerX = -1;
    pointerY = -1;
    pointerInPanel = false;
    body.classList.remove("ui-awake", "sidebar-open");
    hideZoom();
  };

  const drawerOpen = () => body.classList.contains("drawer-open");

  const setDrawer = (open, returnFocus) => {
    if (!charPanel) return;
    body.classList.toggle("drawer-open", open);
    if (charToggle) {
      charToggle.setAttribute("aria-expanded", String(open));
      charToggle.setAttribute("aria-label", open ? "收起角色列表" : "打开角色列表");
    }
    if (open) {
      window.clearTimeout(hideTimer);
      body.classList.add("ui-awake");
    } else if (returnFocus && charToggle) {
      charToggle.focus({ preventScroll: true });
    } else if (charPanel.contains(document.activeElement) && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    if (mobileLayout.matches) scheduleHide();
  };

  if (charToggle) {
    charToggle.addEventListener("click", () => {
      const next = !drawerOpen();
      setDrawer(next);
      if (next && charPanelClose) {
        window.requestAnimationFrame(() => charPanelClose.focus({ preventScroll: true }));
      }
    });
  }

  if (charPanelClose) {
    charPanelClose.addEventListener("click", () => setDrawer(false, true));
  }

  if (charBackdrop) {
    charBackdrop.addEventListener("click", () => setDrawer(false, true));
  }

  const onMobileLayoutChange = () => {
    if (!mobileLayout.matches) setDrawer(false);
  };
  if (mobileLayout.addEventListener) mobileLayout.addEventListener("change", onMobileLayoutChange);
  else if (mobileLayout.addListener) mobileLayout.addListener(onMobileLayoutChange);

  /* 手机手势：单指左右滑切节点；双指 1–2× 缩放；不做平移。 */
  const artPointers = new Map();
  let artGesture = null;
  let pinchStartDistance = 0;
  let pinchStartZoom = 1;
  let swipeStartX = 0;
  let swipeStartY = 0;

  const pointerDistance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  if (artWrap) {
    artWrap.addEventListener("pointerdown", (event) => {
      if (!mobileLayout.matches || drawerOpen()) return;
      if (event.pointerType === "mouse" && event.button !== 0) return;
      artPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (artPointers.size === 1) {
        artGesture = "swipe";
        swipeStartX = event.clientX;
        swipeStartY = event.clientY;
      }
      if (artPointers.size === 2) {
        const points = Array.from(artPointers.values());
        pinchStartDistance = pointerDistance(points[0], points[1]);
        pinchStartZoom = zoom;
        artGesture = "pinch";
        artZoom.classList.add("is-pinching");
      }
      try { artWrap.setPointerCapture(event.pointerId); } catch {}
      event.preventDefault();
    }, { passive: false });

    artWrap.addEventListener("pointermove", (event) => {
      if (!artPointers.has(event.pointerId)) return;
      artPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (artGesture === "pinch" && artPointers.size >= 2) {
        const points = Array.from(artPointers.values());
        const distance = pointerDistance(points[0], points[1]);
        if (pinchStartDistance > 0) setZoom(pinchStartZoom * (distance / pinchStartDistance));
      }
      event.preventDefault();
    }, { passive: false });

    const endArtPointer = (event) => {
      if (!artPointers.has(event.pointerId)) return;
      artPointers.delete(event.pointerId);
      if (artGesture === "swipe" && artPointers.size === 0) {
        const dx = event.clientX - swipeStartX;
        const dy = event.clientY - swipeStartY;
        if (Math.abs(dx) >= 44 && Math.abs(dx) > Math.abs(dy) * 1.25) {
          const next = dx < 0
            ? (activeNode === 6 ? 1 : activeNode + 1)
            : (activeNode === 1 ? 6 : activeNode - 1);
          navigate(activeId, next);
        }
        artGesture = null;
      }
      if (artPointers.size === 0) {
        artGesture = null;
        artZoom.classList.remove("is-pinching");
      }
      event.preventDefault();
    };

    artWrap.addEventListener("pointerup", endArtPointer, { passive: false });
    artWrap.addEventListener("pointercancel", (event) => {
      if (!artPointers.has(event.pointerId)) return;
      artPointers.delete(event.pointerId);
      if (artPointers.size === 0) {
        artGesture = null;
        artZoom.classList.remove("is-pinching");
      }
    });
  }

  window.addEventListener("mousemove", (event) => {
    body.classList.add("ui-awake");
    pointerX = event.clientX;
    pointerY = event.clientY;
    pointerInPanel = event.target instanceof Element && Boolean(event.target.closest(".char-panel"));
    pointerInTopBand = (
      !pointerInPanel &&
      pointerY <= TRIGGER_TOP &&
      pointerX >= window.innerWidth * TRIGGER_LEFT &&
      pointerX <= window.innerWidth * TRIGGER_RIGHT
    );
    body.classList.toggle("sidebar-open", Boolean(inTrigger() || pointerInPanel));
    scheduleHide();
    updateZoomHud();
  });

  if (!mobileLayout.matches) window.addEventListener("mouseleave", hideUI);
  window.addEventListener("pointerdown", () => {
    if (mobileLayout.matches) wakeUI();
  }, { passive: true });

  if (zoomLock) {
    zoomLock.addEventListener("click", () => {
      zoomLocked = !zoomLocked;
      zoomLock.setAttribute("aria-pressed", String(zoomLocked));
      zoomLock.textContent = zoomLocked ? "解锁" : "锁定";
      zoomLock.setAttribute("aria-label", zoomLocked ? "解锁滚轮缩放" : "锁定滚轮缩放");
      updateZoomHud();
    });
  }

  if (zoomReset) {
    zoomReset.addEventListener("click", () => {
      setZoom(1);
      updateZoomHud();
    });
  }

  window.addEventListener("wheel", (event) => {
    if (event.defaultPrevented || event.ctrlKey || !event.deltaY) return;
    if (event.target instanceof Element && event.target.closest(".zoom-hud")) return;
    const rect = art.getBoundingClientRect();
    const inArt = (
      event.clientX >= rect.left && event.clientX <= rect.right &&
      event.clientY >= rect.top && event.clientY <= rect.bottom
    );
    if (!inArt) return;

    event.preventDefault();
    showZoomForWheel();
    if (zoomLocked) return;
    setZoom(zoom + (event.deltaY > 0 ? -ZOOM_STEP : ZOOM_STEP));
  }, { passive: false });

  const focusNodeIfActive = (index) => {
    const active = document.activeElement;
    if (!(active instanceof Element) || !active.closest(".node")) return;
    const target = nodeList.querySelector('.node[data-node="' + index + '"]');
    if (target instanceof HTMLElement) target.focus();
  };

  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      if (drawerOpen()) {
        setDrawer(false, true);
        return;
      }
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      hideUI();
      return;
    }

    if (event.ctrlKey || event.metaKey || event.altKey) return;

    if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      setZoom(zoom + ZOOM_STEP);
      showZoomForWheel();
      return;
    }

    if (event.key === "-" || event.key === "_") {
      event.preventDefault();
      setZoom(zoom - ZOOM_STEP);
      showZoomForWheel();
      return;
    }

    if (event.key === "0") {
      event.preventDefault();
      setZoom(1);
      showZoomForWheel();
      return;
    }

    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      const next = event.key === "ArrowRight"
        ? (activeNode === 6 ? 1 : activeNode + 1)
        : (activeNode === 1 ? 6 : activeNode - 1);
      navigate(activeId, next);
      focusNodeIfActive(next);
      wakeUI();
      return;
    }

    if (/^[1-6]$/.test(event.key)) {
      event.preventDefault();
      const next = Number(event.key);
      navigate(activeId, next);
      focusNodeIfActive(next);
      wakeUI();
    }
  });

  const syncPageVisibility = () => {
    body.classList.toggle("is-hidden", document.hidden);
  };
  document.addEventListener("visibilitychange", syncPageVisibility);
  syncPageVisibility();

  const initial = parseHash();
  if (initial) {
    activeId = initial.id;
    activeNode = initial.node;
  } else {
    const character = getCharacter(activeId);
    activeId = character.id;
    activeNode = getNode(character, activeNode).index;
    setHash(activeId, activeNode, true);
  }
  applyZoom();
  render();
  if (mobileLayout.matches) wakeUI();
})();