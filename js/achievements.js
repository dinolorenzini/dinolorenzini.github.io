// Achievements: unlocked by exploring the site, saved in localStorage.
import { sfx } from "./sound.js";

export const ACHIEVEMENTS = [
  { id: "arrive", icon: "👋", title: "First contact", desc: "Land on the site." },
  { id: "explorer", icon: "🧭", title: "Explorer", desc: "Visit every section." },
  { id: "bottom", icon: "🏁", title: "The end?", desc: "Scroll all the way down." },
  { id: "speedrun", icon: "⏱️", title: "Any%", desc: "Reach the contact section within 12 seconds." },
  { id: "spin", icon: "🌀", title: "Spin doctor", desc: "Drag the 3D blob." },
  { id: "pulse", icon: "💥", title: "Shockwave", desc: "Click the blob 5 times." },
  { id: "terminal", icon: "⌨️", title: "Hacker voice", desc: "Open the terminal." },
  { id: "neofetch", icon: "🖥️", title: "Flex the specs", desc: "Run neofetch." },
  { id: "sudo", icon: "🚨", title: "Nice try", desc: "Attempt sudo." },
  { id: "theme", icon: "🎨", title: "Drip check", desc: "Change the color theme." },
  { id: "allthemes", icon: "🌈", title: "Collector", desc: "Try all 5 themes." },
  { id: "masher", icon: "🖱️", title: "Button masher", desc: "Click the demo button 25 times." },
  { id: "flick", icon: "🎯", title: "Warmed up", desc: "Finish a flick test." },
  { id: "cracked", icon: "🔥", title: "Cracked", desc: "Score 6,000+ in the flick test." },
  { id: "lightning", icon: "⚡", title: "Lightning", desc: "Average under 280 ms in the reaction test." },
  { id: "konami", icon: "🕹️", title: "Cheat code", desc: "Enter the Konami code." },
];
const KEY = "dl-ach-v1";
let unlocked = {};
try { unlocked = JSON.parse(localStorage.getItem(KEY) || "{}"); } catch {}

export const isUnlocked = (id) => !!unlocked[id];
export const progress = () => ({ n: ACHIEVEMENTS.filter((a) => unlocked[a.id]).length, total: ACHIEVEMENTS.length });

const queue = [];
let showing = false;

export function unlock(id) {
  const a = ACHIEVEMENTS.find((x) => x.id === id);
  if (!a || unlocked[id]) return false;
  unlocked[id] = Date.now();
  try { localStorage.setItem(KEY, JSON.stringify(unlocked)); } catch {}
  queue.push(a);
  if (!showing) showNext();
  window.dispatchEvent(new CustomEvent("dl:ach", { detail: id }));
  return true;
}

export function resetAchievements() {
  unlocked = {};
  try { localStorage.removeItem(KEY); } catch {}
  window.dispatchEvent(new CustomEvent("dl:ach", { detail: null }));
}

function showNext() {
  const a = queue.shift();
  if (!a) { showing = false; return; }
  showing = true;
  const el = document.getElementById("ach-toast");
  el.querySelector(".ach-t-icon").textContent = a.icon;
  el.querySelector(".ach-t-title").textContent = a.title;
  el.querySelector(".ach-t-desc").textContent = a.desc;
  const { n, total } = progress();
  el.querySelector(".ach-t-count").textContent = `${n}/${total}`;
  el.classList.add("show");
  sfx.party();
  setTimeout(() => {
    el.classList.remove("show");
    setTimeout(showNext, 500);
  }, 3200);
}

export function initAchievementsUI() {
  const dlg = document.getElementById("ach-dialog");
  const grid = document.getElementById("ach-grid");
  const btn = document.getElementById("ach-btn");
  const badge = btn.querySelector(".badge");

  // light-dismiss fallback where <dialog closedby> isn't supported
  if (!("closedBy" in HTMLDialogElement.prototype)) {
    const outside = (e) => {
      const r = dlg.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    dlg.addEventListener("pointerdown", (e) => { pressedOutside = outside(e); });
    dlg.addEventListener("pointerup", (e) => { if (pressedOutside && outside(e)) dlg.close(); });
  }

  const render = () => {
    const { n, total } = progress();
    badge.textContent = n;
    btn.setAttribute("aria-label", `Achievements: ${n} of ${total} unlocked`);
    document.getElementById("ach-progress-text").textContent = `${n} of ${total} unlocked`;
    document.getElementById("ach-progress-bar").style.transform = `scaleX(${n / total})`;
    grid.replaceChildren(...ACHIEVEMENTS.map((a) => {
      const li = document.createElement("li");
      li.className = "ach" + (unlocked[a.id] ? " got" : "");
      const icon = document.createElement("span"); icon.className = "ach-icon"; icon.textContent = unlocked[a.id] ? a.icon : "🔒";
      const txt = document.createElement("div");
      const t = document.createElement("b"); t.textContent = a.title;
      const d = document.createElement("span"); d.textContent = a.desc;
      txt.append(t, d);
      li.append(icon, txt);
      return li;
    }));
  };
  render();
  window.addEventListener("dl:ach", render);
  btn.addEventListener("click", () => { render(); dlg.showModal(); sfx.open(); });
  document.getElementById("ach-reset").addEventListener("click", () => {
    resetAchievements();
    setTimeout(() => unlock("arrive"), 400);
  });
  return { open: () => { render(); dlg.showModal(); } };
}
