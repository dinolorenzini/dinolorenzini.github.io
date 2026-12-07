import { loadGitHub, renderProjects, renderActivity } from "./github.js";

document.getElementById("year").textContent = String(new Date().getFullYear());

// GitHub data: one request set, shared by both sections.
renderProjects();
renderActivity(loadGitHub());

// The 3D letters load after everything else; the flat version stays if WebGL isn't available.
const hero = document.querySelector(".hero");
const start = () =>
  import("./hero3d.js")
    .then(({ initHero }) => initHero({
      canvas: document.getElementById("dl"),
      hero,
      stage: document.getElementById("stage"),
    }))
    .catch(() => hero.classList.remove("has-3d"));

if (document.fonts?.ready) document.fonts.ready.then(start, start);
else start();
