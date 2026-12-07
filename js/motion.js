// Global "pause motion" switch (WCAG 2.2.2): stops looping animations site-wide.
let paused = false;
try { paused = localStorage.getItem("dl-motion") === "paused"; } catch {}

export const motionPaused = () => paused;

export function setMotionPaused(v) {
  paused = !!v;
  document.documentElement.classList.toggle("motion-paused", paused);
  try { localStorage.setItem("dl-motion", paused ? "paused" : "on"); } catch {}
  window.dispatchEvent(new CustomEvent("dl:motion", { detail: paused }));
}

// resolves when motion is (or becomes) un-paused
export function whenPlaying() {
  if (!paused) return Promise.resolve();
  return new Promise((r) => {
    const h = (e) => { if (!e.detail) { window.removeEventListener("dl:motion", h); r(); } };
    window.addEventListener("dl:motion", h);
  });
}

document.documentElement.classList.toggle("motion-paused", paused);
