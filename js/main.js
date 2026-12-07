import { initScene } from "./scene.js";
import { initGame } from "./game.js";
import { initTerminal } from "./terminal.js";
import { renderGitHub, renderContributions } from "./github.js";
import { nextThemeFrom, THEMES, THEME_KEYS, currentThemeKey } from "./themes.js";
import { sfx, setSound, soundOn } from "./sound.js";
import { unlock, initAchievementsUI } from "./achievements.js";
import { motionPaused, setMotionPaused, whenPlaying } from "./motion.js";

const root = document.documentElement;
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const finePointer = matchMedia("(pointer: fine)").matches;
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

document.getElementById("year").textContent = new Date().getFullYear();
if (/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)) $$(".kbd-mod").forEach((k) => (k.textContent = "⌘"));

/* ------------------------------------------------------------------ */
/*  Hero title: split into letters                                     */
/* ------------------------------------------------------------------ */
$$(".split").forEach((word) => {
  const text = word.textContent;
  word.textContent = "";
  [...text].forEach((ch, i) => {
    const s = document.createElement("span");
    s.className = "char";
    s.textContent = ch;
    s.style.setProperty("--i", i + (word.classList.contains("grad-letters") ? 4 : 0));
    word.append(s);
  });
});
function layoutGradLetters() {
  $$(".grad-letters").forEach((w) => {
    const chars = $$(".char", w);
    if (!chars.length) return;
    const first = chars[0].offsetLeft;
    const last = chars[chars.length - 1];
    const width = last.offsetLeft + last.offsetWidth - first;
    chars.forEach((c) => {
      c.style.setProperty("--w", `${width}px`);
      c.style.setProperty("--x", `${first - c.offsetLeft}px`);
    });
  });
}
layoutGradLetters();
addEventListener("resize", layoutGradLetters);
document.fonts?.ready.then(layoutGradLetters);
$$(".char").forEach((c) => {
  c.addEventListener("pointerenter", () => {
    c.classList.add("bump");
    sfx.hover();
    setTimeout(() => c.classList.remove("bump"), 420);
  });
});

