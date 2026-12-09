import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { birdInstances } from './instances.js';

const clamp = THREE.MathUtils.clamp;
const smooth = (a, b, x) => { const q = clamp((x - a) / (b - a), 0, 1); return q * q * (3 - 2 * q); };
const v3 = p => new THREE.Vector3(...p);
const curve = (p, closed = false) => new THREE.CatmullRomCurve3(p.map(v3), closed, 'centripetal');
const rand = (a, b) => a + Math.random() * (b - a);
const TAU = Math.PI * 2;
const up = new THREE.Vector3(0, 1, 0);
const matrix = new THREE.Matrix4(), q4 = new THREE.Quaternion();
const vx = new THREE.Vector3(), vy = new THREE.Vector3(), vz = new THREE.Vector3(), pos = new THREE.Vector3();
const basicVertex = `varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
const worldVertex = `varying vec3 vWorld; varying vec2 vUv; void main(){vUv=uv;vec4 w=modelMatrix*vec4(position,1.);vWorld=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`;

export async function loadAssets(onProgress) {
  const textures = new THREE.TextureLoader();
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const result = {};
  let completed = 0;
  const jobs = ['sky', 'moon', 'dawn', 'crystals'].map(async name => {
    const t = await textures.loadAsync(`/assets/quantitative/${name}.webp`);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    if (name === 'sky' || name === 'dawn') t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping;
    result[name] = t;
    onProgress(++completed / 8);
  });
  for (const name of ['goose-vortex', 'goose-low', 'bunting', 'owl']) jobs.push((async () => {
    const gltf = await loader.loadAsync(`/assets/quantitative/${name}.glb`);
    gltf.scene.updateMatrixWorld(true);
    let mesh;
    gltf.scene.traverse(o => { if (!mesh && o.isMesh) mesh = o; });
    if (!mesh) throw new Error(`No bird geometry in ${name}`);
    const geometry = mesh.geometry.clone();
    for (const [key, attribute] of Object.entries(geometry.attributes)) {
      const array = new Float32Array(attribute.count * attribute.itemSize);
      const getters = ['getX', 'getY', 'getZ', 'getW'];
      for (let i = 0; i < attribute.count; i++) for (let c = 0; c < attribute.itemSize; c++) {
        array[i * attribute.itemSize + c] = attribute.getComponent ? attribute.getComponent(i, c) : attribute[getters[c]](i);
      }
      geometry.setAttribute(key, new THREE.BufferAttribute(array, attribute.itemSize));
    }
    geometry.applyMatrix4(mesh.matrixWorld);
    if (name === 'owl') { geometry.rotateX(Math.PI / 2); geometry.rotateY(Math.PI / 2); }
    geometry.computeBoundingBox();
    const centre = geometry.boundingBox.getCenter(new THREE.Vector3());
    const width = Math.max(.001, geometry.boundingBox.max.z - geometry.boundingBox.min.z);
    geometry.translate(-centre.x, -centre.y, -centre.z);
    geometry.scale(1 / width, 1 / width, 1 / width);
    geometry.computeVertexNormals();
    const source = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    if (source.map) { source.map.colorSpace = THREE.SRGBColorSpace; source.map.anisotropy = 4; }
    result[name] = { geometry, map: source.map };
    onProgress(++completed / 8);
  })());
  await Promise.all(jobs);
  return result;
}

function birdMesh(asset, count, amp, freq, emissive = '#111111') {
  const geometry = asset.geometry.clone();
  const phases = Float32Array.from({ length: count }, () => Math.random() * 100);
  geometry.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));
  const clock = { value: 0 };
  const material = new THREE.MeshLambertMaterial({ map: asset.map, color: '#eeeff2', side: THREE.DoubleSide, emissive, fog: true });
  material.onBeforeCompile = shader => {
    shader.uniforms.uBirdTime = clock;
    shader.vertexShader = `attribute float aPhase; uniform float uBirdTime;\n${shader.vertexShader}`
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nfloat tip=pow(clamp(abs(position.z)/.5,0.,1.),1.5);float flap=sin(uBirdTime*${freq.toFixed(3)}*(.85+.3*fract(aPhase*.37))+aPhase);transformed.y+=${amp.toFixed(3)}*tip*flap;transformed.z*=1.-.08*tip*max(flap,0.);`);
  };
  material.customProgramCacheKey = () => `flap:${amp}:${freq}`;
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  return { mesh, clock, phases };
}

