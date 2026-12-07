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
