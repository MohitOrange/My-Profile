/* MOHIT // DROP ZONE — UI layer: scroll -> camera flight, compass ticks, alive counter, hit markers */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const S = (window.__arena = window.__arena || { scenePos: 0 });
  const scenes = $$('.scene');
  const alive = $('#alive'), phase = $('#phase');

  /* Compass strip: a tick every 15°, covering -180°..540° so it can scroll seamlessly */
  const strip = $('#strip');
  if (strip) {
    const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
    const frag = document.createDocumentFragment();
    for (let d = -180; d <= 540; d += 15) {
      const n = ((d % 360) + 360) % 360, s = document.createElement('span');
      s.textContent = names[n] ?? n;
      if (n % 90 === 0) s.className = 'c'; else if (!(n in names)) s.className = 't';
      s.style.left = (d + 180) * 2 + 'px';
      frag.append(s);
    }
    strip.append(frag);
  }

  /* Scroll -> continuous section position (0..6) that drives the camera flight */
  let tops = [], ticking = false, lastAlive = -1;
  function update() {
    ticking = false;
    const y = scrollY, n = scenes.length;
    let i = 0;
    while (i < n - 1 && y >= tops[i + 1]) i++;
    const span = i < n - 1 ? tops[i + 1] - tops[i] : 1;
    S.scenePos = Math.min(n - 1, i + (i < n - 1 ? (y - tops[i]) / span : 0));
    const left = Math.max(1, Math.round(100 - (S.scenePos / (n - 1)) * 99));
    if (left !== lastAlive) { lastAlive = left; alive.textContent = left; }
    const cur = Math.round(S.scenePos);
    phase.innerHTML = `Phase <b>${cur + 1}</b>/${n}`;
    slots.forEach((s, j) => s.classList.toggle('on', j === cur % 3));
    if (cur !== lastStage) { lastStage = cur; post(STAGE_FEED[cur]); }
  }

  /* Feed under the minimap */
  const feed = $('#feed'), slots = $$('.slot');
  const STAGE_FEED = ['jumped from the <b>plane</b>', 'landed in <b>town</b>', 'looted <b>Unity 6</b>', 'opened the <b>map</b>', '<b>zone</b> is closing', 'secured the <b>airdrop</b>', 'reached the <b>final circle</b>'];
  const SHIPPED = ['GTA Neon Coast', 'Neon Brawl', 'Finger Ninja', 'Unity AI Skill', 'Hand-Verse', 'ASCII Vision', '2D Shooting'];
  let lastStage = -1;
  function post(html) {
    if (!feed) return;
    const li = document.createElement('li');
    li.innerHTML = 'Mohit ' + html;
    feed.prepend(li);
    while (feed.children.length > 3) feed.lastElementChild.remove();
    li.addEventListener('animationend', () => li.remove(), { once: true });
  }
  if (!reduce) setInterval(() => { if (!document.hidden) post(`shipped <b>${SHIPPED[(Math.random() * SHIPPED.length) | 0]}</b>`); }, 7000);
  setTimeout(() => { const l = $('#loader'); if (l) l.classList.add('done'); }, 9000);
  function onScroll() { if (!ticking) { ticking = true; requestAnimationFrame(update); } }
  function measure() { tops = scenes.map(s => s.offsetTop); onScroll(); }
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', measure, { passive: true });
  addEventListener('load', measure);
  measure();

  /* Section entrances (replay when a section comes back) */
  const io = new IntersectionObserver(entries => entries.forEach(e => e.target.classList.toggle('on', e.isIntersecting)),
    { rootMargin: '-30% 0px -30% 0px' });
  scenes.forEach(s => io.observe(s));
  scenes[0].classList.add('on');

  /* Click = shot: hit marker + damage number */
  let live = 0;
  if (!reduce) {
    addEventListener('pointerdown', ev => {
      if (ev.button !== 0 || live > 10 || ev.target.closest('a,button')) return;
      const crit = Math.random() < 0.2;
      const mark = document.createElement('i');
      mark.className = 'hit';
      const dmg = document.createElement('span');
      dmg.className = 'dmg' + (crit ? ' crit' : '');
      dmg.textContent = crit ? 'HEADSHOT ' + (90 + ((Math.random() * 40) | 0)) : String(18 + ((Math.random() * 30) | 0));
      [mark, dmg].forEach(el => {
        el.style.left = ev.clientX + 'px';
        el.style.top = ev.clientY + 'px';
        document.body.append(el);
        live++;
        el.addEventListener('animationend', () => { el.remove(); live--; }, { once: true });
      });
    }, { passive: true });
  }

  $('#year').textContent = new Date().getFullYear();
})();
