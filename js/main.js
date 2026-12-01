/* MOHIT // PIXEL BATTLE — UI layer: scroll -> 3D scene position, stage dots, kinetic type, hits */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const S = (window.__arena = window.__arena || { scenePos: 0, hit: 0 });
  const scenes = $$('.scene'), dots = $$('.dots a');
  const xp = $('#xp'), lv = $('#lv');

  /* Split big words into letters for the 3D flip-in */
  $$('[data-split]').forEach(el => {
    let i = 0;
    el.setAttribute('aria-label', el.textContent.replace(/\s+/g, ' ').trim());
    [...el.childNodes].forEach(node => {
      if (node.nodeType !== 3) return;
      const frag = document.createDocumentFragment();
      [...node.textContent].forEach(ch => {
        if (ch === ' ') { frag.append(' '); return; }
        const s = document.createElement('span');
        s.className = 'ch';
        s.setAttribute('aria-hidden', 'true');
        s.style.setProperty('--i', i++);
        s.textContent = ch;
        frag.append(s);
      });
      node.replaceWith(frag);
    });
  });

  /* Seamless marquees: append one hidden copy of the items */
  $$('.track').forEach(t => [...t.children].forEach(c => {
    const k = c.cloneNode(true);
    k.setAttribute('aria-hidden', 'true');
    k.tabIndex = -1;
    t.append(k);
  }));

  /* Scroll -> continuous scene position (0..7) that drives the voxel morph */
  let tops = [], ticking = false;
  function update() {
    ticking = false;
    const y = scrollY, n = scenes.length;
    let i = 0;
    while (i < n - 1 && y >= tops[i + 1]) i++;
    const span = i < n - 1 ? tops[i + 1] - tops[i] : 1;
    S.scenePos = Math.min(n - 1, i + (i < n - 1 ? (y - tops[i]) / span : 0));
    const max = document.documentElement.scrollHeight - innerHeight;
    xp.style.transform = `scaleX(${max > 0 ? Math.min(1, y / max) : 0})`;
    const cur = Math.round(S.scenePos);
    lv.textContent = `${cur + 1}/${n}`;
    dots.forEach((d, j) => d.classList.toggle('on', j === cur));
  }
  function onScroll() { if (!ticking) { ticking = true; requestAnimationFrame(update); } }
  function measure() { tops = scenes.map(s => s.offsetTop); onScroll(); }
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', measure, { passive: true });
  addEventListener('load', measure);
  measure();

  /* Scene entrances (they replay each time a scene comes back into view) */
  const counted = new WeakSet();
  function countUp(el) {
    if (counted.has(el) || reduce) return;
    counted.add(el);
    const end = +el.dataset.count, t0 = performance.now();
    (function tick(t) {
      const k = Math.min(1, (t - t0) / 1000);
      el.textContent = Math.round(end * (1 - Math.pow(1 - k, 3))) + '+';
      if (k < 1) requestAnimationFrame(tick);
    })(t0);
  }
  const io = new IntersectionObserver(entries => entries.forEach(e => {
    e.target.classList.toggle('on', e.isIntersecting);
    if (e.isIntersecting) $$('[data-count]', e.target).forEach(countUp);
  }), { rootMargin: '-38% 0px -38% 0px' });
  scenes.forEach(s => io.observe(s));
  scenes[0].classList.add('on');

  /* Click anywhere = a hit: floating damage number, and the voxels spark and shake */
  const hits = ['+10 XP', 'HIT!', 'POW!', 'CRIT!', '+25 XP', 'BOOM!', '+50 XP'];
  let combo = 0, last = 0, live = 0;
  if (!reduce) {
    addEventListener('pointerdown', ev => {
      if (ev.button !== 0 || live > 8 || ev.target.closest('a,button')) return;
      const now = performance.now();
      combo = now - last < 900 ? combo + 1 : 0;
      last = now;
      const txt = combo >= 2 ? `COMBO x${combo + 1}` : hits[(Math.random() * hits.length) | 0];
      const d = document.createElement('span');
      d.className = 'dmg' + (txt.includes('CRIT') || combo >= 4 ? ' crit' : txt.includes('XP') ? ' xp' : '');
      d.textContent = txt;
      d.style.left = ev.clientX + 'px';
      d.style.top = ev.clientY + 'px';
      document.body.append(d);
      live++;
      d.addEventListener('animationend', () => { d.remove(); live--; }, { once: true });
      S.hit = now;
    }, { passive: true });
  }

  $('#year').textContent = new Date().getFullYear();
})();
