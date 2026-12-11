// Accessible project details remain HTML, independent of the room lighting.
export function createProjectReader(host, { onClose, onNavigate } = {}) {
  const sheet = host.querySelector(".sheet");
  host.setAttribute("role", "dialog");
  host.setAttribute("aria-modal", "true");
  host.setAttribute("aria-labelledby", "atlas-project-title");
  host.tabIndex = -1;
  const make = (parent, tag, className, text) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text) el.textContent = text;
    parent.append(el);
    return el;
  };
  function open(volume, count, { direction = 0 } = {}) {
    const project = volume.project;
    const active = document.activeElement;
    const navigationFocus = direction
      ? Math.sign(direction)
      : active?.matches?.(".atlas-reader-prev")
        ? -1
        : active?.matches?.(".atlas-reader-next")
          ? 1
          : 0;
    sheet.replaceChildren();
    const header = make(sheet, "header", "atlas-reader-header");
    const back = make(header, "button", "atlas-reader-back", "← Back to shelf");
    back.type = "button";
    back.addEventListener("click", onClose);
    const position = make(
      header,
      "span",
      "atlas-reader-index",
      `Selected work / ${volume.number} of ${String(count).padStart(2, "0")}`,
    );
    position.id = "atlas-project-position";
    const navigation = make(sheet, "nav", "atlas-reader-navigation");
    navigation.setAttribute("aria-label", "Project navigation");
    const navigationButton = (step, className, label, arrow) => {
      const button = make(navigation, "button", className);
      button.type = "button";
      button.setAttribute("aria-label", `${label} project`);
      button.setAttribute(
        "aria-describedby",
        "atlas-project-title atlas-project-position",
      );
      button.setAttribute(
        "aria-keyshortcuts",
        step < 0 ? "ArrowLeft" : "ArrowRight",
      );
      const icon = make(button, "span", "atlas-reader-arrow", arrow);
      icon.setAttribute("aria-hidden", "true");
      make(button, "span", "atlas-reader-nav-label", label);
      button.addEventListener("click", () => onNavigate?.(step));
      return button;
    };
    const previous = navigationButton(-1, "atlas-reader-prev", "Previous", "←");
    const next = navigationButton(1, "atlas-reader-next", "Next", "→");
    const spread = make(
      sheet,
      "article",
      `atlas-project-spread${direction ? (direction > 0 ? " is-next" : " is-previous") : ""}`,
    );
    const copy = make(spread, "div", "atlas-project-copy");
    make(copy, "p", "atlas-project-kicker", project.kicker);
    const title = make(copy, "h2", "atlas-project-title", project.title);
    title.id = "atlas-project-title";
    make(copy, "p", "atlas-project-lead", project.summary);
    const story = make(copy, "div", "atlas-project-story");
    for (const paragraph of project.body) make(story, "p", "", paragraph);
    const tags = make(copy, "ul", "atlas-project-tags");
    tags.setAttribute("aria-label", "Project capabilities");
    for (const tag of project.tags) make(tags, "li", "", tag);
    const links = make(copy, "div", "atlas-project-actions");
    for (const destination of project.links) {
      const a = make(
        links,
        "a",
        "atlas-project-visit",
        `${destination.label} ↗`,
      );
      a.href = destination.url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
    }
    if (!project.links.length) {
      make(
        links,
        "p",
        "atlas-project-private",
        project.nda
          ? "Client identity and access link are confidential under NDA."
          : "Private client project. Public access is unavailable.",
      );
    }
    const figure = make(spread, "figure", "atlas-project-figure");
    make(figure, "span", "atlas-project-image-label", "The project");
    const screen = make(figure, "div", "atlas-project-screen");
    const img = make(screen, "img", "atlas-project-image");
    img.src = project.image;
    img.alt = `${project.title} interface`;
    img.decoding = "async";
    img.draggable = false;
    const caption = make(figure, "figcaption", "atlas-project-caption");
    make(caption, "span", "", "Project screenshot");
    host.hidden = false;
    host.scrollTop = 0;
    (navigationFocus < 0 ? previous : navigationFocus > 0 ? next : back).focus({
      preventScroll: true,
    });
  }
  function close() {
    host.hidden = true;
    sheet.replaceChildren();
  }
  function keydown(event) {
    if (host.hidden || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      const target = event.target || document.activeElement;
      const contentEditable = target?.closest?.("[contenteditable]");
      if (
        target?.isContentEditable ||
        /^(INPUT|TEXTAREA|SELECT)$/.test(target?.tagName) ||
        (contentEditable &&
          contentEditable.getAttribute("contenteditable") !== "false")
      )
        return;
      event.preventDefault();
      onNavigate?.(event.key === "ArrowLeft" ? -1 : 1);
      return;
    }
    if (event.key !== "Tab") return;
    const items = [...host.querySelectorAll("button,a[href],[tabindex='0']")];
    const first = items[0],
      last = items[items.length - 1];
    if (!first) return;
    if (
      event.shiftKey &&
      (document.activeElement === first ||
        !host.contains(document.activeElement))
    ) {
      event.preventDefault();
      last.focus();
    } else if (
      !event.shiftKey &&
      (document.activeElement === last ||
        !host.contains(document.activeElement))
    ) {
      event.preventDefault();
      first.focus();
    }
  }
  return { open, close, keydown, dispose: close };
}
