import { RoundedBoxGeometry } from "../assets/portfolio/vendor/rounded-box.js";
import {
  canvasTexture,
  createRoomMaterials,
  paintCanvas,
  seededRandom,
} from "./atlas-materials.js";

const clamp = (value, low = 0, high = 1) =>
  Math.max(low, Math.min(high, value));
const mix = (a, b, amount) => a + (b - a) * amount;
const out3 = (value) => 1 - (1 - value) ** 3;
const inOut3 = (value) =>
  value < 0.5 ? 4 * value ** 3 : 1 - (-2 * value + 2) ** 3 / 2;
const windowEase = (start, end, value) =>
  inOut3(clamp((value - start) / (end - start)));

export const ROOM = {
  S: 69.5,
  CZ: 27,
  CY: 4.33,
  SHELF: {
    x0: (((607 - 720) / 69.5) * 26.4) / 27,
    x1: (((1278 - 720) / 69.5) * 26.4) / 27,
    zf: 0.6,
    zb: -1,
    hi: 6.93,
    lo: 4.57,
    top: 9.67,
    t: 0.1,
  },
  PH_R: ((190 / 69.5) * 27.9) / 27,
  PH_G: ((165 / 69.5) * 27.9) / 27,
};

export function mockupPoint(THREE, x, y, z = 0) {
  const scale = (ROOM.CZ - z) / ROOM.CZ;
  return new THREE.Vector3(
    ((x - 720) / ROOM.S) * scale,
    ((450 - y) / ROOM.S) * scale + ROOM.CY,
    z,
  );
}

export function mockupLength(pixels, z = 0) {
  return ((pixels / ROOM.S) * (ROOM.CZ - z)) / ROOM.CZ;
}

function spinEase(value) {
  // Solve the supplied cubic-bezier(.3, 0, .2, 1).
  let time = value;
  for (let i = 0; i < 8; i++) {
    const x =
      3 * (1 - time) ** 2 * time * 0.3 +
      3 * (1 - time) * time ** 2 * 0.2 +
      time ** 3;
    const slope =
      0.9 * (1 - time) ** 2 - 0.6 * (1 - time) * time + 2.4 * time ** 2;
    if (Math.abs(slope) > 0.00001) time = clamp(time - (x - value) / slope);
  }
  return 3 * (1 - time) * time ** 2 + time ** 3;
}