function putBird(mesh, index, position, direction, scale) {
  vx.copy(direction).normalize();
  vz.crossVectors(vx, up).normalize();
  if (vz.lengthSq() < .001) vz.set(0, 0, 1);
  vy.crossVectors(vz, vx).normalize();
  matrix.makeBasis(vx.multiplyScalar(scale), vy.multiplyScalar(scale), vz.multiplyScalar(scale));
  matrix.setPosition(position);
  mesh.setMatrixAt(index, matrix);
}

function particles(count, bounds, options = {}) {
  const p = new Float32Array(count * 3), sizes = new Float32Array(count), seeds = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    p[i * 3] = rand(...bounds[0]); p[i * 3 + 1] = rand(...bounds[1]); p[i * 3 + 2] = rand(...bounds[2]);
    sizes[i] = rand(options.min || .02, options.max || .06); seeds[i] = Math.random();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(p, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uHeight: { value: 900 }, uOpacity: { value: options.opacity || .35 } },
    vertexShader: `attribute float aSize,aSeed;uniform float uTime,uHeight;varying float vFade;void main(){vec3 p=position;${options.fall ? `p.y=${bounds[1][0].toFixed(2)}+mod(p.y-(${bounds[1][0].toFixed(2)})-uTime*${options.fall.toFixed(2)}*(.4+.6*aSeed),${(bounds[1][1] - bounds[1][0]).toFixed(2)});p.x+=sin(uTime*.3+aSeed*6.283)*.25*${options.fall.toFixed(2)};` : ''}vec4 mv=modelViewMatrix*vec4(p,1.);gl_PointSize=clamp(aSize*(uHeight/2.)/max(.01,-mv.z),1.,90.);vFade=smoothstep(0.,.5,-mv.z);gl_Position=projectionMatrix*mv;}`,
    fragmentShader: `uniform float uOpacity;varying float vFade;void main(){float r=length(gl_PointCoord-.5)*2.;float a=1.-smoothstep(${(1 - (options.soft || .6)).toFixed(2)},1.,r);gl_FragColor=vec4(.91,.91,.93,a*uOpacity*vFade);}`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  return new THREE.Points(geometry, material);
}

function gradientDome(top, mid, bottom) {
  return new THREE.Mesh(new THREE.SphereGeometry(900, 32, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { uTop: { value: new THREE.Color(top) }, uMid: { value: new THREE.Color(mid) }, uBottom: { value: new THREE.Color(bottom) } },
    vertexShader: `varying vec3 vDirection;void main(){vDirection=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec3 vDirection;uniform vec3 uTop,uMid,uBottom;void main(){vec3 d=normalize(vDirection);vec3 c=mix(uMid,uTop,smoothstep(0.,.8,d.y));c=mix(c,uBottom,smoothstep(0.,.6,-d.y));c+=vec3(.035)*pow(max(dot(d,normalize(vec3(.2,.35,1.))),0.),4.);gl_FragColor=vec4(c,1.);}`,
  }));
}

const domeFunction = `
vec3 domeCol(vec3 dir,float sunK){
 float el=asin(clamp(dir.y,-1.,1.)),az=atan(dir.x,dir.z);float v=clamp((el+.10472)/.59341,0.,1.);
 float u=.5+az/2.3;u=abs(fract(u*.5)*2.-1.);u=.15+u*.7;
 vec3 img=texture2D(uDawn,vec2(u,mix(.6,.95,v))).rgb;
 float lum=dot(img,vec3(.299,.587,.114));img=mix(vec3(lum),img,.12);
 img=mix(img,vec3(.3,.29,.31),smoothstep(.41888,.95993,el));
 vec3 sunDir=normalize(vec3(0.,mix(-.02,.06,uSun),1.));float s=max(dot(dir,sunDir),0.);
 img+=vec3(1.,.97,.92)*(pow(s,900.)*1.6*sunK+pow(s,60.)*.25+pow(s,8.)*.1)*mix(.55,1.,uSun);
 return img*mix(.78,1.,uSun);
}`;

