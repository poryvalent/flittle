// A single static screenshot preview is shared by all shelf books.
export function createAtlasPreviews({ volumes, host }) {
  const div = document.createElement("div");
  div.className = "atlas-project-preview";
  div.hidden = true;
  const img = document.createElement("img");
  img.alt = "";
  img.decoding = "async";
  div.append(img);
  host.append(div);
  let active = -1;
  return {
    get active() {
      return active;
    },
    show(index) {
      if (!volumes[index]) return;
      if (active !== index) img.src = volumes[index].project.image;
      active = index;
      div.hidden = false;
    },
    hide() {
      active = -1;
      div.hidden = true;
    },
    update(_dt, _time, { quad, opacity = 1 } = {}) {
      if (!quad || active < 0) return;
      const width = Math.max(1, quad[1].x - quad[0].x);
      const height = Math.max(1, quad[3].y - quad[0].y);
      div.style.width = `${width}px`;
      div.style.height = `${height}px`;
      div.style.transform = `translate3d(${quad[0].x}px,${quad[0].y}px,0)`;
      div.style.opacity = String(opacity);
    },
    dispose() {
      div.remove();
      active = -1;
    },
  };
}
