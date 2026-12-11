// Run from the repository root with node tools/test-atlas.mjs
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
// This regression suite uses real Three.js geometry with no GPU or packages.
// Canvas drawing is stubbed. Visual texture checks are a separate verification.
function createCanvas(width = 1, height = 1) {
  const canvas = { width, height };
  const noop = () => {};
  const context = new Proxy(
    {
      canvas,
      measureText: (text) => ({ width: String(text).length * 8 }),
      createLinearGradient: () => ({ addColorStop: noop }),
      createRadialGradient: () => ({ addColorStop: noop }),
      getImageData: (x, y, w, h) => ({
        data: new Uint8ClampedArray(w * h * 4),
      }),
    },
    { get: (target, key) => (key in target ? target[key] : noop) },
  );
  canvas.getContext = () => context;
  return canvas;
}
const local = (f) => pathToFileURL(resolve(f)).href;
const real = local("assets/portfolio/vendor/three.module.min.js");
registerHooks({
  resolve(specifier, context, next) {
    if (
      specifier.endsWith("three.module.min.js") &&
      context.parentURL?.endsWith("atlas-stage.js")
    )
      return {
        shortCircuit: true,
        url:
          "data:text/javascript," +
          encodeURIComponent(
            "export * from " +
              JSON.stringify(real) +
              ";export class WebGLRenderer {shadowMap={};setPixelRatio(){}setSize(){}render(s,c){s.updateMatrixWorld(true)}dispose(){}}",
          ),
      };
    return next(specifier, context);
  },
});
let fn,
  id = 0;
