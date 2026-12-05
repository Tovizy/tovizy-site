/* Tovizy home, December 2026. The hero plays one clip that holds two pictures of the same camera move:
   the 3D model on top, the finished film below. A canvas shows the model left of the line and the film
   right of it, so the two can never drift apart. */
(() => {
  'use strict';
  const D = document;
  const q = (s, r = D) => r.querySelector(s);
  const qa = (s, r = D) => [...r.querySelectorAll(s)];
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const COARSE = matchMedia('(pointer: coarse)').matches;
  const clamp = (x) => Math.max(0, Math.min(1, x));
  const hasGsap = typeof gsap !== 'undefined' && typeof ScrollTrigger !== 'undefined';

  /* ---------------- hero: model | film ---------------- */
  const hero = q('.x-hero'), split = q('.x-split');
  if (hero && split) {
    const cv = q('canvas', split), ctx = cv.getContext('2d', { alpha: false });
    const line = q('.x-split-line', split);
    const st = { base: RM || !hasGsap ? 0.5 : 1, sweep: 0 };
    let cw = 0, ch = 0, live = false;
    const pos = () => clamp(st.base * (1 - st.sweep));
    const v = D.createElement('video');
    v.muted = true; v.loop = true; v.playsInline = true; v.preload = 'auto';
    v.setAttribute('muted', ''); v.setAttribute('playsinline', '');

    const draw = () => {
      if (!live || !v.videoWidth) return;
      const vw = v.videoWidth, vh = v.videoHeight / 2;
      const s = Math.max(cw / vw, ch / vh), dw = vw * s, dh = vh * s, dx = (cw - dw) / 2, dy = (ch - dh) / 2;
      const px = Math.round(pos() * cw);
      if (px > 0) { ctx.save(); ctx.beginPath(); ctx.rect(0, 0, px, ch); ctx.clip(); ctx.drawImage(v, 0, 1, vw, vh - 2, dx, dy, dw, dh); ctx.restore(); }
      if (px < cw) { ctx.save(); ctx.beginPath(); ctx.rect(px, 0, cw - px, ch); ctx.clip(); ctx.drawImage(v, 0, vh + 1, vw, vh - 2, dx, dy, dw, dh); ctx.restore(); }
    };
    const paint = () => {
      const p = pos();
      split.style.setProperty('--pos', (p * 100).toFixed(2) + '%');
      line.setAttribute('aria-valuenow', String(Math.round(p * 100)));
      split.dataset.edge = p < 0.14 ? 'l' : p > 0.86 ? 'r' : '';
      if (v.paused) draw();
    };
    const size = () => {
      const r = split.getBoundingClientRect(), d = Math.min(window.devicePixelRatio || 1, 1.5);
      cw = Math.max(2, Math.round(r.width * d)); ch = Math.max(2, Math.round(r.height * d));
      cv.width = cw; cv.height = ch; draw();
    };
    const tick = () => {
      draw();
      if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(tick); else requestAnimationFrame(tick);
    };
    paint();

    if (!RM) {
      v.src = innerWidth < 900 ? split.dataset.mobile : split.dataset.desktop;
      v.addEventListener('loadeddata', () => {
        v.play().then(() => { live = true; size(); hero.classList.add('x-live'); tick(); }).catch(() => {});
      }, { once: true });
      new IntersectionObserver((es) => es.forEach((e) => {
        if (!live) return;
        if (e.isIntersecting) v.play().catch(() => {}); else v.pause();
      }), { threshold: 0.05 }).observe(hero);
      addEventListener('resize', size, { passive: true });
    }

    /* the film develops out of the model once, on load */
    if (!RM && hasGsap) gsap.to(st, { base: 0.5, duration: 2, ease: 'expo.inOut', delay: 0.5, onUpdate: paint });

    /* drag the line */
    let dragging = false;
    const setFromX = (x) => {
      const r = split.getBoundingClientRect();
      const want = clamp((x - r.left) / r.width);
      if (hasGsap) gsap.killTweensOf(st);
      st.base = st.sweep < 0.98 ? clamp(want / (1 - st.sweep)) : want;
      paint();
    };
    line.addEventListener('pointerdown', (e) => { dragging = true; line.setPointerCapture(e.pointerId); setFromX(e.clientX); e.preventDefault(); });
    line.addEventListener('pointermove', (e) => { if (dragging) setFromX(e.clientX); });
    const stop = () => { dragging = false; };
    line.addEventListener('pointerup', stop); line.addEventListener('pointercancel', stop);
    line.addEventListener('keydown', (e) => {
      const step = e.key === 'ArrowLeft' ? -0.05 : e.key === 'ArrowRight' ? 0.05 : e.key === 'Home' ? -1 : e.key === 'End' ? 1 : 0;
      if (!step) return;
      e.preventDefault();
      if (hasGsap) gsap.killTweensOf(st);
      st.base = clamp(pos() + step); st.sweep = 0; paint();
    });

    /* scrolling finishes the job: the film takes the whole frame before the page moves on */
    if (!RM && !COARSE && hasGsap) {
      ScrollTrigger.create({
        trigger: hero, start: 'top top', end: '+=55%', pin: true, scrub: true,
        onUpdate: (s) => { st.sweep = s.progress; paint(); },
      });
    }
  }

  /* ---------------- swap pictures: load the hidden one only when it is asked for ---------------- */
  const show = (box, pick) => {
    const imgs = qa('img', box), next = imgs.find(pick);
    if (!next) return;
    const done = () => imgs.forEach((i) => i.classList.toggle('on', i === next));
    if (next.dataset.srcset) {
      next.srcset = next.dataset.srcset; next.src = next.dataset.src;
      delete next.dataset.srcset;
      if (next.decode) next.decode().then(done, done); else next.addEventListener('load', done, { once: true });
    } else done();
  };
  const press = (group, btn) => qa('button', group).forEach((b) => b.setAttribute('aria-pressed', b === btn ? 'true' : 'false'));

  const ext = q('.x-ext');
  if (ext) {
    const state = { view: 'v1', light: 'gold' };
    const box = q('.x-view', ext);
    qa('[data-set]', ext).forEach((b) => b.addEventListener('click', () => {
      state[b.dataset.set] = b.dataset.val;
      press(b.parentElement, b);
      show(box, (i) => i.dataset.view === state.view && i.dataset.light === state.light);
    }));
  }
  const rooms = q('.x-rooms');
  if (rooms) {
    const box = q('.x-view', rooms);
    qa('.x-chips button', rooms).forEach((b) => b.addEventListener('click', () => {
      press(b.parentElement, b);
      show(box, (i) => i.dataset.room === b.dataset.room);
    }));
  }

  /* ---------------- the film: nothing is downloaded until it is played ---------------- */
  const player = q('.x-player');
  if (player) {
    const v = q('video', player), btn = q('.x-play', player);
    btn.addEventListener('click', () => {
      if (!v.src) v.src = v.dataset.film;
      v.controls = true;
      player.classList.add('playing');
      v.play().catch(() => {});
      v.focus();
    });
  }
})();
