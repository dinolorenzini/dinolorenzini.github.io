// "Flick test": a 30-second click-the-target reflex game drawn on a 2D canvas.
import { sfx } from "./sound.js";

const DURATION = 30000;
const $ = (id) => document.getElementById(id);

export function initGame() {
  const canvas = $("game");
  const ctx = canvas.getContext("2d");
  const overlay = $("g-overlay");
  const ui = { score: $("g-score"), combo: $("g-combo"), acc: $("g-acc"), time: $("g-time"), best: $("g-best") };
  let W = 0, H = 0, dpr = 1;
  let colors = readColors();
  let best = Number(localStorage.getItem("dl-best") || 0);
  ui.best.textContent = best.toLocaleString();

  const S = { state: "idle", t0: 0, score: 0, combo: 0, maxCombo: 0, hits: 0, misses: 0, rt: [], targets: [], fx: [], nextSpawn: 0 };
  let visible = false, raf = 0, last = 0;

  function readColors() {
    const cs = getComputedStyle(document.documentElement);
    return { a1: cs.getPropertyValue("--a1").trim() || "#7aa2ff", a2: cs.getPropertyValue("--a2").trim() || "#b38cff", a3: cs.getPropertyValue("--a3").trim() || "#5fe3d0" };
  }
  window.addEventListener("dl:theme", () => { requestAnimationFrame(() => { colors = readColors(); if (S.state !== "playing") draw(performance.now()); }); });

  function resize() {
    const r = canvas.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = r.width; H = r.height;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw(performance.now());
  }
  new ResizeObserver(resize).observe(canvas);

  new IntersectionObserver((e) => {
    visible = e[0].isIntersecting;
    if (visible) loop();
  }, { threshold: 0.05 }).observe(canvas);

  /* ---------------- game logic ---------------- */
  function progress(now) { return Math.min((now - S.t0) / DURATION, 1); }
  function lifeFor(now) { return 1350 - 650 * progress(now); }
  function radius() { return Math.max(18, Math.min(W, H) * 0.055); }

  function spawn(now) {
    const r = radius();
    const pad = r * 2.4;
    let x, y, tries = 0;
    do {
      x = pad + Math.random() * (W - pad * 2);
      y = pad + Math.random() * (H - pad * 2);
      tries++;
    } while (tries < 12 && S.targets.some((t) => Math.hypot(t.x - x, t.y - y) < r * 3));
    S.targets.push({ x, y, r, born: now, life: lifeFor(now), id: Math.random() });
  }

  function start() {
    S.state = "playing";
    S.t0 = performance.now();
    Object.assign(S, { score: 0, combo: 0, maxCombo: 0, hits: 0, misses: 0, rt: [], targets: [], fx: [], nextSpawn: S.t0 + 400 });
    overlay.hidden = true;
    canvas.focus?.();
    updateHud(S.t0);
    sfx.open();
    loop();
  }

  function end(now) {
    S.state = "over";
    S.targets = [];
    const acc = S.hits + S.misses ? Math.round((S.hits / (S.hits + S.misses)) * 100) : 0;
    const avg = S.rt.length ? Math.round(S.rt.reduce((a, b) => a + b, 0) / S.rt.length) : 0;
    const newBest = S.score > best;
    if (newBest) { best = S.score; try { localStorage.setItem("dl-best", String(best)); } catch {} }
    ui.best.textContent = best.toLocaleString();
    $("g-kicker").textContent = newBest ? "New personal best" : "Time";
    $("g-title").textContent = S.score.toLocaleString();
    $("g-sub").textContent = `${S.hits} hits · ${acc}% accuracy · ${avg} ms avg reaction · ${S.maxCombo}× best combo`;
    $("g-start").firstChild.textContent = "Play again ";
    overlay.hidden = false;
    if (newBest) window.dispatchEvent(new CustomEvent("dl:toast", { detail: `New best: ${S.score.toLocaleString()} 🔥` }));
    sfx.party();
    draw(now);
  }

  function hitTest(x, y, now) {
    // newest targets on top
    for (let i = S.targets.length - 1; i >= 0; i--) {
      const t = S.targets[i];
      if (Math.hypot(t.x - x, t.y - y) <= t.r * 1.12) {
        const age = now - t.born;
        const f = age / t.life;
        const label = f < 0.4 ? "FAST" : f < 0.7 ? "NICE" : "OK";
        const mult = f < 0.4 ? 1.5 : f < 0.7 ? 1.0 : 0.6;
        S.combo++; S.maxCombo = Math.max(S.maxCombo, S.combo);
        const pts = Math.round(100 * mult * (1 + Math.min(S.combo, 50) * 0.05));
        S.score += pts; S.hits++; S.rt.push(age);
        S.targets.splice(i, 1);
        burst(t.x, t.y, t.r, now, label, pts);
        sfx.hit(S.combo);
        return true;
      }
    }
    return false;
  }

  function miss(x, y, now, expired = false) {
    S.misses++;
    S.combo = 0;
    S.fx.push({ kind: "miss", x, y, born: now, life: 500, expired });
    sfx.miss();
  }

  function burst(x, y, r, now, label, pts) {
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + Math.random() * 0.3;
      const v = 1.5 + Math.random() * 3.5;
      S.fx.push({ kind: "p", x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, born: now, life: 500 + Math.random() * 300, c: i % 3 });
    }
    S.fx.push({ kind: "ring", x, y, r, born: now, life: 380 });
    S.fx.push({ kind: "label", x, y: y - r - 6, text: `${label} +${pts}`, born: now, life: 700 });
  }

  canvas.addEventListener("pointerdown", (e) => {
    if (S.state !== "playing") return;
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const now = performance.now();
    if (!hitTest(x, y, now)) miss(x, y, now);
    updateHud(now);
  });

  $("g-start").addEventListener("click", start);

  function updateHud(now) {
    ui.score.textContent = S.score.toLocaleString();
    ui.combo.textContent = `${S.combo}×`;
    ui.acc.textContent = S.hits + S.misses ? `${Math.round((S.hits / (S.hits + S.misses)) * 100)}%` : "—";
    const left = S.state === "playing" ? Math.max(0, DURATION - (now - S.t0)) : DURATION;
    ui.time.textContent = (left / 1000).toFixed(1);
  }

  /* ---------------- loop & drawing ---------------- */
  function loop() {
    cancelAnimationFrame(raf);
    const tick = (now) => {
      const dt = Math.min(now - (last || now), 50); last = now;
      if (S.state === "playing") {
        if (now - S.t0 >= DURATION) { end(now); }
        else {
          const maxAlive = 1 + Math.floor(progress(now) * 2.2);
          if (now >= S.nextSpawn && S.targets.length < maxAlive) {
            spawn(now);
            S.nextSpawn = now + 520 - 260 * progress(now);
          }
          for (let i = S.targets.length - 1; i >= 0; i--) {
            const t = S.targets[i];
            if (now - t.born > t.life) { S.targets.splice(i, 1); miss(t.x, t.y, now, true); }
          }
          updateHud(now);
        }
      }
      S.fx = S.fx.filter((f) => now - f.born < f.life);
      S.fx.forEach((f) => { if (f.kind === "p") { f.x += f.vx * dt * 0.06; f.y += f.vy * dt * 0.06; f.vy += 0.004 * dt; } });
      draw(now);
      if (visible && (S.state === "playing" || S.fx.length || S.state === "idle")) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }

  function draw(now) {
    if (!W || !H) return;
    ctx.clearRect(0, 0, W, H);
    // grid
    ctx.strokeStyle = "rgba(255,255,255,0.045)";
    ctx.lineWidth = 1;
    const g = 40;
    ctx.beginPath();
    for (let x = (W % g) / 2; x < W; x += g) { ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, H); }
    for (let y = (H % g) / 2; y < H; y += g) { ctx.moveTo(0, y + 0.5); ctx.lineTo(W, y + 0.5); }
    ctx.stroke();
    // crosshair center
    ctx.strokeStyle = "rgba(255,255,255,0.08)";
    ctx.beginPath(); ctx.moveTo(W / 2 - 8, H / 2); ctx.lineTo(W / 2 + 8, H / 2); ctx.moveTo(W / 2, H / 2 - 8); ctx.lineTo(W / 2, H / 2 + 8); ctx.stroke();

    // idle: floating ghost targets
    if (S.state === "idle") {
      for (let i = 0; i < 4; i++) {
        const tt = now / 1000 + i * 1.7;
        const x = W * (0.2 + 0.6 * (0.5 + 0.5 * Math.sin(tt * 0.5 + i)));
        const y = H * (0.25 + 0.5 * (0.5 + 0.5 * Math.cos(tt * 0.37 + i * 2)));
        drawTarget(x, y, radius() * 0.8, (tt % 1.6) / 1.6, 0.18);
      }
    }

    // targets
    S.targets.forEach((t) => drawTarget(t.x, t.y, t.r, (now - t.born) / t.life, 1));

    // effects
    S.fx.forEach((f) => {
      const p = (now - f.born) / f.life;
      if (f.kind === "p") {
        ctx.globalAlpha = 1 - p;
        ctx.fillStyle = [colors.a1, colors.a2, colors.a3][f.c];
        ctx.beginPath(); ctx.arc(f.x, f.y, 2.6 * (1 - p) + 0.6, 0, Math.PI * 2); ctx.fill();
      } else if (f.kind === "ring") {
        ctx.globalAlpha = 1 - p;
        ctx.strokeStyle = colors.a3; ctx.lineWidth = 3 * (1 - p) + 0.5;
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (1 + p * 1.2), 0, Math.PI * 2); ctx.stroke();
      } else if (f.kind === "label") {
        ctx.globalAlpha = 1 - p * p;
        ctx.fillStyle = "#fff";
        ctx.font = "700 13px 'JetBrains Mono', monospace";
        ctx.textAlign = "center";
        ctx.fillText(f.text, f.x, f.y - p * 24);
      } else if (f.kind === "miss") {
        ctx.globalAlpha = 1 - p;
        ctx.strokeStyle = "#ff5a7a"; ctx.lineWidth = 2;
        const s = 8 + p * 6;
        ctx.beginPath(); ctx.moveTo(f.x - s, f.y - s); ctx.lineTo(f.x + s, f.y + s); ctx.moveTo(f.x + s, f.y - s); ctx.lineTo(f.x - s, f.y + s); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    });
  }

  function drawTarget(x, y, r, f, alpha) {
    f = Math.min(Math.max(f, 0), 1);
    ctx.globalAlpha = alpha * Math.min(1, f * 6); // fade in
    // approach ring
    ctx.strokeStyle = colors.a3; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, r + (1 - f) * r * 2.2, 0, Math.PI * 2); ctx.stroke();
    // glow
    const glow = ctx.createRadialGradient(x, y, r * 0.2, x, y, r * 2);
    glow.addColorStop(0, colors.a2 + "55"); glow.addColorStop(1, "transparent");
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, y, r * 2, 0, Math.PI * 2); ctx.fill();
    // body
    const grd = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
    grd.addColorStop(0, colors.a1); grd.addColorStop(1, colors.a2);
    ctx.fillStyle = grd; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,.9)"; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,.95)"; ctx.beginPath(); ctx.arc(x, y, r * 0.18, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }

  return { start, get state() { return S.state; }, get best() { return best; } };
}
