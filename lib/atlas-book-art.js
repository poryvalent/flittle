const FACE = 'Inter, "Flittle Brand", Arial, sans-serif';
const INK = "#162237";
const PAPER = "#faf7ef";

export const UPPER_SPINES = [
  "#3c6672",
  "#746446",
  "#536984",
  "#626b52",
  "#7c5052",
  "#635b72",
  "#476d62",
];
export const LOWER_SPINES = ["#1c2338", "#3a2a22", "#141a2c"];

export function atlasRandom(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas(width, height) {
  const result = document.createElement("canvas");
  result.width = width;
  result.height = height;
  return result;
}

// Each source is the complete project screenshot, with no atlas crop or
// replacement artwork. Missing private-work images remain explicitly absent.
export function createAtlasArt(volumes = []) {
  let disposed = false;
  const sources = new Map();
  const images = new Set();
  const pending = new Set();
  const listeners = new Set();
  const ready = Promise.all(
    volumes.map((volume, index) => {
      const path = volume.project?.image;
      if (!path) return Promise.resolve(false);
      return new Promise((resolve) => {
        const image = new Image();
        images.add(image);
        image.decoding = "async";
        const url = new URL(path, new URL("../", import.meta.url)).href;
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          pending.delete(finish);
          image.onload = image.onerror = null;
          const width = image.naturalWidth || image.width;
          const height = image.naturalHeight || image.height;
          const loaded = !disposed && width > 0 && height > 0;
          if (loaded)
            sources.set(index, {
              image,
              sx: 0,
              sy: 0,
              sw: width,
              sh: height,
              url,
              fit: "contain",
              alt:
                volume.project.imageAlt ||
                volume.project.title + " project screenshot",
            });
          if (!disposed) for (const fn of listeners) fn(index);
          resolve(loaded);
        };
        pending.add(finish);
        image.onload = image.onerror = finish;
        image.src = url;
      });
    }),
  );
  return {
    ready,
    source: (index) => (disposed ? null : sources.get(index) || null),
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    dispose() {
      disposed = true;
      listeners.clear();
      for (const finish of [...pending]) finish();
      for (const image of images) image.onload = image.onerror = null;
      images.clear();
      sources.clear();
    },
  };
}

function wrapped(ctx, value, x, y, width, lineHeight, limit = Infinity) {
  const words = String(value || "")
    .split(/\s+/)
    .filter(Boolean);
  let line = "",
    lines = 0;
  for (const word of words) {
    const candidate = line ? line + " " + word : word;
    if (line && ctx.measureText(candidate).width > width) {
      if (++lines >= limit) {
        ctx.fillText(line + "\u2026", x, y, width);
        return y + lineHeight;
      }
      ctx.fillText(line, x, y);
      y += lineHeight;
      line = word;
    } else line = candidate;
  }
  if (line) {
    ctx.fillText(line, x, y, width);
    y += lineHeight;
  }
  return y;
}

function paper(ctx, color, seed) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  const random = atlasRandom(seed);
  ctx.fillStyle = "rgba(38,30,20,.035)";
  for (let i = 0; i < 900; i++)
    ctx.fillRect(
      random() * ctx.canvas.width,
      random() * ctx.canvas.height,
      1.4,
      1.4,
    );
}

function cloth(ctx, color, seed) {
  paper(ctx, color, seed);
  const { width, height } = ctx.canvas;
  const random = atlasRandom(seed + 13);
  ctx.fillStyle = "rgba(255,255,255,.035)";
  for (let x = 1; x < width; x += 3) ctx.fillRect(x, 0, 0.65, height);
  ctx.fillStyle = "rgba(0,0,0,.035)";
  for (let y = 1; y < height; y += 3) ctx.fillRect(0, y, width, 0.65);
  for (let i = 0; i < 520; i++) {
    ctx.fillStyle =
      random() > 0.5 ? "rgba(255,255,255,.045)" : "rgba(0,0,0,.045)";
    ctx.fillRect(random() * width, random() * height, 1, 1.6);
  }
}

export function makeAtlasCloth() {
  const result = canvas(128, 128);
  cloth(result.getContext("2d"), "#f5f5f5", 62);
  return result;
}

