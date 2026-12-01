/* MOHIT // PIXEL BATTLE — voxel cubes that explode and re-assemble into pixel art as you scroll.
   One InstancedMesh for every cube (1 draw call), toon shading, sparks + shockwave on impact. */
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js';

const canvas = document.getElementById('arena');
const S = (window.__arena = window.__arena || { scenePos: 0, hit: 0 });
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const small = Math.min(innerWidth, innerHeight) < 700 || (navigator.hardwareConcurrency || 8) <= 4;

let renderer = null;
try {
  renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: (devicePixelRatio || 1) < 2, powerPreference: 'high-performance' });
} catch (e) { /* no WebGL: the HTML fallback stays */ }
if (renderer) { try { init(); } catch (e) { console.warn('3D disabled:', e); } }

function init() {
  /* ---------------- Pixel art ---------------- */
  const PAL = { K: 0x1B1530, W: 0xFFFFFF, L: 0xEEF4FB, S: 0xB9C7DC, Y: 0xFFC531, O: 0xFF8A00, R: 0xFF3B3B,
    B: 0x2F6BFF, C: 0x8FDBFF, P: 0x8B5CF6, G: 0x22C86F, N: 0xB8825A, M: 0xFF4FA3 };
  const FONT = {
    M: ['X...X', 'XX.XX', 'X.X.X', 'X.X.X', 'X...X', 'X...X', 'X...X'],
    O: ['.XXX.', 'X...X', 'X...X', 'X...X', 'X...X', 'X...X', '.XXX.'],
    H: ['X...X', 'X...X', 'X...X', 'XXXXX', 'X...X', 'X...X', 'X...X'],
    I: ['XXX', '.X.', '.X.', '.X.', '.X.', '.X.', 'XXX'],
    T: ['XXXXX', '..X..', '..X..', '..X..', '..X..', '..X..', '..X..'],
    G: ['.XXX.', 'X...X', 'X....', 'X.XXX', 'X...X', 'X...X', '.XXX.'],
  };
  const word = (txt, cols) => {
    const rows = Array(7).fill('');
    [...txt].forEach((ch, i) => FONT[ch].forEach((r, y) => {
      rows[y] += r.replace(/X/g, cols[i % cols.length]) + (i < txt.length - 1 ? '.' : '');
    }));
    return rows;
  };
  const codeArt = () => { // "</>"
    const W = 21, H = 13, g = Array.from({ length: H }, () => Array(W).fill('.'));
    for (let y = 0; y < H; y++) {
      const d = Math.round(Math.abs(y - 6) * 0.75);
      g[y][d] = g[y][d + 1] = 'B';
      g[y][W - 1 - d] = g[y][W - 2 - d] = 'G';
      const s = Math.round(12 - y / 3);
      g[y][s] = g[y][s + 1] = 'Y';
    }
    return g.map(r => r.join(''));
  };
  const SWORD = ['.............KKK', '............KLWK', '...........KLWSK', '..........KLWSK.', '.........KLWSK..', '........KLWSK...',
    '.......KLWSK....', '..KK..KLWSK.....', '..KYKKLWSK......', '...KYYWSK.......', '....KYYK........', '...KRKYYK.......',
    '..KRK.KYYK......', '.KRK...KK.......', 'KYK.............', 'KK..............'];
  const ROBOT = ['.......RR.......', '.......KK.......', '...KKKKKKKKKK...', '..KCCCCCCCCCCK..', '..KCKKKCCKKKCK..',
    'KKKCKWKCCKWKCKKK', 'KPKCKKKCCKKKCKPK', 'KPKCCCCCCCCCCKPK', 'KKKCCKKKKKKCCKKK', '..KCCKYYYYKCCK..',
    '..KCCKKKKKKCCK..', '..KCCCCCCCCCCK..', '...KKKKKKKKKK...'];
  const PAD = ['..KKKK....KKKK..', '.KPPPPKKKKPPPPK.', 'KPPPPPPPPPPPPPPK', 'KPPKPPPPPPPPRPPK', 'KPKKKPPPPPPGPBPK',
    'KPPKPPPPPPPPYPPK', 'KPPPPPPKKPPPPPPK', 'KPPPPPK..KPPPPPK', '.KPPPK....KPPPK.', '..KKK......KKK..'];
  const ROCKET = ['.....KK.....', '....KRRK....', '...KRRRRK...', '...KWWWWK...', '...KWCCWK...', '...KWCCWK...',
    '...KWWWWK...', '...KWWWWK...', '..KKWWWWKK..', '.KRKWWWWKRK.', 'KRRKWWWWKRRK', 'KRKKKKKKKKRK',
    'KK.KYOOYK.KK', '....KYYK....', '.....OO.....', '.....YY.....'];
  const TROPHY = ['..KKKKKKKKKKKK..', 'KKKYYYYYYYYYYKKK', 'KYKYWYYYYYYYOKYK', 'KYKYWYYYYYYYOKYK', 'KKKYYYYYYYYYOKKK',
    '...KYYYYYYYOK...', '....KYYYYYOK....', '.....KKYYKK.....', '.......YO.......', '.......YO.......',
    '.....KKYOKK.....', '....KYYYYYOK....', '...KKKKKKKKKK...', '...KNNNNNNNNK...', '...KKKKKKKKKK...'];

  // side: where the art sits (0 = centre/top, 1 = right, -1 = left) — matches the HTML text layout
  const SCENES = [
    { art: word('MOHIT', ['R', 'O', 'Y', 'G', 'B']), sub: 3, side: 0 },
    { art: SWORD, sub: 3, side: 1 },
    { art: codeArt(), sub: 3, side: -1 },
    { art: ROBOT, sub: 2, side: 1 },
    { art: PAD, sub: 2, side: 0 },
    { art: ROCKET, sub: 2, side: 1 },
    { art: TROPHY, sub: 2, side: -1 },
    { art: word('GG', ['Y', 'R']), sub: 4, side: 0 },
  ];
  const SC = SCENES.length;

  let seed = 20261201;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const col = new THREE.Color();

  const forms = SCENES.map(sc => {
    const rows = sc.art, h = rows.length, w = Math.max(...rows.map(r => r.length)), sub = sc.sub;
    const pts = [], cols = [];
    rows.forEach((r, y) => [...r].forEach((ch, x) => {
      if (!(ch in PAL)) return;
      col.set(PAL[ch]);
      for (let i = 0; i < sub; i++) for (let j = 0; j < sub; j++) {
        pts.push(x + (i + 0.5) / sub - w / 2, h / 2 - y - (j + 0.5) / sub);
        cols.push(col.r, col.g, col.b);
      }
    }));
    const n = pts.length / 2, order = [...Array(n).keys()];
    for (let i = n - 1; i > 0; i--) { const j = (rnd() * (i + 1)) | 0; [order[i], order[j]] = [order[j], order[i]]; }
    const P = new Float32Array(n * 2), C = new Float32Array(n * 3);
    order.forEach((o, i) => { P[i * 2] = pts[o * 2]; P[i * 2 + 1] = pts[o * 2 + 1]; C.set(cols.slice(o * 3, o * 3 + 3), i * 3); });
    return { P, C, n, w, h, sub, rad: Math.max(w, h) / 2 };
  });

  const N = Math.max(...forms.map(F => F.n)) + (small ? 40 : 80);
  const delay = new Float32Array(N), bx = new Float32Array(N), by = new Float32Array(N), bz = new Float32Array(N);
  const spx = new Float32Array(N), spy = new Float32Array(N);
  const dAng = new Float32Array(N), dRad = new Float32Array(N), dY = new Float32Array(N), dSpd = new Float32Array(N), dCol = new Float32Array(N * 3);
  const debrisPal = [PAL.R, PAL.Y, PAL.B, PAL.G, PAL.P, PAL.M, PAL.O, PAL.C];
  for (let c = 0; c < N; c++) {
    delay[c] = rnd() * 0.35;
    const th = rnd() * Math.PI * 2, ph = Math.acos(rnd() * 2 - 1), m = 5 + rnd() * 11;
    bx[c] = Math.sin(ph) * Math.cos(th) * m; by[c] = Math.sin(ph) * Math.sin(th) * m; bz[c] = (Math.cos(ph) * 0.6 + 0.45) * m;
    spx[c] = (rnd() - 0.5) * 9; spy[c] = (rnd() - 0.5) * 9;
    dAng[c] = rnd() * Math.PI * 2; dRad[c] = 0.75 + rnd() * 0.6; dY[c] = rnd() * 2 - 1; dSpd[c] = (rnd() < 0.5 ? -1 : 1) * (0.12 + rnd() * 0.22);
    col.set(debrisPal[c % debrisPal.length]); dCol[c * 3] = col.r; dCol[c * 3 + 1] = col.g; dCol[c * 3 + 2] = col.b;
  }

  /* ---------------- Scene ---------------- */
  let dpr = Math.min(devicePixelRatio || 1, small ? 1.5 : 1.75);
  renderer.setPixelRatio(dpr);
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xE6F6FF, 70, 170);
  const CAMZ = 42;
  const camera = new THREE.PerspectiveCamera(45, 1, 1, 230);
  camera.position.z = CAMZ;
  scene.add(new THREE.HemisphereLight(0xffffff, 0xffd7a1, 1.3));
  const sun = new THREE.DirectionalLight(0xffffff, 1.75);
  sun.position.set(-18, 26, 40);
  scene.add(sun);

  const grad = new THREE.DataTexture(new Uint8Array([120, 190, 255]), 3, 1, THREE.RedFormat);
  grad.minFilter = grad.magFilter = THREE.NearestFilter;
  grad.needsUpdate = true;
  const toon = c => new THREE.MeshToonMaterial({ color: c, gradientMap: grad });

  const cubes = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), toon(0xffffff), N);
  cubes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  cubes.setColorAt(0, col.set(0xffffff));
  cubes.instanceColor.setUsage(THREE.DynamicDrawUsage);
  cubes.frustumCulled = false;
  scene.add(cubes);
  const MAT = cubes.instanceMatrix.array, COL = cubes.instanceColor.array;

  // Background: drifting clouds + a few floating islands (instanced, cheap)
  const PUFFS = [[0, 0, 0, 3], [2.7, -0.5, 0.4, 2.2], [-2.6, -0.6, -0.3, 2.3], [1, 1.3, 0.2, 2]];
  const clouds = Array.from({ length: small ? 8 : 14 }, () => ({ x: rnd() * 180 - 90, y: rnd() * 56 - 20, z: -28 - rnd() * 60, v: 0.6 + rnd() * 1.2, s: 0.9 + rnd() * 0.9 }));
  const cloudMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), toon(0xffffff), clouds.length * PUFFS.length);
  scene.add(cloudMesh);
  const dummy = new THREE.Object3D();
  const isles = [[-36, -17, -62, 7], [38, -13, -72, 8], [-10, -27, -55, 6], [22, 15, -95, 5], [-42, 13, -98, 6]];
  [[new THREE.CylinderGeometry(1, 0.94, 0.8, 8), 0x6EDB83, 0], [new THREE.CylinderGeometry(0.94, 0.7, 0.8, 8), 0xE6A862, -0.8],
    [new THREE.ConeGeometry(0.7, 2.2, 8), 0xB8825A, -2.3]].forEach(([g, c, yo], pi) => {
    const im = new THREE.InstancedMesh(g, toon(c), isles.length);
    isles.forEach((it, i) => {
      dummy.position.set(it[0], it[1] + yo * it[3] * 0.6, it[2]);
      dummy.rotation.set(pi === 2 ? Math.PI : 0, i, 0);
      dummy.scale.set(it[3], it[3] * 0.6, it[3]);
      dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix);
    });
    scene.add(im);
  });

  // Impact FX: pixel sparks + shockwave ring
  const SP = small ? 110 : 170;
  const spPos = new Float32Array(SP * 3).fill(-999), spCol = new Float32Array(SP * 3), spVel = new Float32Array(SP * 3), spLife = new Float32Array(SP);
  const spGeo = new THREE.BufferGeometry();
  spGeo.setAttribute('position', new THREE.BufferAttribute(spPos, 3).setUsage(THREE.DynamicDrawUsage));
  spGeo.setAttribute('color', new THREE.BufferAttribute(spCol, 3));
  const sparks = new THREE.Points(spGeo, new THREE.PointsMaterial({ size: 1.25, vertexColors: true, depthWrite: false }));
  sparks.frustumCulled = false;
  scene.add(sparks);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 64), new THREE.MeshBasicMaterial({ color: 0xFF8A00, transparent: true, opacity: 0, depthWrite: false }));
  scene.add(ring);
  let ringT = 1, ringR = 10, shake = 0, sparksLive = false;

  /* ---------------- Layout (responsive) ---------------- */
  const anchors = SCENES.map(() => new THREE.Vector3()), fits = new Float32Array(SC);
  function layout() {
    const w = innerWidth, h = innerHeight, aspect = w / h;
    renderer.setSize(w, h, false);
    camera.aspect = aspect;
    camera.fov = aspect < 0.8 ? 58 : 45;
    camera.updateProjectionMatrix();
    const vh = 2 * CAMZ * Math.tan(camera.fov * Math.PI / 360), vw = vh * aspect, portrait = aspect < 0.95;
    forms.forEach((F, j) => {
      const side = SCENES[j].side;
      if (portrait) { anchors[j].set(0, vh * 0.2, 0); fits[j] = Math.min(vw * 0.84 / F.w, vh * 0.34 / F.h); }
      else if (side === 0) { anchors[j].set(0, vh * 0.14, 0); fits[j] = Math.min(vw * 0.74 / F.w, vh * 0.42 / F.h); }
      else { anchors[j].set(side * vw * 0.25, -vh * 0.02, 0); fits[j] = Math.min(vw * 0.36 / F.w, vh * 0.62 / F.h); }
    });
  }

  /* Position/size/colour of cube c inside formation j (or orbiting as debris) */
  const PA = {}, PB = {};
  let cs = 1, sn = 0, ct = 1, st = 0;
  function place(j, c, t, o) {
    const F = forms[j], a = anchors[j], fit = fits[j];
    if (c < F.n) {
      const x = F.P[c * 2] * fit, y = F.P[c * 2 + 1] * fit;
      const z = reduce ? 0 : Math.sin(t * 2.1 + x * 0.3 + y * 0.22) * 0.18 * fit;
      const x1 = x * cs + z * sn, z1 = z * cs - x * sn;
      o.x = a.x + x1; o.y = a.y + y * ct - z1 * st; o.z = a.z + y * st + z1 * ct;
      o.s = fit / F.sub * 0.92; o.d = fit * 0.9;
      o.r = F.C[c * 3]; o.g = F.C[c * 3 + 1]; o.b = F.C[c * 3 + 2];
    } else {
      const R = (F.rad * fit + 3) * dRad[c], ang = dAng[c] + t * dSpd[c];
      o.x = a.x + Math.cos(ang) * R; o.y = a.y + dY[c] * R * 0.5 + Math.sin(t * 0.8 + c) * 0.5; o.z = a.z + Math.sin(ang) * R * 0.5 - 3;
      o.s = o.d = 0.5;
      o.r = dCol[c * 3]; o.g = dCol[c * 3 + 1]; o.b = dCol[c * 3 + 2];
    }
  }

  function impact(j, power = 1) {
    const F = forms[j], a = anchors[j], fit = fits[j];
    ring.position.set(a.x, a.y, a.z - 1.5);
    ringT = 0; ringR = F.rad * fit * 1.6 + 6;
    for (let s = 0; s < SP; s++) {
      const c = (rnd() * F.n) | 0, ang = rnd() * Math.PI * 2, v = (7 + rnd() * 16) * power;
      spPos[s * 3] = a.x + F.P[c * 2] * fit; spPos[s * 3 + 1] = a.y + F.P[c * 2 + 1] * fit; spPos[s * 3 + 2] = 1.5;
      spVel[s * 3] = Math.cos(ang) * v; spVel[s * 3 + 1] = Math.sin(ang) * v + 7; spVel[s * 3 + 2] = rnd() * 10;
      spCol[s * 3] = F.C[c * 3]; spCol[s * 3 + 1] = F.C[c * 3 + 1]; spCol[s * 3 + 2] = F.C[c * 3 + 2];
      spLife[s] = (0.5 + rnd() * 0.7) * (0.6 + power * 0.4);
    }
    spGeo.attributes.color.needsUpdate = true;
    sparksLive = true;
    shake = 0.55 * power;
  }

  /* ---------------- Loop ---------------- */
  const clock = new THREE.Clock();
  const ease = k => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
  const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
  let sp = S.scenePos || 0, mx = 0, my = 0, tmx = 0, tmy = 0, intro = reduce ? 1 : 0, introDone = reduce;
  let lastAsm = -1, lastHit = S.hit || 0, sized = false, dirty = true, first = true, frames = 0, acc = 0;
  addEventListener('pointermove', e => { tmx = e.clientX / innerWidth - 0.5; tmy = e.clientY / innerHeight - 0.5; }, { passive: true });
  addEventListener('resize', () => { sized = false; dirty = true; }, { passive: true });

  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
    if (!sized) { layout(); sized = true; }
    const target = Math.max(0, Math.min(SC - 1, S.scenePos || 0));
    if (reduce) {
      if (!dirty && Math.abs(target - sp) < 1e-4) return;
      sp = target; dirty = false;
    } else {
      sp += (target - sp) * Math.min(1, dt * 4.5);
      mx += (tmx - mx) * Math.min(1, dt * 3); my += (tmy - my) * Math.min(1, dt * 3);
      if (intro < 1) intro = Math.min(1, intro + dt / 2.1);
    }
    const i = Math.min(SC - 2, Math.floor(sp)), f = clamp01(sp - i);
    const k = reduce ? (f < 0.5 ? 0 : 1) : clamp01((f - 0.14) / 0.72);
    const sw = reduce ? 0 : Math.sin(t * 0.55) * 0.28 + mx * 0.55, tl = reduce ? 0 : my * 0.3;
    cs = Math.cos(sw); sn = Math.sin(sw); ct = Math.cos(tl); st = Math.sin(tl);
    const a0 = anchors[0];

    for (let c = 0; c < N; c++) {
      place(i, c, t, PA); place(i + 1, c, t, PB);
      const e = ease(clamp01((k - delay[c]) / 0.65)), arc = Math.sin(e * Math.PI);
      let x = PA.x + (PB.x - PA.x) * e + bx[c] * arc, y = PA.y + (PB.y - PA.y) * e + by[c] * arc, z = PA.z + (PB.z - PA.z) * e + bz[c] * arc;
      let s = (PA.s + (PB.s - PA.s) * e) * (1 + arc * 0.6);
      let d = (PA.d + (PB.d - PA.d) * e) * (1 - arc) + s * arc;
      let rx = tl + spx[c] * arc, ry = sw + spy[c] * arc;
      if (intro < 1) {
        const ki = ease(clamp01((intro - delay[c]) / 0.65)), inv = 1 - ki;
        x = a0.x + bx[c] * 3.2 + (x - a0.x - bx[c] * 3.2) * ki;
        y = a0.y + by[c] * 3.2 + (y - a0.y - by[c] * 3.2) * ki;
        z = bz[c] * 2.2 + (z - bz[c] * 2.2) * ki;
        s *= 0.25 + 0.75 * ki; d *= 0.25 + 0.75 * ki;
        rx += spx[c] * inv * 2; ry += spy[c] * inv * 2;
      }
      dummy.position.set(x, y, z); dummy.rotation.set(rx, ry, 0); dummy.scale.set(s, s, d);
      dummy.updateMatrix(); dummy.matrix.toArray(MAT, c * 16);
      COL[c * 3] = PA.r + (PB.r - PA.r) * e; COL[c * 3 + 1] = PA.g + (PB.g - PA.g) * e; COL[c * 3 + 2] = PA.b + (PB.b - PA.b) * e;
    }
    cubes.instanceMatrix.needsUpdate = true;
    cubes.instanceColor.needsUpdate = true;

    // Impacts: when a formation fully assembles, after the intro, and on clicks
    if (!introDone && intro >= 1) { introDone = true; lastAsm = k >= 0.999 ? i + 1 : k <= 0.001 ? i : -1; impact(Math.round(sp)); }
    else if (introDone) {
      const asm = k >= 0.999 ? i + 1 : k <= 0.001 ? i : -1;
      if (asm >= 0 && asm !== lastAsm) { if (!reduce) impact(asm); lastAsm = asm; }
    }
    if (S.hit !== lastHit) { lastHit = S.hit; if (!reduce) impact(Math.round(sp), 0.55); }

    if (sparksLive) {
      sparksLive = false;
      for (let s = 0; s < SP; s++) {
        if (spLife[s] <= 0) continue;
        spLife[s] -= dt;
        if (spLife[s] <= 0) { spPos[s * 3 + 1] = -999; continue; }
        sparksLive = true;
        spVel[s * 3 + 1] -= 26 * dt;
        spPos[s * 3] += spVel[s * 3] * dt; spPos[s * 3 + 1] += spVel[s * 3 + 1] * dt; spPos[s * 3 + 2] += spVel[s * 3 + 2] * dt;
      }
      spGeo.attributes.position.needsUpdate = true;
    }
    if (ringT < 1) {
      ringT = Math.min(1, ringT + dt / 0.75);
      ring.scale.setScalar(1 + (1 - Math.pow(1 - ringT, 3)) * ringR);
      ring.material.opacity = 0.8 * (1 - ringT);
    }

    let q = 0;
    clouds.forEach(cl => {
      const x = ((cl.x + t * cl.v + 90) % 180 + 180) % 180 - 90;
      PUFFS.forEach(p => {
        dummy.position.set(x + p[0] * cl.s, cl.y + p[1] * cl.s, cl.z + p[2] * cl.s);
        dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(p[3] * cl.s);
        dummy.updateMatrix(); cloudMesh.setMatrixAt(q++, dummy.matrix);
      });
    });
    cloudMesh.instanceMatrix.needsUpdate = true;

    shake *= Math.pow(0.015, dt);
    camera.position.set(mx * 2.2 + (Math.random() - 0.5) * shake, -my * 1.5 + (Math.random() - 0.5) * shake, CAMZ);
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);

    if (first) { first = false; canvas.classList.add('ready'); document.documentElement.classList.add('webgl-on'); }
    if (!reduce && ++frames === 90) {
      if (acc / 90 > 0.024 && dpr > 1) { dpr = Math.max(1, dpr - 0.25); renderer.setPixelRatio(dpr); sized = false; }
      frames = 0; acc = 0;
    } else acc += dt;
  });
}
