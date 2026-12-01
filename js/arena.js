/* MOHIT // Battle Arena — 3D sky arena driven by scroll (Three.js, instanced = few draw calls) */
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js';

const canvas = document.getElementById('arena');
const state = window.__arena = window.__arena || { progress: 0, stage: 0 };
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const small = Math.min(innerWidth, innerHeight) < 700 || (navigator.hardwareConcurrency || 8) <= 4;

let renderer = null;
try {
  renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: (devicePixelRatio || 1) < 2, powerPreference: 'high-performance' });
} catch (e) { /* No WebGL: the CSS sky fallback stays visible */ }
if (renderer) { try { init(); } catch (e) { console.warn('Arena disabled:', e); } }

function init() {
  let dpr = Math.min(devicePixelRatio || 1, small ? 1.5 : 1.75);
  renderer.setPixelRatio(dpr);
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xE2F4FF, 45, 175);
  const camera = new THREE.PerspectiveCamera(55, 1, 0.5, 260);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xffd7a1, 1.35));
  const sun = new THREE.DirectionalLight(0xffffff, 1.9);
  sun.position.set(30, 60, 25);
  scene.add(sun);

  /* ---- Cel-shaded materials + ink outlines ---- */
  const grad = new THREE.DataTexture(new Uint8Array([105, 180, 255]), 3, 1, THREE.RedFormat);
  grad.minFilter = grad.magFilter = THREE.NearestFilter;
  grad.needsUpdate = true;
  const mats = {};
  const toon = c => mats[c] || (mats[c] = new THREE.MeshToonMaterial({ color: c, gradientMap: grad }));
  const ink = new THREE.MeshBasicMaterial({ color: 0x1B1530, side: THREE.BackSide });

  const V = (a) => new THREE.Vector3(...a);
  const M = (p = [0, 0, 0], r = [0, 0, 0], s = 1) => new THREE.Matrix4().compose(
    V(p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), typeof s === 'number' ? V([s, s, s]) : V(s));

  let seed = 1337;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const R = (a, b) => a + (b - a) * rnd();

  /* Static prefab -> one InstancedMesh per part (+ one per outline) */
  function prefab(parts, places) {
    const white = new THREE.Color();
    parts.forEach(part => {
      const local = M(part.p, part.r, part.s ?? 1);
      const im = new THREE.InstancedMesh(part.g, part.m || toon(part.tint ? 0xffffff : part.c), places.length);
      const ol = part.o ? new THREE.InstancedMesh(part.g, ink, places.length) : null;
      const grow = part.o ? M([0, 0, 0], [0, 0, 0], part.o) : null;
      places.forEach((pl, i) => {
        const w = M(pl.p, pl.r, pl.s ?? 1).multiply(local);
        im.setMatrixAt(i, w);
        if (part.tint) im.setColorAt(i, white.set(pl.tint ?? part.c));
        if (ol) ol.setMatrixAt(i, w.clone().multiply(grow));
      });
      scene.add(im);
      if (ol) scene.add(ol);
    });
  }

  /* ---- Geometry (shared) ---- */
  const G = {
    top: new THREE.CylinderGeometry(1, 0.94, 0.5, 8),
    mid: new THREE.CylinderGeometry(0.94, 0.7, 0.5, 8),
    rock: new THREE.ConeGeometry(0.7, 1.6, 8),
    blade: new THREE.BoxGeometry(0.7, 7, 0.22),
    tip: new THREE.ConeGeometry(0.5, 1.4, 4),
    guard: new THREE.BoxGeometry(2.8, 0.45, 0.6),
    grip: new THREE.CylinderGeometry(0.22, 0.22, 1.6, 8),
    gem: new THREE.OctahedronGeometry(1, 0),
    shield: new THREE.CylinderGeometry(2.4, 2.4, 0.45, 6),
    rim: new THREE.CylinderGeometry(2.8, 2.8, 0.3, 6),
    coin: new THREE.CylinderGeometry(0.75, 0.75, 0.16, 16),
    puff: new THREE.IcosahedronGeometry(1, 1),
    pole: new THREE.CylinderGeometry(0.12, 0.12, 6, 6),
    flag: new THREE.PlaneGeometry(2.6, 1.6),
  };

  /* ---- Camera flight path (scroll 0 -> 1) ---- */
  const path = new THREE.CatmullRomCurve3([
    [0, 7, 36], [5, 9, 0], [-7, 11, -40], [7, 8, -80], [-6, 12, -120], [6, 9, -160], [-5, 11, -200], [0, 9, -236],
  ].map(V));

  /* ---- Floating islands with swords, flags and shields ---- */
  const islands = [{ p: [-2, -1, -26], s: 9 }];
  for (let i = 0; i < 18; i++) {
    const side = i % 2 ? 1 : -1;
    islands.push({ p: [side * R(19, 34), R(-8, 2), 18 - i * 14.5], s: R(3.2, 7) });
  }
  for (let i = 0; i < 7; i++) islands.push({ p: [R(-10, 10), R(-22, -17), -10 - i * 34], s: R(4, 8) });

  prefab([
    { g: G.top, c: 0x6EDB83, s: [1, 1.6, 1], o: [1.05, 1.25, 1.05] },
    { g: G.mid, c: 0xE6A862, p: [0, -0.8, 0], s: [1, 1.6, 1] },
    { g: G.rock, c: 0xB8825A, p: [0, -2.4, 0], r: [Math.PI, 0, 0], s: [1, 1.4, 1] },
  ], islands.map(it => ({ p: it.p, r: [0, R(0, 6.28), 0], s: [it.s, Math.max(1, it.s * 0.55), it.s] })));

  const swords = [
    { p: [-4.5, -0.6, -26], r: [0, 0.3, 0.55], s: 2.1 },
    { p: [0.5, -0.6, -26], r: [0, -0.3, -0.55], s: 2.1 },
  ];
  islands.slice(1).forEach((it, i) => {
    if (i % 3 === 2) return;
    swords.push({ p: [it.p[0] + R(-1, 1), it.p[1] + 0.1, it.p[2] + R(-1, 1)], r: [R(-0.2, 0.2), R(0, 3), (it.p[0] > 0 ? 1 : -1) * R(0.1, 0.45)], s: R(0.8, 1.5) });
  });
  prefab([
    { g: G.blade, c: 0xEEF4FB, p: [0, 3, 0], o: [1.22, 1.03, 1.7] },
    { g: G.tip, c: 0xEEF4FB, p: [0, -1.2, 0], r: [Math.PI, Math.PI / 4, 0], s: [1, 1, 0.45] },
    { g: G.guard, c: 0xFFC531, p: [0, 6.7, 0], o: [1.08, 1.4, 1.35] },
    { g: G.grip, c: 0xFF3B3B, p: [0, 7.7, 0], o: [1.4, 1.05, 1.4] },
    { g: G.gem, c: 0xFFC531, p: [0, 8.9, 0], s: 0.5, o: 1.25 },
  ], swords);

  const flags = islands.slice(1).filter((_, i) => i % 3 === 1).map((it, i) => ({
    p: [it.p[0] - 1.5, it.p[1] + 3, it.p[2]], r: [0, R(-0.6, 0.6), 0], tint: [0xFF3B3B, 0x2F6BFF, 0xFFC531, 0x8B5CF6][i % 4],
  }));
  prefab([
    { g: G.pole, c: 0x4A4363 },
    { g: G.flag, c: 0xFF3B3B, tint: true, p: [1.35, 2, 0], m: new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: grad, side: THREE.DoubleSide }) },
  ], flags);

  prefab([
    { g: G.rim, c: 0xFFC531, o: [1.05, 1.3, 1.05] },
    { g: G.shield, c: 0xFF3B3B, tint: true, p: [0, 0.2, 0] },
    { g: G.gem, c: 0xFFFFFF, p: [0, 0.6, 0], s: [0.7, 0.5, 0.7] },
  ], [
    { p: [-2, 5.2, -23.5], r: [1.45, 0, 0], s: 1.5, tint: 0xFF3B3B },
    { p: [22, 9, -58], r: [1.3, 0.4, 0.2], tint: 0x2F6BFF },
    { p: [-20, 12, -128], r: [1.3, -0.5, -0.2], tint: 0xFF3B3B },
    { p: [18, 7, -190], r: [1.35, 0.3, 0], tint: 0x8B5CF6 },
  ]);

  /* ---- Animated: skill crystals, coin trail, clouds, portal ---- */
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const gemColors = [0x8B5CF6, 0x2F6BFF, 0xFF8A00, 0x22C86F, 0xFF4FA3];
  const gems = Array.from({ length: 14 }, (_, i) => ({
    x: (i % 2 ? 1 : -1) * R(12, 20), y: R(6, 15), z: 12 - i * 17.5, s: R(0.9, 1.8), ph: R(0, 6.28),
  }));
  const gemMesh = new THREE.InstancedMesh(G.gem, toon(0xffffff), gems.length);
  const gemLine = new THREE.InstancedMesh(G.gem, ink, gems.length);
  gems.forEach((g, i) => gemMesh.setColorAt(i, color.set(gemColors[i % gemColors.length])));
  scene.add(gemMesh, gemLine);

  const coinN = small ? 26 : 40;
  const coins = Array.from({ length: coinN }, (_, i) => {
    const pt = path.getPointAt(Math.min(0.98, 0.02 + i / coinN));
    return { x: pt.x + Math.sin(i * 0.7) * 5, y: pt.y - 6.5 + Math.sin(i * 0.4), z: pt.z, ph: i * 0.35 };
  });
  const coinMesh = new THREE.InstancedMesh(G.coin, toon(0xFFC531), coinN);
  const coinLine = new THREE.InstancedMesh(G.coin, ink, coinN);
  scene.add(coinMesh, coinLine);

  const puffs = [[0, 0, 0, 3], [2.7, -0.5, 0.4, 2.2], [-2.6, -0.6, -0.3, 2.3], [1, 1.3, 0.2, 2]];
  const clouds = Array.from({ length: small ? 10 : 18 }, () => ({
    x: R(-70, 70), y: rnd() < 0.7 ? R(14, 32) : R(-26, -16), z: R(30, -250), v: R(0.4, 1.2), s: R(0.8, 1.6),
  }));
  const cloudMesh = new THREE.InstancedMesh(G.puff, toon(0xffffff), clouds.length * puffs.length);
  scene.add(cloudMesh);

  const portal = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(6, 0.9, 10, 48), toon(0xFFC531));
  const ringLine = new THREE.Mesh(ring.geometry, ink);
  ringLine.scale.setScalar(1.035);
  ring.add(ringLine);
  const core = new THREE.Mesh(new THREE.CircleGeometry(5.2, 40), new THREE.MeshBasicMaterial({ color: 0xFF4FA3, transparent: true, opacity: 0.55 }));
  portal.add(ring, core);
  portal.position.set(0, 8, -262);
  scene.add(portal);

  function animate(t) {
    gems.forEach((g, i) => {
      dummy.position.set(g.x, g.y + Math.sin(t * 1.4 + g.ph) * 0.7, g.z);
      dummy.rotation.set(0, t * 0.8 + g.ph, 0.25);
      dummy.scale.set(g.s, g.s * 1.8, g.s);
      dummy.updateMatrix(); gemMesh.setMatrixAt(i, dummy.matrix);
      dummy.scale.multiplyScalar(1.12); dummy.updateMatrix(); gemLine.setMatrixAt(i, dummy.matrix);
    });
    dummy.rotation.order = 'YXZ';
    coins.forEach((c, i) => {
      dummy.position.set(c.x, c.y + Math.sin(t * 2 + c.ph) * 0.3, c.z);
      dummy.rotation.set(Math.PI / 2, t * 2.2 + c.ph, 0);
      dummy.scale.setScalar(1); dummy.updateMatrix(); coinMesh.setMatrixAt(i, dummy.matrix);
      dummy.scale.set(1.14, 1.4, 1.14); dummy.updateMatrix(); coinLine.setMatrixAt(i, dummy.matrix);
    });
    dummy.rotation.order = 'XYZ'; dummy.rotation.set(0, 0, 0);
    let k = 0;
    clouds.forEach(c => {
      const x = ((c.x + t * c.v + 80) % 160 + 160) % 160 - 80;
      puffs.forEach(p => {
        dummy.position.set(x + p[0] * c.s, c.y + p[1] * c.s, c.z + p[2] * c.s);
        dummy.scale.setScalar(p[3] * c.s);
        dummy.updateMatrix(); cloudMesh.setMatrixAt(k++, dummy.matrix);
      });
    });
    gemMesh.instanceMatrix.needsUpdate = gemLine.instanceMatrix.needsUpdate = true;
    coinMesh.instanceMatrix.needsUpdate = coinLine.instanceMatrix.needsUpdate = true;
    cloudMesh.instanceMatrix.needsUpdate = true;
    ring.rotation.z = t * 0.6;
    core.material.opacity = 0.45 + Math.sin(t * 2) * 0.12;
  }

  /* ---- Loop: smooth scroll follow, pointer parallax, hit shake, adaptive DPR ---- */
  const clock = new THREE.Clock();
  const pos = new THREE.Vector3(), tan = new THREE.Vector3(), look = new THREE.Vector3();
  let sp = state.progress, mx = 0, my = 0, tmx = 0, tmy = 0;
  let sized = false, dirty = true, frames = 0, acc = 0, first = true, lastP = -1;
  addEventListener('pointermove', e => { tmx = e.clientX / innerWidth - 0.5; tmy = e.clientY / innerHeight - 0.5; }, { passive: true });
  addEventListener('resize', () => { sized = false; dirty = true; }, { passive: true });

  function resize() {
    const w = innerWidth, h = innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w < 700 ? 70 : 55;
    camera.updateProjectionMatrix();
    sized = true;
  }

  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;
    if (!sized) resize();
    const p = state.progress;
    if (reduce) {
      if (!dirty && Math.abs(p - lastP) < 1e-4) return;
      sp = p; lastP = p; dirty = false;
      animate(0);
    } else {
      sp += (p - sp) * Math.min(1, dt * 3.2);
      mx += (tmx - mx) * Math.min(1, dt * 3);
      my += (tmy - my) * Math.min(1, dt * 3);
      animate(t);
    }
    path.getPointAt(sp, pos);
    path.getTangentAt(sp, tan);
    camera.position.set(pos.x + mx * 2.4, pos.y - my * 1.6, pos.z);
    look.copy(pos).addScaledVector(tan, 12);
    look.x += mx * 3; look.y -= 2.4;
    const since = performance.now() - (state.hit || -1e9);
    if (!reduce && since < 220) {
      const k = (1 - since / 220) * 0.3;
      camera.position.x += (Math.random() - 0.5) * k;
      camera.position.y += (Math.random() - 0.5) * k;
    }
    camera.lookAt(look);
    renderer.render(scene, camera);

    if (first) {
      first = false;
      canvas.classList.add('ready');
      document.documentElement.classList.add('webgl-on');
    }
    if (!reduce && ++frames === 90) {
      if (acc / 90 > 0.024 && dpr > 1) { dpr = Math.max(1, dpr - 0.25); renderer.setPixelRatio(dpr); sized = false; }
      frames = 0; acc = 0;
    } else acc += dt;
  });
}