Object.assign(globalThis, {
  document: {
    hidden: false,
    createElement: () => createCanvas(1, 1),
    addEventListener() {},
    removeEventListener() {},
  },
  devicePixelRatio: 1,
  innerWidth: 1440,
  innerHeight: 900,
  ResizeObserver: class {
    observe() {}
    disconnect() {}
  },
  requestAnimationFrame: (f) => ((fn = f), ++id),
  cancelAnimationFrame() {},
});
const { ATLAS_VOLUMES } = await import(local("lib/atlas-data.js"));
const { PROJECTS } = await import(local("lib/projects.js"));
const { ROOM } = await import(local("lib/atlas-room.js"));
const { createAtlasStage, atlasPixelRatio } = await import(
  local("lib/atlas-stage.js")
);
const THREE = await import(real);
const st = { ready: true, hover: -1, active: -1, lamp: true, phase: "shelf" };
let layout, err;
const c = { clientWidth: 1440, clientHeight: 900 };
const stage = createAtlasStage(c, {
  volumes: ATLAS_VOLUMES,
  art: { source: () => null },
  st,
  lite: true,
  reduced: true,
  hoverDevice: false,
  onFrame: (r) => (layout = r),
  onOpened() {},
  onClosed() {},
  onError: (e) => (err = e),
});
let time = 0;
function run(n) {
  for (let i = 0; i < n; i++) {
    fn((time += 32));
    if (err) throw err;
  }
}
assert.equal(ATLAS_VOLUMES.length, PROJECTS.length);
assert.equal(
  new Set(ATLAS_VOLUMES.map((v) => v.project)).size,
  PROJECTS.length,
);
assert(atlasPixelRatio(1920, 1080, 2, false) <= 1);
assert(atlasPixelRatio(390, 844, 3, true) <= 1);
assert.deepEqual(
  stage.shelfBounds.rows.map((row) => row.count),
  [PROJECTS.length],
);
assert(stage.books.every((book) => book.row === 0));
assert(new Set(stage.books.map((book) => book.H)).size >= 5);
assert(new Set(stage.books.map((book) => book.T)).size >= 5);
assert(
  stage.decorativeBooks.length > 0,
  "The lower shelf has decorative books",
);
assert(
  stage.decorativeBooks.every((book) => book.bounds.max.y < ROOM.SHELF.hi),
  "Decorative books stay entirely below the project shelf",
);
const decorations = stage.scene.getObjectByName("Plain decorative shelf books");
assert.equal(
  decorations.children.length,
  3,
  "Decorative books use three batched meshes",
);
assert(decorations.children.every((mesh) => mesh.isInstancedMesh));
for (const book of stage.books) {
  assert(
    Math.abs(
      book.home.y - book.H / 2 - stage.shelfBounds.rows[book.row].baseY,
    ) < 1e-8,
  );
  assert(book.pageH < book.H, "Printed pages stay inside each varied cover");
  assert.equal(book.rightPage.geometry.parameters.height, book.pageH);
  assert.equal(book.leftPage.geometry.parameters.height, book.pageH);
}
stage.setMn(1, 0);
assert.equal(stage.zoom, 1, "Reduced motion starts at the close view");
const immediateNearZ = stage.camera.position.z;
stage.setMn(0, 0);
assert(
  stage.camera.position.z > immediateNearZ,
  "Instant framing updates the camera before a frame",
);
stage.start();
run(4);
console.log(
  "books",
  stage.books.length,
  "camera",
  stage.camera.position.toArray(),
);
const picks = stage.books.map((b) => {
  const p = stage.point(b.home.clone().add(new THREE.Vector3(0, 0, 0.72)));
  return stage.pick(p.x, p.y);
});
console.log("shelf picks", picks);
assert.deepEqual(
  picks,
  Array.from({ length: ATLAS_VOLUMES.length }, (_, i) => i),
);
stage.setMn(1);
for (let i = 0; i < 45; i++) {
  stage.setMn(1);
  run(1);
}
assert.equal(
  stage.zoom,
  1,
  "Repeated framing requests must not restart the intro camera movement",
);
console.log("near camera", stage.camera.position.toArray());
function assertShelvesInFrame(w, h) {
  for (const book of stage.books) {
    for (const x of [-1, 1])
      for (const y of [-1, 1]) {
        const p = stage.point(
          new THREE.Vector3(
            book.home.x + (x * book.T) / 2,
            book.home.y + (y * book.H) / 2,
            book.home.z + 0.72,
          ),
        );
        assert(
          p.x >= 0 && p.x <= w && p.y >= 0 && p.y <= h,
          `Book ${book.index + 1} must fit the ${w}x${h} close-up`,
        );
      }
  }
  for (const book of stage.decorativeBooks) {
    const { min, max } = book.bounds;
    for (const x of [min.x, max.x])
      for (const y of [min.y, max.y]) {
        const p = stage.point(new THREE.Vector3(x, y, max.z));
        assert(
          p.x >= 0 && p.x <= w && p.y >= 0 && p.y <= h,
          `Decorative book ${book.index + 1} must fit the ${w}x${h} close view`,
        );
      }
  }
}
assertShelvesInFrame(1440, 900);
for (const book of stage.decorativeBooks) {
  const p = stage.point(book.position.clone().setZ(book.bounds.max.z));
  assert.equal(
    stage.pick(p.x, p.y),
    null,
    "Decorative books never select a project",
  );
}
stage.openBook(0);
run(54);
assert.equal(st.phase, "open");
console.log("open quad", layout.pageQuad);
function assertFull(w, h) {
  [
    [0, 0],
    [w, 0],
    [w, h],
    [0, h],
  ].forEach(([x, y], i) => {
    assert(Math.abs(layout.pageQuad[i].x - x) < 1e-6);
    assert(Math.abs(layout.pageQuad[i].y - y) < 1e-6);
  });
}
let centre = (q) => ({
  x: (q[0].x + q[2].x) / 2,
  y: (q[0].y + q[2].y) / 2,
  w: q[1].x - q[0].x,
  h: q[2].y - q[1].y,
});
console.log("open centre", centre(layout.pageQuad));
st.phase = "enteringFull";
run(18);
console.log("fullscreen at", layout.full, centre(layout.pageQuad));
run(2);
console.log("fullscreen final", layout.full, centre(layout.pageQuad));
assertFull(1440, 900);
const beforeFull = stage.performanceStats.renders;
run(60);
assert.equal(
  stage.performanceStats.renders,
  beforeFull,
  "Fullscreen camera state must pause WebGL",
);
stage.putBack();
run(80);
assert.equal(st.phase, "shelf");
stage.setList(true);
run(20);
const listPicks = [];
for (let i = 0; i < ATLAS_VOLUMES.length; i++) {
  stage.focusSlot(i);
  run(25);
  const b = stage.books[i];
  const p = stage.point(b.outerCover.getWorldPosition(new THREE.Vector3()));
  listPicks.push(stage.pick(p.x, p.y));
}
console.log("list picks", listPicks);
assert.deepEqual(
  listPicks,
  Array.from({ length: ATLAS_VOLUMES.length }, (_, i) => i),
);
st.hover = ATLAS_VOLUMES.length - 1;
run(1);
console.log("cover quad", layout.listQuad);
stage.setList(false);
run(20);
st.hover = -1;
for (const [w, h] of [
  [1920, 1080],
  [768, 1024],
  [390, 844],
]) {
  c.clientWidth = w;
  c.clientHeight = h;
  globalThis.innerWidth = w;
  globalThis.innerHeight = h;
  stage.resize();
  stage.setMn(0);
  run(45);
  const shelfPicks = stage.books.map((b) => {
    const p = stage.point(b.home.clone().add(new THREE.Vector3(0, 0, 0.72)));
    return stage.pick(p.x, p.y);
  });
  assert.deepEqual(
    shelfPicks,
    Array.from({ length: ATLAS_VOLUMES.length }, (_, i) => i),
  );
  const farZ = stage.camera.position.z;
  stage.setMn(1);
  run(45);
  assert(
    stage.camera.position.z < farZ * 0.8,
    "Shelf close-up must visibly move closer",
  );
  assertShelvesInFrame(w, h);
  stage.openBook(ATLAS_VOLUMES.length - 1);
  run(54);
  assert.equal(st.phase, "open");
  assert.equal(layout.pageOK, w >= 609);
  console.log(
    "responsive",
    w,
    h,
    "pageOK",
    layout.pageOK,
    "window",
    centre(layout.page),
  );
  if (layout.pageOK) {
    st.phase = "enteringFull";
    run(20);
    assertFull(w, h);
  }
  stage.putBack();
  run(80);
  assert.equal(st.phase, "shelf");
  stage.goAway("about");
  run(34);
  assert(Number.isFinite(stage.camera.position.x));
  stage.backAway();
  run(34);
  stage.goAway("contact");
  run(90);
  stage.backAway();
  run(34);
  stage.toggleLamp();
  run(20);
  stage.toggleLamp();
  run(20);
}
run(500);
const beforeIdle = { ...stage.performanceStats };
for (let i = 0; i < 360; i++) {
  fn((time += 1000 / 60));
  if (err) throw err;
}
const idleRenders = stage.performanceStats.renders - beforeIdle.renders;
const idleShadows =
  stage.performanceStats.shadowUpdates - beforeIdle.shadowUpdates;