function createPortholeSky(THREE, reduced, lite) {
  const random = seededRandom(11);
  const stars = Array.from({ length: 260 }, () => [
    random(),
    random(),
    random(),
    random(),
  ]);
  const moon = paintCanvas(288, 288, (context) => {
    context.fillStyle = "#fff1d2";
    context.beginPath();
    context.arc(144, 144, 36, 0, Math.PI * 2);
    context.fill();
    context.globalCompositeOperation = "destination-out";
    context.beginPath();
    context.arc(131, 134, 0.97 * 36, 0, Math.PI * 2);
    context.fill();
  });
  const textCanvas = paintCanvas(1024, 1024, (context) => {
    context.fillStyle = "#fff";
    context.textAlign = "center";
    context.font = "600 64px Inter";
    context.fillText("Flittle", 512, 330);
    context.font = "400 34px Inter";
    [
      "A small team. The whole build.",
      "Custom software, market intelligence",
      "and synthetic customer research.",
      "",
      "From the first question",
      "to a working answer.",
    ].forEach((line, i) => context.fillText(line, 512, 420 + i * 50));
  });
  const data = textCanvas.getContext("2d").getImageData(0, 0, 1024, 1024).data;
  const textRandom = seededRandom(4);
  const points = [];
  for (let y = 0; y < 1024; y += 3) {
    for (let x = 0; x < 1024; x += 3) {
      if (data[(y * 1024 + x) * 4] > 140 && textRandom() < 0.62) {
        points.push({
          x: x + (textRandom() - 0.5) * 2,
          y: y + (textRandom() - 0.5) * 2,
          group: Math.floor(textRandom() * 3),
          seed: textRandom(),
        });
      }
    }
  }
  // The porthole is a small part of the room. Keep its twinkle independent
  // of the render loop so a canvas upload does not compete with book motion.
  const resolution = lite ? 384 : 512;
  const canvas = paintCanvas(resolution, resolution, () => {});
  const context = canvas.getContext("2d");
  context.scale(resolution / 1024, resolution / 1024);
  const texture = canvasTexture(THREE, canvas);
  texture.name = "Atlas porthole sky";
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.anisotropy = 1;
  let lastPaint = -Infinity;
  let lastAbout = -1;
  function paint(time, about, aboutTime) {
    const transition = Math.abs(about - lastAbout) > 0.002;
    const interval = about > 0 ? 1 / (lite ? 16 : 20) : 1 / (lite ? 10 : 12);
    if (lastPaint >= 0 && !transition) {
      if (reduced && about === 0) return;
      if (time - lastPaint < interval) return;
    }
    lastPaint = time;
    lastAbout = about;
    const width = 1024;
    const height = 1024;
    const background = context.createLinearGradient(0, 0, 0, height);
    ["#050a18", "#0a1330", "#111d42", "#1a2950", "#2a3760"].forEach(
      (color, i) => background.addColorStop([0, 0.35, 0.62, 0.82, 1][i], color),
    );
    context.fillStyle = background;
    context.fillRect(0, 0, width, height);
    context.fillStyle = "#e9eeff";
    for (const star of stars) {
      const size = star[2] > 0.93 ? 2.2 : 1.1;
      const twinkle =
        0.55 + 0.45 * Math.sin(time * 0.9 * (1 + 3 * star[3]) + 20 * star[2]);
      context.globalAlpha =
        (0.25 + 0.75 * star[2]) * twinkle * (1 - 0.85 * about);
      context.fillRect(star[0] * width, star[1] * height * 0.86, size, size);
    }
    context.globalAlpha = 1;
    const moonX = 0.336 * width;
    const moonY = 0.327 * height;
    const halo = context.createRadialGradient(
      moonX,
      moonY,
      0,
      moonX,
      moonY,
      144,
    );
    halo.addColorStop(0, "rgba(255,240,210,.22)");
    halo.addColorStop(1, "rgba(255,240,210,0)");
    context.fillStyle = halo;
    context.fillRect(moonX - 144, moonY - 144, 288, 288);
    context.drawImage(moon, moonX - 144, moonY - 144);
    context.fillStyle = "rgba(40,48,80,.55)";
    for (let i = 0; i < 5; i++) {
      context.beginPath();
      context.ellipse(
        width * (0.2 + 0.17 * i),
        height * (0.87 + 0.02 * (i % 2)),
        width * 0.16,
        height * 0.025,
        0,
        0,
        Math.PI * 2,
      );
      context.fill();
    }
    context.fillStyle = "#070a17";
    context.beginPath();
    context.moveTo(0, height);
    for (let x = 0; x <= width; x += 4) {
      context.lineTo(
        x,
        0.9 * height -
          Math.sin(0.006 * x) * 0.02 * height -
          Math.sin(0.017 * x + 1) * 0.008 * height,
      );
    }
    context.lineTo(width, height);
    context.closePath();
    context.fill();
    if (about > 0) {
      const colors = ["#ffe7c2", "#e9eeff", "#c8d6ff"];
      for (const point of points) {
        const appear = inOut3(
          clamp((aboutTime - [0.1, 0.3, 0.5][point.group]) / 0.5),
        );
        context.fillStyle = colors[point.group];
        context.globalAlpha =
          appear * (0.55 + 0.45 * Math.sin(2 * time + 9 * point.seed));
        context.fillRect(point.x, point.y, 1.8 + point.seed, 1.8 + point.seed);
      }
      context.globalAlpha = 1;
    }
    texture.needsUpdate = true;
  }
  paint(0, 0, 0);
  return { texture, paint };
}

