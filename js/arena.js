/* MOHIT // DROP ZONE v2 — a cinematic daytime battle-royale island, generated in the browser.
   Physical sky + image-based light, ocean, shaded terrain, wind-blown grass and trees, a full map of
   instanced structures, and a scroll-driven "match": drop, land, loot, map, zone, airdrop, final circle. */
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { Lensflare, LensflareElement } from 'three/addons/objects/Lensflare.js';

const canvas = document.getElementById('arena');
const S = (window.__arena = window.__arena || { scenePos: 0 });
const Q = new URLSearchParams(location.search);
const SNAP = Q.has('snap');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mobile = matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 700;
let TIER = Q.has('q') ? +Q.get('q') : mobile ? 0 : (navigator.hardwareConcurrency || 4) >= 8 ? 2 : 1;

const ld = { root: document.getElementById('loader'), bar: document.getElementById('ld-bar'), n: document.getElementById('ld-n'), msg: document.getElementById('ld-msg') };
const step = (p, msg) => new Promise(res => {
  if (ld.bar) ld.bar.style.transform = `scaleX(${p})`;
  if (ld.n) ld.n.textContent = Math.round(p * 100);
  if (ld.msg && msg) ld.msg.textContent = msg;
  requestAnimationFrame(() => setTimeout(res, 0));
});
const finish = () => ld.root && ld.root.classList.add('done');

let renderer = null;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: TIER > 0, powerPreference: 'high-performance', stencil: false });
} catch (e) { /* no WebGL: CSS sky fallback */ }
if (renderer) init().catch(e => { console.warn('3D disabled:', e); finish(); }); else finish();

