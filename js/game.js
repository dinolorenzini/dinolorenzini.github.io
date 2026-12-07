// Arcade: two reflex games drawn on one 2D canvas.
//  - Flick: 30 seconds of click-the-target with shrinking approach rings.
//  - Reaction: wait for green, click as fast as you can, 5 rounds.
import { sfx } from "./sound.js";
import { unlock } from "./achievements.js";

const FLICK_MS = 30000;
const ROUNDS = 5;
const $ = (id) => document.getElementById(id);
const buzz = (ms) => { try { navigator.vibrate?.(ms); } catch {} };

export function initGame() {
  const canvas = $("game");
  const ctx = canvas.getContext("2d");
  const overlay = $("g-overlay");
  const hud = [...document.querySelectorAll(".hud > div")].map((d) => ({ label: d.querySelector("span"), val: d.querySelector("b") }));
  let W = 0, H = 0;
  let colors = readColors();
  const store = (k, v) => { try { localStorage.setItem(k, String(v)); } catch {} };
  const best = { flick: Number(localStorage.getItem("dl-best") || 0), reaction: Number(localStorage.getItem("dl-best-rt") || 0) };

  let mode = "flick";
  const S = { state: "idle", t0: 0, score: 0, combo: 0, maxCombo: 0, hits: 0, misses: 0, rt: [], targets: [], fx: [], nextSpawn: 0 };
  const R = { state: "idle", round: 0, goAt: 0, times: [], last: null, msg: "" };
  let visible = false, raf = 0, last = 0, rTimer = 0;

  function readColors() {
    const cs = getComputedStyle(document.documentElement);
    return { a1: cs.getPropertyValue("--a1").trim() || "#7aa2ff", a2: cs.getPropertyValue("--a2").trim() || "#b38cff", a3: cs.getPropertyValue("--a3").trim() || "#5fe3d0" };
  }
  window.addEventListener("dl:theme", () => requestAnimationFrame(() => { colors = readColors(); draw(performance.now()); }));

  function resize() {
    const r = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = r.width; H = r.height;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw(performance.now());
  }
  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver((e) => { visible = e[0].isIntersecting; if (visible) loop(); }, { threshold: 0.05 }).observe(canvas);

  /* ---------------- mode switch ---------------- */
  const tabs = [...document.querySelectorAll(".mode-tab")];
  function setMode(m) {
    if (S.state === "playing" || R.state === "wait" || R.state === "go") return;
    mode = m;
    tabs.forEach((t) => t.setAttribute("aria-selected", String(t.dataset.mode === m)));
    S.state = "idle"; R.state = "idle";
    showOverlay(m === "flick"
      ? { kicker: "Flick test · 30s", title: "Ready?", sub: "Hit targets fast for more points. Missing breaks your combo.", btn: "Start" }
      : { kicker: `Reaction test · ${ROUNDS} rounds`, title: "Wait for green", sub: "When the arena turns green, click as fast as you can. Clicking early costs you the round.", btn: "Start" });
    updateHud(performance.now());
    loop();
  }
  tabs.forEach((t) => t.addEventListener("click", () => { setMode(t.dataset.mode); sfx.click(); }));

  function showOverlay({ kicker, title, sub, btn }) {
    $("g-kicker").textContent = kicker; $("g-title").textContent = title; $("g-sub").textContent = sub;
    $("g-start").firstChild.textContent = btn + " ";
    overlay.hidden = false;
  }

  function updateHud(now) {
    const set = (i, l, v) => { hud[i].label.textContent = l; hud[i].val.textContent = v; };
    if (mode === "flick") {
      set(0, "Score", S.score.toLocaleString());
      set(1, "Combo", `${S.combo}×`);
      set(2, "Accuracy", S.hits + S.misses ? `${Math.round((S.hits / (S.hits + S.misses)) * 100)}%` : "—");
      set(3, "Time", ((S.state === "playing" ? Math.max(0, FLICK_MS - (now - S.t0)) : FLICK_MS) / 1000).toFixed(1));
      set(4, "Best", best.flick.toLocaleString());
    } else {
      const ok = R.times.filter((t) => t > 0);
      set(0, "Round", `${Math.min(R.round + (R.state === "wait" || R.state === "go" ? 1 : 0), ROUNDS)}/${ROUNDS}`);
      set(1, "Last", R.last == null ? "—" : R.last < 0 ? "early" : `${R.last} ms`);
      set(2, "Average", ok.length ? `${Math.round(ok.reduce((a, b) => a + b, 0) / ok.length)} ms` : "—");
      set(3, "Fastest", ok.length ? `${Math.min(...ok)} ms` : "—");
      set(4, "Best avg", best.reaction ? `${best.reaction} ms` : "—");
    }
  }

  /* ---------------- flick ---------------- */
  const progress = (now) => Math.min((now - S.t0) / FLICK_MS, 1);
  const radius = () => Math.max(18, Math.min(W, H) * 0.055);

  function spawn(now) {
    const r = radius(), pad = r * 2.4;
    let x, y, tries = 0;
    do { x = pad + Math.random() * (W - pad * 2); y = pad + Math.random() * (H - pad * 2); tries++; }
    while (tries < 12 && S.targets.some((t) => Math.hypot(t.x - x, t.y - y) < r * 3));
    S.targets.push({ x, y, r, born: now, life: 1350 - 650 * progress(now) });
  }

  function startFlick() {
    const now = performance.now();
    Object.assign(S, { state: "playing", t0: now, score: 0, combo: 0, maxCombo: 0, hits: 0, misses: 0, rt: [], targets: [], fx: [], nextSpawn: now + 400 });
    overlay.hidden = true;
    sfx.open();
    loop();
  }

  function endFlick(now) {
    S.state = "over"; S.targets = [];
    const acc = S.hits + S.misses ? Math.round((S.hits / (S.hits + S.misses)) * 100) : 0;
    const avg = S.rt.length ? Math.round(S.rt.reduce((a, b) => a + b, 0) / S.rt.length) : 0;
    const isBest = S.score > best.flick;
    if (isBest) { best.flick = S.score; store("dl-best", best.flick); }
    unlock("flick");
    if (S.score >= 6000) unlock("cracked");
    showOverlay({
      kicker: isBest ? "New personal best" : "Time",
      title: S.score.toLocaleString(),
      sub: `${S.hits} hits · ${acc}% accuracy · ${avg} ms avg · ${S.maxCombo}× best combo`,
      btn: "Play again",
    });
    if (isBest && S.score > 0) window.dispatchEvent(new CustomEvent("dl:toast", { detail: `New best: ${S.score.toLocaleString()} 🔥` }));
    sfx.party();
    updateHud(now);
  }

  function flickDown(x, y, now) {
    for (let i = S.targets.length - 1; i >= 0; i--) {
      const t = S.targets[i];
      if (Math.hypot(t.x - x, t.y - y) <= t.r * 1.12) {
        const age = now - t.born, f = age / t.life;
        const label = f < 0.4 ? "FAST" : f < 0.7 ? "NICE" : "OK";
        const mult = f < 0.4 ? 1.5 : f < 0.7 ? 1 : 0.6;
        S.combo++; S.maxCombo = Math.max(S.maxCombo, S.combo);
        const pts = Math.round(100 * mult * (1 + Math.min(S.combo, 50) * 0.05));
        S.score += pts; S.hits++; S.rt.push(age);
        S.targets.splice(i, 1);
        burst(t.x, t.y, t.r, now, `${label} +${pts}`);
        sfx.hit(S.combo); buzz(8);
        return;
      }
    }
    missFx(x, y, now);
  }

  function missFx(x, y, now) {
    S.misses++; S.combo = 0;
    S.fx.push({ kind: "miss", x, y, born: now, life: 500 });
    sfx.miss(); buzz(30);
  }

  function burst(x, y, r, now, text) {
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + Math.random() * 0.3, v = 1.5 + Math.random() * 3.5;
      S.fx.push({ kind: "p", x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, born: now, life: 500 + Math.random() * 300, c: i % 3 });
    }
    S.fx.push({ kind: "ring", x, y, r, born: now, life: 380 });
    if (text) S.fx.push({ kind: "label", x, y: y - r - 6, text, born: now, life: 700 });
  }

  /* ---------------- reaction ---------------- */
  function startReaction() {
    Object.assign(R, { state: "idle", round: 0, times: [], last: null });
    overlay.hidden = true;
    sfx.open();
    armRound();
  }
  function armRound() {
    clearTimeout(rTimer);
    R.state = "wait";
    R.msg = "Wait for green…";
    const delay = 1300 + Math.random() * 2700;
    rTimer = setTimeout(() => { R.state = "go"; R.goAt = performance.now(); sfx.go(); draw(R.goAt); }, delay);
    updateHud(performance.now());
    loop();
  }
  function reactionDown(now) {
    if (R.state === "wait") {
      clearTimeout(rTimer);
      R.last = -1; R.times.push(-1);
      R.state = "early"; R.msg = "Too soon!";
      sfx.miss(); buzz(40);
      nextRound();
    } else if (R.state === "go") {
      const ms = Math.round(now - R.goAt);
      R.last = ms; R.times.push(ms);
      R.state = "result"; R.msg = `${ms} ms`;
      sfx.hit(ms < 250 ? 20 : 5); buzz(10);
      burst(W / 2, H / 2, 40, now, ms < 200 ? "INHUMAN" : ms < 250 ? "CRACKED" : ms < 320 ? "NICE" : "OK");
      nextRound();
    }
    updateHud(now);
  }
  function nextRound() {
    R.round++;
    if (R.round >= ROUNDS) { setTimeout(endReaction, 900); return; }
    setTimeout(() => { if (R.state === "early" || R.state === "result") armRound(); }, 1100);
  }
  function endReaction() {
    R.state = "over";
    const ok = R.times.filter((t) => t > 0);
    const avg = ok.length ? Math.round(ok.reduce((a, b) => a + b, 0) / ok.length) : 0;
    const early = R.times.filter((t) => t < 0).length;
    const isBest = ok.length >= 3 && avg > 0 && (!best.reaction || avg < best.reaction);
    if (isBest) { best.reaction = avg; store("dl-best-rt", avg); }
    if (ok.length >= 3 && avg < 280) unlock("lightning");
    showOverlay({
      kicker: isBest ? "New personal best" : "Results",
      title: avg ? `${avg} ms` : "No hits",
      sub: `${ok.length} clean rounds · ${early} early · fastest ${ok.length ? Math.min(...ok) : "—"} ms${avg && avg < 250 ? " · pro-level reflexes" : ""}`,
      btn: "Try again",
    });
    if (isBest) window.dispatchEvent(new CustomEvent("dl:toast", { detail: `New best average: ${avg} ms ⚡` }));
    sfx.party();
    updateHud(performance.now());
    draw(performance.now());
  }

  /* ---------------- input ---------------- */
  canvas.addEventListener("pointerdown", (e) => {
    const now = performance.now();
    if (mode === "flick") {
      if (S.state !== "playing") return;
      e.preventDefault();
      const r = canvas.getBoundingClientRect();
      flickDown(e.clientX - r.left, e.clientY - r.top, now);
      updateHud(now);
    } else {
      if (R.state === "idle" || R.state === "over") return;
      e.preventDefault();
      reactionDown(now);
    }
  });
  $("g-start").addEventListener("click", () => (mode === "flick" ? startFlick() : startReaction()));

  /* ---------------- loop ---------------- */
  function loop() {
    cancelAnimationFrame(raf);
    const tick = (now) => {
      const dt = Math.min(now - (last || now), 50); last = now;
      if (mode === "flick" && S.state === "playing") {
        if (now - S.t0 >= FLICK_MS) endFlick(now);
        else {
          const maxAlive = 1 + Math.floor(progress(now) * 2.2);
          if (now >= S.nextSpawn && S.targets.length < maxAlive) { spawn(now); S.nextSpawn = now + 520 - 260 * progress(now); }
          for (let i = S.targets.length - 1; i >= 0; i--) {
            const t = S.targets[i];
            if (now - t.born > t.life) { S.targets.splice(i, 1); missFx(t.x, t.y, now); }
          }
          updateHud(now);
        }
      }
      S.fx = S.fx.filter((f) => now - f.born < f.life);
      S.fx.forEach((f) => { if (f.kind === "p") { f.x += f.vx * dt * 0.06; f.y += f.vy * dt * 0.06; f.vy += 0.004 * dt; } });
      draw(now);
      const playing = (mode === "flick" && S.state === "playing") || (mode === "reaction" && /^(wait|go|early|result)$/.test(R.state));
      const idleAnim = mode === "flick" && S.state === "idle" && !document.documentElement.classList.contains("motion-paused");
      if (visible && (playing || S.fx.length || idleAnim)) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }
  window.addEventListener("dl:motion", () => loop());

  /* ---------------- drawing ---------------- */
  function grid() {
    ctx.strokeStyle = "rgba(255,255,255,0.045)"; ctx.lineWidth = 1;
    const g = 40;
    ctx.beginPath();
    for (let x = (W % g) / 2; x < W; x += g) { ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, H); }
    for (let y = (H % g) / 2; y < H; y += g) { ctx.moveTo(0, y + 0.5); ctx.lineTo(W, y + 0.5); }
    ctx.stroke();
  }

  function draw(now) {
    if (!W || !H) return;
    ctx.clearRect(0, 0, W, H);
    if (mode === "reaction" && R.state !== "idle") {
      const bg = { wait: "rgba(255,77,109,0.16)", go: "rgba(43,212,125,0.55)", early: "rgba(255,77,109,0.3)", result: "rgba(255,255,255,0.04)", over: "rgba(255,255,255,0.02)" }[R.state];
      ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
      grid();
      if (R.state !== "over") {
        ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.font = `800 ${Math.min(W * 0.09, 64)}px Inter, system-ui, sans-serif`;
        ctx.fillText(R.state === "go" ? "CLICK!" : R.msg, W / 2, H / 2);
        ctx.font = "500 13px 'JetBrains Mono', monospace"; ctx.fillStyle = "rgba(255,255,255,.6)";
        ctx.fillText(`round ${Math.min(R.round + (R.state === "wait" || R.state === "go" ? 1 : 0), ROUNDS)} / ${ROUNDS}`, W / 2, H / 2 + 50);
      }
    } else {
      grid();
      ctx.strokeStyle = "rgba(255,255,255,0.08)";
      ctx.beginPath(); ctx.moveTo(W / 2 - 8, H / 2); ctx.lineTo(W / 2 + 8, H / 2); ctx.moveTo(W / 2, H / 2 - 8); ctx.lineTo(W / 2, H / 2 + 8); ctx.stroke();
      if (mode === "flick" && S.state === "idle") {
        for (let i = 0; i < 4; i++) {
          const tt = now / 1000 + i * 1.7;
          const x = W * (0.2 + 0.6 * (0.5 + 0.5 * Math.sin(tt * 0.5 + i)));
          const y = H * (0.25 + 0.5 * (0.5 + 0.5 * Math.cos(tt * 0.37 + i * 2)));
          drawTarget(x, y, radius() * 0.8, (tt % 1.6) / 1.6, 0.18);
        }
      }
      S.targets.forEach((t) => drawTarget(t.x, t.y, t.r, (now - t.born) / t.life, 1));
    }
    S.fx.forEach((f) => {
      const p = (now - f.born) / f.life;
      ctx.globalAlpha = Math.max(0, 1 - p);
      if (f.kind === "p") {
        ctx.fillStyle = [colors.a1, colors.a2, colors.a3][f.c];
        ctx.beginPath(); ctx.arc(f.x, f.y, 2.6 * (1 - p) + 0.6, 0, Math.PI * 2); ctx.fill();
      } else if (f.kind === "ring") {
        ctx.strokeStyle = colors.a3; ctx.lineWidth = 3 * (1 - p) + 0.5;
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (1 + p * 1.2), 0, Math.PI * 2); ctx.stroke();
      } else if (f.kind === "label") {
        ctx.globalAlpha = 1 - p * p; ctx.fillStyle = "#fff"; ctx.textBaseline = "alphabetic";
        ctx.font = "700 13px 'JetBrains Mono', monospace"; ctx.textAlign = "center";
        ctx.fillText(f.text, f.x, f.y - p * 24);
      } else if (f.kind === "miss") {
        ctx.strokeStyle = "#ff5a7a"; ctx.lineWidth = 2;
        const s = 8 + p * 6;
        ctx.beginPath(); ctx.moveTo(f.x - s, f.y - s); ctx.lineTo(f.x + s, f.y + s); ctx.moveTo(f.x + s, f.y - s); ctx.lineTo(f.x - s, f.y + s); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    });
  }

  function drawTarget(x, y, r, f, alpha) {
    f = Math.min(Math.max(f, 0), 1);
    ctx.globalAlpha = alpha * Math.min(1, f * 6);
    ctx.strokeStyle = colors.a3; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, r + (1 - f) * r * 2.2, 0, Math.PI * 2); ctx.stroke();
    const glow = ctx.createRadialGradient(x, y, r * 0.2, x, y, r * 2);
    glow.addColorStop(0, colors.a2 + "55"); glow.addColorStop(1, "transparent");
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, y, r * 2, 0, Math.PI * 2); ctx.fill();
    const grd = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
    grd.addColorStop(0, colors.a1); grd.addColorStop(1, colors.a2);
    ctx.fillStyle = grd; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,.9)"; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,.95)"; ctx.beginPath(); ctx.arc(x, y, r * 0.18, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }

  updateHud(performance.now());
  return {
    start(m = "flick") { setMode(m); m === "flick" ? startFlick() : startReaction(); },
    get best() { return best.flick; },
    get bestReaction() { return best.reaction; },
  };
}
