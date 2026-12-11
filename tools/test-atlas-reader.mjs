// Run with node tools/test-atlas-reader.mjs. No browser or packages required.
// This exercises the actual reader and preview modules with a minimal DOM.
// Full controller, responsive CSS and texture checks run separately.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PROJECTS } from "../lib/projects.js";
import { ATLAS_VOLUMES } from "../lib/atlas-data.js";
import { createProjectReader } from "../lib/atlas-project-reader.js";
import { createAtlasPreviews } from "../lib/atlas-preview.js";

class Element {
  constructor(tagName) {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.parentNode = null;
    this.className = "";
    this.attributes = {};
    this.style = {};
    this.hidden = false;
    this.listeners = new Map();
    this.text = "";
  }
  set textContent(value) {
    this.text = value;
    this.replaceChildren();
  }
  get textContent() {
    return this.text + this.children.map((child) => child.textContent).join("");
  }
  set href(value) {
    this.setAttribute("href", value);
  }
  get href() {
    return this.getAttribute("href");
  }
  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }
  getAttribute(name) {
    return this.attributes[name] ?? null;
  }
  append(...children) {
    for (const child of children) {
      child.remove();
      child.parentNode = this;
      this.children.push(child);
    }
  }
  replaceChildren(...children) {
    for (const child of this.children) child.parentNode = null;
    this.children = [];
    this.append(...children);
  }
  remove() {
    if (this.parentNode) {
      const siblings = this.parentNode.children;
      siblings.splice(siblings.indexOf(this), 1);
      this.parentNode = null;
    }
  }
  contains(element) {
    return (
      this === element || this.children.some((child) => child.contains(element))
    );
  }
  matches(selector) {
    if (selector.startsWith("."))
      return this.className.split(/\s+/).includes(selector.slice(1));
    if (selector.startsWith("#")) return this.id === selector.slice(1);
    if (selector === "a[href]")
      return this.tagName === "A" && this.href !== null;
    if (selector === "[tabindex='0']") return this.tabIndex === 0;
    if (selector === "[contenteditable]")
      return this.getAttribute("contenteditable") !== null;
    return this.tagName.toLowerCase() === selector.toLowerCase();
  }
  closest(selector) {
    return this.matches(selector)
      ? this
      : this.parentNode?.closest(selector) || null;
  }
  querySelectorAll(selector) {
    const alternatives = selector.split(",").map((part) => part.trim());
    const results = [];
    const visit = (node) => {
      for (const child of node.children) {
        if (alternatives.some((part) => child.matches(part)))
          results.push(child);
        visit(child);
      }
    };
    visit(this);
    return results;
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }
  addEventListener(type, callback) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(callback);
  }
  click() {
    for (const callback of this.listeners.get("click") || [])
      callback({ target: this });
  }
  focus() {
    document.activeElement = this;
  }
}

globalThis.document = {
  activeElement: null,
  createElement: (tag) => new Element(tag),
};
const host = document.createElement("section");
host.hidden = true;
const sheet = document.createElement("div");
sheet.className = "sheet";
host.append(sheet);
let closed = 0;
const navigationCalls = [];
let onNavigate;
const reader = createProjectReader(host, {
  onClose: () => closed++,
  onNavigate(direction) {
    navigationCalls.push(direction);
    onNavigate?.(direction);
  },
});
assert.equal(host.getAttribute("role"), "dialog");
assert.equal(host.getAttribute("aria-modal"), "true");
assert.equal(host.getAttribute("aria-labelledby"), "atlas-project-title");
assert.equal(PROJECTS.length, 7);
assert.equal(ATLAS_VOLUMES.length, PROJECTS.length);
assert.equal(
  new Set(ATLAS_VOLUMES.map((volume) => volume.project)).size,
  PROJECTS.length,
);