async function init() {
  const { smoothstep: ss, lerp } = THREE.MathUtils;
  const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
  const ease = k => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
  let seed = 7331;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = a => a[(rnd() * a.length) | 0];
  const col = new THREE.Color();
  const phash = (x, y, z) => { const s = Math.sin(Math.round(x * 997) * 12.9898 + Math.round(y * 997) * 78.233 + Math.round(z * 997) * 37.719) * 43758.5453; return s - Math.floor(s); };
  await step(0.04, 'Matchmaking…');

  /* ================= Noise ================= */
  const perm = new Uint8Array(512);
  { const p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = (rnd() * (i + 1)) | 0; [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) perm[i] = p[i & 255]; }
  const fade = t => t * t * (3 - 2 * t);
  const hash = (x, y) => perm[(perm[x & 255] + y) & 255] / 255;
  const noise = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), u = fade(x - xi), v = fade(y - yi);
    const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  const fbm = (x, y, o = 5) => { let s = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { s += a * noise(x * f, y * f); f *= 2.03; a *= 0.5; } return s / (1 - Math.pow(0.5, o)); };

  /* ================= Island layout ================= */
  const R = 300;
  const PADS = {
    base: { x: 125, z: -80, r: 54 }, town: { x: -105, z: 70, r: 52 }, port: { x: 110, z: 178, r: 42 },
    drop: { x: -70, z: -100, r: 26 }, final: { x: -10, z: 10, r: 26 },
  };
  const rawH = (x, z) => {
    const d = Math.hypot(x, z) / R + (fbm(x * 0.004 + 9, z * 0.004 - 3, 3) - 0.5) * 0.4;
    const m = 1 - ss(d, 0.7, 1.0);
    return m * (5 + Math.pow(fbm(x * 0.0052, z * 0.0052), 1.7) * 105) - (1 - m) * 18;
  };
  Object.values(PADS).forEach(p => { p.h = Math.max(6, rawH(p.x, p.z)); });
  const heightAt = (x, z) => {
    let h = rawH(x, z);
    for (const k in PADS) { const p = PADS[k], d = Math.hypot(x - p.x, z - p.z); if (d < p.r * 1.7) h = lerp(h, p.h, 1 - ss(d, p.r, p.r * 1.7)); }
    return h;
  };
  const ROADS = [['town', 'final'], ['final', 'base'], ['final', 'drop'], ['final', 'port'], ['town', 'drop'], ['base', 'port']].map(([a, b]) => [PADS[a], PADS[b]]);
  const wig = (x, z) => (noise(x * 0.02, z * 0.02) - 0.5) * 16;
  const roadDist = (x, z) => {
    let m = 1e9;
    for (const [a, b] of ROADS) {
      const vx = b.x - a.x, vz = b.z - a.z, wx = x - a.x, wz = z - a.z;
      const t = Math.max(0, Math.min(1, (wx * vx + wz * vz) / (vx * vx + vz * vz))), dx = wx - vx * t, dz = wz - vz * t;
      m = Math.min(m, dx * dx + dz * dz);
    }
    return Math.sqrt(m);
  };
  const FIELDS = [];
  for (let k = 0; FIELDS.length < 7 && k < 500; k++) {
    const x = (rnd() * 2 - 1) * R * 0.8, z = (rnd() * 2 - 1) * R * 0.8, h = rawH(x, z);
    if (h < 6 || h > 34 || Object.values(PADS).some(p => Math.hypot(x - p.x, z - p.z) < p.r + 50) || FIELDS.some(f => Math.hypot(x - f.x, z - f.z) < 95)) continue;
    if (Math.abs(rawH(x + 30, z) - h) > 6 || Math.abs(rawH(x, z + 30) - h) > 6) continue;
    const a = rnd() * Math.PI;
    FIELDS.push({ x, z, w: 70 + rnd() * 40, d: 45 + rnd() * 25, c: Math.cos(a), s: Math.sin(a), a });
  }
  const inField = (x, z, pad = 0) => FIELDS.some(f => { const dx = x - f.x, dz = z - f.z; return Math.abs(dx * f.c + dz * f.s) < f.w / 2 + pad && Math.abs(-dx * f.s + dz * f.c) < f.d / 2 + pad; });
  const nearPad = (x, z, pad) => { for (const k in PADS) { const p = PADS[k]; if (Math.hypot(x - p.x, z - p.z) < p.r + pad) return true; } return false; };

  // Camera shots (one per section). Ground shots are low and cinematic.
  const T = PADS.town, B = PADS.base, Po = PADS.port, D = PADS.drop, F = PADS.final;
  const shot = (px, pz, dy, tx, tz, ty) => ({ p: new THREE.Vector3(px, heightAt(px, pz) + dy, pz), t: new THREE.Vector3(tx, heightAt(tx, tz) + ty, tz) });
  const SHOTS = [
    { p: new THREE.Vector3(-430, 300, 430), t: new THREE.Vector3(0, 15, 0) },
    shot(T.x - 66, T.z + 74, 16, T.x + 8, T.z - 8, 7),
    shot(Po.x - 52, Po.z - 46, 20, Po.x + 16, Po.z + 26, 6),
    { p: new THREE.Vector3(0, 700, 70), t: new THREE.Vector3(0, 0, 0) },
    { p: new THREE.Vector3(250, 200, -270), t: new THREE.Vector3(F.x, F.h + 12, F.z) },
    shot(D.x + 25, D.z + 21, 4.5, D.x, D.z, 4),
    shot(F.x + 72, F.z + 66, 32, F.x, F.z, 2),
  ];
  const CLEAR = SHOTS.filter(s => s.p.y < 120).map(s => s.p);
  const nearShot = (x, z, r) => CLEAR.some(p => Math.hypot(x - p.x, z - p.z) < r);

  /* ================= Renderer, sky, light ================= */
  let dpr = Math.min(devicePixelRatio || 1, [1, 1.25, 1.5][TIER]);
  renderer.setPixelRatio(dpr);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.6;
  const SHADOWS = TIER > 0;
  if (SHADOWS) { renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false; }
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.8, 7000);
  const U = { uTime: { value: 0 } };

  const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 36), THREE.MathUtils.degToRad(222));
  const sky = new Sky();
  sky.scale.setScalar(4000);
  const su = sky.material.uniforms;
  su.turbidity.value = 4.5; su.rayleigh.value = 1.25; su.mieCoefficient.value = 0.0035; su.mieDirectionalG.value = 0.82;
  su.sunPosition.value.copy(sunDir);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.add(sky);
  scene.environment = pmrem.fromScene(envScene).texture;
  scene.add(sky);
  scene.fog = new THREE.FogExp2(0x9DB6CA, 0.00034);

  const sun = new THREE.DirectionalLight(0xFFF2DE, 3.4);
  if (SHADOWS) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 10; sun.shadow.camera.far = 1400;
    sun.shadow.bias = -0.00035; sun.shadow.normalBias = 0.5;
  }
  scene.add(sun, sun.target, new THREE.HemisphereLight(0xCFE3F5, 0x4A4232, 0.35));
  if (SHADOWS && TIER > 1) sun.shadow.mapSize.set(4096, 4096);

  /* ================= Photo textures (CC0, Poly Haven) ================= */
  const NORMALS = TIER > 0, ANISO = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const TEX = {}, TL = new THREE.TextureLoader();
  const flatTex = (r, g, b) => { const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1); t.needsUpdate = true; return t; };
  const texNames = ['grass_d', 'rock_d', 'forest_d', 'sand_d', 'road_d', 'field_d', 'plaster_d', 'brick_d', 'roof_d', 'roofg_d', 'door_d', 'conc_d', 'rust_d', 'corr_d', 'bark_d']
    .concat(NORMALS ? ['grass_n', 'rock_n', 'sand_n', 'road_n', 'plaster_n', 'brick_n', 'roof_n', 'roofg_n', 'conc_n', 'rust_n', 'corr_n', 'bark_n'] : []);
  let got = 0;
  await Promise.all(texNames.map(n => new Promise(res => TL.load(`assets/tex/${n}.jpg`, res, undefined, () => res(null))).then(t => {
    if (!t) t = n.endsWith('_n') ? flatTex(128, 128, 255) : flatTex(190, 190, 190);
    t.colorSpace = n.endsWith('_d') ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = ANISO; t.needsUpdate = true;
    TEX[n] = t;
    step(0.06 + 0.08 * (++got / texNames.length), 'Loading textures…');
  })));
  const FLATN = flatTex(128, 128, 255);
  const nrm = n => (NORMALS ? TEX[n] : null);
  await step(0.14, 'Generating island…');

  /* ================= Terrain ================= */
  const SIZE = 1000, SEG = [150, 210, 256][TIER], W1 = SEG + 1, CELL = SIZE / SEG;
  const tg = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  tg.rotateX(-Math.PI / 2);
  const P = tg.attributes.position, NV = P.count, mask = new Float32Array(NV * 4);
  for (let i = 0; i < NV; i++) {
    const x = P.getX(i), z = P.getZ(i), h = heightAt(x, z);
    P.setY(i, h);
    if (h < 2.5) continue;
    mask[i * 4] = 1 - ss(roadDist(x + wig(x, z), z), 3.2, 5.8);
    mask[i * 4 + 3] = ss(fbm(x * 0.011 + 31, z * 0.011 - 17, 3), 0.47, 0.6);
    let pd = 0;
    for (const k in PADS) { const p = PADS[k]; pd = Math.max(pd, 1 - ss(Math.hypot(x - p.x, z - p.z), p.r * 0.7, p.r)); }
    mask[i * 4 + 1] = pd * 0.9;
    let fd = 0;
    for (const f of FIELDS) {
      const dx = x - f.x, dz = z - f.z, lx = Math.abs(dx * f.c + dz * f.s), lz = Math.abs(-dx * f.s + dz * f.c);
      fd = Math.max(fd, (1 - ss(lx, f.w / 2 - 4, f.w / 2)) * (1 - ss(lz, f.d / 2 - 4, f.d / 2)));
    }
    mask[i * 4 + 2] = fd;
  }
  tg.setAttribute('mask', new THREE.BufferAttribute(mask, 4));
  tg.computeVertexNormals();
  const hGrid = (x, z) => {
    const fx = (x + SIZE / 2) / CELL, fz = (z + SIZE / 2) / CELL;
    const ix = Math.max(0, Math.min(SEG - 1, Math.floor(fx))), iz = Math.max(0, Math.min(SEG - 1, Math.floor(fz)));
    const u = clamp01(fx - ix), v = clamp01(fz - iz);
    const a = P.getY(iz * W1 + ix), b = P.getY(iz * W1 + ix + 1), c = P.getY((iz + 1) * W1 + ix), d = P.getY((iz + 1) * W1 + ix + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  const slopeAt = (x, z) => Math.max(Math.abs(hGrid(x + 2, z) - hGrid(x - 2, z)), Math.abs(hGrid(x, z + 2) - hGrid(x, z - 2))) / 4;

  const NOISE = `
    float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
    float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y); }
    float fbm4(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++){ s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s / 0.9375; }`;
  const terrainMat = new THREE.MeshStandardMaterial({ roughness: 0.94, metalness: 0 });
  terrainMat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, {
      uTime: U.uTime, tG: { value: TEX.grass_d }, tF: { value: TEX.forest_d }, tR: { value: TEX.rock_d }, tS: { value: TEX.sand_d }, tD: { value: TEX.road_d }, tC: { value: TEX.field_d },
      nG: { value: TEX.grass_n || FLATN }, nR: { value: TEX.rock_n || FLATN }, nS: { value: TEX.sand_n || FLATN }, nD: { value: TEX.road_n || FLATN },
    });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 mask; varying vec4 vMask; varying vec3 vWP; varying vec3 vWN;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvMask = mask; vWP = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = (NORMALS ? '#define T_NORMALS\n' : '') + sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; uniform sampler2D tG, tF, tR, tS, tD, tC, nG, nR, nS, nD; varying vec4 vMask; varying vec3 vWP; varying vec3 vWN;\n' + NOISE)
      .replace('#include <color_fragment>', `
        vec3 Nw = normalize(vWN); float slope = 1.0 - Nw.y; float h = vWP.y; vec2 p = vWP.xz; vec2 uvA = vec2(p.x, -p.y);
        float n1 = fbm4(p * 0.03), n2 = vnoise(p * 0.35);
        vec3 grassC = mix(texture2D(tG, uvA / 5.0).rgb, texture2D(tG, uvA / 19.0 + 0.37).rgb, 0.45);
        grassC *= vec3(0.7, 0.98, 0.52) * mix(vec3(1.0), vec3(1.22, 1.04, 0.8), smoothstep(0.55, 0.82, n1) * 0.7) * (0.86 + 0.28 * n2);
        vec3 bw = pow(abs(Nw), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
        vec3 rockC = texture2D(tR, vec2(vWP.z, vWP.y) / 10.0).rgb * bw.x + texture2D(tR, uvA / 10.0).rgb * bw.y + texture2D(tR, vec2(vWP.x, vWP.y) / 10.0).rgb * bw.z;
        vec3 forestC = texture2D(tF, uvA / 6.0).rgb, sandC = texture2D(tS, uvA / 5.0).rgb, roadC = texture2D(tD, uvA / 4.0).rgb, fieldC = texture2D(tC, uvA / 6.0).rgb;
        float wRock = smoothstep(0.24, 0.4, slope + (n2 - 0.5) * 0.12);
        float wSand = 1.0 - smoothstep(2.0, 3.8, h + (n2 - 0.5) * 1.4);
        float wRoad = max(vMask.r, vMask.g * 0.92);
        vec3 c = mix(grassC, forestC * vec3(0.9, 0.95, 0.8), vMask.a * 0.55);
        c = mix(c, fieldC, vMask.b * (1.0 - vMask.r));
        c = mix(c, rockC, wRock);
        c = mix(c, rockC * 1.08, smoothstep(64.0, 88.0, h + n1 * 10.0) * 0.6);
        c = mix(c, sandC, wSand);
        c = mix(c, roadC, wRoad);
        c = mix(c, vec3(0.03, 0.12, 0.12), 1.0 - smoothstep(-12.0, -0.2, h));
        float wv = sin(uTime * 1.2 + p.x * 0.04 + p.y * 0.03) * 0.22;
        float foam = (1.0 - smoothstep(0.0, 0.75, abs(h - 0.5 - wv))) * smoothstep(0.32, 0.62, vnoise(p * 0.8 + uTime * 0.25));
        c = mix(c, vec3(0.86), foam * 0.85);
        c *= 1.0 - 0.33 * smoothstep(0.5, 0.72, fbm4(p * 0.004 + vec2(uTime * 0.01, uTime * 0.004)));
        diffuseColor.rgb = c;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        #ifdef T_NORMALS
          vec3 nm = texture2D(nG, uvA / 5.0).xyz * 2.0 - 1.0;
          nm = mix(nm, texture2D(nR, uvA / 10.0).xyz * 2.0 - 1.0, wRock);
          nm = mix(nm, texture2D(nS, uvA / 5.0).xyz * 2.0 - 1.0, wSand);
          nm = mix(nm, texture2D(nD, uvA / 4.0).xyz * 2.0 - 1.0, wRoad);
          nm = normalize(nm);
          vec3 Tw = normalize(vec3(1.0, 0.0, 0.0) - Nw * Nw.x), Bw = cross(Nw, Tw);
          normal = normalize((viewMatrix * vec4(normalize(Tw * nm.x + Bw * nm.y + Nw * nm.z), 0.0)).xyz);
        #endif`);
  };
  const terrain = new THREE.Mesh(tg, terrainMat);
  terrain.receiveShadow = SHADOWS;
  scene.add(terrain);

  /* ================= Ocean ================= */
  function waterNormals(n) {
    const hgt = new Float32Array(n * n);
    const waves = Array.from({ length: 16 }, () => { let kx = Math.round((rnd() * 2 - 1) * 10), ky = Math.round((rnd() * 2 - 1) * 10); if (!kx && !ky) kx = 1; return { kx, ky, a: 0.5 + rnd(), ph: rnd() * 6.283 }; });
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let s = 0; for (const w of waves) s += (w.a / Math.hypot(w.kx, w.ky)) * Math.sin(((w.kx * x + w.ky * y) / n) * 6.283 + w.ph); hgt[y * n + x] = s; }
    const d = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      let nx = (hgt[y * n + ((x - 1 + n) % n)] - hgt[y * n + ((x + 1) % n)]) * 1.6, ny = (hgt[((y - 1 + n) % n) * n + x] - hgt[((y + 1) % n) * n + x]) * 1.6, nz = 1;
      const l = Math.hypot(nx, ny, nz), o = (y * n + x) * 4;
      d[o] = (nx / l * 0.5 + 0.5) * 255; d[o + 1] = (ny / l * 0.5 + 0.5) * 255; d[o + 2] = (nz / l * 0.5 + 0.5) * 255; d[o + 3] = 255;
    }
    const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
    return t;
  }
  const wn = waterNormals(256), wn2 = wn.clone();
  wn.repeat.set(300, 300); wn2.repeat.set(110, 110); wn2.needsUpdate = true;
  const water = new THREE.Mesh(new THREE.PlaneGeometry(14000, 14000), new THREE.MeshPhysicalMaterial({
    color: 0x0A3A4E, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.84,
    normalMap: wn, normalScale: new THREE.Vector2(0.5, 0.5), clearcoat: 1, clearcoatRoughness: 0.06,
    clearcoatNormalMap: wn2, clearcoatNormalScale: new THREE.Vector2(0.35, 0.35),
  }));
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.5;
  water.receiveShadow = SHADOWS;
  scene.add(water);
  const floorM = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.03, 0.12, 0.12) });
  const oceanFloor = new THREE.Mesh(new THREE.PlaneGeometry(14000, 14000), floorM);
  oceanFloor.rotation.x = -Math.PI / 2; oceanFloor.position.y = -19;
  scene.add(oceanFloor);
  await step(0.3, 'Painting the map…');

  /* ================= Generated textures (no downloads) ================= */
  const canvasTex = (w, h, draw, { repeat, srgb = true } = {}) => {
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(cv);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
    return t;
  };
  const crateTex = canvasTex(64, 64, g => {
    g.fillStyle = '#6d5236'; g.fillRect(0, 0, 64, 64); g.fillStyle = 'rgba(0,0,0,.3)'; for (let y = 0; y < 64; y += 8) g.fillRect(0, y, 64, 1);
    g.fillStyle = '#2b5fc2'; g.fillRect(0, 24, 64, 14); g.fillStyle = '#d63a2a'; g.fillRect(25, 0, 14, 64);
    g.strokeStyle = '#2a2018'; g.lineWidth = 5; g.strokeRect(2, 2, 60, 60);
  });
  const canopyTex = canvasTex(128, 32, g => { for (let i = 0; i < 8; i++) { g.fillStyle = ['#d8452f', '#f2efe8', '#3d6fb0', '#f2efe8'][i % 4]; g.fillRect(i * 16, 0, 16, 32); } });
  const helipadTex = canvasTex(128, 128, g => {
    g.clearRect(0, 0, 128, 128); g.strokeStyle = 'rgba(240,240,230,.9)'; g.lineWidth = 6; g.beginPath(); g.arc(64, 64, 56, 0, 6.283); g.stroke();
    g.fillStyle = 'rgba(240,240,230,.9)'; g.fillRect(40, 34, 12, 60); g.fillRect(76, 34, 12, 60); g.fillRect(40, 58, 48, 12);
  });
  const puffTex = canvasTex(64, 64, g => {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  }, { srgb: false });
  const cloudTexs = [0, 1, 2].map(() => canvasTex(256, 256, g => {
    for (let i = 0; i < 70; i++) {
      const a = rnd() * 6.283, rr = Math.sqrt(rnd()), x = 128 + Math.cos(a) * rr * 92, y = 140 + Math.sin(a) * rr * 34 - rnd() * 40 * (1 - rr), r = 18 + rnd() * 34 * (1.2 - rr);
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(255,255,255,.95)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill();
    }
    g.globalCompositeOperation = 'source-atop';
    const sh = g.createLinearGradient(0, 80, 0, 190); sh.addColorStop(0, 'rgba(255,255,255,0)'); sh.addColorStop(1, 'rgba(120,135,160,.55)');
    g.fillStyle = sh; g.fillRect(0, 0, 256, 256);
  }));

  /* ================= Material + instancing helpers ================= */
  const Mat = o => new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, ...o });
  const tiled = (mat, tile) => {
    mat.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
        vec3 isc = vec3(1.0);
        #ifdef USE_INSTANCING
          isc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        #endif
        vec3 an = abs(normal), lp = position * isc;
        vec2 tuv = an.x > 0.5 ? vec2(lp.z, lp.y) : (an.z > 0.5 ? vec2(lp.x, lp.y) : vec2(lp.x, lp.z));
        tuv = vec2(tuv.x, tuv.y + isc.y * 0.5) / ${tile.toFixed(2)};
        #ifdef USE_MAP
          vMapUv = tuv;
        #endif
        #ifdef USE_NORMALMAP
          vNormalMapUv = tuv;
        #endif`);
    };
    mat.customProgramCacheKey = () => 'tiled' + tile;
    return mat;
  };
  const windy = (mat, amp, grass) => {
    mat.onBeforeCompile = sh => {
      sh.uniforms.uTime = U.uTime;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', `#include <begin_vertex>
        vec2 ip = vec2(0.0);
        #ifdef USE_INSTANCING
          ip = instanceMatrix[3].xz;
        #endif
        float sw = (sin(uTime * ${grass ? '2.2' : '1.1'} + ip.x * 0.08 + ip.y * 0.06) + 0.45 * sin(uTime * 3.7 + ip.x * 0.21)) * ${amp.toFixed(3)};
        float hk = ${grass ? 'position.y * position.y' : 'max(0.0, transformed.y - 2.0)'};
        transformed.x += sw * hk; transformed.z += sw * 0.6 * hk;`);
    };
    mat.customProgramCacheKey = () => 'wind' + amp + grass;
    return mat;
  };
  const dummy = new THREE.Object3D();
  function inst(geo, mat, list, { color = true, cast = true, recv = true } = {}) {
    if (!list.length) return null;
    const m = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((it, i) => {
      dummy.position.set(it.x, it.y, it.z); dummy.rotation.set(it.rx || 0, it.ry || 0, it.rz || 0);
      if (typeof it.s === 'number') dummy.scale.setScalar(it.s); else if (it.s) dummy.scale.set(it.s[0], it.s[1], it.s[2]); else dummy.scale.set(1, 1, 1);
      dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix);
      if (color) m.setColorAt(i, col.set(it.c ?? 0xffffff));
    });
    m.castShadow = cast && SHADOWS; m.receiveShadow = recv && SHADOWS;
    scene.add(m);
    return m;
  }
  function prefab(parts, places) {
    for (const pt of parts) {
      const list = [];
      for (const pl of places) for (const o of pt.offs || [[0, 0, 0]]) {
        const c = Math.cos(pl.ry || 0), s = Math.sin(pl.ry || 0);
        list.push({ x: pl.x + o[0] * c + o[2] * s, y: pl.y + o[1], z: pl.z - o[0] * s + o[2] * c, ry: (pl.ry || 0) + (o[3] || 0), rx: o[4] || 0, rz: o[5] || 0, s: pt.s, c: pt.tint ? pl.c : pt.c });
      }
      inst(pt.g, pt.m, list, { cast: pt.cast !== false });
    }
  }
  function merge(parts) {
    const geos = parts.map(p => (p.g.index ? p.g.toNonIndexed() : p.g));
    const total = geos.reduce((n, g) => n + g.attributes.position.count, 0);
    const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), cl = new Float32Array(total * 3), uv = new Float32Array(total * 2);
    let o = 0;
    geos.forEach((g, gi) => {
      const p = parts[gi], pa = g.attributes.position, n = pa.count;
      pos.set(pa.array, o * 3); nor.set(g.attributes.normal.array, o * 3);
      if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
      for (let i = 0; i < n; i++) { const ao = p.ao ? p.ao(pa.getY(i)) : 1; cl.set([p.c[0] * ao, p.c[1] * ao, p.c[2] * ao], (o + i) * 3); }
      o += n;
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(cl, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.computeBoundingSphere();
    return geo;
  }
  const jitter = (geo, amt, ySquash = 1) => {
    const pp = geo.attributes.position;
    for (let i = 0; i < pp.count; i++) { const x = pp.getX(i), y = pp.getY(i), z = pp.getZ(i), f = 1 + (phash(x, y, z) - 0.5) * amt; pp.setXYZ(i, x * f, y * f * ySquash, z * f); }
    geo.computeVertexNormals();
    return geo;
  };
  await step(0.42, 'Growing forests…');

  /* ================= Vegetation ================= */
  const needleTex = canvasTex(256, 128, g => {
    const G = ['#1b3216', '#234019', '#2d4d1f', '#375a26', '#152a12', '#41632b'];
    const twig = (x0, y0, x1, y1, n, len) => {
      g.strokeStyle = '#3a2a1c'; g.lineWidth = 2.2; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
      const base = Math.atan2(y1 - y0, x1 - x0);
      for (let i = 0; i < n; i++) {
        const t = rnd(), x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t, L = len * (1 - t * 0.5) * (0.6 + rnd() * 0.6);
        const a = base + (rnd() < 0.5 ? -1 : 1) * (0.55 + rnd() * 0.8);
        g.strokeStyle = G[(rnd() * G.length) | 0]; g.lineWidth = 1.1 + rnd() * 1.6;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L); g.stroke();
      }
    };
    g.fillStyle = '#20391a';
    g.beginPath(); g.moveTo(2, 64);
    for (let x = 0; x <= 252; x += 6) g.lineTo(x, 64 - (40 * (1 - x / 290)) * (0.75 + rnd() * 0.25));
    for (let x = 252; x >= 0; x -= 6) g.lineTo(x, 64 + (40 * (1 - x / 290)) * (0.75 + rnd() * 0.25));
    g.closePath(); g.fill();
    twig(4, 64, 250, 62, 900, 34);
    for (let k = 0; k < 7; k++) { const x = 24 + k * 30, dy = (k % 2 ? 1 : -1) * (22 + rnd() * 14); twig(x, 63, x + 44, 63 + dy, 200, 18); }
  });
  const leafTex = canvasTex(256, 256, g => {
    for (let i = 0; i < 520; i++) {
      const a = rnd() * 6.283, r = Math.sqrt(rnd()) * 110, x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r * 0.92;
      const sz = 6 + rnd() * 8, l = 0.7 + rnd() * 0.55 - r / 420;
      g.save(); g.translate(x, y); g.rotate(rnd() * 6.283);
      g.fillStyle = `rgb(${(52 * l) | 0},${(86 * l) | 0},${(30 * l) | 0})`;
      g.beginPath(); g.ellipse(0, 0, sz, sz * 0.46, 0, 0, 6.283); g.fill();
      g.strokeStyle = `rgba(20,35,10,.35)`; g.lineWidth = 0.8; g.beginPath(); g.moveTo(-sz, 0); g.lineTo(sz, 0); g.stroke();
      g.restore();
    }
  });
  const cardShade = (geo, cy, up) => {
    const P2 = geo.attributes.position, N2 = geo.attributes.normal, C2 = geo.attributes.color, n = new THREE.Vector3();
    for (let i = 0; i < P2.count; i++) {
      const x = P2.getX(i), y = P2.getY(i), z = P2.getZ(i), r = Math.hypot(x, z);
      n.set(x, (y - cy) * up + 1.1, z).normalize(); N2.setXYZ(i, n.x, n.y, n.z);
      const ao = (0.5 + 0.5 * clamp01((y - cy + 6) / 12)) * (0.6 + 0.4 * clamp01(r / 3.5));
      C2.setXYZ(i, ao, ao, ao);
    }
    return geo;
  };
  const coniferGeo = (tiers, per, cross) => {
    const parts = [];
    for (let k = 0; k < tiers; k++) {
      const y = 3 + k * (10.5 / tiers), Lc = 4.8 * (1 - k / (tiers + 1)) + 0.7, n = Math.max(3, per - (k > tiers * 0.7 ? 2 : 0));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.283 + k * 0.9 + (phash(k, i, 3) - 0.5) * 0.6;
        for (let r = 0; r < (cross ? 2 : 1); r++) {
          const g = new THREE.PlaneGeometry(Lc, Lc * 0.55).translate(Lc / 2 - 0.15, 0, 0);
          if (r === 0) g.rotateX(-Math.PI / 2);
          g.rotateZ(-0.32).rotateY(a).translate(0, y, 0);
          parts.push({ g, c: [1, 1, 1] });
        }
      }
    }
    return cardShade(merge(parts), 8, 0);
  };
  const broadGeo = (() => {
    const parts = [];
    for (let i = 0; i < 28; i++) {
      const g = new THREE.PlaneGeometry(3.4, 3.4).rotateX((phash(i, 1, 2) - 0.5) * 3).rotateY(phash(i, 2, 3) * 6.283).rotateZ((phash(i, 3, 4) - 0.5) * 1.2);
      const a = phash(i, 4, 5) * 6.283, rr = Math.sqrt(phash(i, 5, 6)) * 2.7;
      parts.push({ g: g.translate(Math.cos(a) * rr, 7.4 + (phash(i, 6, 7) - 0.5) * 3.8, Math.sin(a) * rr), c: [1, 1, 1] });
    }
    return cardShade(merge(parts), 7.4, 1.3);
  })();
  const bushGeo = (() => {
    const parts = [];
    for (let i = 0; i < 7; i++) {
      const g = new THREE.PlaneGeometry(1.9, 1.9).rotateX((phash(i, 9, 1) - 0.5) * 2.4).rotateY(phash(i, 8, 2) * 6.283);
      parts.push({ g: g.translate((phash(i, 7, 3) - 0.5) * 1.2, 0.9 + (phash(i, 6, 4) - 0.5) * 0.6, (phash(i, 5, 5) - 0.5) * 1.2), c: [1, 1, 1] });
    }
    return cardShade(merge(parts), 0.9, 1.3);
  })();
  const aa = !!renderer.getContextAttributes().antialias;
  const needleM = windy(new THREE.MeshStandardMaterial({ map: needleTex, alphaTest: 0.32, side: THREE.DoubleSide, vertexColors: true, roughness: 0.88, alphaToCoverage: aa }), 0.007, false);
  const broadM = windy(new THREE.MeshStandardMaterial({ map: leafTex, alphaTest: 0.4, side: THREE.DoubleSide, vertexColors: true, roughness: 0.82, alphaToCoverage: aa }), 0.012, false);
  const depthFor = map => new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.32 });
  const barkMap = TEX.bark_d.clone(); barkMap.repeat.set(1, 5); barkMap.needsUpdate = true;
  let barkN = null; if (NORMALS) { barkN = TEX.bark_n.clone(); barkN.repeat.set(1, 5); barkN.needsUpdate = true; }
  const barkM = Mat({ map: barkMap, normalMap: barkN, roughness: 0.95 });
  const pines = [], leafy = [], TREE_N = [1400, 2500, 3400][TIER];
  for (let k = 0; pines.length + leafy.length < TREE_N && k < TREE_N * 30; k++) {
    const x = (rnd() * 2 - 1) * R, z = (rnd() * 2 - 1) * R, h = hGrid(x, z);
    if (h < 4.5 || h > 80) continue;
    if (fbm(x * 0.011 + 31, z * 0.011 - 17, 3) < 0.5 && rnd() > 0.05) continue;
    if (nearPad(x, z, 8) || roadDist(x + wig(x, z), z) < 8 || inField(x, z, 4) || nearShot(x, z, 24) || slopeAt(x, z) > 0.75) continue;
    const sc = 0.75 + rnd() * 0.7, isLeafy = h < 35 ? rnd() < 0.42 : rnd() < 0.1;
    (isLeafy ? leafy : pines).push({ x, y: h - 0.4, z, ry: rnd() * 6.28, s: [sc, sc * (0.85 + rnd() * 0.35), sc],
      c: isLeafy ? pick([0xffffff, 0xF2F6D8, 0xFBEBC0, 0xDDEED8]) : pick([0xffffff, 0xE2ECD6, 0xCCDAC4, 0xEDE6D0]) });
  }
  const mPine = inst(coniferGeo(TIER ? 9 : 6, TIER ? 6 : 5, TIER > 0), needleM, pines);
  if (mPine) mPine.customDepthMaterial = depthFor(needleTex);
  inst(new THREE.CylinderGeometry(0.18, 0.42, 14, 7).translate(0, 7, 0), barkM, pines.map(t => ({ ...t, c: 0xffffff })));
  // solid inner cores keep forests full at long range, where alpha-tested cards thin out
  inst(new THREE.ConeGeometry(2.5, 10.8, 9).translate(0, 8.6, 0), Mat({ color: 0x1B2D16, roughness: 1 }), pines.map(t => ({ ...t, s: [t.s[0] * 0.92, t.s[1], t.s[2] * 0.92] })), { color: false });
  inst(new THREE.IcosahedronGeometry(2.5, 1).scale(1, 0.85, 1).translate(0, 7.3, 0), Mat({ color: 0x2A3C1A, roughness: 1 }), leafy, { color: false });
  const mBroad = inst(broadGeo, broadM, leafy);
  if (mBroad) mBroad.customDepthMaterial = depthFor(leafTex);
  inst(new THREE.CylinderGeometry(0.22, 0.5, 7.5, 7).translate(0, 3.6, 0), barkM, leafy.map(t => ({ ...t, c: 0xffffff })));

  const rocks = [], bushes = [];
  for (let k = 0; k < 9000 && (rocks.length < 320 || bushes.length < 700); k++) {
    const x = (rnd() * 2 - 1) * R, z = (rnd() * 2 - 1) * R, h = hGrid(x, z);
    if (h < 3 || nearPad(x, z, 2) || nearShot(x, z, 26)) continue;
    const sl = slopeAt(x, z);
    if (sl > 0.35 || rnd() < 0.25) { if (rocks.length < 320) rocks.push({ x, y: h - 0.5, z, ry: rnd() * 6.28, rx: (rnd() - 0.5) * 0.6, s: [1.2 + rnd() * 3.5, 0.8 + rnd() * 2.2, 1.2 + rnd() * 3], c: pick([0xffffff, 0xE4E0D8, 0xCFCBC2]) }); }
    else if (bushes.length < 700 && roadDist(x, z) > 6 && !inField(x, z)) bushes.push({ x, y: h - 0.1, z, ry: rnd() * 6.28, s: [1 + rnd() * 1.2, 0.8 + rnd() * 0.8, 1 + rnd() * 1.2], c: pick([0xffffff, 0xE8F0D0, 0xD8E4C0, 0xF4E8C8]) });
  }
  inst(jitter(new THREE.DodecahedronGeometry(1, 1), 0.35), Mat({ map: TEX.rock_d, normalMap: nrm('rock_n'), roughness: 0.95 }), rocks);
  inst(bushGeo, broadM, bushes, { cast: false });

  // Wind-blown grass clumps around every ground-level shot
  const bladeGeo = (() => {
    const parts = [];
    for (let i = 0; i < 3; i++) {
      const g = new THREE.PlaneGeometry(0.13, 1, 1, 3).translate(0, 0.5, 0), pp = g.attributes.position;
      for (let k = 0; k < pp.count; k++) pp.setX(k, pp.getX(k) * (1 - pp.getY(k) * 0.92));
      g.rotateY(i * 2.1).translate(Math.cos(i * 2.1) * 0.08, 0, Math.sin(i * 2.1) * 0.08);
      parts.push({ g, c: [1, 1, 1], ao: y => y });
    }
    const geo = merge(parts), cl = geo.attributes.color, nr = geo.attributes.normal;
    for (let k = 0; k < cl.count; k++) {
      const y = cl.getX(k);
      cl.setXYZ(k, 0.1 + y * 0.24, 0.13 + y * 0.28, 0.04 + y * 0.09);
      nr.setXYZ(k, 0, 1, 0);
    }
    return geo;
  })();
  const grassMat = windy(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 0.12, true);
  const GRASS_N = [3500, 12000, 26000][TIER], grassMeshes = [];
  [SHOTS[1], SHOTS[2], SHOTS[5], SHOTS[6]].forEach(sh => {
    const cx = lerp(sh.p.x, sh.t.x, 0.42), cz = lerp(sh.p.z, sh.t.z, 0.42), list = [];
    for (let k = 0; list.length < GRASS_N && k < GRASS_N * 4; k++) {
      const a = rnd() * 6.283, rr = Math.sqrt(rnd()) * 62, x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr, h = hGrid(x, z);
      if (h < 3.4 || slopeAt(x, z) > 0.5 || roadDist(x + wig(x, z), z) < 4.6 || nearShot(x, z, 7)) continue;
      if (Object.values(PADS).some(p => Math.hypot(x - p.x, z - p.z) < p.r * 0.72)) continue;
      list.push({ x, y: h - 0.05, z, ry: rnd() * 6.28, s: [0.9 + rnd() * 0.6, 0.35 + rnd() * 0.5, 0.9 + rnd() * 0.6], c: pick([0xffffff, 0xF0F4D8, 0xDDE8C0, 0xF4E4B4]) });
    }
    const m = inst(bladeGeo, grassMat, list, { cast: false });
    if (m) grassMeshes.push(m);
  });
  await step(0.56, 'Building the town…');

  /* ================= Structures: real homes, apartments, base, port, farms ================= */
  const box = new THREE.BoxGeometry(1, 1, 1);
  const prismGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 3).rotateZ(-Math.PI / 2).rotateX(-Math.PI / 2).translate(0, 0.25, 0);
  const arcGeo = new THREE.CylinderGeometry(1, 1, 1, 24, 1, false, 0, Math.PI).rotateZ(Math.PI / 2);
  const metalM = Mat({ roughness: 0.45, metalness: 0.55 }), woodM = Mat({ color: 0x6B5642, roughness: 0.95 });
  const texM = (d, n, tile, o = {}) => tiled(Mat({ map: TEX[d], normalMap: nrm(n), roughness: 0.9, ...o }), tile);
  const rustArc = TEX.rust_d.clone(); rustArc.repeat.set(14, 3); rustArc.needsUpdate = true;
  const MT = {
    plaster: texM('plaster_d', 'plaster_n', 2.6), brick: texM('brick_d', 'brick_n', 1.6), conc: texM('conc_d', 'conc_n', 3),
    roof: texM('roof_d', 'roof_n', 2.2, { roughness: 0.75 }), roofg: texM('roofg_d', 'roofg_n', 2.2, { roughness: 0.75 }),
    rust: texM('rust_d', 'rust_n', 2.4, { roughness: 0.62, metalness: 0.3 }), corr: texM('corr_d', 'corr_n', 2.4, { roughness: 0.5, metalness: 0.4 }),
    plinth: texM('conc_d', 'conc_n', 2.2, { color: 0x8E8A82 }), flat: texM('conc_d', 'conc_n', 3, { color: 0x77736C }),
    door: Mat({ map: TEX.door_d, roughness: 0.8 }), frame: Mat({ color: 0xEDE9E1, roughness: 0.55 }), dark: Mat({ color: 0x3A3D40, roughness: 0.6, metalness: 0.3 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x141C22, roughness: 0.04, metalness: 0.2, envMapIntensity: 1.7, clearcoat: 1, clearcoatRoughness: 0.03 }),
    arc: Mat({ map: rustArc, roughness: 0.6, metalness: 0.3 }),
  };
  const PL = {}, _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
  const add = (key, m, c = 0xffffff) => (PL[key] = PL[key] || []).push({ m, c });
  const mat4 = (x, y, z, ry) => new THREE.Matrix4().compose(_v.set(x, y, z), _q.setFromEuler(_e.set(0, ry, 0)), _s.set(1, 1, 1));
  const loc = (H, x, y, z, sx, sy, sz, rx = 0, ry = 0) => new THREE.Matrix4().compose(_v.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, 0)), _s.set(sx, sy, sz)).premultiply(H);
  const WALL_TINT = [0xffffff, 0xF4E8D4, 0xE7D8C0, 0xEFE2C8, 0xD9D2C6, 0xCBD5DA, 0xEACBAA, 0xDCE2D0];
  const baseY = (x, z, w, d) => Math.min(hGrid(x - w / 2, z - d / 2), hGrid(x + w / 2, z - d / 2), hGrid(x - w / 2, z + d / 2), hGrid(x + w / 2, z + d / 2), hGrid(x, z));

  function home(x, z, w, d, floors, ry, o = {}) {
    const wall = o.wall || 'plaster', tint = o.tint ?? (wall === 'plaster' ? pick(WALL_TINT) : 0xffffff), onShip = o.y0 !== undefined;
    const y0 = onShip ? o.y0 : baseY(x, z, w + 1, d + 1), H0 = onShip ? 0 : 0.45, H = floors * 3, top = H0 + H, HM = mat4(x, y0, z, ry);
    if (!onShip) add('plinth', loc(HM, 0, H0 - 1.3, 0, w + 0.24, 2.6, d + 0.24));
    add(wall, loc(HM, 0, H0 + H / 2, 0, w, H, d), tint);
    const win = (lx, ly, lz, r) => {
      const ox = Math.sin(r), oz = Math.cos(r), ww = o.small ? 1.6 : 1.14, wh = o.small ? 0.7 : 1.42;
      add('frame', loc(HM, lx + ox * 0.04, ly, lz + oz * 0.04, ww + 0.2, wh + 0.2, 0.08, 0, r));
      add('glass', loc(HM, lx + ox * 0.085, ly, lz + oz * 0.085, ww, wh, 0.02, 0, r));
      add('frame', loc(HM, lx + ox * 0.1, ly, lz + oz * 0.1, 0.06, wh, 0.03, 0, r));
      if (!o.small) add('frame', loc(HM, lx + ox * 0.1, ly + 0.24, lz + oz * 0.1, ww, 0.06, 0.03, 0, r));
      add('sill', loc(HM, lx + ox * 0.13, ly - wh / 2 - 0.12, lz + oz * 0.13, ww + 0.36, 0.07, 0.26, 0, r));
    };
    const door = (lx, lz, r) => {
      const ox = Math.sin(r), oz = Math.cos(r);
      add('frame', loc(HM, lx + ox * 0.03, H0 + 1.18, lz + oz * 0.03, 1.34, 2.42, 0.06, 0, r));
      add('door', loc(HM, lx + ox * 0.06, H0 + 1.1, lz + oz * 0.06, 1.1, 2.2, 0.06, 0, r));
      add('plinth', loc(HM, lx + ox * 0.62, H0 - 0.2, lz + oz * 0.62, 1.9, 0.4, 1.1, 0, r));
    };
    const facade = (len, side) => {
      const r = [0, Math.PI, Math.PI / 2, -Math.PI / 2][side], n = Math.max(1, Math.floor((len - 1.2) / (o.small ? 3.4 : 2.7)));
      for (let f = 0; f < floors; f++) for (let i = 0; i < n; i++) {
        const u = -len / 2 + (len / n) * (i + 0.5);
        const lx = side === 2 ? w / 2 : side === 3 ? -w / 2 : u, lz = side === 0 ? d / 2 : side === 1 ? -d / 2 : u;
        if (side === 0 && f === 0 && i === (n >> 1) && !o.noDoor) door(lx, lz, r);
        else win(lx, H0 + f * 3 + (o.small ? 2.1 : 1.65), lz, r);
      }
    };
    facade(w, 0); facade(w, 1); facade(d, 2); facade(d, 3);
    if (o.flat) {
      add('flat', loc(HM, 0, top + 0.15, 0, w + 0.3, 0.3, d + 0.3));
      for (const [px, pz, sx, sz] of [[0, d / 2 + 0.05, w + 0.3, 0.2], [0, -d / 2 - 0.05, w + 0.3, 0.2], [w / 2 + 0.05, 0, 0.2, d + 0.3], [-w / 2 - 0.05, 0, 0.2, d + 0.3]]) add('flat', loc(HM, px, top + 0.55, pz, sx, 0.6, sz));
      if (!o.small) { add('dark', loc(HM, w * 0.2, top + 0.85, d * 0.1, 1.8, 1.1, 1.3)); add('dark', loc(HM, -w * 0.25, top + 0.7, -d * 0.2, 1.2, 0.8, 1.2)); }
    } else {
      const pitch = 0.58, rise = (d / 2) * Math.tan(pitch), over = 0.55, half = d / 2 + over, slab = half / Math.cos(pitch), roof = o.roof || pick(['roof', 'roof', 'roofg']);
      add(wall + 'G', loc(HM, 0, top, 0, w, rise / 0.75, d / 0.866), tint);
      for (const sd of [1, -1]) {
        add(roof, loc(HM, 0, top + rise - (half / 2) * Math.tan(pitch) + 0.09, sd * half / 2, w + 0.9, 0.16, slab, sd * pitch));
        add('dark', loc(HM, 0, top - over * Math.tan(pitch) - 0.02, sd * half, w + 0.9, 0.14, 0.16));
      }
      add('dark', loc(HM, 0, top + rise + 0.1, 0, w + 0.95, 0.18, 0.42));
      add('brick', loc(HM, w * 0.22, top + rise * 0.55 + 1.0, -d * 0.16, 0.85, 2.4, 0.85));
    }
  }
  function hangar(x, z, L, W, Hh, ry, tint = 0xffffff, mat = 'rust') {
    const HM = mat4(x, baseY(x, z, L, W) - 0.2, z, ry);
    add(mat, loc(HM, 0, Hh / 2, 0, L, Hh, W), tint);
    add('arc', loc(HM, 0, Hh, 0, L * 1.02, W * 0.36, (W / 2) * 1.04), tint);
    add('dark', loc(HM, L / 2 + 0.06, Hh * 0.42, 0, 0.12, Hh * 0.84, W * 0.62));
    add('plinth', loc(HM, 0, -0.6, 0, L + 0.3, 1.6, W + 0.3));
  }

  // Town: family homes on a street grid, plus brick apartment blocks
  for (let gx = -2; gx <= 2; gx++) for (let gz = -2; gz <= 2; gz++) {
    if ((gx === 0 && gz === 0) || rnd() < 0.1) continue;
    const x = T.x + gx * 21 + (rnd() - 0.5) * 3, z = T.z + gz * 19 + (rnd() - 0.5) * 3, ry = (rnd() < 0.5 ? 0 : Math.PI / 2) + (rnd() - 0.5) * 0.05;
    if ((gx === -1 && gz === -2) || (gx === 2 && gz === 1) || (gx === 1 && gz === -1)) home(x, z, 14, 11, 4 + ((rnd() * 2) | 0), ry, { wall: 'brick', flat: true });
    else home(x, z, 9 + rnd() * 3.5, 7.5 + rnd() * 2.5, rnd() < 0.35 ? 3 : 2, ry);
  }
  // Military base
  hangar(B.x - 20, B.z - 20, 36, 18, 10, 0.05); hangar(B.x - 20, B.z + 6, 36, 18, 10, 0.05); hangar(B.x + 24, B.z - 26, 28, 16, 9, Math.PI / 2, 0xD8DCD0);
  for (let i = 0; i < 5; i++) home(B.x + 6 + i * 9, B.z + 26, 7, 15, 1, Math.PI / 2 + 0.02, { wall: 'conc', flat: true, small: true });
  home(B.x + 30, B.z + 2, 14, 11, 2, 0, { wall: 'conc', flat: true });
  // Port warehouse, compounds
  hangar(Po.x + 30, Po.z - 4, 26, 16, 9, Math.PI / 2, 0xE2E6E8, 'corr');
  home(F.x - 9, F.z + 5, 11, 8, 2, 0.4); home(F.x + 11, F.z - 7, 9, 8, 1, 0.4, { wall: 'conc', flat: true, small: true });
  home(D.x + 13, D.z - 9, 9, 7.5, 2, -0.3);
  // Farms: farmhouse + barn + hay bales on each field
  const hay = [];
  FIELDS.forEach(f => {
    const cx = f.x + f.c * (f.w / 2 + 9) - f.s * (f.d / 2 - 8), cz = f.z + f.s * (f.w / 2 + 9) + f.c * (f.d / 2 - 8);
    if (!nearShot(cx, cz, 15)) { home(cx, cz, 10, 8, 2, -f.a); hangar(cx - f.s * 16, cz + f.c * 16, 14, 10, 6, -f.a + Math.PI / 2, pick([0xE05A40, 0xD06048, 0xC8B8A0])); }
    for (let i = 0; i < 6; i++) {
      const lx = (rnd() - 0.5) * f.w * 0.8, lz = (rnd() - 0.5) * f.d * 0.8, x = f.x + lx * f.c - lz * f.s, z = f.z + lx * f.s + lz * f.c;
      hay.push({ x, y: hGrid(x, z) + 0.95, z, ry: rnd() * 6.28, rz: Math.PI / 2, s: 1, c: 0xffffff });
    }
  });
  for (let i = 0; i < 6; i++) for (let t = 0; t < 80; t++) {
    const x = (rnd() * 2 - 1) * R * 0.82, z = (rnd() * 2 - 1) * R * 0.82, h = hGrid(x, z);
    if (h > 6 && h < 55 && !nearPad(x, z, 25) && !inField(x, z, 10) && !nearShot(x, z, 30) && slopeAt(x, z) < 0.25) { home(x, z, 8 + rnd() * 4, 7 + rnd() * 2, rnd() < 0.5 ? 2 : 1, rnd() * 3.14); break; }
  }
  inst(new THREE.CylinderGeometry(1.1, 1.1, 1.7, 14), Mat({ map: TEX.field_d, color: 0xE8C878, roughness: 1 }), hay);

  // Port: container yard, cargo ship and pier
  const CC = [0xB0483A, 0x3F6E9E, 0x4F7D48, 0xD07A3A, 0x8A9096, 0xC8A848, 0x8E3A34, 0x3E8088];
  const box3 = (x, y, z, ry) => loc(mat4(x, y, z, ry), 0, 0, 0, 12.2, 2.6, 2.44);
  for (let blk = 0; blk < 2; blk++) for (let row = 0; row < 5; row++) for (let ci = 0; ci < 3; ci++) {
    if (rnd() < 0.14) continue;
    const n = 1 + ((rnd() * 2.4) | 0);
    for (let k = 0; k < n; k++) add('corr', box3(Po.x - 26 + ci * 13.4, Po.h + 1.1 + k * 2.6, Po.z - 18 + blk * 26 + row * 2.9, (rnd() - 0.5) * 0.03), pick(CC));
  }
  const pdx = Po.x / Math.hypot(Po.x, Po.z), pdz = Po.z / Math.hypot(Po.x, Po.z);
  let shore = Math.hypot(Po.x, Po.z);
  while (shore < 600 && hGrid(pdx * shore, pdz * shore) > -7) shore += 4;
  const ship = { x: pdx * (shore + 30), z: pdz * (shore + 30), ry: Math.atan2(-pdx, -pdz) };
  const toShip = (lx, ly, lz) => { const c = Math.cos(ship.ry), sn = Math.sin(ship.ry); return { x: ship.x + lx * c + lz * sn, y: ly, z: ship.z - lx * sn + lz * c }; };
  {
    const hull = new THREE.Shape([[-48, -9], [32, -9], [52, 0], [32, 9], [-48, 9]].map(([a, b]) => new THREE.Vector2(a, b)));
    const g = new THREE.Group();
    const m1 = new THREE.Mesh(new THREE.ExtrudeGeometry(hull, { depth: 5, bevelEnabled: false }).rotateX(-Math.PI / 2), Mat({ color: 0x7A2E24, roughness: 0.7, metalness: 0.2 })); m1.position.y = -4.5;
    const m2 = new THREE.Mesh(new THREE.ExtrudeGeometry(hull, { depth: 3.6, bevelEnabled: false }).rotateX(-Math.PI / 2), Mat({ color: 0x2C3A46, roughness: 0.6, metalness: 0.3 })); m2.position.y = 0.5;
    const deck = new THREE.Mesh(new THREE.ExtrudeGeometry(hull, { depth: 0.2, bevelEnabled: false }).rotateX(-Math.PI / 2), Mat({ color: 0x6E7470 })); deck.position.y = 4;
    g.add(m1, m2, deck); g.position.set(ship.x, 0, ship.z); g.rotation.y = ship.ry;
    g.traverse(o => { if (o.isMesh) { o.castShadow = SHADOWS; o.receiveShadow = SHADOWS; } });
    scene.add(g);
    const st = toShip(-38, 0, 0); home(st.x, st.z, 12, 16, 4, ship.ry, { y0: 4.2, wall: 'conc', flat: true, noDoor: true, tint: 0xffffff });
    const fn = toShip(-43, 0, 0); add('plaster', loc(mat4(fn.x, 4.2 + 12 + 3.2, fn.z, ship.ry), 0, 0, 0, 3.4, 6.4, 3.4), 0xC03A2A);
    for (let ix = 0; ix < 5; ix++) for (let iz = 0; iz < 6; iz++) {
      const n = 1 + ((rnd() * 3) | 0);
      for (let k = 0; k < n; k++) { const q = toShip(-22 + ix * 12.8, 0, -6.1 + iz * 2.45); add('corr', box3(q.x, 4.2 + 1.3 + k * 2.6, q.z, ship.ry), pick(CC)); }
    }
    const sx = pdx * (shore - 26), sz = pdz * (shore - 26), ex = pdx * (shore + 18), ez = pdz * (shore + 18), Lp = Math.hypot(ex - sx, ez - sz);
    add('conc', loc(mat4((sx + ex) / 2, 1.6, (sz + ez) / 2, Math.atan2(-(ez - sz), ex - sx)), 0, 0, 0, Lp, 0.8, 7), 0xD8D4CC);
    const piles = [];
    for (let dd = 4; dd < Lp; dd += 6) for (const o of [-3, 3]) piles.push({ x: sx + (ex - sx) * dd / Lp - pdz * o, y: -3, z: sz + (ez - sz) * dd / Lp + pdx * o, s: [0.5, 9, 0.5], c: 0x4A4036 });
    inst(new THREE.CylinderGeometry(0.5, 0.5, 1, 8), woodM, piles);
  }

  const instM = (geo, mat, list, cast = true) => {
    if (!list || !list.length) return null;
    const m = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((e, i) => { m.setMatrixAt(i, e.m); m.setColorAt(i, col.set(e.c)); });
    m.castShadow = cast && SHADOWS; m.receiveShadow = SHADOWS;
    scene.add(m);
    return m;
  };
  for (const k of ['plaster', 'brick', 'conc', 'roof', 'roofg', 'rust', 'corr', 'plinth', 'flat', 'door', 'dark']) instM(box, MT[k], PL[k]);
  instM(box, MT.frame, PL.frame, false); instM(box, MT.frame, PL.sill, false); instM(box, MT.glass, PL.glass, false);
  for (const k of ['plaster', 'brick', 'conc']) instM(prismGeo, MT[k], PL[k + 'G']);
  instM(arcGeo, MT.arc, PL.arc);
  await step(0.68, 'Arming the military base…');

  // Fuel tanks, water towers, radio mast, gantry crane
  const tanks = [[B.x + 40, B.z - 40], [B.x + 52, B.z - 30], [B.x + 40, B.z - 22]].map(([x, z]) => ({ x, y: hGrid(x, z) + 4.2, z, s: 1, c: 0xE8E8E2 }));
  inst(new THREE.CylinderGeometry(6, 6, 9, 28), Mat({ roughness: 0.35, metalness: 0.5 }), tanks);
  inst(new THREE.SphereGeometry(6, 28, 8, 0, Math.PI * 2, 0, Math.PI / 5), Mat({ roughness: 0.35, metalness: 0.5 }), tanks.map(t => ({ ...t, y: t.y + 4.5 - 4.85 })));
  const towers = [[T.x + 52, T.z + 40], [B.x - 52, B.z + 34]].map(([x, z]) => ({ x, y: hGrid(x, z) - 0.3, z, ry: 0.3, c: 0xA9B2B6 }));
  prefab([
    { g: new THREE.CylinderGeometry(0.3, 0.38, 16, 8), m: metalM, c: 0x8E979B, offs: [[-2.6, 8, -2.6], [2.6, 8, -2.6], [-2.6, 8, 2.6], [2.6, 8, 2.6]] },
    { g: new THREE.CylinderGeometry(4.2, 4.2, 5.5, 24), m: metalM, tint: true, offs: [[0, 18.6, 0]] },
    { g: new THREE.ConeGeometry(4.5, 2.2, 24), m: metalM, c: 0x6E777C, offs: [[0, 22.4, 0]] },
  ], towers);
  const mast = { x: B.x - 38, z: B.z - 42 }, mY = hGrid(mast.x, mast.z) - 0.2, bars = [];
  for (let l = 0; l < 10; l++) {
    const y = mY + 2 + l * 4.4, w = 3.2 - l * 0.26;
    bars.push({ x: mast.x, y, z: mast.z - w, s: [2 * w, 0.22, 0.22], c: l % 2 ? 0xC9CDD0 : 0xC0392B }, { x: mast.x, y, z: mast.z + w, s: [2 * w, 0.22, 0.22], c: l % 2 ? 0xC9CDD0 : 0xC0392B },
      { x: mast.x - w, y, z: mast.z, s: [0.22, 0.22, 2 * w], c: 0xC9CDD0 }, { x: mast.x + w, y, z: mast.z, s: [0.22, 0.22, 2 * w], c: 0xC9CDD0 });
  }
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) bars.push({ x: mast.x + sx * 1.9, y: mY + 22, z: mast.z + sz * 1.9, rz: sx * 0.072, rx: -sz * 0.072, s: [0.32, 46, 0.32], c: 0xC9CDD0 });
  const craneY = Po.h - 0.2, crane = [];
  const cc = { x: Po.x - 6, z: Po.z + 4 };
  for (const [a, b] of [[-17, -8], [17, -8], [-17, 8], [17, 8]]) crane.push({ x: cc.x + a, y: craneY + 13, z: cc.z + b, s: [1.3, 26, 1.3], c: 0xE0A400 });
  crane.push({ x: cc.x, y: craneY + 26.5, z: cc.z - 8, s: [37, 2.2, 1.8], c: 0xE0A400 }, { x: cc.x, y: craneY + 26.5, z: cc.z + 8, s: [37, 2.2, 1.8], c: 0xE0A400 },
    { x: cc.x - 17, y: craneY + 26.5, z: cc.z, s: [1.8, 2.2, 17], c: 0xE0A400 }, { x: cc.x + 17, y: craneY + 26.5, z: cc.z, s: [1.8, 2.2, 17], c: 0xE0A400 },
    { x: cc.x + 4, y: craneY + 24.4, z: cc.z, s: [4.5, 2.4, 17.5], c: 0x3A3F44 });
  inst(box, metalM, bars.concat(crane));
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.6, 10, 8), new THREE.MeshBasicMaterial({ color: 0xFF2A1A }));
  beacon.position.set(mast.x, mY + 46, mast.z); scene.add(beacon);

  // Sandbags, fences, barrels, crates, helipad
  const bags = [];
  const sandWall = (x0, z0, x1, z1) => {
    const L = Math.hypot(x1 - x0, z1 - z0), ry = Math.atan2(-(z1 - z0), x1 - x0);
    for (let layer = 0; layer < 3; layer++) for (let d = (layer % 2) * 0.5; d < L; d += 1.0) {
      const x = x0 + (x1 - x0) * d / L, z = z0 + (z1 - z0) * d / L;
      bags.push({ x, y: hGrid(x, z) + 0.2 + layer * 0.4, z, ry: ry + (rnd() - 0.5) * 0.2, s: [1, 1, 1], c: pick([0xffffff, 0xEDE4CC, 0xDCD2B8]) });
    }
  };
  sandWall(B.x - 4, B.z + 48, B.x + 10, B.z + 48); sandWall(B.x + 40, B.z + 46, B.x + 48, B.z + 36);
  sandWall(F.x - 16, F.z - 14, F.x - 4, F.z - 18); sandWall(F.x + 2, F.z + 16, F.x + 14, F.z + 12);
  sandWall(D.x - 10, D.z + 9, D.x + 2, D.z + 12); sandWall(D.x - 12, D.z - 12, D.x - 4, D.z - 15);
  inst(jitter(new THREE.BoxGeometry(1, 0.42, 0.56, 2, 1, 2), 0.25), Mat({ color: 0xB4A27A, roughness: 1 }), bags);
  const posts = [], rails = [], half = B.r - 2;
  for (const [ax, az, bx, bz] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) {
    const x0 = B.x + ax * half, z0 = B.z + az * half, x1 = B.x + bx * half, z1 = B.z + bz * half, L = Math.hypot(x1 - x0, z1 - z0);
    for (let d = 0; d < L; d += 3.2) {
      const x = x0 + (x1 - x0) * d / L, z = z0 + (z1 - z0) * d / L;
      if (roadDist(x + wig(x, z), z) < 7) continue;
      const y = hGrid(x, z);
      posts.push({ x, y: y + 1, z, s: [0.14, 2, 0.14], c: 0x6B6F72 });
      for (const ry of [0.55, 1.5]) rails.push({ x: x + (x1 - x0) / L * 1.6, y: y + ry, z: z + (z1 - z0) / L * 1.6, ry: Math.atan2(-(z1 - z0), x1 - x0), s: [3.2, 0.07, 0.07], c: 0x7F8488 });
    }
  }
  inst(box, metalM, posts.concat(rails), { cast: false });
  const barrels = [], crates = [];
  [[B.x + 8, B.z - 8, 9], [Po.x + 16, Po.z + 14, 8], [T.x + 6, T.z + 4, 4], [D.x - 6, D.z + 4, 5], [F.x + 4, F.z + 2, 4]].forEach(([cx, cz, n]) => {
    for (let i = 0; i < n; i++) {
      const x = cx + (rnd() - 0.5) * 10, z = cz + (rnd() - 0.5) * 10, tip = rnd() < 0.2;
      barrels.push({ x, y: hGrid(x, z) + (tip ? 0.42 : 0.58), z, rx: tip ? Math.PI / 2 : 0, ry: rnd() * 6.28, s: 1, c: pick([0x8C3B26, 0x2F4F6A, 0x4C5A2E, 0x9DA09A, 0xA8402A]) });
      const cx2 = cx + (rnd() - 0.5) * 12, cz2 = cz + (rnd() - 0.5) * 12, cs = 1 + rnd() * 0.5;
      crates.push({ x: cx2, y: hGrid(cx2, cz2) + cs / 2, z: cz2, ry: rnd() * 6.28, s: cs, c: pick([0xffffff, 0xE8DCC8, 0xCFC2AA]) });
    }
  });
  inst(new THREE.CylinderGeometry(0.42, 0.42, 1.15, 14), Mat({ roughness: 0.55, metalness: 0.45 }), barrels);
  inst(box, Mat({ color: 0x7A5C3C, roughness: 0.95 }), crates);
  const pad = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshStandardMaterial({ map: helipadTex, transparent: true, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -4 }));
  pad.rotation.x = -Math.PI / 2; pad.position.set(B.x + 6, B.h + 0.06, B.z - 4); pad.receiveShadow = SHADOWS; scene.add(pad);

  // Power lines along the roads, and parked trucks / cars
  const poles = [], arms = [], wire = [];
  ROADS.forEach(([a, b]) => {
    const L = Math.hypot(b.x - a.x, b.z - a.z), nx = -(b.z - a.z) / L, nz = (b.x - a.x) / L;
    let prev = null;
    for (let d = 26; d < L - 20; d += 30) {
      const t = d / L, cx = a.x + (b.x - a.x) * t, cz = a.z + (b.z - a.z) * t, x = cx + wig(cx, cz) + nx * 7, z = cz + nz * 7;
      if (nearPad(x, z, -8) || nearShot(x, z, 24)) { prev = null; continue; }
      const y = hGrid(x, z) - 0.3;
      poles.push({ x, y: y + 4.5, z, s: [1, 9, 1], c: 0x5A4836 });
      arms.push({ x, y: y + 8.6, z, ry: Math.atan2(-nz, nx), s: [2.8, 0.16, 0.16], c: 0x5A4836 });
      const tops = [-1.25, 0, 1.25].map(o => new THREE.Vector3(x + nx * o, y + 8.75, z + nz * o));
      if (prev) prev.forEach((pA, k) => {
        const pB = tops[k];
        for (let s = 0; s < 8; s++) {
          const t0 = s / 8, t1 = (s + 1) / 8;
          wire.push(pA.x + (pB.x - pA.x) * t0, pA.y + (pB.y - pA.y) * t0 - 1.3 * 4 * t0 * (1 - t0), pA.z + (pB.z - pA.z) * t0,
            pA.x + (pB.x - pA.x) * t1, pA.y + (pB.y - pA.y) * t1 - 1.3 * 4 * t1 * (1 - t1), pA.z + (pB.z - pA.z) * t1);
        }
      });
      prev = tops;
    }
  });
  inst(new THREE.CylinderGeometry(0.14, 0.18, 1, 6), woodM, poles);
  inst(box, woodM, arms, { cast: false });
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3));
  const wires = new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x2A2A2A }));
  scene.add(wires);
  const cars = [];
  ROADS.forEach(([a, b], i) => {
    for (let n = 0; n < 2; n++) {
      const t = 0.25 + rnd() * 0.5, cx = a.x + (b.x - a.x) * t, cz = a.z + (b.z - a.z) * t, x = cx + wig(cx, cz) + (rnd() - 0.5) * 3, z = cz;
      if (!nearShot(x, z, 8)) cars.push({ x, y: hGrid(x, z), z, ry: Math.atan2(-(b.z - a.z), b.x - a.x) + (rnd() - 0.5) * 0.5, c: pick([0x8A2E22, 0xD8D8D0, 0x2E4A6A, 0x55613A, 0x2A2A2C, 0xB59A60]) });
    }
  });
  [[T.x + 10, T.z + 9, 0], [T.x - 12, T.z - 2, 1.6], [B.x + 4, B.z + 10, 0.3], [B.x + 12, B.z + 12, 0.35], [Po.x - 4, Po.z - 28, 1.2], [F.x + 6, F.z - 3, 2.2]]
    .forEach(([x, z, ry]) => cars.push({ x, y: hGrid(x, z), z, ry, c: pick([0x55613A, 0x6B6E62, 0x8A2E22, 0xD8D8D0]) }));
  const carM = Mat({ roughness: 0.4, metalness: 0.35 });
  prefab([
    { g: box, m: carM, tint: true, s: [4.4, 0.95, 1.9], offs: [[0, 0.82, 0]] },
    { g: box, m: carM, tint: true, s: [2.3, 0.8, 1.7], offs: [[-0.3, 1.66, 0]] },
    { g: new THREE.CylinderGeometry(0.38, 0.38, 0.32, 12).rotateX(Math.PI / 2), m: Mat({ color: 0x1C1C1C }), offs: [[1.4, 0.38, 0.86], [-1.4, 0.38, 0.86], [1.4, 0.38, -0.86], [-1.4, 0.38, -0.86]] },
  ], cars);
  await step(0.8, 'Fueling the plane…');

  /* ================= Sky life: clouds, plane, jumpers, airdrop, birds, flare ================= */
  const clouds = Array.from({ length: [10, 18, 26][TIER] }, (_, i) => {
    const m = new THREE.SpriteMaterial({ map: cloudTexs[i % 3], transparent: true, depthWrite: false, opacity: 0.95 });
    m.color.setRGB(1.75, 1.75, 1.8);
    const sp = new THREE.Sprite(m), a = rnd() * 6.283, r = 160 + rnd() * 1000, s = 300 + rnd() * 320;
    sp.position.set(Math.cos(a) * r, 430 + rnd() * 170, Math.sin(a) * r);
    sp.scale.set(s, s * 0.55, 1);
    scene.add(sp);
    return sp;
  });
  const plane = new THREE.Group(), props = [];
  {
    const pm = Mat({ color: 0xB8BEC4, metalness: 0.45, roughness: 0.45 }), dk = Mat({ color: 0x3E454D, metalness: 0.3, roughness: 0.5 });
    const add = (g, m, x, y, z) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); plane.add(o); return o; };
    add(new THREE.CylinderGeometry(2.4, 1.2, 40, 18).rotateZ(Math.PI / 2), pm, -2, 0, 0);
    add(new THREE.SphereGeometry(2.4, 18, 12).scale(2.2, 1, 1), pm, 18, 0, 0);
    add(new THREE.BoxGeometry(4, 0.9, 3.2), dk, 21.5, 1.2, 0);
    add(new THREE.BoxGeometry(7.5, 0.6, 50), pm, 3, 2.1, 0);
    add(new THREE.BoxGeometry(6, 8, 0.6), pm, -19, 4.6, 0);
    add(new THREE.BoxGeometry(4.2, 0.4, 16), pm, -19.5, 1.6, 0);
    [-15, -8, 8, 15].forEach(z => {
      add(new THREE.CylinderGeometry(1.05, 0.9, 5.2, 12).rotateZ(Math.PI / 2), dk, 5.6, 1.4, z);
      const pr = add(new THREE.BoxGeometry(0.2, 7, 0.45), dk, 8.4, 1.4, z); props.push(pr);
    });
  }
  plane.scale.setScalar(1.25);
  scene.add(plane);
  const camF = SHOTS[0].t.clone().sub(SHOTS[0].p).normalize(), camRt = new THREE.Vector3().crossVectors(camF, new THREE.Vector3(0, 1, 0)).normalize();
  const mid = SHOTS[0].p.clone().addScaledVector(camF, 190).add(new THREE.Vector3(0, 6, 0));
  const PA = mid.clone().addScaledVector(camRt, -760), PB = mid.clone().addScaledVector(camRt, 760), pdir = PB.clone().sub(PA).normalize();
  plane.rotation.y = Math.atan2(-pdir.z, pdir.x);

  const JUMP = 6, canopyR = 5;
  const chuteGeo = new THREE.CylinderGeometry(canopyR, canopyR, 2.6, 18, 1, true, -0.95, 1.9).rotateX(-Math.PI / 2).translate(0, -canopyR, 0);
  const canopies = new THREE.InstancedMesh(chuteGeo, Mat({ map: canopyTex, side: THREE.DoubleSide, roughness: 0.8 }), JUMP);
  const bodies = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.32, 1.1, 4, 8), Mat({ color: 0x3E4A30 }), JUMP);
  const lineArr = new Float32Array(JUMP * 4 * 6), lines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x222222 }));
  lines.geometry.setAttribute('position', new THREE.BufferAttribute(lineArr, 3).setUsage(THREE.DynamicDrawUsage));
  lines.frustumCulled = false;
  scene.add(canopies, bodies, lines);

  const crateM = Mat({ map: crateTex, roughness: 0.8 });
  const crate = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.4, 2.8), crateM);
  crate.position.set(D.x, hGrid(D.x, D.z) + 1.15, D.z); crate.rotation.y = 0.4; crate.castShadow = crate.receiveShadow = SHADOWS;
  const fall = new THREE.Group();
  fall.add(new THREE.Mesh(crate.geometry, crateM));
  const dome = new THREE.Mesh(new THREE.SphereGeometry(5.5, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2.4), Mat({ map: canopyTex, side: THREE.DoubleSide }));
  dome.position.y = 9; dome.scale.y = 0.7; fall.add(dome);
  scene.add(crate, fall);
  const blink = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshBasicMaterial({ color: 0xFF3020 }));
  blink.position.copy(crate.position).add(new THREE.Vector3(0, 1.35, 0)); scene.add(blink);

  const SM = [50, 90, 130][TIER], smPos = new Float32Array(SM * 3), smLife = new Float32Array(SM), smSeed = new Float32Array(SM);
  for (let i = 0; i < SM; i++) { smLife[i] = i / SM; smSeed[i] = rnd(); }
  const smGeo = new THREE.BufferGeometry();
  smGeo.setAttribute('position', new THREE.BufferAttribute(smPos, 3).setUsage(THREE.DynamicDrawUsage));
  smGeo.setAttribute('life', new THREE.BufferAttribute(smLife, 1).setUsage(THREE.DynamicDrawUsage));
  smGeo.setAttribute('seed', new THREE.BufferAttribute(smSeed, 1));
  const smMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { map: { value: puffTex }, scale: { value: 400 } },
    vertexShader: 'attribute float life; attribute float seed; varying float vL; varying float vS; uniform float scale; void main(){ vL = life; vS = seed; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = (2.5 + life * 15.0 + seed * 2.0) * scale / -mv.z; gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform sampler2D map; varying float vL; varying float vS; void main(){ vec4 t = texture2D(map, gl_PointCoord); vec3 c = mix(vec3(0.86, 0.2, 0.14), vec3(0.8, 0.52, 0.47), vL) * (0.82 + 0.3 * vS); gl_FragColor = vec4(c, t.a * pow(1.0 - vL, 1.3) * 0.75); }',
  });
  const smoke = new THREE.Points(smGeo, smMat);
  smoke.frustumCulled = false;
  scene.add(smoke);

  const BIRDS = 16, wingGeo = new THREE.BufferGeometry();
  wingGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.18, 1.3, 0, 0.05, 0.2, 0, -0.32], 3));
  wingGeo.computeVertexNormals();
  const wingM = new THREE.MeshBasicMaterial({ color: 0x22262A, side: THREE.DoubleSide });
  const wingR = new THREE.InstancedMesh(wingGeo, wingM, BIRDS), wingL = new THREE.InstancedMesh(wingGeo, wingM, BIRDS);
  wingR.frustumCulled = wingL.frustumCulled = false;
  scene.add(wingR, wingL);
  const birds = Array.from({ length: BIRDS }, (_, i) => ({ c: i < 8 ? T : F, r: 30 + rnd() * 30, y: 38 + rnd() * 26, ph: rnd() * 6.28, sp: 0.18 + rnd() * 0.12 }));

  const glowTex = canvasTex(128, 128, g => { const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,250,235,1)'); gr.addColorStop(0.2, 'rgba(255,235,200,.55)'); gr.addColorStop(1, 'rgba(255,220,180,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); });
  const ghostTex = canvasTex(64, 64, g => { g.fillStyle = 'rgba(255,255,255,.22)'; g.beginPath(); for (let k = 0; k < 6; k++) { const a = k / 6 * 6.283; g.lineTo(32 + Math.cos(a) * 28, 32 + Math.sin(a) * 28); } g.fill(); });
  const flare = new Lensflare();
  flare.addElement(new LensflareElement(glowTex, 520, 0, new THREE.Color(1, 0.95, 0.85)));
  [[60, 0.45], [90, 0.62], [46, 0.78], [130, 1.0]].forEach(([s, d]) => flare.addElement(new LensflareElement(ghostTex, s, d, new THREE.Color(0.7, 0.85, 1))));
  flare.position.copy(sunDir).multiplyScalar(3000);
  scene.add(flare);

  /* ================= The zone ================= */
  const zoneMat = (rgb, a) => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { t: U.uTime, op: { value: 0 } },
    vertexShader: 'varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vW = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }',
    fragmentShader: `uniform float t; uniform float op; varying vec2 vUv; varying vec3 vW; ${NOISE}
      void main(){ float n = vnoise(vec2(vUv.x * 260.0, vW.y * 0.035 - t * 0.4)); float ln = smoothstep(0.86, 1.0, 0.5 + 0.5 * sin(vUv.x * 1400.0 + t * 0.6));
        float a = (${a} + 0.2 * n + 0.18 * ln) * (1.0 - smoothstep(0.25, 1.0, vUv.y)) * op;
        gl_FragColor = vec4(mix(vec3(${rgb}), vec3(0.85, 0.95, 1.0), n * 0.45), a); }`,
  });
  const zoneGeo = new THREE.CylinderGeometry(1, 1, 380, 180, 1, true).translate(0, 150, 0);
  const zone = new THREE.Mesh(zoneGeo, zoneMat('0.22, 0.55, 1.0', '0.14'));
  const safe = new THREE.Mesh(zoneGeo, zoneMat('1.0, 1.0, 1.0', '0.05'));
  zone.position.set(F.x, 0, F.z); safe.position.copy(zone.position);
  zone.renderOrder = safe.renderOrder = 2;
  scene.add(zone, safe);
  await step(0.92, 'Jumping in…');

  /* ================= HUD: map labels, minimap, compass ================= */
  const poiWrap = document.getElementById('pois'), poiEls = poiWrap ? [...poiWrap.children] : [];
  const spots = [T, B, Po, D, F].map(p => new THREE.Vector3(p.x, p.h + 6, p.z));
  for (let i = spots.length; i < poiEls.length; i++) {
    const a = (i / (poiEls.length - 5)) * Math.PI * 2 + 0.6;
    let r = 230, x = 0, z = 0;
    for (; r > 40; r -= 12) { x = Math.cos(a) * r; z = Math.sin(a) * r; if (hGrid(x, z) > 6) break; }
    spots.push(new THREE.Vector3(x, hGrid(x, z) + 6, z));
  }
  const mm = document.getElementById('minimap'), compass = document.getElementById('compass'), heading = document.getElementById('heading');
  const MR = 330;
  let mctx = null, mapImg = null;
  if (mm) {
    const n = 160, g = (mapImg = document.createElement('canvas')).getContext('2d');
    mapImg.width = mapImg.height = n;
    const img = g.createImageData(n, n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = (i / n * 2 - 1) * MR, z = (j / n * 2 - 1) * MR, h = hGrid(x, z);
      let c = h < -6 ? [44, 104, 140] : [70, 148, 172];
      if (h >= 0.6) {
        if (h < 3.4) c = [214, 199, 160];
        else if (nearPad(x, z, -8)) c = [176, 170, 156];
        else if (roadDist(x + wig(x, z), z) < 4.5) c = [150, 140, 120];
        else if (inField(x, z)) c = [170, 150, 80];
        else if (h > 62) c = [152, 148, 140];
        else c = fbm(x * 0.011 + 31, z * 0.011 - 17, 3) > 0.5 ? [66, 94, 48] : [118, 140, 74];
      }
      const o = (j * n + i) * 4;
      img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    g.strokeStyle = 'rgba(255,255,255,.28)'; g.lineWidth = 1;
    for (let q = 1; q < 8; q++) { g.beginPath(); g.moveTo(q * n / 8, 0); g.lineTo(q * n / 8, n); g.moveTo(0, q * n / 8); g.lineTo(n, q * n / 8); g.stroke(); }
    mctx = mm.getContext('2d');
  }
  function drawMinimap(zr, sr, yawRad) {
    const W = mm.width, k = W / (2 * MR), px = v => (v / MR * 0.5 + 0.5) * W;
    mctx.clearRect(0, 0, W, W);
    mctx.drawImage(mapImg, 0, 0, W, W);
    mctx.lineWidth = Math.max(1.5, W / 90);
    if (zr < 420) { mctx.strokeStyle = 'rgba(64,160,255,.95)'; mctx.beginPath(); mctx.arc(px(F.x), px(F.z), zr * k, 0, 6.2832); mctx.stroke(); mctx.strokeStyle = '#fff'; mctx.beginPath(); mctx.arc(px(F.x), px(F.z), sr * k, 0, 6.2832); mctx.stroke(); }
    mctx.save(); mctx.translate(px(camera.position.x), px(camera.position.z)); mctx.rotate(yawRad);
    const u = W / 24; mctx.fillStyle = '#FFC83D'; mctx.strokeStyle = '#1b1b1b'; mctx.lineWidth = Math.max(1, W / 120);
    mctx.beginPath(); mctx.moveTo(0, -u); mctx.lineTo(u * 0.7, u * 0.8); mctx.lineTo(0, u * 0.35); mctx.lineTo(-u * 0.7, u * 0.8); mctx.closePath(); mctx.fill(); mctx.stroke();
    mctx.restore();
  }

  /* ================= Main loop ================= */
  const FOV = [50, 52, 55, 50, 50, 56, 52];
  const clock = new THREE.Clock();
  const pos = new THREE.Vector3(), tgt = new THREE.Vector3(), dir = new THREE.Vector3(), v3 = new THREE.Vector3(), lastFocus = new THREE.Vector3(1e9, 0, 0);
  const SH = SHOTS.length;
  let sp = Math.min(SH - 1, S.scenePos || 0), mx = 0, my = 0, tmx = 0, tmy = 0, sized = false, dirty = true, first = true;
  let frames = 0, acc = 0, checks = 0, tick = 0, lastHalf = 0, portrait = false;
  addEventListener('pointermove', e => { tmx = e.clientX / innerWidth - 0.5; tmy = e.clientY / innerHeight - 0.5; }, { passive: true });
  addEventListener('resize', () => { sized = false; dirty = true; }, { passive: true });
  function layout() {
    const w = innerWidth, h = innerHeight, aspect = w / h;
    portrait = aspect < 0.8;
    renderer.setSize(w, h, false);
    camera.aspect = aspect;
    SHOTS[3].p.y = (R * 1.1) / Math.tan((portrait ? 62 : 50) * Math.PI / 360) / Math.min(1, aspect);
    smMat.uniforms.scale.value = h * renderer.getPixelRatio() / 2;
    if (mm) { const r = Math.min(2, devicePixelRatio || 1); mm.width = mm.height = Math.max(1, Math.round(mm.clientWidth * r)); }
    sized = true;
  }

  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
    if (!sized) layout();
    const target = Math.max(0, Math.min(SH - 1, S.scenePos || 0));
    if (reduce) {
      if (!dirty && Math.abs(target - sp) < 1e-4) return;
      sp = target; dirty = false;
    } else {
      sp = SNAP ? target : sp + (target - sp) * Math.min(1, dt * 2.6);
      mx += (tmx - mx) * Math.min(1, dt * 2); my += (tmy - my) * Math.min(1, dt * 2);
    }
    const tt = reduce ? 4 : t;
    U.uTime.value = tt;

    // Camera flight between section shots
    const i = Math.min(SH - 2, Math.floor(sp)), k = ease(clamp01((sp - i - 0.08) / 0.84)), arc = Math.sin(k * Math.PI);
    const A = SHOTS[i], Bs = SHOTS[i + 1];
    pos.lerpVectors(A.p, Bs.p, k); tgt.lerpVectors(A.t, Bs.t, k);
    pos.y += arc * Math.min(70, A.p.distanceTo(Bs.p) * 0.22);
    const drift = 1 - clamp01(1 - Math.abs(sp - 3) * 1.6);
    if (!reduce) { pos.x += (Math.sin(tt * 0.13) * 3 + mx * 10) * drift; pos.y += Math.sin(tt * 0.19) * 1.2 - my * 5; pos.z += (Math.cos(tt * 0.11) * 3) * drift; }
    const floor = hGrid(pos.x, pos.z) + lerp(3.5, 24, arc);
    if (pos.y < floor) pos.y = floor;
    camera.position.copy(pos); camera.lookAt(tgt);
    camera.fov = lerp(FOV[i], FOV[i + 1], k) + (portrait ? 12 : 0);
    camera.updateProjectionMatrix();
    sky.position.copy(pos);
    wires.visible = pos.y < 180;
    scene.fog.density = lerp(0.00034, 0.00016, ss(pos.y, 120, 320));

    // Shadows follow the focus point; re-rendered only when it moves
    const half = Math.min(460, Math.max(90, pos.distanceTo(tgt) * 0.95));
    if (tgt.distanceTo(lastFocus) > 1.5 || Math.abs(half - lastHalf) > 6) {
      lastFocus.copy(tgt); lastHalf = half;
      sun.target.position.copy(tgt); sun.position.copy(tgt).addScaledVector(sunDir, 600);
      if (SHADOWS) { const sc = sun.shadow.camera; sc.left = sc.bottom = -half; sc.right = sc.top = half; sc.updateProjectionMatrix(); renderer.shadowMap.needsUpdate = true; }
    }

    // Zone: appears at the map stage and closes on the final circle
    const zr = lerp(430, 46, ease(clamp01((sp - 2.6) / 3.2))), sr = lerp(300, 28, ease(clamp01((sp - 2.2) / 3.0))), zop = ss(sp, 2.3, 2.9);
    zone.scale.set(zr, 1, zr); safe.scale.set(sr, 1, sr);
    zone.material.uniforms.op.value = safe.material.uniforms.op.value = zop;
    zone.visible = safe.visible = zop > 0.01;

    // Plane + jumpers
    const u = ((tt + 9) / 28) % 1;
    plane.position.lerpVectors(PA, PB, u);
    props.forEach((p, j) => { p.rotation.x = tt * 40 + j; });
    for (let j = 0; j < JUMP; j++) {
      const age = ((tt + j * 4.1) % 24) / 24, start = clamp01(0.3 + j * 0.07);
      dummy.position.lerpVectors(PA, PB, start).lerp(v3.set(0, 0, 0), age * 0.35);
      dummy.position.y = mid.y - 18 - age * 150;
      dummy.rotation.set(Math.sin(tt + j) * 0.08, plane.rotation.y + Math.PI / 2, Math.cos(tt * 0.8 + j) * 0.1);
      dummy.scale.setScalar(1); dummy.updateMatrix(); canopies.setMatrixAt(j, dummy.matrix);
      const cx = dummy.position.x, cy = dummy.position.y, cz = dummy.position.z;
      dummy.position.y -= 7; dummy.updateMatrix(); bodies.setMatrixAt(j, dummy.matrix);
      const ry = dummy.rotation.y, ex = Math.cos(ry) * 3.9, ez = -Math.sin(ry) * 3.9, fx = Math.sin(ry) * 1.1, fz = Math.cos(ry) * 1.1;
      [[1, 1], [-1, 1], [1, -1], [-1, -1]].forEach(([sd, fr], q) => {
        lineArr.set([cx + sd * ex + fr * fx, cy - 2.1, cz + sd * ez + fr * fz, cx, cy - 6.4, cz], (j * 4 + q) * 6);
      });
    }
    canopies.instanceMatrix.needsUpdate = bodies.instanceMatrix.needsUpdate = true;
    lines.geometry.attributes.position.needsUpdate = true;
    const fa = (tt / 22) % 1, gy = hGrid(D.x + 26, D.z - 18);
    fall.position.set(D.x + 26 - fa * 6, gy + 170 - fa * 160, D.z - 18);
    fall.rotation.set(Math.sin(tt) * 0.06, tt * 0.25, Math.cos(tt * 0.7) * 0.05);
    blink.visible = Math.floor(tt * 2) % 2 === 0;
    beacon.visible = Math.floor(tt * 1.3) % 2 === 0;

    // Red smoke
    for (let s = 0; s < SM; s++) {
      let L = smLife[s] + (reduce ? 0 : dt / 6);
      if (L > 1) L -= 1;
      smLife[s] = L;
      const q = smSeed[s] * 6.283, sw = Math.sin(tt * 0.7 + q) * L * 3;
      smPos[s * 3] = crate.position.x + Math.cos(q) * (0.8 + L * 5) + L * L * 30 + sw;
      smPos[s * 3 + 1] = crate.position.y + 1 + L * 42;
      smPos[s * 3 + 2] = crate.position.z + Math.sin(q) * (0.8 + L * 5) - L * 8;
    }
    smGeo.attributes.position.needsUpdate = true; smGeo.attributes.life.needsUpdate = true;

    // Birds, clouds, water
    birds.forEach((b, j) => {
      const a = b.ph + tt * b.sp, x = b.c.x + Math.cos(a) * b.r, z = b.c.z + Math.sin(a) * b.r, y = b.c.h + b.y + Math.sin(tt * 0.5 + j) * 2;
      const flap = Math.sin(tt * 9 + j * 1.7) * 0.6, ry = -a;
      dummy.position.set(x, y, z); dummy.scale.setScalar(1.1);
      dummy.rotation.set(0, ry, flap); dummy.updateMatrix(); wingR.setMatrixAt(j, dummy.matrix);
      dummy.rotation.set(0, ry, -flap); dummy.scale.set(-1.1, 1.1, 1.1); dummy.updateMatrix(); wingL.setMatrixAt(j, dummy.matrix);
    });
    wingR.instanceMatrix.needsUpdate = wingL.instanceMatrix.needsUpdate = true;
    const cop = 1 - ss(pos.y, 560, 760);
    clouds.forEach((c, j) => { const near = ss(c.position.distanceTo(pos), 140, 420); c.material.opacity = 0.95 * cop * near; c.visible = cop * near > 0.01; if (!reduce) { c.position.x += dt * (1.5 + (j % 4)); if (c.position.x > 1300) c.position.x = -1300; } });
    if (!reduce) { wn.offset.x += dt * 0.012; wn.offset.y += dt * 0.004; wn2.offset.x -= dt * 0.006; wn2.offset.y += dt * 0.009; }

    // HUD
    const mapVis = clamp01(1 - Math.abs(sp - 3) * 2.2);
    if (poiWrap) {
      poiWrap.style.opacity = mapVis.toFixed(3);
      poiWrap.style.visibility = mapVis > 0.02 ? 'visible' : 'hidden';
      if (mapVis > 0.02) poiEls.forEach((el, j) => {
        v3.copy(spots[j]).project(camera);
        el.style.transform = `translate(${((v3.x * 0.5 + 0.5) * innerWidth).toFixed(1)}px,${((-v3.y * 0.5 + 0.5) * innerHeight).toFixed(1)}px)`;
      });
    }
    camera.getWorldDirection(dir);
    const yawRad = Math.atan2(dir.x, -dir.z);
    let yaw = yawRad * 180 / Math.PI; if (yaw < 0) yaw += 360;
    if (compass) compass.style.setProperty('--yaw', yaw.toFixed(1));
    if (heading && (tick & 3) === 0) heading.textContent = String(Math.round(yaw) % 360).padStart(3, '0');
    if (mctx && (tick++ & 1) === 0) drawMinimap(zr, sr, yawRad);

    renderer.render(scene, camera);
    if (first) { first = false; canvas.classList.add('ready'); document.documentElement.classList.add('webgl-on'); finish(); }

    // Adaptive quality: drop grass, then resolution, if frames are slow
    if (!reduce && !SNAP && ++frames === 120) {
      if (acc / 120 > 0.03 && checks < 3) {
        checks++;
        if (grassMeshes.length && grassMeshes[0].visible) grassMeshes.forEach(m => { m.visible = false; });
        else if (dpr > 1) { dpr = Math.max(1, dpr - 0.25); renderer.setPixelRatio(dpr); sized = false; }
      }
      frames = 0; acc = 0;
    } else acc += dt;
  });
}
