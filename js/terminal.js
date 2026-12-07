// An in-page terminal opened as a native modal <dialog>.
import { THEMES, THEME_KEYS, switchTheme, currentThemeKey } from "./themes.js";
import { unlock, progress, ACHIEVEMENTS, isUnlocked } from "./achievements.js";
import { motionPaused, setMotionPaused } from "./motion.js";
import { loadGitHub, timeAgo, languageStats, USER } from "./github.js";
import { sfx, setSound, soundOn } from "./sound.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export function initTerminal({ game, party, openAchievements }) {
  const dlg = document.getElementById("terminal");
  const out = document.getElementById("term-out");
  const body = document.getElementById("term-body");
  const form = document.getElementById("term-form");
  const input = document.getElementById("term-input");
  const history = [];
  let hIdx = 0;
  let booted = false;

  // Light-dismiss fallback where <dialog closedby> isn't supported (e.g. Safari).
  if (!("closedBy" in HTMLDialogElement.prototype)) {
    const outside = (e) => {
      const r = dlg.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    dlg.addEventListener("pointerdown", (e) => { pressedOutside = outside(e); });
    dlg.addEventListener("pointerup", (e) => { if (pressedOutside && outside(e)) dlg.close(); });
  }

  const print = (html, cls = "") => {
    const d = document.createElement("div");
    if (cls) d.className = cls;
    d.innerHTML = html;
    out.append(d);
    body.scrollTop = body.scrollHeight;
    return d;
  };

  const line = (label, value) => `<span class="c1">${label.padEnd(12)}</span>${value}`;

  function open() {
    if (dlg.open) return;
    dlg.showModal();
    sfx.open();
    unlock("terminal");
    if (!booted) {
      booted = true;
      print(`<span class="c2">dino-os</span> <span class="dim">v2.0 · ${new Date().toDateString()}</span>`);
      print(`Welcome. Type <span class="c3">help</span> to see what you can do, or try <span class="c3">neofetch</span>.`);
      print(`<span class="dim">Tip: Tab autocompletes, ↑/↓ browse history, Esc closes.</span>\n`);
    }
    input.focus();
  }

  const COMMANDS = {
    help: { d: "list commands", run: () => {
      const rows = Object.entries(COMMANDS).filter(([, c]) => !c.hidden).map(([k, c]) => `  <span class="c3">${k.padEnd(10)}</span><span class="dim">${c.d}</span>`);
      print(rows.join("\n") + `\n<span class="dim">  …and a few secret ones.</span>`);
    } },
    whoami: { d: "who is this guy", run: () => print("dino. student developer in the US, building projects with Java, HTML, Figma and AI.") },
    about: { d: "short bio", run: () => print("I'm Dino, a student in the US who likes to build things. I write code, design in Figma and use AI to move faster. When I'm not coding I'm in Roblox, CS2, BeamNG.drive or osu!.") },
    neofetch: { d: "system info, but it's me", run: () => {
      unlock("neofetch");
      const art = [
        "██████╗ ██╗     ",
        "██╔══██╗██║     ",
        "██║  ██║██║     ",
        "██║  ██║██║     ",
        "██████╔╝███████╗",
        "╚═════╝ ╚══════╝",
      ];
      const t = THEMES[currentThemeKey()];
      const info = [
        `<span class="c3">dino</span>@<span class="c1">portfolio</span>`,
        "<span class='dim'>──────────────</span>",
        line("OS", "Student OS (United States)"),
        line("Role", "Developer, building projects"),
        line("Languages", "Java, HTML"),
        line("Tools", "Figma, AI"),
        line("Games", "Roblox · CS2 · BeamNG · osu!"),
        line("Theme", t.name),
        line("Trophies", `${progress().n}/${progress().total}`),
      ];
      const rows = Math.max(art.length, info.length);
      let s = "";
      for (let i = 0; i < rows; i++) s += `<span class="c2">${(art[i] || "").padEnd(18)}</span>${info[i] || ""}\n`;
      s += "\n" + ["a1", "a2", "a3"].map((k) => `<span style="color:${t[k]}">███</span>`).join("");
      print(s, "ascii");
    } },
    skills: { d: "what I work with", run: () => print(["Java   → OOP, logic, problem solving", "HTML   → semantic, clean pages", "Figma  → UI design and prototypes", "AI     → learning and shipping faster"].map((s) => "  " + s.replace(/^(\w+)/, '<span class="c3">$1</span>')).join("\n")) },
    games: { d: "what I play", run: () => print("  🧱 Roblox\n  🎯 Counter-Strike 2\n  🚗 BeamNG.drive\n  ⭕ osu!\n<span class='dim'>Try </span><span class='c3'>play</span><span class='dim'> for a flick test.</span>") },
    projects: { d: "list public repos (live)", run: async () => {
      const p = print('<span class="dim">fetching from api.github.com…</span>');
      try {
        const d = await loadGitHub();
        const own = d.repos.filter((r) => !r.fork);
        p.innerHTML = own.length
          ? own.map((r) => `  <a href="${esc(r.html_url)}" target="_blank" rel="noopener">${esc(r.name)}</a> <span class="dim">${esc(r.language || "")}${r.language ? " · " : ""}★${r.stargazers_count} · ${timeAgo(r.pushed_at)}</span>${r.description ? `\n    <span class="dim">${esc(r.description)}</span>` : ""}`).join("\n")
          : "No public repos yet.";
      } catch { p.innerHTML = '<span class="err">Couldn\'t reach GitHub. Try again in a bit.</span>'; }
    } },
    stats: { d: "GitHub stats (live)", run: async () => {
      const p = print('<span class="dim">fetching…</span>');
      try {
        const d = await loadGitHub();
        const own = d.repos.filter((r) => !r.fork);
        const langs = languageStats(d.repos).slice(0, 4).map((l) => `${l.name} ${l.pct.toFixed(0)}%`).join(", ") || "n/a";
        p.innerHTML = [
          line("repos", d.user.public_repos),
          line("stars", own.reduce((a, r) => a + r.stargazers_count, 0)),
          line("followers", d.user.followers),
          line("since", new Date(d.user.created_at).getFullYear()),
          line("languages", esc(langs)),
        ].join("\n");
      } catch { p.innerHTML = '<span class="err">GitHub is unavailable right now.</span>'; }
    } },
    github: { d: "open my GitHub", run: () => { print(`opening <a href="https://github.com/${USER}" target="_blank" rel="noopener">github.com/${USER}</a>…`); window.open(`https://github.com/${USER}`, "_blank", "noopener"); } },
    socials: { d: "where to find me", run: () => print(`  github  <a href="https://github.com/${USER}" target="_blank" rel="noopener">github.com/${USER}</a>`) },
    theme: { d: "theme <name> · change colors", run: (args) => {
      const k = (args[0] || "").toLowerCase();
      if (!k) return print(`current: <span class="c3">${currentThemeKey()}</span>\navailable: ${THEME_KEYS.map((t) => `<span class="c1">${t}</span>`).join(", ")}`);
      if (switchTheme(k)) print(`theme set to <span class="c3">${k}</span> ✦`);
      else print(`<span class="err">unknown theme "${esc(k)}".</span> try: ${THEME_KEYS.join(", ")}`);
    } },
    play: { d: "play [flick|reaction]", run: (a) => {
      const m = (a[0] || "flick").toLowerCase().startsWith("r") ? "reaction" : "flick";
      print(`loading ${m} test… good luck ${m === "flick" ? "🎯" : "⚡"}`);
      setTimeout(() => {
        dlg.close();
        document.getElementById("arena").scrollIntoView({ behavior: "smooth", block: "center" });
        setTimeout(() => game.start(m), 900);
      }, 350);
    } },
    best: { d: "your arcade high scores", run: () => print(`flick    <span class="c3">${game.best.toLocaleString()}</span>\nreaction <span class="c3">${game.bestReaction ? game.bestReaction + " ms" : "—"}</span>`) },
    achievements: { d: "your unlocked trophies", run: () => {
      const { n, total } = progress();
      print(`<span class="c2">${n}/${total} unlocked</span>\n` + ACHIEVEMENTS.map((x) => isUnlocked(x.id) ? `  ${x.icon} <span class="c3">${x.title}</span> <span class="dim">· ${x.desc}</span>` : `  🔒 <span class="dim">??? · ${x.desc}</span>`).join("\n"));
    } },
    trophies: { hidden: true, run: () => { dlg.close(); openAchievements(); } },
    motion: { d: "motion on|off · pause animations", run: (a) => {
      const v = (a[0] || "").toLowerCase();
      setMotionPaused(v ? v === "off" : !motionPaused());
      print(`motion ${motionPaused() ? "paused ⏸" : "on ▶"}`);
    } },
    sound: { d: "sound on|off", run: (a) => {
      const v = (a[0] || "").toLowerCase();
      setSound(v ? v === "on" : !soundOn());
      print(`sound ${soundOn() ? "on 🔊" : "off 🔇"}`);
    } },
    ls: { d: "list sections", run: () => print(["about/", "projects/", "skills/", "arcade/", "live/", "contact/"].map((s) => `<span class="c1">${s}</span>`).join("  ")) },
    cd: { d: "cd <section> · jump there", run: (a) => {
      const id = (a[0] || "").replace(/\/$/, "").replace(/^~\/?/, "");
      if (!id || id === "~") { dlg.close(); window.scrollTo({ top: 0, behavior: "smooth" }); return; }
      const map = { work: "projects" };
      const el = document.getElementById(map[id] || id);
      if (!el || el.tagName !== "SECTION") return print(`<span class="err">cd: no such section: ${esc(id)}</span>`);
      dlg.close(); el.scrollIntoView({ behavior: "smooth" });
    } },
    date: { d: "current date & time", run: () => print(new Date().toString()) },
    echo: { d: "echo <text>", run: (a) => print(esc(a.join(" "))) },
    clear: { d: "clear the screen", run: () => { out.innerHTML = ""; } },
    exit: { d: "close the terminal", run: () => dlg.close() },
    // secrets
    sudo: { hidden: true, run: () => { unlock("sudo"); print('<span class="err">nice try.</span> this incident will be reported. 🚨'); } },
    rm: { hidden: true, run: () => print("<span class='err'>lol no.</span>") },
    hi: { hidden: true, run: () => print("hey 👋 thanks for stopping by.") },
    hello: { hidden: true, run: () => COMMANDS.hi.run() },
    party: { hidden: true, run: () => { print("🎉 party mode"); party(); } },
    konami: { hidden: true, run: () => print("↑ ↑ ↓ ↓ ← → ← → B A, but not in here. Close me and try it on the page.") },
    matrix: { hidden: true, run: () => COMMANDS.theme.run(["matrix"]) },
    vim: { hidden: true, run: () => print("you're stuck now. (just kidding, type <span class='c3'>exit</span>)") },
    ping: { hidden: true, run: () => print("pong 🏓") },
    gg: { hidden: true, run: () => print("gg wp 🤝") },
  };

  function run(raw) {
    const text = raw.trim();
    print(`<span class="p-user">dino</span>@<span class="p-host">portfolio</span>:<span class="p-path">~</span>$ <span class="cmd">${esc(text)}</span>`);
    if (!text) return;
    history.push(text); hIdx = history.length;
    const [name, ...args] = text.split(/\s+/);
    const cmd = COMMANDS[name.toLowerCase()];
    if (!cmd) { print(`<span class="err">command not found: ${esc(name)}</span>. type <span class="c3">help</span>`); sfx.miss(); return; }
    sfx.click();
    cmd.run(args);
  }

  form.addEventListener("submit", (e) => { e.preventDefault(); run(input.value); input.value = ""; });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowUp") { e.preventDefault(); if (hIdx > 0) input.value = history[--hIdx]; }
    else if (e.key === "ArrowDown") { e.preventDefault(); input.value = hIdx < history.length - 1 ? history[++hIdx] : (hIdx = history.length, ""); }
    else if (e.key === "Tab") {
      e.preventDefault();
      const v = input.value.toLowerCase();
      const opts = Object.keys(COMMANDS).filter((k) => !COMMANDS[k].hidden && k.startsWith(v));
      if (opts.length === 1) input.value = opts[0] + " ";
      else if (opts.length > 1) print(opts.map((o) => `<span class="c3">${o}</span>`).join("  "));
    } else if (e.key === "l" && e.ctrlKey) { e.preventDefault(); out.innerHTML = ""; }
    else if (e.key.length === 1) sfx.key();
  });
  body.addEventListener("click", (e) => { if (!e.target.closest("a") && !window.getSelection().toString()) input.focus(); });

  // openers
  document.querySelectorAll("[data-open-terminal], #term-btn").forEach((b) => b.addEventListener("click", open));
  window.addEventListener("keydown", (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
    if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey)) { e.preventDefault(); dlg.open ? dlg.close() : open(); }
    else if (!typing && !dlg.open && (e.key === "`" || e.key === "/")) { e.preventDefault(); open(); }
  });

  return { open, run };
}
