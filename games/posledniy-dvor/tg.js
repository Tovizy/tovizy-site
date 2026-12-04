"use strict";
// «Последний двор» × Telegram Mini App. Работает только внутри Telegram (страница подгружает этот файл, если её открыли из Telegram).
// Что делает: разворачивает игру на весь экран Telegram, отключает закрытие свайпом вниз, красит шапку под игру,
// кнопка «Назад» Telegram закрывает окна игры, пауза при сворачивании, сохранение первого слота в облако Telegram (CloudStorage).
(function () {
  const W = window.Telegram && window.Telegram.WebApp;
  if (!W || (!W.initData && W.platform === "unknown")) return; // открыли не в Telegram
  const X = (window.TGX = { log: [], W });
  const note = (m) => { X.log.push(m); if (X.log.length > 80) X.log.shift(); };
  const at = (v) => { try { return W.isVersionAtLeast(v); } catch (e) { return false; } };
  const ctl = () => window.__dvorCtl;
  const BG = "#0d0e12";
  document.documentElement.classList.add("tg");
  try { W.ready(); } catch (e) {}
  try { W.expand(); } catch (e) {}
  if (at("7.7")) try { W.disableVerticalSwipes(); } catch (e) {} // свайп вниз двигает камеру, а не закрывает игру
  if (at("6.1")) try { W.setHeaderColor(BG); W.setBackgroundColor(BG); } catch (e) {}
  if (at("7.10")) try { W.setBottomBarColor(BG); } catch (e) {}
  note("tg " + W.platform + " " + W.version);
  // строка о сохранениях на стартовом экране: в Telegram прогресс ещё и в облаке
  let tries = 0;
  const fixMsg = setInterval(() => {
    const m = document.querySelector("#loadMsg");
    if (++tries > 60) clearInterval(fixMsg);
    if (!m || !W.CloudStorage || !at("6.9")) return;
    const t = m.textContent;
    if (/Загрузка|Loading/.test(t)) return;
    m.textContent = t.replace("в этом браузере", "на устройстве и в облаке Telegram").replace("in this browser", "on this device and in your Telegram cloud");
    clearInterval(fixMsg);
  }, 250);

  // ---------- пауза, когда Telegram свернули ----------
  let kept = null;
  function pause(on) {
    const c = ctl();
    if (!c) return;
    if (on && kept === null) { kept = c.speed(); if (kept > 0) c.setSpeed(0); c.audio(false); }
    else if (!on && kept !== null) { if (kept > 0 && c.speed() === 0) c.setSpeed(kept); kept = null; c.audio(!document.hidden); }
  }
  if (at("8.0")) { W.onEvent("deactivated", () => { pause(true); up(true); }); W.onEvent("activated", () => pause(false)); }

  // ---------- кнопка «Назад» закрывает окно игры ----------
  if (at("6.1") && W.BackButton) {
    let shown = false;
    W.BackButton.onClick(() => { const b = document.querySelector("#modal:not([hidden]) [data-close]"); if (b) b.click(); });
    setInterval(() => { const m = document.querySelector("#modal"), open = !!(m && !m.hidden && m.querySelector("[data-close]")); if (open !== shown) { shown = open; try { open ? W.BackButton.show() : W.BackButton.hide(); } catch (e) {} } }, 300);
  }

  // ---------- облако Telegram: первый слот сохранений ----------
  // CloudStorage хранит до 1024 ключей по 4096 знаков, поэтому сохранение режется на куски.
  // Два набора ключей (a0…, b0…): новый пишется целиком, и только потом метка «sm» переключается на него — оборванная запись не портит старую.
  const CS = at("6.9") && W.CloudStorage;
  if (!CS) return;
  const SAVE = "dvor7.save.v1", PART = 3900, WAIT = 9000;
  const call = (fn, ...a) => new Promise((res) => { const t = setTimeout(() => res([new Error("timeout")]), WAIT); try { CS[fn](...a, (e, v) => { clearTimeout(t); res([e, v]); }); } catch (e) { clearTimeout(t); res([e]); } });
  let meta = null, pend = null, busy = false, last = 0;
  const parseMeta = (s) => { const m = /^t=(\d+);b=([ab]);n=(\d+);h=(\d+)$/.exec(s || ""); return m ? { t: +m[1], b: m[2], n: +m[3], h: +m[4] } : null; };
  async function up(force) {
    if (busy || !pend || !meta) return;
    if (!force && Date.now() - last < 60000) return; // не чаще раза в минуту, кроме сворачивания и рассвета
    busy = true; last = Date.now();
    const { v, t } = pend; pend = null;
    try {
      if (!v) { const [e] = await call("removeItem", "sm"); if (e) throw e; meta = { t: 0, b: "b", n: 0, h: 0 }; note("cloud del"); }
      else {
        const b = meta.b === "a" ? "b" : "a", parts = [];
        for (let i = 0; i < v.length; i += PART) parts.push(v.slice(i, i + PART));
        for (let i = 0; i < parts.length; i++) { const [e] = await call("setItem", b + i, parts[i]); if (e) throw e; }
        const m = { t, b, n: parts.length, h: v.length }, [e] = await call("setItem", "sm", `t=${m.t};b=${m.b};n=${m.n};h=${m.h}`);
        if (e) throw e;
        meta = m; note("cloud up " + parts.length + "×");
      }
    } catch (e) { if (!pend) pend = { v, t }; note("cloud up error " + e); }
    busy = false;
  }
  const stamp = () => { try { return +localStorage.getItem(SAVE + ".t") || Date.now(); } catch (e) { return Date.now(); } };
  window.__dvorCloud = {
    set(v) { pend = { v: String(v), t: stamp() }; up(false); },
    del() { pend = { v: "", t: Date.now() }; up(true); },
  };
  setInterval(() => up(false), 5000);
  document.addEventListener("visibilitychange", () => { if (document.hidden) setTimeout(() => up(true), 50); }); // игра сохраняется на сворачивании — следом уходит в облако

  (async function load() {
    const [e, s] = await call("getItem", "sm");
    if (e) { note("cloud read error " + e); return; }
    meta = parseMeta(s) || { t: 0, b: "b", n: 0, h: 0 };
    let ls = null, lt = 0;
    try { ls = localStorage.getItem(SAVE); lt = +localStorage.getItem(SAVE + ".t") || 0; } catch (x) {}
    if (meta.n && (!ls || meta.t > lt + 1000)) {
      const keys = []; for (let i = 0; i < meta.n; i++) keys.push(meta.b + i);
      const [e2, vals] = await call("getItems", keys);
      const data = !e2 && vals ? keys.map((k) => vals[k] || "").join("") : "";
      if (!data || data.length !== meta.h) { note("cloud broken " + (data && data.length) + "/" + meta.h); return; }
      const c = ctl();
      if (c && c.started()) { note("cloud skipped: playing"); return; }
      try {
        localStorage.setItem(SAVE, data); localStorage.setItem(SAVE + ".t", String(meta.t));
        let d = 0, n = 0; try { const o = JSON.parse(data); d = o.day || 0; n = (o.people || []).length; } catch (x) {}
        localStorage.setItem(SAVE + ".m", JSON.stringify({ d, n, t: meta.t }));
      } catch (x) {}
      note("cloud loaded"); if (c && c.refreshMenu) c.refreshMenu();
    } else if (ls && lt > meta.t + 1000) { pend = { v: ls, t: lt }; up(true); note("cloud upload"); }
    else note("cloud same");
  })();
})();