function cameraPath(camera, p, data, pointer, time, coarse) {
  let cp = p, tp = p;
  if (data.hold) { cp = smooth(data.hold, 1, p); tp = cp; }
  if (data.targetEnd) tp = clamp(p / data.targetEnd, 0, 1);
  camera.position.copy(data.path.getPointAt(clamp(cp, 0, 1)));
  camera.lookAt(data.target.getPointAt(clamp(tp, 0, 1)));
  if (data.dolly) camera.translateZ(data.dolly(p));
  const focal = THREE.MathUtils.lerp(data.focal[0], data.focal[1], p);
  camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(50 / Math.max(camera.aspect, 1) / focal));
  camera.updateProjectionMatrix();
  if (!coarse) {
    if (data.drift) {
      camera.translateX((Math.sin(time * .232) + Math.sin(time * .373 + 1.7) * .3) * .082);
      camera.translateY(Math.sin(time * .179 + 2.3) * .045);
      camera.rotateX(Math.sin(time * .08) * .012);
    }
    camera.translateZ(-data.pivot);
    camera.rotateX(pointer.y * .024); camera.rotateY(-pointer.x * .024);
    camera.rotateZ(pointer.roll * -.05);
    camera.translateZ(data.pivot);
  }
}

export function createWorlds(assets, { phone = false, coarse = false } = {}) {
  const worlds = [];
  const particleSets = [];
  const scene = () => new THREE.Scene();
  const cam = () => new THREE.PerspectiveCamera(45, innerWidth / innerHeight, .025, 5000);

  // 01: the exact goose model, instanced around the overhead migration vortex.
  {
    const s = scene(), c = cam(); c.up.set(0, 0, 1);
    s.background = new THREE.Color('#1d1b1d'); s.fog = new THREE.Fog('#55525a', 12, 42);
    s.add(new THREE.HemisphereLight('#f4f4f8', '#c9c8cf', 2.4));
    const light = new THREE.DirectionalLight('#ffffff', 1.4); light.position.set(.3, 1, .2); s.add(light);
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), new THREE.ShaderMaterial({
      uniforms: { uSky: { value: assets.sky }, uTime: { value: 0 } },
      vertexShader: basicVertex,
      fragmentShader: `varying vec2 vUv;uniform sampler2D uSky;uniform float uTime;void main(){vec2 c=(vUv-.5)/.13;float r=length(c),a=uTime*.01;vec2 uv=mat2(cos(a),-sin(a),sin(a),cos(a))*c*.42+.5;vec3 col=pow(texture2D(uSky,uv).rgb,vec3(1.3))*.8;float lum=dot(col,vec3(.299,.587,.114));col=mix(vec3(lum),col,.15);col=mix(col,vec3(.13,.125,.135),smoothstep(.35,1.25,r)*.85);gl_FragColor=vec4(col,1.);}`,
      depthWrite: false,
    }));
    sky.rotation.x = Math.PI / 2; sky.renderOrder = -1; s.add(sky);
    const n = phone ? 1000 : 2000, flock = birdMesh(assets['goose-vortex'], n, .16, 13, '#2a2a2e');
    s.add(flock.mesh);
    const ring = new THREE.CatmullRomCurve3(Array.from({ length: 8 }, (_, i) => new THREE.Vector3(Math.cos(i / 8 * TAU) * 4.5 - .1145, -6.0547, Math.sin(i / 8 * TAU) * 4.5)), true, 'catmullrom', .85);
    const points = ring.getSpacedPoints(512), tangents = Array.from({ length: 513 }, (_, i) => ring.getTangentAt((i % 512) / 512));
    const birds = Array.from({ length: n }, () => ({ start: Math.random(), speed: rand(.5, 1), normal: rand(-1, 1), height: rand(-3, 3), ahead: rand(-1, 1), scale: rand(.3, 1) * .78 }));
    const snow = particles(phone ? 1500 : 3000, [[-10, 10], [-16, 0], [-10, 10]], { min: .022, max: .066, opacity: .352 }); s.add(snow); particleSets.push(snow);
    const data = { path: curve([[0, -16.1408, 0], [0, -7.9607, 0]]), target: curve([[0, -9.3537, 0], [0, -.5669, 0]]), focal: [80, 80], pivot: 16 };
    worlds.push({ scene: s, camera: c, vignette: .2, update(p, t, dt, pointer, intro = 1) {
      cameraPath(c, p * .6, data, pointer, t, coarse); c.translateZ((1 - intro) * 3);
      sky.material.uniforms.uTime.value = t; flock.clock.value = t;
      birds.forEach((b, i) => {
        const a = ((b.start + t * .1 * b.speed) % 1) * 512, ix = Math.floor(a), f = a - ix;
        pos.copy(points[ix]).lerp(points[ix + 1], f); vx.copy(tangents[ix]).lerp(tangents[ix + 1], f).normalize();
        pos.x += -vx.z * b.normal + vx.x * b.ahead; pos.z += vx.x * b.normal + vx.z * b.ahead; pos.y += b.height;
        putBird(flock.mesh, i, pos, vx, b.scale);
      });
      flock.mesh.instanceMatrix.needsUpdate = true;
    } });
  }

  // 02: moon, three moving flyways and snowflake bokeh.
  {
    const s = scene(), c = cam(); s.fog = new THREE.FogExp2('#1f1d20', .022);
    const dome = gradientDome('#3a373d', '#201e22', '#0f0e10'); s.add(dome);
    s.add(new THREE.AmbientLight('#ffffff', .25)); const key = new THREE.DirectionalLight('#ffffff', 2.6); key.position.set(-2, 3, -6); s.add(key);
    const moonGroup = new THREE.Group(); moonGroup.position.set(0, -4.7923, -17.8219); moonGroup.quaternion.set(-.159, 0, 0, .9873); moonGroup.scale.setScalar(2.834); s.add(moonGroup);
    const moon = new THREE.Mesh(new THREE.SphereGeometry(.355, 96, 64), new THREE.MeshStandardMaterial({ map: assets.moon, roughness: 1, metalness: 0, emissive: '#ffffff', emissiveMap: assets.moon, emissiveIntensity: .38 })); moonGroup.add(moon);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(2.3 * 2.834, 2.3 * 2.834), new THREE.ShaderMaterial({
      vertexShader: basicVertex, fragmentShader: `varying vec2 vUv;void main(){float r=length(vUv-.5)*2.;float g=(1.-smoothstep(.33,1.,r))*.45+(1.-smoothstep(.33,.5,r))*.25;gl_FragColor=vec4(vec3(.92,.93,.96)*g*.34,g*.34);}`,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    })); glow.position.copy(moonGroup.position); s.add(glow);
    const shafts = new THREE.Mesh(new THREE.PlaneGeometry(70, 50), new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } }, vertexShader: basicVertex,
      fragmentShader: `varying vec2 vUv;uniform float uTime;void main(){vec2 p=vUv-vec2(.5,1.05);float a=atan(p.x,-p.y);float rays=pow(.5+.5*sin(a*23.+uTime*.15)*sin(a*37.-uTime*.11+1.3),3.);float mask=(1.-smoothstep(.1,1.05,length(p)))*(1.-smoothstep(0.,.7,abs(a)));float g=rays*mask*.06;gl_FragColor=vec4(vec3(.85,.86,.9)*g,g);}`,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    })); shafts.position.set(0, 4, 4); s.add(shafts);
    const bokeh = particles(100, [[-7, 7], [-11, 1], [-26, -12]], { min: .2, max: .6, opacity: .42, soft: .85, fall: .35 });
    const dust = particles(phone ? 600 : 1200, [[-10, 10], [-12, 3], [-30, -8]], { min: .015, max: .04, opacity: .35, soft: .5, fall: .5 }); s.add(bokeh, dust); particleSets.push(bokeh, dust);
    const paths = [curve([[3.9386, -4.3706, -20.5378], [.2552, -6.0128, -20.299], [-4.2074, -6.1072, -19.7174]]), curve([[-4.0513, -3.9438, -18.7252], [-2.2827, -3.2139, -17.2501], [.4138, -4.7276, -13.6991]]), curve([[.8226, -3.8194, -13.3795], [3.2274, -3.8977, -15.9616], [4.6625, -5.4632, -18.9568]])];
    const shoals = paths.map(path => { const flock = birdMesh(assets['goose-low'], phone ? 25 : 50, .14, 11); s.add(flock.mesh); return { ...flock, path, duration: rand(16, 22), birds: Array.from({ length: flock.mesh.count }, () => ({ x: rand(-.5, .5), y: rand(-.35, .35), z: rand(-.6, .6), jitter: rand(-.06, .06), scale: rand(.22, .34) })) }; });
    const data = { path: curve([[0, -4.7923, -23.277], [.285, -3.8584, -22.0058], [.8017, -3.729, -20.9838], [.9678, -4.6098, -20.7366], [.9688, -7.3717, -20.7359]]), target: curve([[0, -4.7923, -17.8219], [.5203, -4.4738, -17.8219], [1.2697, -4.4301, -17.8219], [1.6758, -4.8978, -17.8219], [1.7095, -5.8607, -17.8219], [1.7095, -8.4414, -17.8219]]), focal: [65, 80], hold: .596, pivot: 9.5, dolly: p => 2.5 * (1 - clamp(p / .3, 0, 1)) };
    let lastP = 0, spin = 0;
    worlds.push({ scene: s, camera: c, vignette: .2, update(p, t, dt, pointer) {
      const pathP = p * .82; cameraPath(c, pathP, data, pointer, t, coarse); dome.position.copy(c.position); glow.quaternion.copy(c.quaternion);
      spin += 1e-4 * TAU * Math.min(1 + Math.abs(pathP - lastP) * 3000, 13.043) * dt / .016 + (pointer.drag || 0); lastP = pathP; moon.rotation.y = spin; shafts.material.uniforms.uTime.value = t;
      shoals.forEach((flock, n) => { flock.clock.value = t; const base = (t / flock.duration + n * .33) % 1;
        flock.birds.forEach((b, i) => { const u = (base + b.jitter + 1) % 1; pos.copy(flock.path.getPointAt(u)); vx.copy(flock.path.getTangentAt(u)); pos.x += b.x; pos.y += b.y; pos.z += b.z; putBird(flock.mesh, i, pos, vx, b.scale * smooth(0, .08, u) * (1 - smooth(.92, 1, u))); }); flock.mesh.instanceMatrix.needsUpdate = true;
      });
    } });
  }

  // 03: descent through the matte-painted dawn and the reflective ice surface.
  {
    const s = scene(), c = cam();
    const sun = { value: 0 };
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1500, 48, 28), new THREE.ShaderMaterial({
      uniforms: { uDawn: { value: assets.dawn }, uSun: sun }, side: THREE.BackSide, depthWrite: false,
      vertexShader: `varying vec3 vDirection;void main(){vDirection=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `uniform sampler2D uDawn;uniform float uSun;varying vec3 vDirection;${domeFunction}void main(){gl_FragColor=vec4(domeCol(normalize(vDirection),1.),1.);}`,
    })); s.add(dome);
    const ice = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), new THREE.ShaderMaterial({
      uniforms: { uDawn: { value: assets.dawn }, uSky: { value: assets.sky }, uSun: sun }, vertexShader: worldVertex,
      fragmentShader: `uniform sampler2D uDawn,uSky;uniform float uSun;varying vec3 vWorld;varying vec2 vUv;${domeFunction}
       void main(){vec3 V=normalize(vWorld-cameraPosition);float n1=texture2D(uSky,vWorld.xz*.004).r,n2=texture2D(uSky,vWorld.xz*.021+.3).r,n3=texture2D(uSky,vWorld.xz*.09).r;
       vec3 base=mix(vec3(.43,.43,.46),vec3(.78,.78,.8),n1*.6+n2*.4);float cracks=(1.-smoothstep(0.,.02,abs(n2-.52)))*.5+(1.-smoothstep(0.,.015,abs(n3-.5)))*.25;base=mix(base,vec3(.93,.94,.96),cracks);
       vec3 col;if(cameraPosition.y>0.){vec3 reflected=reflect(V,normalize(vec3((n2-.5)*.02,1.,(n3-.5)*.02)));float f=.25+.75*pow(1.-max(-V.y,0.),5.);col=mix(base,domeCol(normalize(reflected),0.),f*.8);col=mix(col,domeCol(normalize(vec3(V.x,-.002,V.z)),0.),smoothstep(250.,1400.,distance(vWorld,cameraPosition)));}
       else{float up=max(V.y,0.);col=mix(vec3(.16,.155,.165),vec3(.72,.72,.75)*(.7+.5*n2),pow(up,1.2));col+=cracks*.2;col=mix(col,vec3(.12,.115,.125),smoothstep(10.,120.,distance(vWorld,cameraPosition)));}gl_FragColor=vec4(col,1.);}`,
      side: THREE.DoubleSide,
    })); ice.rotation.x = -Math.PI / 2; s.add(ice);
    const beneath = new THREE.Mesh(new THREE.BoxGeometry(600, 300, 600), new THREE.MeshBasicMaterial({ color: '#121113', side: THREE.BackSide })); beneath.position.y = -150.5; s.add(beneath);
    s.add(new THREE.HemisphereLight('#f2efe9', '#6a6770', 2.2)); const light = new THREE.DirectionalLight('#fff5e6', 1.5); light.position.set(0, .4, 1); s.add(light);
    const crystals = particles(phone ? 2500 : 5000, [[-40, 40], [-30, -.5], [-40, 60]], { min: .02, max: .07, opacity: .5 });
    const snow = particles(phone ? 1250 : 2500, [[-60, 60], [-2, 70], [-40, 80]], { min: .05, max: .14, opacity: .45, fall: 1.2 }); s.add(crystals, snow); particleSets.push(crystals, snow);
    const paths = [curve([[-62.4246, 34.883, 36.2124], [-41.4013, 41.6774, 6.9572], [-6.7597, 39.4798, 35.2546], [-34.7444, 34.8221, 64.1752]], true), curve([[-2.5218, 45.2605, 90.0159], [27.4012, 49.1621, 48.127], [76.134, 47.9214, 88.2157], [36.516, 47.6197, 129.3197]], true)];
    const flocks = paths.map(path => { const b = birdMesh(assets['goose-low'], 11, .14, 10); s.add(b.mesh); return { ...b, path, lap: rand(55, 70) }; });
    const data = { path: curve([[0, 41.3504, -25], [0, -12.7566, -25]]), target: curve([[0, 50.0032, 0], [0, -20.2228, 0]]), focal: [80, 80], pivot: 50, drift: true };
    worlds.push({ scene: s, camera: c, vignette: .45, update(p, t, dt, pointer) {
      cameraPath(c, p, data, pointer, t, coarse); sun.value = smooth(0, .7, p); dome.position.copy(c.position); snow.visible = c.position.y > -2;
      flocks.forEach((flock, index) => { flock.clock.value = t; const u = (t / flock.lap + index * .5) % 1; const center = flock.path.getPointAt(u), dir = flock.path.getTangentAt(u); const side = new THREE.Vector3().crossVectors(dir, up).normalize();
        for (let i = 0; i < 11; i++) { const rank = Math.ceil(i / 2), sign = i % 2 ? 1 : -1; pos.copy(center).addScaledVector(dir, -rank * 1.5).addScaledVector(side, rank * sign * 1.6); putBird(flock.mesh, i, pos, dir, 1.55); } flock.mesh.instanceMatrix.needsUpdate = true;
      });
    } });
  }

  // 04: macro crystal to bunting, goose and owl. These are the exported instances.
  {
    const s = scene(), c = cam(); s.fog = new THREE.Fog('#2b292c', 6, 60);
    const dome = gradientDome('#5f5b60', '#3a373b', '#1c1a1c'); s.add(dome);
    const clouds = new THREE.Mesh(new THREE.SphereGeometry(800, 32, 20), new THREE.ShaderMaterial({
      uniforms: { uSky: { value: assets.sky }, uTime: { value: 0 } }, side: THREE.BackSide, transparent: true, depthWrite: false,
      vertexShader: `varying vec3 vDirection;void main(){vDirection=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `uniform sampler2D uSky;uniform float uTime;varying vec3 vDirection;void main(){vec3 d=normalize(vDirection);vec2 uv=d.xz/(abs(d.y)+.35)*.35+.5+vec2(uTime*.002,0.);vec3 c=texture2D(uSky,uv).rgb*.62;float l=dot(c,vec3(.299,.587,.114));float a=smoothstep(-.05,.25,d.y)*.55+(1.-smoothstep(-.35,.05,d.y))*.25;gl_FragColor=vec4(mix(vec3(l),c,.1),a);}`,
    })); s.add(clouds);
    s.add(new THREE.HemisphereLight('#f1f2f6', '#9d9ba3', 2.5)); const light = new THREE.DirectionalLight('#ffffff', 1.6); light.position.set(-.4, 1, -.6); s.add(light);
    const sprites = [];
    function crystal(position, scale, quadrant) {
      const map = assets.crystals.clone(); map.repeat.set(.5, .5); map.offset.set((quadrant % 2) * .5, Math.floor(quadrant / 2) * .5);
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, blending: THREE.AdditiveBlending, transparent: true, opacity: .8, depthWrite: false, fog: false })); sprite.position.copy(position); sprite.scale.setScalar(scale); s.add(sprite); sprites.push({ sprite, y: position.y, phase: Math.random() * TAU, spin: rand(-.15, .15) }); return sprite;
    }
    crystal(new THREE.Vector3(0, -6, 39.6839), 2.6, 0);
    for (let i = 0; i < 46; i++) { const z = rand(30, 80), a = Math.random() * TAU, r = rand(.9, 4.5) * (z - 22) / 25; crystal(new THREE.Vector3(Math.cos(a) * r, -6 + Math.sin(a) * r * .7, z), rand(.2, .75), i % 4); }
    const lens = crystal(new THREE.Vector3(0, -6, 64.14), 1.9, 0);
    const types = [ ['buntings', 'bunting', 1.7, .2, 24, .12, .42, true], ['geese', 'goose-low', .33, .13, 10, .2, .62, false], ['owls', 'owl', 14, .035, 2.2, .25, .78, true] ];
    const groups = types.map(([list, name, scale, amp, freq, glide, reveal, turn]) => {
      const b = birdMesh(assets[name], birdInstances[list].length, amp, freq);
      b.mesh.material.transparent = true; s.add(b.mesh);
      const entries = birdInstances[list].map((r, i) => { const quaternion = new THREE.Quaternion(r[3], r[4], r[5], r[6]); if (turn) quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(up, Math.PI)); return { p: new THREE.Vector3(r[0], r[1], r[2]), q: quaternion, scale: r[7] * scale, phase: i * 2.39 }; });
      return { ...b, entries, glide, reveal };
    });
    const motes = particles(phone ? 1500 : 3000, [[-8, 8], [-12, 0], [-6, 62]], { min: .01, max: .035, opacity: .32 }); s.add(motes); particleSets.push(motes);
    const linePositions = new Float32Array(130 * 6);
    for (let i = 0; i < 130; i++) { const x = rand(-8, 8), y = rand(-12, 0), z = rand(-6, 62); linePositions.set([x, y, z, x, y, z + rand(1.5, 5)], i * 6); }
    const lineGeometry = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
    const wind = new THREE.LineSegments(lineGeometry, new THREE.LineBasicMaterial({ color: '#d3d5db', transparent: true, opacity: .12, depthWrite: false })); s.add(wind);
    const data = { path: curve([[0, -6, 55.1432], [0, -6, -.0855], [0, -6, -1.8722], [-1.2914, -5.9606, -2.3088], [-1.7217, -5.921, -1.4372], [-1.5363, -5.8354, -.1971], [-.7147, -5.675, .7562], [.1514, -5.5373, 1.1893], [2.1304, -5.4238, 1.3347], [2.9056, -7.2787, 1.0157], [2.9056, -10.0813, 1.0157]]), target: curve([[0, -6, 61.9111], [0, -6, 56.8927], [0, -6, 16.9843], [0, -6, 5.7415], [0, -6, .0024]]), focal: [80, 80], targetEnd: .8048, drift: true, pivot: 5 };
    worlds.push({ scene: s, camera: c, vignette: .55, update(p, t, dt, pointer) {
      const camP = p * .99; cameraPath(c, camP, data, pointer, t, coarse); dome.position.copy(c.position); clouds.position.copy(c.position); clouds.material.uniforms.uTime.value = t;
      const reveal = smooth(.37, .45, camP); motes.material.uniforms.uOpacity.value = .32 * reveal; wind.material.opacity = .12 * reveal; wind.position.z = -(t * .8 % 8);
      sprites.forEach((o, i) => { o.sprite.material.rotation = t * o.spin; o.sprite.position.y = o.y + Math.sin(t * .5 + o.phase) * .06; o.sprite.material.opacity = (i === sprites.length - 1 ? 1 - smooth(.04, .13, p) : 1 - smooth(.38, .52, p)) * .8; });
      const ox = innerWidth < 1024 ? .5 : .25, oy = innerWidth < 1024 ? .53 : .38, hh = 9 * 50 / Math.max(c.aspect, 1) / 80, hw = hh * c.aspect;
      lens.position.set(-(ox * 2 - 1) * hw, -6 + (oy * 2 - 1) * hh, 64.1432);
      groups.forEach(group => { group.clock.value = t; const amount = smooth(group.reveal, group.reveal + .08, camP); group.mesh.visible = amount > .001; group.mesh.material.opacity = amount; group.mesh.material.depthWrite = amount > .98;
        if (amount <= .001) return;
        group.entries.forEach((e, i) => { pos.copy(e.p); vx.set(1, 0, 0).applyQuaternion(e.q); pos.addScaledVector(vx, Math.sin(t * .35 + e.phase) * group.glide); pos.y += Math.sin(t * .6 + e.phase * 2) * group.glide * .4; matrix.compose(pos, e.q, vz.setScalar(e.scale)); group.mesh.setMatrixAt(i, matrix); }); group.mesh.instanceMatrix.needsUpdate = true;
      });
    } });
  }

  return {
    worlds,
    updateParticles(time, height, dpr) { for (const p of particleSets) { p.material.uniforms.uTime.value = time; p.material.uniforms.uHeight.value = height * dpr; } },
    resize(width, height) { worlds.forEach(w => { w.camera.aspect = width / height; w.camera.updateProjectionMatrix(); }); },
    destroy() { const geometries = new Set(), materials = new Set(), textures = new Set(); worlds.forEach(w => w.scene.traverse(o => { if (o.geometry) geometries.add(o.geometry); if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => materials.add(m)); })); for (const g of geometries) g.dispose(); for (const m of materials) { if (m.map) textures.add(m.map); m.dispose(); } for (const a of Object.values(assets)) { if (a.isTexture) textures.add(a); if (a.geometry) a.geometry.dispose(); if (a.map) textures.add(a.map); } for (const t of textures) t.dispose(); },
  };
}
