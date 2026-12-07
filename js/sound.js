// Tiny WebAudio synth for UI sounds. Off by default; nothing loads until enabled.
let ctx = null;
let enabled = false;
try { enabled = localStorage.getItem("dl-sound") === "on"; } catch {}

function ac() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

export function soundOn() { return enabled; }
export function setSound(on) {
  enabled = !!on;
  try { localStorage.setItem("dl-sound", enabled ? "on" : "off"); } catch {}
  if (enabled) blip(660, 0.08, "sine", 0.05);
  window.dispatchEvent(new CustomEvent("dl:sound", { detail: enabled }));
}

export function blip(freq = 440, dur = 0.06, type = "sine", vol = 0.04, slide = 0) {
  if (!enabled) return;
  try {
    const c = ac();
    const t = c.currentTime;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(c.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  } catch {}
}

export const sfx = {
  hover: () => blip(1200, 0.03, "sine", 0.015),
  click: () => blip(520, 0.07, "triangle", 0.05, 240),
  key: () => blip(1800 + Math.random() * 400, 0.02, "square", 0.008),
  hit: (combo = 0) => blip(660 + Math.min(combo, 20) * 30, 0.09, "triangle", 0.06, 300),
  go: () => blip(988, 0.12, "square", 0.035),
  miss: () => blip(180, 0.16, "sawtooth", 0.03, -80),
  open: () => { blip(440, 0.08, "sine", 0.04, 440); setTimeout(() => blip(880, 0.1, "sine", 0.03), 70); },
  party: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => blip(f, 0.12, "triangle", 0.05), i * 90)),
};
