import { RoundedBoxGeometry } from "../assets/portfolio/vendor/rounded-box.js";
import { ATLAS_VOLUMES } from "./atlas-data.js";
import {
  createAtlasArt,
  makeAtlasCloth,
  makeAtlasPrints,
} from "./atlas-book-art.js";
import { ROOM } from "./atlas-room.js";

export const BD = 1.42;
export const BH = 2.1;
export const PAGE_W = BD - 0.08;
export const PAGE_H = BH - 0.1;
export const GAP = 0.016;
const P = (px, z) => ((px - 720) / 69.5) * ((27 - z) / 27);
export const ROW_CX = (P(665, 0.52) + P(1050, 0.52)) / 2;
const BOOK_HEIGHTS = [2.28, 1.88, 2.42, 2.05, 2.21, 1.94, 2.34];
const BOOK_THICKNESSES = [0.58, 0.76, 0.52, 0.66, 0.84, 0.6, 0.7];

function shelfLayout(count) {
  const shelf = ROOM.SHELF;
  const widths = Array.from(
    { length: count },
    (_, i) => BOOK_THICKNESSES[i % BOOK_THICKNESSES.length],
  );
  const heights = Array.from(
    { length: count },
    (_, i) => BOOK_HEIGHTS[i % BOOK_HEIGHTS.length],
  );
  const placements = [];
  const homeZ = shelf.zf - 0.08 - BD / 2;
  const rows = [{ index: 0, startIndex: 0, count, baseY: shelf.hi }]
    .filter((row) => row.count > 0)
    .map((row) => {
      const indices = Array.from(
        { length: row.count },
        (_, i) => row.startIndex + i,
      );
      const rowWidths = indices.map((index) => widths[index]);
      const width =
        rowWidths.reduce((sum, value) => sum + value, 0) +
        Math.max(0, row.count - 1) * GAP;
      const x0 = ROW_CX - width / 2;
      const y1 =
        row.baseY + Math.max(...indices.map((index) => heights[index]));
      let x = x0;
      for (const index of indices) {
        placements[index] = {
          index,
          row: row.index,
          x: x + widths[index] / 2,
          y: row.baseY + heights[index] / 2,
          z: homeZ,
          baseY: row.baseY,
          thickness: widths[index],
          height: heights[index],
        };
        x += widths[index] + GAP;
      }
      return {
        ...row,
        indices,
        widths: rowWidths,
        width,
        x0,
        x1: x0 + width,
        center: ROW_CX,
        y0: row.baseY,
        y1,
        height: y1 - row.baseY,
        centerY: (row.baseY + y1) / 2,
        homeYs: indices.map((index) => placements[index].y),
      };
    });
  const x0 = Math.min(...rows.map((row) => row.x0));
  const x1 = Math.max(...rows.map((row) => row.x1));
  const y0 = Math.min(...rows.map((row) => row.y0));
  const y1 = Math.max(...rows.map((row) => row.y1));
  return {
    widths,
    rows,
    placements,
    width: x1 - x0,
    center: ROW_CX,
    x0,
    x1,
    y0,
    y1,
    height: y1 - y0,
    centerY: (y0 + y1) / 2,
    homeZ,
    z0: homeZ - BD / 2,
    z1: homeZ + BD / 2 + 0.0062,
  };
}

const defaultLayout = shelfLayout(ATLAS_VOLUMES.length);
export const ROW_X0 = defaultLayout.x0;
export const ROW_X1 = defaultLayout.x1;