function drawSource(
  ctx,
  source,
  x,
  y,
  width,
  height,
  label = "Private client work",
) {
  ctx.fillStyle = "#e9edf0";
  ctx.fillRect(x, y, width, height);
  if (source) {
    const { image, sx, sy, sw, sh } = source;
    const scale = Math.min(width / sw, height / sh);
    const w = sw * scale,
      h = sh * scale;
    ctx.drawImage(
      image,
      sx,
      sy,
      sw,
      sh,
      x + (width - w) / 2,
      y + (height - h) / 2,
      w,
      h,
    );
  } else {
    ctx.save();
    ctx.fillStyle = "#344357";
    ctx.font = "500 " + Math.max(18, width * 0.037) + "px " + FACE;
    ctx.textAlign = "center";
    ctx.fillText(label, x + width / 2, y + height / 2 - 8, width - 40);
    ctx.font = "400 " + Math.max(16, width * 0.029) + "px " + FACE;
    ctx.fillText(
      "Screenshot unavailable",
      x + width / 2,
      y + height / 2 + 26,
      width - 40,
    );
    ctx.restore();
  }
  ctx.strokeStyle = "#cbd2d8";
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, width, height);
}

function pageBase(ctx, side) {
  // The printed spread is an animation preview. The HTML reader carries the
  // full-size screenshot and text, so keep seven pairs of GPU maps compact.
  const scale = ctx.canvas.width / 1024;
  const height = ctx.canvas.height / scale;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, 1024, height);
  const width = 1024;
  const g = ctx.createLinearGradient(
    side === "left" ? width - 48 : 0,
    0,
    side === "left" ? width : 48,
    0,
  );
  g.addColorStop(
    0,
    side === "left" ? "rgba(22,34,55,0)" : "rgba(22,34,55,.08)",
  );
  g.addColorStop(
    1,
    side === "left" ? "rgba(22,34,55,.08)" : "rgba(22,34,55,0)",
  );
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = INK;
  ctx.textAlign = "left";
  return height / 1528;
}