function key(key, options = {}) {
  const event = {
    key,
    target: document.activeElement,
    ...options,
    prevented: false,
    preventDefault() {
      this.prevented = true;
    },
  };
  reader.keydown(event);
  return event.prevented;
}
const tab = (shiftKey = false) => key("Tab", { shiftKey });
for (const [index, volume] of ATLAS_VOLUMES.entries()) {
  const project = volume.project;
  reader.open(volume, ATLAS_VOLUMES.length);
  assert(!host.hidden);
  assert.equal(
    host.querySelector(".atlas-project-title").textContent,
    project.title,
  );
  assert.equal(
    host.querySelector(".atlas-project-lead").textContent,
    project.summary,
  );
  assert.deepEqual(
    host
      .querySelector(".atlas-project-story")
      .querySelectorAll("p")
      .map((p) => p.textContent),
    project.body,
  );
  assert.deepEqual(
    host
      .querySelector(".atlas-project-tags")
      .querySelectorAll("li")
      .map((li) => li.textContent),
    project.tags,
  );
  const links = host
    .querySelector(".atlas-project-actions")
    .querySelectorAll("a");
  assert.deepEqual(
    links.map((link) => link.href),
    project.links.map((link) => link.url),
  );
  assert.deepEqual(
    host.querySelectorAll("a").map((link) => link.href),
    project.links.map((link) => link.url),
    "Only the actual project destinations remain linked",
  );
  assert(
    links.every(
      (link) => link.target === "_blank" && link.rel.includes("noopener"),
    ),
  );
  if (project.nda) {
    assert.equal(links.length, 0);
    assert.equal(host.querySelectorAll("a").length, 0);
    assert.match(
      host.querySelector(".atlas-project-private").textContent,
      /confidential under NDA/,
    );
  }
  const image = host.querySelector(".atlas-project-image");
  const figure = host.querySelector(".atlas-project-figure");
  const screen = host.querySelector(".atlas-project-screen");
  assert.equal(screen.tagName, "DIV");
  assert.equal(screen.getAttribute("href"), null);
  assert.equal(figure.querySelectorAll("a,button,[tabindex='0']").length, 0);
  assert(!host.textContent.includes("View full image"));
  assert.equal(image.src, project.image);
  assert.equal(image.draggable, false);
  assert(image.alt.includes(project.title));
  assert(
    existsSync(fileURLToPath(new URL("../" + project.image, import.meta.url))),
  );
  assert.equal(host.querySelectorAll("canvas").length, 0);
  assert.equal(host.querySelectorAll(".atlas-sky-tile").length, 0);
  const back = host.querySelector(".atlas-reader-back");
  assert.equal(document.activeElement, back);
  for (const [selector, label, shortcut] of [
    [".atlas-reader-prev", "Previous project", "ArrowLeft"],
    [".atlas-reader-next", "Next project", "ArrowRight"],
  ]) {
    const control = host.querySelector(selector);
    assert.equal(control.type, "button");
    assert.equal(control.getAttribute("aria-label"), label);
    assert.equal(control.getAttribute("aria-keyshortcuts"), shortcut);
    const descriptionIds = control.getAttribute("aria-describedby").split(" ");
    assert.equal(descriptionIds.length, 2);
    const description = descriptionIds
      .map((id) => host.querySelector(`#${id}`).textContent)
      .join(" ");
    assert(description.includes(project.title));
    assert(description.includes(`${volume.number} of 07`));
  }
  const last = host.querySelectorAll("button,a[href],[tabindex='0']").at(-1);
  assert(tab(true));
  assert.equal(document.activeElement, last);
  assert(tab());
  assert.equal(document.activeElement, back);
  document.activeElement = document.createElement("button");
  assert(tab());
  assert.equal(document.activeElement, back);
  back.click();
  assert.equal(closed, index + 1);
  reader.close();
  assert(host.hidden);
  assert.equal(sheet.children.length, 0);
  assert(!tab());
}

// Emulate the controller's wrapped project selection while using the real reader.
let current = 0;
const count = ATLAS_VOLUMES.length;
onNavigate = (direction) => {
  current = (current + direction + count) % count;
  reader.open(ATLAS_VOLUMES[current], count, { direction });
};
reader.open(ATLAS_VOLUMES[current], count);
function checkNavigation(direction) {
  const project = ATLAS_VOLUMES[current].project;
  const focused = host.querySelector(
    direction < 0 ? ".atlas-reader-prev" : ".atlas-reader-next",
  );
  assert.equal(
    document.activeElement,
    focused,
    "Focus follows the navigation control after replacement",
  );
  assert.equal(host.scrollTop, 0);
  assert.equal(
    host.querySelector(".atlas-project-title").textContent,
    project.title,
  );
  assert(
    host
      .querySelector(".atlas-project-spread")
      .matches(direction < 0 ? ".is-previous" : ".is-next"),
  );
  assert.equal(host.querySelector(".atlas-project-image").src, project.image);
  assert.equal(
    host
      .querySelector(".atlas-project-figure")
      .querySelectorAll("a,button,[tabindex='0']").length,
    0,
  );
  assert.deepEqual(
    host.querySelectorAll("a").map((a) => a.href),
    project.links.map((a) => a.url),
    "Project navigation removes all prior links, including for NDA entries",
  );
  if (project.nda) assert.equal(host.querySelectorAll("a").length, 0);
}
host.querySelector(".atlas-reader-prev").click();
assert.equal(
  current,
  count - 1,
  "Previous from the first project wraps through the controller callback",
);
checkNavigation(-1);
host.scrollTop = 600;
assert(key("ArrowRight"));
assert.equal(
  current,
  0,
  "Next from the last project wraps through the controller callback",
);
checkNavigation(1);
for (let i = 1; i <= count; i++) {
  host.querySelector(".atlas-reader-next").click();
  assert.equal(current, i % count);
  checkNavigation(1);
}
assert(key("ArrowLeft"));
assert.equal(current, count - 1);
checkNavigation(-1);
const callCount = navigationCalls.length;
for (const modifier of ["ctrlKey", "metaKey", "altKey"]) {
  for (const arrow of ["ArrowLeft", "ArrowRight"])
    assert(!key(arrow, { [modifier]: true }));
}
for (const tag of ["input", "textarea", "select"]) {
  const editable = document.createElement(tag);
  assert(!key("ArrowRight", { target: editable }));
}
const editable = document.createElement("div"),
  child = document.createElement("span");
