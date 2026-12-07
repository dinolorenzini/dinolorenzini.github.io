// Live data from the public GitHub REST API, fetched in the visitor's browser.
// Cached in localStorage for an hour so we stay well under the anonymous rate limit.
export const USER = "dinolorenzini";
const CACHE_KEY = "dl-gh-v1";
const TTL = 60 * 60 * 1000;

export const LANG_COLORS = {
  Java: "#b07219", HTML: "#e34c26", CSS: "#663399", JavaScript: "#f1e05a", TypeScript: "#3178c6",
  Python: "#3572A5", "C#": "#178600", "C++": "#f34b7d", C: "#555555", Lua: "#000080", Luau: "#00A2FF",
  Kotlin: "#A97BFF", Go: "#00ADD8", Rust: "#dea584", Shell: "#89e051", "Jupyter Notebook": "#DA5B0B",
  Swift: "#F05138", PHP: "#4F5D95", Ruby: "#701516", Dart: "#00B4AB", Vue: "#41b883", GDScript: "#355570",
};
export const langColor = (l) => LANG_COLORS[l] || "#8b8b96";

let dataPromise = null;

async function getJSON(url) {
  const r = await fetch(url, { headers: { Accept: "application/vnd.github+json" } });
  if (!r.ok) throw new Error(`GitHub ${r.status}`);
  return r.json();
}

export function loadGitHub() {
  if (dataPromise) return dataPromise;
  dataPromise = (async () => {
    try {
      const c = JSON.parse(localStorage.getItem(CACHE_KEY) || "null");
      if (c && Date.now() - c.at < TTL) return c;
    } catch {}
    const base = `https://api.github.com/users/${USER}`;
    const [user, repos, events] = await Promise.all([
      getJSON(base),
      getJSON(`${base}/repos?per_page=100&sort=pushed`),
      getJSON(`${base}/events/public?per_page=40`).catch(() => []),
    ]);
    const slim = {
      at: Date.now(),
      user: { login: user.login, public_repos: user.public_repos, followers: user.followers, following: user.following, created_at: user.created_at, html_url: user.html_url },
      repos: repos.map((r) => ({
        name: r.name, description: r.description, html_url: r.html_url, language: r.language,
        stargazers_count: r.stargazers_count, forks_count: r.forks_count, fork: r.fork,
        pushed_at: r.pushed_at, created_at: r.created_at, topics: r.topics || [], archived: r.archived,
      })),
      events: (Array.isArray(events) ? events : []).map((e) => ({
        type: e.type, repo: e.repo?.name, created_at: e.created_at,
        size: e.payload?.size ?? e.payload?.commits?.length ?? 0,
        ref_type: e.payload?.ref_type, action: e.payload?.action,
      })),
    };
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(slim)); } catch {}
    return slim;
  })();
  dataPromise.catch(() => { dataPromise = null; });
  return dataPromise;
}

export function timeAgo(iso) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  const units = [["y", 31536000], ["mo", 2592000], ["w", 604800], ["d", 86400], ["h", 3600], ["m", 60]];
  for (const [u, n] of units) if (s >= n) return `${Math.floor(s / n)}${u} ago`;
  return "just now";
}

export function languageStats(repos) {
  const counts = {};
  repos.filter((r) => !r.fork && r.language).forEach((r) => { counts[r.language] = (counts[r.language] || 0) + 1; });
  const total = Object.values(counts).reduce((a, b) => a + b, 0) || 1;
  return Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([name, n]) => ({ name, n, pct: (n / total) * 100 }));
}

export function describeEvent(e) {
  const repoShort = (e.repo || "").split("/")[1] || e.repo;
  switch (e.type) {
    case "PushEvent": return { icon: "↑", text: `Pushed ${e.size || ""} commit${e.size === 1 ? "" : "s"} to`, repo: e.repo, repoShort };
    case "CreateEvent": return { icon: "+", text: e.ref_type === "repository" ? "Created repository" : `Created ${e.ref_type || "branch"} in`, repo: e.repo, repoShort };
    case "WatchEvent": return { icon: "★", text: "Starred", repo: e.repo, repoShort };
    case "ForkEvent": return { icon: "⑂", text: "Forked", repo: e.repo, repoShort };
    case "PullRequestEvent": return { icon: "⇄", text: `${cap(e.action || "opened")} a pull request in`, repo: e.repo, repoShort };
    case "IssuesEvent": return { icon: "!", text: `${cap(e.action || "opened")} an issue in`, repo: e.repo, repoShort };
    case "ReleaseEvent": return { icon: "◆", text: "Published a release in", repo: e.repo, repoShort };
    case "PublicEvent": return { icon: "◎", text: "Made public", repo: e.repo, repoShort };
    default: return { icon: "·", text: (e.type || "Activity").replace("Event", "") + " in", repo: e.repo, repoShort };
  }
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/* ------------------------------------------------------------------ */
/*  Rendering                                                          */
/* ------------------------------------------------------------------ */
function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") n.className = v;
    else if (k === "style") n.setAttribute("style", v);
    else if (k.startsWith("data-") || k.startsWith("aria-")) n.setAttribute(k, v);
    else n[k] = v;
  }
  kids.flat().forEach((k) => k != null && n.append(k));
  return n;
}

