import { PRESETS, SLIDERS, Tunable, get, set, subscribe } from "./store";

export const NAV_BUTTON_ID = "crt-nav-btn";
const PANEL_ID = "crt-panel";

let panel: HTMLDivElement | null = null;
const sliderEls = new Map<Tunable, HTMLInputElement>();
let enabledEl: HTMLInputElement;
let fsEl: HTMLInputElement;

function build() {
  panel = document.createElement("div");
  panel.id = PANEL_ID;
  panel.style.display = "none";

  const header = document.createElement("div");
  header.className = "crt-panel-head";
  const title = document.createElement("strong");
  title.textContent = "CRT filter";
  const close = document.createElement("button");
  close.textContent = "✕";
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

  // Close on Esc or when clicking elsewhere
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") toggle(false);
  });
  document.addEventListener("mousedown", (e) => {
    const t = e.target as HTMLElement;
    if (panel!.style.display !== "none" && !t.closest("#" + PANEL_ID) && !t.closest("#" + NAV_BUTTON_ID)) {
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

export function toggle(open?: boolean) {
  if (!panel) build();
  const show = open ?? panel!.style.display === "none";
  panel!.style.display = show ? "" : "none";
}