assert(idleRenders <= 122, "Lite idle rendering stays at 20 fps or lower");
assert.equal(idleShadows, 0, "Settled room must reuse its shadow map");
console.log("six seconds idle", {
  renders: idleRenders,
  shadowUpdates: idleShadows,
});
stage.openBook(0);
run(70);
st.reader = true;
const beforeReader = stage.performanceStats.renders;
run(60);
assert.equal(
  stage.performanceStats.renders,
  beforeReader,
  "Project reader must pause WebGL",
);
st.readerVisible = false;
const beforeHiddenReader = stage.performanceStats.skyOnlyFrames;
const beforeSwitch = stage.performanceStats.renders;
assert.equal(stage.switchOpenBook(-1), false);
assert.equal(stage.switchOpenBook(stage.books.length), false);
for (const index of [1, 2, 3, 4, 5, 6, 0, 6]) {
  const previous = st.active;
  assert(stage.switchOpenBook(index));
  assert.equal(st.active, index);
  assert.equal(st.phase, "open");
  assert.equal(stage.currentLayout().active, index);
  assert(stage.currentLayout().page.every((p) => Number.isFinite(p.x + p.y)));
  if (previous !== index) {
    assert(
      stage.books[previous].grp.position.distanceTo(
        stage.books[previous].home,
      ) < 1e-8,
    );
    assert.equal(stage.books[previous].hinge.rotation.y, 0);
  }
  run(2);
}
assert.equal(
  stage.performanceStats.renders,
  beforeSwitch,
  "Switching project details must keep the room renderer paused",
);
run(60);
assert.equal(
  stage.performanceStats.skyOnlyFrames,
  beforeHiddenReader,
  "Static project reader must pause frame updates",
);
st.readerVisible = true;
run(2);
assert(stage.performanceStats.skyOnlyFrames > beforeHiddenReader);
st.reader = false;
stage.putBack();
run(180);
assert.equal(st.active, -1);
assert.equal(st.phase, "shelf");
assert.equal(stage.switchOpenBook(0), false);
for (const book of stage.books) {
  assert(
    book.grp.position.distanceTo(book.home) < 1e-3,
    "Every project returns to its own shelf slot",
  );
  assert.equal(book.hinge.rotation.y, 0);
}
stage.dispose();
console.log(
  "PASS actual geometry shelf/list picking, opening, dolly, full-screen lifecycle, portrait/mobile, About, Contact and lamp transitions. Projection coordinates reported for inspection.",
);
