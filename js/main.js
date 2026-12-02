/* MOHIT // THE FILM — scroll timeline: maps scroll to film time and drives every overlay.
   The 3D film (arena.js + film.js) reads window.__arena.t; this file needs no WebGL. */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);

  // Scene order and length (1 unit = one screen of scrolling)
  const SCENES = [['open', 1.3], ['cross', 2.0], ['land', 1.0], ['plane', 1.6], ['bike', 0.9], ['ride', 2.2], ['jump', 1.6], ['touch', 1.3], ['gear', 0.8], ['scope', 3.6], ['final', 2.2]];
  window.FILM = { SCENES };
  const TOTAL = SCENES.reduce((a, s) => a + s[1], 0), RANGE = {};
  { let acc = 0; for (const [n, w] of SCENES) { RANGE[n] = [acc / TOTAL, (acc + w) / TOTAL]; acc += w; } }
  const CHAPTER = { open: 'Cold open', cross: '01 · The Crossing', land: '02 · Landfall', plane: '02 · Landfall', bike: '03 · The Ride', ride: '03 · The Ride', jump: '03 · The Jump', touch: '03 · Touchdown', gear: '04 · Lock & Load', scope: '04 · Ten Targets', final: '05 · We Own The World' };

  const S = (window.__arena = window.__arena || {});
  const film = $('#film'), prog = $('#prog'), chap = $('#chap'), hint = $('#hint'), toast = $('#toast');
  const ovs = $$('.ov[data-scene]').map(el => ({ el, scene: el.dataset.scene, from: +el.dataset.from, to: +el.dataset.to }));
  const projects = $$('#projects li'), skillsUl = $('#skills'), skn = $('#skn'), range = $('#range'), flash = $('#flash'), hitm = $('#hitm');
  const skillNames = $$('#etags > span').map(s => s.textContent.replace(/\s+/g, ' ').trim());
  const nP = projects.length, nS = skillNames.length;

  function size() { film.style.height = Math.round((TOTAL + 1) * innerHeight) + 'px'; onScroll(); }
  const fire = (el, cls) => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };

  let ticking = false, lastKills = 0, lastBlast = false, lastScene = '', lastCp = -1;
  function update() {
    ticking = false;
    const max = document.documentElement.scrollHeight - innerHeight;
    const t = max > 0 ? clamp01(scrollY / max) : 0;
    S.t = t;
    let scene = SCENES[SCENES.length - 1][0];
    for (const [n] of SCENES) if (t <= RANGE[n][1]) { scene = n; break; }
    const u = clamp01((t - RANGE[scene][0]) / (RANGE[scene][1] - RANGE[scene][0]));

    for (const o of ovs) o.el.classList.toggle('on', o.scene === scene && u >= o.from && u <= o.to);
    document.body.dataset.scene = scene;
    prog.style.transform = `scaleX(${t})`;
    hint.classList.toggle('on', t < 0.015);
    if (scene !== lastScene) { chap.textContent = CHAPTER[scene]; lastScene = scene; }

    // Ride: projects appear as checkpoints are passed
    let cp = -1;
    projects.forEach((li, i) => {
      const at = (0.1 + (i / Math.max(1, nP - 1)) * 0.78) * 0.96 + 0.04, on = scene === 'ride' ? u >= at : RANGE.ride[1] < t;
      li.classList.toggle('on', on);
      if (scene === 'ride' && u >= at && u < at + 0.09) cp = i;
    });
    if (cp !== lastCp) {
      lastCp = cp;
      toast.classList.toggle('on', cp >= 0);
      if (cp >= 0) toast.innerHTML = `Checkpoint ${String(cp + 1).padStart(2, '0')} <b>${projects[cp].textContent.trim()}</b>`;
    }

    // Scope: each kill reveals a skill
    let kills = 0;
    if (scene === 'scope') kills = Math.max(0, Math.min(nS, Math.floor(u * nS + 0.3)));
    else if (t > RANGE.scope[1]) kills = nS;
    if (kills !== lastKills) {
      if (kills > lastKills && scene === 'scope') { fire(flash, 'go'); fire(hitm, 'go'); }
      skillsUl.innerHTML = skillNames.slice(0, kills).map((s, i) => `<li><i>${String(i + 1).padStart(2, '0')}</i>${s}</li>`).join('');
      skn.textContent = kills;
      lastKills = kills;
    }
    if (scene === 'scope') range.textContent = `RNG ${22 + (Math.min(nS - 1, Math.floor(u * nS)) % 3) * 8 + 4}m`;
    const blast = scene === 'final' && u > 0.2;
    if (blast && !lastBlast) fire(flash, 'boom');
    lastBlast = blast;
  }
  function onScroll() { if (!ticking) { ticking = true; requestAnimationFrame(update); } }
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', size, { passive: true });
  size();

  setTimeout(() => { const l = $('#loader'); if (l) l.classList.add('done'); }, 15000);
  $('#year').textContent = new Date().getFullYear();
})();
