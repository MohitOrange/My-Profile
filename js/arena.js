/* MOHIT // DROP ZONE — a daytime battle-royale island you fly over as you scroll.
   Procedural terrain, instanced forests / buildings / containers, sun shadows, zone wall, airdrop smoke. */
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js';

const canvas = document.getElementById('arena');
const S = (window.__arena = window.__arena || { scenePos: 0 });
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const small = Math.min(innerWidth, innerHeight) < 700 || (navigator.hardwareConcurrency || 8) <= 4;

let renderer = null;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: !small, powerPreference: 'high-performance' });
} catch (e) { /* no WebGL: the CSS sky fallback stays */ }
if (renderer) { try { init(); } catch (e) { console.warn('3D disabled:', e); } }

function init() {
  const { smoothstep: ss, lerp } = THREE.MathUtils;
  const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
  const ease = k => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
  let seed = 7331;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const col = new THREE.Color();

  /* ---------------- Noise ---------------- */
  const perm = new Uint8Array(512);
  {
    const p = [...Array(256).keys()];
    for (let i = 255; i > 0; i--) { const j = (rnd() * (i + 1)) | 0; [p[i], p[j]] = [p[j], p[i]]; }
    for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  }
  const fade = t => t * t * (3 - 2 * t);
  const hash = (x, y) => perm[(perm[x & 255] + y) & 255] / 255;
  const noise = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), u = fade(x - xi), v = fade(y - yi);
    const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  const fbm = (x, y, o = 5) => {
    let s = 0, a = 0.5, f = 1;
    for (let i = 0; i < o; i++) { s += a * noise(x * f, y * f); f *= 2.03; a *= 0.5; }
    return s / (1 - Math.pow(0.5, o));
  };

  /* ---------------- Island shape ---------------- */
  const R = 300;
  const PADS = {
    base: { x: 125, z: -80, r: 52 }, town: { x: -105, z: 70, r: 50 }, port: { x: 110, z: 180, r: 40 },
    drop: { x: -70, z: -100, r: 26 }, final: { x: -10, z: 10, r: 26 },
  };
  const rawH = (x, z) => {
    const d = Math.hypot(x, z) / R + (fbm(x * 0.004 + 9, z * 0.004 - 3, 3) - 0.5) * 0.4;
    const m = 1 - ss(d, 0.7, 1.0);
    return m * (5 + Math.pow(fbm(x * 0.0052, z * 0.0052), 1.7) * 105) - (1 - m) * 16;
  };
  Object.values(PADS).forEach(p => { p.h = Math.max(6, rawH(p.x, p.z)); });
  const heightAt = (x, z) => {
    let h = rawH(x, z);
    for (const k in PADS) {
      const p = PADS[k], d = Math.hypot(x - p.x, z - p.z);
      if (d < p.r * 1.7) h = lerp(h, p.h, 1 - ss(d, p.r, p.r * 1.7));
    }
    return h;
  };
  const ROADS = [['town', 'final'], ['final', 'base'], ['final', 'drop'], ['final', 'port'], ['town', 'drop'], ['base', 'port']]
    .map(([a, b]) => [PADS[a], PADS[b]]);
  const roadDist = (x, z) => {
    let m = 1e9;
    for (const [a, b] of ROADS) {
      const vx = b.x - a.x, vz = b.z - a.z, wx = x - a.x, wz = z - a.z;
      const t = Math.max(0, Math.min(1, (wx * vx + wz * vz) / (vx * vx + vz * vz)));
      const dx = wx - vx * t, dz = wz - vz * t;
      m = Math.min(m, dx * dx + dz * dz);
    }
    return Math.sqrt(m);
  };
  const wig = (x, z) => (noise(x * 0.02, z * 0.02) - 0.5) * 16;

  /* ---------------- Renderer / scene ---------------- */
  let dpr = Math.min(devicePixelRatio || 1, small ? 1.25 : 1.5);
  renderer.setPixelRatio(dpr);
  const shadows = !small;
  if (shadows) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
  }
  const scene = new THREE.Scene();
  const HORIZON = 0xDBEAF5;
  scene.fog = new THREE.Fog(HORIZON, 380, 1500);
  const camera = new THREE.PerspectiveCamera(50, 1, 1, 4000);

  const sunDir = new THREE.Vector3(0.42, 0.62, 0.48).normalize();
  scene.add(new THREE.HemisphereLight(0xD6EBFF, 0x5B5238, 1.15));
  const sun = new THREE.DirectionalLight(0xFFF0D6, 2.7);
  if (shadows) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 10; sun.shadow.camera.far = 1100;
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.6;
  }
  scene.add(sun, sun.target);

  // Sky dome (gradient + sun glow), always centred on the camera
  const sky = new THREE.Mesh(new THREE.SphereGeometry(3000, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { sunDir: { value: sunDir } },
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 sunDir; varying vec3 vD; void main(){ float h = max(vD.y, 0.0); vec3 c = mix(vec3(0.859,0.918,0.961), vec3(0.30,0.58,0.88), pow(h, 0.5)); float s = max(dot(normalize(vD), sunDir), 0.0); c += vec3(1.0,0.92,0.75) * (pow(s, 600.0) * 1.5 + pow(s, 10.0) * 0.16); gl_FragColor = vec4(c, 1.0); }',
  }));
  sky.renderOrder = -1;
  scene.add(sky);

  /* ---------------- Terrain ---------------- */
  const SIZE = 900, SEG = small ? 160 : 240, W1 = SEG + 1, CELL = SIZE / SEG;
  const tg = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  tg.rotateX(-Math.PI / 2);
  const P = tg.attributes.position, NV = P.count;
  for (let i = 0; i < NV; i++) P.setY(i, heightAt(P.getX(i), P.getZ(i)));
  tg.computeVertexNormals();
  const NRM = tg.attributes.normal, tcol = new Float32Array(NV * 3);
  const C = {
    wet: new THREE.Color(0xA3946E), sand: new THREE.Color(0xD3C296), grassA: new THREE.Color(0x71883F), grassB: new THREE.Color(0x4B6630),
    dry: new THREE.Color(0xA29C62), dirt: new THREE.Color(0x8A7454), rock: new THREE.Color(0x86827A), road: new THREE.Color(0x7A7262), pad: new THREE.Color(0xA29C8E),
  };
  for (let i = 0; i < NV; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), ny = NRM.getY(i);
    const g = fbm(x * 0.012 + 50, z * 0.012 + 50, 3);
    if (y < 0.6) col.copy(C.wet);
    else if (y < 3.4) col.copy(C.sand);
    else {
      col.copy(C.grassA).lerp(C.grassB, ss(g, 0.35, 0.68));
      if (g < 0.33) col.lerp(C.dry, 0.55);
      col.lerp(C.dirt, 1 - ss(ny, 0.8, 0.9));
      col.lerp(C.rock, 1 - ss(ny, 0.62, 0.78));
      if (y > 60) col.lerp(C.rock, ss(y, 60, 82) * 0.7);
      for (const k in PADS) {
        const p = PADS[k], d = Math.hypot(x - p.x, z - p.z);
        if (d < p.r) col.lerp(C.pad, (1 - ss(d, p.r * 0.72, p.r)) * 0.85);
      }
      const rd = roadDist(x + wig(x, z), z);
      if (rd < 6) col.lerp(C.road, 1 - ss(rd, 3.6, 6));
    }
    col.multiplyScalar(0.9 + noise(x * 0.07, z * 0.07) * 0.2);
    tcol[i * 3] = col.r; tcol[i * 3 + 1] = col.g; tcol[i * 3 + 2] = col.b;
  }
  tg.setAttribute('color', new THREE.BufferAttribute(tcol, 3));
  const terrain = new THREE.Mesh(tg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 }));
  terrain.receiveShadow = shadows;
  scene.add(terrain);

  // Fast height lookup from the terrain grid (for props + camera)
  const hGrid = (x, z) => {
    const fx = (x + SIZE / 2) / CELL, fz = (z + SIZE / 2) / CELL;
    const ix = Math.max(0, Math.min(SEG - 1, Math.floor(fx))), iz = Math.max(0, Math.min(SEG - 1, Math.floor(fz)));
    const u = clamp01(fx - ix), v = clamp01(fz - iz);
    const a = P.getY(iz * W1 + ix), b = P.getY(iz * W1 + ix + 1), c = P.getY((iz + 1) * W1 + ix), d = P.getY((iz + 1) * W1 + ix + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };

  const water = new THREE.Mesh(new THREE.PlaneGeometry(8000, 8000), new THREE.MeshPhongMaterial({
    color: 0x2E7EA4, specular: 0xC9E2EE, shininess: 140, transparent: true, opacity: 0.86,
  }));
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.5;
  scene.add(water);

  /* ---------------- Textures (generated, no downloads) ---------------- */
  const tex = (w, h, draw, srgb = true) => {
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d'));
    const t = new THREE.CanvasTexture(cv); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  };
  const winTex = tex(128, 128, g => {
    g.fillStyle = '#f3efe6'; g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(0,0,0,${(rnd() * 0.07).toFixed(3)})`; g.fillRect(rnd() * 128, rnd() * 128, 3, 3); }
    [[16, 20], [72, 20], [16, 74], [72, 74]].forEach(([x, y]) => {
      g.fillStyle = '#3b4650'; g.fillRect(x, y, 40, 32);
      g.fillStyle = '#7289a0'; g.fillRect(x + 3, y + 3, 16, 26); g.fillRect(x + 21, y + 3, 16, 26);
      g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x - 2, y + 32, 44, 4);
    });
  });
  const corrTex = tex(64, 64, g => {
    g.fillStyle = '#e6e6e6'; g.fillRect(0, 0, 64, 64);
    for (let x = 0; x < 64; x += 8) { g.fillStyle = '#b4b4b4'; g.fillRect(x, 0, 3, 64); g.fillStyle = '#fff'; g.fillRect(x + 4, 0, 2, 64); }
    g.fillStyle = 'rgba(80,40,20,.12)'; for (let i = 0; i < 70; i++) g.fillRect(rnd() * 64, rnd() * 64, 2, 7);
  });
  corrTex.wrapS = corrTex.wrapT = THREE.RepeatWrapping; corrTex.repeat.set(3, 1);
  const crateTex = tex(64, 64, g => {
    g.fillStyle = '#7a5a3a'; g.fillRect(0, 0, 64, 64);
    g.fillStyle = 'rgba(0,0,0,.25)'; for (let y = 0; y < 64; y += 8) g.fillRect(0, y, 64, 1);
    g.fillStyle = '#2f6bd6'; g.fillRect(0, 26, 64, 12); g.fillStyle = '#e8432e'; g.fillRect(26, 0, 12, 64);
    g.strokeStyle = '#3a2a1a'; g.lineWidth = 4; g.strokeRect(2, 2, 60, 60);
  });
  const canopyTex = tex(64, 16, g => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#f2f2f2' : '#e8432e'; g.fillRect(i * 8, 0, 8, 16); } });
  const puffTex = tex(64, 64, g => {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  }, false);
  const cloudTex = tex(256, 128, g => {
    for (let i = 0; i < 30; i++) {
      const x = 40 + rnd() * 176, y = 52 + rnd() * 36, r = 16 + rnd() * 30, gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(255,255,255,.85)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 6.3); g.fill();
    }
  });

  /* ---------------- Instancing helpers ---------------- */
  const Mat = o => new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, ...o });
  const dummy = new THREE.Object3D();
  function inst(geo, mat, list, { color = false, cast = true } = {}) {
    const m = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((it, i) => {
      dummy.position.set(it.x, it.y, it.z); dummy.rotation.set(it.rx || 0, it.ry || 0, 0);
      typeof it.s === 'number' ? dummy.scale.setScalar(it.s) : dummy.scale.set(it.s[0], it.s[1], it.s[2]);
      dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix);
      if (color) m.setColorAt(i, col.set(it.c ?? 0xffffff));
    });
    m.castShadow = cast && shadows; m.receiveShadow = shadows;
    scene.add(m); return m;
  }
  const nearPad = (x, z, pad) => { for (const k in PADS) { const p = PADS[k]; if (Math.hypot(x - p.x, z - p.z) < p.r + pad) return true; } return false; };

  /* ---------------- Forests, rocks, bushes ---------------- */
  const trees = [];
  for (let k = 0; trees.length < (small ? 1100 : 2600) && k < 90000; k++) {
    const x = (rnd() * 2 - 1) * R, z = (rnd() * 2 - 1) * R, h = hGrid(x, z);
    if (h < 4.5 || h > 78) continue;
    if (fbm(x * 0.011 + 31, z * 0.011 - 17, 3) < 0.52 && rnd() > 0.05) continue;
    if (nearPad(x, z, 8) || roadDist(x + wig(x, z), z) < 9) continue;
    if (Math.abs(hGrid(x + 2.5, z) - h) > 2.4 || Math.abs(hGrid(x, z + 2.5) - h) > 2.4) continue;
    trees.push({ x, y: h - 0.3, z, ry: rnd() * 6.28, s: 0.75 + rnd() * 0.75, c: [0x3C5A29, 0x46652F, 0x33502A, 0x526F38, 0x2F4A24][(rnd() * 5) | 0] });
  }
  const leafM = Mat({ flatShading: true, roughness: 0.95 });
  inst(new THREE.CylinderGeometry(0.35, 0.55, 4.6, 6).translate(0, 2.2, 0), Mat({ color: 0x5A4532 }), trees, { cast: false });
  inst(new THREE.ConeGeometry(3.1, 7.2, 8).translate(0, 6.8, 0), leafM, trees, { color: true });
  inst(new THREE.ConeGeometry(2.25, 5.8, 8).translate(0, 10.5, 0), leafM, trees, { color: true });

  const rocks = [], bushes = [];
  for (let k = 0; k < 7000 && (rocks.length < 260 || bushes.length < 520); k++) {
    const x = (rnd() * 2 - 1) * R, z = (rnd() * 2 - 1) * R, h = hGrid(x, z);
    if (h < 3.5 || nearPad(x, z, 2)) continue;
    if (rnd() < 0.35) { if (rocks.length < 260) rocks.push({ x, y: h - 0.4, z, ry: rnd() * 6.28, rx: rnd(), s: [1.2 + rnd() * 3, 0.8 + rnd() * 2, 1.2 + rnd() * 2.6], c: [0x8C887F, 0x7C786F, 0x99958A][(rnd() * 3) | 0] }); }
    else if (bushes.length < 520 && roadDist(x, z) > 6) bushes.push({ x, y: h + 0.3, z, s: [1 + rnd() * 1.6, 0.7 + rnd(), 1 + rnd() * 1.6], c: [0x4E6B2E, 0x5B7A33, 0x41592A][(rnd() * 3) | 0] });
  }
  inst(new THREE.DodecahedronGeometry(1, 0), Mat({ flatShading: true }), rocks, { color: true });
  inst(new THREE.IcosahedronGeometry(1, 0), Mat({ flatShading: true }), bushes, { color: true, cast: false });

  /* ---------------- Town, military base, port ---------------- */
  const blocks = [], roofs = [], sheds = [], shedRoofs = [], conts = [];
  const WALLS = [0xE9E1CF, 0xD9CBB0, 0xC9B79A, 0xB9A58E, 0xE2D8C4, 0xA86B52];
  const house = (x, z, w, d, hgt, ry, pitched = true) => {
    const y = hGrid(x, z) - 0.6;
    blocks.push({ x, y: y + hgt / 2, z, ry, s: [w, hgt, d], c: WALLS[(rnd() * WALLS.length) | 0] });
    if (pitched) roofs.push({ x, y: y + hgt, z, ry, s: [w * 1.06, (d * 0.42) / 0.75, (d / 0.866) * 1.1], c: [0x8E3B2E, 0x5D6168, 0x7A4A35][(rnd() * 3) | 0] });
  };
  const T = PADS.town;
  for (let gx = -2; gx <= 2; gx++) for (let gz = -2; gz <= 2; gz++) {
    if (rnd() < 0.22 || (gx === 0 && gz === 0)) continue;
    house(T.x + gx * 19 + (rnd() - 0.5) * 4, T.z + gz * 17 + (rnd() - 0.5) * 4, 9 + rnd() * 5, 7 + rnd() * 3, 6 + rnd() * 4, (rnd() < 0.5 ? 0 : Math.PI / 2) + (rnd() - 0.5) * 0.08);
  }
  const B = PADS.base;
  const shed = (x, z, L, Wd, H, ry) => {
    const y = hGrid(x, z) - 0.6;
    sheds.push({ x, y: y + H / 2, z, ry, s: [L, H, Wd], c: [0x9EA39A, 0x8E9A86, 0xA8A79C][(rnd() * 3) | 0] });
    shedRoofs.push({ x, y: y + H, z, ry, s: [L * 1.02, Wd * 0.32, (Wd / 2) * 1.04], c: 0x7F877A });
  };
  shed(B.x - 18, B.z - 18, 34, 16, 9, 0.05); shed(B.x - 18, B.z + 6, 34, 16, 9, 0.05); shed(B.x + 22, B.z - 22, 26, 14, 8, Math.PI / 2);
  for (let i = 0; i < 5; i++) house(B.x + 10 + i * 8.5, B.z + 24, 6.5, 14, 4.2, Math.PI / 2 + 0.02, false);
  house(B.x + 28, B.z + 2, 12, 10, 7, 0, false);
  const F = PADS.final;
  house(F.x - 9, F.z + 4, 11, 8, 7, 0.4); house(F.x + 10, F.z - 6, 8, 7, 5.5, 0.4, false);
  const D = PADS.drop;
  house(D.x + 12, D.z - 8, 9, 7, 5, -0.3);
  for (let i = 0; i < 12; i++) { // lone farmhouses
    let x = 0, z = 0;
    for (let tries = 0; tries < 60; tries++) {
      x = (rnd() * 2 - 1) * R * 0.85; z = (rnd() * 2 - 1) * R * 0.85;
      const h = hGrid(x, z);
      if (h > 6 && h < 55 && !nearPad(x, z, 25) && Math.abs(hGrid(x + 6, z) - h) < 2 && Math.abs(hGrid(x, z + 6) - h) < 2) break;
    }
    house(x, z, 8 + rnd() * 4, 6 + rnd() * 3, 5 + rnd() * 2, rnd() * 3.14);
  }
  const Po = PADS.port, CC = [0x9E3B2B, 0x2F5D8A, 0x3F6B3A, 0xC46A2B, 0x6E7378, 0xB89B3A, 0x7A2F2A];
  for (let row = 0; row < 6; row++) for (let ci = 0; ci < 4; ci++) {
    if (rnd() < 0.18) continue;
    const n = rnd() < 0.5 ? 2 : 1;
    for (let s = 0; s < n; s++) conts.push({ x: Po.x - 22 + ci * 13.6 + (row > 2 ? 3 : 0), y: Po.h + 0.7 + s * 2.62, z: Po.z - 14 + row * 4.3 + (row > 2 ? 4 : 0), ry: (rnd() - 0.5) * 0.04, s: [12, 2.6, 2.4], c: CC[(rnd() * CC.length) | 0] });
  }
  shed(Po.x + 30, Po.z - 2, 22, 14, 8, Math.PI / 2);

  const flatM = Mat({ color: 0x8C8880 });
  inst(new THREE.BoxGeometry(1, 1, 1), [Mat({ map: winTex }), Mat({ map: winTex }), flatM, flatM, Mat({ map: winTex }), Mat({ map: winTex })], blocks, { color: true });
  const prism = new THREE.CylinderGeometry(0.5, 0.5, 1, 3).rotateZ(-Math.PI / 2).rotateX(-Math.PI / 2).translate(0, 0.25, 0);
  inst(prism, Mat({ flatShading: true, roughness: 0.8 }), roofs, { color: true });
  const corrM = Mat({ map: corrTex, roughness: 0.6, metalness: 0.25 });
  inst(new THREE.BoxGeometry(1, 1, 1), corrM, sheds, { color: true });
  inst(new THREE.CylinderGeometry(1, 1, 1, 18, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), corrM, shedRoofs, { color: true });
  inst(new THREE.BoxGeometry(1, 1, 1), corrM, conts, { color: true });

  // Watchtowers and trucks: one instanced mesh per part
  function prefab(parts, places) {
    parts.forEach(pt => {
      const offs = pt.offs || [[0, 0, 0]], m = new THREE.InstancedMesh(pt.g, pt.m, places.length * offs.length);
      let n = 0;
      places.forEach(pl => offs.forEach(o => {
        dummy.position.set(o[0], o[1], o[2]).applyAxisAngle(THREE.Object3D.DEFAULT_UP, pl.ry || 0).add(new THREE.Vector3(pl.x, pl.y, pl.z));
        dummy.rotation.set(0, pl.ry || 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
        m.setMatrixAt(n, dummy.matrix);
        if (pt.tint) m.setColorAt(n, col.set(pl.c ?? 0xffffff));
        n++;
      }));
      m.castShadow = m.receiveShadow = shadows; scene.add(m);
    });
  }
  const towers = [[B.x - 46, B.z - 44], [B.x + 46, B.z + 40], [T.x + 46, T.z - 42], [Po.x - 34, Po.z - 26], [D.x - 20, D.z + 18]]
    .map(([x, z]) => ({ x, y: hGrid(x, z) - 0.3, z, ry: rnd() * 3.14 }));
  const wood = Mat({ color: 0x6B5844 });
  prefab([
    { g: new THREE.BoxGeometry(0.5, 13, 0.5), m: wood, offs: [[-2.2, 6.5, -2.2], [2.2, 6.5, -2.2], [-2.2, 6.5, 2.2], [2.2, 6.5, 2.2]] },
    { g: new THREE.BoxGeometry(6.4, 0.5, 6.4), m: wood, offs: [[0, 12.6, 0]] },
    { g: new THREE.BoxGeometry(5, 2.8, 5), m: Mat({ map: winTex, color: 0xB9A58E }), offs: [[0, 14.3, 0]] },
    { g: new THREE.BoxGeometry(6.8, 0.45, 6.8), m: Mat({ color: 0x55504A }), offs: [[0, 15.9, 0]] },
  ], towers);
  const trucks = [];
  ROADS.forEach(([a, b], i) => {
    if (i > 4) return;
    const tt = 0.35 + rnd() * 0.3, x = a.x + (b.x - a.x) * tt, z = a.z + (b.z - a.z) * tt;
    trucks.push({ x: x + wig(x, z), y: hGrid(x + wig(x, z), z), z, ry: Math.atan2(-(b.z - a.z), b.x - a.x), c: [0x55613A, 0xB5A27A, 0x8A4B32, 0x3D4A5C][i % 4] });
  });
  trucks.push({ x: B.x + 4, y: B.h, z: B.z + 2, ry: 0.3, c: 0x55613A }, { x: B.x + 10, y: B.h, z: B.z + 6, ry: 0.35, c: 0x55613A });
  prefab([
    { g: new THREE.BoxGeometry(5.6, 1.4, 2.5), m: Mat({ roughness: 0.6, metalness: 0.2 }), tint: true, offs: [[0, 1.3, 0]] },
    { g: new THREE.BoxGeometry(2.6, 1.2, 2.3), m: Mat({ roughness: 0.6, metalness: 0.2 }), tint: true, offs: [[-0.6, 2.5, 0]] },
    { g: new THREE.BoxGeometry(4.4, 0.9, 2.7), m: Mat({ color: 0x222222 }), offs: [[0, 0.45, 0]] },
  ], trucks);

  /* ---------------- Sky life: clouds, transport plane, parachutes, airdrop ---------------- */
  const clouds = Array.from({ length: small ? 9 : 16 }, () => {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex, transparent: true, depthWrite: false, opacity: 0.88 }));
    const a = rnd() * 6.28, r = 150 + rnd() * 750;
    sp.position.set(Math.cos(a) * r, 190 + rnd() * 140, Math.sin(a) * r);
    const s = 180 + rnd() * 160; sp.scale.set(s, s * 0.5, 1);
    scene.add(sp); return sp;
  });
  const plane = new THREE.Group();
  const pm = Mat({ color: 0xC4C8CC, metalness: 0.35, roughness: 0.55 }), pdk = Mat({ color: 0x59616B });
  const add = (g, m, x, y, z) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); plane.add(o); return o; };
  add(new THREE.CylinderGeometry(2.1, 1.5, 34, 14).rotateZ(Math.PI / 2), pm, 0, 0, 0);
  add(new THREE.SphereGeometry(2.1, 14, 10).scale(1.7, 1, 1), pm, 17, 0, 0);
  add(new THREE.BoxGeometry(6.5, 0.5, 42), pm, 2, 0.8, 0);
  add(new THREE.BoxGeometry(5, 7, 0.5), pm, -15, 4, 0);
  add(new THREE.BoxGeometry(3.5, 0.4, 13), pm, -15, 1.4, 0);
  [-13, -7, 7, 13].forEach(z => add(new THREE.CylinderGeometry(0.9, 0.9, 4, 10).rotateZ(Math.PI / 2), pdk, 3.5, -0.3, z));
  scene.add(plane);
  const PA = new THREE.Vector3(-720, 200, 150), PB = new THREE.Vector3(720, 200, -330), pdir = PB.clone().sub(PA);
  plane.rotation.y = Math.atan2(-pdir.z, pdir.x);

  const chutes = 5;
  const canopy = new THREE.InstancedMesh(new THREE.SphereGeometry(3, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.55, 1), Mat({ map: canopyTex, side: THREE.DoubleSide }), chutes + 1);
  const bodies = new THREE.InstancedMesh(new THREE.BoxGeometry(0.8, 1.9, 0.6), Mat({ color: 0x3E4A33 }), chutes);
  scene.add(canopy, bodies);
  const crateM = Mat({ map: crateTex });
  const crate = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.6, 2.6), crateM);
  crate.position.set(D.x, D.h + 1.0, D.z); crate.rotation.y = 0.4; crate.castShadow = shadows;
  const fallCrate = new THREE.Mesh(crate.geometry, crateM);
  scene.add(crate, fallCrate);

  // Red smoke from the landed airdrop (soft point sprites)
  const SM = small ? 40 : 70, smPos = new Float32Array(SM * 3), smLife = new Float32Array(SM), smSeed = new Float32Array(SM);
  for (let i = 0; i < SM; i++) { smLife[i] = i / SM; smSeed[i] = rnd(); }
  const smGeo = new THREE.BufferGeometry();
  smGeo.setAttribute('position', new THREE.BufferAttribute(smPos, 3).setUsage(THREE.DynamicDrawUsage));
  smGeo.setAttribute('life', new THREE.BufferAttribute(smLife, 1).setUsage(THREE.DynamicDrawUsage));
  const smMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { map: { value: puffTex }, scale: { value: 400 } },
    vertexShader: 'attribute float life; varying float vL; uniform float scale; void main(){ vL = life; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = (3.0 + life * 16.0) * scale / -mv.z; gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform sampler2D map; varying float vL; void main(){ vec4 t = texture2D(map, gl_PointCoord); vec3 c = mix(vec3(0.91,0.24,0.17), vec3(0.86,0.6,0.55), vL); gl_FragColor = vec4(c, t.a * (1.0 - vL) * 0.8); }',
  });
  const smoke = new THREE.Points(smGeo, smMat);
  smoke.frustumCulled = false;
  scene.add(smoke);

  /* ---------------- The zone ---------------- */
  const zoneMat = (rgb, a) => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { t: { value: 0 }, op: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float t; uniform float op; varying vec2 vUv; void main(){ float s = 0.5 + 0.5 * sin(vUv.x * 900.0 + vUv.y * 40.0 - t * 3.0); float a = (${a} + 0.1 * s) * (1.0 - smoothstep(0.3, 1.0, vUv.y)) * op; gl_FragColor = vec4(${rgb}, a); }`,
  });
  const zoneGeo = new THREE.CylinderGeometry(1, 1, 360, 160, 1, true).translate(0, 140, 0);
  const zone = new THREE.Mesh(zoneGeo, zoneMat('0.25,0.6,1.0', '0.24'));
  const safe = new THREE.Mesh(zoneGeo, zoneMat('1.0,1.0,1.0', '0.12'));
  zone.position.set(F.x, 0, F.z); safe.position.copy(zone.position);
  zone.renderOrder = safe.renderOrder = 2;
  scene.add(zone, safe);

  /* ---------------- Camera shots (one per section) ---------------- */
  const at = (p, dy) => new THREE.Vector3(p.x, p.h + dy, p.z);
  const SHOTS = [
    { p: new THREE.Vector3(-390, 250, 370), t: new THREE.Vector3(0, 30, 0) },
    { p: new THREE.Vector3(T.x - 85, T.h + 62, T.z + 105), t: at(T, 6) },
    { p: new THREE.Vector3(Po.x + 72, Po.h + 34, Po.z + 58), t: at(Po, 4) },
    { p: new THREE.Vector3(0, 700, 1), t: new THREE.Vector3(0, 0, 0) },
    { p: new THREE.Vector3(240, 170, -250), t: at(F, 12) },
    { p: new THREE.Vector3(D.x + 40, D.h + 20, D.z + 36), t: at(D, 6) },
    { p: new THREE.Vector3(F.x + 78, F.h + 58, F.z + 74), t: at(F, 2) },
  ];
  const SH = SHOTS.length;

  /* ---------------- Map labels (projects) + minimap + compass ---------------- */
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
    const n = 150, g = (mapImg = document.createElement('canvas')).getContext('2d');
    mapImg.width = mapImg.height = n;
    const img = g.createImageData(n, n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = (i / n * 2 - 1) * MR, z = (j / n * 2 - 1) * MR, h = hGrid(x, z);
      let c = [63, 134, 173];
      if (h >= 0.6) {
        if (h < 3.4) c = [214, 199, 160];
        else if (nearPad(x, z, -6)) c = [176, 170, 156];
        else if (roadDist(x + wig(x, z), z) < 4.5) c = [158, 148, 126];
        else if (h > 62) c = [152, 148, 140];
        else c = fbm(x * 0.011 + 31, z * 0.011 - 17, 3) > 0.52 ? [72, 100, 52] : [122, 142, 78];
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
    const W = mm.width, k = W / (2 * MR), px = x => (x / MR * 0.5 + 0.5) * W;
    mctx.clearRect(0, 0, W, W);
    mctx.drawImage(mapImg, 0, 0, W, W);
    mctx.lineWidth = Math.max(1.5, W / 90);
    mctx.strokeStyle = 'rgba(64,160,255,.95)'; mctx.beginPath(); mctx.arc(px(F.x), px(F.z), zr * k, 0, 6.2832); mctx.stroke();
    mctx.strokeStyle = '#fff'; mctx.beginPath(); mctx.arc(px(F.x), px(F.z), sr * k, 0, 6.2832); mctx.stroke();
    mctx.save(); mctx.translate(px(camera.position.x), px(camera.position.z)); mctx.rotate(yawRad);
    const u = W / 26; mctx.fillStyle = '#FFC83D'; mctx.strokeStyle = '#1b1b1b'; mctx.lineWidth = Math.max(1, W / 120);
    mctx.beginPath(); mctx.moveTo(0, -u); mctx.lineTo(u * 0.7, u * 0.8); mctx.lineTo(0, u * 0.35); mctx.lineTo(-u * 0.7, u * 0.8); mctx.closePath(); mctx.fill(); mctx.stroke();
    mctx.restore();
  }

  /* ---------------- Loop ---------------- */
  const clock = new THREE.Clock();
  const pos = new THREE.Vector3(), tgt = new THREE.Vector3(), dir = new THREE.Vector3(), v3 = new THREE.Vector3(), lastFocus = new THREE.Vector3(1e9, 0, 0);
  let sp = Math.min(SH - 1, S.scenePos || 0), mx = 0, my = 0, tmx = 0, tmy = 0, sized = false, dirty = true, first = true, frames = 0, acc = 0, tick = 0, lastHalf = 0;
  addEventListener('pointermove', e => { tmx = e.clientX / innerWidth - 0.5; tmy = e.clientY / innerHeight - 0.5; }, { passive: true });
  addEventListener('resize', () => { sized = false; dirty = true; }, { passive: true });

  function layout() {
    const w = innerWidth, h = innerHeight, aspect = w / h;
    renderer.setSize(w, h, false);
    camera.aspect = aspect; camera.fov = aspect < 0.8 ? 62 : 50; camera.updateProjectionMatrix();
    SHOTS[3].p.y = (R * 1.1) / Math.tan(camera.fov * Math.PI / 360) / Math.min(1, aspect);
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
      sp += (target - sp) * Math.min(1, dt * 2.8);
      mx += (tmx - mx) * Math.min(1, dt * 2); my += (tmy - my) * Math.min(1, dt * 2);
    }

    // Camera: fly between the section shots with a lift in the middle
    const i = Math.min(SH - 2, Math.floor(sp)), k = ease(clamp01((sp - i - 0.08) / 0.84));
    pos.lerpVectors(SHOTS[i].p, SHOTS[i + 1].p, k);
    tgt.lerpVectors(SHOTS[i].t, SHOTS[i + 1].t, k);
    pos.y += Math.sin(k * Math.PI) * 45;
    if (!reduce) { pos.x += Math.sin(t * 0.13) * 5 + mx * 16; pos.y += Math.sin(t * 0.19) * 2.5 - my * 9; pos.z += Math.cos(t * 0.11) * 5; }
    const ground = hGrid(pos.x, pos.z) + 9;
    if (pos.y < ground) pos.y = ground;
    camera.position.copy(pos); camera.lookAt(tgt);
    sky.position.copy(pos);
    scene.fog.near = Math.max(380, pos.y * 1.1); scene.fog.far = Math.max(1500, pos.y * 2.4);

    // Sun shadows follow what the camera looks at (re-rendered only when that moves)
    const half = Math.min(420, Math.max(110, pos.distanceTo(tgt) * 0.9));
    if (tgt.distanceTo(lastFocus) > 2 || Math.abs(half - lastHalf) > 8) {
      lastFocus.copy(tgt); lastHalf = half;
      sun.target.position.copy(tgt); sun.position.copy(tgt).addScaledVector(sunDir, 500);
      if (shadows) {
        const sc = sun.shadow.camera; sc.left = sc.bottom = -half; sc.right = sc.top = half; sc.updateProjectionMatrix();
        renderer.shadowMap.needsUpdate = true;
      }
    }

    // The zone closes in from the map section to the final circle
    const zr = lerp(430, 48, ease(clamp01((sp - 2.6) / 3.2))), sr = lerp(300, 30, ease(clamp01((sp - 2.2) / 3.0)));
    zone.scale.set(zr, 1, zr); safe.scale.set(sr, 1, sr);
    zone.material.uniforms.t.value = safe.material.uniforms.t.value = t;
    const zop = ss(sp, 2.3, 2.9);
    zone.material.uniforms.op.value = safe.material.uniforms.op.value = zop;
    zone.visible = safe.visible = zop > 0.01;

    // Plane, parachutes, airdrop, smoke, clouds
    const tt = reduce ? 0.35 : t;
    const u = (tt / 38) % 1;
    plane.position.lerpVectors(PA, PB, u);
    for (let c = 0; c < chutes; c++) {
      const age = ((tt + c * 5.3) % 26) / 26, base = 0.18 + c * 0.11;
      dummy.position.lerpVectors(PA, PB, base).add(v3.set(Math.sin(c * 2.1) * 26, 0, Math.cos(c * 1.7) * 26));
      dummy.position.y = 185 - age * 150; dummy.position.x += age * 18;
      dummy.rotation.set(Math.sin(tt + c) * 0.08, 0, Math.cos(tt * 0.8 + c) * 0.08); dummy.scale.setScalar(1);
      dummy.updateMatrix(); canopy.setMatrixAt(c, dummy.matrix);
      dummy.position.y -= 5.2; dummy.updateMatrix(); bodies.setMatrixAt(c, dummy.matrix);
    }
    const fa = ((tt / 24) % 1);
    fallCrate.position.set(D.x + 30 - fa * 20, D.h + 175 - fa * 150, D.z - 20);
    fallCrate.rotation.set(Math.sin(tt) * 0.1, tt * 0.3, 0);
    dummy.position.copy(fallCrate.position).add(v3.set(0, 6.5, 0)); dummy.rotation.set(0, tt * 0.3, 0); dummy.scale.setScalar(1.6);
    dummy.updateMatrix(); canopy.setMatrixAt(chutes, dummy.matrix);
    canopy.instanceMatrix.needsUpdate = true; bodies.instanceMatrix.needsUpdate = true;
    for (let s = 0; s < SM; s++) {
      let L = smLife[s] + (reduce ? 0 : dt / 5.5);
      if (L > 1) L -= 1;
      smLife[s] = L;
      const q = smSeed[s] * 6.28;
      smPos[s * 3] = D.x + Math.cos(q) * 1.4 * (1 + L * 4) + L * 22;
      smPos[s * 3 + 1] = D.h + 1.5 + L * 40;
      smPos[s * 3 + 2] = D.z + Math.sin(q) * 1.4 * (1 + L * 4) - L * 6;
    }
    smGeo.attributes.position.needsUpdate = true; smGeo.attributes.life.needsUpdate = true;
    const cop = 0.88 * (1 - ss(pos.y, 330, 520));
    clouds.forEach((c, j) => { c.material.opacity = cop; c.visible = cop > 0.01; if (!reduce) { c.position.x += dt * (2 + (j % 4)); if (c.position.x > 1000) c.position.x = -1000; } });

    // HUD: map labels, compass, minimap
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

    if (first) { first = false; canvas.classList.add('ready'); document.documentElement.classList.add('webgl-on'); }
    if (!reduce && ++frames === 90) {
      if (acc / 90 > 0.026 && dpr > 1) { dpr = Math.max(1, dpr - 0.25); renderer.setPixelRatio(dpr); sized = false; }
      frames = 0; acc = 0;
    } else acc += dt;
  });
}
