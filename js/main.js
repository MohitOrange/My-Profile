/* MOHIT // Battle Arena — UI layer (no dependencies) */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---- Shared scroll state (read by arena.js) ---- */
  const state = window.__arena = window.__arena || { progress: 0, stage: 0 };

  /* ---- XP bar + level (rAF-throttled, passive) ---- */
  const xp = $('#xp'), xpLabel = $('#xp-label'), lv = $('#lv');
  let ticking = false;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      const max = document.documentElement.scrollHeight - innerHeight;
      const p = max > 0 ? Math.min(1, Math.max(0, scrollY / max)) : 0;
      state.progress = p;
      xp.style.transform = `scaleX(${p})`;
      xpLabel.textContent = p > 0.985 ? 'MAX XP!' : `${Math.round(p * 9999)} XP`;
      ticking = false;
    });
  }
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onScroll, { passive: true });
  onScroll();

  /* ---- Stage tracking: nav highlight, level, toast ---- */
  const stages = $$('section[data-stage]');
  const tabs = $$('.tab');
  const toast = $('#toast');
  let current = -1, toastTimer = 0, firstToast = true;
  function setStage(sec) {
    const n = +sec.dataset.stage;
    if (n === current) return;
    current = n; state.stage = n;
    lv.textContent = `LV ${n + 1}`;
    tabs.forEach(t => t.classList.toggle('on', t.getAttribute('href') === '#' + sec.id));
    if (firstToast) { firstToast = false; return; }
    toast.textContent = n === 0 ? 'ROUND 1 · FIGHT!' : `STAGE ${String(n).padStart(2, '0')} · ${sec.dataset.name}`;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 1400);
  }
  const stageObs = new IntersectionObserver(entries => {
    entries.forEach(e => { if (e.isIntersecting) setStage(e.target); });
  }, { rootMargin: '-45% 0px -50% 0px' });
  stages.forEach(s => stageObs.observe(s));

  /* ---- Reveal (3D fly-in) + stat bars + counters ---- */
  const revealObs = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (!e.isIntersecting) return;
      e.target.classList.add('in');
      $$('[data-count]', e.target).forEach(countUp);
      revealObs.unobserve(e.target);
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
  $$('.rv').forEach(el => revealObs.observe(el));
  // Stat bars that are not inside a .rv wrapper
  $$('.stat-bar').forEach(bar => { if (!bar.closest('.rv')) revealObs.observe(bar); });

  function countUp(el) {
    const target = +el.dataset.count;
    if (reduce) { el.textContent = target + '+'; return; }
    const t0 = performance.now(), dur = 1100;
    (function step(t) {
      const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      el.textContent = Math.round(target * e) + '+';
      if (k < 1) requestAnimationFrame(step);
    })(t0);
  }

  /* ---- Click = damage numbers ---- */
  const hits = ['+10 XP', 'HIT!', 'COMBO x2', '+25 XP', 'POW!', 'CRIT!', 'COMBO x3', '+50 XP'];
  let combo = 0, lastHit = 0, live = 0;
  if (!reduce) {
    addEventListener('pointerdown', ev => {
      if (ev.button !== 0 || live > 8) return;
      const now = performance.now();
      combo = now - lastHit < 900 ? combo + 1 : 0;
      lastHit = now;
      const txt = combo >= 2 ? `COMBO x${combo + 1}` : hits[(Math.random() * hits.length) | 0];
      const d = document.createElement('span');
      d.className = 'dmg' + (txt.includes('CRIT') || combo >= 4 ? ' crit' : txt.includes('XP') ? ' xp' : '');
      d.textContent = txt;
      d.style.left = ev.clientX + 'px';
      d.style.top = ev.clientY + 'px';
      document.body.appendChild(d);
      live++;
      d.addEventListener('animationend', () => { d.remove(); live--; }, { once: true });
      state.hit = now; // arena.js shakes the camera a little
    }, { passive: true });
  }

  /* ---- Mission filter (game modes) ---- */
  const modes = $$('.mode'), missions = $$('.mission');
  modes.forEach(btn => btn.addEventListener('click', () => {
    const m = btn.dataset.mode;
    modes.forEach(b => { const on = b === btn; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    missions.forEach(card => {
      const show = m === 'all' || card.dataset.cat.split(' ').includes(m);
      card.hidden = !show;
      if (show) card.classList.add('in');
    });
  }));

  /* ---- Pause menu ---- */
  const menu = $('#menu'), pause = $('#pause'), resume = $('#resume');
  function toggleMenu(open) {
    menu.classList.toggle('open', open);
    pause.setAttribute('aria-expanded', open);
    document.documentElement.style.overflow = open ? 'hidden' : '';
    if (open) resume.focus(); else pause.focus({ preventScroll: true });
  }
  pause.addEventListener('click', () => toggleMenu(true));
  resume.addEventListener('click', () => toggleMenu(false));
  menu.addEventListener('click', e => { if (e.target === menu || e.target.closest('a')) toggleMenu(false); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && menu.classList.contains('open')) toggleMenu(false); });

  /* ---- CONTINUE? countdown (only while visible) ---- */
  const count = $('#count');
  let n = 9, timer = 0;
  new IntersectionObserver(([e]) => {
    clearInterval(timer);
    if (e.isIntersecting && !reduce) {
      timer = setInterval(() => { n = n <= 0 ? 9 : n - 1; count.textContent = n; }, 1000);
    }
  }).observe(count);

  $('#year').textContent = new Date().getFullYear();
})();