editable.setAttribute("contenteditable", "true");
editable.append(child);
assert(!key("ArrowLeft", { target: editable }));
assert(!key("ArrowRight", { target: child }));
assert(!key("ArrowRight", { target: { isContentEditable: true } }));
assert.equal(
  navigationCalls.length,
  callCount,
  "Editable targets and modified shortcuts never navigate",
);
assert(!key("Home"));
reader.close();
assert(!key("ArrowRight"));
assert.equal(
  navigationCalls.length,
  callCount,
  "Hidden reader cannot navigate",
);
reader.dispose();

const previewHost = document.createElement("div");
const previews = createAtlasPreviews({
  volumes: ATLAS_VOLUMES,
  host: previewHost,
});
assert.equal(previewHost.children.length, 1);
const preview = previewHost.querySelector(".atlas-project-preview");
assert(preview.hidden);
for (const [index, volume] of ATLAS_VOLUMES.entries()) {
  previews.show(index);
  assert.equal(previews.active, index);
  assert.equal(preview.querySelector("img").src, volume.project.image);
  assert(!preview.hidden);
  assert.equal(previewHost.querySelectorAll("img").length, 1);
  assert.equal(previewHost.querySelectorAll("canvas").length, 0);
}
previews.update(0, 0, {
  quad: [
    { x: 10, y: 20 },
    { x: 230, y: 20 },
    { x: 230, y: 180 },
    { x: 10, y: 180 },
  ],
  opacity: 0.7,
});
assert.equal(preview.style.width, "220px");
assert.equal(preview.style.height, "160px");
assert.equal(preview.style.transform, "translate3d(10px,20px,0)");
assert.equal(preview.style.opacity, "0.7");
previews.hide();
assert(preview.hidden);
assert.equal(previews.active, -1);
previews.dispose();
assert.equal(previewHost.children.length, 0);

const css = readFileSync(
  new URL("../portfolio-atlas.css", import.meta.url),
  "utf8",
);
const pageTemplate = readFileSync(
  new URL("../studio.html", import.meta.url),
  "utf8",
).match(/<template id="view-portfolio">([\s\S]*?)<\/template>/)[1];
assert(!/viewZoom|Zoom in|Zoom out/.test(pageTemplate));
assert(!css.includes("atlas-zoom"));
assert.match(
  css,
  /\.atlas \.atlas-reader-next\s*\{[^}]*width:\s*48px;[^}]*height:\s*48px;/,
);
assert.match(
  css,
  /@media \(max-width:\s*900px\)\s*\{[\s\S]*?\.atlas \.atlas-reader-navigation\s*\{[^}]*position:\s*sticky;[^}]*min-height:\s*64px;[^}]*background:\s*#10131f;/,
);
assert.match(
  css,
  /@media \(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*?\.atlas \.atlas-project-spread\.is-previous\s*\{\s*animation:\s*none;/,
);
assert.match(
  css,
  /\.atlas \.atlas-project-story p\s*\{[^}]*color:\s*#3c4653;[^}]*font-size:\s*16px;/,
);
assert.match(
  css,
  /\.atlas \.atlas-project-image\s*\{[^}]*object-fit:\s*contain;/,
);
assert.match(
  css,
  /\.atlas \.atlas-project-spread\s*\{[^}]*background:\s*#faf7ef;/,
);
function luminance(hex) {
  return hex
    .match(/[a-f\d]{2}/gi)
    .map((value) => {
      const channel = parseInt(value, 16) / 255;
      return channel <= 0.04045
        ? channel / 12.92
        : ((channel + 0.055) / 1.055) ** 2.4;
    })
    .reduce(
      (sum, channel, index) => sum + channel * [0.2126, 0.7152, 0.0722][index],
      0,
    );
}
const contrast = (luminance("faf7ef") + 0.05) / (luminance("3c4653") + 0.05);
assert(contrast >= 7);
console.log(
  `PASS seven project readers, wrapped navigation, keyboard and focus, complete screenshots, NDA destinations, static previews, cleanup and ${contrast.toFixed(1)}:1 story contrast`,
);
