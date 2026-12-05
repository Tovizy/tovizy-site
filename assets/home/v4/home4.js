/* Tovizy home, December 2026.
   The first screen plays one clip that holds two pictures of the same camera move: the 3D model on top,
   the finished film below. A canvas shows the model left of the line and the film right of it, so the
   two can never drift apart.
   On a wide screen that first screen stays in place while the visitor scrolls, and the same line carries
   the house through everything we sell: a view, a second light, more views, six finishes, a film. */
(() => {
  'use strict';
  const D = document, html = D.documentElement;
  const q = (s, r = D) => r.querySelector(s);
  const qa = (s, r = D) => [...r.querySelectorAll(s)];
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const COARSE = matchMedia('(pointer: coarse)').matches;
  const clamp = (x) => Math.max(0, Math.min(1, x));
  const seg = (t, a, b) => clamp((t - a) / (b - a));
  const smooth = (x) => x * x * (3 - 2 * x);
  const hasGsap = typeof gsap !== 'undefined' && typeof ScrollTrigger !== 'undefined';
  const loadImg = (img) => {
    if (!img.dataset.src) return;
    if (img.dataset.srcset) { img.srcset = img.dataset.srcset; delete img.dataset.srcset; }
    img.src = img.dataset.src; delete img.dataset.src;
  };

  /* ---------------- first screen: model | film ---------------- */
  const hero = q('.x-hero'), split = q('.x-split');
  const ctl = { sweep() {}, rest() {} };
  if (hero && split) {
    const cv = q('canvas', split), ctx = cv.getContext('2d', { alpha: false });
    const line = q('.x-split-line', split);
    const st = { base: RM || !hasGsap ? 0.5 : 1, sweep: 0 };
    let cw = 0, ch = 0, live = false, resting = false, seen = true;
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
    const run = () => { if (!live) return; if (seen && !resting) v.play().catch(() => {}); else v.pause(); };
    paint();

    if (!RM) {
      v.src = innerWidth < 900 ? split.dataset.mobile : split.dataset.desktop;
      v.addEventListener('loadeddata', () => {
        v.play().then(() => { live = true; size(); hero.classList.add('x-live'); tick(); run(); }).catch(() => {});
      }, { once: true });
      new IntersectionObserver((es) => es.forEach((e) => { seen = e.isIntersecting; run(); }), { threshold: 0.05 }).observe(hero);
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

    ctl.sweep = (x) => { if (x === st.sweep) return; st.sweep = x; paint(); };
    ctl.rest = (on) => { if (on === resting) return; resting = on; run(); };
  }

  /* ---------------- scrolling: the story on a wide screen, a short sweep elsewhere ---------------- */
  const story = q('.x-story');
  if (story && hero && hasGsap && !RM) {
    const S = 370;                                   /* length of the story, in vh of scrolling */
    const L = (k) => q('.x-layer[data-k="' + k + '"]', hero);
    const rooms = [1, 2, 3, 4, 5, 6].map((i) => L('r' + i));
    const plan = [
      { el: L('v1d'), a: 40, b: 65 },
      { el: L('v1g'), a: 80, b: 105, fade: true },
      { el: L('v2'), a: 118, b: 143 },
      { el: rooms[0], a: 158, b: 183 },
      ...rooms.slice(1).map((el, i) => ({ el, a: 193 + i * 22, b: 209 + i * 22 })),
      { el: L('film'), a: 303, b: 328 },
    ];
    const from = [0, 52, 130, 170, 315];             /* where each chapter's caption takes over */
    const chEls = qa('[data-ch]', hero), links = qa('.x-index a', hero);
    const wline = q('.x-wline', hero), film = q('video', L('film'));
    const kick1 = q('[data-ch="1"] [data-kick]', hero), kick3 = q('[data-ch="3"] [data-kick]', hero);
    const names = rooms.map((r) => r.dataset.name);
    const say = (el, text) => { if (el && el.textContent !== text) el.textContent = text; };
    let cur = -1, sounding = false, near = true;

    const quiet = () => {
      if (!sounding) return;
      sounding = false; film.muted = true; film.controls = false; film.loop = true; hero.classList.remove('x-playing');
    };
    const apply = (t) => {
      ctl.sweep(smooth(seg(t, 0, 40)));
      hero.classList.toggle('x-deep', t > 36);
      ctl.rest(t > 68);
      const ps = plan.map((s) => smooth(seg(t, s.a, s.b)));
      let lx = -1;
      plan.forEach((s, i) => {
        if (t > s.a - 90) qa('img[data-src]', s.el).forEach(loadImg);
        const p = ps[i];
        let covered = false;
        for (let j = i + 1; j < ps.length; j++) if (ps[j] === 1) { covered = true; break; }
        s.el.classList.toggle('live', p > 0 && !covered);
        if (s.fade) s.el.style.opacity = p.toFixed(3);
        else {
          s.el.style.setProperty('--w', ((1 - p) * 100).toFixed(2) + '%');
          if (p > 0.004 && p < 0.996) lx = (1 - p) * 100;
        }
        s.el.style.setProperty('--s', (1.07 - 0.07 * p).toFixed(4));
      });
      wline.style.opacity = lx < 0 ? '0' : '1';
      if (lx >= 0) wline.style.left = lx.toFixed(2) + '%';

      /* the film runs silently behind its caption; sound is the visitor's choice */
      const fp = ps[ps.length - 1];
      if (t > 235 && !film.getAttribute('src')) { film.preload = 'auto'; film.src = film.dataset.film; }
      if (fp > 0 && !near) { if (!film.paused && !sounding) film.pause(); }
      else if (fp > 0) {
        if (film.paused && film.getAttribute('src') && !film.ended) {
          if (!sounding && film.currentTime < 1) film.currentTime = 18.5;
          film.play().catch(() => {});
        }
      } else { if (!film.paused) film.pause(); quiet(); }

      let c = 0;
      for (let i = 0; i < from.length; i++) if (t >= from[i]) c = i;
      if (c !== cur) {
        cur = c;
        chEls.forEach((e) => e.classList.toggle('on', +e.dataset.ch === c));
        links.forEach((a, i) => { a.classList.toggle('on', i === c); if (i === c) a.setAttribute('aria-current', 'step'); else a.removeAttribute('aria-current'); });
      }
      say(kick1, t < 92 ? 'Afternoon' : 'Golden hour');
      const k = Math.max(1, ps.slice(3, 9).filter((x) => x > 0.5).length);
      say(kick3, k + ' of 6 · ' + names[k - 1]);
    };
    const reset = () => {
      quiet(); if (!film.paused) film.pause();
      ctl.sweep(0); ctl.rest(false);
      hero.classList.remove('x-deep');
      plan.forEach((s) => s.el.classList.remove('live'));
      wline.style.opacity = '0';
      chEls.forEach((e) => e.classList.toggle('on', e.dataset.ch === '0'));
      cur = -1;
    };

    const playBtn = q('[data-play]', hero);
    if (playBtn) playBtn.addEventListener('click', () => {
      if (!film.getAttribute('src')) film.src = film.dataset.film;
      sounding = true; film.muted = false; film.loop = false; film.controls = true; film.currentTime = 0;
      hero.classList.add('x-playing');
      film.play().catch(() => {});
      film.focus();
    });
    film.addEventListener('ended', () => { quiet(); film.play().catch(() => {}); });

    const WIDE = '(min-width: 900px) and (min-aspect-ratio: 5/4)';
    const mm = gsap.matchMedia();
    mm.add(WIDE, () => {
      html.classList.add('story');
      /* the plain sections these links point at are folded into the story on a wide screen */
      [['#film', '#ch-film'], ['#house', '#ch-view']].forEach(([a, b]) => qa('a[href="' + a + '"]').forEach((l) => { l.dataset.was = a; l.setAttribute('href', b); }));
      const trig = ScrollTrigger.create({ trigger: story, start: 'top top', end: 'bottom bottom', scrub: true, onUpdate: (s) => apply(s.progress * S), onRefresh: (s) => apply(s.progress * S),
        onToggle: (s) => { near = s.isActive; if (!near) quiet(); apply(s.progress * S); } });
      apply(trig.progress * S);
      return () => {
        html.classList.remove('story');
        qa('a[data-was]').forEach((l) => { l.setAttribute('href', l.dataset.was); delete l.dataset.was; });
        reset();
      };
    });
    mm.add('not all and ' + WIDE, () => {
      /* scrolling finishes the job: the film takes the whole frame before the page moves on */
      if (!COARSE) ScrollTrigger.create({ trigger: hero, start: 'top top', end: '+=55%', pin: true, scrub: true, onUpdate: (s) => ctl.sweep(s.progress) });
      return () => ctl.sweep(0);
    });
  }

  /* ---------------- other work: each picture is drawn in by the line as it comes into view ---------------- */
  const tiles = qa('.x-tile');
  if (tiles.length && hasGsap && !RM) {
    ScrollTrigger.batch(tiles, { start: 'top 92%', once: true, onEnter: (batch) => {
      gsap.fromTo(batch.map((t) => q('.x-tile-media', t)), { '--r': 100 }, { '--r': 0, duration: 1.5, ease: 'expo.inOut', stagger: 0.14 });
      gsap.fromTo(batch.map((t) => q('img', t)), { scale: 1.16 }, { scale: 1, duration: 2.1, ease: 'expo.out', stagger: 0.14, clearProps: 'transform' });
    } });
  } else tiles.forEach((t) => q('.x-tile-media', t).style.setProperty('--r', '0'));

  /* ---------------- swap pictures: load the hidden one only when it is asked for ---------------- */
  const show = (box, pick) => {
    const imgs = qa('img', box), next = imgs.find(pick);
    if (!next) return;
    const done = () => imgs.forEach((i) => i.classList.toggle('on', i === next));
    if (next.dataset.src) {
      loadImg(next);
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
  const pick = q('.x-rooms');
  if (pick) {
    const box = q('.x-view', pick);
    qa('.x-chips button', pick).forEach((b) => b.addEventListener('click', () => {
      press(b.parentElement, b);
      show(box, (i) => i.dataset.room === b.dataset.room);
    }));
  }

  /* ---------------- the film in the plain layout: nothing is downloaded until it is played ---------------- */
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
