(function () {
  'use strict';

  const React = PluginApi.React;
  const h = React.createElement;
  const Fragment = React.Fragment;
  const lib = PluginApi.libraries ?? {};

  const SLIDERS = [
    { key: "scanlines", label: "Scanlines" },
    { key: "glow", label: "Glow" },
    { key: "mask", label: "RGB mask" },
    { key: "vignette", label: "Vignette" },
    { key: "flicker", label: "Flicker" },
    { key: "roll", label: "Rolling bar" }
  ];
  const PRESETS = {
    Subtle: { scanlines: 30, glow: 25, mask: 10, vignette: 30, flicker: 0, roll: 0 },
    Classic: { scanlines: 60, glow: 40, mask: 25, vignette: 50, flicker: 25, roll: 30 },
    Heavy: { scanlines: 90, glow: 70, mask: 50, vignette: 80, flicker: 50, roll: 60 }
  };
  const KEY = "crt:settings";
  const DEFAULTS = { enabled: true, hideInFullscreen: true, ...PRESETS.Classic };
  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) return { ...DEFAULTS, ...JSON.parse(raw) };
    } catch {
    }
    return { ...DEFAULTS };
  }
  let state = load();
  const listeners = /* @__PURE__ */ new Set();
  const get = () => state;
  function set(patch) {
    state = { ...state, ...patch };
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
    }
    listeners.forEach((l) => l(state));
  }
  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  const LAYERS = ["glow", "mask", "scan", "vignette", "roll", "flicker"];
  const NO_CHILDREN = ["VIDEO", "IFRAME", "IMG", "CANVAS"];
  let root;
  let dissolved = false;
  let lastHideSetting = true;
  function apply(s) {
    root.style.display = s.enabled ? "" : "none";
    const v = (n) => String(n / 100);
    root.style.setProperty("--crt-scan", v(s.scanlines));
    root.style.setProperty("--crt-glow", v(s.glow));
    root.style.setProperty("--crt-mask", v(s.mask));
    root.style.setProperty("--crt-vig", v(s.vignette));
    root.style.setProperty("--crt-flicker", v(s.flicker));
    root.style.setProperty("--crt-roll", v(s.roll));
    const show = (name, on) => {
      const el = root.querySelector(".crt-" + name);
      if (el) el.style.display = on ? "" : "none";
    };
    show("glow", s.glow > 0);
    show("scan", s.scanlines > 0);
    show("mask", s.mask > 0);
    show("vignette", s.vignette > 0);
    show("roll", s.roll > 0);
    show("flicker", s.flicker > 0);
    if (s.hideInFullscreen !== lastHideSetting) {
      lastHideSetting = s.hideInFullscreen;
      onFullscreenChange();
    }
  }
  function dissolve(dir) {
    root.classList.remove("crt-out", "crt-in", "crt-gone");
    void root.offsetWidth;
    root.classList.add(dir === "out" ? "crt-out" : "crt-in");
    dissolved = dir === "out";
  }
  function onFullscreenChange() {
    const fs = document.fullscreenElement;
    if (fs) {
      const host = !NO_CHILDREN.includes(fs.tagName) ? fs : document.body;
      if (root.parentElement !== host) host.appendChild(root);
      if (get().hideInFullscreen) {
        if (!dissolved) dissolve("out");
      } else if (dissolved) {
        dissolve("in");
      }
    } else {
      if (root.parentElement !== document.body) document.body.appendChild(root);
      if (dissolved) dissolve("in");
    }
  }
  function initOverlay() {
    root = document.createElement("div");
    root.id = "crt-root";
    root.setAttribute("aria-hidden", "true");
    for (const name of LAYERS) {
      const layer = document.createElement("div");
      layer.className = "crt-layer crt-" + name;
      root.appendChild(layer);
    }
    root.addEventListener("animationend", (e) => {
      if (e.target !== root) return;
      if (root.classList.contains("crt-out")) {
        root.classList.remove("crt-out");
        root.classList.add("crt-gone");
      } else if (root.classList.contains("crt-in")) {
        root.classList.remove("crt-in");
      }
    });
    document.body.appendChild(root);
    lastHideSetting = get().hideInFullscreen;
    subscribe(apply);
    apply(get());
    document.addEventListener("fullscreenchange", onFullscreenChange);
  }

  const NAV_BUTTON_ID = "crt-nav-btn";
  const PANEL_ID = "crt-panel";
  let panel = null;
  const sliderEls = /* @__PURE__ */ new Map();
  let enabledEl;
  let fsEl;
  function build() {
    panel = document.createElement("div");
    panel.id = PANEL_ID;
    panel.style.display = "none";
    const header = document.createElement("div");
    header.className = "crt-panel-head";
    const title = document.createElement("strong");
    title.textContent = "CRT filter";
    const close = document.createElement("button");
    close.textContent = "\u2715";
    close.className = "crt-panel-close";
    close.onclick = () => toggle(false);
    header.append(title, close);
    panel.appendChild(header);
    const enabledLabel = document.createElement("label");
    enabledLabel.className = "crt-panel-row";
    enabledEl = document.createElement("input");
    enabledEl.type = "checkbox";
    enabledEl.onchange = () => set({ enabled: enabledEl.checked });
    enabledLabel.append(enabledEl, " Enabled (Ctrl+Alt+C)");
    panel.appendChild(enabledLabel);
    const fsLabel = document.createElement("label");
    fsLabel.className = "crt-panel-row";
    fsEl = document.createElement("input");
    fsEl.type = "checkbox";
    fsEl.onchange = () => set({ hideInFullscreen: fsEl.checked });
    fsLabel.append(fsEl, " Dissolve in fullscreen");
    panel.appendChild(fsLabel);
    const presets = document.createElement("div");
    presets.className = "crt-panel-presets";
    for (const [name, values] of Object.entries(PRESETS)) {
      const b = document.createElement("button");
      b.textContent = name;
      b.onclick = () => set({ ...values, enabled: true });
      presets.appendChild(b);
    }
    panel.appendChild(presets);
    for (const { key, label } of SLIDERS) {
      const row = document.createElement("label");
      row.className = "crt-panel-row crt-panel-slider";
      const text = document.createElement("span");
      text.textContent = label;
      const input = document.createElement("input");
      input.type = "range";
      input.min = "0";
      input.max = "100";
      input.oninput = () => set({ [key]: Number(input.value) });
      sliderEls.set(key, input);
      row.append(text, input);
      panel.appendChild(row);
    }
    document.body.appendChild(panel);
    subscribe(sync);
    sync();
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") toggle(false);
    });
    document.addEventListener("mousedown", (e) => {
      const t = e.target;
      if (panel.style.display !== "none" && !t.closest("#" + PANEL_ID) && !t.closest("#" + NAV_BUTTON_ID)) {
        toggle(false);
      }
    });
  }
  function sync() {
    const s = get();
    enabledEl.checked = s.enabled;
    fsEl.checked = s.hideInFullscreen;
    for (const [key, el] of sliderEls) el.value = String(s[key]);
  }
  function toggle(open) {
    if (!panel) build();
    const show = open ?? panel.style.display === "none";
    panel.style.display = show ? "" : "none";
  }

  initOverlay();
  window.addEventListener("keydown", (e) => {
    if (e.ctrlKey && e.altKey && e.key.toLowerCase() === "c") {
      set({ enabled: !get().enabled });
      e.preventDefault();
    }
  });
  const Icon = PluginApi.components?.Icon;
  const faTv = lib.FontAwesomeSolid?.faTv;
  PluginApi.patch.before("MainNavBar.MenuItems", (props) => [
    {
      children: /* @__PURE__ */ h(Fragment, null, props.children, /* @__PURE__ */ h("div", { "data-rb-event-key": "crt-filter", className: "col-4 col-sm-3 col-md-2 col-lg-auto nav-link" }, /* @__PURE__ */ h(
        "button",
        {
          type: "button",
          id: NAV_BUTTON_ID,
          className: "minimal p-4 p-xl-2 d-flex d-xl-inline-block flex-column justify-content-between align-items-center btn btn-primary",
          onClick: () => toggle()
        },
        Icon && faTv ? /* @__PURE__ */ h(Icon, { className: "fa-icon nav-menu-icon d-block d-xl-inline mb-2 mb-xl-0", icon: faTv }) : null,
        /* @__PURE__ */ h("span", null, "CRT")
      )))
    }
  ]);

})();