export function makeAtlasPrints(volume, index, art, dimensions = {}) {
  const color = UPPER_SPINES[index % UPPER_SPINES.length];
  const bindingInk = "#f5efdf";
  const bindingFoil = "#d8c79e";
  const height = dimensions.height || 2.1;
  const thickness = dimensions.thickness || 0.6;
  const pageW = dimensions.pageW || 1.34;
  const pageH = dimensions.pageH || height - 0.1;
  const spineHeight = 1024;
  const spineWidth = Math.round((spineHeight * thickness) / height);
  const pageWidth = 768;
  const pageHeight = Math.round((pageWidth * pageH) / pageW);
  const prints = {
    spine: canvas(spineWidth, spineHeight),
    cover: canvas(568, 840),
    left: canvas(pageWidth, pageHeight),
    right: canvas(pageWidth, pageHeight),
  };
  const project = volume.project || {};
  const number = String(index + 1).padStart(2, "0");
  const name = String(volume.name || project.title || "Flittle");
  const title = project.title || volume.title || name;
  const spineTitle = title.replace(/\s+(website|platform)$/i, "");
  const summary = project.summary || volume.sum || "";
  const status = project.kicker || volume.chapter || "Client project";
  const tags = project.tags || volume.steps || [];

  function paint() {
    const source = art.source(index);
    {
      const ctx = prints.spine.getContext("2d"),
        W = prints.spine.width,
        H = prints.spine.height;
      cloth(ctx, color, 70 + index);
      const gradient = ctx.createLinearGradient(0, 0, W, 0);
      gradient.addColorStop(0, "rgba(0,0,0,.30)");
      gradient.addColorStop(0.08, "rgba(0,0,0,.04)");
      gradient.addColorStop(0.32, "rgba(255,255,255,.065)");
      gradient.addColorStop(0.65, "rgba(255,255,255,.015)");
      gradient.addColorStop(0.94, "rgba(0,0,0,.08)");
      gradient.addColorStop(1, "rgba(0,0,0,.28)");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, W, H);
      ctx.textAlign = "center";
      const pixelsPerUnit = H / height;
      ctx.fillStyle = bindingFoil;
      ctx.font = "500 " + Math.round(0.085 * pixelsPerUnit) + "px " + FACE;
      ctx.fillText(number, W / 2, H * 0.102);
      ctx.globalAlpha = 0.58;
      ctx.fillRect(W * 0.22, H * 0.145, W * 0.56, 1.4);
      ctx.fillRect(W * 0.22, H * 0.89, W * 0.56, 1.4);
      ctx.globalAlpha = 1;
      ctx.fillStyle = "rgba(255,255,255,.12)";
      ctx.fillRect(3, 10, 1, H - 20);
      ctx.fillStyle = "rgba(0,0,0,.13)";
      ctx.fillRect(W - 5, 10, 1, H - 20);
      ctx.save();
      ctx.translate(W / 2, H * 0.525);
      ctx.rotate(Math.PI / 2);
      const available = H * 0.66;
      let fontSize = Math.round(0.17 * pixelsPerUnit);
      ctx.font = "500 " + fontSize + "px " + FACE;
      fontSize *= Math.min(
        1,
        available / Math.max(1, ctx.measureText(spineTitle).width),
      );
      ctx.font = "500 " + fontSize + "px " + FACE;
      ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(0,0,0,.28)";
      ctx.fillText(spineTitle, 0, 1.3);
      ctx.fillStyle = bindingInk;
      ctx.fillText(spineTitle, 0, 0);
      ctx.restore();
    }
    {
      const ctx = prints.cover.getContext("2d");
      cloth(ctx, color, 250 + index);
      ctx.fillStyle = bindingInk;
      ctx.textAlign = "left";
      ctx.font = "600 38px " + FACE;
      wrapped(ctx, title, 46, 88, 476, 44, 2);
      ctx.font = "500 19px " + FACE;
      ctx.fillText(status, 46, 165, 476);
      drawSource(ctx, source, 46, 200, 476, 297.5);
      ctx.fillStyle = bindingInk;
      ctx.font = "400 23px " + FACE;
      wrapped(ctx, summary, 46, 548, 476, 33, 4);
      ctx.font = "600 21px " + FACE;
      ctx.fillText(number, 46, 784);
      ctx.font = "600 18px " + FACE;
      ctx.textAlign = "right";
      ctx.fillText("FLITTLE / WORKS", 522, 784);
    }
    {
      const ctx = prints.left.getContext("2d");
      const y = pageBase(ctx, "left");
      ctx.font = "600 28px " + FACE;
      ctx.fillText("FLITTLE / WORKS", 88, 92 * y);
      ctx.textAlign = "right";
      ctx.fillText(number, 936, 92 * y);
      ctx.textAlign = "left";
      ctx.fillStyle = "#cbd2d8";
      ctx.fillRect(88, 132 * y, 848, 2);
      ctx.fillStyle = INK;
      ctx.font = "600 56px " + FACE;
      wrapped(ctx, title, 88, 223 * y, 848, 68, 2);
      ctx.font = "500 30px " + FACE;
      wrapped(ctx, status, 88, 375 * y, 848, 43, 2);
      ctx.font = "400 38px " + FACE;
      wrapped(ctx, summary, 88, 510 * y, 848, 55, 5);
      ctx.font = "600 28px " + FACE;
      ctx.fillText("CAPABILITIES", 88, 862 * y);
      ctx.font = "500 33px " + FACE;
      tags
        .slice(0, 3)
        .forEach((tag, i) => ctx.fillText(tag, 88, (915 + 47 * i) * y, 848));
      drawSource(ctx, source, 88, 1060 * y, 848, 324 * y);
      ctx.fillStyle = INK;
      ctx.font = "500 25px " + FACE;
      ctx.fillText("Designed and built by Flittle", 88, 1458 * y, 848);
    }
    {
      const ctx = prints.right.getContext("2d");
      const y = pageBase(ctx, "right");
      ctx.font = "600 28px " + FACE;
      ctx.fillText("THE PROJECT", 64, 92 * y);
      ctx.font = "600 48px " + FACE;
      wrapped(ctx, title, 64, 200 * y, 896, 60, 2);
      const imageHeight = source
        ? Math.min(900 * y, (896 * source.sh) / source.sw)
        : 560 * y;
      drawSource(
        ctx,
        source,
        64,
        360 * y + (900 * y - imageHeight) / 2,
        896,
        imageHeight,
      );
      ctx.fillStyle = INK;
      ctx.font = "400 30px " + FACE;
      wrapped(ctx, status, 64, 1330 * y, 896, 43, 2);
      ctx.font = "500 26px " + FACE;
      ctx.fillText(
        "Open project details for the complete view",
        64,
        1458 * y,
        896,
      );
    }
  }
  paint();
  return {
    canvases: prints,
    color,
    spineTitle,
    repaint: paint,
    dispose() {
      for (const c of Object.values(prints)) c.width = c.height = 1;
    },
  };
}

// Kept for callers that need a plain paper texture without a project.
export function makeAtlasRightPage() {
  const result = canvas(768, 1146);
  pageBase(result.getContext("2d"), "right");
  return result;
}
