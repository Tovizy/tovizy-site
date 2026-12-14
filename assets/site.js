(function () {
  "use strict";
  var root = document.documentElement;
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

  /* Header: solid after the hero, hides while scrolling down, returns on the way up */
  var hdr = document.querySelector(".site-header");
  if (hdr) {
    var lastY = window.scrollY, ticking = false;
    var hasHero = !!document.querySelector(".hero, .p-hero");
    var update = function () {
      var y = window.scrollY;
      hdr.classList.toggle("is-solid", !hasHero || y > 40);
      if (!document.body.classList.contains("menu-open")) hdr.classList.toggle("is-hidden", y > 400 && y > lastY + 4);
      if (y < lastY - 4 || y < 400) hdr.classList.remove("is-hidden");
      lastY = y; ticking = false;
    };
    update();
    window.addEventListener("scroll", function () { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  }

  /* Full-screen menu on small screens */
  var menuBtn = document.querySelector(".menu-btn");
  var menu = document.getElementById("menu");
  if (menuBtn && menu) {
    var setMenu = function (open) {
      document.body.classList.toggle("menu-open", open);
      menuBtn.setAttribute("aria-expanded", open ? "true" : "false");
      menuBtn.textContent = open ? "Close" : "Menu";
      menu.setAttribute("aria-hidden", open ? "false" : "true");
      if (open) { var f = menu.querySelector("a"); if (f) f.focus(); }
    };
    menuBtn.addEventListener("click", function () { setMenu(!document.body.classList.contains("menu-open")); });
    menu.addEventListener("click", function (e) { if (e.target.closest("a")) setMenu(false); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && document.body.classList.contains("menu-open")) { setMenu(false); menuBtn.focus(); } });
  }

  /* Hero: the drawing develops into the render, then a lens shows the drawing under the cursor */
  var hero = document.querySelector(".hero");
  if (hero) {
    var media = hero.querySelector(".hero-media");
    var sketch = hero.querySelector(".hero-sketch");
    var render = hero.querySelector(".hero-render");
    var develop = function () { hero.classList.add("is-developed"); };
    if (reduce) develop();
    else {
      var ready = function (img) { return img.decode ? img.decode().catch(function () {}) : Promise.resolve(); };
      var safety = setTimeout(develop, 3500);
      Promise.all([ready(sketch), ready(render)]).then(function () {
        clearTimeout(safety);
        setTimeout(function () { requestAnimationFrame(develop); }, 650);
      });
    }
    var setPos = function (e) {
      var r = media.getBoundingClientRect();
      media.style.setProperty("--lx", (e.clientX - r.left) + "px");
      media.style.setProperty("--ly", (e.clientY - r.top) + "px");
    };
    if (finePointer) {
      media.addEventListener("pointerenter", function (e) { if (hero.classList.contains("is-developed")) { setPos(e); media.classList.add("is-lensing"); } });
      media.addEventListener("pointermove", function (e) {
        setPos(e);
        if (hero.classList.contains("is-developed")) media.classList.add("is-lensing");
      });
      media.addEventListener("pointerleave", function () { media.classList.remove("is-lensing"); });
    } else {
      var holdTimer = null, startX = 0, startY = 0;
      media.addEventListener("pointerdown", function (e) {
        startX = e.clientX; startY = e.clientY;
        holdTimer = setTimeout(function () { media.classList.add("is-holding"); }, 160);
      });
      var end = function () { clearTimeout(holdTimer); media.classList.remove("is-holding"); };
      media.addEventListener("pointermove", function (e) { if (Math.abs(e.clientX - startX) + Math.abs(e.clientY - startY) > 12) end(); });
      ["pointerup", "pointercancel", "pointerleave"].forEach(function (t) { media.addEventListener(t, end); });
      media.addEventListener("contextmenu", function (e) { e.preventDefault(); });
    }
  }

  /* Gentle drift on the large work images while scrolling */
  var drifters = Array.prototype.slice.call(document.querySelectorAll("[data-drift] img"));
  if (drifters.length && !reduce && "IntersectionObserver" in window) {
    var live = new Set();
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting) live.add(en.target); else live.delete(en.target); });
    }, { rootMargin: "120px 0px" });
    drifters.forEach(function (img) { io.observe(img.parentNode); });
    var vh = window.innerHeight, pending = false;
    var frame = function () {
      pending = false;
      live.forEach(function (box) {
        var r = box.getBoundingClientRect();
        var p = (r.top + r.height / 2 - vh / 2) / (vh / 2 + r.height / 2);
        p = Math.max(-1, Math.min(1, p));
        box.firstElementChild.style.setProperty("--drift", (p * r.height * 0.05).toFixed(1) + "px");
      });
    };
    window.addEventListener("scroll", function () { if (!pending) { pending = true; requestAnimationFrame(frame); } }, { passive: true });
    window.addEventListener("resize", function () { vh = window.innerHeight; frame(); });
    frame();
  }

  /* Imagery develops once as it scrolls in; pictures that arrive together are staggered */
  var reveals = Array.prototype.slice.call(document.querySelectorAll(".reveal, .reveal-x"));
  var markIn = function (el, delay) {
    el.style.setProperty("--d", (delay || 0) + "ms");
    el.classList.add("is-in");
    var piece = el.closest(".piece");
    if (piece) { piece.style.setProperty("--d", (delay || 0) + "ms"); piece.classList.add("is-in"); }
  };
  if (reveals.length) {
    if (reduce || !("IntersectionObserver" in window)) reveals.forEach(function (el) { markIn(el, 0); });
    else {
      // watch each picture's parent: a fully clipped element never counts as visible
      var owner = new Map();
      var rio = new IntersectionObserver(function (entries) {
        var k = 0;
        entries.forEach(function (en) {
          if (!en.isIntersecting) return;
          markIn(owner.get(en.target), k++ * 110);
          rio.unobserve(en.target);
        });
      }, { rootMargin: "0px 0px -12% 0px", threshold: 0 });
      reveals.forEach(function (el) { owner.set(el.parentElement, el); rio.observe(el.parentElement); });
    }
  }

  /* Page to page: the picture you click carries over and becomes the next page's hero
     (cross-document view transitions; browsers without them simply load the page) */
  if (!reduce && "onpagereveal" in window) {
    var clearNames = function () {
      document.querySelectorAll("[data-vt]").forEach(function (el) { el.style.viewTransitionName = ""; el.removeAttribute("data-vt"); });
    };
    var nameIt = function (el) { if (el) { el.style.viewTransitionName = "work"; el.setAttribute("data-vt", ""); } };
    document.addEventListener("click", function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var a = e.target.closest("a.piece, a.next-project, .index a");
      if (!a) return;
      clearNames();
      var heroImg = document.querySelector(".p-hero > img");
      if (heroImg) { heroImg.style.viewTransitionName = "none"; heroImg.setAttribute("data-vt", ""); }
      if (a.closest(".index")) {
        var pv = document.querySelector(".index-preview.is-on img");
        nameIt(pv);
      } else nameIt(a.querySelector(".frame img"));
    });
    // coming back to the home page: the project's card receives the picture
    window.addEventListener("pagereveal", function (e) {
      if (!e.viewTransition || !window.navigation || !navigation.activation || !navigation.activation.from) return;
      var from = navigation.activation.from.url || "";
      var m = /\/projects\/([^/?#.]+)/.exec(from);
      if (!m) return;
      var card = document.querySelector('a.piece[href*="projects/' + m[1] + '"] .frame img');
      if (!card) return;
      var r = card.getBoundingClientRect();
      if (r.bottom < 0 || r.top > window.innerHeight) return;
      var box = card.closest(".reveal");
      if (box) markIn(box, 0);
      nameIt(card);
      e.viewTransition.finished.finally(clearNames);
    });
    window.addEventListener("pageshow", function (e) { if (e.persisted) clearNames(); });
  }

  /* Project index: a preview follows the cursor */
  var index = document.querySelector(".index");
  var prev = document.querySelector(".index-preview");
  if (index && prev && finePointer) {
    var pImg = prev.querySelector("img"), tx = 0, ty = 0, cx = 0, cy = 0, raf = null;
    var loop = function () {
      cx += (tx - cx) * 0.16; cy += (ty - cy) * 0.16;
      prev.style.transform = "translate3d(" + cx.toFixed(1) + "px," + cy.toFixed(1) + "px,0)";
      raf = (Math.abs(tx - cx) + Math.abs(ty - cy) > 0.5) ? requestAnimationFrame(loop) : null;
    };
    var move = function (e) {
      tx = e.clientX + 28; ty = e.clientY - prev.offsetHeight / 2;
      if (tx + prev.offsetWidth > window.innerWidth - 16) tx = e.clientX - prev.offsetWidth - 28;
      if (reduce) { cx = tx; cy = ty; prev.style.transform = "translate3d(" + cx + "px," + cy + "px,0)"; return; }
      if (!raf) raf = requestAnimationFrame(loop);
    };
    index.querySelectorAll("a[data-img]").forEach(function (a) {
      a.addEventListener("mouseenter", function (e) {
        if (!prev.classList.contains("is-on")) { cx = e.clientX + 28; cy = e.clientY - 120; }
        pImg.src = a.getAttribute("data-img"); prev.classList.add("is-on"); move(e);
      });
    });
    index.addEventListener("mousemove", move);
    index.addEventListener("mouseleave", function () { prev.classList.remove("is-on"); });
  }

  /* Film: load and play on request */
  document.querySelectorAll(".film").forEach(function (film) {
    var btn = film.querySelector(".play");
    if (!btn) return;
    btn.addEventListener("click", function () {
      var frameBox = film.querySelector(".film-frame");
      var v = document.createElement("video");
      v.src = film.getAttribute("data-src"); v.poster = film.getAttribute("data-poster") || "";
      v.controls = true; v.playsInline = true; v.preload = "auto";
      frameBox.appendChild(v); film.classList.add("is-playing");
      var p = v.play(); if (p && p.catch) p.catch(function () {});
      v.focus();
    });
  });

  /* Process: the image follows the step being read */
  var steps = Array.prototype.slice.call(document.querySelectorAll(".step"));
  var stack = Array.prototype.slice.call(document.querySelectorAll(".process-stack img"));
  if (steps.length && "IntersectionObserver" in window) {
    var activate = function (i) {
      steps.forEach(function (s, j) { s.classList.toggle("is-active", i === j); });
      stack.forEach(function (im, j) { im.classList.toggle("is-active", i === j); });
    };
    activate(0);
    var so = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting) activate(steps.indexOf(en.target)); });
    }, { rootMargin: "-45% 0px -45% 0px" });
    steps.forEach(function (s) { so.observe(s); });
  }

  /* Palette viewer (supports multiple viewers per page) */
  document.querySelectorAll(".viewer").forEach(function (viewer) {
    var main = viewer.querySelector(".viewer-main"), cap = viewer.querySelector(".caption");
    if (!main || !cap) return;
    var current = main.querySelector("img");
    viewer.querySelectorAll(".swatches button").forEach(function (b) {
      b.addEventListener("click", function () {
        if (b.getAttribute("aria-pressed") === "true") return;
        viewer.querySelectorAll(".swatches button").forEach(function (o) { o.setAttribute("aria-pressed", o === b ? "true" : "false"); });
        var next = new Image();
        next.alt = b.getAttribute("data-alt"); next.style.opacity = "0";
        next.src = b.getAttribute("data-src");
        next.sizes = "(max-width: 900px) 100vw, 60vw";
        if (b.getAttribute("data-srcset")) next.srcset = b.getAttribute("data-srcset");
        var show = function () {
          main.insertBefore(next, cap);
          requestAnimationFrame(function () { next.style.opacity = "1"; });
          var old = current; current = next;
          setTimeout(function () { if (old && old.parentNode) old.parentNode.removeChild(old); }, reduce ? 0 : 950);
          cap.textContent = b.getAttribute("data-alt");
        };
        if (next.decode) next.decode().then(show, show); else next.onload = show;
      });
    });
  });

  /* Drawing and render comparison slider */
  document.querySelectorAll(".compare").forEach(function (c) {
    var input = c.querySelector("input");
    var set = function () { c.style.setProperty("--pos", input.value + "%"); };
    input.addEventListener("input", set); set();
    // the first time it is seen, the divider sweeps once to show that it can be dragged
    if (reduce || !("IntersectionObserver" in window)) return;
    var touched = false, raf = 0;
    var stop = function () { touched = true; cancelAnimationFrame(raf); };
    ["pointerdown", "keydown", "focus"].forEach(function (t) { input.addEventListener(t, stop); });
    var cio = new IntersectionObserver(function (en) {
      if (!en[0].isIntersecting) return;
      cio.disconnect();
      setTimeout(function () {
        if (touched) return;
        var t0 = performance.now(), D = 2200;
        var ease = function (t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
        var tick = function (now) {
          if (touched) return;
          var t = Math.min(1, (now - t0) / D);
          var v = 50 - 22 * Math.sin(ease(t) * Math.PI * 2);
          input.value = v.toFixed(1); set();
          if (t < 1) raf = requestAnimationFrame(tick); else { input.value = 50; set(); }
        };
        raf = requestAnimationFrame(tick);
      }, 900);
    }, { threshold: 0.6 });
    cio.observe(c);
  });

  /* Contact form + drawing uploads */
  var form = document.getElementById("project-form");
  if (form) {
    var status = form.querySelector(".form-status");
    var fileInput = form.querySelector('input[type="file"]');
    var dropBox = form.querySelector("[data-file-drop]");
    var dropLabel = form.querySelector("[data-file-label]");
    var defaultDropText = dropLabel ? dropLabel.textContent : "";
    var pickedFiles = [];

    var fmtMB = function (b) { return b >= 1048576 ? (b / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(b / 1024)) + " KB"; };
    var syncFiles = function (list) {
      pickedFiles = Array.prototype.slice.call(list || [], 0, 10);
      if (!dropBox || !dropLabel) return;
      if (!pickedFiles.length) {
        dropBox.classList.remove("has-files");
        dropLabel.textContent = defaultDropText;
        return;
      }
      var total = pickedFiles.reduce(function (s, f) { return s + (f.size || 0); }, 0);
      var names = pickedFiles.length === 1 ? pickedFiles[0].name : pickedFiles.length + " files selected";
      dropBox.classList.add("has-files");
      dropLabel.textContent = names + " · " + fmtMB(total);
    };

    if (fileInput) fileInput.addEventListener("change", function () { syncFiles(fileInput.files); });
    if (dropBox) {
      ["dragenter", "dragover"].forEach(function (ev) {
        dropBox.addEventListener(ev, function (e) { e.preventDefault(); dropBox.classList.add("drag"); });
      });
      ["dragleave", "drop"].forEach(function (ev) {
        dropBox.addEventListener(ev, function (e) { e.preventDefault(); dropBox.classList.remove("drag"); });
      });
      dropBox.addEventListener("drop", function (e) {
        var dt = e.dataTransfer;
        if (dt && dt.files && dt.files.length) syncFiles(dt.files);
      });
    }

    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      if (!form.reportValidity()) return;
      var data = {};
      new FormData(form).forEach(function (v, k) { if (k !== "drawings") data[k] = v; });
      if (data._honey) return;
      if (form.getAttribute("data-mode") === "preview") {
        status.dataset.state = "ok";
        status.textContent = "Preview only. On the live site this sends your project details to " + form.getAttribute("data-email") + ".";
        return;
      }

      var tooBig = pickedFiles.find(function (f) { return f.size > 4400000; });
      if (tooBig) {
        status.dataset.state = "error";
        status.textContent = '"' + tooBig.name + '" exceeds 4.2 MB per file. Paste a Dropbox or Google Drive link in the message box instead, or attach individual PDF sheets.';
        return;
      }

      var btn = form.querySelector("button[type=submit]");
      btn.disabled = true; status.dataset.state = "";
      try {
        var uploaded = [];
        for (var i = 0; i < pickedFiles.length; i++) {
          var f = pickedFiles[i];
          status.textContent = "Uploading drawings (" + (i + 1) + "/" + pickedFiles.length + ")…";
          var upRes = await fetch("/api/upload?name=" + encodeURIComponent(f.name), {
            method: "POST",
            headers: { "Content-Type": f.type || "application/octet-stream" },
            body: f
          });
          var upJson = await upRes.json().catch(function () { return {}; });
          if (!upRes.ok || !upJson.ok) throw new Error(upJson.error || "upload_failed");
          uploaded.push({ name: upJson.name, pathname: upJson.pathname, size: upJson.size });
        }

        status.textContent = "Sending…";
        data.page = location.pathname || "/";
        data.files = uploaded;

        var endpoint = form.getAttribute("data-endpoint") || "/api/contact";
        var fallback = form.getAttribute("data-fallback") || "";
        var delivered = false;

        try {
          var r = await fetch(endpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json", "Accept": "application/json" },
            body: JSON.stringify(data)
          });
          var res = await r.json().catch(function () { return {}; });
          if (r.ok && (res.ok || String(res.success) === "true")) {
            delivered = true;
            if (res.emailed === false && fallback) {
              var fb = { name: data.name, email: data.email, company: data.company || "", service: data.service || "", timeline: data.timeline || "", message: data.message + (uploaded.length ? "\n\n[Uploaded to Tovizy Blob: " + uploaded.map(function (u) { return u.pathname; }).join(", ") + "]" : ""), _subject: "New project inquiry from " + (data.name || "tovizy.com"), _template: "table" };
              fetch(fallback, { method: "POST", headers: { "Content-Type": "application/json", "Accept": "application/json" }, body: JSON.stringify(fb) }).catch(function () {});
            }
          }
        } catch (_err) {}

        if (!delivered && fallback) {
          var fb2 = { name: data.name, email: data.email, company: data.company || "", service: data.service || "", timeline: data.timeline || "", message: data.message, _subject: "New project inquiry from " + (data.name || "tovizy.com"), _template: "table" };
          var r2 = await fetch(fallback, { method: "POST", headers: { "Content-Type": "application/json", "Accept": "application/json" }, body: JSON.stringify(fb2) });
          var res2 = await r2.json().catch(function () { return {}; });
          if (r2.ok && String(res2.success) === "true") delivered = true;
        }

        if (!delivered) throw new Error("not_sent");
        form.reset(); syncFiles([]);
        status.dataset.state = "ok";
        status.textContent = "Sent. We will reply with a fixed quote within one business day.";
      } catch (_e) {
        status.dataset.state = "error";
        status.textContent = "Your message didn't send. Email your drawings to " + form.getAttribute("data-email") + " instead.";
      } finally {
        btn.disabled = false;
      }
    });
  }

  /* Lightbox on project pages */
  var dlg = document.querySelector(".lightbox");
  var thumbs = Array.prototype.slice.call(document.querySelectorAll(".gallery button[data-full]"));
  if (dlg && thumbs.length && typeof dlg.showModal === "function") {
    var big = dlg.querySelector("img"), lcap = dlg.querySelector(".lightbox-caption"), idx = 0;
    var show = function (i) {
      idx = (i + thumbs.length) % thumbs.length;
      var t = thumbs[idx];
      big.src = t.getAttribute("data-full"); big.alt = t.querySelector("img").alt;
      lcap.textContent = (idx + 1) + " of " + thumbs.length + ". " + big.alt;
    };
    thumbs.forEach(function (t, i) { t.addEventListener("click", function () { show(i); dlg.showModal(); }); });
    dlg.querySelector(".close").addEventListener("click", function () { dlg.close(); });
    dlg.querySelector(".prev").addEventListener("click", function () { show(idx - 1); });
    dlg.querySelector(".next-img").addEventListener("click", function () { show(idx + 1); });
    dlg.addEventListener("keydown", function (e) { if (e.key === "ArrowLeft") show(idx - 1); if (e.key === "ArrowRight") show(idx + 1); });
    dlg.addEventListener("click", function (e) { if (e.target === dlg) dlg.close(); });
  }

  (function () {
  /* ---------- motion layer (v3) ---------- */
  /* Headlines: each word rises from its own mask, the way the captions move in our films */
  var heads = Array.prototype.slice.call(document.querySelectorAll("main h2:not(.skip), .split"));
  heads = heads.filter(function (h, i) { return heads.indexOf(h) === i && !h.closest("dialog, .tour, .es-tip"); });
  var splitWords = function (el) {
    var n = 0;
    var walk = function (node) {
      Array.prototype.slice.call(node.childNodes).forEach(function (c) {
        if (c.nodeType === 3) {
          var parts = c.textContent.split(/(\s+)/), frag = document.createDocumentFragment();
          parts.forEach(function (p) {
            if (!p) return;
            if (/^\s+$/.test(p)) { frag.appendChild(document.createTextNode(" ")); return; }
            var w = document.createElement("span"), i = document.createElement("span");
            w.className = "w"; i.textContent = p; i.style.setProperty("--wi", n++); w.appendChild(i); frag.appendChild(w);
          });
          node.replaceChild(frag, c);
        } else if (c.nodeType === 1 && !c.classList.contains("w")) walk(c);
      });
    };
    walk(el);
    el.classList.add("sp");
  };
  if (heads.length && !reduce && "IntersectionObserver" in window) {
    heads.forEach(function (h) { if (!h.getAttribute("aria-label")) h.setAttribute("aria-label", h.textContent.replace(/\s+/g, " ").trim()); splitWords(h); });
    var hio = new IntersectionObserver(function (en) {
      en.forEach(function (x) { if (x.isIntersecting) { x.target.classList.add("is-in"); hio.unobserve(x.target); } });
    }, { rootMargin: "0px 0px -8% 0px" });
    heads.forEach(function (h) { hio.observe(h); });
  }

  /* Work cards: a label follows the pointer */
  if (finePointer && !reduce) {
    var cards = document.querySelectorAll("a.piece");
    if (cards.length) {
      var cur = document.createElement("div"); cur.className = "cur"; cur.setAttribute("aria-hidden", "true"); cur.textContent = "View project";
      document.body.appendChild(cur);
      var mx = -200, my = -200, kx = -200, ky = -200, sc = .6, ksc = .6, craf = 0;
      var cloop = function () {
        kx += (mx - kx) * .2; ky += (my - ky) * .2; ksc += (sc - ksc) * .18;
        cur.style.transform = "translate3d(" + (kx + 18).toFixed(1) + "px," + (ky + 18).toFixed(1) + "px,0) scale(" + ksc.toFixed(3) + ")";
        craf = (Math.abs(mx - kx) + Math.abs(my - ky) + Math.abs(sc - ksc) > .3) ? requestAnimationFrame(cloop) : 0;
      };
      var cgo = function () { if (!craf) craf = requestAnimationFrame(cloop); };
      Array.prototype.forEach.call(cards, function (a) {
        a.addEventListener("mouseenter", function (e) { if (!cur.classList.contains("is-on")) { kx = mx = e.clientX; ky = my = e.clientY; } cur.classList.add("is-on"); sc = 1; cgo(); });
        a.addEventListener("mousemove", function (e) { mx = e.clientX; my = e.clientY; cgo(); });
        a.addEventListener("mouseleave", function () { cur.classList.remove("is-on"); sc = .6; cgo(); });
      });
    }
  }

  /* Any hour: scroll scrubs the house from day to dusk to night, then wipes through the facades */
  var dn = document.querySelector(".dn");
  if (dn) {
    if (reduce || !("IntersectionObserver" in window)) dn.classList.add("is-static");
    else {
      var L = {}; dn.querySelectorAll(".dn-l").forEach(function (im) { L[im.getAttribute("data-k")] = im; });
      var hiDpi = (window.innerWidth * (window.devicePixelRatio || 1)) > 1500;
      var loadAll = function () {
        Object.keys(L).forEach(function (k) {
          var im = L[k], src = hiDpi ? im.getAttribute("data-src2") : (im.getAttribute("data-src") || im.getAttribute("src"));
          im.loading = "eager"; if (src && im.getAttribute("src") !== src) im.src = src;
        });
      };
      new IntersectionObserver(function (en, o) { if (en[0].isIntersecting) { loadAll(); o.disconnect(); } }, { rootMargin: "100% 0px" }).observe(dn);
      var line = dn.querySelector(".dn-line"), stage = dn.querySelector(".dn-stage"), steps = dn.querySelectorAll(".dn-step");
      var clockEl = dn.querySelector(".dn-clock"), dial = dn.querySelector(".dn-dial"), cta = dn.querySelector(".dn-cta");
      var cl = function (x) { return Math.max(0, Math.min(1, x)); }, seg = function (p, a, b) { return cl((p - a) / (b - a)); };
      var ease = function (k) { return k * k * (3 - 2 * k); };
      var clock = function (t) { var m = t <= 1 ? 840 + t * 345 : 1185 + (t - 1) * 105; m = Math.round(m / 5) * 5; var h = Math.floor(m / 60), mm = m % 60; return ((h % 12) || 12) + ":" + (mm < 10 ? "0" : "") + mm + " pm"; };
      var wipe = function (im, k) { im.style.opacity = k > 0 ? 1 : 0; im.style.clipPath = "inset(0 " + ((1 - k) * 100).toFixed(2) + "% 0 0)"; };
      var lastStep = -1, dnPending = false;
      var dnFrame = function () {
        dnPending = false;
        var r = dn.getBoundingClientRect(), span = r.height - window.innerHeight;
        if (r.bottom < 0 || r.top > window.innerHeight) return;
        var p = cl(-r.top / Math.max(1, span));
        var t = 2 * ease(seg(p, .12, .5));                       // time of day 0..2
        L["limestone-dusk"].style.opacity = cl(t).toFixed(3);
        L["limestone-night"].style.opacity = cl(t - 1).toFixed(3);
        var w1 = ease(seg(p, .6, .72)), w2 = ease(seg(p, .76, .88));
        wipe(L["ivory-night"], w1); wipe(L["charcoal-night"], w2);
        var wk = w2 > 0 && w2 < 1 ? w2 : (w1 > 0 && w1 < 1 ? w1 : -1);
        line.style.opacity = wk >= 0 ? 1 : 0;
        if (wk >= 0) line.style.transform = "translate3d(" + (wk * stage.clientWidth).toFixed(1) + "px,0,0)";
        stage.style.setProperty("--dz", (1.12 - 0.12 * ease(p)).toFixed(4));
        var si = p < .26 ? 0 : p < .42 ? 1 : p < .56 ? 2 : 3;
        if (si !== lastStep) { steps.forEach(function (s, i) { s.classList.toggle("is-on", i === si); }); lastStep = si; }
        clockEl.textContent = si === 3 ? "Night" : clock(t);
        var a = Math.PI * (1 - t / 2);                             // the sun rides an arc and sets into the moon
        dial.style.setProperty("--sx", (Math.cos(a) * 66).toFixed(1)); dial.style.setProperty("--sy", (-Math.sin(a) * 66).toFixed(1));
        dial.style.setProperty("--sunc", t < 1 ? "#F2D49B" : t < 1.6 ? "#E39A5C" : "#DDE6F2");
        dial.style.setProperty("--sung", t < 1.6 ? "rgba(242, 180, 110, .5)" : "rgba(200, 215, 240, .45)");
        cta.classList.toggle("is-on", p > .84);
      };
      var dnKick = function () { if (!dnPending) { dnPending = true; requestAnimationFrame(dnFrame); } };
      window.addEventListener("scroll", dnKick, { passive: true });
      window.addEventListener("resize", dnKick);
      dnFrame();
    }
  }
  })();
  (function () {
  /* ---------- v4: hero exit, the reel, service panels, counters, work filters ---------- */
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (t) { var d = document.createElement("div"); d.textContent = t; return d.innerHTML; };
  var words = function (t) { var n = 0; return String(t).split(/\s+/).filter(Boolean).map(function (w) { return '<span class="w"><span style="--wi:' + (n++) + '">' + esc(w) + "</span></span>"; }).join(" "); };
  var raf2 = function (fn) { requestAnimationFrame(function () { requestAnimationFrame(fn); }); };
  /* a masked line changes: the old one leaves upward while the new one rises in */
  var swapIn = function (box, el) {
    var olds = Array.prototype.filter.call(box.children, function (c) { return !c.classList.contains("is-out"); });
    if (reduce) { olds.forEach(function (o) { o.remove(); }); box.appendChild(el); return; }
    el.classList.add("is-pre"); box.appendChild(el);
    olds.forEach(function (o) { o.classList.add("is-out"); setTimeout(function () { if (o.parentNode) o.remove(); }, 1000); });
    raf2(function () { el.classList.remove("is-pre"); });
  };

  /* Hero: as you scroll away the picture sinks and the title lifts off */
  var hero = $(".hero");
  if (hero && !reduce) {
    var hpPending = false, lastHp = -1;
    var hpFrame = function () {
      hpPending = false;
      var p = Math.max(0, Math.min(1, window.scrollY / Math.max(1, hero.offsetHeight)));
      if (Math.abs(p - lastHp) < 0.001) return;
      lastHp = p; hero.style.setProperty("--hp", p.toFixed(4));
    };
    window.addEventListener("scroll", function () { if (!hpPending) { hpPending = true; requestAnimationFrame(hpFrame); } }, { passive: true });
    hpFrame();
  }

  /* Reel: selected work full screen; frames change in rising slices with a brass leading edge */
  var reel = $(".reel");
  if (reel) {
    var data = JSON.parse($(".reel-data", reel).textContent);
    var stage = $(".reel-stage", reel), thumbBox = $(".reel-thumbs", reel), thumbs = $$(".reel-thumbs a", reel);
    var titleBox = $(".reel-title", reel), metaBox = $(".reel-meta", reel), cntBox = $(".rc-cur", reel), goBtn = $(".reel-go", reel);
    var pauseBtn = $(".reel-pause", reel);
    var N = data.length, cur = 0, busy = false, queued = null, DUR = 6500;
    var SL = window.innerWidth < 760 ? 5 : 8;
    reel.style.setProperty("--dur", DUR + "ms");
    thumbBox.style.setProperty("--n", N);
    $(".rt", titleBox).innerHTML = words(data[0].name);
    metaBox.innerHTML = "<span>" + words(data[0].meta) + "</span>";
    var s0 = $(".reel-slide", stage), kb0 = document.createElement("div");
    kb0.className = "kb"; kb0.appendChild(s0.firstElementChild); s0.appendChild(kb0);
    var mkImg = function (d) { var im = new Image(); im.decoding = "async"; im.alt = ""; im.sizes = "100vw"; im.srcset = d.srcset; im.src = d.src; return im; };
    var ready = {};
    var preload = function (i) {
      var d = data[(i + N) % N];
      if (!ready[d.src]) { var im = mkImg(d); ready[d.src] = im.decode ? im.decode().catch(function () {}) : Promise.resolve(); }
      return ready[d.src];
    };
    var build = function (d, dir) {
      var s = document.createElement("div"); s.className = "reel-slide"; s.style.setProperty("--dir", dir);
      var kb = document.createElement("div"); kb.className = "kb"; s.appendChild(kb);
      if (reduce) { var one = mkImg(d); one.alt = d.alt; kb.appendChild(one); return s; }
      for (var k = 0; k < SL; k++) {
        var c = document.createElement("div"); c.className = "reel-slice";
        var l = k * 100 / SL, r = 100 - (k + 1) * 100 / SL;
        c.style.clipPath = "inset(0 calc(" + r.toFixed(3) + "% - 1px) 0 calc(" + l.toFixed(3) + "% - 1px))";
        c.style.setProperty("--k", dir > 0 ? k : SL - 1 - k);
        var im = mkImg(d); if (k === 0) im.alt = d.alt;
        c.appendChild(im); kb.appendChild(c);
      }
      return s;
    };
    var mark = function (n) {
      thumbs.forEach(function (a, i) {
        if (i === n) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current");
        a.classList.toggle("is-done", i < n);
      });
    };
    var show = function (n, dir) {
      n = (n + N) % N;
      if (n === cur) return;
      if (busy) { queued = [n, dir]; return; }
      busy = true;
      dir = dir || (n > cur ? 1 : -1);
      var d = data[n];
      mark(n);
      var old = $$(".reel-slide", stage);
      preload(n).then(function () {
        var s = build(d, dir);
        stage.appendChild(s);
        var t = document.createElement("a"); t.className = "rt"; t.href = d.href; t.innerHTML = words(d.name); t.style.setProperty("--wd", "260ms");
        swapIn(titleBox, t);
        var m = document.createElement("span"); m.innerHTML = words(d.meta); m.style.setProperty("--wd", "420ms");
        swapIn(metaBox, m);
        var c = document.createElement("span"); c.textContent = (n + 1 < 10 ? "0" : "") + (n + 1);
        swapIn(cntBox, c);
        goBtn.href = d.href;
        cur = n;
        var done = function () {
          old.forEach(function (o) { if (o.parentNode) o.remove(); });
          busy = false;
          preload(cur + 1);
          if (queued) { var q = queued; queued = null; show(q[0], q[1]); }
        };
        if (reduce) { s.classList.add("is-on"); done(); return; }
        raf2(function () {
          s.classList.add("go", "is-on");
          old.forEach(function (o) { o.classList.add("is-out"); });
          setTimeout(done, 1150 + SL * 58);
        });
      });
    };
    thumbs.forEach(function (a, i) {
      a.addEventListener("click", function (e) {
        if (i === cur) return;   // the current one opens the project
        e.preventDefault(); show(i);
      });
    });
    var inView = false, paused = reduce, hovering = false;
    var sync = function () { reel.classList.toggle("is-playing", inView && !paused && !hovering && document.visibilityState === "visible"); };
    if (reduce) reel.classList.add("is-manual");
    thumbBox.addEventListener("animationend", function (e) { if (e.animationName === "reel-prog") show(cur + 1, 1); });
    [thumbBox, $(".reel-info", reel)].forEach(function (el) {
      el.addEventListener("pointerenter", function (e) { if (e.pointerType === "mouse") { hovering = true; sync(); } });
      el.addEventListener("pointerleave", function () { hovering = false; sync(); });
    });
    reel.addEventListener("focusin", function () { hovering = true; sync(); });
    reel.addEventListener("focusout", function () { hovering = false; sync(); });
    pauseBtn.addEventListener("click", function () {
      paused = !paused;
      if (!paused) reel.classList.remove("is-manual");
      pauseBtn.setAttribute("aria-pressed", paused ? "true" : "false");
      $(".lb", pauseBtn).textContent = paused ? "Play" : "Pause";
      sync();
    });
    if (reduce) { pauseBtn.setAttribute("aria-pressed", "true"); $(".lb", pauseBtn).textContent = "Play"; }
    document.addEventListener("visibilitychange", sync);
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (en) { inView = en[0].isIntersecting; if (inView) preload(cur + 1); sync(); }, { threshold: 0.35 }).observe(reel);
    } else { inView = true; sync(); }
    reel.addEventListener("keydown", function (e) {
      if (e.key === "ArrowRight") { show(cur + 1, 1); e.preventDefault(); }
      if (e.key === "ArrowLeft") { show(cur - 1, -1); e.preventDefault(); }
    });
    var sx = 0, sy = 0, st = 0;
    stage.addEventListener("pointerdown", function (e) { sx = e.clientX; sy = e.clientY; st = Date.now(); });
    stage.addEventListener("pointerup", function (e) {
      var dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.3 && Date.now() - st < 900) show(cur + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1);
    });
  }

  /* Service panels: the one you point at opens and plays its own media */
  var row = $(".svc-row");
  if (row) {
    var panels = $$(".svc-p", row);
    var narrow = window.matchMedia("(max-width: 900px)");
    var svcIn = false;
    var tagSwap = function (p, text) { var box = $(".svc-tag", p); if (!box) return; var sp = document.createElement("span"); sp.textContent = text; swapIn(box, sp); };
    var player = function (p) {
      var kind = p.getAttribute("data-kind"), on = false, timer = 0;
      if (kind === "film") {
        var v = $("video", p);
        return function (want) {
          if (want === on) return; on = want;
          if (on && !reduce) { if (!v.getAttribute("src")) { var wb = v.getAttribute("data-webm"); v.src = wb && v.canPlayType('video/webm; codecs="vp9"') ? wb : v.getAttribute("data-src"); } var pr = v.play(); if (pr && pr.catch) pr.catch(function () {}); }
          else v.pause();
        };
      }
      var imgs = $$(".svc-media img", p), line = $(".svc-line", p), i = 0, steps = 0;
      for (var q = 0; q < imgs.length; q++) if (imgs[q].classList.contains("is-on")) i = q;
      var facade = function (im) { return (im.getAttribute("data-tag") || "").split(" · ")[0]; };
      var step = function () {
        var a = imgs[i], j = (i + 1) % imgs.length, b = imgs[j];
        if (!b.complete) return;
        var wipe = kind === "render" || facade(a) !== facade(b);
        b.classList.add(wipe ? "is-wipe" : "is-fade"); void b.offsetWidth; b.classList.add("go");
        if (wipe && line) { line.classList.remove("go"); void line.offsetWidth; line.classList.add("go"); }
        tagSwap(p, b.getAttribute("data-tag"));
        setTimeout(function () { b.classList.remove("is-wipe", "is-fade", "go"); b.classList.add("is-on"); if (a !== b) a.classList.remove("is-on"); }, wipe ? 1250 : 1450);
        i = j;
      };
      return function (want) {
        if (want === on) return; on = want;
        clearInterval(timer);
        if (on && !reduce) {
          imgs.forEach(function (im) { im.loading = "eager"; });
          steps = 0;   // one full loop per opening, then it rests on the image it started from
          timer = setInterval(function () { if (steps >= imgs.length) { clearInterval(timer); return; } steps++; step(); }, 3800);
        }
      };
    };
    var players = panels.map(player);
    var run = function () {
      panels.forEach(function (p, i) { players[i](svcIn && (narrow.matches ? p.classList.contains("is-vis") : p.classList.contains("is-open"))); });
    };
    var open = function (p) { panels.forEach(function (q) { q.classList.toggle("is-open", q === p); }); run(); };
    var ht = 0;
    panels.forEach(function (p) {
      p.addEventListener("pointerenter", function (e) { if (e.pointerType !== "mouse" || narrow.matches) return; clearTimeout(ht); ht = setTimeout(function () { open(p); }, 80); });
      p.addEventListener("pointerleave", function () { clearTimeout(ht); });
      p.addEventListener("focusin", function () { if (!narrow.matches) open(p); });
      p.addEventListener("click", function (e) { if (!narrow.matches && !p.classList.contains("is-open")) { e.preventDefault(); open(p); } });
    });
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (en) { svcIn = en[0].isIntersecting; run(); }, { threshold: 0.25 }).observe(row);
      var vio = new IntersectionObserver(function (en) { en.forEach(function (x) { x.target.classList.toggle("is-vis", x.intersectionRatio >= 0.6); }); run(); }, { root: row, threshold: [0, 0.6, 1] });
      panels.forEach(function (p) { vio.observe(p); });
    } else { svcIn = true; run(); }
    if (narrow.addEventListener) narrow.addEventListener("change", run);
  }

  /* Client names arrive one after another */
  var cl = $(".clients");
  if (cl) {
    $$(".clients-list li", cl).forEach(function (li, i) { li.style.setProperty("--i", i); });
    if (reduce || !("IntersectionObserver" in window)) cl.classList.add("is-in");
    else new IntersectionObserver(function (en, o) { if (en[0].isIntersecting) { cl.classList.add("is-in"); o.disconnect(); } }, { threshold: 0.4 }).observe(cl);
  }

  /* Numbers count up once when they arrive */
  var counters = $$(".cnt[data-to]");
  if (counters.length && !reduce && "IntersectionObserver" in window) {
    var cio = new IntersectionObserver(function (en) {
      en.forEach(function (x) {
        if (!x.isIntersecting) return;
        cio.unobserve(x.target);
        var el = x.target, to = +el.getAttribute("data-to"), t0 = performance.now(), D = 1600;
        var tick = function (now) { var k = Math.min(1, (now - t0) / D); el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(tick); };
        requestAnimationFrame(tick);
      });
    }, { threshold: 0.6 });
    counters.forEach(function (c) { c.textContent = "0"; cio.observe(c); });
  }

  /* Work page: filter by kind of project */
  var chips = $$(".chips button");
  if (chips.length) {
    var items = $$(".wk");
    chips.forEach(function (b) {
      b.addEventListener("click", function () {
        if (b.getAttribute("aria-pressed") === "true") return;
        chips.forEach(function (c) { c.setAttribute("aria-pressed", c === b ? "true" : "false"); });
        var f = b.getAttribute("data-f");
        var keep = items.filter(function (it) { return f === "all" || it.getAttribute("data-cat").split(" ").indexOf(f) >= 0; });
        var apply = function () {
          items.forEach(function (it) { it.classList.remove("is-leaving", "is-entering"); it.classList.toggle("is-hidden", keep.indexOf(it) < 0); });
          if (reduce) return;
          keep.forEach(function (it, n) { it.style.setProperty("--n", n); void it.offsetWidth; it.classList.add("is-entering"); });
        };
        if (reduce) { apply(); return; }
        items.forEach(function (it) { if (!it.classList.contains("is-hidden")) it.classList.add("is-leaving"); });
        setTimeout(apply, 260);
      });
    });
  }
  })();
})();
