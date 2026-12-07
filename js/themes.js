// Color themes shared by CSS (via [data-theme]) and the WebGL scene (via events).
export const THEMES = {
  aurora: { name: "Aurora", a1: "#7aa2ff", a2: "#b38cff", a3: "#5fe3d0" },
  ember: { name: "Ember", a1: "#ff7a45", a2: "#ff3d6e", a3: "#ffc857" },
  matrix: { name: "Matrix", a1: "#39ff88", a2: "#00c2a8", a3: "#c6ff4d" },
  sakura: { name: "Sakura", a1: "#ff8fc7", a2: "#c3a0ff", a3: "#ffd1e8" },
  ice: { name: "Ice", a1: "#9be7ff", a2: "#5b8cff", a3: "#e8f6ff" },
};
export const THEME_KEYS = Object.keys(THEMES);

export function currentThemeKey() {
  const k = document.documentElement.dataset.theme;
  return THEMES[k] ? k : "aurora";
}

export function applyTheme(key, { persist = true } = {}) {
  if (!THEMES[key]) return false;
  if (key === "aurora") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = key;
  if (persist) {
    try { localStorage.setItem("dl-theme", key); } catch {}
  }
  window.dispatchEvent(new CustomEvent("dl:theme", { detail: { key, ...THEMES[key] } }));
  return true;
}

export function nextTheme() {
  const i = THEME_KEYS.indexOf(currentThemeKey());
  const key = THEME_KEYS[(i + 1) % THEME_KEYS.length];
  applyTheme(key);
  return key;
}

// Favicon follows the theme
function setFavicon(t) {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><defs><linearGradient id='g' x1='0' x2='1'><stop offset='0' stop-color='${t.a1}'/><stop offset='1' stop-color='${t.a2}'/></linearGradient></defs><rect width='64' height='64' rx='16' fill='#060608'/><text x='50%' y='56%' text-anchor='middle' dominant-baseline='middle' font-family='Arial' font-weight='800' font-size='30' fill='url(#g)'>DL</text></svg>`;
  const link = document.querySelector("link[rel='icon']");
  if (link) link.href = "data:image/svg+xml," + encodeURIComponent(svg);
}
window.addEventListener("dl:theme", (e) => setFavicon(e.detail));
setFavicon(THEMES[currentThemeKey()]);

// Theme switch with a circular reveal (View Transitions; plain swap where unsupported)
export function switchTheme(key, origin) {
  if (!THEMES[key]) return false;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!document.startViewTransition || reduce) return applyTheme(key);
  const x = origin?.x ?? innerWidth / 2, y = origin?.y ?? innerHeight / 2;
  const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const vt = document.startViewTransition(() => { applyTheme(key); });
  vt.ready.then(() => {
    document.documentElement.animate(
      { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
      { duration: 750, easing: "cubic-bezier(0.22, 1, 0.36, 1)", pseudoElement: "::view-transition-new(root)" }
    );
  }).catch(() => {});
  return true;
}

export function nextThemeFrom(origin) {
  const i = THEME_KEYS.indexOf(currentThemeKey());
  const key = THEME_KEYS[(i + 1) % THEME_KEYS.length];
  switchTheme(key, origin);
  return key;
}