/* ------------------------------------------------------------------ */
/*  Text scramble                                                      */
/* ------------------------------------------------------------------ */
const GLYPHS = "!<>-_\\/[]{}—=+*^?#01";
function scramble(el, to, { dur = 700 } = {}) {
  if (reduceMotion) { el.textContent = to; return Promise.resolve(); }
  const from = el.textContent;
  const len = Math.max(from.length, to.length);
  const queue = Array.from({ length: len }, (_, i) => {
    const start = Math.floor(Math.random() * (dur * 0.4));
    return { from: from[i] || "", to: to[i] || "", start, end: start + Math.floor(Math.random() * (dur * 0.6)) };
  });
  return new Promise((resolve) => {
    const t0 = performance.now();
    const tick = (now) => {
      const t = now - t0;
      let done = 0;
      el.replaceChildren(...queue.map((q) => {
        if (t >= q.end) { done++; return document.createTextNode(q.to); }
        if (t >= q.start) { const s = document.createElement("span"); s.className = "glitch"; s.textContent = GLYPHS[(Math.random() * GLYPHS.length) | 0]; return s; }
        return document.createTextNode(q.from);
      }));
      if (done === queue.length) { el.textContent = to; resolve(); } else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

// rotating hero subtitle
const phrases = ["building projects.", "writing Java.", "designing in Figma.", "shipping with AI.", "clicking circles in osu!", "drifting in BeamNG.", "learning every day."];
(async () => {
  const el = $(".rotator");
  if (reduceMotion) return;
  let i = 0;
  await sleep(3200);
  while (true) {
    await whenPlaying();
    i = (i + 1) % phrases.length;
    await scramble(el, phrases[i], { dur: 800 });
    await sleep(2400);
  }
})();

/* ------------------------------------------------------------------ */
/*  Reveal on scroll (+ heading scramble)                              */
/* ------------------------------------------------------------------ */
const io = new IntersectionObserver((entries) => entries.forEach((e) => {
  if (!e.isIntersecting) return;
  e.target.classList.add("in");
  const h = e.target.querySelector?.(".scramble");
  if (h && !h.dataset.done) { h.dataset.done = 1; scramble(h, h.textContent, { dur: 900 }); }
  io.unobserve(e.target);
}), { threshold: 0.12, rootMargin: "0px 0px -40px 0px" });
function observeReveals() {
  $$(".reveal:not(.in)").forEach((el) => {
    const parent = el.parentElement;
    if (parent && /projects|bento|live-grid/.test(parent.className)) {
      el.style.transitionDelay = `${([...parent.children].indexOf(el) % 3) * 90}ms`;
    }
    io.observe(el);
  });
}
observeReveals();
addEventListener("dl:content", observeReveals);

/* ------------------------------------------------------------------ */
/*  About paragraph: words light up as you scroll                      */
/* ------------------------------------------------------------------ */
$$(".scrub").forEach((p) => {
  const hl = new Set(["build", "things.", "Figma,", "AI", "shipping:", "game."]);
  const words = p.textContent.trim().split(/\s+/);
  p.textContent = "";
  const spans = words.map((w, i) => {
    const s = document.createElement("span");
    s.className = "w" + (hl.has(w) ? " hl" : "");
    s.textContent = w;
    p.append(s, i < words.length - 1 ? " " : "");
    return s;
  });
  if (reduceMotion) { spans.forEach((s) => s.classList.add("on")); return; }
  const update = () => {
    const r = p.getBoundingClientRect();
    const prog = (innerHeight * 0.85 - r.top) / (r.height + innerHeight * 0.35);
    const n = Math.round(Math.min(Math.max(prog, 0), 1) * spans.length);
    spans.forEach((s, i) => s.classList.toggle("on", i < n));
  };
  addEventListener("scroll", update, { passive: true });
  update();
});

/* ------------------------------------------------------------------ */
/*  Cards: spotlight + tilt (delegated so live-loaded cards work too)  */
/* ------------------------------------------------------------------ */
document.addEventListener("pointermove", (e) => {
  const card = e.target.closest?.(".card");
  if (!card) return;
  const r = card.getBoundingClientRect();
  const x = e.clientX - r.left, y = e.clientY - r.top;
  card.style.setProperty("--mx", `${x}px`);
  card.style.setProperty("--my", `${y}px`);
  if (finePointer && !reduceMotion && card.classList.contains("tilt")) {
    card.style.transform = `perspective(900px) rotateX(${((y / r.height) - 0.5) * -7}deg) rotateY(${((x / r.width) - 0.5) * 7}deg) translateY(-4px)`;
    card.dataset.tilted = "1";
  }
}, { passive: true });
document.addEventListener("pointerout", (e) => {
  const card = e.target.closest?.(".card.tilt");
  if (card && !card.contains(e.relatedTarget)) { card.style.transform = ""; }
});

// magnetic buttons
if (finePointer && !reduceMotion) {
  $$(".magnetic").forEach((btn) => {
    btn.addEventListener("pointermove", (e) => {
      const r = btn.getBoundingClientRect();
      btn.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * 0.2}px, ${(e.clientY - r.top - r.height / 2) * 0.3}px)`;
    });
    btn.addEventListener("pointerleave", () => { btn.style.transform = ""; });
  });
}

/* ------------------------------------------------------------------ */
/*  Custom cursor                                                       */
/* ------------------------------------------------------------------ */
if (finePointer && !reduceMotion) {
  root.classList.add("has-cursor");
  const cur = $(".cursor"), dot = $(".cursor-dot"), ring = $(".cursor-ring"), label = $(".cursor-label");
  let x = innerWidth / 2, y = innerHeight / 2, rx = x, ry = y;
  addEventListener("pointermove", (e) => { x = e.clientX; y = e.clientY; cur.classList.remove("is-hidden"); }, { passive: true });
  document.addEventListener("pointerleave", () => cur.classList.add("is-hidden"));
  addEventListener("pointerdown", () => cur.classList.add("is-down"));
  addEventListener("pointerup", () => cur.classList.remove("is-down"));
  document.addEventListener("pointerover", (e) => {
    const t = e.target.closest?.("[data-cursor], a, button");
    if (t) { cur.classList.add("is-active"); label.textContent = t.dataset.cursor || "open"; }
    else cur.classList.remove("is-active");
  });
  const loop = () => {
    rx += (x - rx) * 0.18; ry += (y - ry) * 0.18;
    dot.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    ring.style.transform = `translate3d(${rx}px, ${ry}px, 0)`;
    const overBlob = root.classList.contains("blob-hover");
    if (overBlob && !cur.classList.contains("is-active")) { cur.classList.add("is-active", "blob"); label.textContent = root.classList.contains("is-dragging") ? "spin" : "drag"; }
    else if (!overBlob && cur.classList.contains("blob")) { cur.classList.remove("is-active", "blob"); }
    requestAnimationFrame(loop);
  };
  loop();
}

/* ------------------------------------------------------------------ */
/*  Nav: active section, theme, sound                                   */
/* ------------------------------------------------------------------ */
const navLinks = $$(".nav-links a");
const visited = new Set();
const bootAt = performance.now();
const secIO = new IntersectionObserver((entries) => entries.forEach((e) => {
  if (!e.isIntersecting) return;
  navLinks.forEach((a) => a.classList.toggle("active", a.getAttribute("href") === `#${e.target.id}`));
  dispatchEvent(new CustomEvent("dl:section"));
  visited.add(e.target.id);
  if (["about", "projects", "skills", "arcade", "live", "contact"].every((id) => visited.has(id))) unlock("explorer");
  if (e.target.id === "contact" && performance.now() - bootAt < 12000 + (root.classList.contains("is-loading") ? 1500 : 0)) unlock("speedrun");
}), { rootMargin: "-45% 0px -50% 0px" });
$$("main section[id]").forEach((s) => secIO.observe(s));

const toastEl = $(".toast");
let toastT;
function toast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add("show");
  clearTimeout(toastT);
  toastT = setTimeout(() => toastEl.classList.remove("show"), 2400);
}
addEventListener("dl:toast", (e) => toast(e.detail));

$("#theme-btn").addEventListener("click", (e) => {
  const r = e.currentTarget.getBoundingClientRect();
  const k = nextThemeFrom({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
  sfx.click();
  toast(`Theme: ${THEMES[k].name}`);
});
// theme achievements
addEventListener("dl:theme", (e) => {
  unlock("theme");
  let seen = [];
  try { seen = JSON.parse(localStorage.getItem("dl-themes-seen") || "[]"); } catch {}
  if (!seen.includes(e.detail.key)) seen.push(e.detail.key);
  if (!seen.includes("aurora")) seen.push("aurora");
  try { localStorage.setItem("dl-themes-seen", JSON.stringify(seen)); } catch {}
  if (THEME_KEYS.every((k) => seen.includes(k))) unlock("allthemes");
});
const soundBtn = $("#sound-btn");
const syncSound = () => {
  soundBtn.setAttribute("aria-pressed", String(soundOn()));
  soundBtn.setAttribute("aria-label", soundOn() ? "Turn sound off" : "Turn sound on");
};
soundBtn.addEventListener("click", () => { setSound(!soundOn()); toast(soundOn() ? "Sound on 🔊" : "Sound off"); });
addEventListener("dl:sound", syncSound);
syncSound();
document.addEventListener("pointerover", (e) => { if (e.target.closest?.(".nav a, .nav button, .btn")) sfx.hover(); });

// pause-motion controls (nav icon + footer text button)
const motionBtns = [$("#motion-btn"), $("#motion-foot")];
const syncMotion = () => {
  const label = motionPaused() ? "Play motion" : "Pause motion";
  motionBtns[0].setAttribute("aria-label", label);
  motionBtns[1].textContent = label;
};
motionBtns.forEach((b) => b.addEventListener("click", () => {
  setMotionPaused(!motionPaused());
  toast(motionPaused() ? "Motion paused ⏸" : "Motion on ▶");
}));
addEventListener("dl:motion", syncMotion);
syncMotion();

// sliding pill behind nav links
const navWrap = $(".nav-links"), pill = $(".nav-pill");
function movePill(a) {
  if (!a) { pill.style.opacity = "0"; return; }
  pill.style.opacity = "1";
  pill.style.width = `${a.offsetWidth}px`;
  pill.style.translate = `${a.offsetLeft}px 0`;
}
navLinks.forEach((a) => a.addEventListener("pointerenter", () => movePill(a)));
navWrap.addEventListener("pointerleave", () => movePill($(".nav-links a.active")));
addEventListener("dl:section", () => { if (!navWrap.matches(":hover")) movePill($(".nav-links a.active")); });

// scroll progress fallback (CSS scroll-driven animation handles supporting browsers)
if (!CSS.supports("animation-timeline", "scroll()") && !reduceMotion) {
  const bar = $("#progress");
  addEventListener("scroll", () => {
    const max = document.documentElement.scrollHeight - innerHeight;
    bar.style.transform = `scaleX(${max > 0 ? scrollY / max : 0})`;
  }, { passive: true });
}

/* ------------------------------------------------------------------ */
/*  Skills bento animations                                             */
/* ------------------------------------------------------------------ */
const JAVA = [
  ['<span class="k">public class</span> <span class="t">Player</span> {'],
  ['  <span class="k">private int</span> score = <span class="n">0</span>;'],
  [''],
  ['  <span class="k">void</span> <span class="f">hit</span>(<span class="k">int</span> combo) {'],
  ['    score += <span class="n">100</span> * combo;  <span class="c">// stack it up</span>'],
  ['    System.out.<span class="f">println</span>(<span class="s">"gg: "</span> + score);'],
  ['  }'],
  ['}'],
].map((l) => l[0]);

function typeHTMLLines(el, lines, { speed = 18 } = {}) {
  // types visible characters while keeping the syntax-highlight spans
  return new Promise(async (resolve) => {
    let html = "";
    for (const line of lines) {
      const tmp = document.createElement("div"); tmp.innerHTML = line;
      const walk = async (node, into) => {
        for (const child of [...node.childNodes]) {
          if (child.nodeType === 3) {
            for (const ch of child.textContent) { into.append(ch); await sleep(speed); }
          } else {
            const clone = child.cloneNode(false); into.append(clone); await walk(child, clone);
          }
        }
      };
      const lineEl = document.createElement("span");
      el.append(lineEl);
      await walk(tmp, lineEl);
      el.append("\n");
      await sleep(speed * 4);
    }
    resolve();
  });
}

const once = (el, fn) => {
  const o = new IntersectionObserver((e) => { if (e[0].isIntersecting) { o.disconnect(); fn(); } }, { threshold: 0.35 });
  o.observe(el);
};
once($(".b-java"), async () => {
  const code = $("#type-java");
  if (reduceMotion) { code.innerHTML = JAVA.join("\n"); return; }
  while (true) {
    await whenPlaying();
    code.textContent = "";
    await typeHTMLLines(code, JAVA, { speed: 22 });
    await sleep(4000);
  }
});

let clicks = 0;
$("#demo-btn").addEventListener("click", (e) => {
  clicks++;
  $("#demo-count").textContent = `clicked ${clicks}×${clicks >= 10 ? " 🔥" : ""}`;
  sfx.click();
  if (clicks === 25) { toast("ok you really like that button"); unlock("masher"); }
  burstAt(e.clientX, e.clientY);
});

// Figma: multiplayer cursor moving between shapes
once($(".b-figma"), () => {
  const shapes = [".fg-a", ".fg-b", ".fg-c"].map((s) => $(s));
  const sel = $(".fg-select"), cursorEl = $(".fg-cursor"), fig = $(".figma");
  let i = 0;
  const step = () => {
    const s = shapes[i % shapes.length];
    const fr = fig.getBoundingClientRect(), r = s.getBoundingClientRect(), fRect = $(".fg-frame").getBoundingClientRect();
    cursorEl.style.left = `${r.left - fr.left + r.width * 0.7}px`;
    cursorEl.style.top = `${r.top - fr.top + r.height * 0.6}px`;
    setTimeout(() => {
      sel.style.left = `${r.left - fRect.left - 2}px`; sel.style.top = `${r.top - fRect.top - 2}px`;
      sel.style.width = `${r.width + 4}px`; sel.style.height = `${r.height + 4}px`;
    }, 650);
    i++;
  };
  step();
  if (!reduceMotion) setInterval(() => { if (!motionPaused()) step(); }, 2000);
});

// AI prompt typing → response chips
once($(".b-ai"), async () => {
  const prompt = $("#type-ai"), out = $("#ai-out");
  const runs = [
    ["make my portfolio look insane", ["3D shader hero ✓", "particle morph ✓", "terminal ✓", "mini-game ✓"]],
    ["explain Java interfaces like I'm busy", ["a contract", "classes promise methods", "implements = signs it"]],
    ["design a clean dark UI", ["near-black bg", "one accent gradient", "big type", "glass cards"]],
  ];
  let k = 0;
  while (true) {
    await whenPlaying();
    const [p, chips] = runs[k++ % runs.length];
    prompt.textContent = ""; out.replaceChildren();
    for (const ch of p) { prompt.textContent += ch; await sleep(reduceMotion ? 0 : 38); }
    await sleep(500);
    for (const c of chips) {
      const s = document.createElement("span"); s.className = "ai-chip"; s.textContent = c; out.append(s);
      await sleep(reduceMotion ? 0 : 280);
    }
    if (reduceMotion) return;
    await sleep(3600);
  }
});

/* ------------------------------------------------------------------ */
/*  DOM confetti burst                                                  */
/* ------------------------------------------------------------------ */
function burstAt(x, y, n = 14) {
  if (reduceMotion) return;
  const cs = getComputedStyle(root);
  const cols = ["--a1", "--a2", "--a3"].map((v) => cs.getPropertyValue(v).trim());
  for (let i = 0; i < n; i++) {
    const p = document.createElement("i");
    const a = Math.random() * Math.PI * 2, d = 40 + Math.random() * 70;
    p.style.cssText = `position:fixed;left:${x}px;top:${y}px;width:6px;height:6px;border-radius:2px;z-index:95;pointer-events:none;background:${cols[i % 3]}`;
    document.body.append(p);
    p.animate([
      { transform: "translate(-50%,-50%) rotate(0)", opacity: 1 },
      { transform: `translate(${Math.cos(a) * d - 3}px, ${Math.sin(a) * d + 30}px) rotate(${Math.random() * 540}deg)`, opacity: 0 },
    ], { duration: 700 + Math.random() * 400, easing: "cubic-bezier(.2,.8,.3,1)" }).onfinish = () => p.remove();
  }
}

/* ------------------------------------------------------------------ */
/*  Boot: scene, game, terminal, GitHub, loader                         */
/* ------------------------------------------------------------------ */
const scene = initScene(document.getElementById("scene"));
const game = initGame();

function party() {
  root.classList.add("party");
  scene.setParty(6);
  sfx.party();
  toast("🎉 Cheat code activated");
  for (let i = 0; i < 6; i++) setTimeout(() => burstAt(Math.random() * innerWidth, Math.random() * innerHeight * 0.7, 20), i * 180);
  setTimeout(() => root.classList.remove("party"), 6000);
}
const achUI = initAchievementsUI();
initTerminal({ game, party, openAchievements: achUI.open });
addEventListener("dl:spin", () => unlock("spin"));
addEventListener("dl:pulse5", () => unlock("pulse"));
addEventListener("scroll", () => {
  if (innerHeight + scrollY >= document.documentElement.scrollHeight - 40) unlock("bottom");
}, { passive: true });

// konami code
const KONAMI = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"];
let kIdx = 0;
addEventListener("keydown", (e) => {
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  kIdx = k === KONAMI[kIdx] ? kIdx + 1 : (k === KONAMI[0] ? 1 : 0);
  if (kIdx === KONAMI.length) { kIdx = 0; party(); unlock("konami"); }
});

renderGitHub();
renderContributions();
setTimeout(() => unlock("arrive"), root.classList.contains("is-loading") ? 3200 : 1800);

/* ------------------------------------------------------------------ */
/*  Kinetic band: drifts on its own, speeds up / reverses with scroll   */
/* ------------------------------------------------------------------ */
(() => {
  const tracks = $$(".band-track");
  if (!tracks.length || reduceMotion) return;
  tracks.forEach((t) => t.append(...[...t.children].map((c) => c.cloneNode(true))));
  const state = tracks.map(() => ({ x: 0 }));
  let lastY = scrollY, boost = 0, dirSign = 1, visible = false;
  new IntersectionObserver((e) => { visible = e[0].isIntersecting; }).observe($(".band"));
  const tick = () => {
    const dy = scrollY - lastY; lastY = scrollY;
    if (dy) dirSign = Math.sign(dy);
    boost += (Math.min(Math.abs(dy), 80) - boost) * 0.1;
    if (visible && !motionPaused()) {
      tracks.forEach((t, i) => {
        const half = t.scrollWidth / 2;
        const dir = Number(t.dataset.dir) * dirSign;
        state[i].x -= (0.6 + boost * 0.35) * dir;
        if (state[i].x <= -half) state[i].x += half;
        if (state[i].x > 0) state[i].x -= half;
        t.style.transform = `translate3d(${state[i].x}px,0,0) skewX(${Math.max(-12, Math.min(12, -dy * 0.25 * Number(t.dataset.dir)))}deg)`;
      });
    }
    requestAnimationFrame(tick);
  };
  tick();
})();

// tab title easter egg
const baseTitle = document.title;
document.addEventListener("visibilitychange", () => { document.title = document.hidden ? "👀 come back… · Dino" : baseTitle; });

// loader
(async () => {
  const loading = root.classList.contains("is-loading");
  if (loading) {
    const num = $("#loader-num"), bar = $("#loader-bar");
    const minTime = sleep(1300);
    let p = 0, target = 0;
    const done = Promise.all([scene.ready, document.fonts?.ready, minTime]).then(() => { target = 100; });
    const tick = () => {
      if (target < 100) target = Math.min(target + Math.random() * 2.2, 92);
      p += (target - p) * 0.12;
      if (target === 100 && p > 99.5) p = 100;
      num.textContent = String(Math.floor(p)).padStart(3, "0");
      bar.style.transform = `scaleX(${p / 100})`;
      if (p < 100) requestAnimationFrame(tick);
    };
    tick();
    await Promise.race([done, sleep(5000)]);
    target = 100;
    while (p < 100) await sleep(30);
    await sleep(150);
    root.classList.add("loaded");
    try { sessionStorage.setItem("dl-intro", "1"); } catch {}
    setTimeout(() => root.classList.add("ready"), 250);
    setTimeout(() => root.classList.add("settled"), 2200);
    setTimeout(() => root.classList.remove("is-loading", "loaded"), 1300);
  } else {
    requestAnimationFrame(() => root.classList.add("ready"));
    setTimeout(() => root.classList.add("settled"), 2000);
  }
})();

console.log(
  "%c DL %c hey, you opened the console 👀 press Ctrl+K (or ⌘K) for the terminal. try 'neofetch'.",
  `background:linear-gradient(90deg,${THEMES[currentThemeKey()].a1},${THEMES[currentThemeKey()].a2});color:#000;font-weight:900;padding:4px 8px;border-radius:4px`,
  "color:#8b8b96"
);