export function createAtlasBooks(
  THREE,
  scene,
  { volumes, art: sharedArt, lite = false } = {},
) {
  if (!Array.isArray(volumes) || volumes.length === 0)
    throw new Error("The atlas shelf needs at least one project.");
  const art = sharedArt || createAtlasArt(volumes);
  const ownArt = !sharedArt;
  const maps = new Set(),
    materials = new Set(),
    geometries = new Set();
  let disposed = false;

  function texture(image) {
    const map = new THREE.CanvasTexture(image);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = lite ? 1 : 2;
    maps.add(map);
    return map;
  }

  function material(settings) {
    const mat = new THREE.MeshStandardMaterial({
      roughness: 0.85,
      metalness: 0,
      ...settings,
    });
    materials.add(mat);
    return mat;
  }

  function printedMaterial(map) {
    const mat = new THREE.MeshBasicMaterial({ map, toneMapped: false });
    materials.add(mat);
    return mat;
  }

  function box(w, h, d, radius, segments = 1) {
    const geometry = new RoundedBoxGeometry(w, h, d, segments, radius);
    geometries.add(geometry);
    return geometry;
  }

  function plane(w, h) {
    const geometry = new THREE.PlaneGeometry(w, h);
    geometries.add(geometry);
    return geometry;
  }

  const edge = document.createElement("canvas");
  edge.width = 128;
  edge.height = 512;
  const ec = edge.getContext("2d");
  ec.fillStyle = "#e9e2ce";
  ec.fillRect(0, 0, edge.width, edge.height);
  for (let y = 0; y < edge.height; y += 3) {
    ec.fillStyle = y % 9 === 0 ? "rgba(100,84,59,.15)" : "rgba(100,84,59,.075)";
    ec.fillRect(0, y, edge.width, 0.65);
  }
  const edgeShade = ec.createLinearGradient(0, 0, edge.width, 0);
  edgeShade.addColorStop(0, "rgba(95,80,57,.13)");
  edgeShade.addColorStop(0.12, "rgba(95,80,57,0)");
  edgeShade.addColorStop(0.85, "rgba(255,255,255,.10)");
  edgeShade.addColorStop(1, "rgba(95,80,57,.07)");
  ec.fillStyle = edgeShade;
  ec.fillRect(0, 0, edge.width, edge.height);
  const edgeMap = texture(edge);
  const pageMaterial = material({ map: edgeMap, roughness: 0.92 });
  const cloth = makeAtlasCloth();
  const clothMap = texture(cloth);

  const layout = shelfLayout(volumes.length);
  const hits = [];

  const books = volumes.map((volume, index) => {
    const placement = layout.placements[index];
    const row = placement.row;
    const T = placement.thickness;
    const H = placement.height;
    const pageW = PAGE_W;
    const pageH = H - 0.1;
    const ct = Math.min(0.026, T * 0.06);
    const pageThickness = T - 2 * ct - 0.008;
    const grp = new THREE.Group();
    grp.name = `Atlas ${String(index + 1).padStart(2, "0")} — ${volume.name}`;
    grp.position.set(placement.x, placement.y, placement.z);
    scene.add(grp);
    const home = grp.position.clone();
    const pivot = new THREE.Group();
    grp.add(pivot);
    const prints = makeAtlasPrints(volume, index, art, {
      height: H,
      thickness: T,
      pageW,
      pageH,
    });
    const printMaps = {};
    for (const [key, image] of Object.entries(prints.canvases))
      printMaps[key] = texture(image);
    const paper = material({
      color: prints.color,
      map: clothMap,
      roughness: 0.96,
    });
    const localHits = [];

    function mesh(parent, geo, mat, px = 0, py = 0, pz = 0, hit = true) {
      const obj = new THREE.Mesh(geo, mat);
      obj.position.set(px, py, pz);
      obj.castShadow = obj.receiveShadow = true;
      obj.userData.index =
        obj.userData.bookIndex =
        obj.userData.projectIndex =
          index;
      parent.add(obj);
      if (hit) {
        hits.push(obj);
        localHits.push(obj);
      }
      return obj;
    }

    const boardShape = box(ct, H, BD, 0.009);
    const back = mesh(pivot, boardShape, paper, -T / 2 + ct / 2);
    const pages = mesh(
      pivot,
      box(pageThickness, H - 0.075, BD - 0.065, 0.008),
      pageMaterial,
      0,
      0,
      -0.025,
    );
    const spine = mesh(
      pivot,
      box(T, H, 0.05, 0.018),
      paper,
      0,
      0,
      BD / 2 - 0.02,
    );
    const spineFace = mesh(
      pivot,
      plane(T * 0.98, H * 0.995),
      printedMaterial(printMaps.spine),
      0,
      0,
      BD / 2 + 0.0062,
    );
    spineFace.castShadow = false;

    const hinge = new THREE.Group();
    hinge.position.set(T / 2 - ct / 2, 0, BD / 2 - 0.02);
    pivot.add(hinge);
    const cover = mesh(hinge, boardShape, paper, 0, 0, -BD / 2 + 0.02);
    const outerCover = mesh(
      hinge,
      plane(BD - 0.02, H - 0.02),
      printedMaterial(printMaps.cover),
      ct / 2 + 0.0012,
      0,
      -BD / 2 + 0.02,
    );
    outerCover.rotation.y = Math.PI / 2;
    outerCover.castShadow = false;

    const leftPage = mesh(
      hinge,
      plane(pageW, pageH),
      printedMaterial(printMaps.left),
      -ct / 2 - 0.0015,
      0,
      -BD / 2 + 0.02,
      false,
    );
    leftPage.rotation.y = -Math.PI / 2;
    leftPage.castShadow = false;
    const rightPage = mesh(
      pivot,
      plane(pageW, pageH),
      printedMaterial(printMaps.right),
      pageThickness / 2 + 0.002,
      0,
      -0.02,
      false,
    );
    rightPage.rotation.y = Math.PI / 2;
    rightPage.castShadow = false;

    return {
      index,
      volume,
      spineTitle: prints.spineTitle,
      grp,
      pivot,
      hinge,
      home,
      T,
      H,
      pageW,
      pageH,
      ct,
      row,
      back,
      pages,
      spine,
      spineFace,
      cover,
      outerCover,
      leftPage,
      rightPage,
      // These aliases keep canvas projection and geometry inspection simple.
      root: grp,
      height: H,
      thickness: T,
      page: rightPage,
      intro: leftPage,
      pagePoints: [
        new THREE.Vector3(-pageW / 2, pageH / 2, 0),
        new THREE.Vector3(pageW / 2, pageH / 2, 0),
        new THREE.Vector3(pageW / 2, -pageH / 2, 0),
        new THREE.Vector3(-pageW / 2, -pageH / 2, 0),
      ],
      hits: localHits,
      pull: 0,
      pv: 0,
      side: 0,
      sv: 0,
      lean: 0,
      lv: 0,
      near: 0,
      nv: 0,
      refresh() {
        prints.repaint();
        for (const map of Object.values(printMaps)) map.needsUpdate = true;
      },
      releasePrints() {
        prints.dispose();
      },
    };
  });

  // Decorative volumes share three instanced draws and never enter the hit list.
  const decorativeGroup = new THREE.Group();
  decorativeGroup.name = "Plain decorative shelf books";
  decorativeGroup.userData.decorative = true;
  scene.add(decorativeGroup);
  const decorativeBooks = [];
  const dummyWidths = [0.28, 0.36, 0.23, 0.4, 0.26, 0.33, 0.29, 0.25];
  const dummyHeights = [1.62, 1.9, 1.46, 1.78, 1.56, 1.98, 1.69, 1.84];
  const dummyDepths = [1.1, 1.2, 1.12, 1.26, 1.14, 1.3, 1.18, 1.22];
  const dummyColours = [
    "#52647a",
    "#82684f",
    "#b5bab1",
    "#ab997e",
    "#557a75",
    "#9e7c60",
    "#b3b8ac",
    "#707c91",
  ];
  const dummyGap = 0.025;
  const dummySpan =
    dummyWidths.reduce((sum, value) => sum + value, 0) +
    (dummyWidths.length - 1) * dummyGap;
  let dummyX = 0.8 - dummySpan / 2;
  function decorativeBook(T, H, D, color, x, y, rotated = false) {
    const position = new THREE.Vector3(x, y, ROOM.SHELF.zf - 0.1 - D / 2);
    const rotation = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 0, 1),
      rotated ? Math.PI / 2 : 0,
    );
    const matrix = new THREE.Matrix4().compose(
      position,
      rotation,
      new THREE.Vector3(1, 1, 1),
    );
    const size = new THREE.Vector3(T, H, D);
    const bounds = new THREE.Box3(
      size.clone().multiplyScalar(-0.5),
      size
        .clone()
        .multiplyScalar(0.5)
        .add(new THREE.Vector3(0, 0, 0.003)),
    ).applyMatrix4(matrix);
    decorativeBooks.push({
      index: decorativeBooks.length,
      position,
      size,
      matrix,
      bounds,
      color,
      orientation: rotated ? "stacked" : "upright",
      decorative: true,
    });
  }
  dummyWidths.forEach((T, index) => {
    const H = dummyHeights[index];
    decorativeBook(
      T,
      H,
      dummyDepths[index],
      dummyColours[index],
      dummyX + T / 2,
      ROOM.SHELF.lo + H / 2,
    );
    dummyX += T + dummyGap;
  });
  let stackY = ROOM.SHELF.lo;
  [
    [0.2, 1.64, 1.1, "#77889d", 3.45],
    [0.24, 1.48, 1.18, "#9c8269", 3.51],
    [0.18, 1.72, 1.05, "#c1b49b", 3.41],
  ].forEach(([T, H, D, color, x]) => {
    decorativeBook(T, H, D, color, x, stackY + T / 2, true);
    stackY += T;
  });
  const dummyGeometry = new THREE.BoxGeometry(1, 1, 1);
  geometries.add(dummyGeometry);
  const dummyCovers = new THREE.InstancedMesh(
    dummyGeometry,
    material({ color: "#ffffff", map: clothMap, roughness: 0.96 }),
    decorativeBooks.length * 3,
  );
  const dummyPages = new THREE.InstancedMesh(
    dummyGeometry,
    pageMaterial,
    decorativeBooks.length,
  );
  const dummyBands = new THREE.InstancedMesh(
    dummyGeometry,
    material({ color: "#b8a579", roughness: 0.68, metalness: 0.35 }),
    decorativeBooks.length * 2,
  );
  const partMatrix = new THREE.Matrix4();
  const partPosition = new THREE.Vector3();
  const partScale = new THREE.Vector3();
  const identity = new THREE.Quaternion();
  function setPart(mesh, index, book, x, y, z, w, h, d, color) {
    partMatrix.compose(
      partPosition.set(x, y, z),
      identity,
      partScale.set(w, h, d),
    );
    partMatrix.premultiply(book.matrix);
    mesh.setMatrixAt(index, partMatrix);
    if (color) mesh.setColorAt(index, new THREE.Color(color));
  }
  const decorativeBounds = new THREE.Box3();
  decorativeBooks.forEach((book, index) => {
    const { x: T, y: H, z: D } = book.size;
    decorativeBounds.union(book.bounds);
    setPart(
      dummyCovers,
      index * 3,
      book,
      -T / 2 + 0.009,
      0,
      0,
      0.018,
      H,
      D,
      book.color,
    );
    setPart(
      dummyCovers,
      index * 3 + 1,
      book,
      T / 2 - 0.009,
      0,
      0,
      0.018,
      H,
      D,
      book.color,
    );
    setPart(
      dummyCovers,
      index * 3 + 2,
      book,
      0,
      0,
      D / 2 - 0.02,
      T,
      H,
      0.04,
      book.color,
    );
    setPart(
      dummyPages,
      index,
      book,
      0,
      0,
      -0.015,
      T - 0.036,
      H - 0.06,
      D - 0.05,
    );
    setPart(
      dummyBands,
      index * 2,
      book,
      0,
      H / 2 - 0.16,
      D / 2 + 0.001,
      T * 0.72,
      0.018,
      0.004,
    );
    setPart(
      dummyBands,
      index * 2 + 1,
      book,
      0,
      -H / 2 + 0.18,
      D / 2 + 0.001,
      T * 0.72,
      0.018,
      0.004,
    );
  });
  for (const mesh of [dummyCovers, dummyPages, dummyBands]) {
    mesh.name = "Decorative book parts";
    mesh.userData.decorative = true;
    mesh.castShadow = mesh !== dummyBands;
    mesh.receiveShadow = true;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
    decorativeGroup.add(mesh);
  }

  function updateTextures(index) {
    if (disposed) return;
    if (Number.isInteger(index) && books[index]) books[index].refresh();
    else for (const book of books) book.refresh();
  }
  const unsubscribe = art.subscribe?.(updateTextures);

  return {
    books,
    hits,
    layout,
    decorativeBooks,
    decorativeGroup,
    decorativeBounds,
    art,
    updateTextures,
    dispose() {
      if (disposed) return;
      disposed = true;
      unsubscribe?.();
      for (const book of books) {
        scene.remove(book.grp);
        book.releasePrints();
      }
      scene.remove(decorativeGroup);
      for (const geometry of geometries) geometry.dispose();
      for (const mat of materials) mat.dispose();
      for (const map of maps) map.dispose();
      edge.width = edge.height = 1;
      cloth.width = cloth.height = 1;
      if (ownArt) art.dispose();
      geometries.clear();
      materials.clear();
      maps.clear();
    },
  };
}