export function createAtlasRoom(
  THREE,
  scene,
  { lite = false, reduced = false } = {},
) {
  const group = new THREE.Group();
  group.name = "Atlas study";
  scene.add(group);
  const materials = createRoomMaterials(THREE, { lite });
  const { material, brass, brassDark } = materials;
  const P = (x, y, z = 0) => mockupPoint(THREE, x, y, z);
  const L = mockupLength;
  const shelf = ROOM.SHELF;
  const sky = createPortholeSky(THREE, reduced, lite);
  const buildParts = [];
  let buildPartStart = 0;
  function finishBuildPart(id, label, dependsOn = []) {
    const objects = group.children
      .slice(buildPartStart)
      .filter((object) => object.isMesh || object.isGroup || object.isPoints);
    buildPartStart = group.children.length;
    const existing = buildParts.find((part) => part.id === id);
    if (existing) existing.objects.push(...objects);
    else buildParts.push({ id, label, dependsOn, objects });
  }

  function mesh(geometry, surface, parent = group, shadows = true) {
    const object = new THREE.Mesh(geometry, surface);
    object.castShadow = shadows;
    object.receiveShadow = shadows;
    parent.add(object);
    return object;
  }
  function box(
    width,
    height,
    depth,
    surface,
    position,
    radius = 0.02,
    parent = group,
  ) {
    const object = mesh(
      new RoundedBoxGeometry(width, height, depth, 1, radius),
      surface,
      parent,
    );
    object.position.copy(position);
    return object;
  }
  function cylinder(
    top,
    bottom,
    height,
    surface,
    position,
    segments = 20,
    parent = group,
  ) {
    const object = mesh(
      new THREE.CylinderGeometry(top, bottom, height, segments),
      surface,
      parent,
    );
    object.position.copy(position);
    return object;
  }
  function rod(start, end, radius, surface, parent = group, segments = 12) {
    const offset = end.clone().sub(start);
    const object = cylinder(
      radius,
      radius,
      offset.length(),
      surface,
      start.clone().add(end).multiplyScalar(0.5),
      segments,
      parent,
    );
    object.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      offset.normalize(),
    );
    return object;
  }
  function sphere(radius, surface, position, parent = group, shadows = true) {
    const small = radius < 0.12;
    const object = mesh(
      new THREE.SphereGeometry(radius, small ? 8 : 20, small ? 6 : 12),
      surface,
      parent,
      shadows,
    );
    object.position.copy(position);
    return object;
  }
  function ring(
    radius,
    tube,
    surface,
    position,
    parent = group,
    arc = Math.PI * 2,
    radial = 8,
    tubular = 56,
  ) {
    const object = mesh(
      new THREE.TorusGeometry(radius, tube, radial, tubular, arc),
      surface,
      parent,
    );
    object.position.copy(position);
    return object;
  }
  const vector = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

  // Wall, paneling and floor share the mockup's fixed world origin.
  const wall = mesh(new THREE.PlaneGeometry(160, 70), materials.wall);
  wall.position.set(0, 30, -1);
  wall.castShadow = false;
  const moonPatchMaterial = new THREE.MeshBasicMaterial({
    map: materials.moonPatch,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    opacity: 0.075,
  });
  const moonPatch = mesh(
    new THREE.PlaneGeometry(5, 5),
    moonPatchMaterial,
    group,
    false,
  );
  moonPatch.position.copy(P(380, 470, -0.99));
  moonPatch.scale.set(1.3, 0.8, 1);
  const wainscotHeight = P(0, 487, -1).y;
  const wainscot = mesh(
    new THREE.PlaneGeometry(160, wainscotHeight),
    materials.wainscot,
  );
  wainscot.position.set(0, wainscotHeight / 2, -0.97);
  wainscot.castShadow = false;
  box(
    160,
    0.09,
    0.12,
    material("#0a0f20", 0.6),
    vector(0, wainscotHeight + 0.02, -0.92),
  );
  const floor = mesh(new THREE.PlaneGeometry(160, 80), materials.floor);
  floor.position.set(0, 0, 39);
  floor.rotation.x = -Math.PI / 2;
  floor.castShadow = false;
  finishBuildPart("room-base", "Lay the room");

  const porthole = P(232, 262, -0.9);
  porthole.radius = ROOM.PH_R;
  porthole.glassRadius = ROOM.PH_G;
  const portholeGlassMaterial = new THREE.MeshBasicMaterial({
    map: sky.texture,
    toneMapped: false,
  });
  const glass = mesh(
    new THREE.CircleGeometry(ROOM.PH_G, 96),
    portholeGlassMaterial,
    group,
    false,
  );
  glass.position.set(porthole.x, porthole.y, -0.96);
  const shine = mesh(
    new THREE.CircleGeometry(ROOM.PH_G, 96),
    new THREE.MeshStandardMaterial({
      color: "#000",
      roughness: 0.12,
      transparent: true,
      opacity: 0.08,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
    group,
    false,
  );
  shine.position.set(porthole.x, porthole.y, -0.84);
  const portholeFrame = ring(
    (ROOM.PH_R + ROOM.PH_G) / 2,
    (ROOM.PH_R - ROOM.PH_G) / 2,
    brassDark,
    vector(porthole.x, porthole.y, -0.86),
    group,
    Math.PI * 2,
    lite ? 10 : 12,
    lite ? 64 : 80,
  );
  portholeFrame.scale.z = 0.55;
  ring(ROOM.PH_G + 0.02, 0.06, brass, vector(porthole.x, porthole.y, -0.8));
  const portholeRivets = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.045, 8, 6),
    brass,
    24,
  );
  const rivetMatrix = new THREE.Matrix4();
  for (let i = 0; i < 24; i++) {
    const angle = (i / 24) * Math.PI * 2;
    rivetMatrix.makeTranslation(
      porthole.x + Math.cos(angle) * (ROOM.PH_R - 0.1),
      porthole.y + Math.sin(angle) * (ROOM.PH_R - 0.1),
      -0.74,
    );
    portholeRivets.setMatrixAt(i, rivetMatrix);
  }
  group.add(portholeRivets);
  finishBuildPart("room-window", "Place the window", ["room-base"]);

  const shelfWidth = shelf.x1 - shelf.x0;
  const shelfDepth = shelf.zf - shelf.zb;
  const shelfX = (shelf.x0 + shelf.x1) / 2;
  const shelfZ = (shelf.zf + shelf.zb) / 2;
  for (const y of [shelf.hi, shelf.lo]) {
    box(
      shelfWidth,
      0.1,
      shelfDepth,
      materials.ebony,
      vector(shelfX, y - 0.05, shelfZ),
    );
    box(
      shelfWidth,
      0.035,
      0.03,
      brass,
      vector(shelfX, y - 0.02, shelf.zf + 0.01),
      0.005,
    );
  }
  box(
    shelfWidth,
    0.09,
    shelfDepth * 0.4,
    materials.ebony,
    vector(shelfX, shelf.top, shelf.zb + shelfDepth * 0.2),
  );
  box(
    shelfWidth,
    0.03,
    0.03,
    brass,
    vector(shelfX, shelf.top + 0.03, shelf.zb + shelfDepth * 0.4),
    0.005,
  );
  for (const [x, low, high] of [
    [1092, shelf.lo, shelf.top],
    [1273, shelf.lo - 0.25, shelf.top],
    [632, shelf.lo, shelf.hi - 0.1],
  ]) {
    rod(
      vector(P(x, 0, 0.6).x, low, shelf.zf - 0.05),
      vector(P(x, 0, 0.6).x, high, shelf.zf - 0.05),
      0.04,
      brass,
    );
  }
  const bracketX = P(1248, 0, -0.9).x;
  for (const y of [shelf.hi, shelf.lo, shelf.top]) {
    box(0.05, 0.5, 0.05, brassDark, vector(bracketX, y - 0.32, -0.93), 0.005);
    box(0.05, 0.05, 0.6, brassDark, vector(bracketX, y - 0.12, -0.68), 0.005);
  }
  const bayShadeMaterial = new THREE.MeshBasicMaterial({
    map: materials.bayShade,
    transparent: true,
    depthWrite: false,
  });
  for (const [low, high] of [
    [shelf.hi, shelf.top - 0.05],
    [shelf.lo, shelf.hi - 0.1],
  ]) {
    const shade = mesh(
      new THREE.PlaneGeometry(shelfWidth, high - low),
      bayShadeMaterial,
      group,
      false,
    );
    shade.position.set(shelfX, (high + low) / 2, shelf.zb + 0.03);
  }
  finishBuildPart("room-shelves", "Install the shelves", ["room-base"]);

  const print = new THREE.Group();
  group.add(print);
  const printWidth = L(104, -0.5);
  const printHeight = L(150, -0.5);
  print.position.set(P(1170, 187, -0.5).x, shelf.hi + printHeight / 2, -0.55);
  print.rotation.x = -0.14;
  box(
    printWidth,
    printHeight,
    0.06,
    material("#0d0f18", 0.6),
    vector(),
    0.01,
    print,
  );
  const printArt = mesh(
    new THREE.PlaneGeometry(printWidth * 0.86, printHeight * 0.9),
    new THREE.MeshStandardMaterial({ map: materials.print, roughness: 0.9 }),
    print,
  );
  printArt.position.z = 0.031;

  const smallGlobeX = P(1165, 0, -0.2).x;
  const smallGlobe = new THREE.Group();
  smallGlobe.position.set(smallGlobeX, shelf.lo + 0.71, -0.25);
  group.add(smallGlobe);
  sphere(
    0.42,
    new THREE.MeshStandardMaterial({
      color: "#8a6a38",
      metalness: 0.8,
      roughness: 0.35,
    }),
    vector(),
    smallGlobe,
  );
  ring(0.5, 0.025, brass, vector(), smallGlobe, 1.2 * Math.PI).rotation.z =
    -0.6;
  cylinder(0.03, 0.03, 0.3, brass, vector(0, -0.55), 16, smallGlobe);
  cylinder(0.18, 0.22, 0.06, brass, vector(0, -0.68), 24, smallGlobe);
  finishBuildPart("room-ornaments", "Arrange the objects", [
    "room-shelves",
    "room-cabinet",
  ]);

  const credenza = {
    x0: P(515, 0, 1).x,
    x1: P(1435, 0, 1).x,
    top: 3.57,
    bot: 0.8,
    zf: 1,
    zb: -0.95,
  };
  const credenzaWidth = credenza.x1 - credenza.x0;
  const credenzaDepth = credenza.zf - credenza.zb;
  const credenzaX = (credenza.x0 + credenza.x1) / 2;
  const credenzaZ = (credenza.zf + credenza.zb) / 2;
  box(
    credenzaWidth + 0.12,
    0.12,
    credenzaDepth + 0.08,
    materials.ebony,
    vector(credenzaX, credenza.top - 0.06, credenzaZ),
    0.03,
  );
  box(
    credenzaWidth,
    credenza.top - 0.12 - credenza.bot,
    credenzaDepth,
    material("#0f1322", 0.6),
    vector(credenzaX, (credenza.top - 0.12 + credenza.bot) / 2, credenzaZ),
  );
  const doorHeight = credenza.top - 0.12 - credenza.bot - 0.16;
  const doors = mesh(
    new THREE.PlaneGeometry(credenzaWidth - 0.3, doorHeight),
    materials.doors,
  );
  doors.position.set(
    credenzaX,
    credenza.bot + 0.08 + doorHeight / 2,
    credenza.zf + 0.002,
  );
  for (const x of [815, 1148]) {
    box(
      0.03,
      doorHeight,
      0.02,
      material("#03050a", 0.8),
      vector(P(x, 0, 1).x, doors.position.y, credenza.zf + 0.01),
      0.003,
    );
  }
  for (const x of [812, 1152])
    cylinder(
      0.022,
      0.022,
      0.72,
      brass,
      vector(P(x, 0, 1).x, P(x, 615, 1).y, credenza.zf + 0.06),
    );
  for (const x of [575, 1420]) {
    for (const z of [credenza.zf - 0.2, credenza.zb + 0.2])
      cylinder(
        0.045,
        0.025,
        credenza.bot,
        brass,
        vector(P(x, 0, 1).x, credenza.bot / 2, z),
      );
  }
  finishBuildPart("room-cabinet", "Place the cabinet", ["room-base"]);

  const telescope = new THREE.Group();
  telescope.position.copy(P(1226, 468, 0.2));
  group.add(telescope);
  for (const angle of [0, 2.1, 4.2]) {
    const leg = cylinder(
      0.018,
      0.018,
      1,
      brass,
      vector(Math.cos(angle) * 0.18, -0.46, Math.sin(angle) * 0.18),
      6,
      telescope,
    );
    leg.rotation.set(Math.sin(angle) * 0.35, 0, -Math.cos(angle) * 0.35);
  }
  cylinder(0.075, 0.1, 1.95, brass, vector(0, 0.12), 20, telescope).rotation.z =
    Math.PI / 2 + 0.36;
  cylinder(
    0.04,
    0.04,
    0.18,
    brassDark,
    vector(-0.95, -0.2),
    20,
    telescope,
  ).rotation.z = Math.PI / 2 + 0.36;

  const globeHome = P(1320, 445, 0.3);
  const globe = new THREE.Group();
  globe.position.copy(globeHome);
  globe.rotation.z = 0.18;
  group.add(globe);
  const globeSpin = new THREE.Group();
  globe.add(globeSpin);
  const globeRadius = L(45, 0.3);
  const globeTarget = mesh(
    new THREE.SphereGeometry(globeRadius, lite ? 24 : 32, lite ? 16 : 20),
    new THREE.MeshStandardMaterial({
      map: materials.globe,
      roughness: 0.45,
      metalness: 0.15,
    }),
    globeSpin,
  );
  ring(
    globeRadius + 0.06,
    0.03,
    brass,
    vector(),
    globe,
    1.3 * Math.PI,
  ).rotation.z = -1.1;
  cylinder(0.035, 0.035, 0.42, brass, vector(0, -0.82), 20, globe);
  cylinder(
    0.26,
    0.32,
    0.07,
    brass,
    vector(globeHome.x, credenza.top + 0.035, 0.3),
  );
  finishBuildPart("room-ornaments", "Arrange the objects");

  const lampBase = P(586, 492, 0.45);
  lampBase.y = credenza.top;
  const lampJoint = P(566, 322, 0.7).sub(lampBase);
  const lampElbow = P(516, 186, 0.95).sub(lampBase);
  const lampHead = P(636, 110, 1.15).sub(lampBase);
  const lamp = new THREE.Group();
  lamp.position.copy(lampBase);
  group.add(lamp);
  cylinder(0.5, 0.58, 0.14, brass, vector(0, 0.07), 40, lamp);
  const domeBase = mesh(
    new THREE.SphereGeometry(0.2, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    brass,
    lamp,
  );
  domeBase.position.y = 0.14;
  rod(vector(0, 0.2), lampJoint, 0.05, brass, lamp);
  sphere(0.085, brass, lampJoint, lamp);
  cylinder(
    0.03,
    0.03,
    0.9,
    brassDark,
    lampJoint.clone().add(vector(0.12, -0.5)),
    16,
    lamp,
  ).rotation.z = 0.12;
  rod(lampJoint, lampElbow, 0.045, brass, lamp);
  sphere(0.08, brass, lampElbow, lamp);
  const head = new THREE.Group();
  head.position.copy(lampElbow);
  lamp.add(head);
  const headOffset = lampHead.clone().sub(lampElbow);
  rod(vector(), headOffset, 0.04, brass, head);
  const shade = new THREE.Group();
  shade.position.copy(headOffset);
  head.add(shade);
  const shadeOutside = mesh(
    new THREE.SphereGeometry(0.5, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshStandardMaterial({
      color: "#b08a4c",
      metalness: 0.85,
      roughness: 0.28,
      side: THREE.FrontSide,
    }),
    shade,
    false,
  );
  shadeOutside.scale.y = 0.82;
  shadeOutside.position.y = -0.06;
  const liningMaterial = new THREE.MeshBasicMaterial({
    color: "#ffd9a4",
    side: THREE.BackSide,
  });
  const lampTarget = mesh(
    new THREE.SphereGeometry(0.49, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    liningMaterial,
    shade,
    false,
  );
  lampTarget.scale.y = 0.8;
  lampTarget.position.y = -0.06;
  // Raycasting also accepts the outer dome when viewed from above.
  lampTarget.userData.outer = shadeOutside;
  ring(0.495, 0.018, brass, vector(0, -0.06), shade).rotation.x = Math.PI / 2;
  cylinder(0.09, 0.11, 0.22, brass, vector(0, 0.42), 20, shade);
  const bulbMaterial = new THREE.MeshBasicMaterial({ color: "#fff6e6" });
  const bulb = sphere(0.15, bulbMaterial, vector(0, 0.02), shade, false);
  const haloMaterial = new THREE.SpriteMaterial({
    map: materials.halo,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
    opacity: 0.7,
  });
  const halo = new THREE.Sprite(haloMaterial);
  halo.scale.setScalar(1.5);
  halo.position.y = -0.18;
  shade.add(halo);
  const aim = vector(1.2, 7.2, 3);
  const shadeWorld = lampHead.clone().add(lampBase);
  shade.quaternion.setFromUnitVectors(
    vector(0, -1, 0),
    aim.clone().sub(shadeWorld).normalize(),
  );
  finishBuildPart("room-lamp", "Set the reading light", ["room-cabinet"]);

  group.updateMatrixWorld(true);
  const bulbWorld = bulb.getWorldPosition(vector());
  const spot = new THREE.SpotLight("#ffc994", 46, 30, 0.8, 0.95, 1.6);
  spot.position.copy(bulbWorld).add(vector(-0.4, 1.6, 2.6));
  spot.target.position.set(1.94 + 0.3, 8, -0.4);
  spot.castShadow = true;
  spot.shadow.mapSize.setScalar(lite ? 512 : 1024);
  spot.shadow.bias = -0.0003;
  spot.shadow.normalBias = 0.03;
  spot.shadow.radius = 4;
  spot.shadow.camera.near = 0.5;
  spot.shadow.camera.far = 24;
  group.add(spot, spot.target);
  const glow = new THREE.PointLight("#ffb884", 34, 34, 1.7);
  glow.position.y = -0.15;
  bulb.add(glow);
  const hemi = new THREE.HemisphereLight("#8296c4", "#1a202e", 0.9);
  const bounce = new THREE.PointLight("#d79a68", 26, 16, 1.5);
  bounce.position.set(2.4, 6, 7);
  const fill = new THREE.DirectionalLight("#6f8ed0", 0.85);
  fill.position.set(-9, 6, 10);
  const readLight = new THREE.PointLight("#fffaf2", 0, 13, 1.3);
  const listLight = new THREE.PointLight("#fff1e0", 0, 9.2, 1.2);
  const warmRight = new THREE.PointLight("#ffc994", 7, 9, 1.6);
  warmRight.position.set(7.6, 6.6, 3.2);
  group.add(hemi, bounce, fill, readLight, listLight, warmRight);

  const dustRandom = seededRandom(3);
  const dustCount = lite ? 90 : 240;
  const dustPositions = new Float32Array(dustCount * 3);
  const dustSeeds = new Float32Array(dustCount);
  for (let i = 0; i < dustCount; i++) {
    const inCone = i < dustCount * 0.75;
    dustPositions[i * 3] = inCone
      ? -1.5 + dustRandom() * 7
      : -6 + dustRandom() * 16;
    dustPositions[i * 3 + 1] = inCone
      ? 6.5 + dustRandom() * 3.1
      : 1 + dustRandom() * 9;
    dustPositions[i * 3 + 2] = -0.6 + dustRandom() * (inCone ? 3 : 4.6);
    dustSeeds[i] = dustRandom();
  }
  const dustGeometry = new THREE.BufferGeometry();
  dustGeometry.setAttribute(
    "position",
    new THREE.BufferAttribute(dustPositions, 3),
  );
  dustGeometry.setAttribute("seed", new THREE.BufferAttribute(dustSeeds, 1));
  const dustMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uSize: { value: 900 / (2 * Math.tan((13.5 * Math.PI) / 180)) },
      uLamp: { value: bulbWorld.clone() },
      uDir: { value: spot.target.position.clone().sub(bulbWorld).normalize() },
      uB: { value: 0 },
    },
    vertexShader: `
      attribute float seed;
      uniform float uTime, uSize;
      uniform vec3 uLamp, uDir;
      varying float vBrightness;
      void main() {
        vec3 p = position;
        p.x += sin(.22 * uTime + 40. * seed) * .25;
        p.y += sin(.3 * uTime + 17. * seed) * .18 - fract(.02 * uTime + 3. * seed) * .3;
        p.z += sin(.2 * uTime + 9. * seed) * .2;
        float inCone = smoothstep(.55, .85, dot(normalize(p - uLamp), uDir));
        vBrightness = (.15 + .85 * inCone) * (.55 + .45 * sin(.9 * uTime * (1. + seed) + 30. * seed));
        vec4 view = modelViewMatrix * vec4(p, 1.);
        gl_PointSize = uSize * (.006 + .01 * seed) / (-view.z);
        gl_Position = projectionMatrix * view;
      }
    `,
    fragmentShader: `
      uniform float uB;
      varying float vBrightness;
      void main() {
        float alpha = 1. - smoothstep(0., .5, length(gl_PointCoord - vec2(.5)));
        gl_FragColor = vec4(vec3(1., .86, .66) * alpha * vBrightness * uB * .9, alpha);
      }
    `,
  });
  const dust = new THREE.Points(dustGeometry, dustMaterial);
  dust.frustumCulled = false;
  group.add(dust);
  finishBuildPart("room-lamp", "Set the reading light");

  const coldGround = new THREE.Color("#1a202e");
  const warmGround = new THREE.Color("#33261c");
  const bulbCold = new THREE.Color("#57524b");
  const bulbHot = new THREE.Color("#fff6e6");
  const liningCold = new THREE.Color("#37322c");
  const liningHot = new THREE.Color("#ffd9a4");
  const globeScreen = vector();
  const lampDirection = vector();
  let lampLevel = 0;
  let lampOnPrevious = false;
  let nod = 0;
  let nodVelocity = 0;
  let globeAngle = 0;
  let globeVelocity = 0;
  let globeDrift = 0;
  let elapsed = 0;
  let lastShadowHeadX = 0;
  let lastShadowHeadZ = 0;
  const lastShadowGlobe = globe.position.clone();
  let lastShadowGlobeTilt = globe.rotation.z;
  const lightOffset = vector();

  // These surfaces never move. Bake their local matrices once instead of
  // recalculating the whole furniture hierarchy on every frame.
  const animatedObjects = new Set([
    group,
    head,
    globe,
    globeSpin,
    spot,
    readLight,
    listLight,
  ]);
  group.traverse((object) => {
    if (!animatedObjects.has(object)) {
      object.updateMatrix();
      object.matrixAutoUpdate = false;
    }
    if (object.isMesh && object.castShadow) {
      object.geometry.computeBoundingSphere();
      // Tiny brass details are still lit but do not need separate shadow draws.
      if (object.geometry.boundingSphere.radius < 0.14) {
        object.castShadow = false;
      }
    }
  });

  function update(dt, state = {}) {
    dt = Math.min(dt, 0.05);
    elapsed += dt;
    const time = state.time ?? elapsed;
    const lampOn = state.lampOn ?? true;
    const about = clamp(state.about ?? 0);
    const contact = clamp(state.contact ?? 0);
    const away = Math.max(about, contact);
    const read = clamp(state.read ?? 0);
    const list = clamp(state.list ?? 0);
    const camK = Math.max(0.6, state.camK ?? 1);
    const camera = state.camera;
    const nFrames = dt * 60;
    let shadowsDirty = false;
    if (lampOnPrevious !== lampOn) {
      nodVelocity -= 0.6;
      lampOnPrevious = lampOn;
      shadowsDirty = true;
    }
    lampLevel = clamp(lampLevel + dt * (lampOn ? 1 / 0.22 : -1 / 0.45));
    const lampBrightness = lampOn ? out3(lampLevel) : lampLevel ** 3;
    const introDarkness = clamp(state.introDark ?? 0);
    const dim = Math.max(windowEase(0.2, 1, read), 0.75 * contact);
    const roomLevel = 1 - 0.78 * dim;
    const openness =
      roomLevel *
      (1 - 0.55 * inOut3(introDarkness)) *
      (1 - 0.6 * 0.92 * list) *
      (1 - 0.35 * away);

    nodVelocity += (-0.09 * nod - 0.3 * nodVelocity) * nFrames * 0.25;
    nod += nodVelocity * nFrames * 0.25 * 0.2;
    head.rotation.z =
      (reduced ? 0 : 0.012 * Math.sin(0.55 * time)) + 0.05 * nod;
    head.rotation.x = reduced ? 0 : 0.006 * Math.cos(0.385 * time);
    spot.intensity = 46 * lampBrightness * openness * (list > 0 ? 0.6 : 1);
    glow.intensity = 34 * lampBrightness * openness;
    bounce.intensity = 26 * (0.06 + 0.94 * lampBrightness) * openness;
    hemi.intensity = 0.9 * 0.85 * 1.45 * openness;
    hemi.groundColor.copy(coldGround).lerp(warmGround, lampBrightness);
    fill.intensity =
      0.85 * 0.9 * 1.1 * (1 + 0.9 * (1 - lampBrightness)) * openness;
    warmRight.intensity = 7 * lampBrightness * openness;
    bulbMaterial.color.copy(bulbCold).lerp(bulbHot, lampBrightness);
    liningMaterial.color.copy(liningCold).lerp(liningHot, lampBrightness);
    haloMaterial.opacity = lampBrightness * (1 - 0.88 * list);
    moonPatchMaterial.opacity =
      0.075 * (1 + 1.2 * (1 - lampBrightness)) * (0.35 + 0.65 * roomLevel);
    portholeGlassMaterial.color.setScalar(0.35 + 0.65 * roomLevel);
    readLight.intensity =
      Math.max(46 * windowEase(0, 0.6, read), 30 * contact) * camK ** 1.3;
    readLight.distance = 13 * camK;
    listLight.intensity = 26 * 1.45 * list;
    if (camera) {
      readLight.position
        .copy(camera.position)
        .add(lightOffset.set(0.9, 1.3, -1.2).multiplyScalar(camK));
      listLight.position.copy(camera.position);
      listLight.position.z -= 6;
    }

    head.updateWorldMatrix(true, true);
    bulb.getWorldPosition(bulbWorld);
    spot.position.copy(bulbWorld).add(lightOffset.set(-0.4, 1.6, 2.6));
    lampDirection.copy(spot.target.position).sub(bulbWorld).normalize();
    dustMaterial.uniforms.uTime.value = reduced ? 0 : time;
    dustMaterial.uniforms.uLamp.value.copy(bulbWorld);
    dustMaterial.uniforms.uDir.value.copy(lampDirection);
    dustMaterial.uniforms.uB.value =
      openness * (0.1 + 0.9 * lampBrightness) * (1 - 0.8 * dim);
    const viewportHeight =
      state.drawingBufferHeight ||
      state.pointerVelocity?.height ||
      globalThis.innerHeight ||
      900;
    dustMaterial.uniforms.uSize.value =
      viewportHeight / (2 * Math.tan((13.5 * Math.PI) / 180));

    let push = 0;
    const pointer = state.pointerVelocity;
    if (!reduced && camera && pointer && contact === 0) {
      globeScreen.copy(globeHome).project(camera);
      const width = pointer.width || globalThis.innerWidth || 1440;
      const height = pointer.height || globalThis.innerHeight || 900;
      const distance = Math.hypot(
        (globeScreen.x * 0.5 + 0.5) * width - pointer.x,
        (-globeScreen.y * 0.5 + 0.5) * height - pointer.y,
      );
      if (distance < 210) {
        const speed = Math.min(
          80,
          Math.hypot(pointer.vx || 0, pointer.vy || 0),
        );
        push =
          (1 - distance / 210) ** 2 *
          (0.3 + 0.7 * Math.min(1, speed / 22)) *
          Math.sign(pointer.vx || 0) *
          0.06;
      }
    }
    const spring = ((2 * Math.PI) / (6.5 * 60)) ** 2;
    const damping = 2 / (2.4 * 60);
    globeVelocity +=
      (push - spring * globeAngle - damping * globeVelocity) * nFrames;
    globeAngle += globeVelocity * nFrames;
    if (!reduced) globeDrift += 0.21 * dt;
    const idleRotation = reduced
      ? 0
      : 6 * globeAngle + 0.25 * Math.sin(globeDrift);
    if (contact > 0 && state.contactTarget) {
      const contactTime = Math.max(0, state.contactTime ?? 0);
      const lift = inOut3(clamp(contactTime)) * contact;
      globe.position.copy(globeHome).lerp(state.contactTarget, lift);
      globe.position.y += 0.6 * Math.sin(Math.PI * lift);
      globe.rotation.z = 0.18 * (1 - lift);
      const wind =
        contactTime < 0.35
          ? ((-24 * Math.PI) / 180) * out3(contactTime / 0.35)
          : ((-24 * Math.PI) / 180) * (1 - clamp((contactTime - 0.35) / 0.4));
      const spin = reduced
        ? Math.PI * inOut3(clamp(contactTime / 1.2))
        : 5 * Math.PI * spinEase(clamp((contactTime - 0.35) / 2.2));
      globeSpin.rotation.y =
        idleRotation * (1 - contact) + (wind + spin) * contact;
    } else {
      globe.position.copy(globeHome);
      globe.rotation.z = 0.18;
      globeSpin.rotation.y = idleRotation;
    }
    sky.paint(time, about, state.aboutTime ?? 0);
    const headMoved =
      Math.abs(head.rotation.x - lastShadowHeadX) > 0.004 ||
      Math.abs(head.rotation.z - lastShadowHeadZ) > 0.004;
    const globeMoved =
      globe.position.distanceToSquared(lastShadowGlobe) > 0.000004 ||
      Math.abs(globe.rotation.z - lastShadowGlobeTilt) > 0.003;
    if (headMoved || globeMoved) {
      lastShadowHeadX = head.rotation.x;
      lastShadowHeadZ = head.rotation.z;
      lastShadowGlobe.copy(globe.position);
      lastShadowGlobeTilt = globe.rotation.z;
      shadowsDirty = true;
    }
    return {
      exposure: 1 + 0.32 * (1 - lampBrightness) * (1 - 0.8 * dim),
      dim,
      lampLevel,
      shadowsDirty: shadowsDirty || (lampLevel > 0 && lampLevel < 1),
    };
  }

  function dispose() {
    const geometries = new Set();
    const surfaces = new Set();
    const textures = new Set();
    group.traverse((object) => {
      if (object.geometry) geometries.add(object.geometry);
      const objectMaterials = Array.isArray(object.material)
        ? object.material
        : [object.material];
      for (const surface of objectMaterials) {
        if (!surface) continue;
        surfaces.add(surface);
        for (const value of Object.values(surface))
          if (value?.isTexture) textures.add(value);
      }
      if (object.shadow?.map) object.shadow.map.dispose();
    });
    geometries.forEach((geometry) => geometry.dispose());
    surfaces.forEach((surface) => surface.dispose());
    textures.forEach((texture) => texture.dispose());
    group.removeFromParent();
  }

  return {
    buildParts,
    lampTarget,
    globeTarget,
    porthole,
    globeHome,
    group,
    update,
    dispose,
  };
}
