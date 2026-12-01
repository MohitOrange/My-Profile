/* MOHIT — cinematic mission site: strip art, active mission tracking, reveals, parallax and embers. */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const strips = $$('.strip');
  const nav = $('.nav'), menu = $('#menu');

  // Strip art: the first loads at once, the rest just before they scroll into view
  const paint = s => {
    if (s.dataset.painted) return;
    s.dataset.painted = '1';
    const bg = $('.bg', s);
    if (bg && s.dataset.img) bg.style.backgroundImage = `url("${s.dataset.img}")`;
    if (bg && s.dataset.pos) bg.style.backgroundPosition = s.dataset.pos;
  };
  if (strips[0]) paint(strips[0]);
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { paint(e.target); io.unobserve(e.target); } }), { rootMargin: '120% 0px' });
    strips.forEach(s => io.observe(s));
    const rv = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); rv.unobserve(e.target); } }), { threshold: 0.22 });
    strips.forEach(s => rv.observe(s));
  } else strips.forEach(s => { paint(s); s.classList.add('in'); });

  // Mobile menu
  const setMenu = open => { nav.classList.toggle('open', open); menu.setAttribute('aria-expanded', String(open)); menu.setAttribute('aria-label', open ? 'Close menu' : 'Open menu'); document.body.style.overflow = open ? 'hidden' : ''; };
  menu.addEventListener('click', () => setMenu(!nav.classList.contains('open')));
  $$('#links a').forEach(a => a.addEventListener('click', () => setMenu(false)));
  addEventListener('keydown', e => { if (e.key === 'Escape') setMenu(false); });

  // Which mission is on screen: drives the nav underline, the Mission Flow node and its progress line
  const NAV = { journey: 'journey', landing: 'journey', ride: 'journey', about: 'about', career: 'career', skills: 'skills', projects: 'projects', final: 'final' };
  const FLOW = { projects: 'skills' };
  const navLinks = $$('#links a'), flowItems = $$('.flow li'), fill = $('#flowFill'), line = $('.flow-line');
  const flowKeys = flowItems.map(li => li.dataset.k);
  let lastK = '';
  function setActive(k) {
    if (k === lastK) return;
    lastK = k;
    const nk = NAV[k] || k, fk = FLOW[k] || k;
    navLinks.forEach(a => { const on = a.dataset.k === nk; a.classList.toggle('on', on); on ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'); });
    flowItems.forEach(li => li.classList.toggle('on', li.dataset.k === fk));
    const i = flowKeys.indexOf(fk);
    if (fill && line && i >= 0 && flowItems[i]) {
      const lr = line.getBoundingClientRect(), r = flowItems[i].getBoundingClientRect();
      fill.style.height = Math.max(0, r.top + r.height / 2 - lr.top) + 'px';
    }
  }

  // Scroll: active strip, solid nav, background parallax
  let ticking = false;
  function frame() {
    ticking = false;
    const vh = innerHeight, mid = vh * 0.5;
    nav.classList.toggle('solid', scrollY > 30);
    let best = null, bestD = Infinity;
    for (const s of strips) {
      const r = s.getBoundingClientRect();
      if (r.bottom < 0 || r.top > vh) continue;
      const c = r.top + r.height / 2, d = Math.abs(c - mid);
      if (d < bestD) { bestD = d; best = s; }
      if (!reduce) {
        const bg = s.firstElementChild;
        if (bg && bg.classList.contains('bg')) {
          const o = Math.max(-1, Math.min(1, (c - mid) / vh));
          bg.style.transform = `translate3d(0,${(o * r.height * 0.11).toFixed(1)}px,0) scale(1.03)`;
        }
      }
    }
    if (scrollY + vh >= document.documentElement.scrollHeight - 4) best = strips[strips.length - 1];
    if (best) setActive(best.dataset.k);
  }
  const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(frame); } };
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', () => { lastK = ''; onScroll(); }, { passive: true });
  frame();

  // Embers rising from the fire strips, animated only while on screen
  if (!reduce) $$('canvas.embers').forEach(cv => {
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    let w = 0, h = 0, on = false, raf = 0, last = 0;
    const P = [];
    const dpr = () => Math.min(devicePixelRatio || 1, 1.5);
    function resize() {
      const r = cv.getBoundingClientRect(), d = dpr();
      w = r.width; h = r.height;
      cv.width = Math.round(w * d); cv.height = Math.round(h * d);
      ctx.setTransform(d, 0, 0, d, 0, 0);
    }
    const spawn = p => {
      p.x = Math.random() * w; p.y = h + Math.random() * h * 0.3;
      p.vy = 22 + Math.random() * 60; p.vx = (Math.random() - 0.3) * 14;
      p.r = 0.6 + Math.random() * 1.9; p.life = 0; p.max = 2.5 + Math.random() * 4; p.ph = Math.random() * 6.28;
      return p;
    };
    function tick(now) {
      raf = on ? requestAnimationFrame(tick) : 0;
      const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
      const want = Math.round(Math.min(90, w / 14));
      while (P.length < want) { const p = spawn({}); p.y = Math.random() * h; p.life = Math.random() * p.max; P.push(p); }
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'lighter';
      for (const p of P) {
        p.life += dt; p.y -= p.vy * dt; p.x += (p.vx + Math.sin(now / 600 + p.ph) * 12) * dt;
        if (p.life > p.max || p.y < -10) spawn(p);
        const a = Math.max(0, Math.min(1, p.life * 2)) * (1 - p.life / p.max);
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 4);
        g.addColorStop(0, `rgba(255,214,140,${a})`);
        g.addColorStop(0.35, `rgba(255,120,30,${a * 0.6})`);
        g.addColorStop(1, 'rgba(255,60,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 4, 0, 6.283); ctx.fill();
      }
    }
    resize();
    addEventListener('resize', resize, { passive: true });
    new IntersectionObserver(es => {
      on = es[0].isIntersecting;
      if (on && !raf) { last = 0; raf = requestAnimationFrame(tick); }
    }).observe(cv);
  });

  const y = $('#year');
  if (y) y.textContent = new Date().getFullYear();
})();
