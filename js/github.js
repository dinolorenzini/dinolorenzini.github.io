// Live data from the public GitHub API, fetched in the visitor's browser.
// Cached in localStorage so repeat visits stay well under the anonymous rate limit.
export const USER = "dinolorenzini";
const CACHE_KEY = "dl-gh-v1";
const CONTRIB_KEY = "dl-contrib-v1";
const TTL = 60 * 60 * 1000;

/* ------------------------------------------------------------------ */
/*  Data                                                               */
/* ------------------------------------------------------------------ */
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
      user: { login: user.login, public_repos: user.public_repos, created_at: user.created_at, html_url: user.html_url },
      repos: repos.map((r) => ({
        name: r.name, description: r.description, html_url: r.html_url, language: r.language,
        stargazers_count: r.stargazers_count, fork: r.fork, archived: r.archived,
        pushed_at: r.pushed_at, created_at: r.created_at,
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

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */
const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
export function timeAgo(iso) {
  const s = (new Date(iso).getTime() - Date.now()) / 1000;
  const units = [["year", 31536000], ["month", 2592000], ["week", 604800], ["day", 86400], ["hour", 3600], ["minute", 60]];
  for (const [u, n] of units) if (Math.abs(s) >= n) return rtf.format(Math.round(s / n), u);
  return "just now";
}

export function languageStats(repos) {
  const counts = {};
  repos.filter((r) => !r.fork && r.language).forEach((r) => { counts[r.language] = (counts[r.language] || 0) + 1; });
  return Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([name, n]) => ({ name, n }));
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export function describeEvent(e) {
  const n = e.size || 0;
  switch (e.type) {
    case "PushEvent": return n ? `Pushed ${n} commit${n === 1 ? "" : "s"} to` : "Pushed to";
    case "CreateEvent": return e.ref_type === "repository" ? "Created" : `Created a ${e.ref_type || "branch"} in`;
    case "WatchEvent": return "Starred";
    case "ForkEvent": return "Forked";
    case "PullRequestEvent": return `${cap(e.action || "opened")} a pull request in`;
    case "IssuesEvent": return `${cap(e.action || "opened")} an issue in`;
    case "ReleaseEvent": return "Published a release of";
    case "PublicEvent": return "Made public";
    case "DeleteEvent": return `Deleted a ${e.ref_type || "branch"} in`;
    default: return `${(e.type || "Activity").replace("Event", "")} in`;
  }
}

export function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null) continue;
    if (k === "class") n.className = v;
    else if (k.startsWith("data-") || k.startsWith("aria-") || k === "style") n.setAttribute(k, v);
    else n[k] = v;
  }
  kids.flat().forEach((k) => k != null && n.append(k));
  return n;
}

// Descriptions for repos that don't have one on GitHub yet.
const KNOWN = {
  JavaPractice: "Java exercises and small practice programs.",
  "dinolorenzini.github.io": "This website. HTML, CSS and a little three.js.",
};

/* ------------------------------------------------------------------ */
/*  Projects                                                           */
/* ------------------------------------------------------------------ */
function projectRow(r) {
  const meta = [r.language, r.stargazers_count ? `${r.stargazers_count} star${r.stargazers_count === 1 ? "" : "s"}` : null]
    .filter(Boolean).join(", ");
  return el("li", {},
    el("a", { class: "row", href: r.html_url, target: "_blank", rel: "noopener" },
      el("span", { class: "row-name" }, r.name),
      el("span", { class: "row-desc" }, r.description || KNOWN[r.name] || "No description yet."),
      el("span", { class: "row-meta" }, meta || "Mixed"),
      el("span", { class: "row-date" }, el("time", { dateTime: r.pushed_at }, cap(timeAgo(r.pushed_at)))),
      el("span", { class: "row-go", "aria-hidden": "true" }, "↗"),
    ));
}

export async function renderProjects() {
  const list = document.getElementById("project-list");
  const note = document.getElementById("project-note");
  let data;
  try { data = await loadGitHub(); } catch {
    note.textContent = "GitHub didn’t answer just now, so this is the short list. Everything else is on my profile.";
    return null;
  }
  const own = data.repos.filter((r) => !r.fork && !r.archived && r.name.toLowerCase() !== USER)
    .sort((a, b) => new Date(b.pushed_at) - new Date(a.pushed_at));
  if (own.length) list.replaceChildren(...own.map(projectRow));
  const n = data.user.public_repos ?? own.length;
  note.textContent = `${n} public repositor${n === 1 ? "y" : "ies"}, loaded from GitHub when you opened this page.`;
  return data;
}

/* ------------------------------------------------------------------ */
/*  Activity                                                           */
/* ------------------------------------------------------------------ */
function longestStreak(days) {
  let run = 0, best = 0;
  for (const d of days) { run = d.count ? run + 1 : 0; best = Math.max(best, run); }
  return best;
}

const fmtDay = (iso) => new Date(iso + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

function renderGrid(days) {
  const grid = document.getElementById("contrib-grid");
  const first = new Date(days[0].date + "T00:00:00").getDay();
  const cells = [];
  for (let i = 0; i < first; i++) cells.push(el("i", { class: "pad" }));
  for (const d of days) {
    cells.push(el("i", { class: `l${Math.max(0, Math.min(4, d.level | 0))}`, title: `${d.count || "No"} contribution${d.count === 1 ? "" : "s"} on ${fmtDay(d.date)}` }));
  }
  grid.replaceChildren(...cells);
  grid.style.setProperty("--weeks", Math.ceil(cells.length / 7));
  const range = document.getElementById("contrib-range");
  if (range) range.textContent = `${fmtDay(days[0].date)} to ${fmtDay(days[days.length - 1].date)}`;
}

export async function renderActivity(ghPromise) {
  const section = document.getElementById("activity");
  const [gh, contrib] = await Promise.allSettled([ghPromise, loadContributions()]);
  const g = gh.status === "fulfilled" ? gh.value : null;
  const c = contrib.status === "fulfilled" ? contrib.value : null;

  if (!g && !c) { section.classList.add("is-offline"); return; }

  const set = (key, text) => { const n = section.querySelector(`[data-k="${key}"]`); if (n) n.textContent = text; };
  const drop = (part) => section.querySelector(`[data-part="${part}"]`)?.remove();

  if (c) {
    set("total", c.total.toLocaleString("en-US"));
    set("total-label", c.total === 1 ? "contribution in the last year" : "contributions in the last year");
    renderGrid(c.days);
    const s = longestStreak(c.days);
    set("streak", `${s} day${s === 1 ? "" : "s"}`);
  } else {
    drop("year");
    drop("streak");
  }

  if (g) {
    set("repos", String(g.user.public_repos ?? g.repos.filter((r) => !r.fork).length));
    set("since", String(new Date(g.user.created_at).getFullYear()));
    const top = languageStats(g.repos)[0];
    if (top) set("lang", top.name); else drop("lang");
    const evs = g.events.filter((e) => e.repo).slice(0, 6);
    if (evs.length) {
      document.getElementById("feed").replaceChildren(...evs.map((e) => el("li", {},
        el("time", { dateTime: e.created_at }, cap(timeAgo(e.created_at))),
        el("span", {}, `${describeEvent(e)} `,
          el("a", { href: `https://github.com/${e.repo}`, target: "_blank", rel: "noopener" }, e.repo.split("/")[1] || e.repo)),
      )));
    } else drop("feed");
  } else {
    ["repos", "since", "lang", "feed"].forEach(drop);
  }
  section.classList.add("is-ready");
}
