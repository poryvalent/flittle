import * as THREE from "../assets/portfolio/vendor/three.module.min.js";
import { createAtlasRoom, ROOM } from "./atlas-room.js";
import { createAtlasBooks, BD, BH } from "./atlas-books.js";

export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const mix = (a, b, k) => a + (b - a) * k;
export const out3 = (t) => 1 - (1 - t) ** 3;
export const inOut3 = (t) =>
  t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
export const win = (a, b, t) => inOut3(clamp((t - a) / (b - a)));
export const ex = (dt, tc) => 1 - Math.exp(-dt / tc);
const tan = Math.tan((13.5 * Math.PI) / 180);

// Keep large/high-DPI screens within a predictable fragment-processing budget.
// Opening a notebook uses the same resolution as the room, avoiding a costly
// framebuffer reallocation in the middle of the animation.
export function atlasPixelRatio(width, height, dpr = 1, lite = false) {
  const budget = lite ? 900000 : 1800000;
  return Math.max(
    0.5,
    Math.min(
      dpr,
      lite ? 1 : 1.25,
      Math.sqrt(budget / Math.max(1, width * height)),
    ),
  );
}

export function createAtlasStage(
  canvas,
  {
    volumes,
    art,
    st,
    lite,
    reduced,
    hoverDevice,
    onFrame,
    onOpened,
    onClosed,
    onError,
  },
) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !lite,
    alpha: false,
    powerPreference: "high-performance",
  });
  renderer.localClippingEnabled = true;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#05070f");
  const camera = new THREE.PerspectiveCamera(27, 1, 0.2, 200);
  let room, collection;
  try {
    room = createAtlasRoom(THREE, scene, { lite, reduced });
    collection = createAtlasBooks(THREE, scene, {
      volumes,
      art,
      lite,
      reduced,
    });
  } catch (error) {
    room?.dispose();
    renderer.dispose();
    throw error;
  }
  const books = collection.books;
  const shelfBounds = collection.layout;
  const ray = new THREE.Raycaster(),
    mouse = new THREE.Vector2(),
    ht = new THREE.Vector2();
  const forward = new THREE.Vector3(),
    up = new THREE.Vector3(),
    right = new THREE.Vector3();
  const v = new THREE.Vector3(),
    target = new THREE.Vector3(),
    contactTarget = new THREE.Vector3();
  const q = new THREE.Quaternion(),
    rotY = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      -Math.PI / 2,
    );
  const pointerVelocity = { x: 0, y: 0, vx: 0, vy: 0, width: 1, height: 1 };
  const entrance = { active: false, progress: 1 };
  const entranceBookProgress = books.map(() => 1);
  const entranceSamplers = books.map(
    (book, index) => (progress) =>
      entranceBounds(book, entranceOffset(progress)),
  );
  const entranceBookAppliers = books.map((book, index) => (progress) => {
    if (disposed || !entrance.active) return;
    entranceBookProgress[index] = clamp(progress);
    updateBooks(0);
    nextFrameAt = 0;
  });
  scene.updateMatrixWorld(true);
  const entranceParts = [
    ...room.buildParts,
    {
      id: "room-decoration",
      label: "Arrange the lower books",
      dependsOn: ["room-shelves"],
      objects: [collection.decorativeGroup],
    },
  ].map((part) => {
    const bounds = new THREE.Box3();
    for (const object of part.objects)
      if (!object.isPoints)
        bounds.union(new THREE.Box3().setFromObject(object));
    const records = part.objects.map((object) => ({
      object,
      position: object.position.clone(),
      quaternion: object.quaternion.clone(),
      scale: object.scale.clone(),
      matrix: object.matrix.clone(),
      visible: object.visible,
    }));
    const entry = { ...part, bounds, records, progress: 1 };
    entry.sample = (progress) => partEntranceBounds(entry, progress);
    entry.apply = (progress) => {
      if (disposed || !entrance.active) return;
      entry.progress = clamp(progress);
      applyRoomPart(entry);
      nextFrameAt = 0;
    };
    return entry;
  });
  let entranceCanvasClip = "";
  let width = 1,
    height = 1,
    time = 0,
    last = 0,
    raf = 0,
    disposed = false,
    shadowDirty = 4,
    nextFrameAt = 0,
    lastShadowAt = -Infinity,
    fastUntil = 0,
    springsMoving = false,
    lastLayout = null;
  let mn = 0,
    mnFrom = 0,
    mnTo = 0,
    mnTime = 1.2,
    mnDuration = 1.2;
  let list = 0,
    listFrom = 0,
    listTo = 0,
    listTime = 1.2,
    listScroll = 0,
    listAim = 0;
  let away = 0,
    awayFrom = 0,
    awayTo = 0,
    awayTime = 1,
    awayKind = null,
    aboutTime = 0,
    contactTime = 0;
  let active = -1,
    o = 0,
    full = 0,
    introDark = 1,
    peek = 0,
    camK = 1;
  let openingStart = null,
    initialRotation = null;
  const performanceStats = {
    renders: 0,
    shadowUpdates: 0,
    skyOnlyFrames: 0,
    pixelRatio: 1,
  };
  const spring = (b, name, velocity, to, dt) => {
    const count = Math.max(1, Math.round(dt * 120)),
      h = (dt * 60) / count;
    for (let j = 0; j < count; j++) {
      b[velocity] += (0.055 * (to - b[name]) - 0.3 * b[velocity]) * h;
      b[name] += b[velocity] * h;
    }
  };
  function resize() {
    width = Math.max(1, canvas.clientWidth || innerWidth);
    height = Math.max(1, canvas.clientHeight || innerHeight);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    performanceStats.pixelRatio = atlasPixelRatio(
      width,
      height,
      devicePixelRatio || 1,
      lite,
    );
    renderer.setPixelRatio(performanceStats.pixelRatio);
    renderer.setSize(width, height, false);
    pointerVelocity.width = width;
    pointerVelocity.height = height;
    shadowDirty = 3;
    nextFrameAt = 0;
    listAim = clamp(listAim, 0, listMax());
  }
  function listSlot(i) {
    const narrow = width < 700,
      ch = (narrow ? 0.42 : 0.82) * height * 0.62,
      cw = (ch * BD) / BH,
      pitch = cw * (narrow ? 1.35 : 1.5),
      left = Math.max(0.06 * width, 40);
    return {
      x: left + cw / 2 + i * pitch - listScroll,
      y: 0.52 * height,
      w: cw,
      h: ch,
    };
  }
  function listMax() {
    const a = listSlot(0),
      b = listSlot(books.length - 1);
    return Math.max(
      0,
      b.x + listScroll + b.w / 2 + Math.max(0.06 * width, 40) - width,
    );
  }
  function setList(to) {
    if (active >= 0 || awayTo) return;
    listFrom = list;
    listTo = to ? 1 : 0;
    listTime = 0;
    shadowDirty = 3;
    fastUntil = time + 1.5;
  }
  function setMn(to, duration = 1.2) {
    to = clamp(to);
    if (duration <= 0) {
      mn = mnFrom = mnTo = to;
      mnTime = mnDuration = 1;
      positionCamera(0);
      shadowDirty = 3;
      nextFrameAt = 0;
      return;
    }
    if (Math.abs(to - mnTo) < 0.001) return;
    mnFrom = mn;
    mnTo = to;
    mnTime = 0;
    mnDuration = duration;
    shadowDirty = 3;
    fastUntil = time + duration;
  }
  function goAway(kind) {
    awayKind = kind;
    awayFrom = away;
    awayTo = 1;
    awayTime = 0;
    contactTime = 0;
    aboutTime = 0;
    shadowDirty = 3;
  }
  function backAway() {
    awayFrom = away;
    awayTo = 0;
    awayTime = 0;
    shadowDirty = 3;
  }
  function positionCamera(dt) {
    const asp = width / height,
      port = asp < 1,
      fy = height / 2 / tan;
    const roomZ = 27 * (port ? 1 + (1 - asp) * 1.1 : 1),
      roomX = port ? mix(0, shelfBounds.center + 0.3, clamp((1 - asp) * 2)) : 0;
    const shelf = ROOM.SHELF;
    // Keep every project spine and the decorative lower shelf in the close view.
    const bottom = shelf.lo - 0.12,
      top = shelfBounds.y1 + 0.18;
    const d = Math.max(
      ((top - bottom) * fy) / (0.8 * height),
      ((shelfBounds.width + 0.6) * fy) / ((port ? 0.88 : 0.76) * width),
    );
    const cy = (top + bottom) / 2;
    const nearZ = shelf.zf + d,
      zoom = nearZ < roomZ ? mn : 0;
    let x = mix(roomX, shelfBounds.center, zoom),
      y = mix(4.33 + (port ? 0.6 : 0), cy, zoom),
      z = mix(roomZ, nearZ, zoom),
      lookY = mix(4.33 - (port ? 0.2 : 0), cy, zoom);
    if (awayKind === "about") {
      const ph = room.porthole;
      x = mix(x, ph.x, away);
      y = mix(y, ph.y, away);
      z = mix(z, ((ph.radius || ROOM.PH_R) / tan) * 1.18 - 0.9, away);
      lookY = mix(lookY, ph.y, away);
    }
    camK = Math.max(0.6, (z - shelf.zf) / 10.4);
    ht.lerp(mouse, 1 - (1 - 0.05) ** (dt * 60));
    peek = mix(
      peek,
      1 - win(0.04, 0.24, pointerVelocity.y / height),
      1 - (1 - 0.05) ** (dt * 60),
    );
    const look =
        (!reduced && hoverDevice ? 1 : 0) *
        (active >= 0 ? 0.35 : 1) *
        (1 - 0.65 * list) *
        (1 - 0.65 * away),
      r = 1 - 0.8 * mn;
    camera.position.set(
      x + ht.x * 1.3 * r * camK * look,
      y - ht.y * 0.6 * r * camK * look,
      z,
    );
    camera.lookAt(x, lookY + 0.12 * camK * peek * mn * look, 0);
    camera.updateMatrixWorld();
    camera.getWorldDirection(forward);
    up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    right.set(1, 0, 0).applyQuaternion(camera.quaternion);
  }
  function point(p) {
    const t = p.clone().project(camera);
    return { x: ((t.x + 1) * width) / 2, y: ((1 - t.y) * height) / 2 };
  }
  function worldAt(x, y, d) {
    return camera.position
      .clone()
      .addScaledVector(forward, d)
      .addScaledVector(right, ((x - width / 2) / (height / 2 / tan)) * d)
      .addScaledVector(up, ((height / 2 - y) / (height / 2 / tan)) * d);
  }
  function planeCorners(mesh, w, h) {
    return [
      [-w / 2, h / 2],
      [w / 2, h / 2],
      [w / 2, -h / 2],
      [-w / 2, -h / 2],
    ].map(([x, y]) => point(mesh.localToWorld(new THREE.Vector3(x, y, 0))));
  }
  function spreadTarget(book) {
    const want = Math.min(Math.max(0.64 * width, 660), 0.92 * width),
      fy = height / 2 / tan;
    const d = Math.max(
      ((2 * BD + 0.2) * fy) / want,
      (book.H * fy) / (0.78 * height),
      6.2,
    );
    return camera.position
      .clone()
      .addScaledVector(forward, d)
      .addScaledVector(up, 0.03 * 2 * d * tan)
      .addScaledVector(right, BD / 2 - 0.02);
  }
  function growG(t) {
    const hermite = (a, b, ma, mb, u, dt) =>
      (2 * u ** 3 - 3 * u * u + 1) * a +
      (u ** 3 - 2 * u * u + u) * dt * ma +
      (-2 * u ** 3 + 3 * u * u) * b +
      (u ** 3 - u * u) * dt * mb;
    const d =
      t < 0.3
        ? hermite(6.72, 5.49, 0, 4.2 - 6.72, t / 0.3, 0.3)
        : hermite(5.49, 4.2, 4.2 - 6.72, 0, (t - 0.3) / 0.7, 0.7);
    return (1 / d - 1 / 6.72) / (1 / 4.2 - 1 / 6.72);
  }
  function openBook(i) {
    if (active >= 0 || away > 0.001) return false;
    active = i;
    o = 0;
    full = 0;
    const b = books[i];
    openingStart = b.home.clone().add(new THREE.Vector3(0, 0.03, 0.62));
    initialRotation = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(-0.11, 0, 0),
    );
    st.active = i;
    st.phase = "opening";
    shadowDirty = 3;
    return true;
  }
  function switchOpenBook(i) {
    if (
      active < 0 ||
      st.phase !== "open" ||
      !Number.isInteger(i) ||
      i < 0 ||
      i >= books.length
    )
      return false;
    if (i === active) return true;
    // The HTML reader covers the room. Keep its selected project and the
    // underlying open book in sync without replaying a shelf flight.
    for (const book of books) {
      for (const key of [
        "pull",
        "pv",
        "side",
        "sv",
        "lean",
        "lv",
        "near",
        "nv",
      ])
        book[key] = 0;
      book.grp.position.copy(book.home);
      book.grp.quaternion.identity();
      book.hinge.rotation.y = 0;
    }
    active = st.active = i;
    st.hover = -1;
    st.overBook = false;
    o = 1;
    full = 0;
    openingStart = books[i].home.clone().add(new THREE.Vector3(0, 0.03, 0.62));
    updateBooks(0);
    scene.updateMatrixWorld(true);
    lastLayout = { ...lastLayout, ...currentLayout() };
    shadowDirty = 3;
    nextFrameAt = 0;
    return true;
  }
  function putBack() {
    if (active < 0) return;
    if (full > 0) {
      st.phase = "leavingFull";
      st.fullAim = 0;
    } else st.phase = "returning";
  }
  function entranceTiming(index) {
    const start = 0.05 + (index / Math.max(1, books.length - 1)) * 0.45;
    return { start, end: start + 0.43 };
  }
  function entranceOffset(progress) {
    const local = clamp(progress);
    // Clear the shelf in front of the room before sliding into the exact slot.
    // Each book stays in its own horizontal lane throughout the assembly.
    const aligned = out3(clamp(local / 0.4));
    const remaining = 1 - out3(clamp((local - 0.32) / 0.68));
    return {
      local,
      remaining,
      x: 0,
      y: mix(-1.15, 0.12, aligned) * remaining,
      z: 2.7 * remaining,
      tilt: 0.17 * (1 - aligned),
    };
  }
  function entranceBounds(book, offset = { x: 0, y: 0, z: 0 }) {
    const corners = [];
    const rotation = new THREE.Quaternion();
    if (offset.tilt) rotation.setFromEuler(new THREE.Euler(offset.tilt, 0, 0));
    for (const x of [-book.T / 2, book.T / 2])
      for (const y of [-book.H / 2, book.H / 2])
        for (const z of [-BD / 2, BD / 2]) {
          const corner = new THREE.Vector3(x, y, z).applyQuaternion(rotation);
          corner.x += book.home.x + offset.x;
          corner.y += book.home.y + offset.y;
          corner.z += book.home.z + offset.z;
          corners.push(point(corner));
        }
    const x = Math.min(...corners.map((p) => p.x));
    const y = Math.min(...corners.map((p) => p.y));
    return {
      x,
      y,
      width: Math.max(...corners.map((p) => p.x)) - x,
      height: Math.max(...corners.map((p) => p.y)) - y,
    };
  }
  function entranceTargets() {
    return [
      ...entranceParts.map((part) => ({
        ...partEntranceBounds(part, 1),
        id: part.id,
        label: part.label,
        kind: "scene",
        dependsOn: part.dependsOn,
        durationWeight: part.id === "room-base" ? 0.85 : 0.7,
        from: partEntranceBounds(part, 0),
        apply: part.apply,
        sample: part.sample,
      })),
      ...books.map((book, index) => ({
        ...entranceBounds(book),
        id: `project-${index}`,
        label: volumes[index].project.title,
        kind: "scene",
        dependsOn: ["room-shelves"],
        durationWeight: 0.85,
        from: entranceBounds(book, entranceOffset(0)),
        apply: entranceBookAppliers[index],
        sample: entranceSamplers[index],
      })),
    ];
  }
  function partEntranceOffset(part, progress) {
    const remaining = 1 - out3(clamp(progress));
    if (part.id === "room-base") return new THREE.Vector3();
    return new THREE.Vector3(
      (part.id === "room-window" || part.id === "room-lamp" ? -0.28 : 0.28) *
        remaining,
      0,
      0.24 * remaining,
    );
  }
  function partEntranceBounds(part, progress) {
    if (part.id === "room-base")
      return { x: 0, y: 0, width: Math.max(1, width * out3(progress)), height };
    const box = part.bounds;
    const offset = partEntranceOffset(part, progress);
    const corners = [];
    for (const x of [box.min.x, box.max.x])
      for (const y of [box.min.y, box.max.y])
        for (const z of [box.min.z, box.max.z])
          corners.push(point(new THREE.Vector3(x, y, z).add(offset)));
    const x = Math.max(0, Math.min(...corners.map((p) => p.x)));
    const y = Math.max(0, Math.min(...corners.map((p) => p.y)));
    return {
      x,
      y,
      width: Math.max(
        1,
        Math.min(width, Math.max(...corners.map((p) => p.x))) - x,
      ),
      height: Math.max(
        1,
        Math.min(height, Math.max(...corners.map((p) => p.y))) - y,
      ),
    };
  }
  function applyRoomPart(part) {
    const offset = partEntranceOffset(part, part.progress);
    for (const record of part.records) {
      const object = record.object;
      object.visible = record.visible && part.progress > 0;
      object.position.copy(record.position).add(offset);
      object.updateMatrix();
    }
    if (part.id === "room-base" && canvas.style)
      canvas.style.clipPath =
        part.progress >= 1
          ? entranceCanvasClip
          : `inset(0 ${(1 - out3(part.progress)) * 100}% 0 0)`;
  }
  function updateRoomEntrance() {
    if (entrance.active) for (const part of entranceParts) applyRoomPart(part);
  }
  function beginEntrance() {
    if (disposed || active >= 0 || list > 0 || away > 0) return;
    if (entrance.active) finishEntrance();
    setMn(0, 0);
    entrance.progress = reduced ? 1 : 0;
    entrance.active = !reduced;
    entranceCanvasClip = canvas.style?.clipPath || "";
    for (const part of entranceParts) part.progress = entrance.progress;
    entranceBookProgress.fill(entrance.progress);
    updateRoomEntrance();
    updateBooks(0);
    shadowDirty = 3;
    nextFrameAt = 0;
  }
  function updateEntrance(progress) {
    if (disposed || !entrance.active) return;
    entrance.progress = clamp(Number.isFinite(progress) ? progress : 0);
    // Compatibility for direct scene previews. The shared cursor scheduler uses
    // each target's apply(localProgress), with no global timeline competing.
    for (const part of entranceParts) part.progress = clamp(progress / 0.15);
    for (let index = 0; index < books.length; index++) {
      const { start, end } = entranceTiming(index);
      entranceBookProgress[index] = clamp((progress - start) / (end - start));
    }
    updateRoomEntrance();
    nextFrameAt = 0;
  }
  function finishEntrance() {
    if (disposed || !entrance.active) return;
    entrance.active = false;
    entrance.progress = 1;
    entranceBookProgress.fill(1);
    for (const part of entranceParts) {
      part.progress = 1;
      for (const record of part.records) {
        const object = record.object;
        object.visible = record.visible;
        object.position.copy(record.position);
        object.quaternion.copy(record.quaternion);
        object.scale.copy(record.scale);
        object.matrix.copy(record.matrix);
        object.matrixWorldNeedsUpdate = true;
      }
    }
    if (canvas.style) canvas.style.clipPath = entranceCanvasClip;
    updateBooks(0);
    shadowDirty = 3;
    nextFrameAt = 0;
  }
  function updateBooks(dt) {
    let moving = false;
    for (let i = 0; i < books.length; i++) {
      const b = books[i],
        delta =
          st.hover >= 0 && b.row === books[st.hover].row ? i - st.hover : 0,
        ad = active >= 0 && b.row === books[active].row ? i - active : 0;
      spring(b, "pull", "pv", i === st.hover && active < 0 ? 1 : 0, dt);
      spring(
        b,
        "side",
        "sv",
        st.hover >= 0 && delta ? Math.sign(delta) / Math.abs(delta) : 0,
        dt,
      );
      spring(
        b,
        "lean",
        "lv",
        active >= 0 && ad ? -Math.sign(ad) / Math.abs(ad) ** 1.4 : 0,
        dt,
      );
      spring(b, "near", "nv", i === active && st.overBook ? 1 : 0, dt);
      moving ||=
        Math.abs(b.pv) > 0.001 ||
        Math.abs(b.sv) > 0.001 ||
        Math.abs(b.lv) > 0.001 ||
        Math.abs(b.nv) > 0.001;
      b.grp.position.copy(b.home);
      b.grp.position.x += 0.016 * b.side;
      b.grp.position.y += 0.03 * b.pull;
      b.grp.position.z += 0.62 * b.pull;
      b.grp.rotation.set(-0.11 * b.pull, 0, 0.045 * b.lean);
      b.grp.visible = true;
      b.hinge.rotation.y = 0;
      if (entrance.active) {
        const offset = entranceOffset(entranceBookProgress[i]);
        b.grp.visible = offset.local > 0;
        b.grp.position.x += offset.x;
        b.grp.position.y += offset.y;
        b.grp.position.z += offset.z;
        b.grp.rotation.set(offset.tilt, 0, 0);
        moving = true;
      }
      if (list > 0.0001 && i !== active) {
        const slot = listSlot(i),
          d = (BH * (height / 2 / tan)) / slot.h;
        const end = worldAt(slot.x, slot.y, d);
        const cleared = b.home.clone().add(new THREE.Vector3(0, 0.07, 1.85));
        if (list < 0.32) b.grp.position.lerp(cleared, inOut3(list / 0.32));
        else
          b.grp.position.copy(cleared).lerp(end, inOut3((list - 0.32) / 0.68));
        q.copy(camera.quaternion).multiply(rotY);
        b.grp.quaternion.slerp(q, win(0.1, 0.9, list));
        if (list > 0.99 && !reduced) {
          b.grp.position.y +=
            0.02 * BH * Math.sin((2 * Math.PI * time) / 5.4 + i);
          b.grp.rotateZ(0.014 * Math.sin(0.9 * time + i));
        }
      }
      if (i === active) {
        target.copy(spreadTarget(b));
        const p0 = openingStart,
          d0 = p0.clone().sub(camera.position).dot(forward),
          d1 = target.clone().sub(camera.position).dot(forward),
          G = growG(o);
        if (d0 - d1 > 0.01) {
          const dd = 1 / mix(1 / d0, 1 / d1, G),
            ray0 = p0.clone().sub(camera.position).normalize(),
            ray1 = target.clone().sub(camera.position).normalize();
          const dir = ray0.lerp(ray1, G).normalize();
          b.grp.position
            .copy(camera.position)
            .addScaledVector(dir, dd / dir.dot(forward));
        } else b.grp.position.copy(p0).lerp(target, G);
        const u = clamp((o - 0.3) / 0.7);
        b.grp.position.y -= 0.22 * Math.sin(Math.PI * u) ** 2;
        b.grp.position.lerp(camera.position, 0.022 * b.near * o);
        initialRotation.setFromEuler(
          new THREE.Euler(-mix(0.11, 0.2, win(0, 0.34, o)), 0, 0),
        );
        q.copy(camera.quaternion).multiply(rotY);
        b.grp.quaternion.copy(initialRotation).slerp(q, win(0.2, 0.9, o));
        const roll = new THREE.Quaternion().setFromAxisAngle(
          forward,
          0.16 * Math.sin(Math.PI * win(0.2, 0.9, o)),
        );
        b.grp.quaternion.premultiply(roll);
        b.hinge.rotation.y = -2.86 * win(0.28, 1, o);
        b.grp.updateMatrixWorld(true);
        if (full > 0) {
          const quad = planeCorners(
              b.rightPage,
              (b.pageH * width) / height,
              b.pageH,
            ),
            qw = Math.hypot(quad[1].x - quad[0].x, quad[1].y - quad[0].y),
            ratio = width / Math.max(1, qw),
            e = inOut3(full),
            lp = (ratio * e) / (1 + (ratio - 1) * e);
          const centre = b.rightPage.getWorldPosition(v).clone();
          const depth = centre.clone().sub(camera.position).dot(forward);
          const destination = camera.position
            .clone()
            .addScaledVector(forward, depth / ratio);
          b.grp.position.add(destination.sub(centre).multiplyScalar(lp));
        }
      }
    }
    return moving;
  }
  function currentLayout() {
    const b = active >= 0 ? books[active] : null;
    const page = b ? planeCorners(b.rightPage, b.pageW, b.pageH) : null;
    const pageQuad = b
      ? planeCorners(b.rightPage, (b.pageH * width) / height, b.pageH)
      : null;
    const coverEdge = b
      ? point(b.hinge.localToWorld(new THREE.Vector3(0, 0, -BD + 0.04)))
      : null;
    let listQuad = null;
    if (list > 0.99 && st.hover >= 0) {
      const h = books[st.hover].hinge,
        ct = Math.min(0.012, books[st.hover].T * 0.16);
      const x0 = (46 / 568 - 0.5) * (BD - 0.02),
        x1 = x0 + (476 / 568) * (BD - 0.02),
        y0 = (0.5 - 200 / 840) * (books[st.hover].H - 0.02),
        y1 = y0 - (297.5 / 840) * (books[st.hover].H - 0.02);
      listQuad = [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
      ].map(([x, y]) =>
        point(
          h.localToWorld(
            new THREE.Vector3(ct / 2 + 0.0013, y, -BD / 2 + 0.02 - x),
          ),
        ),
      );
    }
    return {
      dt: 0,
      time,
      width,
      height,
      active,
      o,
      full,
      list,
      away,
      camK,
      closing: st.phase === "returning",
      page,
      pageQuad,
      coverEdge,
      listQuad,
      pageOK: Math.min(Math.max(0.64 * width, 660), 0.92 * width) / 2 >= 280,
      anchors:
        active < 0 && list < 0.001 && away < 0.001
          ? books.map((b) => ({
              bottom: point(
                new THREE.Vector3(
                  b.home.x,
                  b.home.y - b.H / 2 - 0.12,
                  ROOM.SHELF.zf,
                ),
              ),
              top: point(
                new THREE.Vector3(
                  b.home.x,
                  b.home.y + b.H / 2,
                  b.home.z + BD / 2,
                ),
              ),
              pulled: point(
                b.grp.localToWorld(new THREE.Vector3(0, b.H / 2, BD / 2)),
              ),
            }))
          : [],
    };
  }
  function frame(now) {
    raf = 0;
    if (disposed || document.hidden) return;
    raf = requestAnimationFrame(frame);
    if (st.reader && st.phase === "open" && st.readerVisible === false) {
      last = now;
      nextFrameAt = 0;
      return;
    }
    try {
      const transitioning = [
        "opening",
        "enteringFull",
        "leavingFull",
        "returning",
      ].includes(st.phase);
      const cameraMoving = mnTime < mnDuration;
      const listMoving =
        listTime < (reduced ? 0.3 : 1.2) ||
        Math.abs(listAim - listScroll) > 0.1;
      const awayMoving =
        awayTime < 1 || (awayKind === "contact" && contactTime < 2.7);
      const lively =
        entrance.active ||
        transitioning ||
        cameraMoving ||
        listMoving ||
        awayMoving ||
        springsMoving ||
        time < fastUntil ||
        !st.ready ||
        introDark > 0;
      const skyOnly = st.phase === "full" || (st.reader && st.phase === "open");
      const fps = skyOnly
        ? lite
          ? 30
          : 45
        : lively
          ? lite
            ? 30
            : 60
          : lite
            ? 20
            : 24;
      if (last && now + 0.5 < nextFrameAt) return;
      const interval = 1000 / fps;
      nextFrameAt =
        nextFrameAt > 0 && now - nextFrameAt < interval
          ? nextFrameAt + interval
          : now + interval;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      time += dt;
      if (skyOnly) {
        performanceStats.skyOnlyFrames++;
        onFrame({
          ...lastLayout,
          dt,
          time,
          width,
          height,
          full: st.phase === "full" ? 1 : full,
        });
        return;
      }
      mnTime += dt;
      mn = mix(mnFrom, mnTo, out3(clamp(mnTime / mnDuration)));
      listTime += dt;
      list = mix(
        listFrom,
        listTo,
        out3(clamp(listTime / (reduced ? 0.3 : 1.2))),
      );
      listScroll = mix(listScroll, listAim, ex(dt, 0.12));
      awayTime += dt;
      away = mix(awayFrom, awayTo, inOut3(clamp(awayTime)));
      aboutTime =
        awayKind === "about"
          ? Math.max(0, aboutTime + dt * (awayTo ? 1 : -2))
          : 0;
      if (awayKind === "contact") contactTime += dt;
      if (!awayTo && away === 0) awayKind = null;
      introDark = st.ready ? Math.max(0, introDark - dt / 1.1) : 1;
      if (st.phase === "opening" && list < 0.001) {
        o = Math.min(1, o + dt / 1.6);
        if (o === 1) {
          st.phase = "open";
          onOpened();
        }
      }
      if (st.phase === "enteringFull") {
        full = Math.min(1, full + dt / 0.6);
        if (full === 1) st.phase = "full";
      }
      const leavingFull = st.phase === "leavingFull";
      if (leavingFull) {
        full = Math.max(0, full - dt / 0.83);
        if (full < 0.55) st.phase = "returning";
      }
      if (st.phase === "returning") {
        if (!leavingFull) full = Math.max(0, full - dt / 0.83);
        o = Math.max(0, o - (dt * 1.15) / 1.6);
        if (o === 0) {
          books[active].pull = 1;
          active = -1;
          st.active = -1;
          st.phase = "shelf";
          onClosed();
        }
      }
      positionCamera(dt);
      const moving = updateBooks(dt);
      springsMoving = moving;
      contactTarget.copy(
        worldAt(width * (width < 760 ? 0.5 : 0.62), height * 0.47, 7),
      );
      const lights = room.update(dt, {
        lampOn: st.lamp,
        about: awayKind === "about" ? away : 0,
        aboutTime,
        contact: awayKind === "contact" ? away : 0,
        contactTime,
        contactTarget,
        read: o,
        list,
        camera,
        time,
        camK,
        pointerVelocity,
        introDark,
        drawingBufferHeight: canvas.height,
      });
      updateRoomEntrance();
      renderer.toneMappingExposure = lights?.exposure ?? 1;
      const shadowMoving =
        moving ||
        transitioning ||
        listMoving ||
        awayMoving ||
        lights?.shadowsDirty;
      renderer.shadowMap.needsUpdate =
        shadowDirty > 0 ||
        (shadowMoving && now - lastShadowAt >= (lite ? 100 : 50));
      if (renderer.shadowMap.needsUpdate) {
        shadowDirty = Math.max(0, shadowDirty - 1);
        lastShadowAt = now;
        performanceStats.shadowUpdates++;
      }
      renderer.render(scene, camera);
      performanceStats.renders++;
      pointerVelocity.vx *= Math.exp(-dt * 10);
      pointerVelocity.vy *= Math.exp(-dt * 10);
      lastLayout = {
        ...currentLayout(),
        dt,
        dim: lights?.dim ?? win(0.2, 1, o),
      };
      onFrame(lastLayout);
    } catch (error) {
      stop();
      onError(error);
    }
  }
  function pick(x, y) {
    if (entrance.active) return null;
    scene.updateMatrixWorld();
    ray.setFromCamera(
      { x: (x / width) * 2 - 1, y: 1 - (y / height) * 2 },
      camera,
    );
    if (
      active < 0 &&
      !listTo &&
      room.lampTarget &&
      ray.intersectObjects(
        [room.lampTarget, room.lampTarget.userData.outer].filter(Boolean),
        true,
      ).length
    )
      return "lamp";
    const hit = ray.intersectObjects(collection.hits, true)[0];
    if (!hit) return null;
    let n = hit.object;
    while (n) {
      const i = books.findIndex((b) => b.grp === n);
      if (i >= 0) return i;
      n = n.parent;
    }
    return null;
  }
  function aim(x, y) {
    pointerVelocity.vx = x - pointerVelocity.x;
    pointerVelocity.vy = y - pointerVelocity.y;
    pointerVelocity.x = x;
    pointerVelocity.y = y;
    mouse.set((x / width) * 2 - 1, (y / height) * 2 - 1);
    fastUntil = time + 0.35;
  }
  function stop() {
    cancelAnimationFrame(raf);
    raf = 0;
  }
  function start() {
    if (!raf && !disposed && !document.hidden) {
      last = 0;
      nextFrameAt = 0;
      raf = requestAnimationFrame(frame);
    }
  }
  const visibility = () => (document.hidden ? stop() : start());
  document.addEventListener("visibilitychange", visibility);
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  positionCamera(1 / 60);
  return {
    renderer,
    scene,
    camera,
    room,
    books,
    decorativeBooks: collection.decorativeBooks,
    decorativeBounds: collection.decorativeBounds,
    performanceStats,
    start,
    stop,
    resize,
    point,
    currentLayout,
    aim,
    pick,
    openBook,
    switchOpenBook,
    putBack,
    setList,
    setMn,
    beginEntrance,
    updateEntrance,
    finishEntrance,
    entranceTargets,
    get zoom() {
      return mn;
    },
    get zoomTarget() {
      return mnTo;
    },
    shelfBounds,
    goAway,
    backAway,
    leavePointer() {
      mouse.set(0, 0);
    },
    toggleLamp() {
      st.lamp = !st.lamp;
      room.nod?.();
      shadowDirty = 3;
    },
    scrollBy(delta) {
      listAim = clamp(listAim + delta, 0, listMax());
    },
    focusSlot(i) {
      const slot = listSlot(i);
      listAim = clamp(listAim + slot.x - width / 2, 0, listMax());
    },
    dispose() {
      finishEntrance();
      disposed = true;
      stop();
      observer.disconnect();
      document.removeEventListener("visibilitychange", visibility);
      collection.dispose();
      room.dispose();
      renderer.dispose();
    },
  };
}
