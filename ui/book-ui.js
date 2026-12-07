import { mountSky } from "./orbit-scene.js";

const byId = id => document.getElementById(id);
const sky = document.querySelector("[data-sky]");
const tabs = [...document.querySelectorAll("[data-book-tab]")];

const chat = document.querySelector(".workspace");
const picker = byId("engine");
const bodies = {auto:"sun",study:"earth",visual:"moon"};
const modes = {sun:"auto",earth:"study",moon:"visual"};
export function syncModeScene() {
  const name = bodies[picker.value] || "sun";
  sky.dataset.sky = name;
  byId("drawing-style").hidden = name !== "moon";
  byId("prompt").placeholder = {sun:"Ask a question…",earth:"Ask for an explanation or share a draft…",moon:"What would you like to visualize?"}[name];
  for (const b of sky.querySelectorAll("[data-body]")) b.setAttribute("aria-pressed", String(b.dataset.body === name));
  sky.dispatchEvent(new CustomEvent("orbitfocus", {detail:name}));
}
function selectPlanet(name) {
  if (picker.disabled || !modes[name]) return;
  picker.value = modes[name];
  picker.dispatchEvent(new Event("change", {bubbles:true}));
}
sky.addEventListener("planetpick", e => selectPlanet(e.detail));
for (const b of sky.querySelectorAll("[data-body]")) b.addEventListener("click", () => selectPlanet(b.dataset.body));
picker.addEventListener("change", syncModeScene);
function placeScene() {
  const slot = byId(document.body.dataset.bookView === "notes" ? "book-sky-slot"
    : byId("welcome").hidden ? "compact-sky-slot" : "chat-mast");
  if (sky.parentElement !== slot) slot.append(sky);
}
new MutationObserver(placeScene).observe(byId("welcome"), {attributes:true,attributeFilter:["hidden"]});

function updateSources() {
  const count = byId("files").children.length;
  byId("book-note-count").textContent = count ? count + (count === 1 ? " file is" : " files are") + " saved in this project." : "Add a source to start a conversation about it.";
  byId("book-use").disabled = !count;
}
export function showBookView(view) {
  const notes = view === "notes";
  if (document.body.dataset.bookView === view) return;
  document.body.dataset.bookView = view;
  placeScene();
  byId("book-notes").hidden = !notes;
  chat.hidden = notes;
  for (const t of tabs) {
    const selected = t.dataset.bookTab === view;
    t.classList.toggle("active", selected);
    t.setAttribute("aria-pressed", String(selected));
  }
  updateSources();
  window.scrollTo(0,0);
}
for (const t of tabs) t.addEventListener("click",()=>showBookView(t.dataset.bookTab));
byId("home").addEventListener("click",()=>showBookView("chat"));
byId("new").addEventListener("click",()=>showBookView("chat"));
byId("book-use").addEventListener("click",()=>{
  byId("search").checked = true;
  showBookView("chat");
  byId("prompt").focus();
});
const narrow = matchMedia("(max-width: 760px)");
const rail = byId("history-rail"), toggle = byId("rail-toggle");
function setRail(open) {
  document.body.dataset.railOpen = String(open);
  const overlay = narrow.matches && open;
  rail.hidden = !open;
  byId("rail-scrim").hidden = !overlay;
  document.querySelector("main").inert = overlay;
  document.querySelector(".topbar").inert = overlay;
  toggle.setAttribute("aria-expanded", String(open));
  toggle.setAttribute("aria-label", open ? "Close sidebar" : "Open sidebar");
  toggle.title = toggle.getAttribute("aria-label");
}
export function closeMobileHistory() {
  if (narrow.matches) setRail(false);
}
function hideHistory() {
  setRail(false);
  toggle.focus();
}
toggle.onclick = () => {
  setRail(rail.hidden);
  if (narrow.matches && !rail.hidden) byId("rail-close").focus();
};
byId("rail-close").onclick = byId("rail-scrim").onclick = hideHistory;
document.addEventListener("keydown", e => {
  if (!narrow.matches || rail.hidden || document.querySelector("dialog[open]") || !byId("history-menu").hidden) return;
  if (e.key === "Escape") hideHistory();
  if (e.key === "Tab") {
    const controls = [...rail.querySelectorAll("a[href],button:not(:disabled),input:not(:disabled)")];
    if (e.shiftKey && document.activeElement === controls[0]) { e.preventDefault(); controls.at(-1).focus() }
    if (!e.shiftKey && document.activeElement === controls.at(-1)) { e.preventDefault(); controls[0].focus() }
  }
});
narrow.addEventListener("change", () => setRail(!narrow.matches));
setRail(!narrow.matches);
new MutationObserver(updateSources).observe(byId("files"),{childList:true});
updateSources();
placeScene();
syncModeScene();
mountSky(sky);

const conversation = byId("conversation");
let followReplies = true, pendingScroll = 0;
conversation.addEventListener("scroll", () => {
  followReplies = conversation.scrollHeight - conversation.scrollTop - conversation.clientHeight < 85;
}, {passive:true});
byId("composer").addEventListener("submit", () => { followReplies = true; });
new MutationObserver(() => {
  if (!followReplies || pendingScroll) return;
  pendingScroll = requestAnimationFrame(() => {
    pendingScroll = 0;
    if (followReplies) conversation.scrollTop = conversation.scrollHeight;
  });
}).observe(byId("turns"), {subtree:true, childList:true, characterData:true});
