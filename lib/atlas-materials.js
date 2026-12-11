export function seededRandom(seed) {
  return function random() {
    seed += 0x6d2b79f5;
    let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function paintCanvas(width, height, paint) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext("2d"), width, height);
  return canvas;
}

export function canvasTexture(
  THREE,
  canvas,
  repeatX = 1,
  repeatY = 1,
  linear = false,
) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  if (repeatX !== 1 || repeatY !== 1) {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeatX, repeatY);
  }
  return texture;
}

function specks(
  context,
  width,
  height,
  random,
  count,
  colors,
  minAlpha,
  maxAlpha,
  size = 1.6,
) {
  for (let i = 0; i < count; i++) {
    context.fillStyle = colors[Math.floor(random() * colors.length)];
    context.globalAlpha = minAlpha + random() * (maxAlpha - minAlpha);
    context.fillRect(random() * width, random() * height, size, size);
  }
  context.globalAlpha = 1;
}

function slatCanvas(
  width,
  height,
  count,
  colors,
  positions,
  random,
  countSpecks,
) {
  return paintCanvas(width, height, (context) => {
    context.fillStyle = colors[0];
    context.fillRect(0, 0, width, height);
    const pitch = width / count;
    for (let i = 0; i < count; i++) {
      const gradient = context.createLinearGradient(
        i * pitch,
        0,
        (i + 1) * pitch,
        0,
      );
      colors.forEach((color, j) => gradient.addColorStop(positions[j], color));
      context.fillStyle = gradient;
      context.fillRect(i * pitch, 0, pitch, height);
    }
    if (random)
      specks(
        context,
        width,
        height,
        random,
        countSpecks,
        ["#000", "#26304d"],
        0.05,
        0.15,
      );
  });
}