function countUp(node, to, { dur = 1400, fmt = (v) => Math.round(v).toLocaleString() } = {}) {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce) { node.textContent = fmt(to); return; }
  const t0 = performance.now();
  const step = (t) => {
    const p = Math.min((t - t0) / dur, 1);
    node.textContent = fmt(to * (1 - Math.pow(1 - p, 4)));
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

export async function renderGitHub() {
  const status = document.getElementById("live-status");
  const dot = document.querySelector(".pulse-dot");
  let data;
  try {
    data = await loadGitHub();
  } catch (err) {
    status.textContent = "GitHub is resting. Try again later";
    document.getElementById("feed").replaceChildren(el("li", { class: "muted" }, "Couldn't reach GitHub right now. ", el("a", { href: `https://github.com/${USER}`, target: "_blank", rel: "noopener" }, "View profile ↗")));
    document.getElementById("lang-list").replaceChildren(el("li", { class: "muted" }, "No data yet."));
    return null;
  }
  dot?.classList.add("on");
  status.textContent = `Live from GitHub · synced ${timeAgo(new Date(data.at).toISOString())}`;

  const own = data.repos.filter((r) => !r.fork);
  const stars = own.reduce((a, r) => a + (r.stargazers_count || 0), 0);
  const stats = {
    repos: data.user.public_repos ?? own.length,
    stars,
    followers: data.user.followers ?? 0,
    since: new Date(data.user.created_at).getFullYear(),
  };
  // count up when the section is visible
  const live = document.getElementById("live");
  const io = new IntersectionObserver((ents) => {
    if (!ents.some((e) => e.isIntersecting)) return;
    io.disconnect();
    document.querySelectorAll("[data-stat]").forEach((n) => {
      const k = n.dataset.stat;
      if (k === "since") countUp(n, stats.since, { fmt: (v) => String(Math.round(v)), dur: 1600 });
      else countUp(n, stats[k]);
    });
  }, { threshold: 0.2 });
  io.observe(live);

  // languages
  const langs = languageStats(data.repos);
  const bar = document.getElementById("lang-bar");
  const list = document.getElementById("lang-list");
  if (langs.length) {
    bar.replaceChildren(...langs.map((l, i) => el("i", { style: `width:${l.pct}%;background:${langColor(l.name)};animation-delay:${i * 90}ms`, title: l.name })));
    list.replaceChildren(...langs.slice(0, 8).map((l) =>
      el("li", {}, el("span", { class: "lang-dot", style: `background:${langColor(l.name)}` }), l.name, el("span", { class: "pct" }, `${l.pct.toFixed(0)}%`))));
  } else {
    list.replaceChildren(el("li", { class: "muted" }, "No language data yet."));
  }

  // activity feed
  const feed = document.getElementById("feed");
  const evs = data.events.slice(0, 14);
  if (evs.length) {
    feed.replaceChildren(...evs.map((e) => {
      const d = describeEvent(e);
      return el("li", {},
        el("span", { class: "ev-icon", "aria-hidden": "true" }, d.icon),
        el("span", { class: "ev-text" }, d.text + " ", el("a", { href: `https://github.com/${d.repo}`, target: "_blank", rel: "noopener" }, d.repoShort)),
        el("time", { dateTime: e.created_at }, timeAgo(e.created_at)));
    }));
  } else {
    // fall back to recently pushed repos
    feed.replaceChildren(...own.slice(0, 8).map((r) => el("li", {},
      el("span", { class: "ev-icon", "aria-hidden": "true" }, "↑"),
      el("span", { class: "ev-text" }, "Updated ", el("a", { href: r.html_url, target: "_blank", rel: "noopener" }, r.name)),
      el("time", { dateTime: r.pushed_at }, timeAgo(r.pushed_at)))));
    if (!own.length) feed.replaceChildren(el("li", { class: "muted" }, "No public activity yet."));
  }

  renderProjects(own);
  return data;
}

function renderProjects(own) {
  const grid = document.getElementById("projects-grid");
  const byName = Object.fromEntries(own.map((r) => [r.name.toLowerCase(), r]));

  // enrich featured cards with live metadata
  grid.querySelectorAll("[data-repo]").forEach((card) => {
    const r = byName[card.dataset.repo.toLowerCase()];
    if (!r) return;
    if (r.description) card.querySelector(".desc").textContent = r.description;
    const meta = card.querySelector(".repo-meta");
    meta.replaceChildren(
      ...(r.language ? [el("span", {}, el("i", { class: "lang-dot", style: `background:${langColor(r.language)}` }), r.language)] : []),
      el("span", {}, `★ ${r.stargazers_count}`),
      el("span", {}, `updated ${timeAgo(r.pushed_at)}`));
  });

  // add any other public repos automatically
  const featured = new Set([...grid.querySelectorAll("[data-repo]")].map((c) => c.dataset.repo.toLowerCase()));
  const extra = own.filter((r) => !featured.has(r.name.toLowerCase()) && !r.archived).slice(0, 9);
  if (!extra.length) return;
  document.getElementById("next-build")?.remove();
  document.getElementById("projects-note").textContent = `Featured + ${extra.length} more from GitHub`;
  const frag = document.createDocumentFragment();
  extra.forEach((r, i) => {
    const initials = r.name.replace(/[^A-Za-z0-9]+/g, " ").trim().split(" ").map((w) => w[0]).join("").slice(0, 3).toUpperCase() || "{}";
    const card = el("a", { class: "card project tilt reveal", href: r.html_url, target: "_blank", rel: "noopener", "data-cursor": "open" },
      el("div", { class: "project-visual repo", "aria-hidden": "true", style: `--lc:${langColor(r.language)};--gx:${20 + ((i * 37) % 60)}%` }, initials),
      el("div", { class: "project-body" },
        el("div", { class: "project-top" }, el("h3", {}, r.name), el("span", { class: "arrow", "aria-hidden": "true" }, "↗")),
        el("p", { class: "desc" }, r.description || "A project on GitHub."),
        el("div", { class: "tags" }, ...[r.language, ...(r.topics || []).slice(0, 3)].filter(Boolean).map((t) => el("span", {}, t))),
        el("div", { class: "repo-meta mono" },
          el("span", {}, `★ ${r.stargazers_count}`), el("span", {}, `updated ${timeAgo(r.pushed_at)}`))));
    frag.append(card);
  });
  grid.append(frag);
  window.dispatchEvent(new CustomEvent("dl:content"));
}

/* ------------------------------------------------------------------ */
/*  Contribution heatmap (third-party, CORS-enabled public endpoint;   */
/*  GitHub's own API needs a token for this). Hidden if unavailable.   */
/* ------------------------------------------------------------------ */
const CONTRIB_KEY = "dl-contrib-v1";
export async function loadContributions() {
  try {
    const c = JSON.parse(localStorage.getItem(CONTRIB_KEY) || "null");
    if (c && Date.now() - c.at < 6 * TTL) return c;
  } catch {}
  const r = await fetch(`https://github-contributions-api.jogruber.de/v4/${USER}?y=last`);
  if (!r.ok) throw new Error(`contrib ${r.status}`);
  const j = await r.json();
  const days = (j.contributions || []).map((d) => ({ date: d.date, count: d.count, level: d.level }));
  if (!days.length) throw new Error("no contrib data");
  const total = j.total?.lastYear ?? days.reduce((a, d) => a + d.count, 0);
  const out = { at: Date.now(), total, days };
  try { localStorage.setItem(CONTRIB_KEY, JSON.stringify(out)); } catch {}
  return out;
}

export async function renderContributions() {
  const card = document.getElementById("contrib");
  if (!card) return;
  let data;
  try { data = await loadContributions(); } catch { card.remove(); window.dispatchEvent(new CustomEvent("dl:content")); return; }
  const gridEl = card.querySelector(".contrib-grid");
  const days = data.days;
  const first = new Date(days[0].date + "T00:00:00");
  const pad = first.getDay(); // Sunday-first columns, like GitHub
  const cells = [];
  for (let i = 0; i < pad; i++) cells.push(el("i", { class: "empty" }));
  let streak = 0, best = 0, busiest = days[0];
  days.forEach((d, i) => {
    const week = Math.floor((i + pad) / 7);
    cells.push(el("i", { class: `l${d.level}`, title: `${d.count} contribution${d.count === 1 ? "" : "s"} on ${d.date}`, style: `--w:${week}` }));
    streak = d.count ? streak + 1 : 0; best = Math.max(best, streak);
    if (d.count > busiest.count) busiest = d;
  });
  gridEl.replaceChildren(...cells);
  card.querySelector("[data-c='total']").textContent = data.total.toLocaleString();
  card.querySelector("[data-c='streak']").textContent = `${best} day${best === 1 ? "" : "s"}`;
  card.querySelector("[data-c='busiest']").textContent = busiest.count ? `${busiest.count} on ${new Date(busiest.date + "T00:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" })}` : "—";
  card.hidden = false;
  window.dispatchEvent(new CustomEvent("dl:content"));
}
