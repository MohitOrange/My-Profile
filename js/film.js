/* MOHIT // THE FILM — a scroll-driven battle movie played out on the island.
   Everything is a pure function of film time t (0..1 from scroll), so scrubbing back and forth always works.
   Actors: hero soldier, 10 "skill" enemies, dirt bike, boat, rifle. FX: explosions, fire, smoke, dust, wake. */
import * as THREE from 'three';

export function createFilm(ctx) {
  const { scene, camera, hGrid, SHADOWS, TIER, Mat, canvasTex, merge, plane, props, ROUTE, reduce } = ctx;
  const { lerp, smoothstep: ss } = THREE.MathUtils;
  const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
  const ease = k => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
  const eOut = k => 1 - Math.pow(1 - k, 3), eIn = k => k * k * k;
  const seg = (u, a, b) => clamp01((u - a) / (b - a));
  const R = Math.random;
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const gy = (x, z) => hGrid(x, z);

  /* ---------------- Timeline (shared with main.js through window.FILM) ---------------- */
  const SC = window.FILM.SCENES, TOTAL = SC.reduce((a, s) => a + s[1], 0), RANGE = {};
  { let acc = 0; for (const [n, w] of SC) { RANGE[n] = [acc / TOTAL, (acc + w) / TOTAL]; acc += w; } }
  const local = (t, n) => clamp01((t - RANGE[n][0]) / (RANGE[n][1] - RANGE[n][0]));
  const at = (n, u) => RANGE[n][0] + (RANGE[n][1] - RANGE[n][0]) * u;
  const sceneAt = t => { for (const [n] of SC) if (t <= RANGE[n][1]) return n; return SC[SC.length - 1][0]; };

  /* ---------------- Materials ---------------- */
  const camo = (base, cols) => canvasTex(256, 256, g => {
    g.fillStyle = base; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 110; i++) { g.fillStyle = cols[i % cols.length]; g.beginPath(); g.ellipse(R() * 256, R() * 256, 8 + R() * 28, 5 + R() * 14, R() * 3, 0, 6.283); g.fill(); }
    for (let i = 0; i < 2500; i++) { g.fillStyle = `rgba(0,0,0,${(R() * 0.08).toFixed(3)})`; g.fillRect(R() * 256, R() * 256, 2, 2); }
  }, { repeat: [2, 2] });
  const camoHero = camo('#5b6243', ['#3d442e', '#7c7251', '#2c3125', '#6b6a49']);
  const camoEnemy = camo('#3a3a3c', ['#252527', '#55524f', '#1a1a1c', '#4a2c2a']);
  const worn = canvasTex(256, 256, g => {
    g.drawImage(camoHero.image, 0, 0);
    for (let i = 0; i < 55; i++) {
      const x = R() * 256, y = R() * 256, r = 4 + R() * 16;
      g.fillStyle = `rgba(${(85 + R() * 50) | 0},${(8 + R() * 10) | 0},${(6 + R() * 8) | 0},${(0.45 + R() * 0.4).toFixed(2)})`;
      g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill();
      for (let k = 0; k < 4; k++) { g.beginPath(); g.arc(x + (R() - 0.5) * r * 2.4, y + R() * r * 2, r * (0.2 + R() * 0.3), 0, 6.283); g.fill(); }
    }
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(20,18,15,${(0.2 + R() * 0.3).toFixed(2)})`; g.beginPath(); g.arc(R() * 256, R() * 256, 6 + R() * 20, 0, 6.283); g.fill(); }
  }, { repeat: [2, 2] });
  const faceWorn = canvasTex(128, 128, g => {
    g.fillStyle = '#b98266'; g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(${(90 + R() * 50) | 0},10,8,${(0.35 + R() * 0.4).toFixed(2)})`; g.beginPath(); g.arc(R() * 128, R() * 128, 3 + R() * 9, 0, 6.283); g.fill(); }
    for (let i = 0; i < 30; i++) { g.fillStyle = `rgba(30,25,20,${(0.2 + R() * 0.3).toFixed(2)})`; g.beginPath(); g.arc(R() * 128, R() * 128, 4 + R() * 12, 0, 6.283); g.fill(); }
  });
  const M = {
    cloth: Mat({ map: camoHero, vertexColors: true, roughness: 0.92 }),
    clothWorn: Mat({ map: worn, vertexColors: true, roughness: 0.92 }),
    clothEnemy: Mat({ map: camoEnemy, vertexColors: true, roughness: 0.92 }),
    skin: Mat({ color: 0xB98266, roughness: 0.7 }), skinWorn: Mat({ map: faceWorn, roughness: 0.7 }),
    gear: Mat({ vertexColors: true, roughness: 0.65 }),
  };
  const col3 = hex => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
  const W1 = [1, 1, 1];

  /* ---------------- Soldier (poseable joints, merged segments = few draw calls) ---------------- */
  const cap = (r, len) => new THREE.CapsuleGeometry(r, len, 3, 10).translate(0, -(len / 2 + r * 0.55), 0);
  const B3 = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  function soldier(enemy) {
    const cloth = enemy ? M.clothEnemy : M.cloth;
    const gearC = enemy ? 0x1E1E20 : 0x3B4030, darkC = 0x1C1A18, bootC = enemy ? 0x151414 : 0x2E2620;
    const root = new THREE.Group(), J = {};
    const seg = (parent, parts, mat, name) => { const m = new THREE.Mesh(merge(parts), mat); m.castShadow = SHADOWS && !enemy; m.name = name; parent.add(m); return m; };
    const joint = (parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
    J.hips = joint(root, 0, 0.98, 0);
    seg(J.hips, [{ g: B3(0.34, 0.22, 0.22, 0, -0.02, 0), c: W1 }, { g: B3(0.36, 0.06, 0.25, 0, 0.08, 0), c: col3(darkC) }], cloth);
    J.spine = joint(J.hips, 0, 0.1, 0);
    const torso = [
      { g: new THREE.CapsuleGeometry(0.16, 0.26, 3, 10).scale(1.25, 1, 0.78).translate(0, 0.27, 0), c: W1 },
      { g: B3(0.44, 0.38, 0.32, 0, 0.29, 0.005), c: col3(gearC) },
      { g: B3(0.46, 0.05, 0.34, 0, 0.12, 0.005), c: col3(darkC) },
      { g: B3(0.09, 0.11, 0.06, -0.12, 0.2, 0.165), c: col3(gearC) }, { g: B3(0.09, 0.11, 0.06, 0, 0.2, 0.165), c: col3(gearC) }, { g: B3(0.09, 0.11, 0.06, 0.12, 0.2, 0.165), c: col3(gearC) },
      { g: B3(0.3, 0.4, 0.17, 0, 0.3, -0.23), c: col3(enemy ? 0x2A2A2A : 0x4C4A36) },
      { g: B3(0.2, 0.06, 0.2, 0, 0.5, 0), c: W1 },
    ];
    if (enemy) torso.push({ g: B3(0.07, 0.07, 0.15, 0.22, 0.38, 0), c: col3(0xB3261E) });
    seg(J.spine, torso, cloth);
    J.neck = joint(J.spine, 0, 0.53, 0);
    const mask = enemy ? 0x161616 : 0x2B2D25;
    seg(J.neck, [{ g: new THREE.CylinderGeometry(0.058, 0.064, 0.11, 10).translate(0, 0.03, 0), c: col3(mask) },
      { g: new THREE.SphereGeometry(0.108, 16, 12).scale(0.94, 1.12, 1).translate(0, 0.14, 0.01), c: col3(mask) }], M.gear);
    seg(J.neck, [{ g: B3(0.15, 0.045, 0.03, 0, 0.165, 0.1), c: W1 }], enemy ? M.gear : M.skin);
    seg(J.neck, [{ g: new THREE.SphereGeometry(0.133, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.86, 1.08).translate(0, 0.165, 0), c: col3(enemy ? 0x262628 : 0x4A5236) },
      { g: B3(0.18, 0.045, 0.05, 0, 0.215, 0.115), c: col3(0x111111) }, { g: B3(0.2, 0.025, 0.2, 0, 0.165, 0.01), c: col3(enemy ? 0x202022 : 0x3E452D) }], M.gear);
    for (const sd of [1, -1]) {
      const s = sd > 0 ? 'L' : 'R';
      J['sh' + s] = joint(J.spine, 0.215 * sd, 0.45, 0);
      seg(J['sh' + s], [{ g: cap(0.064, 0.21), c: W1 }, { g: new THREE.SphereGeometry(0.082, 12, 8).scale(1, 0.85, 1).translate(0, -0.02, 0), c: col3(gearC) }], cloth);
      J['el' + s] = joint(J['sh' + s], 0, -0.31, 0);
      seg(J['el' + s], [{ g: cap(0.054, 0.19), c: W1 }, { g: new THREE.SphereGeometry(0.06, 10, 8).scale(0.95, 1.2, 0.85).translate(0, -0.33, 0), c: col3(darkC) }], cloth);
      J['hip' + s] = joint(J.hips, 0.095 * sd, -0.07, 0);
      seg(J['hip' + s], [{ g: cap(0.09, 0.28), c: W1 }, { g: B3(0.05, 0.13, 0.12, 0.085 * sd, -0.24, 0), c: col3(gearC) }], cloth);
      J['kn' + s] = joint(J['hip' + s], 0, -0.45, 0);
      seg(J['kn' + s], [{ g: cap(0.07, 0.29), c: W1 }, { g: B3(0.12, 0.1, 0.06, 0, -0.03, 0.07), c: col3(darkC) },
        { g: B3(0.13, 0.13, 0.29, 0, -0.43, 0.05), c: col3(bootC) }, { g: B3(0.15, 0.04, 0.31, 0, -0.495, 0.05), c: col3(0x111111) }], cloth);
    }
    root.traverse(o => { if (o.isMesh) o.receiveShadow = SHADOWS; });
    scene.add(root);
    return { root, J };
  }
  // Poses: joint -> [x, y, z] euler. Negative x swings arms/legs forward; positive knee x bends.
  const P = {
    stand: { spine: [0.02, 0, 0], neck: [0, 0, 0], shL: [0.05, 0, 0.14], elL: [-0.25, 0, 0], shR: [0.05, 0, -0.14], elR: [-0.25, 0, 0], hipL: [0, 0, 0.04], hipR: [0, 0, -0.04], knL: [0.04, 0, 0], knR: [0.04, 0, 0] },
    hero: { spine: [-0.08, 0, 0], neck: [-0.14, 0.05, 0], shL: [0.12, 0, 0.32], elL: [-0.35, 0, 0], shR: [-0.3, 0, -0.16], elR: [-0.95, 0, 0], hipL: [0.02, 0, 0.17], hipR: [-0.02, 0, -0.17], knL: [0.05, 0, 0], knR: [0.05, 0, 0] },
    lookUp: { spine: [-0.12, 0, 0], neck: [-0.62, 0.12, 0], shL: [0.05, 0, 0.16], elL: [-0.25, 0, 0], shR: [0.05, 0, -0.16], elR: [-0.25, 0, 0], hipL: [0, 0, 0.08], hipR: [0, 0, -0.08], knL: [0.04, 0, 0], knR: [0.04, 0, 0] },
    sit: { spine: [0.18, 0, 0], neck: [-0.12, 0, 0], shL: [-0.5, 0, 0.18], elL: [-0.7, 0, 0], shR: [0.35, 0, -0.45], elR: [-0.4, 0, 0], hipL: [-1.45, 0, 0.12], hipR: [-1.45, 0, -0.12], knL: [1.5, 0, 0], knR: [1.5, 0, 0] },
    ride: { spine: [0.5, 0, 0], neck: [-0.42, 0, 0], shL: [-1.0, 0, 0.3], elL: [-0.62, 0, 0], shR: [-1.0, 0, -0.3], elR: [-0.62, 0, 0], hipL: [-1.2, 0, 0.16], hipR: [-1.2, 0, -0.16], knL: [1.55, 0, 0], knR: [1.55, 0, 0] },
    stunt: { spine: [0.75, 0, 0], neck: [-0.6, 0, 0], shL: [-1.45, 0, 0.2], elL: [-0.25, 0, 0], shR: [-1.45, 0, -0.2], elR: [-0.25, 0, 0], hipL: [0.95, 0, 0.12], hipR: [0.95, 0, -0.12], knL: [0.3, 0, 0], knR: [0.3, 0, 0] },
    aim: { spine: [0.08, -0.28, 0], neck: [0.1, 0.26, 0], shL: [-1.3, 0.2, -0.38], elL: [-0.45, 0, 0], shR: [-0.7, 0, 0.3], elR: [-1.45, 0, 0], hipL: [-0.12, 0, 0.16], hipR: [0.12, 0, -0.14], knL: [0.18, 0, 0], knR: [0.18, 0, 0] },
    own: { spine: [-0.2, 0, 0], neck: [-0.42, 0, 0], shL: [-0.35, 0, 1.3], elL: [-0.2, 0, 0], shR: [-0.35, 0, -1.3], elR: [-0.2, 0, 0], hipL: [0, 0, 0.2], hipR: [0, 0, -0.2], knL: [0.08, 0, 0], knR: [0.08, 0, 0] },
    fall: { spine: [-0.6, 0, 0], neck: [-0.4, 0, 0], shL: [-2.4, 0, 0.6], elL: [-0.2, 0, 0], shR: [-2.4, 0, -0.6], elR: [-0.2, 0, 0], hipL: [-0.5, 0, 0.2], hipR: [-0.2, 0, -0.2], knL: [0.6, 0, 0], knR: [0.3, 0, 0] },
  };
  const JN = ['spine', 'neck', 'shL', 'elL', 'shR', 'elR', 'hipL', 'hipR', 'knL', 'knR'];
  function pose(S, a, b = a, k = 0) {
    const A = P[a], Bp = P[b];
    for (const j of JN) { const x = A[j] || [0, 0, 0], y = Bp[j] || [0, 0, 0]; S.J[j].rotation.set(lerp(x[0], y[0], k), lerp(x[1], y[1], k), lerp(x[2], y[2], k)); }
    S.J.hips.position.y = 0.98; S.J.hips.rotation.set(0, 0, 0);
  }
  function walk(S, ph, amt = 1, run = 0) {
    const s = Math.sin(ph), a = (0.5 + run * 0.35) * amt;
    S.J.hipL.rotation.x = -s * a; S.J.hipR.rotation.x = s * a;
    S.J.knL.rotation.x = (0.12 + Math.max(0, s) * (0.8 + run * 0.5)) * amt; S.J.knR.rotation.x = (0.12 + Math.max(0, -s) * (0.8 + run * 0.5)) * amt;
    S.J.shL.rotation.x = s * 0.4 * amt; S.J.shR.rotation.x = -s * 0.4 * amt;
    S.J.elL.rotation.x = -0.3 - Math.max(0, s) * 0.3; S.J.elR.rotation.x = -0.3 - Math.max(0, -s) * 0.3;
    S.J.spine.rotation.x = 0.05 + run * 0.18;
    S.J.hips.position.y = 0.98 - Math.abs(Math.cos(ph)) * 0.035 * amt;
  }
  const setWorn = (S, on) => S.root.traverse(o => {
    if (!o.isMesh) return;
    if (o.material === M.cloth || o.material === M.clothWorn) o.material = on ? M.clothWorn : M.cloth;
    if (o.material === M.skin || o.material === M.skinWorn) o.material = on ? M.skinWorn : M.skin;
  });

  /* ---------------- AK rifle ---------------- */
  function rifle() {
    const g = new THREE.Group();
    const metal = Mat({ color: 0x24272B, roughness: 0.4, metalness: 0.75 }), wood = Mat({ color: 0x7B3F1D, roughness: 0.5 });
    const add = (geo, m, x, y, z, rx = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.x = rx; o.castShadow = SHADOWS; g.add(o); return o; };
    const cyl = (r, l) => new THREE.CylinderGeometry(r, r, l, 10).rotateX(Math.PI / 2);
    add(new THREE.BoxGeometry(0.05, 0.075, 0.36), metal, 0, 0, 0.04);
    add(cyl(0.011, 0.44), metal, 0, 0.012, 0.42); add(cyl(0.014, 0.24), metal, 0, 0.042, 0.3);
    add(new THREE.BoxGeometry(0.058, 0.058, 0.21), wood, 0, 0.004, 0.27);
    add(cyl(0.017, 0.06), metal, 0, 0.012, 0.66); add(new THREE.BoxGeometry(0.01, 0.045, 0.012), metal, 0, 0.05, 0.6);
    add(new THREE.BoxGeometry(0.046, 0.085, 0.3), wood, 0, -0.03, -0.27, 0.12);
    add(new THREE.BoxGeometry(0.04, 0.11, 0.045), wood, 0, -0.08, -0.07, -0.35);
    const mag = new THREE.Shape(); mag.moveTo(0, 0); mag.lineTo(0.06, 0); mag.quadraticCurveTo(0.075, -0.13, 0.13, -0.23); mag.lineTo(0.075, -0.25); mag.quadraticCurveTo(0.025, -0.14, 0, 0);
    add(new THREE.ExtrudeGeometry(mag, { depth: 0.028, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(0.014, -0.03, 0.06), Mat({ color: 0x6E3A1A, roughness: 0.6 }), 0, 0, 0);
    add(cyl(0.024, 0.19), metal, 0, 0.085, 0.04); add(new THREE.BoxGeometry(0.02, 0.03, 0.08), metal, 0, 0.058, 0.04);
    const lens = add(cyl(0.02, 0.005), new THREE.MeshBasicMaterial({ color: 0x0B3A55 }), 0, 0.085, 0.136);
    lens.castShadow = false;
    g.scale.setScalar(0.9);
    scene.add(g);
    return g;
  }

  /* ---------------- Dirt bike ---------------- */
  function dirtBike() {
    const bike = new THREE.Group(), orange = Mat({ color: 0xF06A14, roughness: 0.35, metalness: 0.1 }), black = Mat({ color: 0x161616, roughness: 0.6 });
    const chrome = Mat({ color: 0xBFC3C7, roughness: 0.22, metalness: 0.9 }), rubber = Mat({ color: 0x121212, roughness: 0.95 }), engine = Mat({ color: 0x3A3D40, roughness: 0.45, metalness: 0.7 });
    const add = (p, geo, m, x, y, z, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = SHADOWS; p.add(o); return o; };
    const wheel = (z) => {
      const w = new THREE.Group(); w.position.set(0, 0.42, z); bike.add(w);
      add(w, new THREE.TorusGeometry(0.335, 0.088, 10, 30).rotateY(Math.PI / 2), rubber, 0, 0, 0);
      for (let i = 0; i < 18; i++) { const a = i / 18 * 6.283; add(w, new THREE.BoxGeometry(0.17, 0.035, 0.05), rubber, 0, Math.cos(a) * 0.415, Math.sin(a) * 0.415, -a); }
      add(w, new THREE.TorusGeometry(0.29, 0.016, 6, 30).rotateY(Math.PI / 2), chrome, 0, 0, 0);
      add(w, new THREE.CylinderGeometry(0.055, 0.055, 0.13, 12).rotateZ(Math.PI / 2), chrome, 0, 0, 0);
      for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; add(w, new THREE.CylinderGeometry(0.005, 0.005, 0.25, 4), chrome, 0, Math.cos(a) * 0.17, Math.sin(a) * 0.17, a); }
      return w;
    };
    const front = wheel(0.74), rear = wheel(-0.72);
    const steer = new THREE.Group(); steer.position.set(0, 1.04, 0.5); steer.rotation.x = 0.42; bike.add(steer);
    for (const x of [0.09, -0.09]) add(steer, new THREE.CylinderGeometry(0.026, 0.03, 0.78, 10), chrome, x, -0.38, 0);
    add(steer, new THREE.CylinderGeometry(0.014, 0.014, 0.8, 8).rotateZ(Math.PI / 2), black, 0, 0.06, -0.04);
    for (const x of [0.36, -0.36]) add(steer, new THREE.CylinderGeometry(0.022, 0.022, 0.12, 8).rotateZ(Math.PI / 2), black, x, 0.06, -0.04);
    add(steer, new THREE.BoxGeometry(0.28, 0.22, 0.03), Mat({ color: 0xF2F2EE, roughness: 0.5 }), 0, -0.04, 0.09, -0.3);
    add(steer, new THREE.BoxGeometry(0.17, 0.03, 0.5), orange, 0, -0.3, 0.12, 0.25);
    add(bike, new THREE.BoxGeometry(0.24, 0.27, 0.34), engine, 0, 0.5, -0.02);
    add(bike, new THREE.CylinderGeometry(0.09, 0.11, 0.2, 12), engine, 0, 0.68, 0.06);
    add(bike, new THREE.CapsuleGeometry(0.13, 0.2, 4, 12).rotateX(Math.PI / 2).scale(1, 0.8, 1), orange, 0, 0.92, 0.2);
    add(bike, new THREE.BoxGeometry(0.22, 0.08, 0.72), black, 0, 0.98, -0.26, -0.05);
    add(bike, new THREE.BoxGeometry(0.3, 0.2, 0.32), orange, 0, 0.85, -0.1);
    add(bike, new THREE.BoxGeometry(0.18, 0.04, 0.6), orange, 0, 1.0, -0.8, -0.28);
    add(bike, new THREE.CylinderGeometry(0.03, 0.03, 0.75, 8), chrome, 0, 0.82, 0.32, 0.9);
    for (const x of [0.09, -0.09]) add(bike, new THREE.BoxGeometry(0.03, 0.06, 0.74), engine, x, 0.5, -0.38, 0.18);
    add(bike, new THREE.CylinderGeometry(0.03, 0.03, 0.42, 8), Mat({ color: 0xD4A017, roughness: 0.4, metalness: 0.6 }), 0, 0.72, -0.38, -0.7);
    const ex = new THREE.CatmullRomCurve3([V(0.08, 0.55, 0.12), V(0.16, 0.5, -0.1), V(0.16, 0.72, -0.5), V(0.15, 0.86, -0.85)]);
    add(bike, new THREE.TubeGeometry(ex, 20, 0.032, 8), chrome, 0, 0, 0);
    scene.add(bike);
    return { bike, front, rear, steer };
  }

  /* ---------------- Boat ---------------- */
  function speedBoat() {
    const b = new THREE.Group();
    const hullShape = new THREE.Shape();
    hullShape.moveTo(-1.0, 2.3); hullShape.lineTo(1.0, 2.3); hullShape.lineTo(1.05, -1.0); hullShape.quadraticCurveTo(0.75, -2.4, 0, -2.85); hullShape.quadraticCurveTo(-0.75, -2.4, -1.05, -1.0); hullShape.closePath();
    const hull = new THREE.ExtrudeGeometry(hullShape, { depth: 0.75, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 2 }).rotateX(-Math.PI / 2);
    const top = new THREE.Mesh(hull, Mat({ color: 0xF2F0EA, roughness: 0.35 })); top.position.y = -0.25; b.add(top);
    const bottom = new THREE.Mesh(hull.clone().scale(0.98, 0.5, 0.98), Mat({ color: 0x1F3A5A, roughness: 0.4 })); bottom.position.y = -0.5; b.add(bottom);
    const add = (geo, m, x, y, z, rx = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.x = rx; o.castShadow = SHADOWS; b.add(o); return o; };
    add(new THREE.BoxGeometry(1.8, 0.05, 4.2), Mat({ color: 0x5A4A3A, roughness: 0.8 }), 0, 0.33, -0.1);
    add(new THREE.BoxGeometry(1.4, 0.35, 0.5), Mat({ color: 0xD8D2C8 }), 0, 0.5, -1.2);
    add(new THREE.BoxGeometry(0.9, 0.55, 0.45), Mat({ color: 0xE6E2DA }), 0, 0.6, 0.6);
    add(new THREE.BoxGeometry(0.95, 0.4, 0.04), new THREE.MeshPhysicalMaterial({ color: 0x8AA8B8, roughness: 0.05, transparent: true, opacity: 0.45 }), 0, 1.02, 0.8, -0.5);
    add(new THREE.BoxGeometry(0.4, 0.62, 0.38), Mat({ color: 0x141414, roughness: 0.4 }), 0, 0.62, -2.45);
    add(new THREE.BoxGeometry(0.12, 0.9, 0.18), Mat({ color: 0x222222 }), 0, -0.05, -2.48);
    scene.add(b);
    return b;
  }

  /* ---------------- FX building blocks ---------------- */
  const NOISE3 = `
    float h3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(mix(h3(i), h3(i + vec3(1.0, 0.0, 0.0)), f.x), mix(h3(i + vec3(0.0, 1.0, 0.0)), h3(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
                 mix(mix(h3(i + vec3(0.0, 0.0, 1.0)), h3(i + vec3(1.0, 0.0, 1.0)), f.x), mix(h3(i + vec3(0.0, 1.0, 1.0)), h3(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z); }`;
  const puffTex = canvasTex(64, 64, g => {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  }, { srgb: false });
  const SCALE = { value: 400 };
  // Soft particle cloud whose particles are positioned on the CPU every frame (deterministic from film time)
  function cloud(n, rgb, add = false) {
    const geo = new THREE.BufferGeometry(), pos = new Float32Array(n * 3), a = new Float32Array(n), s = new Float32Array(n), sh = new Float32Array(n).fill(1);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('a', new THREE.BufferAttribute(a, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('s', new THREE.BufferAttribute(s, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('sh', new THREE.BufferAttribute(sh, 1).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { map: { value: puffTex }, col: { value: new THREE.Vector3(...rgb) }, scale: SCALE },
      vertexShader: 'attribute float a; attribute float s; attribute float sh; varying float vA; varying float vS; uniform float scale; void main(){ vA = a; vS = sh; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = s * scale / max(0.5, -mv.z); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform sampler2D map; uniform vec3 col; varying float vA; varying float vS; void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(col * vS, t.a * vA); }',
    });
    const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; scene.add(pts);
    const c = {
      pts, n,
      set(i, x, y, z, size, alpha, shade = 1) { pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z; s[i] = size; a[i] = alpha; sh[i] = shade; },
      hide() { a.fill(0); c.commit(); pts.visible = false; },
      commit() { pts.visible = true; for (const k of ['position', 'a', 's', 'sh']) geo.attributes[k].needsUpdate = true; },
    };
    return c;
  }
  const fireGeo = new THREE.IcosahedronGeometry(1, 3);
  const fireMat = () => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uLife: { value: 0 }, uTime: ctx.U.uTime, uSeed: { value: R() * 10 } },
    vertexShader: `uniform float uTime; uniform float uSeed; uniform float uLife; varying float vN; varying vec3 vNrm; varying vec3 vView; ${NOISE3}
      void main(){ vec3 p = position; float n = n3(p * 2.2 + vec3(uSeed, uTime * 0.9 + uSeed, uSeed * 1.7)) * 0.5 + n3(p * 5.0 + uTime * 1.6) * 0.3 + n3(p * 11.0 - uTime * 2.0) * 0.2; vN = n;
        p *= 1.0 + (n - 0.5) * (0.55 + uLife * 0.35); vec4 mv = modelViewMatrix * vec4(p, 1.0); vView = -mv.xyz; vNrm = normalMatrix * normal; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uLife; varying float vN; varying vec3 vNrm; varying vec3 vView;
      void main(){ float rim = clamp(dot(normalize(vNrm), normalize(vView)), 0.0, 1.0);
        float heat = clamp(1.25 - uLife * 1.8 + (vN - 0.5) * 1.7 + rim * 0.45 - (1.0 - rim) * 0.25, 0.0, 1.0);
        vec3 c = mix(vec3(0.07, 0.065, 0.06), vec3(0.6, 0.14, 0.03), smoothstep(0.1, 0.38, heat));
        c = mix(c, vec3(1.0, 0.46, 0.08), smoothstep(0.38, 0.66, heat)); c = mix(c, vec3(1.0, 0.88, 0.58), smoothstep(0.7, 0.95, heat));
        gl_FragColor = vec4(c * (1.0 + heat), (1.0 - smoothstep(0.7, 1.0, uLife)) * mix(0.82, 1.0, heat)); }`,
  });
  const scorchTex = canvasTex(128, 128, g => { const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(10,8,6,.95)'); gr.addColorStop(0.6, 'rgba(20,16,12,.7)'); gr.addColorStop(1, 'rgba(20,16,12,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); });
  const debrisGeo = new THREE.BoxGeometry(1, 1, 1), debrisMat = Mat({ color: 0x2A2724, roughness: 0.9 });

  // A full explosion: fireballs, smoke column, debris, shockwave, flash light, scorch mark
  function boom(origin, size) {
    const g = new THREE.Group(); g.position.copy(origin); scene.add(g);
    const balls = Array.from({ length: 13 }, (_, i) => {
      const m = new THREE.Mesh(fireGeo, fireMat()); m.renderOrder = 3; g.add(m);
      return { m, d: V(R() - 0.5, R() * 0.8 + (i === 0 ? 0.3 : 0), R() - 0.5).normalize(), r: 0.45 + R() * 0.65, rise: 0.4 + R() * 0.9, life: 2.6 + R() * 2.4, delay: R() * 0.3 };
    });
    const SMK = TIER ? 150 : 80, smoke = cloud(SMK, [0.17, 0.16, 0.15]);
    const sm = Array.from({ length: SMK }, () => ({ d: V(R() - 0.5, 0, R() - 0.5), p: R() * 11, v: 0.7 + R() * 0.6, s: 0.6 + R() * 0.8 }));
    const NDB = 46, deb = new THREE.InstancedMesh(debrisGeo, debrisMat, NDB); deb.castShadow = SHADOWS; scene.add(deb);
    const db = Array.from({ length: NDB }, () => ({ v: V(R() - 0.5, 0.6 + R() * 0.9, R() - 0.5).normalize().multiplyScalar(size * (0.8 + R() * 1.6)), s: 0.15 + R() * 0.6, spin: V(R() * 9, R() * 9, R() * 9) }));
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xFFE2B0, transparent: true, depthWrite: false })); g.add(ring);
    const scorch = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: scorchTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6 }));
    scorch.position.y = 0.15; scorch.scale.setScalar(size * 2.6); g.add(scorch);
    const o = origin, m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e3 = new THREE.Euler(), v = V(), sc = V();
    const api = {
      flash: 0, at: origin.clone().add(V(0, size * 0.6, 0)),
      update(e, time) {
        const on = e >= 0;
        g.visible = on; deb.visible = on;
        if (!on) { smoke.hide(); api.flash = 0; return; }
        balls.forEach(b => {
          const k = e - b.delay, life = k / b.life;
          b.m.visible = life > 0 && life < 1;
          if (!b.m.visible) return;
          const grow = 1 - Math.exp(-k * 2.6);
          b.m.scale.setScalar(size * b.r * (0.25 + 0.75 * grow) * (1 + life * 0.45));
          b.m.position.copy(b.d).multiplyScalar(size * 0.6 * grow).add(v.set(0, k * b.rise * size * 0.22, 0));
          b.m.material.uniforms.uLife.value = life;
        });
        for (let i = 0; i < SMK; i++) {
          const s = sm[i]; let age = e - s.p * 0.12;
          if (age < 0) { smoke.set(i, 0, -999, 0, 0, 0); continue; }
          const L = 11; age %= L;
          const kk = age / L, r = size * (0.35 + kk * 1.4);
          smoke.set(i, o.x + s.d.x * r * 2, o.y + size * 0.3 + age * s.v * size * 0.32, o.z + s.d.z * r * 2, size * s.s * (0.9 + kk * 3), (1 - kk) * 0.72 * ss(age, 0, 0.8), 0.55 + 0.45 * (1 - kk));
        }
        smoke.commit();
        db.forEach((d, i) => {
          const tt = Math.min(e, 6);
          let x = o.x + d.v.x * tt, y = o.y + 1 + d.v.y * tt - 4.9 * tt * tt, z = o.z + d.v.z * tt;
          const gnd = gy(x, z) + d.s * 0.3;
          if (y < gnd) y = gnd;
          const spin = y > gnd + 0.01 ? tt : Math.min(tt, 1.2);
          m4.compose(v.set(x, y, z), q.setFromEuler(e3.set(d.spin.x * spin, d.spin.y * spin, d.spin.z * spin)), sc.setScalar(d.s));
          deb.setMatrixAt(i, m4);
        });
        deb.instanceMatrix.needsUpdate = true;
        ring.visible = e < 0.9; ring.scale.setScalar(size * (0.5 + e * 22)); ring.material.opacity = 0.55 * (1 - e / 0.9);
        scorch.material.opacity = clamp01(e * 3);
        api.flash = reduce ? 0 : size * size * 7 * Math.exp(-e * 1.8) * (0.85 + 0.15 * Math.sin(time * 40));
      },
    };
    return api;
  }
  // Persistent fire: procedural flame sprites + embers
  function fire(origin, radius, n) {
    const geo = new THREE.BufferGeometry(), pos = new Float32Array(n * 3), sd = new Float32Array(n), sz = new Float32Array(n);
    for (let i = 0; i < n; i++) { const a = R() * 6.283, r = Math.sqrt(R()) * radius; pos.set([origin.x + Math.cos(a) * r, 0, origin.z + Math.sin(a) * r], i * 3); pos[i * 3 + 1] = gy(pos[i * 3], pos[i * 3 + 2]) + 1.2; sd[i] = R() * 10; sz[i] = 2.5 + R() * 3.5; }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('seed', new THREE.BufferAttribute(sd, 1)); geo.setAttribute('size', new THREE.BufferAttribute(sz, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: ctx.U.uTime, scale: SCALE, op: { value: 0 } },
      vertexShader: 'attribute float seed; attribute float size; varying float vSeed; uniform float scale; void main(){ vSeed = seed; vec4 mv = modelViewMatrix * vec4(position + vec3(0.0, size * 0.35, 0.0), 1.0); gl_PointSize = size * scale / max(0.5, -mv.z); gl_Position = projectionMatrix * mv; }',
      fragmentShader: `uniform float uTime; uniform float op; varying float vSeed; ${NOISE3}
        void main(){ vec2 uv = gl_PointCoord; float y = 1.0 - uv.y; float x = (uv.x - 0.5) * 2.0;
          float n = n3(vec3(uv.x * 3.5, y * 3.0 - uTime * 2.6, vSeed)) * 0.7 + n3(vec3(uv.x * 7.0, y * 6.0 - uTime * 4.0, vSeed + 3.0)) * 0.3;
          float w = (0.62 * (1.0 - y) + 0.04) * (0.75 + 0.5 * n);
          float shape = (1.0 - smoothstep(w * 0.55, w, abs(x))) * (1.0 - smoothstep(0.55, 1.0, y + (n - 0.5) * 0.4)) * smoothstep(0.0, 0.12, y);
          vec3 c = mix(vec3(0.85, 0.16, 0.02), vec3(1.0, 0.72, 0.28), clamp((1.0 - y) * 1.2 * shape, 0.0, 1.0));
          gl_FragColor = vec4(c * shape * 1.4, shape * op); }`,
    });
    const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; scene.add(pts);
    const NE = 60, emb = cloud(NE, [1.0, 0.55, 0.15], true), es = Array.from({ length: NE }, () => ({ a: R() * 6.283, r: R() * radius, p: R() * 4, v: 1.5 + R() * 3, s: 0.12 + R() * 0.25 }));
    const api = {
      glow: 0, at: V(origin.x, gy(origin.x, origin.z) + 3, origin.z),
      update(level, time) {
        pts.visible = level > 0.01; mat.uniforms.op.value = level; api.glow = reduce ? 0 : level * radius * radius * 9 * (0.85 + 0.15 * Math.sin(time * 17));
        if (!pts.visible) { emb.hide(); return; }
        es.forEach((s, i) => { const age = (time * 0.6 + s.p) % 4, k = age / 4; emb.set(i, origin.x + Math.cos(s.a + age) * s.r * (1 + k), gy(origin.x, origin.z) + 1 + age * s.v, origin.z + Math.sin(s.a + age) * s.r * (1 + k), s.s, (1 - k) * level, 1); });
        emb.commit();
      },
    };
    return api;
  }
  const foamTex = canvasTex(64, 256, g => {
    for (let i = 0; i < 900; i++) { const y = R() * 256, w = 1 + R() * 3; g.fillStyle = `rgba(255,255,255,${(R() * 0.5 * (1 - y / 256)).toFixed(3)})`; g.fillRect(32 + (R() - 0.5) * (14 + y * 0.18), y, w, 2 + R() * 6); }
  }, { srgb: false });

  /* ---------------- Locations ---------------- */
  const P3 = ([x, z], dy = 0) => V(x, gy(x, z) + dy, z);
  const yawTo = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
  const boatFrom = V(ROUTE.shoreX - 440, 0.5, ROUTE.z0 - 160), boatEnd = V(ROUTE.shoreX + 0.8, 0.5, ROUTE.z0);
  const boatYaw = yawTo(boatFrom, boatEnd), beachIn = P3([ROUTE.shoreX + 6, ROUTE.z0 + 1]);
  const road = new THREE.CatmullRomCurve3(ROUTE.path.map(p => P3(p)), false, 'centripetal');
  const bikeStart = road.getPointAt(0), bikeYaw0 = yawTo(road.getPointAt(0), road.getPointAt(0.02));
  const meet = bikeStart.clone().add(V(Math.cos(bikeYaw0) * 1.3, 0, -Math.sin(bikeYaw0) * 1.3));
  const takeoff = P3(ROUTE.takeoff, 0.35), land = P3(ROUTE.land), stop = P3(ROUTE.stop);
  const flightYaw = yawTo(takeoff, land), crash = P3(ROUTE.crash), camp = P3(ROUTE.camp);
  const aimPos = stop.clone().add(V(-Math.cos(flightYaw) * 1.6, 0, Math.sin(flightYaw) * 1.6)); aimPos.y = gy(aimPos.x, aimPos.z);
  const back = V(aimPos.x - camp.x, 0, aimPos.z - camp.z).normalize(), side = V(-back.z, 0, back.x);
  const blastPos = camp.clone().addScaledVector(back, -12); blastPos.y = gy(blastPos.x, blastPos.z);
  const walkFrom = blastPos.clone().addScaledVector(back, 12), walkTo = blastPos.clone().addScaledVector(back, 40);
  walkFrom.y = gy(walkFrom.x, walkFrom.z); walkTo.y = gy(walkTo.x, walkTo.z);
  const planePath = new THREE.CatmullRomCurve3([V(ROUTE.shoreX - 950, 240, ROUTE.z0 + 300), V(ROUTE.shoreX - 320, 150, ROUTE.z0 + 95),
    V(ROUTE.shoreX + 25, 72, ROUTE.z0 + 10), V((ROUTE.shoreX + crash.x) / 2, crash.y + 45, (ROUTE.z0 + crash.z) / 2), crash.clone().add(V(0, 1, 0))]);

  /* ---------------- Cast ---------------- */
  const hero = soldier(false), gun = rifle(), bike = dirtBike(), boat = speedBoat();
  const ePos = [], tags = [...document.querySelectorAll('#etags > *')];
  const enemyGunGeo = merge([{ g: B3(0.05, 0.08, 0.72, 0, 0, 0.12), c: col3(0x222326) }, { g: B3(0.04, 0.12, 0.05, 0, -0.09, -0.04), c: col3(0x222326) }, { g: B3(0.045, 0.08, 0.28, 0, -0.02, -0.34), c: col3(0x3A2414) }]);
  const enemies = tags.map((tag, i) => {
    const a = (-0.72 + i * (1.44 / Math.max(1, tags.length - 1))), d = 9 + (i % 3) * 3.2 + (i * 37 % 5) * 0.7;
    const dir = V(-back.x, 0, -back.z).applyAxisAngle(V(0, 1, 0), a), p = aimPos.clone().addScaledVector(dir, d); p.y = gy(p.x, p.z);
    const s = soldier(true), g2 = new THREE.Mesh(enemyGunGeo, M.gear);
    s.J.spine.add(g2); g2.position.set(-0.12, 0.4, 0.2); g2.rotation.y = 0.28;
    s.root.position.copy(p); s.root.rotation.y = yawTo(p, aimPos);
    ePos.push(p);
    return { s, p, tag };
  });
  const tracer = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1, 6).rotateX(Math.PI / 2).translate(0, 0, 0.5), new THREE.MeshBasicMaterial({ color: 0xFFD27A, transparent: true, opacity: 0.9 }));
  scene.add(tracer);
  // Camp set dressing around the final blast: fuel truck, tents, ammo crates
  {
    const g = new THREE.Group(), red = Mat({ color: 0xA8322A, roughness: 0.5, metalness: 0.3 }), olive = Mat({ color: 0x4E5532, roughness: 0.9 }), steel = Mat({ color: 0xC9CDD0, roughness: 0.3, metalness: 0.7 });
    const add = (geo, m, x, y, z, ry = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.y = ry; o.castShadow = SHADOWS; g.add(o); };
    add(new THREE.BoxGeometry(2.4, 2.2, 2.2), red, 0, 1.6, 3.4); add(new THREE.CylinderGeometry(1.15, 1.15, 5.2, 18).rotateX(Math.PI / 2), steel, 0, 1.9, -0.6);
    add(new THREE.BoxGeometry(2.3, 0.4, 7.6), Mat({ color: 0x222222 }), 0, 0.6, 0.8);
    for (const z of [3.2, -1.6, -3.2]) for (const x of [1.1, -1.1]) add(new THREE.CylinderGeometry(0.5, 0.5, 0.35, 14).rotateZ(Math.PI / 2), Mat({ color: 0x111111 }), x, 0.5, z);
    const tent = new THREE.CylinderGeometry(2.4, 2.4, 6, 3).rotateZ(-Math.PI / 2).rotateX(-Math.PI / 2);
    add(tent, olive, -9, 1.2, 6, 0.3); add(tent, olive, 8, 1.2, -7, -0.4);
    for (let i = 0; i < 7; i++) add(new THREE.BoxGeometry(1.1, 0.7, 0.8), Mat({ color: 0x55603A, roughness: 0.8 }), 4 + (i % 3) * 1.2, 0.35 + Math.floor(i / 3) * 0.7, 4 + (i % 2) * 0.9);
    g.position.copy(blastPos); g.rotation.y = yawTo(blastPos, aimPos) + Math.PI / 2;
    g.traverse(o => { if (o.isMesh) o.receiveShadow = SHADOWS; });
    scene.add(g);
  }
  // Crash wreck (appears after impact)
  const wreck = new THREE.Group();
  {
    const burnt = Mat({ color: 0x1E1C1A, roughness: 0.95, metalness: 0.2 });
    const add = (geo, x, y, z, rx, ry, rz) => { const o = new THREE.Mesh(geo, burnt); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = SHADOWS; wreck.add(o); };
    add(new THREE.CylinderGeometry(2.6, 2.2, 16, 14, 1, true).rotateZ(Math.PI / 2), 0, 1.6, 0, 0.1, 0.4, 0.18);
    add(new THREE.BoxGeometry(14, 0.5, 4.5), -3, 0.6, 7, 0.05, 0.7, 0.2); add(new THREE.BoxGeometry(6, 7, 0.6), 11, 3, -6, 0.3, 0.2, 0.5);
    wreck.position.copy(crash); wreck.visible = false; scene.add(wreck);
  }
  // Project checkpoints: roadside boards along the off-road route
  const projNames = [...document.querySelectorAll('#projects a')].map(a => a.textContent.trim());
  projNames.forEach((name, i) => {
    const u = 0.1 + (i / Math.max(1, projNames.length - 1)) * 0.78, p = road.getPointAt(u), tg = road.getTangentAt(u), sd = (i % 2 ? 1 : -1);
    const pos = p.clone().add(V(-tg.z * 7 * sd, 0, tg.x * 7 * sd)); pos.y = gy(pos.x, pos.z);
    const tex = canvasTex(512, 256, g => {
      g.fillStyle = '#1b1f22'; g.fillRect(0, 0, 512, 256); g.fillStyle = '#FFC83D'; g.fillRect(0, 0, 512, 46);
      g.fillStyle = '#1b1f22'; g.font = 'bold 30px sans-serif'; g.fillText(`CHECKPOINT ${String(i + 1).padStart(2, '0')}`, 22, 34);
      g.fillStyle = '#fff'; g.font = 'bold 54px sans-serif'; g.fillText(name.toUpperCase(), 22, 140, 470);
      g.fillStyle = 'rgba(255,255,255,.6)'; g.font = '26px sans-serif'; g.fillText('github.com/MohitOrange', 22, 210);
    });
    const board = new THREE.Mesh(new THREE.BoxGeometry(4.6, 2.3, 0.12), [Mat({ color: 0x1b1f22 }), Mat({ color: 0x1b1f22 }), Mat({ color: 0x1b1f22 }), Mat({ color: 0x1b1f22 }), Mat({ map: tex, roughness: 0.6 }), Mat({ color: 0x1b1f22 })]);
    board.position.copy(pos).add(V(0, 3.2, 0)); board.rotation.y = yawTo(pos, p); board.castShadow = SHADOWS; scene.add(board);
    for (const o of [-1.8, 1.8]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 3.4, 6), Mat({ color: 0x4A3B2C })); post.position.copy(pos).add(V(Math.cos(board.rotation.y) * o, 1.7, -Math.sin(board.rotation.y) * o)); scene.add(post); }
  });

  /* ---------------- Effects instances ---------------- */
  const E1 = boom(crash, 21), E2 = boom(blastPos.clone().add(V(0, 0.5, 0)), 14);
  const crashFire = fire(crash, 10, TIER ? 40 : 22), campFire = fire(blastPos, 9, TIER ? 48 : 26);
  const dust = cloud(TIER ? 170 : 90, [0.6, 0.53, 0.43]), spray = cloud(70, [0.95, 0.97, 1.0]), trail = cloud(110, [0.18, 0.17, 0.16]), engineFire = cloud(26, [1.0, 0.5, 0.12], true), exhaust = cloud(24, [0.55, 0.55, 0.55]);
  const wake = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: foamTex, transparent: true, depthWrite: false, opacity: 0.85 }));
  scene.add(wake);
  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshBasicMaterial({ color: 0xFFD27A })); muzzle.scale.set(1, 1, 2.4); scene.add(muzzle);
  const T_CRASH = at('plane', 0.72), K1 = 3.8 / (RANGE.plane[1] - T_CRASH);
  const flash = new THREE.PointLight(0xFF8A3A, 0, 0, 2), glow = new THREE.PointLight(0xFF7A2A, 0, 0, 2);
  scene.add(flash, glow);

  /* ---------------- Helpers ---------------- */
  const cam = { p: V(), t: V(), fov: 50, shake: 0 };
  const setCam = (p, t, fov, shake = 0) => { cam.p.copy(p); cam.t.copy(t); cam.fov = fov; cam.shake = shake; };
  const mixCam = (a, b, k) => { cam.p.lerpVectors(a.p, b.p, k); cam.t.lerpVectors(a.t, b.t, k); cam.fov = lerp(a.fov, b.fov, k); cam.shake = lerp(a.shake || 0, b.shake || 0, k); };
  const C = (p, t, fov = 50, shake = 0) => ({ p, t, fov, shake });
  const fwd = yaw => V(Math.sin(yaw), 0, Math.cos(yaw)), rgt = yaw => V(Math.cos(yaw), 0, -Math.sin(yaw));
  const GUN = { back: [V(0.02, 0.3, -0.27), new THREE.Euler(-1.25, 0, 0.62)], aim: [V(-0.12, 0.41, 0.19), new THREE.Euler(0, 0.28, 0)], low: [V(-0.24, 0.02, 0.22), new THREE.Euler(0.95, 0.05, 0.25)] };
  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
  hero.J.spine.add(gun);
  function holdGun(a, b = a, k = 0) {
    const A = GUN[a], Bq = GUN[b];
    gun.position.lerpVectors(A[0], Bq[0], k);
    qa.setFromEuler(A[1]); qb.setFromEuler(Bq[1]); gun.quaternion.slerpQuaternions(qa, qb, k);
  }
  function place(obj, p, yaw, pitch = 0, roll = 0) { obj.position.copy(p); obj.rotation.set(pitch, yaw, roll, 'YXZ'); }
  function heroOn(obj, local) { hero.root.position.copy(local).applyMatrix4(obj.matrixWorld); hero.root.quaternion.copy(obj.quaternion); }
  function heroAt(p, yaw) { hero.root.position.copy(p); hero.root.rotation.set(0, yaw, 0); }
  function bikeAt(p, yaw, speedDist, pitchOverride) {
    const f = fwd(yaw), front = p.clone().addScaledVector(f, 0.73), rear = p.clone().addScaledVector(f, -0.73);
    const pitch = pitchOverride ?? -Math.atan2(gy(front.x, front.z) - gy(rear.x, rear.z), 1.46);
    place(bike.bike, p, yaw, pitch);
    bike.front.rotation.x = bike.rear.rotation.x = speedDist / 0.42;
    bike.bike.updateMatrixWorld(true);
  }
  const SEAT = V(0, 0.06, -0.3);

  /* ---------------- Scenes (u = 0..1 inside each) ---------------- */
  const S = {
    open(u, time) {
      E2.update(1.25 + u * 1.6, time); campFire.update(1, time);
      heroAt(walkTo, yawTo(walkFrom, walkTo)); pose(hero, 'hero'); holdGun('low'); setWorn(hero, true);
      const orbit = (1 - u) * 0.5, p = walkTo.clone().addScaledVector(back, 6.8 - u * 1.6).addScaledVector(side, -2.6 * orbit).add(V(0, 0.7 + u * 0.15, 0));
      setCam(p, walkTo.clone().add(V(0, 1.45, 0)), 42 - u * 6, 0.25);
    },
    cross(u, time) {
      const k = 1 - Math.pow(1 - u, 1.6), p = boatFrom.clone().lerp(boatEnd, k);
      p.y = 0.45 + Math.sin(time * 1.7) * 0.07;
      place(boat, p, boatYaw, -0.07 + Math.sin(time * 1.2) * 0.025, Math.sin(time * 0.9) * 0.04);
      boat.updateMatrixWorld(true);
      heroOn(boat, V(0, -0.22, -1.85)); pose(hero, 'sit');
      const f = fwd(boatYaw), r = rgt(boatYaw);
      const aerial = C(p.clone().add(V(-150, 110, -60)), p, 46), chase = C(p.clone().addScaledVector(f, -10).add(V(0, 2.8, 0)), p.clone().addScaledVector(f, 12).add(V(0, 1, 0)), 55, 0.3);
      const sideC = C(p.clone().addScaledVector(r, 7.5).addScaledVector(f, -2.5).add(V(0, 1.1, 0)), p.clone().addScaledVector(f, 9).add(V(0, 1.2, 0)), 50, 0.25);
      if (u < 0.32) mixCam(aerial, chase, ease(seg(u, 0.05, 0.32))); else mixCam(chase, sideC, ease(seg(u, 0.55, 0.8)));
      // wake + bow spray
      wake.visible = true; wake.position.copy(p).addScaledVector(f, -16).setY(0.56); wake.rotation.y = boatYaw; wake.scale.set(5, 1, 30);
      for (let i = 0; i < 70; i++) {
        const age = ((time * 1.4 + i * 0.137) % 1), sd = i % 2 ? 1 : -1;
        const q = p.clone().addScaledVector(f, 2.2 - age * 3).addScaledVector(r, sd * (0.9 + age * 2.2)); q.y = 0.6 + Math.sin(age * 3.14) * 0.9;
        spray.set(i, q.x, q.y, q.z, 0.4 + age * 0.9, (1 - age) * 0.7);
      }
      spray.commit();
    },
    land(u, time) {
      place(boat, boatEnd.clone().setY(0.42), boatYaw, -0.04, 0.05); boat.updateMatrixWorld(true);
      const yaw = yawTo(beachIn, meet);
      if (u < 0.22) {
        const k = ease(u / 0.22), seat = V(0, -0.22, -1.85).applyMatrix4(boat.matrixWorld);
        const p = seat.lerp(beachIn, k); p.y += Math.sin(k * Math.PI) * 0.6;
        heroAt(p, lerp(boatYaw, yaw, k)); pose(hero, 'sit', 'stand', k);
      } else if (u < 0.86) {
        const k = seg(u, 0.22, 0.86), p = beachIn.clone().lerp(meet, k * 0.75); p.y = gy(p.x, p.z);
        heroAt(p, yaw); pose(hero, 'stand'); walk(hero, k * 22, 1);
      } else {
        const p = beachIn.clone().lerp(meet, 0.75); p.y = gy(p.x, p.z);
        heroAt(p, yaw); pose(hero, 'stand', 'lookUp', ease(seg(u, 0.86, 1)));
      }
      const hp = hero.root.position, f = fwd(yaw);
      setCam(hp.clone().addScaledVector(f, -4.2).add(V(0.9, 1.9, 0)), hp.clone().addScaledVector(f, 6).add(V(0, 1.4 + seg(u, 0.85, 1) * 5, 0)), 52, 0.35);
    },
    plane(u, time) {
      const hp = beachIn.clone().lerp(meet, 0.75); hp.y = gy(hp.x, hp.z);
      const k = clamp01(u / 0.72), pp = planePath.getPointAt(k), pn = planePath.getPointAt(Math.min(1, k + 0.01));
      plane.visible = u < 0.72;
      if (plane.visible) {
        const f = pn.clone().sub(pp).normalize(), up = V(0, 1, 0), rt = V().crossVectors(f, up).normalize(), u2 = V().crossVectors(rt, f);
        plane.matrixAutoUpdate = true; plane.position.copy(pp);
        plane.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(f, u2, V().crossVectors(f, u2)));
        plane.rotateX(-0.35 * k - 0.1); plane.scale.setScalar(1.25);
        props.forEach((p, j) => { p.rotation.x = time * 40 + j; });
        for (let i = 0; i < 110; i++) {
          const kk = k - i * 0.0035; if (kk < 0.02) { trail.set(i, 0, -999, 0, 0, 0); continue; }
          const q = planePath.getPointAt(kk); trail.set(i, q.x + Math.sin(i) * 0.6 * i * 0.05, q.y + i * 0.04, q.z, 3 + i * 0.16, (1 - i / 110) * 0.6, 0.6 + 0.4 * (1 - i / 110));
        }
        trail.commit();
        for (let i = 0; i < 26; i++) { const kk = k - i * 0.0012, q = planePath.getPointAt(Math.max(0, kk)); engineFire.set(i, q.x + (R() - 0.5), q.y + 1.5, q.z + (R() - 0.5), 2.6 - i * 0.07, (1 - i / 26) * 0.9); }
        engineFire.commit();
      } else { trail.hide(); engineFire.hide(); }
      const look = plane.visible ? pp : crash.clone().add(V(0, 14, 0));
      heroAt(hp, Math.atan2(look.x - hp.x, look.z - hp.z)); pose(hero, 'lookUp');
      const yaw = hero.root.rotation.y, f = fwd(yaw);
      const low = C(hp.clone().addScaledVector(f, -3.2).add(V(0.8, 1.1, 0)), look, 58, 0.4);
      const wide = C(hp.clone().addScaledVector(f, -18).add(V(0, 42, 0)), crash.clone().add(V(0, 24, 0)), 40, u > 0.72 ? 1.2 * Math.exp(-(u - 0.72) * 18) + 0.3 : 0.3);
      if (u < 0.6) setCam(low.p, low.t, low.fov, low.shake); else mixCam(low, wide, ease(seg(u, 0.6, 0.78)));
    },
    bike(u, time) {
      bikeAt(bikeStart, bikeYaw0, 0);
      const hp0 = beachIn.clone().lerp(meet, 0.75); hp0.y = gy(hp0.x, hp0.z);
      if (u < 0.45) { const k = seg(u, 0, 0.45), p = hp0.clone().lerp(meet, k); p.y = gy(p.x, p.z); heroAt(p, yawTo(hp0, meet)); pose(hero, 'stand'); walk(hero, k * 10, 1); }
      else if (u < 0.68) { const k = ease(seg(u, 0.45, 0.68)), seat = SEAT.clone().applyMatrix4(bike.bike.matrixWorld), p = meet.clone().lerp(seat, k); p.y += Math.sin(k * Math.PI) * 0.35; heroAt(p, lerp(yawTo(hp0, meet), bikeYaw0, k)); pose(hero, 'stand', 'ride', k); }
      else { heroOn(bike.bike, SEAT); pose(hero, 'ride'); }
      const a = lerp(3.6, 5.4, ease(u)), c = bikeStart.clone().add(V(Math.sin(bikeYaw0 + a) * 5.2, 1.0 + u * 0.4, Math.cos(bikeYaw0 + a) * 5.2));
      setCam(c, bikeStart.clone().add(V(0, 1.1, 0)), 46, 0.2);
      for (let i = 0; i < 24; i++) { const age = (time * 0.8 + i / 24) % 1, q = bikeStart.clone().addScaledVector(fwd(bikeYaw0), -0.95 - age * 1.5).add(V(0.15, 0.85 + age * 0.8, 0)); exhaust.set(i, q.x, q.y, q.z, 0.25 + age * 0.7, (1 - age) * 0.35 * seg(u, 0.6, 0.75)); }
      exhaust.commit();
    },
    ride(u, time) {
      const k = u < 0.08 ? 0.5 * u * u / 0.08 : u - 0.04, ru = clamp01(k / 0.96);
      const p = road.getPointAt(ru), tg = road.getTangentAt(ru), yaw = Math.atan2(tg.x, tg.z);
      const tg2 = road.getTangentAt(Math.min(1, ru + 0.02)), turn = Math.atan2(tg2.x, tg2.z) - yaw;
      bikeAt(p, yaw, ru * road.getLength(), undefined); bike.bike.rotation.z = THREE.MathUtils.clamp(-turn * 6, -0.45, 0.45); bike.steer.rotation.y = THREE.MathUtils.clamp(turn * 4, -0.4, 0.4); bike.bike.updateMatrixWorld(true);
      heroOn(bike.bike, SEAT); pose(hero, 'ride');
      const f = fwd(yaw), r = rgt(yaw), L = road.getLength();
      for (let i = 0; i < dust.n; i++) {
        const back = ru - i * (1.4 / L); if (back < 0 || u < 0.02) { dust.set(i, 0, -999, 0, 0, 0); continue; }
        const q = road.getPointAt(back), age = i / dust.n, jx = Math.sin(i * 12.9) * (0.6 + age * 2.5), jz = Math.cos(i * 7.1) * (0.6 + age * 2.5);
        dust.set(i, q.x + jx, gy(q.x, q.z) + 0.4 + age * 2.2, q.z + jz, 1.2 + age * 5.5, (1 - age) * 0.5);
      }
      dust.commit();
      const chase = C(p.clone().addScaledVector(f, -6.5).add(V(0, 2.4, 0)), p.clone().addScaledVector(f, 4).add(V(0, 1, 0)), 58, 0.45);
      const low = C(p.clone().addScaledVector(r, 6).addScaledVector(f, 1.5).add(V(0, 0.9, 0)), p.clone().add(V(0, 1, 0)), 48, 0.5);
      const drone = C(p.clone().addScaledVector(f, -14).addScaledVector(r, -10).add(V(0, 26, 0)), p.clone().addScaledVector(f, 8), 50, 0.15);
      const front = C(p.clone().addScaledVector(f, 9).addScaledVector(r, 2).add(V(0, 0.7, 0)), p.clone().add(V(0, 1.2, 0)), 52, 0.5);
      if (u < 0.3) mixCam(chase, low, ease(seg(u, 0.24, 0.3)));
      else if (u < 0.55) mixCam(low, drone, ease(seg(u, 0.49, 0.55)));
      else if (u < 0.8) mixCam(drone, front, ease(seg(u, 0.74, 0.8)));
      else mixCam(front, chase, ease(seg(u, 0.93, 1)));
    },
    jump(u, time) {
      const s = u < 0.2 ? (u / 0.2) * 0.22 : u < 0.8 ? 0.22 + ((u - 0.2) / 0.6) * 0.56 : 0.78 + ((u - 0.8) / 0.2) * 0.22;
      const p = takeoff.clone().lerp(land, s); p.y = lerp(takeoff.y, land.y + 0.3, s) + 4 * 11 * s * (1 - s);
      const pitch = lerp(-0.32, 0.22, s), whip = Math.sin(s * Math.PI) * 0.55;
      place(bike.bike, p, flightYaw + whip * 0.6, pitch, whip); bike.front.rotation.x = bike.rear.rotation.x = time * 30; bike.bike.updateMatrixWorld(true);
      heroOn(bike.bike, SEAT.clone().add(V(0, Math.sin(s * Math.PI) * 0.25, 0)));
      const stunt = ss(s, 0.3, 0.42) * (1 - ss(s, 0.62, 0.74)); pose(hero, 'ride', 'stunt', stunt);
      dust.hide();
      const ang = lerp(-1.2, 2.3, ease(u)), c = p.clone().add(V(Math.sin(flightYaw + ang) * 8, 1.4 - u * 1.2, Math.cos(flightYaw + ang) * 8));
      setCam(c, p.clone().add(V(0, 0.9, 0)), 50, 0.1);
    },
    touch(u, time) {
      const k = eOut(seg(u, 0, 0.3)), p = land.clone().lerp(stop, k); p.y = gy(p.x, p.z) - Math.sin(seg(u, 0, 0.12) * Math.PI) * 0.18;
      const yaw = flightYaw + ease(seg(u, 0.02, 0.3)) * 1.25;
      bikeAt(p, yaw, k * 14); bike.bike.rotation.z = -Math.sin(seg(u, 0.02, 0.3) * Math.PI) * 0.4; bike.bike.updateMatrixWorld(true);
      heroOn(bike.bike, SEAT); pose(hero, 'ride');
      for (let i = 0; i < dust.n; i++) {
        const a = i * 2.399, sp2 = 3 + (i % 7), e = seg(u, 0, 0.5) * 2.2, rr = sp2 * (1 - Math.exp(-e * 1.4));
        dust.set(i, land.x + Math.cos(a) * rr, gy(land.x, land.z) + 0.3 + e * (0.5 + (i % 5) * 0.25), land.z + Math.sin(a) * rr, 2 + e * 3.5, (1 - seg(u, 0.05, 0.75)) * 0.55);
      }
      dust.commit();
      const orbit = lerp(0.6, 1.6, ease(u)), c = stop.clone().add(V(Math.sin(flightYaw + orbit) * 7.5, 1.1, Math.cos(flightYaw + orbit) * 7.5));
      setCam(c, stop.clone().add(V(0, 1, 0)), 48, 0.2);
    },
    gear(u, time) {
      const yawB = flightYaw + 1.25; bikeAt(stop, yawB, 14); bike.bike.updateMatrixWorld(true);
      const aimYaw = yawTo(aimPos, enemies[0] ? enemies[0].p : camp);
      if (u < 0.35) { const k = ease(u / 0.35), seat = SEAT.clone().applyMatrix4(bike.bike.matrixWorld), p = seat.lerp(aimPos, k); p.y = lerp(seat.y, aimPos.y, k) + Math.sin(k * Math.PI) * 0.3; heroAt(p, lerp(yawB, aimYaw, k)); pose(hero, 'ride', 'stand', k); holdGun('back'); }
      else { heroAt(aimPos, aimYaw); const k = ease(seg(u, 0.35, 0.8)); pose(hero, 'stand', 'aim', k); holdGun('back', 'aim', k); }
      const f = fwd(aimYaw), r = rgt(aimYaw), hp = aimPos;
      setCam(hp.clone().addScaledVector(f, -3.4).addScaledVector(r, 0.95).add(V(0, 1.95, 0)), hp.clone().addScaledVector(f, 14).add(V(0, 1.1, 0)), lerp(52, 44, seg(u, 0.5, 1)), 0.2);
    },
    scope(u, time) {
      const n = enemies.length, slot = Math.min(n - 1, Math.floor(u * n)), su = u * n - slot;
      const tgtOf = i => enemies[i].p.clone().add(V(0, 1.35, 0));
      const tA = tgtOf(Math.max(0, slot - 1)), tB = tgtOf(slot), aimT = slot === 0 ? tB : tA.lerp(tB, ease(seg(su, 0, 0.5)));
      heroAt(aimPos, yawTo(aimPos, aimT)); pose(hero, 'aim'); holdGun('aim');
      const eye = aimPos.clone().add(V(0, 1.62, 0)).addScaledVector(fwd(hero.root.rotation.y), 0.35);
      const shot = su > 0.7 && su < 0.78, kick = shot ? (1 - seg(su, 0.7, 0.78)) * 0.6 : 0;
      setCam(eye, aimT.clone().add(V(Math.sin(time * 1.3) * 0.03, Math.sin(time * 1.7) * 0.025 + kick * 0.5, 0)), 11, 0);
      tracer.visible = shot; if (shot) { tracer.position.copy(eye).add(V(0, -0.12, 0)); tracer.lookAt(tB); tracer.scale.set(1, 1, eye.distanceTo(tB) * seg(su, 0.7, 0.74)); }
    },
    final(u, time) {
      const e2 = u < 0.2 ? -1 : u < 0.38 ? (u - 0.2) / 0.18 * 2.2 : u < 0.85 ? 2.2 + (u - 0.38) / 0.47 * 1.4 : 3.6 + (u - 0.85) / 0.15 * 0.6;
      E2.update(e2, time); campFire.update(ss(u, 0.22, 0.4), time);
      if (u < 0.38) {
        const aimYaw = yawTo(aimPos, blastPos); heroAt(aimPos, aimYaw); pose(hero, 'aim', 'stand', ss(u, 0.28, 0.38)); holdGun('aim', 'low', ss(u, 0.28, 0.38)); setWorn(hero, false);
        const f = fwd(aimYaw), r = rgt(aimYaw);
        const ots = C(aimPos.clone().addScaledVector(f, -3.4).addScaledVector(r, 0.95).add(V(0, 1.95, 0)), blastPos.clone().add(V(0, 1.5, 0)), 40);
        const wide = C(aimPos.clone().addScaledVector(f, -8).addScaledVector(r, 2.2).add(V(0, 2.4, 0)), blastPos.clone().add(V(0, 7, 0)), 46, u > 0.2 ? 1.4 * Math.exp(-(u - 0.2) * 20) + 0.3 : 0.15);
        if (u < 0.18) mixCam(C(aimPos.clone().add(V(0, 1.62, 0)), blastPos.clone().add(V(0, 1.4, 0)), 10), ots, ease(seg(u, 0, 0.12)));
        else setCam(wide.p, wide.t, wide.fov, wide.shake);
        tracer.visible = u > 0.17 && u < 0.2; if (tracer.visible) { tracer.position.copy(aimPos).add(V(0, 1.5, 0)); tracer.lookAt(blastPos); tracer.scale.set(1, 1, aimPos.distanceTo(blastPos)); }
      } else {
        const k = seg(u, 0.38, 0.85), p = walkFrom.clone().lerp(walkTo, ease(k) * 0.98 + 0.02 * k); p.y = gy(p.x, p.z);
        heroAt(p, yawTo(walkFrom, walkTo)); setWorn(hero, true);
        if (u < 0.85) { pose(hero, 'stand'); walk(hero, k * 16, 0.9); holdGun('low'); } else { pose(hero, 'stand', 'own', ease(seg(u, 0.85, 0.95))); holdGun('low'); gun.visible = u < 0.88; }
        const push = ease(seg(u, 0.85, 1));
        const c = p.clone().addScaledVector(back, 7.5 - push * 2.5).addScaledVector(side, -1.6).add(V(0, 0.85 + push * 0.3, 0));
        setCam(c, p.clone().add(V(0, 1.45, 0)), 44 - push * 8, 0.28);
      }
    },
  };

  /* ---------------- Frame update ---------------- */
  const VIS = [hero.root, bike.bike, boat, gun, wake, tracer, muzzle];
  const shakeV = V(), tmpV = V();
  return {
    RANGE,
    setScale(px) { SCALE.value = px; },
    update(t, dt, time) {
      const name = sceneAt(t), u = local(t, name);
      // defaults for this frame
      hero.root.visible = !['scope'].includes(name);
      gun.visible = hero.root.visible || name === 'scope';
      bike.bike.visible = ['bike', 'ride', 'jump', 'touch', 'gear', 'scope', 'final'].includes(name) && !(name === 'final' && u > 0.38);
      boat.visible = ['cross', 'land', 'plane', 'bike'].includes(name);
      wake.visible = false; tracer.visible = false; muzzle.visible = false; plane.visible = false;
      if (name !== 'cross') spray.hide();
      if (!['ride', 'touch'].includes(name)) dust.hide();
      if (name !== 'plane') { trail.hide(); engineFire.hide(); }
      if (name !== 'bike') exhaust.hide();
      if (!['open', 'final'].includes(name)) { E2.update(-1, time); campFire.update(0, time); }
      if (name !== 'open' && name !== 'final') setWorn(hero, false);
      holdGun('back');
      // persistent crash site after impact
      const e1 = (t - T_CRASH) * K1;
      E1.update(name === 'open' ? 400 : e1, time); wreck.visible = e1 > 0 || name === 'open'; crashFire.update(e1 > 0 || name === 'open' ? 0.9 : 0, time);
      // enemies: alive, aiming, or down
      const n = enemies.length, su = name === 'scope' ? u * n : name === 'final' || name === 'open' ? n + 1 : -1;
      enemies.forEach((en, i) => {
        const fall = clamp01((su - i - 0.7) / 0.25), alive = fall <= 0;
        const show = ['touch', 'gear', 'scope', 'final'].includes(name) && !(name === 'final' && u > 0.38);
        en.s.root.visible = show;
        if (show) {
          if (alive) { pose(en.s, 'aim'); en.s.root.position.copy(en.p); en.s.root.rotation.set(0, yawTo(en.p, aimPos), 0); }
          else { pose(en.s, 'aim', 'fall', fall); en.s.root.position.copy(en.p).add(V(0, -fall * 0.15, 0)); en.s.root.rotation.set(-fall * 1.45, yawTo(en.p, aimPos), 0); }
        }
        const tagOn = (name === 'gear' && u > 0.5) || name === 'scope';
        en.tag.classList.toggle('on', tagOn);
        en.tag.classList.toggle('dead', !alive);
        if (tagOn) {
          tmpV.copy(en.p).add(V(0, 2.3, 0)).project(camera);
          const vis = tmpV.z < 1 && Math.abs(tmpV.x) < 1.2 && Math.abs(tmpV.y) < 1.2;
          en.tag.style.opacity = vis ? '' : '0';
          en.tag.style.transform = `translate(${((tmpV.x * 0.5 + 0.5) * innerWidth).toFixed(1)}px,${((-tmpV.y * 0.5 + 0.5) * innerHeight).toFixed(1)}px)`;
        }
      });
      (S[name] || S.open)(u, time);
      const fb = E1.flash >= E2.flash ? E1 : E2; flash.position.copy(fb.at); flash.intensity = fb.flash;
      const gb = crashFire.glow >= campFire.glow ? crashFire : campFire; glow.position.copy(gb.at); glow.intensity = gb.glow;
      // camera with a touch of handheld motion
      const sh = reduce ? 0 : cam.shake;
      shakeV.set(Math.sin(time * 1.9) * 0.05 + Math.sin(time * 13.1) * 0.012, Math.sin(time * 1.4) * 0.04 + Math.sin(time * 11.7) * 0.012, 0).multiplyScalar(sh * 3);
      camera.position.copy(cam.p).add(shakeV);
      camera.lookAt(cam.t);
      camera.fov = cam.fov; camera.updateProjectionMatrix();
      return { focus: cam.t, scene: name, u };
    },
  };
}
