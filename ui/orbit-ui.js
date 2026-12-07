import { mountSky } from "./orbit-scene.js";

const introductions = {
  projects: "Ask a question across your readings and open the passage behind an answer.",
  exams: "Practice one question at a time. Revisit missed questions when they come due.",
  tutor: "Photograph a worked problem and check its steps against the original.",
  rubric: "Compare your draft with the criteria your instructor set.",
  scenario: "Change an input and trace its effect through your workbook.",
  media: "Search a recording, trim clips and assemble a captioned sequence.",
  brush: "Paint over the part of a picture you want to change.",
  compare: "Compare two versions of a document and jump to each change.",
  updates: "Pair your Macs and check for a signed release.",
  learn: "Explore a graph, change an assumption, or ask for a visual explanation.",
  images: "Turn a topic into an illustration or work from a reference photo.",
  video: "Trim, crop or resize a video and save a new copy.",
  writing: "Revise a draft for its reader and choose which edits to keep.",
  sources: "Choose which public sources to refresh and read them offline.",
};

const mast = document.querySelector(".work-mast");
if (mast) {
  const panels = [...document.querySelectorAll("section[data-panel]")];
  const title = mast.querySelector("#tool-title");
  const intro = mast.querySelector("#tool-intro");
  function updateTitle() {
    const panel = panels.find(section => !section.hidden);
    if (!panel || mast.dataset.tool === panel.id) return;
    const words = panel.querySelector("h1").textContent.trim().split(/\s+/);
    const last = document.createElement("em");
    last.textContent = words.pop();
    title.replaceChildren(words.length ? words.join(" ") + " " : "", last);
    intro.textContent = introductions[panel.id] || "";
    mast.dataset.tool = panel.id;
    document.body.classList.add("mast-ready");
  }
  const observer = new MutationObserver(updateTitle);
  for (const panel of panels) observer.observe(panel, { attributes: true, attributeFilter: ["hidden"] });
  updateTitle();
}

const notebook = document.getElementById("notebook");
if (notebook) {
  const button = notebook.querySelector(".notebook-toggle");
  button.addEventListener("click", () => {
    const open = button.getAttribute("aria-expanded") !== "true";
    button.setAttribute("aria-expanded", String(open));
    button.querySelector("span").textContent = open ? "−" : "+";
  });
}
for (const host of document.querySelectorAll("[data-sky]")) mountSky(host);