export function createRoomMaterials(THREE, { lite = false } = {}) {
  const random = seededRandom(7);
  const surfaceCanvas = (width, height, paint) => {
    const scale = lite ? 0.5 : width > 512 ? 0.5 : 1;
    return paintCanvas(width * scale, height * scale, (context) => {
      context.scale(scale, scale);
      paint(context, width, height);
    });
  };
  const material = (color, roughness = 0.85) =>
    new THREE.MeshStandardMaterial({ color, roughness });
  const brass = new THREE.MeshStandardMaterial({
    color: "#b08a4c",
    metalness: 0.85,
    roughness: 0.32,
  });
  const brassDark = new THREE.MeshStandardMaterial({
    color: "#6e5530",
    metalness: 0.8,
    roughness: 0.4,
  });

  const wallMap = canvasTexture(
    THREE,
    surfaceCanvas(512, 512, (context, width, height) => {
      context.fillStyle = "#152039";
      context.fillRect(0, 0, width, height);
      for (let i = 0; i < 26; i++) {
        const x = random() * width;
        const y = random() * height;
        const radius = 60 + random() * 140;
        const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
        gradient.addColorStop(
          0,
          random() < 0.5 ? "rgba(8,12,28,.22)" : "rgba(40,56,92,.16)",
        );
        gradient.addColorStop(1, "rgba(8,12,28,0)");
        context.fillStyle = gradient;
        context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
      }
      specks(
        context,
        width,
        height,
        random,
        9000,
        ["#0c1226", "#22305a"],
        0.05,
        0.16,
      );
    }),
    8,
    4,
  );
  const wall = material("#fff", 0.96);
  wall.map = wallMap;

  const wainscot = material("#fff", 0.7);
  wainscot.map = canvasTexture(
    THREE,
    slatCanvas(
      512,
      256,
      16,
      ["#070a17", "#18213d", "#121a33", "#0b1022", "#04060e"],
      [0, 0.12, 0.55, 0.88, 1],
      random,
      3000,
    ),
    40,
    1,
  );
  wainscot.bumpMap = lite
    ? null
    : canvasTexture(
        THREE,
        slatCanvas(
          512,
          64,
          16,
          ["#000", "#fff", "#fff", "#000"],
          [0, 0.15, 0.85, 1],
        ),
        40,
        1,
        true,
      );
  wainscot.bumpScale = 2.2;

  const floor = material("#fff", 0.42);
  floor.map = canvasTexture(
    THREE,
    surfaceCanvas(1024, 512, (context, width, height) => {
      context.fillStyle = "#120d0b";
      context.fillRect(0, 0, width, height);
      for (let y = 0; y < height; y += 64) {
        for (let x = -random() * 280; x < width; x += 260 + random() * 160) {
          context.fillStyle = `hsl(${18 + random() * 8} ${24 + random() * 10}% ${6 + random() * 4}%)`;
          context.fillRect(x, y, 300, 62);
          context.fillStyle = "#050302";
          context.fillRect(x, y, 2, 64);
        }
        context.fillStyle = "#050302";
        context.fillRect(0, y + 62, width, 2);
      }
      specks(
        context,
        width,
        height,
        random,
        14000,
        ["#000", "#2a1d16"],
        0.06,
        0.22,
      );
      context.strokeStyle = "rgba(0,0,0,.18)";
      context.lineWidth = 0.6;
      for (let i = 0; i < 500; i++) {
        const x = random() * width;
        const y = random() * height;
        context.beginPath();
        context.moveTo(x, y);
        context.lineTo(x + 10 + random() * 230, y + random() * 2);
        context.stroke();
      }
    }),
    10,
    8,
  );

  const ebony = material("#fff", 0.55);
  ebony.map = canvasTexture(
    THREE,
    surfaceCanvas(1024, 256, (context, width, height) => {
      context.fillStyle = "#1b2031";
      context.fillRect(0, 0, width, height);
      for (let i = 0; i < 520; i++) {
        const y = random() * height;
        const phase = random() * Math.PI * 2;
        context.globalAlpha = 0.06 + random() * 0.1;
        context.strokeStyle = random() < 0.5 ? "#000" : "rgb(60,70,100)";
        context.lineWidth = 0.6 + random() * 1.2;
        context.beginPath();
        for (let x = 0; x <= width; x += 16) {
          const lineY = y + Math.sin(x * 0.012 + phase) * 3;
          if (x === 0) context.moveTo(x, lineY);
          else context.lineTo(x, lineY);
        }
        context.stroke();
      }
      context.globalAlpha = 1;
      specks(
        context,
        width,
        height,
        random,
        1500,
        ["#000", "#2c3350"],
        0.04,
        0.15,
      );
    }),
  );

  const doors = material("#fff", 0.55);
  doors.map = canvasTexture(
    THREE,
    slatCanvas(
      1024,
      256,
      64,
      ["#04060c", "#161c30", "#10152a", "#03050b"],
      [0, 0.2, 0.7, 1],
      random,
      2000,
    ),
    3,
    1,
  );
  doors.bumpMap = lite
    ? null
    : canvasTexture(
        THREE,
        slatCanvas(
          256,
          32,
          16,
          ["#000", "#fff", "#fff", "#000"],
          [0, 0.2, 0.8, 1],
        ),
        12,
        1,
        true,
      );
  doors.bumpScale = 2;

  const bayShade = canvasTexture(
    THREE,
    paintCanvas(4, 128, (context, width, height) => {
      const gradient = context.createLinearGradient(0, 0, 0, height);
      gradient.addColorStop(0, "rgba(0,0,0,.62)");
      gradient.addColorStop(1, "rgba(0,0,0,0)");
      context.fillStyle = gradient;
      context.fillRect(0, 0, width, height);
    }),
  );

  const halo = canvasTexture(
    THREE,
    paintCanvas(128, 128, (context, width, height) => {
      const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
      gradient.addColorStop(0, "rgba(255,214,150,1)");
      gradient.addColorStop(0.3, "rgba(255,214,150,.35)");
      gradient.addColorStop(1, "rgba(255,214,150,0)");
      context.fillStyle = gradient;
      context.fillRect(0, 0, width, height);
    }),
  );

  const moonPatch = canvasTexture(
    THREE,
    paintCanvas(128, 128, (context, width, height) => {
      const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
      gradient.addColorStop(0, "rgba(134,164,234,1)");
      gradient.addColorStop(0.5, "rgba(134,164,234,.3)");
      gradient.addColorStop(1, "rgba(134,164,234,0)");
      context.fillStyle = gradient;
      context.fillRect(0, 0, width, height);
    }),
  );

  const printRandom = seededRandom(5);
  const print = canvasTexture(
    THREE,
    paintCanvas(360, 520, (context, width, height) => {
      context.fillStyle = "#e9e3d5";
      context.fillRect(0, 0, width, height);
      context.fillStyle = "#0d1632";
      context.fillRect(34, 34, width - 68, height - 110);
      for (let i = 0; i < 160; i++) {
        const size = 0.4 + printRandom() * 1.6;
        context.fillStyle = `rgba(230,225,210,${0.2 + printRandom() * 0.7})`;
        context.fillRect(
          34 + printRandom() * (width - 68),
          34 + printRandom() * (height - 110),
          size,
          size,
        );
      }
      const stars = [
        [0.3, 0.18],
        [0.62, 0.22],
        [0.47, 0.42],
        [0.4, 0.47],
        [0.54, 0.5],
        [0.28, 0.78],
        [0.7, 0.8],
        [0.47, 0.3],
      ];
      const point = (index) => [
        34 + stars[index][0] * (width - 68),
        34 + stars[index][1] * (height - 110),
      ];
      context.strokeStyle = "rgba(214,190,130,.85)";
      context.lineWidth = 1.4;
      for (const [a, b] of [
        [0, 7],
        [7, 1],
        [7, 2],
        [2, 3],
        [3, 4],
        [2, 4],
        [3, 5],
        [4, 6],
      ]) {
        context.beginPath();
        context.moveTo(...point(a));
        context.lineTo(...point(b));
        context.stroke();
      }
      context.fillStyle = "#f6e7bf";
      stars.forEach((_, i) => {
        context.beginPath();
        context.arc(...point(i), 3.2, 0, Math.PI * 2);
        context.fill();
      });
      context.fillStyle = "#8a7a5a";
      context.font = "600 13px Inter";
      context.textAlign = "center";
      context.letterSpacing = "5px";
      context.fillText("ORION", width / 2, height - 38);
    }),
  );

  const globeRandom = seededRandom(9);
  const globe = canvasTexture(
    THREE,
    paintCanvas(1024, 512, (context, width, height) => {
      context.fillStyle = "#14203f";
      context.fillRect(0, 0, width, height);
      for (let i = 0; i < 500; i++) {
        const size = 0.6 + globeRandom() * 2;
        context.fillStyle = `rgba(230,205,140,${0.25 + globeRandom() * 0.6})`;
        context.fillRect(
          globeRandom() * width,
          globeRandom() * height,
          size,
          size,
        );
      }
      context.strokeStyle = "rgba(212,180,110,.5)";
      context.lineWidth = 1.2;
      for (let i = 0; i < 9; i++) {
        let x = globeRandom() * width * 0.36;
        let y = 35 + globeRandom() * (height - 70);
        context.beginPath();
        context.moveTo(x, y);
        for (let j = 0; j < 4; j++) {
          x = Math.max(
            8,
            Math.min(width * 0.42, x + (globeRandom() - 0.3) * 55),
          );
          y = Math.max(
            15,
            Math.min(height - 15, y + (globeRandom() - 0.5) * 70),
          );
          context.lineTo(x, y);
        }
        context.stroke();
      }
      context.strokeStyle = "rgba(212,180,110,.35)";
      context.beginPath();
      context.moveTo(0, height / 2);
      context.lineTo(width, height / 2);
      context.stroke();
      // The back of the globe is revealed by the Contact half turn.
      context.textAlign = "center";
      context.fillStyle = "#d9bc7a";
      context.font = "600 30px Inter";
      context.fillText("Say hello", width * 0.75, height * 0.42);
      context.font = "500 22px Inter";
      context.fillText(
        "linkedin.com/company/flittle",
        width * 0.75,
        height * 0.51,
        width * 0.47,
      );
      context.fillStyle = "rgba(217,188,122,.7)";
      context.font = "400 17px Inter";
      context.fillText(
        "Research · Design · Development",
        width * 0.75,
        height * 0.61,
        width * 0.46,
      );
    }),
  );

  return {
    material,
    brass,
    brassDark,
    wall,
    wainscot,
    floor,
    ebony,
    doors,
    bayShade,
    halo,
    moonPatch,
    print,
    globe,
  };
}
