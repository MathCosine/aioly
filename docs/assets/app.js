/* AIO Practice: practice, review, mistakes, contest and progress views. */
(() => {
  "use strict";

  const DATA = window.AIO_DATA || { outline: [], questions: [] };
  const QS = DATA.questions;
  const BY_ID = new Map(QS.map((q) => [q.id, q]));

  // ------------------------------------------------------------ outline
  const LEAVES = [];
  const LEAF = {};
  const SEC = {};
  const CH = {};
  for (const ch of DATA.outline) {
    CH[ch.n] = { n: ch.n, title: ch.title, sections: [], leaves: [] };
    for (const s of ch.sections) {
      const subs = s.subs.length ? s.subs : [[s.id, s.title]];
      SEC[s.id] = { id: s.id, title: s.title, ch: ch.n, leaves: subs.map((x) => x[0]), hasSubs: s.subs.length > 0 };
      CH[ch.n].sections.push(s.id);
      for (const [id, title] of subs) {
        LEAF[id] = { id, title, sec: s.id, ch: ch.n };
        LEAVES.push(LEAF[id]);
        CH[ch.n].leaves.push(id);
      }
    }
  }
  const CH_NUMS = DATA.outline.map((c) => c.n);
  const MAX_CH = Math.max(...CH_NUMS);
  const LEAF_IDX = {};
  LEAVES.forEach((l, i) => (LEAF_IDX[l.id] = i));
  const QBY_LEAF = {};
  LEAVES.forEach((l) => (QBY_LEAF[l.id] = []));
  QS.forEach((q) => (QBY_LEAF[q.sub] = QBY_LEAF[q.sub] || []).push(q));
  const bookOrder = (a, b) => LEAF_IDX[a.sub] - LEAF_IDX[b.sub] || (a.id < b.id ? -1 : 1);

  // ------------------------------------------------------------ storage
  const KEY_P = "aio-progress-v1";
  const KEY_S = "aio-session-v1";
  const KEY_U = "aio-prefs-v1";
  const KEY_T = "aio-theme";
  const readJSON = (k, d) => {
    try {
      const v = localStorage.getItem(k);
      return v ? JSON.parse(v) : d;
    } catch (e) {
      return d;
    }
  };
  const writeJSON = (k, v) => {
    try {
      if (v === null) localStorage.removeItem(k);
      else localStorage.setItem(k, JSON.stringify(v));
    } catch (e) { /* storage unavailable: keep working in memory */ }
  };

  let P = readJSON(KEY_P, null);
  if (!P || typeof P !== "object" || typeof P.q !== "object") P = { v: 1, q: {}, hist: [] };
  if (!Array.isArray(P.hist)) P.hist = [];

  let S = readJSON(KEY_S, null);
  if (S && (!Array.isArray(S.items) || !S.items.length)) S = null;
  if (S) {
    S.items = S.items.filter((it) => BY_ID.has(it.id));
    if (!S.items.length) S = null;
    else S.i = Math.min(S.i || 0, S.items.length - 1);
  }

  const PREF_DEFAULT = {
    sel: [],
    open: [],
    count: 20,
    feedback: "instant",
    diffs: [1, 2, 3],
    types: ["mcq", "fill", "multi"],
    order: "shuffle",
    unseen: true,
    reviewCh: MAX_CH,
    reviewCount: 20,
    reviewFeedback: "instant",
    mistCh: 0,
    mistCount: 0,
    mistFeedback: "instant",
    contestChs: CH_NUMS.filter((k) => k <= 18),
    contestRound: 1,
    contestPart: 1,
  };
  const U = Object.assign({}, PREF_DEFAULT, readJSON(KEY_U, {}));
  U.sel = U.sel.filter((id) => LEAF[id]);
  if (!U.diffs.length) U.diffs = [1, 2, 3];
  if (!U.types.length) U.types = ["mcq", "fill", "multi"];
  const ROUND_CHS = { 1: CH_NUMS.filter((k) => k <= 18), 2: CH_NUMS.slice() };
  if (!ROUND_CHS[U.contestRound]) U.contestRound = 1;
  if (U.contestPart !== 2) U.contestPart = 1;
  U.contestChs = U.contestChs.filter((n) => ROUND_CHS[U.contestRound].includes(n));
  if (!U.contestChs.length) U.contestChs = ROUND_CHS[U.contestRound].slice();
  if (!CH[U.reviewCh]) U.reviewCh = MAX_CH;

  let syncDirty = null; // set by the account-sync section: called with "progress", "learn" or "code" after a local save
  const saveP = () => { writeJSON(KEY_P, P); updateBadge(); if (syncDirty) syncDirty("progress"); };
  const saveS = () => writeJSON(KEY_S, S);
  const saveU = () => writeJSON(KEY_U, U);

  // ------------------------------------------------------------ utils
  const app = document.getElementById("app");
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const shuffle = (a) => {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const pad3 = (n) => String(n).padStart(3, "0");
  const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);
  const LETTERS = "ABCDEF";
  const DIFF = ["", "Warm-up", "Standard", "Challenging"];
  const TYPE = { mcq: "Multiple choice", multi: "Select all that apply", fill: "Fill in 000–999" };
  const MODE = { practice: "Practice", review: "Review", mistakes: "Mistakes", contest: "Contest", coding: "Coding round" };
  const fmtClock = (ms) => {
    const s = Math.max(0, Math.ceil(ms / 1000));
    return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  };
  const fmtDur = (ms) => {
    const s = Math.round(ms / 1000);
    if (s < 60) return `${s} s`;
    const m = Math.floor(s / 60);
    if (m < 60) return `${m} min ${String(s % 60).padStart(2, "0")} s`;
    return `${Math.floor(m / 60)} h ${m % 60} min`;
  };
  const fmtWhen = (t) => {
    const d = new Date(t);
    const today = new Date();
    const days = Math.round((new Date(today.toDateString()) - new Date(d.toDateString())) / 864e5);
    const time = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
    if (days === 0) return `Today, ${time}`;
    if (days === 1) return `Yesterday, ${time}`;
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric" }) + `, ${time}`;
  };
  const plural = (n, w, pl) => `${n} ${n === 1 ? w : pl || w + "s"}`;

  const ico = (d, extra = "") => `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${d}</svg>`;
  const I = {
    check: ico('<path d="M3.5 8.5l3 3 6-7"/>'),
    x: ico('<path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/>'),
    dash: ico('<path d="M4.5 8h7"/>'),
    chev: ico('<path d="M6 3.5L10.5 8 6 12.5"/>'),
    left: ico('<path d="M10 3.5L5.5 8l4.5 4.5"/>'),
    right: ico('<path d="M6 3.5L10.5 8 6 12.5"/>'),
    flag: ico('<path d="M4 14V2.5M4 3h7.5l-1.8 2.8L11.5 8.5H4"/>'),
    calc: ico('<rect x="3.5" y="1.8" width="9" height="12.4" rx="1.6"/><path d="M5.7 4.6h4.6M5.8 8h.01M8 8h.01M10.2 8h.01M5.8 11h.01M8 11h.01M10.2 11h.01" stroke-width="1.9"/>'),
    sun: ico('<circle cx="8" cy="8" r="3"/><path d="M8 1.5v1.3M8 13.2v1.3M1.5 8h1.3M13.2 8h1.3M3.4 3.4l.9.9M11.7 11.7l.9.9M3.4 12.6l.9-.9M11.7 4.3l.9-.9"/>'),
    moon: ico('<path d="M13.5 9.6A5.8 5.8 0 0 1 6.4 2.5a5.8 5.8 0 1 0 7.1 7.1z"/>'),
    auto: ico('<circle cx="8" cy="8" r="5.8"/><path d="M8 2.2v11.6A5.8 5.8 0 0 0 8 2.2z" fill="currentColor" stroke="none"/>'),
    down: ico('<path d="M8 2.5v8M4.5 7.5L8 11l3.5-3.5M3 13.5h10"/>'),
    up: ico('<path d="M8 11V3M4.5 6.5L8 3l3.5 3.5M3 13.5h10"/>'),
    retry: ico('<path d="M2.8 8a5.2 5.2 0 1 0 1.6-3.8M2.5 2.5v3h3"/>'),
  };

  const KX = {
    delimiters: [
      { left: "$$", right: "$$", display: true },
      { left: "$", right: "$", display: false },
    ],
    throwOnError: false,
    ignoredTags: ["script", "noscript", "style", "textarea", "pre", "code", "option"],
    ignoredClasses: ["mdc-out", "wdg"],
  };
  const typeset = (el) => {
    if (window.renderMathInElement) {
      try { window.renderMathInElement(el, KX); } catch (e) { /* leave source visible */ }
    }
  };

  // ------------------------------------------------------------ stats
  const INTERVAL = [0.5, 1, 3, 7, 16, 35]; // days, by mastery box
  const stat = (id) => P.q[id];
  const mastered = (id) => { const s = P.q[id]; return !!(s && s.b >= 2); };
  const inMistakes = (id) => { const s = P.q[id]; return !!(s && s.m); };
  function record(id, ok, hinted) {
    const s = P.q[id] || (P.q[id] = { n: 0, c: 0, s: 0, b: 0, m: 0, f: 0, h: 0, t: 0 });
    s.n++;
    s.t = Date.now();
    if (hinted) s.h++;
    if (ok) {
      s.c++;
      if (!hinted) {
        s.s++;
        s.b = Math.min(5, s.b + 1);
        if (s.m && ++s.f >= 2) { s.m = 0; s.f = 0; }
      }
    } else {
      s.s = 0; s.b = 0; s.m = 1; s.f = 0;
    }
  }
  function reviewWeight(q) {
    const s = P.q[q.id];
    if (!s) return 3;
    if (s.m) return 5;
    const days = (Date.now() - s.t) / 864e5;
    return Math.min(3, 0.25 + days / INTERVAL[Math.min(s.b, 5)]);
  }
  function weightedSample(pool, n, w) {
    return pool
      .map((q) => ({ q, k: Math.pow(Math.random(), 1 / Math.max(w(q), 1e-6)) }))
      .sort((a, b) => b.k - a.k)
      .slice(0, n)
      .map((x) => x.q);
  }
  function scopeStats(leaves) {
    let total = 0, seen = 0, mast = 0, n = 0, c = 0, mist = 0;
    for (const l of leaves) {
      for (const q of QBY_LEAF[l] || []) {
        total++;
        const s = P.q[q.id];
        if (s) {
          seen++; n += s.n; c += s.c;
          if (s.b >= 2) mast++;
          if (s.m) mist++;
        }
      }
    }
    return { total, seen, mast, n, c, mist };
  }
  const mistakeCount = () => QS.reduce((k, q) => k + (inMistakes(q.id) ? 1 : 0), 0);

  // ------------------------------------------------------------ chrome
  const themeBtn = document.getElementById("theme-btn");
  const THEMES = ["auto", "light", "dark"];
  let theme = (() => { try { return localStorage.getItem(KEY_T) || "auto"; } catch (e) { return "auto"; } })();
  function applyTheme(t) {
    theme = t;
    if (t === "auto") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = t;
    try { t === "auto" ? localStorage.removeItem(KEY_T) : localStorage.setItem(KEY_T, t); } catch (e) { /* ignore */ }
    themeBtn.innerHTML = I[t];
    const label = { auto: "Theme: follows system", light: "Theme: light", dark: "Theme: dark" }[t];
    themeBtn.title = label;
    themeBtn.setAttribute("aria-label", label + " (click to change)");
  }
  themeBtn.addEventListener("click", () => applyTheme(THEMES[(THEMES.indexOf(theme) + 1) % 3]));
  const SIZES = ["m", "l", "xl", "s"];
  const SIZE_NAME = { s: "smaller", m: "normal", l: "larger", xl: "largest" };
  const sizeBtn = document.getElementById("size-btn");
  sizeBtn.addEventListener("click", () => {
    const cur = document.documentElement.dataset.size || "m";
    const nxt = SIZES[(SIZES.indexOf(cur) + 1) % SIZES.length];
    if (nxt === "m") delete document.documentElement.dataset.size;
    else document.documentElement.dataset.size = nxt;
    try { nxt === "m" ? localStorage.removeItem("aio-size") : localStorage.setItem("aio-size", nxt); } catch (e) { /* ignore */ }
    sizeBtn.title = "Text size: " + SIZE_NAME[nxt];
    toast("Text size: " + SIZE_NAME[nxt]);
  });
  applyTheme(THEMES.includes(theme) ? theme : "auto");

  function updateBadge() {
    const b = document.getElementById("mistake-badge");
    const n = mistakeCount();
    b.hidden = n === 0;
    b.textContent = n;
  }

  let toastTimer = null;
  function toast(msg) {
    const t = document.getElementById("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 2600);
  }

  function confirmModal({ title, body, ok = "OK", cancel = "Cancel", danger = false }) {
    return new Promise((resolve) => {
      const root = document.getElementById("modal-root");
      root.innerHTML = `<div class="modal-back"><div class="modal glass" role="dialog" aria-modal="true" aria-labelledby="mt">
        <h3 id="mt">${esc(title)}</h3><p>${body}</p>
        <div class="row">${cancel ? `<button class="btn btn-ghost" data-r="0">${esc(cancel)}</button>` : ""}
        <button class="btn ${danger ? "btn-danger" : "btn-primary"}" data-r="1">${esc(ok)}</button></div></div></div>`;
      const back = root.firstElementChild;
      const done = (v) => { root.innerHTML = ""; document.removeEventListener("keydown", onKey, true); resolve(v); };
      const onKey = (e) => {
        if (e.key === "Escape") { e.preventDefault(); done(false); }
      };
      document.addEventListener("keydown", onKey, true);
      back.addEventListener("click", (e) => {
        const b = e.target.closest("[data-r]");
        if (b) done(b.dataset.r === "1");
        else if (e.target === back) done(false);
      });
      back.querySelector('[data-r="1"]').focus();
    });
  }

  // ------------------------------------------------------------ router
  let current = "practice";
  let currentKey = "";
  let routedAt = 0;
  const VIEWS = {};
  function route() {
    let r = (location.hash.replace(/^#\/?/, "") || "practice").split(/[/?]/)[0];
    if (!VIEWS[r]) r = "practice";
    if (r === "quiz" && (!S || S.finished)) r = S && S.finished ? "results" : "practice";
    if (r === "results" && (!S || !S.finished)) r = "practice";
    stopTimer();
    const key = r === "learn" || r === "problems" || r === "course" ? location.hash.split("?")[0] : r;
    const changed = key !== currentKey || Date.now() - routedAt > 400;
    current = r;
    currentKey = key;
    if (r !== "quiz" && r !== "coding") calcClose();
    routedAt = Date.now();
    const tab = r === "quiz" || r === "results" ? (S && S.mode) || "practice" : r === "coding" ? "contest" : r;
    document.querySelectorAll("[data-nav]").forEach((a) => {
      if (a.dataset.nav === tab) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
    render(changed);
    if (changed) window.scrollTo(0, 0);
  }
  let animate = true;
  function render(withAnim = false) {
    animate = withAnim;
    VIEWS[current]();
    app.querySelectorAll("input[data-ind]").forEach((el) => (el.indeterminate = true));
    typeset(app);
    if (current === "quiz" && S && S.deadline && !S.finished) startTimer();
  }
  const A = () => (animate ? " anim" : "");
  window.addEventListener("hashchange", route);

  // ------------------------------------------------------------ shared pieces
  function seg(pref, value, options, extraCls = "full") {
    return `<div class="seg ${extraCls}" role="group">${options
      .map(([v, l]) => `<button type="button" data-act="pref" data-pref="${pref}" data-val="${v}" aria-pressed="${String(v) === String(value)}">${l}</button>`)
      .join("")}</div>`;
  }
  function diffChips(pref) {
    return `<div class="chips">${[1, 2, 3]
      .map((d) => `<button type="button" class="chip" data-act="chip" data-pref="${pref}" data-val="${d}" aria-pressed="${U[pref].includes(d)}"><i class="dot d${d}"></i>${DIFF[d]}</button>`)
      .join("")}</div>`;
  }
  function typeChips(pref, only) {
    const types = only || ["mcq", "fill", "multi"];
    const names = { mcq: "Multiple choice", fill: "Fill-in", multi: "Select all" };
    return `<div class="chips">${types
      .map((t) => `<button type="button" class="chip" data-act="chip" data-pref="${pref}" data-val="${t}" aria-pressed="${U[pref].includes(t)}">${names[t]}</button>`)
      .join("")}</div>`;
  }
  function field(label, inner, note = "") {
    return `<div class="field"><div class="field-label"><span>${label}</span>${note ? `<span class="muted">${note}</span>` : ""}</div>${inner}</div>`;
  }
  const countOpts = [[10, "10"], [20, "20"], [30, "30"], [0, "All"]];
  const feedbackOpts = [["instant", "After each question"], ["end", "At the end"]];
  function resumeBanner() {
    if (!S || S.finished) return "";
    const answered = S.items.filter((it) => it.done || hasAnswer(it)).length;
    const extra = S.deadline ? ` · ${fmtClock(S.deadline - Date.now())} left` : "";
    return `<div class="banner glass${A()}"><div><b>Unfinished ${MODE[S.mode].toLowerCase()} session</b>
      <span class="muted"> · ${esc(S.title)} · ${answered} of ${S.items.length} answered${extra}</span></div>
      <div style="display:flex;gap:8px"><button class="btn btn-sm btn-ghost" data-act="discard">Discard</button>
      <button class="btn btn-sm btn-primary" data-act="resume">Resume</button></div></div>`;
  }
  function describeLeaves(ids) {
    const set = new Set(ids);
    const parts = [];
    for (const n of CH_NUMS) {
      const ch = CH[n];
      const inCh = ch.leaves.filter((l) => set.has(l));
      if (!inCh.length) continue;
      if (inCh.length === ch.leaves.length) { parts.push(`Chapter ${n}`); continue; }
      for (const sid of ch.sections) {
        const sec = SEC[sid];
        const inS = sec.leaves.filter((l) => set.has(l));
        if (!inS.length) continue;
        if (inS.length === sec.leaves.length) parts.push(`§${sid}`);
        else inS.forEach((l) => parts.push(`§${l}`));
      }
    }
    if (parts.length > 4) return `${parts.slice(0, 3).join(", ")} and ${parts.length - 3} more`;
    return parts.join(", ");
  }
  const chRange = (k) => (k === 1 ? "Chapter 1" : `Chapters 1–${k}`);

  // ------------------------------------------------------------ topic tree
  function triState(leaves, sel) {
    const k = leaves.filter((l) => sel.has(l)).length;
    return k === 0 ? 0 : k === leaves.length ? 1 : 0.5;
  }
  function cbox(scope, st, label) {
    return `<label class="cbox"><input type="checkbox" data-scope="${scope}" aria-label="${esc(label)}" ${st === 1 ? "checked" : ""} ${st === 0.5 ? "data-ind" : ""}><span></span></label>`;
  }
  function mbar(leaves) {
    const s = scopeStats(leaves);
    return `<span class="mbar" title="${s.mast} of ${s.total} mastered"><i style="width:${pct(s.mast, s.total)}%"></i></span><span class="tcount">${s.total}</span>`;
  }
  function treeHTML(sel) {
    return `<div class="tree">${CH_NUMS.map((n) => {
      const ch = CH[n];
      const open = U.open.includes("c" + n);
      return `<div class="tch${open ? " open" : ""}">
        <div class="trow l0">
          <button class="chev" type="button" data-act="open" data-k="c${n}" aria-expanded="${open}" aria-label="Show sections of chapter ${n}">${I.chev}</button>
          ${cbox("ch:" + n, triState(ch.leaves, sel), "Chapter " + n)}
          <span class="ttl" data-act="sel" data-scope="ch:${n}"><span class="tnum">${n}</span>${esc(ch.title)}</span>
          ${mbar(ch.leaves)}
        </div>
        <div class="tkids">${ch.sections.map((sid) => secHTML(sid, sel)).join("")}</div>
      </div>`;
    }).join("")}</div>`;
  }
  function secHTML(sid, sel) {
    const s = SEC[sid];
    const open = U.open.includes("s" + sid);
    const row = `<div class="trow l1">
        ${s.hasSubs ? `<button class="chev" type="button" data-act="open" data-k="s${sid}" aria-expanded="${open}" aria-label="Show subsections of ${sid}">${I.chev}</button>` : `<span class="chev-spacer"></span>`}
        ${cbox("sec:" + sid, triState(s.leaves, sel), "Section " + sid)}
        <span class="ttl" data-act="sel" data-scope="sec:${sid}"><span class="tnum">${sid}</span>${esc(s.title)}</span>
        ${mbar(s.leaves)}
      </div>`;
    if (!s.hasSubs) return `<div class="tsec">${row}</div>`;
    return `<div class="tsec${open ? " open" : ""}">${row}<div class="tkids">${s.leaves
      .map((id) => `<div class="trow l2">
          ${cbox("leaf:" + id, sel.has(id) ? 1 : 0, "Subsection " + id)}
          <span class="ttl" data-act="sel" data-scope="leaf:${id}"><span class="tnum">${id}</span>${esc(LEAF[id].title)}</span>
          ${mbar([id])}
        </div>`)
      .join("")}</div></div>`;
  }
  function scopeLeaves(scope) {
    const [kind, id] = scope.split(":");
    if (kind === "ch") return CH[id].leaves;
    if (kind === "sec") return SEC[id].leaves;
    return [id];
  }
  function setScope(scope, on) {
    const leaves = scopeLeaves(scope);
    const sel = new Set(U.sel);
    leaves.forEach((l) => (on ? sel.add(l) : sel.delete(l)));
    U.sel = LEAVES.map((l) => l.id).filter((id) => sel.has(id));
    saveU();
    render();
  }

  // ------------------------------------------------------------ practice
  function practicePool() {
    const sel = new Set(U.sel);
    return QS.filter((q) => sel.has(q.sub) && U.diffs.includes(q.diff) && U.types.includes(q.type));
  }
  VIEWS.practice = () => {
    const sel = new Set(U.sel);
    const pool = practicePool();
    const n = U.count ? Math.min(U.count, pool.length) : pool.length;
    const unseen = pool.filter((q) => !stat(q.id)).length;
    app.innerHTML = `
      <div class="page-head${A()}">
        <div><div class="eyebrow">Practice</div><h1>Choose what you have read</h1>
        <p>Tick whole chapters, single sections, or individual subsections. Each session draws new questions from your selection.</p></div>
      </div>
      ${resumeBanner()}
      <div class="grid2" style="margin-top:18px">
        <section class="card glass${A()}">
          <div class="card-head"><h2>Topics</h2>
            <div style="display:flex;gap:4px"><button class="btn btn-sm btn-ghost" data-act="sel-all">Select all</button><button class="btn btn-sm btn-ghost" data-act="sel-none">Clear</button></div>
          </div>
          ${treeHTML(sel)}
          <p class="muted small" style="margin:14px 0 0">Green bar: share mastered (two correct in a row). Number: questions available.</p>
        </section>
        <aside class="card glass sticky${A()}">
          <div class="card-head"><h2>Session</h2></div>
          ${field("Questions", seg("count", U.count, countOpts))}
          ${field("Show answers", seg("feedback", U.feedback, feedbackOpts))}
          ${field("Difficulty", diffChips("diffs"))}
          ${field("Question types", typeChips("types"))}
          ${field("Order", seg("order", U.order, [["shuffle", "Shuffled"], ["book", "Book order"]]))}
          <div class="field"><label class="switch"><span>Unseen questions first<br><span class="muted small">${unseen} of ${pool.length} not yet attempted</span></span>
            <input type="checkbox" data-pref="unseen" ${U.unseen ? "checked" : ""}><span class="track"></span></label></div>
          <div class="summary-line">
            <div><div class="big num">${pool.length}</div><div class="muted small">${pool.length === 1 ? "question matches" : "questions match"}</div></div>
            <button class="btn btn-primary btn-lg" data-act="start-practice" ${pool.length ? "" : "disabled"}>${pool.length ? `Start ${n}` : "Select topics"}</button>
          </div>
        </aside>
      </div>`;
  };
  function startPractice(leaves, title) {
    let pool = practicePool();
    if (leaves) {
      const set = new Set(leaves);
      const all = QS.filter((q) => set.has(q.sub));
      pool = all.filter((q) => U.diffs.includes(q.diff) && U.types.includes(q.type));
      if (!pool.length) pool = all;
    }
    if (!pool.length) return;
    const n = U.count ? Math.min(U.count, pool.length) : pool.length;
    let pick;
    if (U.unseen) {
      const fresh = shuffle(pool.filter((q) => !stat(q.id)));
      pick = fresh.concat(weightedSample(pool.filter((q) => stat(q.id)), pool.length, reviewWeight)).slice(0, n);
    } else {
      pick = shuffle(pool.slice()).slice(0, n);
    }
    pick = U.order === "book" ? pick.sort(bookOrder) : shuffle(pick);
    makeSession("practice", title || describeLeaves(U.sel), pick, U.feedback);
  }

  // ------------------------------------------------------------ review
  function reviewPool() {
    return QS.filter((q) => q.ch <= U.reviewCh && U.diffs.includes(q.diff) && U.types.includes(q.type));
  }
  VIEWS.review = () => {
    const pool = reviewPool();
    const n = U.reviewCount ? Math.min(U.reviewCount, pool.length) : pool.length;
    const leaves = CH_NUMS.filter((k) => k <= U.reviewCh).flatMap((k) => CH[k].leaves);
    const st = scopeStats(leaves);
    const rows = CH_NUMS.map((k) => {
      const s = scopeStats(CH[k].leaves);
      const on = k <= U.reviewCh;
      return `<div class="brow" style="opacity:${on ? 1 : 0.42}">
        <span class="bl"><span class="tnum">${k}</span>${esc(CH[k].title)}</span>
        <span class="hbar"><i class="m" style="width:${pct(s.mast, s.total)}%"></i><i class="s" style="width:${pct(s.seen - s.mast, s.total)}%"></i></span>
        <span class="bv">${s.seen}/${s.total}</span></div>`;
    }).join("");
    app.innerHTML = `
      <div class="page-head${A()}">
        <div><div class="eyebrow">Review</div><h1>Mixed review</h1>
        <p>Questions from Chapter 1 up to the chapter you choose. The draw favours questions you missed, have not seen yet, or have not seen in a while, with some random mixing.</p></div>
      </div>
      ${resumeBanner()}
      <div class="grid2" style="margin-top:18px">
        <section class="card glass${A()}">
          <div class="card-head"><h2>Review up to chapter</h2></div>
          ${seg("reviewCh", U.reviewCh, CH_NUMS.map((k) => [k, String(k)]))}
          <div class="breakdown" style="margin-top:20px">${rows}</div>
          <div class="legend" style="margin-top:16px"><span><i style="background:var(--ok)"></i>Mastered</span><span><i style="background:color-mix(in srgb,var(--accent) 55%,transparent)"></i>Seen</span></div>
          <div class="summary-line" style="margin-top:18px">
            <dl class="kv"><dt>In scope</dt><dd class="num">${st.total} questions</dd><dt>Not yet seen</dt><dd class="num">${st.total - st.seen}</dd><dt>In mistakes</dt><dd class="num">${st.mist}</dd><dt>Accuracy so far</dt><dd class="num">${st.n ? pct(st.c, st.n) + "%" : "—"}</dd></dl>
          </div>
        </section>
        <aside class="card glass sticky${A()}">
          <div class="card-head"><h2>Session</h2></div>
          ${field("Questions", seg("reviewCount", U.reviewCount, countOpts))}
          ${field("Show answers", seg("reviewFeedback", U.reviewFeedback, feedbackOpts))}
          ${field("Difficulty", diffChips("diffs"))}
          ${field("Question types", typeChips("types"))}
          <div class="summary-line">
            <div><div class="big num">${pool.length}</div><div class="muted small">in ${chRange(U.reviewCh).toLowerCase()}</div></div>
            <button class="btn btn-primary btn-lg" data-act="start-review" ${pool.length ? "" : "disabled"}>Start ${n}</button>
          </div>
        </aside>
      </div>`;
  };
  function startReview() {
    const pool = reviewPool();
    if (!pool.length) return;
    const n = U.reviewCount ? Math.min(U.reviewCount, pool.length) : pool.length;
    makeSession("review", chRange(U.reviewCh), shuffle(weightedSample(pool, n, reviewWeight)), U.reviewFeedback);
  }

  // ------------------------------------------------------------ mistakes
  function stemPreview(q) {
    const m = q.q.match(/^<p>([\s\S]*?)<\/p>/);
    return m ? m[1] : q.q.replace(/<pre[\s\S]*?<\/pre>/g, " ").replace(/<[^>]+>/g, " ").slice(0, 160);
  }
  function mistakePool() {
    return QS.filter((q) => inMistakes(q.id) && (!U.mistCh || q.ch === U.mistCh));
  }
  VIEWS.mistakes = () => {
    const all = QS.filter((q) => inMistakes(q.id));
    if (!all.length) {
      app.innerHTML = `
        <div class="page-head${A()}"><div><div class="eyebrow">Mistakes</div><h1>Nothing to redo</h1>
        <p>Questions you answer incorrectly collect here. Each one leaves the list after you get it right twice in a row without a hint.</p></div></div>
        ${resumeBanner()}
        <section class="card glass empty${A()}" style="margin-top:18px"><h3>Your mistake list is empty</h3>
        <p>Start a practice or review session; anything you miss will appear here.</p>
        <a class="btn btn-primary" href="#/practice" style="margin-top:12px">Go to practice</a></section>`;
      return;
    }
    const pool = mistakePool();
    const n = U.mistCount ? Math.min(U.mistCount, pool.length) : pool.length;
    const chs = CH_NUMS.filter((k) => all.some((q) => q.ch === k));
    const list = pool.slice().sort(bookOrder).map((q) => {
      const s = stat(q.id);
      return `<div class="hrow"><span class="mono small muted">§${q.sub}</span><span class="rt" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${stemPreview(q)}</span>
        <span class="muted small">${s.f ? "1 of 2 fixed" : ""}</span></div>`;
    }).join("");
    app.innerHTML = `
      <div class="page-head${A()}"><div><div class="eyebrow">Mistakes</div><h1>Redo your mistakes</h1>
      <p>Questions you answered incorrectly. A question leaves this list after two correct answers in a row without a hint.</p></div></div>
      ${resumeBanner()}
      <div class="grid2" style="margin-top:18px">
        <section class="card glass${A()}">
          <div class="card-head"><h2>${plural(pool.length, "question")}</h2><span class="muted small">book order</span></div>
          <div class="hist">${list}</div>
        </section>
        <aside class="card glass sticky${A()}">
          <div class="card-head"><h2>Session</h2></div>
          ${field("Chapter", seg("mistCh", U.mistCh, [[0, "All"]].concat(chs.map((k) => [k, String(k)]))))}
          ${field("Questions", seg("mistCount", U.mistCount, countOpts))}
          ${field("Show answers", seg("mistFeedback", U.mistFeedback, feedbackOpts))}
          <div class="summary-line">
            <div><div class="big num">${pool.length}</div><div class="muted small">to redo</div></div>
            <button class="btn btn-primary btn-lg" data-act="start-mistakes" ${pool.length ? "" : "disabled"}>Start ${n}</button>
          </div>
        </aside>
      </div>`;
  };
  function startMistakes() {
    const pool = mistakePool();
    if (!pool.length) return;
    const n = U.mistCount ? Math.min(U.mistCount, pool.length) : pool.length;
    makeSession("mistakes", U.mistCh ? `Chapter ${U.mistCh}` : "All chapters", shuffle(pool.slice()).slice(0, n), U.mistFeedback);
  }

  // ------------------------------------------------------------ contest
  const CONTEST_N = 20;
  const CONTEST_MS = 60 * 60 * 1000;
  function contestPool() {
    return QS.filter((q) => U.contestChs.includes(q.ch) && q.type !== "multi");
  }
  const ADV = (k) => k >= 19;
  VIEWS.contest = () => {
    const part2 = U.contestPart === 2;
    const pool = part2 ? [] : contestPool();
    const cpool = part2 ? codingPool() : [];
    const past = P.hist.filter((h) => h.mode === (part2 ? "coding" : "contest")).slice(-5).reverse();
    const r2 = U.contestRound === 2;
    const nAdv = part2 ? 0 : contestAdvShare(pool);
    const chs = ROUND_CHS[U.contestRound].filter((k) => !part2 || (CODE[k] || []).length);
    const nTasks = Math.min(CT_N, cpool.length);
    const format = part2 ? `
          <dl class="kv">
            <dt>Tasks</dt><dd>${CT_N} coding tasks in Python, one per chapter where possible, as in the 2027 sample</dd>
            <dt>Time</dt><dd>75 minutes; grading starts when you submit or time runs out</dd>
            <dt>While coding</dt><dd>Run your code and check it against the first (sample) test. The other tests stay hidden until the end. No hints or solutions.</dd>
            <dt>Scoring</dt><dd>Tests passed across all tasks; a task is solved when every test passes</dd>
            <dt>Calculator</dt><dd>On screen, as in the real exam</dd>
          </dl>
          <div class="panel" style="margin-top:18px"><div class="panel-title">How this differs from the real Part 2</div>
          <div class="prose small">The 2027 sample has five kinds of task: a function under restrictions (banned functions, a time limit), a model class with <code>fit</code> and <code>predict</code>, a pandas data task with typed answers and a cleaned CSV file, a network whose weights you set by hand, and an open-ended model scored on a hidden test set. You work in Google Colab${r2 ? " (Round 2 may need a GPU)" : " on CPU only"} and upload a <code>.py</code> file together with the notebook that generates it; the open-ended task also takes a training notebook, an inference notebook, a zip of the model files and a short Markdown summary. Here each task is a function checked by tests in the browser. The <a href="#/problems">Problems</a> tab has the other kinds.</div></div>` : `
          <dl class="kv">
            <dt>Problems</dt><dd>${CONTEST_N}: multiple choice with five options, or an integer answer from 000 to 999</dd>
            <dt>Time</dt><dd>60 minutes; the session submits itself when time runs out</dd>
            <dt>Scoring</dt><dd>Correct 7.5 · blank 1.5 · incorrect 0 · maximum 150</dd>
            <dt>Calculator</dt><dd>On screen, as in the real exam</dd>
            <dt>Syllabus</dt><dd>${r2 ? "Round 2 (by invitation) has the same format and covers the whole syllabus, including Chapters 19–25" : "Round 1 covers Chapters 1–18"}</dd>
          </dl>
          <div class="panel" style="margin-top:18px"><div class="panel-title">When to answer</div>
          <div class="prose small">A blank earns 1.5, so answering pays off exactly when you are more than 20% sure (Proposition 18.1). A blind guess among five choices gains nothing on average, but ruling out even one choice makes answering worthwhile. Never guess a fill-in answer at random.</div></div>`;
    const pastRow = (h) => `<div class="hrow"><span class="hm">${fmtWhen(h.t)}</span><span>${esc(h.title)}</span><span class="hv">${part2 ? `${h.right}/${h.n} tests` : `${h.score} / ${h.max}`}</span></div>`;
    app.innerHTML = `
      <div class="page-head${A()}"><div><div class="eyebrow">Contest</div><h1>Round ${U.contestRound}, Part ${U.contestPart} simulation</h1>
      <p>${part2 ? "Timed coding: five tasks in seventy-five minutes, graded by hidden tests when you submit." : "Twenty problems in sixty minutes, scored like the real thing. No hints, no topic labels, and answers are revealed only when you submit."}</p></div></div>
      ${resumeBanner()}${ctBanner()}
      <div class="grid2" style="margin-top:18px">
        <section class="card glass${A()}">
          <div class="card-head"><h2>Format</h2></div>${format}
          ${past.length ? `<div class="card-head" style="margin:22px 0 6px"><h2>Recent attempts</h2></div><div class="hist">${past.map(pastRow).join("")}</div>` : ""}
        </section>
        <aside class="card glass sticky${A()}">
          <div class="card-head"><h2>Round</h2></div>
          <div class="seg full" role="group">${[1, 2].map((r) => `<button type="button" data-act="cround" data-val="${r}" aria-pressed="${U.contestRound === r}">Round ${r} · Ch. 1–${Math.max(...ROUND_CHS[r])}</button>`).join("")}</div>
          <div class="seg full" role="group" style="margin-top:10px">${[[1, "Part 1 · problems"], [2, "Part 2 · coding"]].map(([v, l]) => `<button type="button" data-act="cpart" data-val="${v}" aria-pressed="${U.contestPart === v}">${l}</button>`).join("")}</div>
          <div class="card-head" style="margin-top:18px"><h2>Draw ${part2 ? "tasks" : "problems"} from</h2></div>
          <div class="chips">${chs.map((k) => `<button type="button" class="chip" data-act="chip" data-pref="contestChs" data-val="${k}" aria-pressed="${U.contestChs.includes(k)}">Ch. ${k}</button>`).join("")}</div>
          <p class="muted small" style="margin:14px 0 0">${part2
            ? `Unsolved exercises are preferred.${r2 ? " At least two tasks come from Chapters 19–25." : ""}`
            : `Unseen problems are preferred. Difficulty rises roughly through the set, as in a real paper.${r2 && nAdv ? ` About ${nAdv} of the ${CONTEST_N} come from Chapters 19–25.` : ""}`}</p>
          <div class="summary-line" style="margin-top:14px">
            ${part2
              ? `<div><div class="big num">${nTasks}</div><div class="muted small">tasks · 75:00</div></div>
            <button class="btn btn-primary btn-lg" data-act="start-coding" ${nTasks ? "" : "disabled"}>Start coding round</button>`
              : `<div><div class="big num">${Math.min(CONTEST_N, pool.length)}</div><div class="muted small">problems · 60:00</div></div>
            <button class="btn btn-primary btn-lg" data-act="start-contest" ${pool.length ? "" : "disabled"}>Start contest</button>`}
          </div>
        </aside>
      </div>`;
  };
  // Round 2 papers mix the whole syllabus; reserve a share for Chapters 19-25.
  function contestAdvShare(pool) {
    const adv = pool.filter((q) => ADV(q.ch)).length;
    return U.contestRound === 2 && adv && adv < pool.length ? 8 : 0;
  }
  function pickByDiff(pool, n, target, w) {
    let pick = [];
    for (const d of [1, 2, 3]) pick = pick.concat(weightedSample(pool.filter((q) => q.diff === d), target[d], w));
    if (pick.length < n) {
      const have = new Set(pick.map((q) => q.id));
      pick = pick.concat(weightedSample(pool.filter((q) => !have.has(q.id)), n - pick.length, w));
    }
    return pick.slice(0, n);
  }
  async function startContest() {
    const pool = contestPool();
    if (!pool.length) return;
    const ok = await confirmModal({
      title: "Start the clock?",
      body: "You will have 60 minutes for up to 20 problems. You can move between problems freely and submit early.",
      ok: "Start",
    });
    if (!ok) return;
    // Unseen problems first; code-reading problems weighted up, since about 40% of the 2027 sample is "predict the output".
    const w = (q) => (stat(q.id) ? 1 : 4) * (q.q.includes("<pre") ? 4 : 1);
    const nAdv = contestAdvShare(pool);
    let pick;
    if (nAdv) {
      const adv = pickByDiff(pool.filter((q) => ADV(q.ch)), nAdv, { 1: 2, 2: 4, 3: 2 }, w);
      const base = pickByDiff(pool.filter((q) => !ADV(q.ch)), CONTEST_N - adv.length, { 1: 3, 2: 5, 3: 4 }, w);
      pick = adv.concat(base);
    } else pick = pickByDiff(pool, CONTEST_N, { 1: 5, 2: 9, 3: 6 }, w);
    pick = pick.slice(0, CONTEST_N).map((q) => ({ q, k: q.diff + Math.random() * 1.6 })).sort((a, b) => a.k - b.k).map((x) => x.q);
    const all = U.contestChs.length === ROUND_CHS[U.contestRound].length;
    const title = `Round ${U.contestRound} · ` + (all ? "All chapters" : "Ch. " + U.contestChs.slice().sort((a, b) => a - b).join(", "));
    makeSession("contest", title, pick, "end", CONTEST_MS);
  }

  // ------------------------------------------------------------ sessions
  function makeSession(mode, title, qs, feedback, timeLimit = 0) {
    S = {
      mode, title, feedback,
      items: qs.map((q) => ({
        id: q.id,
        perm: q.choices ? (q.fixed ? q.choices.map((_, i) => i) : shuffle(q.choices.map((_, i) => i))) : null,
        ans: null, hint: false, done: false, ok: null, flag: false,
      })),
      i: 0,
      started: Date.now(),
      deadline: timeLimit ? Date.now() + timeLimit : 0,
      finished: 0,
    };
    saveS();
    if (location.hash === "#/quiz") route();
    else location.hash = "#/quiz";
  }
  const hasAnswer = (it) => (Array.isArray(it.ans) ? it.ans.length > 0 : it.ans != null && it.ans !== "");
  function grade(q, it) {
    if (!hasAnswer(it)) return null;
    if (q.type === "fill") return parseInt(it.ans, 10) === q.ans;
    const a = it.ans.slice().sort((x, y) => x - y);
    return a.length === q.correct.length && a.every((v, i) => v === q.correct[i]);
  }
  function finishSession() {
    S.finished = Date.now();
    const items = S.items;
    const right = items.filter((it) => it.ok === true).length;
    const wrong = items.filter((it) => it.ok === false).length;
    const blank = items.length - right - wrong;
    const h = { t: S.finished, mode: S.mode, title: S.title, n: items.length, right, wrong, blank, dur: S.finished - S.started };
    if (S.mode === "contest") { h.score = right * 7.5 + blank * 1.5; h.max = items.length * 7.5; }
    P.hist.push(h);
    if (P.hist.length > 200) P.hist = P.hist.slice(-200);
    saveP();
    saveS();
    location.hash = "#/results";
  }

  // ------------------------------------------------------------ quiz views
  function metaHTML(q, hideTopic) {
    if (hideTopic) return `<div class="qmeta"><span class="tag">${TYPE[q.type]}</span></div>`;
    return `<div class="qmeta"><span class="tag mono">§${q.sub}</span><span>${esc(LEAF[q.sub].title)}</span>
      <span style="flex:1"></span><span class="tag"><i class="dot d${q.diff}"></i>${DIFF[q.diff]}</span><span class="tag">${TYPE[q.type]}</span></div>`;
  }
  function answerHTML(q, it, { locked, reveal }) {
    if (q.type === "fill") {
      const cls = reveal ? (it.ok ? "is-right" : "is-wrong") : "";
      const note = reveal && !it.ok ? `Answer: <b class="mono">${pad3(q.ans)}</b>` : reveal ? "Correct" : "Integer from 000 to 999";
      return `<div class="fill"><input type="text" inputmode="numeric" autocomplete="off" maxlength="3" placeholder="000" aria-label="Answer, an integer from 000 to 999"
        data-fill value="${it.ans != null ? esc(it.ans) : ""}" class="${cls}" ${locked ? "disabled" : ""}><span class="note">${note}</span></div>`;
    }
    const sel = new Set(it.ans || []);
    const multi = q.type === "multi";
    return `<div class="choices" role="group">${it.perm.map((orig, d) => {
      const picked = sel.has(orig);
      const correct = q.correct.includes(orig);
      let cls = "", mark = "";
      if (reveal) {
        if (correct && (picked || !multi)) { cls = "is-right"; mark = picked ? "Your answer" : "Answer"; }
        else if (correct && multi) { cls = "is-missed"; mark = "Missed"; }
        else if (picked) { cls = "is-wrong"; mark = "Your answer"; }
      }
      return `<button type="button" class="choice${multi ? " multi" : ""} ${cls}" data-act="choose" data-d="${d}" aria-pressed="${!reveal && picked}" ${locked ? "disabled" : ""}>
        <span class="key">${LETTERS[d]}</span><span class="ctext">${q.choices[orig]}</span>${mark ? `<span class="mark">${mark}</span>` : ""}</button>`;
    }).join("")}</div>`;
  }
  function verdictHTML(q, it) {
    if (it.ok === null) return `<div class="verdict skip"><span class="vicon">${I.dash}</span>Not answered</div>`;
    if (it.ok) return `<div class="verdict ok"><span class="vicon">${I.check}</span>Correct${it.hint ? `<span class="sub">· with hint</span>` : ""}</div>`;
    let sub = "";
    if (q.type === "fill") sub = `The answer is <b class="mono">${pad3(q.ans)}</b>.`;
    else {
      const letters = it.perm.map((orig, d) => (q.correct.includes(orig) ? LETTERS[d] : "")).filter(Boolean);
      sub = q.type === "multi" ? `Correct choices: ${letters.join(", ")}.` : `The answer is ${letters[0]}.`;
    }
    return `<div class="verdict bad"><span class="vicon">${I.x}</span>Incorrect<span class="sub">${sub}</span></div>`;
  }
  const hintHTML = (q) => `<div class="panel hint"><div class="panel-title">Hint</div><div class="prose">${q.hint}</div></div>`;
  const solHTML = (q) => `<div class="panel"><div class="panel-title">Solution</div><div class="prose">${q.sol}</div></div>`;

  VIEWS.quiz = () => (S.feedback === "instant" ? instantView() : testView());

  function instantView() {
    const it = S.items[S.i];
    const q = BY_ID.get(it.id);
    const n = S.items.length;
    const last = S.i === n - 1;
    const doneCount = S.items.filter((x) => x.done).length;
    app.innerHTML = `
      <div class="quiz">
        <div class="quiz-top"><span class="title"><b>${MODE[S.mode]}</b> · ${esc(S.title)}</span><span class="spacer"></span>
          <span class="muted small num">${S.i + 1} / ${n}</span><button class="btn btn-sm btn-ghost" data-act="end">End</button></div>
        <div class="pbar"><i style="width:${pct(doneCount, n)}%"></i></div>
        <article class="qcard glass${A()}">
          ${metaHTML(q)}
          <div class="qtext">${q.q}</div>
          ${answerHTML(q, it, { locked: it.done, reveal: it.done })}
          ${it.hint ? hintHTML(q) : ""}
          ${it.done ? verdictHTML(q, it) + solHTML(q) : ""}
          <div class="qactions">
            ${it.done ? "" : `<button class="btn" data-act="hint" ${it.hint ? "disabled" : ""}>Hint<span class="kbd">H</span></button>`}
            <span class="spacer"></span>
            ${it.done
              ? `<button class="btn btn-primary" data-act="next">${last ? "See results" : "Next"}<span class="kbd" style="color:inherit;opacity:.7">↵</span></button>`
              : `<button class="btn btn-primary" data-act="check" ${hasAnswer(it) ? "" : "disabled"}>Check<span class="kbd" style="color:inherit;opacity:.7">↵</span></button>`}
          </div>
        </article>
      </div>`;
  }

  function testView() {
    const it = S.items[S.i];
    const q = BY_ID.get(it.id);
    const n = S.items.length;
    const contest = S.mode === "contest";
    const last = S.i === n - 1;
    app.innerHTML = `
      <div class="quiz">
        <div class="quiz-top"><span class="title"><b>${MODE[S.mode]}</b> · ${esc(S.title)}</span><span class="spacer"></span>
          ${contest ? `<button class="btn btn-sm btn-ghost" data-act="calc" aria-expanded="${!!document.getElementById("calc")}" aria-label="Calculator">${I.calc}<span class="calc-lbl">Calculator</span></button><span class="timer num" id="timer">${fmtClock(S.deadline - Date.now())}</span>` : ""}
          <button class="btn btn-sm btn-primary" data-act="submit">Submit</button></div>
        <nav class="palette glass" aria-label="Questions">${S.items.map((x, k) =>
          `<button type="button" data-act="goto" data-k="${k}" class="${hasAnswer(x) ? "answered" : ""} ${k === S.i ? "current" : ""} ${x.flag ? "flagged" : ""}" aria-label="Question ${k + 1}${x.flag ? ", flagged" : ""}">${k + 1}</button>`).join("")}</nav>
        <article class="qcard glass">
          <div class="qmeta"><span class="tag mono">${contest ? "Problem" : "Question"} ${S.i + 1}</span>${contest ? `<span>7.5 points</span>` : `<span class="tag mono">§${q.sub}</span><span>${esc(LEAF[q.sub].title)}</span>`}
            <span style="flex:1"></span>${contest ? "" : `<span class="tag"><i class="dot d${q.diff}"></i>${DIFF[q.diff]}</span>`}<span class="tag">${TYPE[q.type]}</span></div>
          <div class="qtext">${q.q}</div>
          ${answerHTML(q, it, { locked: false, reveal: false })}
          ${it.hint ? hintHTML(q) : ""}
          <div class="qactions">
            <button class="btn" data-act="prev" ${S.i === 0 ? "disabled" : ""}>${I.left}Previous</button>
            ${contest ? "" : `<button class="btn btn-ghost" data-act="hint" ${it.hint ? "disabled" : ""}>Hint</button>`}
            <button class="btn btn-ghost" data-act="flag">${I.flag}${it.flag ? "Unflag" : "Flag"}</button>
            ${hasAnswer(it) ? `<button class="btn btn-ghost" data-act="clear">Clear</button>` : ""}
            <span class="spacer"></span>
            <button class="btn btn-primary" data-act="${last ? "submit" : "next"}">${last ? "Submit" : "Next"}${last ? "" : I.right}</button>
          </div>
        </article>
      </div>`;
  }

  let timerId = null;
  function startTimer() {
    stopTimer();
    const tick = () => {
      if (!S || S.finished || !S.deadline) return stopTimer();
      const rem = S.deadline - Date.now();
      if (rem <= 0) {
        stopTimer();
        toast("Time is up. Your answers have been submitted.");
        submitTest(true);
        return;
      }
      const el = document.getElementById("timer");
      if (el) {
        el.textContent = fmtClock(rem);
        el.classList.toggle("low", rem < 5 * 60e3);
      }
    };
    tick();
    timerId = setInterval(tick, 1000);
  }
  function stopTimer() {
    if (timerId) clearInterval(timerId);
    timerId = null;
  }

  async function submitTest(force) {
    if (!S || S.finished) return;
    if (!force) {
      const blank = S.items.filter((it) => !hasAnswer(it)).length;
      const flagged = S.items.filter((it) => it.flag).length;
      const parts = [];
      if (blank) parts.push(`${plural(blank, "question")} unanswered${S.mode === "contest" ? " (1.5 points each)" : ""}`);
      if (flagged) parts.push(`${flagged} flagged`);
      const ok = await confirmModal({
        title: S.mode === "contest" ? "Submit your paper?" : "Submit your answers?",
        body: parts.length ? `You have ${parts.join(" and ")}.` : "All questions are answered.",
        ok: "Submit",
        cancel: "Keep working",
      });
      if (!ok || !S || S.finished) return;
    }
    for (const it of S.items) {
      const q = BY_ID.get(it.id);
      it.ok = grade(q, it);
      it.done = true;
      if (it.ok !== null) record(q.id, it.ok, it.hint);
    }
    finishSession();
  }

  // ------------------------------------------------------------ results
  VIEWS.results = () => {
    const items = S.items;
    const n = items.length;
    const right = items.filter((it) => it.ok === true).length;
    const wrong = items.filter((it) => it.ok === false).length;
    const blank = n - right - wrong;
    const hints = items.filter((it) => it.hint).length;
    const contest = S.mode === "contest";
    const score = right * 7.5 + blank * 1.5;
    const max = n * 7.5;
    const frac = contest ? score / max : right / n;
    const C = 2 * Math.PI * 56;
    const missed = items.filter((it) => it.ok !== true).length;

    const agg = {};
    for (const it of items) {
      const q = BY_ID.get(it.id);
      const a = (agg[q.sub] = agg[q.sub] || { r: 0, t: 0 });
      a.t++;
      if (it.ok) a.r++;
    }
    const brows = Object.keys(agg).sort((a, b) => LEAF_IDX[a] - LEAF_IDX[b]).map((id) => {
      const a = agg[id];
      const f = a.r / a.t;
      const col = f >= 0.75 ? "var(--ok)" : f >= 0.4 ? "var(--warn)" : "var(--bad)";
      return `<div class="brow"><span class="bl"><span class="tnum">${id}</span>${esc(LEAF[id].title)}</span>
        <span class="bb"><i style="width:${Math.max(4, f * 100)}%;background:${col}"></i></span><span class="bv">${a.r}/${a.t}</span></div>`;
    }).join("");

    const list = items.map((it, k) => {
      const q = BY_ID.get(it.id);
      const s = it.ok === true ? "ok" : it.ok === false ? "bad" : "skip";
      const icon = it.ok === true ? I.check : it.ok === false ? I.x : I.dash;
      return `<details class="ritem" data-k="${k}" data-st="${s}"><summary><span class="rn">${k + 1}</span><span class="rs ${s}">${icon}</span>
        <span class="rt">${stemPreview(q)}</span><span class="rsec">§${q.sub}</span></summary><div class="rbody"></div></details>`;
    }).join("");

    const headline = contest ? `${score} / ${max} points` : `${right} of ${n} correct`;
    app.innerHTML = `
      <div class="page-head${A()}"><div><div class="eyebrow">${MODE[S.mode]} · results</div><h1>${headline}</h1>
        <p>${esc(S.title)} · ${fmtWhen(S.finished)}</p></div>
        <div style="display:flex;gap:10px;flex-wrap:wrap">
          ${missed ? `<button class="btn" data-act="retry">${I.retry}Retry ${missed} missed</button>` : ""}
          <a class="btn btn-primary" href="#/${S.mode}">New session</a></div></div>
      <section class="score-card glass${A()}">
        <div class="ring"><svg viewBox="0 0 132 132"><circle class="bgc" cx="66" cy="66" r="56"/>
          <circle class="fgc" cx="66" cy="66" r="56" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - frac)}" style="stroke:${frac >= 0.75 ? "var(--ok)" : frac >= 0.45 ? "var(--accent)" : "var(--warn)"}"/></svg>
          <div class="lbl"><div><b class="num">${Math.round(frac * 100)}%</b><span>${contest ? "of 150" : "accuracy"}</span></div></div></div>
        <div class="score-meta">
          <h2>${contest ? `${right} correct · ${blank} blank · ${wrong} incorrect` : `${right} correct, ${wrong} incorrect${blank ? `, ${blank} skipped` : ""}`}</h2>
          <div class="stat-row">
            ${contest ? `<span>Points <b class="num">${right * 7.5} + ${blank * 1.5}</b></span>` : `<span>Hints used <b class="num">${hints}</b></span>`}
            <span>Time <b class="num">${fmtDur(S.finished - S.started)}</b></span>
            <span>Mistake list <b class="num">${mistakeCount()}</b></span>
          </div>
          <div class="muted small">${contest ? "Scoring: correct 7.5, blank 1.5, incorrect 0." : "Answers are saved to your progress. Missed questions go to your mistake list."}</div>
        </div>
      </section>
      <section class="card glass${A()}" style="margin-top:20px"><div class="card-head"><h2>By subsection</h2></div><div class="breakdown">${brows}</div></section>
      <section class="card glass${A()}" style="margin-top:20px">
        <div class="card-head"><h2>Review answers</h2>
          <div class="seg"><button data-act="rfilter" data-val="all" aria-pressed="true">All</button><button data-act="rfilter" data-val="miss" aria-pressed="false">Missed only</button></div></div>
        <div class="rlist">${list}</div>
      </section>`;
  };
  function fillReview(det) {
    const it = S.items[+det.dataset.k];
    const q = BY_ID.get(it.id);
    const body = det.querySelector(".rbody");
    body.innerHTML = `${metaHTML(q)}<div class="qtext">${q.q}</div>${answerHTML(q, it, { locked: true, reveal: true })}
      ${it.hint ? hintHTML(q) : ""}${verdictHTML(q, it)}${solHTML(q)}`;
    typeset(body);
  }

  // ------------------------------------------------------------ learn
  const LEARN = window.AIO_LEARN || {};
  const EX = {};
  for (const [n, d] of Object.entries(LEARN)) d.ex.forEach((e, i) => (EX[e.id] = Object.assign(e, { ch: +n, idx: i })));
  const KEY_L = "aio-learn-v1";
  let L = readJSON(KEY_L, null);
  if (!L || typeof L !== "object" || typeof L.done !== "object" || !L.done) L = { done: {}, at: {} };
  if (!L.at || typeof L.at !== "object") L.at = {};
  for (const id of Object.keys(L.at)) if (!EX[id] || !Array.isArray(L.at[id].log)) delete L.at[id];
  const saveL = () => { writeJSON(KEY_L, L); if (syncDirty) syncDirty("learn"); };
  const learnParts = () => location.hash.replace(/^#\/?/, "").split(/[/?]/).slice(1);
  const exState = (id) => L.at[id] || (L.at[id] = { open: 0, log: [], miss: {}, cur: null });
  function learnChStats(n) {
    const exs = LEARN[n] ? LEARN[n].ex : [];
    return { n: exs.length, done: exs.filter((e) => L.done[e.id]).length };
  }
  let walkId = null;

  VIEWS.learn = () => {
    const [a, b] = learnParts();
    walkId = null;
    codeId = null;
    readSec = null;
    if (a === "ex" && EX[b]) return walkView(EX[b]);
    if (a === "code" && CX[b]) return codeView(CX[b]);
    if (a === "read" && READ_SEC[b]) return readView(b);
    if (a && LEARN[a]) return learnChapterView(+a, ["ref", "code", "ex"].includes(b) ? b : LEARN[a].read ? "read" : "ex");
    learnIndexView();
  };

  function learnIndexView() {
    const cards = CH_NUMS.map((n) => {
      const st = learnChStats(n);
      if (!LEARN[n]) {
        return `<div class="lch glass is-empty"><div class="lch-n">Chapter ${n}</div><div class="lch-t">${esc(CH[n].title)}</div>
          <div class="lch-m"><span class="muted small">Not written yet</span></div></div>`;
      }
      const rd = readStats(n);
      return `<a class="lch glass" href="#/learn/${n}"><div class="lch-n">Chapter ${n}${rd.n ? `<span class="lch-read">${rd.done ? `${rd.done}/${rd.n} read` : "Full text"}</span>` : ""}</div><div class="lch-t">${esc(CH[n].title)}</div>
        <div class="lch-m"><span class="muted small">${st.done ? `${st.done} of ${st.n} done` : plural(st.n, "example")}${codeStats(n).n ? ` · ${codeStats(n).done ? `${codeStats(n).done}/${codeStats(n).n} coded` : plural(codeStats(n).n, "exercise")}` : ""}</span>
        <span class="mbar" title="${st.done} of ${st.n} done"><i style="width:${pct(st.done, st.n)}%"></i></span></div></a>`;
    }).join("");
    app.innerHTML = `
      <div class="page-head${A()}"><div><div class="eyebrow">Learn</div><h1>The book, chapter by chapter</h1>
        <p>Read the chapters with code you can run and figures you can move, then work through step-by-step examples, coding exercises and a one-page reference sheet.</p></div></div>
      <div class="lgrid${A()}">${cards}</div>`;
  }

  function exRow(e) {
    const st = L.at[e.id];
    const done = !!L.done[e.id];
    const going = !done && st && st.log.length > 0;
    const icon = done ? `<span class="rs ok">${I.check}</span>` : going ? `<span class="rs part"><i></i></span>` : `<span class="rs skip"></span>`;
    const meta = done ? "Done" : going ? `Step ${Math.min(st.open + 1, e.steps.length)} of ${e.steps.length}` : plural(e.steps.length, "step");
    return `<a class="exrow" href="#/learn/ex/${e.id}">${icon}<span class="ext">${esc(e.title)}</span><span class="exm">${meta}</span><span class="exc">${I.chev}</span></a>`;
  }

  function learnChapterView(n, tab) {
    const d = LEARN[n];
    const st = learnChStats(n);
    let body;
    if (tab === "read") {
      body = readTocHTML(n);
    } else if (tab === "code") {
      body = codeListHTML(n);
    } else if (tab === "ref") {
      body = d.ref.length
        ? d.ref.map((r) => `<section class="card glass refsec${A()}"><h2><span class="tnum">${r.sec}</span>${esc(r.title)}</h2><div class="prose">${r.html}</div></section>`).join("")
        : `<section class="card glass"><div class="empty"><h3>No reference sheet yet</h3></div></section>`;
    } else {
      const groups = [];
      for (const e of d.ex) {
        let g = groups[groups.length - 1];
        if (!g || g.sec !== e.sec) groups.push((g = { sec: e.sec, list: [] }));
        g.list.push(e);
      }
      body = `<section class="card glass${A()}">${groups.map((g) => `<div class="exgroup">
          <div class="exsec"><span><span class="tnum">${g.sec}</span>${esc(SEC[g.sec].title)}</span>
            ${SEC[g.sec].leaves.some((l) => (QBY_LEAF[l] || []).length) ? `<button class="btn btn-sm btn-ghost" data-act="learn-practice" data-scope="sec:${g.sec}">Practice ${g.sec}</button>` : ""}</div>
          ${g.list.map(exRow).join("")}</div>`).join("")}</section>`;
    }
    const nq = scopeStats(CH[n].leaves).total;
    app.innerHTML = `<div class="learn-page">
      <div class="page-head${A()}"><div><div class="eyebrow"><a class="crumb" href="#/learn">Learn</a> · Chapter ${n}</div><h1>${esc(CH[n].title)}</h1>
        <p>${d.read ? `${plural(d.read.length, "section")} to read, ` : ""}${plural(st.n, "worked example")}${st.done ? ` (${st.done} done)` : ""}, ${nq} practice questions.</p></div>
        <div class="seg">${d.read ? `<a href="#/learn/${n}" ${tab === "read" ? 'aria-current="page"' : ""}>Read</a>` : ""}<a href="#/learn/${n}${d.read ? "/ex" : ""}" ${tab === "ex" ? 'aria-current="page"' : ""}>Examples</a>${(CODE[n] || []).length ? `<a href="#/learn/${n}/code" ${tab === "code" ? 'aria-current="page"' : ""}>Code</a>` : ""}<a href="#/learn/${n}/ref" ${tab === "ref" ? 'aria-current="page"' : ""}>Reference</a></div>
      </div>
      <div class="learn-col">${body}
        <div class="learn-foot"><button class="btn" data-act="learn-practice" data-scope="ch:${n}">Practice Chapter ${n}</button></div>
      </div></div>`;
  }

  function parseNum(s) {
    const t = String(s).trim().replace(/−/g, "-").replace(/,/g, "");
    if (!t) return NaN;
    const fr = t.match(/^(-?\d+(?:\.\d+)?)\s*\/\s*(-?\d+(?:\.\d+)?)$/);
    if (fr) return parseFloat(fr[1]) / parseFloat(fr[2]);
    return /^-?(\d+\.?\d*|\.\d+)(e-?\d+)?$/i.test(t) ? parseFloat(t) : NaN;
  }
  const numOk = (s, v) => { const x = parseNum(s.cur); return Number.isFinite(x) && Math.abs(x - v.ans) <= v.tol + 1e-9; };
  const fmtNum = (v) => (v.dp ? v.ans.toFixed(v.dp) : String(v.ans));

  function stepInput(e, k, st) {
    const v = e.steps[k];
    const done = !!st.log[k];
    const wrong = !done && st.miss[k] && st.miss[k].last;
    if (v.kind === "num") {
      const val = done ? st.log[k].a || "" : st.cur || "";
      const cls = done ? (st.log[k].r === "ok" ? "is-right" : "") : wrong ? "is-wrong" : "";
      const note = done ? (st.log[k].r === "ok" ? "Correct" : `Answer: <b class="mono">${fmtNum(v)}</b>`) : v.dp ? `Number, ${v.dp} decimal place${v.dp > 1 ? "s" : ""}` : "Number";
      return `<div class="fill lfill"><input type="text" inputmode="decimal" autocomplete="off" placeholder="${v.dp ? "0." + "0".repeat(v.dp) : "0"}" aria-label="Your answer"
        data-lnum value="${esc(val)}" class="${cls}" ${done ? "disabled" : ""}><span class="note">${note}</span></div>`;
    }
    if (v.kind === "pick") {
      const picked = done ? st.log[k].a : st.cur;
      const tried = (st.miss[k] && st.miss[k].tried) || [];
      return `<div class="choices">${v.choices.map((c, i) => {
        let cls = "", mark = "";
        if (done) {
          if (i === v.correct) { cls = "is-right"; mark = st.log[k].r === "ok" ? "Your answer" : "Answer"; }
          else if (tried.includes(i)) cls = "is-tried";
        } else if (tried.includes(i)) { cls = "is-wrong"; mark = "Not this"; }
        return `<button type="button" class="choice ${cls}" data-act="lpick" data-i="${i}" aria-pressed="${!done && picked === i}" ${done || tried.includes(i) ? "disabled" : ""}>
          <span class="key">${LETTERS[i]}</span><span class="ctext">${c}</span>${mark ? `<span class="mark">${mark}</span>` : ""}</button>`;
      }).join("")}</div>`;
    }
    return "";
  }

  function stepHTML(e, k, st) {
    const v = e.steps[k];
    const done = !!st.log[k];
    const cur = !done && k === st.open;
    const n = e.steps.length;
    let actions = "";
    if (cur) {
      const wrong = st.miss[k] && st.miss[k].last;
      const can = v.kind === "think" || (v.kind === "num" ? !!(st.cur && st.cur.trim()) : st.cur != null);
      actions = `${wrong ? `<div class="lmsg">Not quite. Try again, or show the step.</div>` : ""}
        <div class="qactions">
          ${v.kind === "think" ? "" : `<button class="btn btn-ghost" data-act="lreveal">Show step</button>`}
          <span class="spacer"></span>
          ${v.kind === "think"
            ? `<button class="btn btn-primary" data-act="lreveal">Show step<span class="kbd" style="color:inherit;opacity:.7">↵</span></button>`
            : `<button class="btn btn-primary" data-act="lcheck" ${can ? "" : "disabled"}>Check<span class="kbd" style="color:inherit;opacity:.7">↵</span></button>`}
        </div>`;
    } else if (done && k === st.open && k < n - 1) {
      actions = `<div class="qactions"><span class="spacer"></span><button class="btn btn-primary" data-act="lnext">Next step<span class="kbd" style="color:inherit;opacity:.7">↵</span></button></div>`;
    }
    const r = done ? st.log[k].r : "";
    const badge = !done ? "" : r === "ok" ? `<span class="sbadge ok">${I.check}${st.miss[k] && st.miss[k].n ? "After a retry" : "Correct"}</span>` : r === "think" ? "" : `<span class="sbadge skip">Shown</span>`;
    return `<article class="lstep glass${cur ? " is-cur" : ""}${done ? " is-done" : ""}${A()}" id="lstep-${k}">
      <div class="lstep-head"><span class="lstep-n">Step ${k + 1}<span class="muted"> of ${n}</span></span>${badge}</div>
      <div class="qtext">${v.q}</div>
      ${stepInput(e, k, st)}
      ${done ? `<div class="panel lshow"><div class="prose">${v.show}</div></div>` : ""}
      ${actions}
    </article>`;
  }

  function walkView(e) {
    walkId = e.id;
    const st = exState(e.id);
    const n = e.steps.length;
    const finished = st.log.length === n && st.log.every(Boolean);
    const chEx = LEARN[e.ch].ex;
    const nextEx = chEx[e.idx + 1];
    const doneCount = st.log.filter(Boolean).length;
    let steps = "";
    for (let k = 0; k <= Math.min(st.open, n - 1); k++) steps += stepHTML(e, k, st);
    const hasQ = SEC[e.sec].leaves.some((l) => (QBY_LEAF[l] || []).length);
    const wrap = finished ? `<article class="lstep glass lwrap${A()}">
        <div class="lstep-head"><span class="lstep-n">Done</span></div>
        ${e.wrap ? `<div class="prose">${e.wrap}</div>` : `<p class="muted" style="margin:0">That is the whole example.</p>`}
        <div class="qactions wrap-actions">
          <button class="btn btn-ghost" data-act="lrestart">Start over</button><span class="spacer"></span>
          ${hasQ ? `<button class="btn" data-act="learn-practice" data-scope="sec:${e.sec}">Practice ${e.sec}</button>` : ""}
          ${nextEx ? `<a class="btn btn-primary" href="#/learn/ex/${nextEx.id}">Next example</a>` : `<a class="btn btn-primary" href="#/learn/${e.ch}/ex">Back to chapter</a>`}
        </div></article>` : "";
    app.innerHTML = `
      <div class="quiz learn">
        <div class="quiz-top"><a class="btn btn-sm btn-ghost back" href="#/learn/${e.ch}/ex">${I.left}Chapter ${e.ch}</a><span class="spacer"></span>
          <span class="muted small num">${doneCount} / ${n}</span>
          ${doneCount ? `<button class="btn btn-sm btn-ghost" data-act="lrestart">Restart</button>` : ""}</div>
        <div class="pbar"><i style="width:${pct(doneCount, n)}%"></i></div>
        <article class="qcard glass lintro${A()}">
          <div class="qmeta"><span class="tag mono">§${e.sec}</span><span>${esc(SEC[e.sec].title)}</span></div>
          <h2 class="ex-title">${esc(e.title)}</h2>
          <div class="qtext">${e.intro}</div>
        </article>
        ${steps}${wrap}
      </div>`;
  }

  function walkFocus(k) {
    const el = document.getElementById("lstep-" + k);
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.top > window.innerHeight * 0.6 || r.top < 70) window.scrollTo({ top: window.scrollY + r.top - 96, behavior: "smooth" });
    const inp = el.querySelector("input[data-lnum]:not(:disabled)");
    if (inp && matchMedia("(pointer: fine)").matches) inp.focus({ preventScroll: true });
  }
  function lcheck() {
    const e = EX[walkId];
    const st = exState(walkId);
    const k = st.open;
    const v = e.steps[k];
    if (!v || st.log[k]) return;
    if (v.kind === "think") return lreveal();
    if (st.cur == null || st.cur === "") return;
    const ok = v.kind === "num" ? numOk(st, v) : st.cur === v.correct;
    const m = st.miss[k] || (st.miss[k] = { n: 0, tried: [] });
    if (ok) {
      st.log[k] = { r: "ok", a: v.kind === "num" ? st.cur : st.cur };
      m.last = false;
      st.cur = null;
    } else {
      if (v.kind === "num" && !Number.isFinite(parseNum(st.cur))) return toast("Enter a number, like 2.5 or -3 or 7/4.");
      m.n++;
      m.last = true;
      if (v.kind === "pick") { m.tried.push(st.cur); st.cur = null; }
    }
    stepDone(e, st);
  }
  function lreveal() {
    const e = EX[walkId];
    const st = exState(walkId);
    const k = st.open;
    if (!e.steps[k] || st.log[k]) return;
    st.log[k] = { r: e.steps[k].kind === "think" ? "think" : "shown", a: e.steps[k].kind === "pick" ? e.steps[k].correct : st.cur };
    if (st.miss[k]) st.miss[k].last = false;
    st.cur = null;
    stepDone(e, st);
  }
  function stepDone(e, st) {
    const n = e.steps.length;
    if (st.log.length === n && st.log.every(Boolean) && !L.done[e.id]) L.done[e.id] = Date.now();
    saveL();
    render();
    const k = st.open;
    requestAnimationFrame(() => {
      if (st.log[k] && k === n - 1) {
        const w = app.querySelector(".lwrap");
        if (w) window.scrollTo({ top: window.scrollY + w.getBoundingClientRect().top - 96, behavior: "smooth" });
      } else walkFocus(k);
    });
  }
  function lnext() {
    const e = EX[walkId];
    const st = exState(walkId);
    if (!st.log[st.open] || st.open >= e.steps.length - 1) return;
    st.open++;
    st.cur = null;
    saveL();
    render();
    requestAnimationFrame(() => walkFocus(st.open));
  }

  // ------------------------------------------------------------ coding exercises
  const CODE = window.AIO_CODE || {};
  const CX = {};
  for (const [n, list] of Object.entries(CODE)) list.forEach((e, i) => (CX[e.id] = Object.assign(e, { ch: +n, idx: i })));
  const KEY_C = "aio-code-v1";
  let CP = readJSON(KEY_C, null);
  if (!CP || typeof CP !== "object" || typeof CP.code !== "object" || !CP.code) CP = { code: {}, done: {}, tried: {} };
  CP.done = CP.done || {};
  CP.tried = CP.tried || {};
  CP.ct = CP.ct || {}; // when each exercise's code last changed, so sync keeps the newest copy
  const saveC = () => { writeJSON(KEY_C, CP); if (syncDirty) syncDirty("code"); };
  const setCode = (id, code) => { CP.code[id] = code; CP.ct[id] = Date.now(); };
  const codeStats = (n) => { const l = CODE[n] || []; return { n: l.length, done: l.filter((e) => CP.done[e.id]).length }; };
  let codeId = null;
  const CS = {}; // per-exercise session state: { status, out, res, fatal, hint, sol, busy }
  const cs = (id) => CS[id] || (CS[id] = {});

  const PY_KW = new Set("False None True and as assert break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield".split(" "));
  const PY_BI = new Set("print len range list dict set tuple int float str bool type isinstance sum min max abs sorted enumerate zip map filter round super object repr any all reversed open iter next divmod pow".split(" "));
  const PY_TOK = /(#[^\n]*)|([rRbBfF]{0,2}(?:'''[\s\S]*?(?:'''|$)|"""[\s\S]*?(?:"""|$)|'(?:\\.|[^'\\\n])*'?|"(?:\\.|[^"\\\n])*"?))|(\b(?:0[xX][0-9a-fA-F]+|\d+\.?\d*(?:[eE][+-]?\d+)?j?|\.\d+(?:[eE][+-]?\d+)?)\b)|([A-Za-z_][A-Za-z0-9_]*)|([\s\S])/g;
  function hlPy(code) {
    let out = "";
    PY_TOK.lastIndex = 0;
    let m;
    while ((m = PY_TOK.exec(code))) {
      const t = esc(m[0]);
      if (m[1] !== undefined) out += `<span class="t-com">${t}</span>`;
      else if (m[2] !== undefined) out += `<span class="t-str">${t}</span>`;
      else if (m[3] !== undefined) out += `<span class="t-num">${t}</span>`;
      else if (m[4] !== undefined) {
        const w = m[4];
        if (PY_KW.has(w)) out += `<span class="t-kw">${t}</span>`;
        else if (PY_BI.has(w)) out += `<span class="t-bi">${t}</span>`;
        else if (w === "self") out += `<span class="t-self">${t}</span>`;
        else out += code[PY_TOK.lastIndex] === "(" ? `<span class="t-fn">${t}</span>` : t;
      } else out += t;
    }
    return out + "\n";
  }

  function codeRow(e) {
    const done = !!CP.done[e.id];
    const going = !done && (CP.tried[e.id] || (CP.code[e.id] && CP.code[e.id] !== e.starter));
    const icon = done ? `<span class="rs ok">${I.check}</span>` : going ? `<span class="rs part"><i></i></span>` : `<span class="rs skip"></span>`;
    const meta = done ? "Solved" : going ? "Started" : plural(e.tests.length, "test");
    return `<a class="exrow" href="#/learn/code/${e.id}">${icon}<span class="ext">${esc(e.title)}</span><span class="exm">${meta}</span><span class="exc">${I.chev}</span></a>`;
  }

  function codeListHTML(n) {
    const list = CODE[n] || [];
    if (!list.length) return `<section class="card glass"><div class="empty"><h3>No coding exercises for this chapter yet</h3></div></section>`;
    const groups = [];
    for (const e of list) {
      let g = groups[groups.length - 1];
      if (!g || g.sec !== e.sec) groups.push((g = { sec: e.sec, list: [] }));
      g.list.push(e);
    }
    return `<section class="card glass${A()}">
      <p class="muted small" style="margin:0 0 12px">Write Python in the browser and check it against tests. The first run downloads Python (about 10 MB), which takes a few seconds.</p>
      ${groups.map((g) => `<div class="exgroup"><div class="exsec"><span><span class="tnum">${g.sec}</span>${esc(SEC[g.sec].title)}</span></div>${g.list.map(codeRow).join("")}</div>`).join("")}
    </section>`;
  }

  function codeView(e) {
    codeId = e.id;
    const list = CODE[e.ch];
    const nextEx = list[e.idx + 1];
    const src = CP.code[e.id] != null ? CP.code[e.id] : e.starter;
    const pk = e.packages.length ? e.packages.map((p) => `<span class="tag mono">${esc(p)}</span>`).join("") : "";
    app.innerHTML = `
      <div class="quiz learn codeview">
        <div class="quiz-top"><a class="btn btn-sm btn-ghost back" href="#/learn/${e.ch}/code">${I.left}Chapter ${e.ch} · Code</a><span class="spacer"></span>
          <span class="muted small num">${e.idx + 1} / ${list.length}</span></div>
        <article class="qcard glass lintro${A()}">
          <div class="qmeta"><span class="tag mono">§${e.sec}</span><span>${esc(SEC[e.sec].title)}</span><span style="flex:1"></span>${pk}</div>
          <h2 class="ex-title">${esc(e.title)}</h2>
          <div class="qtext">${e.task}</div>
        </article>
        <article class="qcard glass codecard${A()}">
          <div class="ed-bar">
            <button class="btn btn-sm" data-act="crun">Run</button>
            <button class="btn btn-sm btn-primary" data-act="ccheck">Check<span class="kbd" style="color:inherit;opacity:.7">${/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl"}↵</span></button>
            <span class="spacer"></span>
            ${e.hint ? `<button class="btn btn-sm btn-ghost" data-act="chint">Hint</button>` : ""}
            <button class="btn btn-sm btn-ghost" data-act="csol">Solution</button>
            <button class="btn btn-sm btn-ghost" data-act="creset">Reset</button>
          </div>
          <div class="editor"><pre class="ed-hl" aria-hidden="true"><code>${hlPy(src)}</code></pre><textarea class="ed-ta" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" wrap="off" aria-label="Code editor">${esc(src)}</textarea></div>
          <div id="code-res"></div>
          <div id="code-extra"></div>
        </article>
        <div id="code-next">${nextEx ? "" : ""}</div>
      </div>`;
    const ta = app.querySelector(".ed-ta");
    sizeEditor(ta);
    renderCodeRes();
    renderCodeExtra();
  }

  function sizeEditor(ta) {
    ta.style.height = "auto";
    ta.style.height = ta.scrollHeight + "px";
  }
  function syncEditor(ta) {
    const pre = ta.previousElementSibling;
    pre.firstElementChild.innerHTML = hlPy(ta.value);
    sizeEditor(ta);
    pre.scrollLeft = ta.scrollLeft;
  }

  function renderCodeRes() {
    const box = document.getElementById("code-res");
    if (!box || !codeId) return;
    const e = CX[codeId];
    const s = cs(codeId);
    let h = "";
    if (s.status) h += `<div class="run-status${s.busy ? " busy" : ""}">${s.busy ? `<i class="spin"></i>` : ""}${esc(s.status)}</div>`;
    if (s.fatal) h += `<div class="panel run-err"><div class="panel-title">Could not run</div><pre class="run-out">${esc(s.fatal)}</pre></div>`;
    if (s.out && s.out.trim()) h += `<div class="panel"><div class="panel-title">Output</div><pre class="run-out">${esc(s.out.replace(/\n+$/, ""))}</pre></div>`;
    if (s.res && s.res.error) h += `<div class="panel run-err"><div class="panel-title">Error</div><pre class="run-out">${esc(s.res.error)}</pre></div>`;
    if (s.res && s.res.tests && s.res.tests.length) {
      const pass = s.res.tests.filter((t) => t[1]).length;
      const all = pass === s.res.tests.length;
      h += `<div class="verdict ${all ? "ok" : "bad"}"><span class="vicon">${all ? I.check : I.x}</span>${all ? "All tests passed" : `${pass} of ${s.res.tests.length} tests passed`}</div>
        <div class="tests">${s.res.tests.map((t) => `<div class="trow2 ${t[1] ? "ok" : "bad"}"><span class="ti">${t[1] ? I.check : I.x}</span><span class="tn">${esc(t[0])}</span>${t[1] ? "" : `<pre class="tm">${esc(t[2])}</pre>`}</div>`).join("")}</div>`;
      if (all) {
        const nextEx = CODE[e.ch][e.idx + 1];
        h += `<div class="qactions"><button class="btn btn-ghost" data-act="csol">${s.sol ? "Hide" : "Compare with"} the reference solution</button><span class="spacer"></span>
          ${nextEx ? `<a class="btn btn-primary" href="#/learn/code/${nextEx.id}">Next exercise</a>` : `<a class="btn btn-primary" href="#/learn/${e.ch}/code">Back to chapter</a>`}</div>`;
      }
    }
    box.innerHTML = h;
  }
  function renderCodeExtra() {
    const box = document.getElementById("code-extra");
    if (!box || !codeId) return;
    const e = CX[codeId];
    const s = cs(codeId);
    box.innerHTML = (s.hint && e.hint ? `<div class="panel hint"><div class="panel-title">Hint</div><div class="prose">${e.hint}</div></div>` : "")
      + (s.sol ? `<div class="panel"><div class="panel-title">Reference solution</div><div class="prose">${e.solution_html}</div>
          <div class="qactions" style="margin-top:10px"><button class="btn btn-sm btn-ghost" data-act="cuse">Copy into the editor</button></div></div>` : "");
    typeset(box);
  }

  // Python runs in a worker so a long or endless loop can be stopped.
  // Calls are queued: practice runs, contest runs and contest grading share one worker.
  let pyw = null, pyBooted = false, pyReq = 0, pyTimer = null, pyCur = null, pyGen = 0;
  const pyQueue = [];
  const PY_LIMIT = 15000;
  const PY_LOADING = "Loading Python (first run only, a few seconds)…";
  function pyCall(job, onStatus) {
    return new Promise((resolve) => {
      pyQueue.push({ job, onStatus: onStatus || (() => {}), resolve });
      pyPump();
    });
  }
  function pyPump() {
    if (pyCur || !pyQueue.length) return;
    pyCur = pyQueue.shift();
    if (!pyw) {
      pyw = new Worker("assets/py-worker.js");
      pyGen++;
      pyw.onmessage = onPy;
      pyw.onerror = (ev) => pyEnd({ fatal: "Python could not start: " + (ev.message || "network error. Check your connection and try again.") }, true);
    }
    if (pyCur.job.prep) pyCur.job = pyCur.job.prep();
    pyCur.id = ++pyReq;
    pyCur.t0 = performance.now();
    pyCur.onStatus(pyBooted ? "Running…" : PY_LOADING);
    pyw.postMessage(Object.assign({ id: pyCur.id }, pyCur.job));
  }
  function onPy(ev) {
    const m = ev.data;
    if (!pyCur || m.id !== pyCur.id) return;
    if (m.status === "boot") pyCur.onStatus(PY_LOADING);
    else if (m.status === "packages") pyCur.onStatus(`Loading ${m.detail}…`);
    else if (m.status === "running") {
      pyBooted = true;
      pyCur.t0 = performance.now();
      pyCur.onStatus("Running…");
      clearTimeout(pyTimer);
      const lim = pyCur.job.limit || PY_LIMIT;
      pyTimer = setTimeout(() => pyEnd({ timeout: lim }, true), lim);
    }
    if (m.done) pyEnd({ out: m.out, res: m.res || null, fatal: m.fatal || null, secs: (performance.now() - pyCur.t0) / 1000 });
  }
  function pyEnd(r, kill) {
    clearTimeout(pyTimer);
    if (kill) {
      if (pyw) pyw.terminate();
      pyw = null;
      pyBooted = false;
    }
    const c = pyCur;
    pyCur = null;
    if (c) c.resolve(r);
    pyPump();
  }
  const pyStopped = (ms) => `Stopped after ${Math.round((typeof ms === "number" ? ms : PY_LIMIT) / 1000)} seconds. Is there an endless loop? (Python reloads on the next run.)`;
  function pyRun(mode) {
    const e = CX[codeId];
    if (!e) return;
    const s = cs(e.id);
    if (s.busy) return;
    const ta = app.querySelector(".ed-ta");
    const code = ta ? ta.value : CP.code[e.id] || e.starter;
    if (CP.code[e.id] !== code) setCode(e.id, code);
    CP.tried[e.id] = Date.now();
    saveC();
    const id = e.id;
    const show = () => { if (codeId === id && current === "learn") renderCodeRes(); };
    Object.assign(s, { busy: true, out: "", res: null, fatal: null, status: pyBooted ? "Running…" : PY_LOADING, mode });
    show();
    pyCall({ code, tests: e.tests, packages: e.packages, mode }, (st) => { s.status = st; show(); }).then((r) => {
      if (r.timeout) Object.assign(s, { busy: false, status: "", res: { error: pyStopped(), tests: [] } });
      else Object.assign(s, { busy: false, out: r.out, res: r.res, fatal: r.fatal, status: r.fatal ? "" : `Finished in ${r.secs.toFixed(2)} s` });
      if (r.res && mode === "check" && !r.res.error && r.res.tests.length && r.res.tests.every((t) => t[1]) && !CP.done[id]) {
        CP.done[id] = Date.now();
        saveC();
        toast("All tests passed.");
      }
      show();
    });
  }

  function edInsert(ta, text) {
    ta.focus();
    if (!document.execCommand || !document.execCommand("insertText", false, text)) {
      ta.setRangeText(text, ta.selectionStart, ta.selectionEnd, "end");
    }
  }
  function edKey(ev) {
    const ta = ev.target;
    const v = ta.value;
    const a = ta.selectionStart, b = ta.selectionEnd;
    if (ta.classList.contains("cell-ta") && ev.key === "Enter" && (ev.metaKey || ev.ctrlKey || ev.shiftKey)) {
      ev.preventDefault();
      const k = +ta.dataset.k;
      runCell(k);
      if (ev.shiftKey && !ev.metaKey && !ev.ctrlKey) {
        const all = [...app.querySelectorAll(".cell-ta")];
        const nxt = all[all.indexOf(ta) + 1];
        if (nxt) { nxt.focus(); nxt.setSelectionRange(0, 0); nxt.closest(".cell").scrollIntoView({ block: "nearest", behavior: "smooth" }); }
      }
      return;
    }
    if ((ev.metaKey || ev.ctrlKey) && ev.key === "Enter") {
      ev.preventDefault();
      if (current === "coding") ctRun(ev.shiftKey ? "run" : "sample");
      else if (ta.classList.contains("prob-ta")) probRun(ta.dataset.part, ev.shiftKey ? "run" : "check");
      else pyRun(ev.shiftKey ? "run" : "check");
      return;
    }
    if (ev.key === "Tab") {
      ev.preventDefault();
      const ls = v.lastIndexOf("\n", a - 1) + 1;
      if (a === b && !ev.shiftKey) { edInsert(ta, "    "); return; }
      const le = v.indexOf("\n", b - (b > a && v[b - 1] === "\n" ? 1 : 0));
      const end = le < 0 ? v.length : le;
      const block = v.slice(ls, end);
      const lines = block.split("\n");
      const changed = ev.shiftKey ? lines.map((l) => l.replace(/^ {1,4}/, "")) : lines.map((l) => "    " + l);
      ta.setSelectionRange(ls, end);
      edInsert(ta, changed.join("\n"));
      ta.setSelectionRange(ls, ls + changed.join("\n").length);
      return;
    }
    if (ev.key === "Enter" && !ev.shiftKey && !ev.altKey) {
      ev.preventDefault();
      const ls = v.lastIndexOf("\n", a - 1) + 1;
      const line = v.slice(ls, a);
      let ind = line.match(/^ */)[0];
      if (/:\s*(#.*)?$/.test(line)) ind += "    ";
      edInsert(ta, "\n" + ind);
      return;
    }
    if (ev.key === "Backspace" && a === b && a > 0) {
      const ls = v.lastIndexOf("\n", a - 1) + 1;
      const before = v.slice(ls, a);
      if (before.length && /^ +$/.test(before) && before.length % 4 === 0) {
        ev.preventDefault();
        ta.setSelectionRange(a - 4, a);
        if (!document.execCommand || !document.execCommand("delete")) ta.setRangeText("", a - 4, a, "end");
      }
    }
  }
  let codeSaveTimer = null;
  app.addEventListener("input", (ev) => {
    const ta = ev.target;
    if (ta.matches && ta.matches(".md-ta")) { mdEdited(ta); return; }
    if (!ta.matches || !ta.matches(".ed-ta")) return;
    if (ta.classList.contains("cell-ta")) { syncEditor(ta); cellEdited(ta); return; }
    if (ta.classList.contains("prob-ta")) { syncEditor(ta); probEdited(ta); return; }
    if (current === "coding") {
      if (!CT || CT.submitted) return;
      syncEditor(ta);
      const tid = CT.ids[CT.i];
      clearTimeout(codeSaveTimer);
      codeSaveTimer = setTimeout(() => { CT.code[tid] = ta.value; saveCT(); }, 300);
      return;
    }
    if (!codeId) return;
    syncEditor(ta);
    clearTimeout(codeSaveTimer);
    const id = codeId;
    codeSaveTimer = setTimeout(() => { if (CP.code[id] !== ta.value) { setCode(id, ta.value); saveC(); } }, 400);
  });
  app.addEventListener("keydown", (ev) => { if (ev.target.matches && ev.target.matches(".ed-ta")) edKey(ev); });
  app.addEventListener("scroll", (ev) => {
    const ta = ev.target;
    if (ta.matches && ta.matches(".ed-ta")) ta.previousElementSibling.scrollLeft = ta.scrollLeft;
  }, true);


  // ------------------------------------------------------------ on-screen calculator (the real exam has one)
  const CALC_KEYS = [["7", "8", "9", "÷", "√("], ["4", "5", "6", "×", "^"], ["1", "2", "3", "−", "("], ["0", ".", "ans", "+", ")"],
    ["ln(", "log(", "exp(", "π", "e"], ["C", "⌫", "=", "", ""]];
  let calcAns = 0;
  function calcEval(src) {
    const s = src.replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-").replace(/√/g, "sqrt").replace(/π/g, "pi").replace(/\*\*/g, "^");
    const toks = s.match(/\d+\.?\d*(?:e[-+]?\d+)?|\.\d+(?:e[-+]?\d+)?|[a-z]+|[-+*/^()]|\S/gi) || [];
    let i = 0;
    const peek = () => toks[i], next = () => toks[i++];
    const FN = { sqrt: Math.sqrt, ln: Math.log, log: Math.log10, exp: Math.exp, sin: Math.sin, cos: Math.cos, tan: Math.tan, abs: Math.abs };
    const CONST = { pi: Math.PI, e: Math.E, ans: calcAns };
    function expr() { let v = term(); while (peek() === "+" || peek() === "-") v = next() === "+" ? v + term() : v - term(); return v; }
    function term() { let v = unary(); while (peek() === "*" || peek() === "/") v = next() === "*" ? v * unary() : v / unary(); return v; }
    function unary() { if (peek() === "-") { next(); return -unary(); } if (peek() === "+") { next(); return unary(); } return power(); }
    function power() { const b = primary(); if (peek() === "^") { next(); return Math.pow(b, unary()); } return b; }
    function primary() {
      const t = next();
      if (t === undefined) throw new Error("incomplete expression");
      if (/^[-+*/^)]$/.test(t)) throw new Error(`unexpected "${t}"`);
      if (t === "(") { const v = expr(); if (next() !== ")") throw new Error("missing )"); return v; }
      if (/^[\d.]/.test(t)) return parseFloat(t);
      const k = t.toLowerCase();
      if (k in CONST) return CONST[k];
      if (k in FN) { if (next() !== "(") throw new Error(`${k} needs (`); const v = expr(); if (next() !== ")") throw new Error("missing )"); return FN[k](v); }
      throw new Error(`unknown "${t}"`);
    }
    const v = expr();
    if (i < toks.length) throw new Error(`unexpected "${toks[i]}"`);
    return v;
  }
  const calcFmt = (v) => (Number.isFinite(v) ? String(Math.abs(v) >= 1e12 || (v !== 0 && Math.abs(v) < 1e-6) ? v.toExponential(8) : +v.toPrecision(12)) : String(v));
  function calcClose() {
    const el = document.getElementById("calc");
    if (el) el.remove();
    document.querySelectorAll('[data-act="calc"]').forEach((b) => b.setAttribute("aria-expanded", "false"));
  }
  function calcRun(el) {
    const inp = el.querySelector("input");
    const out = el.querySelector(".calc-out");
    if (!inp.value.trim()) return;
    try {
      const v = calcEval(inp.value);
      calcAns = v;
      out.innerHTML = `<span class="muted">${esc(inp.value)} =</span> <b>${esc(calcFmt(v))}</b>`;
      inp.value = calcFmt(v);
    } catch (e) {
      out.innerHTML = `<span class="bad">${esc(e.message)}</span>`;
    }
  }
  function calcToggle() {
    if (document.getElementById("calc")) { calcClose(); return; }
    const el = document.createElement("div");
    el.id = "calc";
    el.className = "calc glass";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-label", "Calculator");
    el.innerHTML = `<div class="calc-head"><b>Calculator</b><span class="spacer"></span><button type="button" class="btn btn-sm btn-ghost" data-calc="close" aria-label="Close calculator">${I.x}</button></div>
      <input type="text" inputmode="decimal" autocomplete="off" spellcheck="false" aria-label="Expression" placeholder="e.g. 0.04*0.81/(0.04*0.81+0.96*0.0025)">
      <div class="calc-out muted small">Enter to evaluate · ^ power · ans = last result</div>
      <div class="calc-keys">${CALC_KEYS.flat().map((k) => k ? `<button type="button" data-calc="${esc(k)}"${k === "=" ? ' class="eq"' : ""}>${esc(k.length > 1 ? k.replace("(", "") : k)}</button>` : "<span></span>").join("")}</div>`;
    document.body.appendChild(el);
    document.querySelectorAll('[data-act="calc"]').forEach((b) => b.setAttribute("aria-expanded", "true"));
    const inp = el.querySelector("input");
    // Drag by the title bar, so it never hides what you are reading.
    el.querySelector(".calc-head").addEventListener("pointerdown", (e) => {
      if (e.target.closest("button")) return;
      const r = el.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
      const move = (m) => {
        el.style.left = Math.max(0, Math.min(innerWidth - r.width, m.clientX - dx)) + "px";
        el.style.top = Math.max(0, Math.min(innerHeight - r.height, m.clientY - dy)) + "px";
        el.style.right = el.style.bottom = "auto";
      };
      const up = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); };
      addEventListener("pointermove", move);
      addEventListener("pointerup", up);
      e.preventDefault();
    });
    inp.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); calcRun(el); }
      else if (e.key === "Escape") calcClose();
      e.stopPropagation();
    });
    el.addEventListener("click", (e) => {
      const b = e.target.closest("[data-calc]");
      if (!b) return;
      const k = b.dataset.calc;
      if (k === "close") { calcClose(); return; }
      if (k === "=") calcRun(el);
      else if (k === "C") { inp.value = ""; el.querySelector(".calc-out").textContent = ""; }
      else if (k === "⌫") inp.value = inp.value.slice(0, -1);
      else inp.value += k;
      if (k !== "close") inp.focus();
    });
    inp.focus();
  }

  // ------------------------------------------------------------ coding round (Part 2 simulation)
  const CT_N = 5;
  const CT_MS = 75 * 60 * 1000;
  const KEY_CT = "aio-coding-v1";
  let CT = readJSON(KEY_CT, null);
  if (CT && (!Array.isArray(CT.ids) || !CT.ids.length || !CT.ids.every((id) => CX[id]))) CT = null;
  const saveCT = () => writeJSON(KEY_CT, CT);
  let ctTimerId = null, ctGrading = false;
  function codingPool() {
    return Object.values(CX).filter((e) => U.contestChs.includes(e.ch));
  }
  function pickCodingTasks() {
    const pool = codingPool();
    const w = (e) => (CP.done[e.id] ? 1 : 4);
    const pick = [];
    const take = (cands) => {
      const used = new Set(pick.map((e) => e.ch));
      const fresh = cands.filter((e) => !pick.includes(e) && !used.has(e.ch));
      const any = cands.filter((e) => !pick.includes(e));
      const got = weightedSample(fresh.length ? fresh : any, 1, w)[0];
      if (got) pick.push(got);
      return got;
    };
    if (U.contestRound === 2) {
      const adv = pool.filter((e) => ADV(e.ch));
      if (adv.length && adv.length < pool.length) for (let k = 0; k < 2; k++) take(adv);
    }
    while (pick.length < Math.min(CT_N, pool.length) && take(pool));
    return pick.sort((a, b) => a.ch - b.ch || a.idx - b.idx);
  }
  async function startCoding() {
    if (CT && !CT.finished) {
      const ok = await confirmModal({ title: "Replace the unfinished round?", body: "Your unfinished coding round will be discarded.", ok: "Replace", danger: true });
      if (!ok) return;
    }
    const tasks = pickCodingTasks();
    if (!tasks.length) return;
    const ok = await confirmModal({
      title: "Start the clock?",
      body: `You will have 75 minutes for ${plural(tasks.length, "coding task")}. Python loads in the background; the first run may take a few seconds.`,
      ok: "Start",
    });
    if (!ok) return;
    const all = U.contestChs.length === ROUND_CHS[U.contestRound].length;
    CT = {
      round: U.contestRound,
      title: `Round ${U.contestRound} · ` + (all ? "All chapters" : "Ch. " + U.contestChs.slice().sort((a, b) => a - b).join(", ")),
      ids: tasks.map((e) => e.id), code: {}, sample: {}, i: 0,
      started: Date.now(), deadline: Date.now() + CT_MS, submitted: 0, finished: 0, results: {},
    };
    for (const e of tasks) { CS["ct:" + e.id] = {}; }
    saveCT();
    // Warm up Python and the packages the tasks need while the student reads.
    const pk = [...new Set(tasks.flatMap((e) => e.packages))];
    pyCall({ code: "pass", tests: [], packages: pk, mode: "run" });
    location.hash = "#/coding";
  }
  function ctBanner() {
    if (!CT || CT.finished) return "";
    const left = CT.deadline - Date.now();
    return `<div class="banner glass${A()}"><div><b>Unfinished coding round</b>
      <span class="muted"> · ${esc(CT.title)} · ${left > 0 ? fmtClock(left) + " left" : "time is up"}</span></div>
      <div style="display:flex;gap:8px"><button class="btn btn-sm btn-ghost" data-act="ct-discard">Discard</button>
      <a class="btn btn-sm btn-primary" href="#/coding">${left > 0 && !CT.submitted ? "Resume" : "See results"}</a></div></div>`;
  }
  const ctCode = (id) => (CT.code[id] != null ? CT.code[id] : CX[id].starter);
  function ctTabs() {
    return CT.ids.map((id, k) => {
      const st = CT.sample[id];
      const dot = st === true ? `<i class="ctdot ok"></i>` : st === false ? `<i class="ctdot bad"></i>` : `<i class="ctdot"></i>`;
      return `<button type="button" data-act="ct-task" data-val="${k}" aria-pressed="${k === CT.i}" aria-label="Task ${k + 1}">${dot}<span class="ct-tl">Task </span>${k + 1}</button>`;
    }).join("");
  }
  VIEWS.coding = () => {
    stopCtTimer();
    if (!CT) { app.innerHTML = `<section class="card glass"><div class="empty"><h3>No coding round in progress</h3><p class="muted">Start one from the Contest tab.</p><a class="btn btn-primary" href="#/contest">Go to Contest</a></div></section>`; return; }
    if (!CT.finished && !CT.submitted && Date.now() >= CT.deadline) { CT.submitted = Date.now(); saveCT(); toast("Time is up. Your code has been submitted."); }
    if (CT.finished) return ctResults();
    if (CT.submitted) {
      const done = Object.keys(CT.results).length;
      app.innerHTML = `<div class="quiz codeview"><section class="card glass${A()}"><div class="empty"><div class="run-status busy"><i class="spin"></i>Grading task ${Math.min(done + 1, CT.ids.length)} of ${CT.ids.length}…</div>
        <p class="muted small">Every test runs on your final code. This takes a few seconds per task.</p></div></section></div>`;
      ctGrade();
      return;
    }
    const id = CT.ids[CT.i];
    const e = CX[id];
    const src = ctCode(id);
    const pk = e.packages.length ? e.packages.map((p) => `<span class="tag mono">${esc(p)}</span>`).join("") : "";
    app.innerHTML = `
      <div class="quiz learn codeview ctview">
        <div class="quiz-top"><span class="ct-title">Round ${CT.round} · Part 2</span><span class="spacer"></span>
          <button class="btn btn-sm btn-ghost" data-act="calc" aria-expanded="${!!document.getElementById("calc")}" aria-label="Calculator">${I.calc}<span class="calc-lbl">Calculator</span></button><span class="timer num" id="ct-timer">${fmtClock(CT.deadline - Date.now())}</span>
          <button class="btn btn-sm btn-primary" data-act="ct-submit">Submit</button></div>
        <div class="seg full ct-tabs" id="ct-tabs" role="group">${ctTabs()}</div>
        <article class="qcard glass lintro${A()}">
          <div class="qmeta"><span class="tag mono">Task ${CT.i + 1} of ${CT.ids.length}</span><span>${plural(e.tests.length - 1, "hidden test")}</span><span style="flex:1"></span>${pk}</div>
          <h2 class="ex-title">${esc(e.title)}</h2>
          <div class="qtext">${e.task}</div>
        </article>
        <article class="qcard glass codecard${A()}">
          <div class="ed-bar">
            <button class="btn btn-sm" data-act="ct-run">Run</button>
            <button class="btn btn-sm btn-primary" data-act="ct-sample">Run sample test<span class="kbd" style="color:inherit;opacity:.7">${/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl"}↵</span></button>
            <span class="spacer"></span>
            <button class="btn btn-sm btn-ghost" data-act="ct-reset">Reset</button>
          </div>
          <div class="editor"><pre class="ed-hl" aria-hidden="true"><code>${hlPy(src)}</code></pre><textarea class="ed-ta" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" wrap="off" aria-label="Code editor">${esc(src)}</textarea></div>
          <div id="code-res"></div>
        </article>
        <div class="qactions">
          ${CT.i > 0 ? `<button class="btn btn-ghost" data-act="ct-task" data-val="${CT.i - 1}">${I.left}Task ${CT.i}</button>` : ""}
          <span class="spacer"></span>
          ${CT.i < CT.ids.length - 1 ? `<button class="btn" data-act="ct-task" data-val="${CT.i + 1}">Task ${CT.i + 2}${I.right}</button>` : `<button class="btn btn-primary" data-act="ct-submit">Submit</button>`}
        </div>
      </div>`;
    sizeEditor(app.querySelector(".ed-ta"));
    renderCtRes();
    startCtTimer();
  };
  function startCtTimer() {
    stopCtTimer();
    const tick = () => {
      if (current !== "coding" || !CT || CT.submitted || CT.finished) return stopCtTimer();
      const rem = CT.deadline - Date.now();
      if (rem <= 0) {
        stopCtTimer();
        ctFlush();
        CT.submitted = Date.now();
        saveCT();
        toast("Time is up. Your code has been submitted.");
        render();
        return;
      }
      const el = document.getElementById("ct-timer");
      if (el) {
        el.textContent = fmtClock(rem);
        el.classList.toggle("low", rem < 5 * 60e3);
      }
    };
    tick();
    ctTimerId = setInterval(tick, 1000);
  }
  function stopCtTimer() {
    if (ctTimerId) clearInterval(ctTimerId);
    ctTimerId = null;
  }
  function ctFlush() {
    const ta = current === "coding" && app.querySelector(".ed-ta");
    if (ta && CT && !CT.submitted) { clearTimeout(codeSaveTimer); CT.code[CT.ids[CT.i]] = ta.value; saveCT(); }
  }
  function renderCtRes() {
    const box = document.getElementById("code-res");
    if (!box || !CT || current !== "coding") return;
    const s = cs("ct:" + CT.ids[CT.i]);
    let h = "";
    if (s.status) h += `<div class="run-status${s.busy ? " busy" : ""}">${s.busy ? `<i class="spin"></i>` : ""}${esc(s.status)}</div>`;
    if (s.fatal) h += `<div class="panel run-err"><div class="panel-title">Could not run</div><pre class="run-out">${esc(s.fatal)}</pre></div>`;
    if (s.out && s.out.trim()) h += `<div class="panel"><div class="panel-title">Output</div><pre class="run-out">${esc(s.out.replace(/\n+$/, ""))}</pre></div>`;
    if (s.res && s.res.error) h += `<div class="panel run-err"><div class="panel-title">Error</div><pre class="run-out">${esc(s.res.error)}</pre></div>`;
    if (s.res && s.res.tests && s.res.tests.length) {
      const t = s.res.tests[0];
      h += `<div class="verdict ${t[1] ? "ok" : "bad"}"><span class="vicon">${t[1] ? I.check : I.x}</span>Sample test ${t[1] ? "passed" : "failed"}</div>
        ${t[1] ? `<p class="muted small" style="margin:8px 0 0">The hidden tests run when you submit. Think about edge cases before moving on.</p>` : `<div class="tests"><div class="trow2 bad"><span class="ti">${I.x}</span><span class="tn">${esc(t[0])}</span><pre class="tm">${esc(t[2])}</pre></div></div>`}`;
    }
    box.innerHTML = h;
  }
  function ctRun(mode) {
    if (!CT || CT.submitted) return;
    const id = CT.ids[CT.i];
    const e = CX[id];
    const s = cs("ct:" + id);
    if (s.busy) return;
    ctFlush();
    const code = ctCode(id);
    const show = () => { if (current === "coding" && CT && CT.ids[CT.i] === id) renderCtRes(); };
    Object.assign(s, { busy: true, out: "", res: null, fatal: null, status: pyBooted ? "Running…" : PY_LOADING });
    show();
    const job = mode === "sample" ? { code, tests: [e.tests[0]], packages: e.packages, mode: "check" } : { code, tests: [], packages: e.packages, mode: "run" };
    pyCall(job, (st) => { s.status = st; show(); }).then((r) => {
      if (r.timeout) Object.assign(s, { busy: false, status: "", res: { error: pyStopped(), tests: [] } });
      else Object.assign(s, { busy: false, out: r.out, res: r.res, fatal: r.fatal, status: r.fatal ? "" : `Finished in ${r.secs.toFixed(2)} s` });
      if (mode === "sample" && CT && !CT.submitted) {
        CT.sample[id] = !!(r.res && !r.res.error && r.res.tests.length && r.res.tests[0][1]);
        saveCT();
        const tabs = document.getElementById("ct-tabs");
        if (tabs && current === "coding") tabs.innerHTML = ctTabs();
      }
      show();
    });
  }
  async function ctGrade() {
    if (ctGrading || !CT || CT.finished) return;
    ctGrading = true;
    const run = CT;
    for (const id of run.ids) {
      if (run.results[id]) continue;
      const e = CX[id];
      const r = await pyCall({ code: run.code[id] != null ? run.code[id] : e.starter, tests: e.tests, packages: e.packages, mode: "check" });
      const error = r.timeout ? pyStopped() : r.fatal ? r.fatal : r.res && r.res.error ? r.res.error : null;
      const got = (r.res && r.res.tests) || [];
      // Any test that did not report counts as failed.
      run.results[id] = { tests: e.tests.map((t, k) => got[k] || [t[0], false, error ? "not run" : "no result"]), error };
      if (CT !== run) { ctGrading = false; return; }
      saveCT();
      if (current === "coding") render();
    }
    ctGrading = false;
    if (CT !== run) return;
    let right = 0, n = 0, solved = 0;
    for (const id of run.ids) {
      const t = run.results[id].tests;
      const p = t.filter((x) => x[1]).length;
      right += p;
      n += t.length;
      if (p === t.length && !run.results[id].error) {
        solved++;
        if (!CP.done[id]) CP.done[id] = Date.now();
      }
      CP.tried[id] = CP.tried[id] || Date.now();
    }
    saveC();
    run.finished = Date.now();
    run.summary = { right, n, solved };
    saveCT();
    P.hist.push({ t: run.finished, mode: "coding", title: run.title, n, right, solved, tasks: run.ids.length, dur: run.submitted - run.started });
    if (P.hist.length > 200) P.hist = P.hist.slice(-200);
    saveP();
    if (current === "coding") render(true);
  }
  function ctResults() {
    const sm = CT.summary || { right: 0, n: 0, solved: 0 };
    const used = Math.min(CT.submitted || CT.finished, CT.deadline) - CT.started;
    const frac = sm.n ? sm.right / sm.n : 0;
    const cards = CT.ids.map((id, k) => {
      const e = CX[id];
      const r = CT.results[id] || { tests: [], error: null };
      const pass = r.tests.filter((t) => t[1]).length;
      const all = pass === r.tests.length && !r.error;
      return `<section class="card glass ctres${A()}">
        <div class="qmeta"><span class="tag mono">Task ${k + 1}</span><span class="tag mono">§${e.sec}</span><span>${esc(SEC[e.sec].title)}</span></div>
        <h2 class="ex-title">${esc(e.title)}</h2>
        <div class="verdict ${all ? "ok" : "bad"}"><span class="vicon">${all ? I.check : I.x}</span>${all ? "All tests passed" : `${pass} of ${r.tests.length} tests passed`}</div>
        ${r.error ? `<div class="panel run-err"><div class="panel-title">Error</div><pre class="run-out">${esc(r.error)}</pre></div>` : ""}
        <div class="tests">${r.tests.map((t) => `<div class="trow2 ${t[1] ? "ok" : "bad"}"><span class="ti">${t[1] ? I.check : I.x}</span><span class="tn">${esc(t[0])}</span>${t[1] ? "" : `<pre class="tm">${esc(t[2])}</pre>`}</div>`).join("")}</div>
        <details class="ctdet"><summary>Your code</summary><div class="prose"><pre><code>${hlPy(ctCode(id)).replace(/\n$/, "")}</code></pre></div></details>
        <details class="ctdet"><summary>Reference solution</summary><div class="prose">${e.solution_html}</div></details>
        <div class="qactions"><span class="spacer"></span><a class="btn btn-ghost" href="#/learn/code/${id}">Practise this exercise</a></div>
      </section>`;
    }).join("");
    app.innerHTML = `
      <div class="page-head${A()}"><div><div class="eyebrow">Contest · Part 2 results</div><h1>${sm.right} of ${sm.n} tests passed</h1>
        <p>${esc(CT.title)} · ${sm.solved} of ${CT.ids.length} tasks solved · ${fmtClock(Math.max(0, used))} used</p></div></div>
      <div class="ctsum glass card${A()}"><div class="hbar"><i class="m" style="width:${Math.round(frac * 100)}%"></i></div>
        <div class="qactions" style="margin-top:14px"><a class="btn btn-ghost" href="#/contest">Back to Contest</a><span class="spacer"></span><button class="btn btn-primary" data-act="ct-new">New coding round</button></div></div>
      ${cards}`;
  }

  // ------------------------------------------------------------ reading pages (the book, section by section)
  const READ = (window.AIO_READ = window.AIO_READ || {});
  const READ_SEC = {};
  for (const [n, d] of Object.entries(LEARN)) (d.read || []).forEach((s, i) => (READ_SEC[s.id] = Object.assign(s, { ch: +n, idx: i })));
  if (!L.read || typeof L.read !== "object") L.read = {};
  if (!L.qz || typeof L.qz !== "object") L.qz = {};
  const readLoading = {};
  function loadRead(n) {
    if (READ[n]) return Promise.resolve(READ[n]);
    if (!readLoading[n]) {
      readLoading[n] = new Promise((resolve, reject) => {
        const el = document.createElement("script");
        el.src = `data/read/ch${n}.js?v=${LEARN[n].readv || ""}`;
        el.onload = () => (READ[n] ? resolve(READ[n]) : reject(new Error("empty")));
        el.onerror = () => { delete readLoading[n]; el.remove(); reject(new Error("load")); };
        document.head.appendChild(el);
      });
    }
    return readLoading[n];
  }
  function whenRead(n) {
    const key = location.hash;
    loadRead(n).then(() => { if (location.hash === key) render(); }, () => {
      const box = document.getElementById("read-load");
      if (box) box.innerHTML = `Could not load the chapter text. Check your connection. <button class="btn btn-sm" data-act="read-retry" style="margin-left:8px">Try again</button>`;
    });
  }
  const readStats = (n) => { const t = (LEARN[n] && LEARN[n].read) || []; return { n: t.length, done: t.filter((s) => L.read[s.id]).length }; };

  function readTocHTML(n) {
    const d = LEARN[n];
    const data = READ[n];
    if (!data) whenRead(n);
    const st = readStats(n);
    const next = d.read.find((s) => !L.read[s.id]) || d.read[0];
    const rows = d.read.map((s) => `<a class="exrow rrow" href="#/learn/read/${s.id}">${L.read[s.id] ? `<span class="rs ok">${I.check}</span>` : `<span class="rs skip"></span>`}
        <span class="ext"><span class="tnum">${s.id}</span>${esc(s.title)}${s.subs.length ? `<span class="rsubs">${s.subs.map((x) => esc(x[1])).join(" · ")}</span>` : ""}</span>
        <span class="exm">${s.mins} min</span><span class="exc">${I.chev}</span></a>`).join("");
    const intro = data ? (data.intro ? `<section class="card glass rintro${A()}"><div class="prose read-prose">${data.intro}</div></section>` : "")
      : `<section class="card glass${A()}"><div class="muted small" id="read-load">Loading the chapter…</div></section>`;
    return `${intro}<section class="card glass${A()}"><div class="card-head"><h2>Sections</h2><span class="muted small">${st.done} of ${st.n} read</span></div>
      <div class="rtoc">${rows}</div>
      <div class="qactions"><span class="spacer"></span><a class="btn btn-primary" href="#/learn/read/${next.id}">${st.done === 0 ? "Start reading" : st.done === st.n ? "Read again" : "Continue reading"}</a></div></section>`;
  }

  let readSec = null;
  const RS = {}; // live state per section page: edited code, outputs, Python sessions
  const rsOf = (id) => RS[id] || (RS[id] = { code: {}, out: {}, ran: {}, cnt: {}, gen: {} });
  const secData = (id) => { const t = READ_SEC[id]; return t && READ[t.ch] ? READ[t.ch].secs[t.idx] : null; };

  function readView(id) {
    const t = READ_SEC[id];
    const n = t.ch;
    readSec = id;
    const toc = LEARN[n].read;
    const prev = toc[t.idx - 1], next = toc[t.idx + 1];
    const sec = secData(id);
    const side = `<aside class="rside"><nav class="rnav glass">${sideTOC(n, id)}</nav></aside>`;
    if (!sec) {
      app.innerHTML = `<div class="reader">${side}<article class="read-main"><section class="card glass read-card">
        <div class="eyebrow">Chapter ${n} · ${esc(CH[n].title)}</div><h1 class="read-h1"><span class="hn">${id}</span>${esc(t.title)}</h1>
        <div class="muted" id="read-load">Loading…</div></section></article></div>`;
      whenRead(n);
      return;
    }
    const body = sec.html
      .replace(/<div class="cell( mdc)?" data-k="(\d+)"><\/div>/g, (m, mdc, k) => cellHTML(id, sec, +k))
      .replace(/<div class="qz"( id="[^"]*")? data-q="(\d+)"><\/div>/g, (m, aid, k) => qzHTML(id, sec, +k, aid || ""));
    const hasCells = sec.cells.some((c) => c.t === "py" && !c.norun && !c.g && !c.fresh);
    const nextCh = LEARN[n + 1] && LEARN[n + 1].read ? `<a class="btn btn-primary" href="#/learn/${n + 1}">Chapter ${n + 1}${I.chev}</a>` : `<a class="btn btn-primary" href="#/learn/${n}/ex">Worked examples${I.chev}</a>`;
    app.innerHTML = `<div class="reader">${side}
      <article class="read-main">
        <div class="read-top"><a class="btn btn-sm btn-ghost back" href="#/learn/${n}">${I.left}Chapter ${n}</a><span class="spacer"></span>
          ${hasCells ? `<button class="btn btn-sm btn-ghost" data-act="read-runall" title="Restart Python and run every cell on this page, top to bottom">Restart and run all</button>` : ""}
          <span class="muted small num">${t.idx + 1} / ${toc.length}</span></div>
        <section class="card glass read-card${A()}">
          <div class="eyebrow">Chapter ${n} · ${esc(CH[n].title)}</div>
          <h1 class="read-h1"><span class="hn">${id}</span>${esc(t.title)}</h1>
          <div class="prose read-prose">${body}</div>
        </section>
        ${readMoreHTML(id, n)}
        <div class="read-end" id="read-end"></div>
        <nav class="read-pn">${prev ? `<a class="btn" href="#/learn/read/${prev.id}">${I.left}<span class="pn-t">${prev.id} ${esc(prev.title)}</span></a>` : `<a class="btn" href="#/learn/${n}">${I.left}Chapter ${n}</a>`}
          <span class="spacer"></span>${next ? `<a class="btn btn-primary" href="#/learn/read/${next.id}"><span class="pn-t">${next.id} ${esc(next.title)}</span>${I.chev}</a>` : nextCh}</nav>
      </article></div>`;
    app.querySelectorAll(".cell-ta, .md-ta").forEach(sizeEditor);
    if (window.AIO_W) app.querySelectorAll(".wdg").forEach((el) => { try { window.AIO_W.mount(el, { py: pyCall }); } catch (e) { el.textContent = "This figure could not be drawn."; } });
    watchEnd(id);
    const at = (location.hash.match(/[?&]at=([\w.-]+)/) || [])[1];
    if (at) setTimeout(() => scrollToAt(at), 0);
  }

  function sideTOC(n, id) {
    return `<a class="rnav-ch" href="#/learn/${n}"><span class="eyebrow">Chapter ${n}</span><span>${esc(CH[n].title)}</span></a>` + LEARN[n].read.map((s) => {
      const cur = s.id === id;
      return `<a class="rnav-s${cur ? " is-cur" : ""}${L.read[s.id] ? " is-read" : ""}" href="#/learn/read/${s.id}"><span class="tnum">${s.id}</span><span class="rnav-t">${esc(s.title)}</span></a>` +
        (cur && s.subs.length ? `<div class="rnav-subs">${s.subs.map((x) => `<a class="rnav-sub" data-act="read-at" data-at="s-${x[0]}" href="#/learn/read/${s.id}?at=s-${x[0]}">${esc(x[1])}</a>`).join("")}</div>` : "");
    }).join("");
  }

  function readMoreHTML(id, n) {
    const exs = LEARN[n].ex.filter((e) => e.sec === id);
    const cxs = (CODE[n] || []).filter((e) => e.sec === id);
    const scope = SEC[id] ? `sec:${id}` : `ch:${n}`;
    const nq = scopeStats(SEC[id] ? SEC[id].leaves : CH[n].leaves).total;
    if (!exs.length && !cxs.length && !nq) return "";
    return `<section class="card glass read-more${A()}"><div class="card-head"><h2>${SEC[id] ? `Practise ${id}` : `Practise Chapter ${n}`}</h2>
        ${nq ? `<button class="btn btn-sm" data-act="learn-practice" data-scope="${scope}">${plural(nq, "question")}</button>` : ""}</div>
      ${exs.length ? `<div class="exgroup"><div class="exsec"><span>Worked examples</span></div>${exs.map(exRow).join("")}</div>` : ""}
      ${cxs.length ? `<div class="exgroup"><div class="exsec"><span>Coding exercises</span></div>${cxs.map(codeRow).join("")}</div>` : ""}
    </section>`;
  }

  let readObs = null, readOpened = 0, readTimer = null;
  function watchEnd(sid) {
    if (readObs) readObs.disconnect();
    clearTimeout(readTimer);
    readOpened = Date.now();
    const end = document.getElementById("read-end");
    if (!end || L.read[sid] || !window.IntersectionObserver) return;
    readObs = new IntersectionObserver((ents) => {
      if (!ents.some((e) => e.isIntersecting)) return;
      const mark = () => {
        if (readSec !== sid || !inReader() || L.read[sid]) return;
        L.read[sid] = Date.now();
        saveL();
        const a = app.querySelector(".rnav-s.is-cur");
        if (a) a.classList.add("is-read");
      };
      clearTimeout(readTimer);
      const wait = 4000 - (Date.now() - readOpened);
      if (wait <= 0) mark(); else readTimer = setTimeout(mark, wait);
    });
    readObs.observe(end);
  }
  function scrollToAt(at) {
    const el = document.getElementById(at);
    if (!el) return;
    el.scrollIntoView({ block: "start", behavior: "smooth" });
    el.classList.remove("flash");
    void el.offsetWidth;
    el.classList.add("flash");
  }
  let spyRaf = 0;
  window.addEventListener("scroll", () => {
    if (!inReader() || !readSec || spyRaf) return;
    spyRaf = requestAnimationFrame(() => {
      spyRaf = 0;
      let cur = null;
      for (const h of app.querySelectorAll(".read-prose h3[id]")) {
        if (h.getBoundingClientRect().top < 150) cur = h.id;
        else break;
      }
      app.querySelectorAll(".rnav-sub").forEach((a) => a.classList.toggle("is-cur", a.dataset.at === cur));
    });
  }, { passive: true });

  // ------------------------------------------------------------ course: a Theory track and an Implementation track
  // Units hold lessons in the reading-page format, loaded per unit from data/course/<unit>.js.
  const COURSE = DATA.course || { tracks: [] };
  const UNIT = {};
  COURSE.tracks.forEach((tr) => tr.units.forEach((u, i) => {
    UNIT[u.id] = Object.assign(u, { trackId: tr.id, trackTitle: tr.title, idx: i });
    u.lessons.forEach((l, j) => (READ_SEC[l.id] = Object.assign(l, { ch: u.id, idx: j, unit: u.id })));
  }));
  const inReader = () => current === "learn" || current === "course";
  const unitLoading = {};
  function loadUnit(id) {
    if (READ[id]) return Promise.resolve(READ[id]);
    if (!unitLoading[id]) {
      unitLoading[id] = new Promise((resolve, reject) => {
        const el = document.createElement("script");
        el.src = `data/course/${id}.js?v=${UNIT[id].v || ""}`;
        el.onload = () => (READ[id] ? resolve(READ[id]) : reject(new Error("empty")));
        el.onerror = () => { delete unitLoading[id]; el.remove(); reject(new Error("load")); };
        document.head.appendChild(el);
      });
    }
    return unitLoading[id];
  }
  function whenUnit(id) {
    const key = location.hash;
    loadUnit(id).then(() => { if (location.hash === key) render(); }, () => {
      const box = document.getElementById("read-load");
      if (box) box.innerHTML = `Could not load the lesson. Check your connection. <button class="btn btn-sm" data-act="read-retry" style="margin-left:8px">Try again</button>`;
    });
  }
  const unitStats = (u) => ({ n: u.lessons.length, done: u.lessons.filter((l) => L.read[l.id]).length });
  const trackOf = (u) => COURSE.tracks.find((t) => t.id === u.trackId);

  VIEWS.course = () => {
    const a = location.hash.replace(/^#\/?/, "").split(/[/?]/)[1];
    readSec = null;
    walkId = null;
    codeId = null;
    if (a && READ_SEC[a] && READ_SEC[a].unit) return lessonView(a);
    if (a && UNIT[a]) return unitView(UNIT[a]);
    courseIndexView();
  };

  function unitRow(u) {
    const st = unitStats(u);
    const icon = st.done === st.n ? `<span class="rs ok">${I.check}</span>` : st.done ? `<span class="rs part"><i></i></span>` : `<span class="rs skip"></span>`;
    const mins = u.lessons.reduce((s, l) => s + l.mins, 0);
    return `<a class="exrow rrow urow" href="#/course/${u.id}">${icon}<span class="ext"><span class="tnum">${u.id}</span>${esc(u.title)}
        <span class="rsubs">${u.lessons.map((l) => esc(l.title)).join(" · ")}</span></span>
      <span class="exm">${st.done ? `${st.done}/${st.n} · ` : ""}${mins} min</span><span class="exc">${I.chev}</span></a>`;
  }
  function courseIndexView() {
    const all = COURSE.tracks.flatMap((t) => t.units.flatMap((u) => u.lessons));
    const done = all.filter((l) => L.read[l.id]).length;
    const cards = COURSE.tracks.map((t) => {
      const ls = t.units.flatMap((u) => u.lessons);
      const next = ls.find((l) => !L.read[l.id]);
      const d = ls.filter((l) => L.read[l.id]).length;
      return `<section class="card glass ctrack${A()}"><div class="card-head"><h2>${esc(t.title)}</h2><span class="muted small">${d} of ${ls.length} lessons</span></div>
        <p class="muted ctrack-about">${esc(t.about)}</p>
        <div class="rtoc">${t.units.map(unitRow).join("")}</div>
        ${next ? `<div class="qactions"><span class="spacer"></span><a class="btn btn-primary" href="#/course/${next.id}">${d ? "Continue" : "Start"}: ${next.id} ${esc(next.title)}</a></div>` : ""}</section>`;
    }).join("");
    app.innerHTML = `<div class="page-head${A()}"><div><div class="eyebrow">Course</div><h1>Theory and implementation</h1>
        <p>A second path through the material, in short lessons. Theory explains how the methods work: the idea first, then the math you need, with derivations you can skip. Implementation starts from your first line of Python and ends with training networks in PyTorch. Each unit points to the sections of your printed book and to practice.</p></div>
        <div class="ph-stat"><div><b>${done}</b> / ${all.length} lessons</div></div></div>
      <div class="ctracks">${cards}</div>`;
  }

  function pracHTML(u) {
    if (!u.prac.length) return "";
    const row = (href, kind, title, extra = "") => `<a class="exrow" href="${href}"${extra}><span class="pr-k">${kind}</span><span class="ext">${esc(title)}</span><span class="exc">${I.chev}</span></a>`;
    const rows = u.prac.map((p) => {
      if (p.k === "sec") {
        const n = SEC[p.id] ? scopeStats(SEC[p.id].leaves).total : 0;
        return `<button class="exrow" data-act="learn-practice" data-scope="sec:${p.id}"><span class="pr-k">Questions</span><span class="ext">§${p.id} ${esc(p.t)}${n ? ` <span class="muted small">(${n})</span>` : ""}</span><span class="exc">${I.chev}</span></button>`;
      }
      if (p.k === "code") return row(`#/learn/code/${p.id}`, "Code", p.t);
      if (p.k === "prob") return row(`#/problems/${p.id}`, "Problem", p.t);
      if (p.k === "ex") return row(`#/learn/ex/${p.id}`, "Worked example", p.t);
      return row(`#/learn/read/${p.id}`, "Book", `§${p.id} ${p.t}`);
    }).join("");
    return `<section class="card glass${A()}"><div class="card-head"><h2>Practice</h2></div><div class="rtoc prac">${rows}</div></section>`;
  }
  function unitView(u) {
    const st = unitStats(u);
    const next = u.lessons.find((l) => !L.read[l.id]) || u.lessons[0];
    const rows = u.lessons.map((l) => `<a class="exrow rrow" href="#/course/${l.id}">${L.read[l.id] ? `<span class="rs ok">${I.check}</span>` : `<span class="rs skip"></span>`}
        <span class="ext"><span class="tnum">${l.id}</span>${esc(l.title)}${l.subs.length ? `<span class="rsubs">${l.subs.map((x) => esc(x[1])).join(" · ")}</span>` : ""}</span>
        <span class="exm">${l.mins} min</span><span class="exc">${I.chev}</span></a>`).join("");
    const book = u.book.length ? `<section class="card glass${A()}"><div class="card-head"><h2>In your book</h2><span class="muted small">printed edition</span></div>
      <div class="rtoc">${u.book.map(([id, title]) => {
        const href = READ_SEC[id] && !READ_SEC[id].unit ? `#/learn/read/${id}` : `#/learn/${id.split(".")[0]}`;
        return `<a class="exrow" href="${href}"><span class="pr-k">${id.includes(".") ? "§" + id : "Chapter " + id}</span><span class="ext">${esc(title)}</span><span class="exc">${I.chev}</span></a>`;
      }).join("")}</div></section>` : "";
    const tr = trackOf(u);
    const nu = tr.units[u.idx + 1];
    app.innerHTML = `<div class="page-head${A()}"><div><a class="btn btn-sm btn-ghost back" href="#/course">${I.left}Course</a>
        <div class="eyebrow" style="margin-top:12px">${esc(u.trackTitle)} · Unit ${u.id}</div><h1>${esc(u.title)}</h1>
        ${u.blurb ? `<div class="prose unit-blurb">${u.blurb}</div>` : ""}</div>
        <div class="ph-stat"><div><b>${st.done}</b> / ${st.n} lessons</div></div></div>
      <section class="card glass${A()}"><div class="card-head"><h2>Lessons</h2></div><div class="rtoc">${rows}</div>
        <div class="qactions">${nu ? `<a class="btn btn-ghost" href="#/course/${nu.id}">Next unit: ${nu.id}</a>` : ""}<span class="spacer"></span><a class="btn btn-primary" href="#/course/${next.id}">${st.done === 0 ? "Start" : st.done === st.n ? "Read again" : "Continue"}</a></div></section>
      ${book}${pracHTML(u)}`;
  }

  function unitTOC(u, id) {
    return `<a class="rnav-ch" href="#/course/${u.id}"><span class="eyebrow">${esc(u.trackTitle)} · ${u.id}</span><span>${esc(u.title)}</span></a>` + u.lessons.map((s) => {
      const cur = s.id === id;
      return `<a class="rnav-s${cur ? " is-cur" : ""}${L.read[s.id] ? " is-read" : ""}" href="#/course/${s.id}"><span class="tnum">${s.id}</span><span class="rnav-t">${esc(s.title)}</span></a>` +
        (cur && s.subs.length ? `<div class="rnav-subs">${s.subs.map((x) => `<a class="rnav-sub" data-act="read-at" data-at="s-${x[0]}" href="#/course/${s.id}?at=s-${x[0]}">${esc(x[1])}</a>`).join("")}</div>` : "");
    }).join("");
  }
  function lessonView(id) {
    const t = READ_SEC[id];
    const u = UNIT[t.unit];
    readSec = id;
    const prev = u.lessons[t.idx - 1], next = u.lessons[t.idx + 1];
    const sec = secData(id);
    const side = `<aside class="rside"><nav class="rnav glass">${unitTOC(u, id)}</nav></aside>`;
    const eyebrow = `${esc(u.trackTitle)} · Unit ${u.id} · ${esc(u.title)}`;
    if (!sec) {
      app.innerHTML = `<div class="reader">${side}<article class="read-main"><section class="card glass read-card">
        <div class="eyebrow">${eyebrow}</div><h1 class="read-h1"><span class="hn">${id}</span>${esc(t.title)}</h1>
        <div class="muted" id="read-load">Loading…</div></section></article></div>`;
      whenUnit(u.id);
      return;
    }
    const body = sec.html
      .replace(/<div class="cell( mdc)?" data-k="(\d+)"><\/div>/g, (m, mdc, k) => cellHTML(id, sec, +k))
      .replace(/<div class="qz"( id="[^"]*")? data-q="(\d+)"><\/div>/g, (m, aid, k) => qzHTML(id, sec, +k, aid || ""));
    const hasCells = sec.cells.some((c) => c.t === "py" && !c.norun && !c.g && !c.fresh);
    const nu = trackOf(u).units[u.idx + 1];
    const fwd = next ? `<a class="btn btn-primary" href="#/course/${next.id}"><span class="pn-t">${next.id} ${esc(next.title)}</span>${I.chev}</a>`
      : nu ? `<a class="btn btn-primary" href="#/course/${nu.id}"><span class="pn-t">Unit ${nu.id}: ${esc(nu.title)}</span>${I.chev}</a>`
        : `<a class="btn btn-primary" href="#/course">Course${I.chev}</a>`;
    app.innerHTML = `<div class="reader">${side}
      <article class="read-main">
        <div class="read-top"><a class="btn btn-sm btn-ghost back" href="#/course/${u.id}">${I.left}Unit ${u.id}</a><span class="spacer"></span>
          ${hasCells ? `<button class="btn btn-sm btn-ghost" data-act="read-runall" title="Restart Python and run every cell on this page, top to bottom">Restart and run all</button>` : ""}
          <span class="muted small num">${t.idx + 1} / ${u.lessons.length}</span></div>
        <section class="card glass read-card${A()}">
          <div class="eyebrow">${eyebrow}</div>
          <h1 class="read-h1"><span class="hn">${id}</span>${esc(t.title)}</h1>
          <div class="prose read-prose">${body}</div>
        </section>
        ${next ? "" : pracHTML(u)}
        <div class="read-end" id="read-end"></div>
        <nav class="read-pn">${prev ? `<a class="btn" href="#/course/${prev.id}">${I.left}<span class="pn-t">${prev.id} ${esc(prev.title)}</span></a>` : `<a class="btn" href="#/course/${u.id}">${I.left}Unit ${u.id}</a>`}
          <span class="spacer"></span>${fwd}</nav>
      </article></div>`;
    app.querySelectorAll(".cell-ta, .md-ta").forEach(sizeEditor);
    if (window.AIO_W) app.querySelectorAll(".wdg").forEach((el) => { try { window.AIO_W.mount(el, { py: pyCall }); } catch (e) { el.textContent = "This figure could not be drawn."; } });
    watchEnd(id);
    const at = (location.hash.match(/[?&]at=([\w.-]+)/) || [])[1];
    if (at) setTimeout(() => scrollToAt(at), 0);
  }

  // ---- cells
  const codeOf = (rs, sec, k) => (rs.code[k] != null ? rs.code[k] : sec.cells[k].code);
  const resetBtn = (k, show) => `<button class="btn btn-sm btn-ghost cell-reset" data-act="cell-reset" data-k="${k}" title="Undo your edits"${show ? "" : " hidden"}>Reset</button>`;
  function cellOutHTML(rs, c, k) {
    const o = rs.out[k];
    if (o && o.busy) return `<div class="run-status busy"><span class="spin"></span>${esc(o.status || "Running…")}</div>`;
    const imgs = (list) => (list || []).map((b) => `<img class="cell-img" alt="Figure drawn by the cell" src="data:image/png;base64,${b}">`).join("");
    if (o) {
      if (o.err) return `${o.text ? `<pre class="run-out">${esc(o.text)}</pre>` : ""}${imgs(o.imgs)}<pre class="run-out cell-err">${esc(o.err)}</pre>`;
      if (!o.text && !(o.imgs || []).length) return `<div class="cell-none">No output.</div>`;
      return `${o.text ? `<pre class="run-out">${esc(o.text.replace(/\n$/, ""))}</pre>` : ""}${imgs(o.imgs)}`;
    }
    const pic = c.img ? `<img class="cell-img" alt="Figure drawn by the cell" loading="lazy" src="${esc(c.img)}">` : "";
    return c.out != null || pic ? `<div class="cell-book">${c.out != null ? `<pre class="run-out">${esc(c.out)}</pre>` : ""}${pic}</div>` : "";
  }
  const cellNum = (rs, k) => { const o = rs.out[k]; return o && o.busy ? "[*]" : o && o.n ? `[${o.n}]` : "[ ]"; };
  function cellHTML(sid, sec, k) {
    const c = sec.cells[k];
    const rs = rsOf(sid);
    const src = codeOf(rs, sec, k);
    const edited = src !== c.code;
    if (c.t === "md") {
      return `<div class="cell mdc" data-k="${k}"><div class="cell-bar"><span class="cell-lab">Markdown</span><span class="cell-hint">edit the source, see it render</span><span class="spacer"></span>${resetBtn(k, edited)}</div>
        <div class="mdc-grid"><textarea class="md-ta" data-k="${k}" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" aria-label="Markdown source">${esc(src)}</textarea><div class="mdc-out">${mdLite(src)}</div></div></div>`;
    }
    if (c.norun) {
      return `<div class="cell is-static" data-k="${k}"><div class="cell-bar"><span class="cell-lab">Python</span><span class="spacer"></span><span class="cell-hint">runs in Colab only</span></div>
        <pre class="code"><code>${hlPy(c.code)}</code></pre>${c.out != null ? `<div class="cell-out"><div class="cell-book"><pre class="run-out">${esc(c.out)}</pre></div></div>` : ""}</div>`;
    }
    return `<div class="cell" data-k="${k}"><div class="cell-bar"><span class="cell-n" id="cn-${k}">${cellNum(rs, k)}</span><span class="cell-lab">Python</span><span class="spacer"></span>${resetBtn(k, edited)}
        <button class="btn btn-sm cell-run" data-act="cell-run" data-k="${k}" title="Run (Ctrl+Enter)">Run</button></div>
      <div class="editor"><pre class="ed-hl" aria-hidden="true"><code>${hlPy(src)}</code></pre><textarea class="ed-ta cell-ta" data-k="${k}" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" wrap="off" aria-label="Python cell">${esc(src)}</textarea></div>
      <div class="cell-out" id="co-${k}">${cellOutHTML(rs, c, k)}</div></div>`;
  }
  function paintCell(sid, k) {
    if (readSec !== sid || !inReader()) return;
    const sec = secData(sid);
    const rs = rsOf(sid);
    const box = document.getElementById(`co-${k}`);
    if (box) box.innerHTML = cellOutHTML(rs, sec.cells[k], k);
    const num = document.getElementById(`cn-${k}`);
    if (num) num.textContent = cellNum(rs, k);
  }
  function runCell(k, opts = {}) {
    const sid = readSec;
    const sec = secData(sid);
    const c = sec && sec.cells[k];
    if (!c || c.t !== "py" || c.norun) return Promise.resolve();
    const rs = rsOf(sid);
    const ta = app.querySelector(`.cell-ta[data-k="${k}"]`);
    if (ta) rs.code[k] = ta.value;
    const g = c.fresh ? `f${k}` : c.g;
    if (rs.out[k] && rs.out[k].busy && !opts.force) return Promise.resolve();
    let ks = [];
    rs.out[k] = { busy: true, status: pyBooted ? "Running…" : PY_LOADING };
    paintCell(sid, k);
    const prep = () => {
      const fresh = rs.gen[g] !== pyGen || !!opts.reset || c.fresh;
      if (fresh) { rs.ran[g] = new Set(); rs.cnt[g] = 0; rs.gen[g] = pyGen; }
      const ran = rs.ran[g];
      ks = [];
      if (!c.g && !c.fresh) {
        for (let j = 0; j < k; j++) {
          const cj = sec.cells[j];
          if (cj.t === "py" && !cj.norun && !cj.g && !cj.fresh && !ran.has(j)) ks.push(j);
        }
      }
      ks.push(k);
      for (const j of ks) {
        ran.add(j);
        if (j !== k) { rs.out[j] = { busy: true, status: "Running…" }; paintCell(sid, j); }
      }
      const pk = [...new Set(ks.flatMap((j) => sec.cells[j].pk || []))];
      // reading pages train real models (ensembles, grid searches), and a run can include every earlier cell
      return { mode: "cells", cells: ks.map((j) => codeOf(rs, sec, j)), key: `${sid}#${g}`, reset: fresh, packages: pk, limit: Math.min(180000, 30000 + 15000 * ks.length) };
    };
    return pyCall({ prep }, (st) => { if (rs.out[k] && rs.out[k].busy) { rs.out[k].status = st; paintCell(sid, k); } }).then((r) => {
      const list = r.res && Array.isArray(r.res) ? r.res : [];
      ks.forEach((j, i) => {
        const x = list[i];
        if (x) {
          rs.cnt[g] = (rs.cnt[g] || 0) + 1;
          rs.out[j] = { text: x.out, err: x.err, imgs: x.imgs || [], n: rs.cnt[g] };
        } else {
          if (rs.ran[g]) rs.ran[g].delete(j);
          if (r.timeout) rs.out[j] = j === k ? { err: pyStopped(r.timeout) } : null;
          else if (r.fatal) rs.out[j] = j === k ? { err: r.fatal } : null;
          else rs.out[j] = j === k ? { err: "Not run: an earlier cell on this page raised an error. Fix it, then run again." } : null;
          if (!rs.out[j]) delete rs.out[j];
        }
        paintCell(sid, j);
      });
    });
  }
  function runAllCells() {
    const sid = readSec;
    const sec = secData(sid);
    if (!sec) return;
    const rs = rsOf(sid);
    app.querySelectorAll(".cell-ta").forEach((ta) => (rs.code[ta.dataset.k] = ta.value));
    let last = -1;
    sec.cells.forEach((c, j) => {
      if (c.t === "py" && !c.norun && !c.g && !c.fresh) { last = j; delete rs.out[j]; paintCell(sid, j); }
    });
    if (last >= 0) runCell(last, { reset: true, force: true });
  }
  function restartNotebook(g) {
    const sid = readSec;
    const sec = secData(sid);
    const rs = rsOf(sid);
    rs.gen[g] = -1;
    sec.cells.forEach((c, j) => { if (c.g === g) { delete rs.out[j]; paintCell(sid, j); } });
    toast("Session restarted: nothing in this notebook has run yet.");
  }
  function cellEdited(ta) {
    const sid = readSec;
    const sec = secData(sid);
    if (!sec) return;
    const k = +ta.dataset.k;
    rsOf(sid).code[k] = ta.value;
    const btn = ta.closest(".cell").querySelector(".cell-reset");
    if (btn) btn.hidden = ta.value === sec.cells[k].code;
  }
  let mdTimer = null;
  function mdEdited(ta) {
    cellEdited(ta);
    sizeEditor(ta);
    clearTimeout(mdTimer);
    mdTimer = setTimeout(() => {
      const out = ta.parentElement.querySelector(".mdc-out");
      if (out) out.innerHTML = mdLite(ta.value);
    }, 120);
  }

  // A small Markdown renderer for the live text cells, close to what Colab shows.
  function mdLite(src) {
    const keep = [];
    const put = (h) => `\u0001${keep.push(h) - 1}\u0002`;
    const kx = (tex, display) => {
      if (!window.katex) return esc(display ? `$$${tex}$$` : `$${tex}$`);
      try { return window.katex.renderToString(tex, { displayMode: display, throwOnError: false }); } catch (e) { return `<span class="tex-err">${esc(tex)}</span>`; }
    };
    let s = String(src).replace(/\r/g, "");
    s = s.replace(/^```[^\n]*\n([\s\S]*?)^```[ \t]*$/gm, (m, code) => "\n" + put(`<pre class="code"><code>${esc(code.replace(/\n$/, ""))}</code></pre>`) + "\n");
    s = s.replace(/`([^`\n]+)`/g, (m, c) => put(`<code>${esc(c)}</code>`));
    s = s.replace(/\$\$([\s\S]+?)\$\$/g, (m, t) => put(kx(t, true)));
    s = s.replace(/\$([^$\n]+?)\$/g, (m, t) => put(kx(t, false)));
    const inline = (t) => esc(t)
      .replace(/\*\*(?=\S)(.+?)\*\*/g, "<strong>$1</strong>").replace(/__(?=\S)(.+?)__/g, "<strong>$1</strong>")
      .replace(/(^|[^\w*])\*(?=\S)(.+?)\*(?!\w)/g, "$1<em>$2</em>").replace(/(^|[^\w])_(?=\S)(.+?)_(?!\w)/g, "$1<em>$2</em>")
      .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, t, u) => (/^(https?:|mailto:)/i.test(u) ? `<a href="${u}" target="_blank" rel="noopener">${t}</a>` : m));
    const HR = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
    const LI = /^\s*([-*+]|\d+[.)])\s+(.*)$/;
    const blocks = (lines) => {
      const out = [];
      let i = 0;
      while (i < lines.length) {
        const ln = lines[i];
        let m;
        if (!ln.trim()) { i++; continue; }
        if ((m = ln.match(/^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/))) { out.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`); i++; continue; }
        if (HR.test(ln)) { out.push("<hr>"); i++; continue; }
        if ((m = ln.match(/^\s*\u0001(\d+)\u0002\s*$/)) && keep[+m[1]].startsWith("<pre")) { out.push(ln.trim()); i++; continue; }
        if (/^\s{0,3}>/.test(ln)) {
          const q = [];
          while (i < lines.length && /^\s{0,3}>/.test(lines[i])) q.push(lines[i++].replace(/^\s{0,3}>\s?/, ""));
          out.push(`<blockquote>${blocks(q)}</blockquote>`);
          continue;
        }
        if ((m = ln.match(LI))) {
          const ord = /\d/.test(m[1]);
          const items = [];
          while (i < lines.length && lines[i].trim()) {
            const mm = lines[i].match(LI);
            if (mm && /\d/.test(mm[1]) === ord) items.push(mm[2]);
            else if (mm || HR.test(lines[i])) break;
            else items[items.length - 1] += " " + lines[i].trim();
            i++;
          }
          const tag = ord ? "ol" : "ul";
          out.push(`<${tag}>${items.map((x) => `<li>${inline(x)}</li>`).join("")}</${tag}>`);
          continue;
        }
        const para = [];
        while (i < lines.length && lines[i].trim() && !/^\s{0,3}(#{1,6}\s|>)/.test(lines[i]) && !HR.test(lines[i]) && !/^\s*(-|\*|\+|1[.)])\s/.test(lines[i])) para.push(lines[i++].trim());
        if (!para.length) para.push(lines[i++].trim());
        out.push(`<p>${inline(para.join(" "))}</p>`);
      }
      return out.join("");
    };
    const html = blocks(s.split("\n")) || `<p class="muted">Empty cell.</p>`;
    let res = html;
    for (let r = 0; r < 3 && /\u0001\d+\u0002/.test(res); r++) res = res.replace(/\u0001(\d+)\u0002/g, (m, n) => keep[+n]);
    return res;
  }

  // ---- quick checks and Check Your Understanding
  function qzHTML(sid, sec, k, aid) {
    const q = sec.qz[k];
    const st = L.qz[`${sid}#${k}`] || {};
    const head = q.kind === "quiz" ? `Check your understanding <span class="mono">${esc(q.label)}</span>` : "Quick check";
    let body;
    if (q.t === "pick") {
      const tried = st.tried || [];
      body = `<div class="choices qz-ch">${q.choices.map((c, i) => {
        let cls = "", mark = "";
        if (st.done) { if (i === q.correct) { cls = "is-right"; mark = st.shown ? "Answer" : st.first ? "Correct" : "Correct, after a retry"; } else if (tried.includes(i)) cls = "is-tried"; }
        else if (tried.includes(i)) { cls = "is-wrong"; mark = "Not this"; }
        return `<button type="button" class="choice ${cls}" data-act="qz-pick" data-q="${k}" data-i="${i}" ${st.done || tried.includes(i) ? "disabled" : ""}><span class="key">${"abcdef"[i]}</span><span class="ctext">${c}</span>${mark ? `<span class="mark">${mark}</span>` : ""}</button>`;
      }).join("")}</div>`;
    } else {
      const shown = q.dp ? q.ans.toFixed(q.dp) : String(q.ans);
      body = `<div class="fill lfill qz-fill"><input type="text" inputmode="decimal" autocomplete="off" data-qnum="${k}" aria-label="Your answer" placeholder="${q.dp ? "0." + "0".repeat(q.dp) : "0"}" value="${esc(st.shown ? (q.dp ? q.ans.toFixed(q.dp) : String(q.ans)) : st.a || "")}" class="${st.done ? (st.shown ? "" : "is-right") : st.wrong ? "is-wrong" : ""}" ${st.done ? "disabled" : ""}>
        ${st.done ? `<span class="note">${st.shown ? `Answer: <b class="mono">${shown}</b>` : st.first ? "Correct" : "Correct, after a retry"}</span>` : `<button class="btn btn-sm" data-act="qz-check" data-q="${k}">Check</button>`}</div>`;
    }
    let fb = "";
    if (st.done) fb = q.exp ? `<div class="panel lshow qz-exp"><div class="prose">${q.exp}</div></div>` : "";
    else if (st.wrong || (st.tried || []).length) fb = `<div class="qz-row"><span class="lmsg">Not quite. Try again.</span><button class="btn btn-sm btn-ghost" data-act="qz-show" data-q="${k}">Show answer</button></div>`;
    return `<div class="qz${st.done ? " is-done" : ""}"${aid} data-q="${k}"><div class="qz-h">${head}</div><div class="qz-q">${q.q}</div>${body}${fb}</div>`;
  }
  function paintQz(k) {
    const sec = secData(readSec);
    const el = app.querySelector(`.qz[data-q="${k}"]`);
    if (!el || !sec) return;
    const aid = el.id ? ` id="${el.id}"` : "";
    el.outerHTML = qzHTML(readSec, sec, k, aid);
    const now = app.querySelector(`.qz[data-q="${k}"]`);
    if (now) typeset(now);
  }
  function qzState(k) { const key = `${readSec}#${k}`; return L.qz[key] || (L.qz[key] = {}); }
  function qzCheckNum(k) {
    const sec = secData(readSec);
    const q = sec && sec.qz[k];
    const inp = app.querySelector(`input[data-qnum="${k}"]`);
    if (!q || !inp || !inp.value.trim()) return;
    const st = qzState(k);
    const x = parseNum(inp.value);
    st.a = inp.value;
    if (Number.isFinite(x) && Math.abs(x - q.ans) <= q.tol + 1e-9) { st.done = true; st.first = !st.wrong; }
    else st.wrong = (st.wrong || 0) + 1;
    saveL();
    paintQz(k);
    if (!st.done) { const again = app.querySelector(`input[data-qnum="${k}"]`); if (again) again.focus(); }
  }

  // ------------------------------------------------------------ progress
  VIEWS.progress = () => {
    const all = scopeStats(LEAVES.map((l) => l.id));
    const sessions = P.hist.length;
    const mist = mistakeCount();
    const rowFor = (cls, label, leaves, extra = "") => {
      const s = scopeStats(leaves);
      return `<tr class="${cls}" ${extra}><td>${label}</td>
        <td class="r">${s.seen}/${s.total}</td><td class="r">${s.n ? pct(s.c, s.n) + "%" : "—"}</td>
        <td class="barcell"><div class="hbar"><i class="m" style="width:${pct(s.mast, s.total)}%"></i><i class="s" style="width:${pct(s.seen - s.mast, s.total)}%"></i></div></td>
        <td class="r">${s.mast}</td></tr>`;
    };
    let rows = "";
    for (const k of CH_NUMS) {
      const open = U.open.includes("p" + k);
      rows += rowFor("ch", `<button class="chev${open ? " open" : ""}" data-act="open" data-k="p${k}" aria-expanded="${open}" aria-label="Show sections" style="display:inline-grid;vertical-align:-5px;margin-right:6px">${I.chev}</button><span class="tnum">${k}</span>${esc(CH[k].title)}`, CH[k].leaves);
      if (!open) continue;
      for (const sid of CH[k].sections) {
        const sec = SEC[sid];
        rows += rowFor("sec", `<span class="tnum">${sid}</span>${esc(sec.title)}`, sec.leaves);
        if (sec.hasSubs) for (const id of sec.leaves) rows += rowFor("sec", `<span style="padding-left:22px" class="tnum">${id}</span><span class="muted">${esc(LEAF[id].title)}</span>`, [id]);
      }
    }
    const hist = P.hist.slice(-12).reverse().map((h) => `<div class="hrow"><span class="hm">${fmtWhen(h.t)}</span>
      <span><b style="font-weight:600">${MODE[h.mode] || h.mode}</b> <span class="muted">· ${esc(h.title)}</span></span>
      <span class="hv">${h.mode === "contest" ? `${h.score} / ${h.max}` : h.mode === "coding" ? `${h.right}/${h.n} tests` : `${h.right}/${h.n}`}</span></div>`).join("");

    app.innerHTML = `
      <div class="page-head${A()}"><div><div class="eyebrow">Progress</div><h1>Where you stand</h1>
      <p>A question counts as mastered after two correct answers in a row without a hint. Everything here is stored in this browser${sbUser ? " and synced to your account" : ""}.</p></div></div>
      <div class="tiles${A()}">
        <div class="tile glass"><div class="tv">${all.seen}<span class="muted" style="font-size:15px;font-weight:500"> / ${all.total}</span></div><div class="tl">Questions seen</div></div>
        <div class="tile glass"><div class="tv">${all.n ? pct(all.c, all.n) + "%" : "—"}</div><div class="tl">Accuracy, all attempts</div></div>
        <div class="tile glass"><div class="tv">${all.mast}</div><div class="tl">Mastered</div></div>
        <div class="tile glass"><div class="tv">${mist}</div><div class="tl">In mistake list</div></div>
        <div class="tile glass"><div class="tv">${sessions}</div><div class="tl">Sessions completed</div></div>
      </div>
      <section class="card glass${A()}" style="margin-top:20px">
        <div class="card-head"><h2>By chapter</h2><div class="legend"><span><i style="background:var(--ok)"></i>Mastered</span><span><i style="background:color-mix(in srgb,var(--accent) 55%,transparent)"></i>Seen</span></div></div>
        <div class="tbl" style="margin:0"><table class="ptable"><thead><tr><th>Topic</th><th class="r">Seen</th><th class="r">Accuracy</th><th class="barcell"></th><th class="r">Mastered</th></tr></thead><tbody>${rows}</tbody></table></div>
      </section>
      <div class="grid2" style="margin-top:20px">
        <section class="card glass${A()}"><div class="card-head"><h2>Recent sessions</h2></div>
          ${hist ? `<div class="hist">${hist}</div>` : `<p class="muted small" style="margin:0">No sessions yet.</p>`}</section>
        <section class="card glass${A()}"><div class="card-head"><h2>Your data</h2></div>
          <p class="muted small" style="margin:0 0 16px">${sbUser ? `Synced to your account (${esc(sbUser.email)}), ${agoText(SY.at)}.` : `Saved in this browser. <button type="button" class="linkbtn" data-act="account">Sign in</button> to sync it across devices.`} Export a file for a backup; importing merges, keeping the most recent record of each question.</p>
          <div class="data-actions">
            <button class="btn" data-act="export">${I.down}Export</button>
            <button class="btn" data-act="import">${I.up}Import</button>
            <button class="btn btn-ghost btn-danger" data-act="reset">Reset</button>
            <input type="file" id="import-file" accept="application/json,.json" hidden>
          </div></section>
      </div>`;
  };
  function exportData() {
    const blob = new Blob([JSON.stringify({ app: "aio-practice", v: 1, exported: new Date().toISOString(), progress: P, learn: L, code: CP, problems: PR })], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `aio-progress-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    toast("Progress exported.");
  }
  function importFile(file) {
    if (!file) return;
    const r = new FileReader();
    r.onload = () => {
      try {
        const obj = JSON.parse(r.result);
        const inc = obj.progress || obj;
        if (!inc || typeof inc.q !== "object") throw new Error("bad");
        const k = mergeProgress(P, inc).q;
        if (isObj(obj.code)) { mergeCode(CP, obj.code); saveC(); }
        if (isObj(obj.learn)) { mergeLearn(L, obj.learn); saveL(); }
        if (isObj(obj.problems)) { mergeProb(PR, normR(obj.problems)); saveR(); }
        saveP();
        render();
        toast(`Imported ${plural(k, "question record")}.`);
      } catch (e) {
        toast("That file is not an AIO Practice export.");
      }
    };
    r.readAsText(file);
  }


  // ------------------------------------------------------------ olympiad problems
  // Long multi-part problems (Round 1 style), Round 2 paper problems, constrained-coding drills and
  // open-ended tasks scored on a hidden test set. Data: data/problems.js, loaded when the tab opens.
  const KEY_PR = "aio-prob-v1";
  let PR = readJSON(KEY_PR, null);
  if (!PR || typeof PR !== "object" || !PR.p || typeof PR.p !== "object") PR = { p: {}, code: {}, ct: {} };
  PR.code = PR.code && typeof PR.code === "object" ? PR.code : {};
  PR.ct = PR.ct && typeof PR.ct === "object" ? PR.ct : {};
  const saveR = () => { writeJSON(KEY_PR, PR); if (syncDirty) syncDirty("problems"); };
  let PROBS = null, probLoading = null, probId = null;
  const PBY = {};
  const PCS = {}; // per code part: { busy, status, out, res, fatal }
  const KIND = {
    task: ["Part 2 tasks", "Task types from the 2027 Part 2 sample: a model class trained by gradient descent, data cleaning with typed answers and an output table, and networks whose weights you set by hand."],
    drill: ["Constrained coding", "Functions under rules, like Part 2's restricted tasks: no loops, no @, no np.linalg, or named functions banned."],
    open: ["Open-ended tasks", "Train a model; it is scored on a hidden test set, like the last task of Part 2."],
    chained: ["Long problems", "Multi-part problems in the style of the 2026 papers. The 2027 contest has short standalone problems instead, but these train the same math and code in depth."],
    paper: ["Research-paper problems", "Work through an idea from a research paper, then implement it. Round 2 depth, in the 2026 style."],
  };
  const TYPE_NOTE = { mcq: "Multiple choice", fill: "Integer 000–999", num: "Number", text: "Text", code: "Code", free: "Written answer", open: "Model on a hidden test set" };
  const RULE_TXT = { loops: "no loops or comprehensions", matmul: "no @, dot, matmul or einsum", transpose: "no .T or transpose", linalg: "no np.linalg", imports: "no extra imports",
    compare: "no comparisons, if, argmax, where, max or min, sorting or rounding" };
  const ruleTxt = (r) => (r.startsWith("calls:") ? "no " + r.slice(6).split(",").join(", ") : RULE_TXT[r] || r);
  const SCRATCH = "_scratch";
  const pkey = (p, q) => `${p.id}/${q.label}`;
  const pst = (p, q) => PR.p[pkey(p, q)];
  const pstate = (p, q) => PR.p[pkey(p, q)] || (PR.p[pkey(p, q)] = { n: 0, t: 0 });
  function loadProbs() {
    if (PROBS) return Promise.resolve(PROBS);
    if (!probLoading) {
      probLoading = new Promise((resolve, reject) => {
        const el = document.createElement("script");
        el.src = `data/problems.js?v=${DATA.probs_v || ""}`;
        el.onload = () => {
          if (!Array.isArray(window.AIO_PROBS)) { reject(new Error("empty")); return; }
          PROBS = window.AIO_PROBS;
          for (const p of PROBS) {
            PBY[p.id] = p;
            p.total = p.parts.reduce((a, q) => a + q.points, 0);
            p.parts.forEach((q, i) => (q.idx = i));
            if (p.setup && p.parts.some((q) => !["code", "open", "free"].includes(q.type)))
              p.scratch = { label: SCRATCH, type: "scratch", points: 0, q: "", starter: "# Scratch cell: the setup code has already run. Explore, then type your answers below.\n", tests: [], forbid: [], hint: "", solution: "" };
          }
          resolve(PROBS);
        };
        el.onerror = () => { probLoading = null; el.remove(); reject(new Error("load")); };
        document.head.appendChild(el);
      });
    }
    return probLoading;
  }
  function probScore(p) {
    let got = 0, done = 0;
    for (const q of p.parts) {
      const s = pst(p, q);
      if (s && s.ok) { done++; got += s.pts || 0; }
    }
    return { got, done };
  }
  const solveNow = (p, q, frac = 1) => {
    const s = pstate(p, q);
    const pts = s.sol ? 0 : Math.round(q.points * frac * 10) / 10;
    s.pts = Math.max(s.pts || 0, pts);
    s.ok = frac >= 1 || s.ok || false;
    s.t = Date.now();
  };

  VIEWS.problems = () => {
    const id = location.hash.replace(/^#\/?problems\/?/, "").split("?")[0];
    if (!PROBS) {
      app.innerHTML = `<div class="page-head"><div><div class="eyebrow">Problems</div><h1>Olympiad problems</h1><p id="prob-load" class="muted">Loading…</p></div></div>`;
      const key = location.hash;
      loadProbs().then(() => { if (location.hash === key) render(); }, () => {
        const el = document.getElementById("prob-load");
        if (el) el.innerHTML = `Could not load the problems. <button class="linkbtn" data-act="preload">Try again</button>`;
      });
      return;
    }
    if (id && PBY[id]) { probView(PBY[id]); return; }
    probId = null;
    probListView();
  };

  function probListView() {
    let parts = 0, solved = 0, pts = 0, total = 0;
    const sections = Object.entries(KIND).map(([k, [title, sub]]) => {
      const list = PROBS.filter((p) => p.kind === k);
      if (!list.length) return "";
      const rows = list.map((p) => {
        const sc = probScore(p);
        parts += p.parts.length; solved += sc.done; pts += sc.got; total += p.total;
        const all = sc.done === p.parts.length;
        const icon = all ? `<span class="rs ok">${I.check}</span>` : sc.done ? `<span class="rs part"><i></i></span>` : `<span class="rs skip"></span>`;
        const meta = sc.done ? `${sc.done}/${p.parts.length} parts · ${fmtPts(sc.got)}/${p.total} pts` : `${plural(p.parts.length, "part")} · ${p.total} pts`;
        return `<a class="exrow prow" href="#/problems/${p.id}">${icon}<span class="ext">${esc(p.title)}<span class="prow-sub">Ch ${p.chapters.join(", ")} · ${p.minutes} min</span></span><span class="exm">${meta}</span><span class="exc">${I.chev}</span></a>`;
      }).join("");
      return `<section class="card glass${A()}" style="margin-top:20px"><div class="card-head"><h2>${title}</h2></div><p class="muted small" style="margin:-6px 0 10px">${sub}</p>${rows}</section>`;
    }).join("");
    app.innerHTML = `
      <div class="page-head${A()}"><div><div class="eyebrow">Problems</div><h1>Olympiad problems</h1>
        <p>Longer than the practice questions. Part 2 tasks, constrained coding and open-ended training follow the 2027 Part 2 sample; the long problems are 2026-style depth practice. Hints first, solutions when you ask. Points count when a part is right on the first try, before you open its solution.</p></div>
        <div class="ph-stat"><b>${solved}</b> / ${parts} parts<br><b>${fmtPts(pts)}</b> / ${total} points</div></div>
      ${sections}`;
  }
  const fmtPts = (x) => (Math.round(x * 10) / 10).toString();

  function probView(p) {
    probId = p.id;
    const sc = probScore(p);
    const pk = p.packages.map((x) => `<span class="tag mono">${esc(x)}</span>`).join("");
    app.innerHTML = `
      <div class="quiz learn probview">
        <div class="quiz-top"><a class="btn btn-sm btn-ghost back" href="#/problems">${I.left}Problems</a><span class="spacer"></span>
          <span class="muted small num" id="prob-score">${fmtPts(sc.got)} / ${p.total} pts · ${sc.done}/${p.parts.length} parts</span></div>
        <article class="qcard glass lintro${A()}">
          <div class="qmeta"><span class="tag">${esc(KIND[p.kind][0].replace(/s$/, ""))}</span><span>Chapters ${p.chapters.join(", ")}</span><span>About ${p.minutes} min</span><span style="flex:1"></span>${pk}</div>
          <h2 class="ex-title">${esc(p.title)}</h2>
          ${p.intro ? `<div class="qtext">${p.intro}</div>` : ""}
          ${p.setup ? `<div class="panel psetup"><div class="panel-title">Setup code<span class="muted"> · runs before every code part</span><button class="btn btn-sm btn-ghost pcopy" data-act="pcopy">Copy</button></div>${p.setup_html}</div>` : ""}
        </article>
        ${p.scratch ? `<article class="qcard glass pcard pscratch${A()}" id="part-${SCRATCH}" data-part="${SCRATCH}">${partHTML(p, p.scratch)}</article>` : ""}
        ${p.parts.map((q) => `<article class="qcard glass pcard${A()}" id="part-${q.label}" data-part="${q.label}">${partHTML(p, q)}</article>`).join("")}
        <div class="qactions"><a class="btn btn-ghost" href="#/problems">${I.left}All problems</a></div>
      </div>`;
    app.querySelectorAll(".prob-ta").forEach(sizeEditor);
  }

  function partHTML(p, q) {
    const s = pst(p, q) || {};
    const done = !!s.ok;
    const badge = done ? `<span class="pc-st ok">${I.check}${s.pts ? `${fmtPts(s.pts)} pts` : "Solved"}</span>`
      : s.n ? `<span class="pc-st bad">${q.type === "open" && s.pts ? `${fmtPts(s.pts)} pts so far` : "Not yet"}</span>` : "";
    let body = "", act = "";
    const hintBtn = q.hint ? `<button class="btn btn-sm btn-ghost" data-act="phint" data-part="${q.label}">${s.hintOpen ? "Hide hint" : "Hint"}</button>` : "";
    const solBtn = q.type !== "free" && (q.solution || q.ref) ? `<button class="btn btn-sm btn-ghost" data-act="psol" data-part="${q.label}">${s.solOpen ? "Hide solution" : "Solution"}</button>` : "";
    if (q.type === "mcq") {
      const tried = s.tried || [];
      body = `<div class="choices">${q.choices.map((c, i) => {
        let cls = "", mark = "";
        if (done || (s.sol && s.solOpen)) { if (i === q.answer) { cls = "is-right"; mark = done ? "Answer" : "Answer"; } else if (tried.includes(i)) cls = "is-tried"; }
        else if (tried.includes(i)) { cls = "is-wrong"; mark = "Not this"; }
        return `<button type="button" class="choice ${cls}" data-act="ppick" data-part="${q.label}" data-i="${i}" ${done || tried.includes(i) ? "disabled" : ""}>
          <span class="key">${LETTERS[i]}</span><span class="ctext">${c}</span>${mark ? `<span class="mark">${mark}</span>` : ""}</button>`;
      }).join("")}</div>`;
      act = `${hintBtn}${solBtn}`;
    } else if (q.type === "fill") {
      const cls = done ? "is-right" : s.n ? "is-wrong" : "";
      body = `<div class="fill"><input type="text" inputmode="numeric" maxlength="3" autocomplete="off" placeholder="000" aria-label="Your answer for part ${q.label}"
        data-pfill="${q.label}" value="${s.ans != null ? esc(pad3(s.ans)) : ""}" class="${cls}" ${done ? "disabled" : ""}><span class="note">${done ? "Correct" : s.n ? `${pad3(s.ans)} is not it${s.n > 1 ? ` (${s.n} tries)` : ""}` : "Three digits, e.g. 007"}</span></div>`;
      act = `${hintBtn}${solBtn}${done ? "" : `<span class="spacer"></span><button class="btn btn-sm btn-primary" data-act="pcheck" data-part="${q.label}">Check</button>`}`;
    } else if (q.type === "num" || q.type === "text") {
      const cls = done ? "is-right" : s.n ? "is-wrong" : "";
      const ph = "Your answer";
      const note = done ? "Correct" : s.n ? `${esc(String(s.ans))} is not it${s.n > 1 ? ` (${s.n} tries)` : ""}` : q.type === "text" ? "Exactly as it appears in the data" : q.whole ? "A whole number" : "Rounded to four decimal places";
      body = `<div class="fill wide"><input type="text" ${q.type === "num" ? `inputmode="decimal"` : ""} autocomplete="off" spellcheck="false" placeholder="${ph}" aria-label="Your answer for part ${q.label}"
        data-pans="${q.label}" value="${s.ans != null ? esc(String(s.ans)) : ""}" class="${cls}" ${done ? "disabled" : ""}><span class="note">${note}</span></div>`;
      act = `${hintBtn}${solBtn}${done ? "" : `<span class="spacer"></span><button class="btn btn-sm btn-primary" data-act="pcheck" data-part="${q.label}">Check</button>`}`;
    } else if (q.type === "free") {
      body = `<textarea class="pfree-ta" data-pfree="${q.label}" rows="4" placeholder="Work it out here or on paper (optional; saved in this browser)." aria-label="Your answer for part ${q.label}">${esc(s.note || "")}</textarea>`;
      const shown = s.sol;
      act = `${hintBtn}<span class="spacer"></span>${shown ? (s.self ? `<span class="muted small">You marked this ${s.self === "ok" ? "right" : "not yet right"}.</span><button class="btn btn-sm btn-ghost" data-act="pself" data-part="${q.label}" data-v="${s.self === "ok" ? "bad" : "ok"}">${s.self === "ok" ? "Mark not right" : "Mark right"}</button>`
        : `<button class="btn btn-sm btn-ghost" data-act="pself" data-part="${q.label}" data-v="bad">I missed something</button><button class="btn btn-sm btn-primary" data-act="pself" data-part="${q.label}" data-v="ok">I had it</button>`)
        : `<button class="btn btn-sm btn-primary" data-act="pmodel" data-part="${q.label}">Compare with the model answer</button>`}`;
    } else {
      const key = pkey(p, q);
      const src = PR.code[key] != null ? PR.code[key] : q.starter;
      const rules = q.forbid.length ? `<div class="prules">Rules: ${q.forbid.map(ruleTxt).join(" · ")}</div>` : "";
      body = `${rules}<div class="editor"><pre class="ed-hl" aria-hidden="true"><code>${hlPy(src)}</code></pre><textarea class="ed-ta prob-ta" data-part="${q.label}" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" wrap="off" aria-label="Code for part ${q.label}">${esc(src)}</textarea></div>`;
      act = q.type === "scratch" ? `<button class="btn btn-sm btn-primary" data-act="prun" data-part="${q.label}">Run</button><span class="spacer"></span><button class="btn btn-sm btn-ghost" data-act="preset" data-part="${q.label}">Clear</button>`
        : `<button class="btn btn-sm" data-act="prun" data-part="${q.label}">Run</button><button class="btn btn-sm btn-primary" data-act="pcheckc" data-part="${q.label}">${q.type === "open" ? "Score" : "Check"}</button><span class="spacer"></span>${hintBtn}${solBtn}<button class="btn btn-sm btn-ghost" data-act="preset" data-part="${q.label}">Reset</button>`;
    }
    if (q.type === "scratch") {
      return `<div class="pc-head"><span class="pc-label">Scratch cell</span><span class="muted small">Not graded · runs after the setup and your code for the code parts</span></div>${body}
        <div class="pc-res" id="pres-${q.label}">${codeResHTML(p, q)}</div><div class="qactions pc-act">${act}</div><div class="pc-extra"></div>`;
    }
    return `<div class="pc-head"><span class="pc-label">Part ${esc(q.label)}</span><span class="muted small">${q.points} pts · ${TYPE_NOTE[q.type]}</span><span class="spacer"></span>${badge}</div>
      <div class="qtext">${q.q}</div>${body}
      <div class="pc-res" id="pres-${q.label}">${q.type === "code" || q.type === "open" ? codeResHTML(p, q) : ""}</div>
      <div class="qactions pc-act">${act}</div>
      <div class="pc-extra">${extraHTML(p, q)}</div>`;
  }
  function extraHTML(p, q) {
    const s = pst(p, q) || {};
    let h = "";
    if (s.hintOpen && q.hint) h += `<div class="panel hint"><div class="panel-title">Hint</div><div class="prose">${q.hint}</div></div>`;
    if ((s.solOpen || (q.type === "free" && s.sol)) && (q.solution || q.ref)) {
      h += `<div class="panel"><div class="panel-title">${q.type === "free" ? "Model answer" : "Solution"}</div>${q.ref ? q.ref_html : ""}${q.solution ? `<div class="prose">${q.solution}</div>` : ""}</div>`;
    }
    return h;
  }
  function codeResHTML(p, q) {
    const c = PCS[pkey(p, q)];
    if (!c) return "";
    let h = "";
    if (c.status) h += `<div class="run-status${c.busy ? " busy" : ""}">${c.busy ? `<i class="spin"></i>` : ""}${esc(c.status)}</div>`;
    if (c.fatal) h += `<div class="panel run-err"><div class="panel-title">Could not run</div><pre class="run-out">${esc(c.fatal)}</pre></div>`;
    if (c.out && c.out.trim()) h += `<div class="panel"><div class="panel-title">Output</div><pre class="run-out">${esc(c.out.replace(/\n+$/, ""))}</pre></div>`;
    const r = c.res;
    if (r && r.error) h += `<div class="panel run-err"><div class="panel-title">Error</div><pre class="run-out">${esc(r.error)}</pre></div>`;
    if (r && r.scores && r.scores.length) {
      h += r.scores.map((x) => `<div class="pscore"><span>${esc(x[0])} = <b>${x[1].toFixed(4)}</b></span><span class="mbar"><i style="width:${Math.round(100 * x[4])}%"></i></span><span class="muted small">${Math.round(100 * x[4])}% of the points (none at ${x[2]}, all at ${x[3]})</span></div>`).join("");
    }
    if (r && r.tests && r.tests.length) {
      const pass = r.tests.filter((t) => t[1]).length;
      const all = pass === r.tests.length;
      if (c.mode === "check") h += `<div class="verdict ${all ? "ok" : "bad"}"><span class="vicon">${all ? I.check : I.x}</span>${all ? (q.type === "open" ? "Full marks" : "All tests passed") : `${pass} of ${r.tests.length} tests passed`}</div>`;
      h += `<div class="tests">${r.tests.map((t) => `<div class="trow2 ${t[1] ? "ok" : "bad"}"><span class="ti">${t[1] ? I.check : I.x}</span><span class="tn">${esc(t[0])}</span>${t[1] ? "" : `<pre class="tm">${esc(t[2])}</pre>`}</div>`).join("")}</div>`;
    }
    return h;
  }
  function partEl(label) { return app.querySelector(`.pcard[data-part="${CSS.escape(label)}"]`); }
  function rePart(p, q, full) {
    const el = partEl(q.label);
    if (!el) return;
    if (full || (q.type !== "code" && q.type !== "open" && q.type !== "scratch")) {
      el.innerHTML = partHTML(p, q);
      const ta = el.querySelector(".prob-ta");
      if (ta) sizeEditor(ta);
    } else {
      el.querySelector(".pc-res").innerHTML = codeResHTML(p, q);
      const ex = el.querySelector(".pc-extra");
      ex.innerHTML = extraHTML(p, q);
      const head = el.querySelector(".pc-head");
      const tmp = document.createElement("div");
      tmp.innerHTML = partHTML(p, q);
      head.replaceWith(tmp.querySelector(".pc-head"));
      el.querySelector(".pc-act").replaceWith(tmp.querySelector(".pc-act"));
    }
    typeset(el);
    const sc = probScore(p);
    const top = document.getElementById("prob-score");
    if (top) top.textContent = `${fmtPts(sc.got)} / ${p.total} pts · ${sc.done}/${p.parts.length} parts`;
  }
  const curProb = () => (current === "problems" && probId ? PBY[probId] : null);
  const partOf = (p, label) => (label === SCRATCH ? p.scratch : p.parts.find((q) => q.label === label));
  function probPrelude(p, q) {
    let src = (p.hidden ? p.hidden + "\n" : "") + (p.setup || "");
    if (q.type === "scratch") {
      // Like a notebook: the scratch cell also sees the student's own code for the code parts (errors there are skipped).
      for (const x of p.parts) {
        if (x.type !== "code") continue;
        const own = PR.code[pkey(p, x)];
        if (own && own.trim()) src += `\ntry:\n    exec(compile(${JSON.stringify(own)}, "<part ${x.label}>", "exec"))\nexcept BaseException:\n    pass`;
      }
      return src;
    }
    for (const x of p.parts) {
      if (x === q) break;
      if ((x.type === "code" || x.type === "open") && x.ref) src += "\n" + x.ref;
    }
    return src;
  }
  function probEdited(ta) {
    const p = curProb();
    if (!p) return;
    const q = partOf(p, ta.dataset.part);
    const key = pkey(p, q);
    clearTimeout(codeSaveTimer);
    codeSaveTimer = setTimeout(() => { if (PR.code[key] !== ta.value) { PR.code[key] = ta.value; PR.ct[key] = Date.now(); saveR(); } }, 400);
  }
  function probRun(label, mode) {
    const p = curProb();
    if (!p) return;
    const q = partOf(p, label);
    const key = pkey(p, q);
    const c = PCS[key] || (PCS[key] = {});
    if (c.busy) return;
    const el = partEl(label);
    const ta = el && el.querySelector(".prob-ta");
    const code = ta ? ta.value : PR.code[key] != null ? PR.code[key] : q.starter;
    if (PR.code[key] !== code) { PR.code[key] = code; PR.ct[key] = Date.now(); }
    const s = pstate(p, q);
    if (mode === "check") s.n++;
    saveR();
    Object.assign(c, { busy: true, out: "", res: null, fatal: null, mode, status: pyBooted ? "Running…" : PY_LOADING });
    rePart(p, q);
    const show = () => { if (curProb() === p) rePart(p, q); };
    pyCall({ code, tests: q.tests, packages: p.packages, mode, prelude: probPrelude(p, q), forbid: q.forbid, limit: q.type === "open" ? 120000 : 30000 }, (st) => { c.status = st; show(); }).then((r) => {
      c.busy = false;
      c.status = r.timeout ? pyStopped(r.timeout) : r.fatal ? "" : `Finished in ${r.secs.toFixed(1)} s`;
      c.out = r.out || "";
      c.res = r.res;
      c.fatal = r.fatal || null;
      if (mode === "check" && r.res && !r.res.error && r.res.tests && r.res.tests.length) {
        const all = r.res.tests.every((t) => t[1]);
        const sc = r.res.scores || [];
        if (q.type === "open" && sc.length) solveNow(p, q, Math.min(...sc.map((x) => x[4])));
        else if (all) solveNow(p, q, 1);
        saveR();
      }
      show();
    });
  }
  function probCheckFill(label) {
    const p = curProb();
    const q = p && partOf(p, label);
    const el = q && partEl(label);
    if (!el) return;
    const inp = el.querySelector("input[data-pfill], input[data-pans]");
    const v = inp.value.trim();
    let right;
    if (q.type === "fill") {
      if (!/^\d{1,3}$/.test(v)) { toast("Enter an integer from 000 to 999."); inp.focus(); return; }
      right = +v === q.answer;
    } else if (q.type === "num") {
      if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(v)) { toast(q.whole ? "Enter a whole number." : "Enter a number, like 12.3456."); inp.focus(); return; }
      right = Math.abs(+v - q.answer) <= q.tol + 1e-9 * Math.max(1, Math.abs(q.answer));
    } else {
      if (!v) { inp.focus(); return; }
      const norm = (x) => x.replace(/\s+/g, " ").trim().toLowerCase();
      right = norm(v) === norm(q.answer);
    }
    const s = pstate(p, q);
    s.ans = q.type === "fill" ? +v : v;
    s.n++;
    if (right) { if (s.n === 1 || s.sol) solveNow(p, q, s.n === 1 ? 1 : 0); else { s.ok = true; s.pts = s.pts || 0; s.t = Date.now(); } }
    else s.t = Date.now();
    saveR();
    rePart(p, q);
  }
  const PROB_ACTIONS = {
    preload() { probLoading = null; render(); },
    pcopy(el) {
      const p = curProb();
      if (!p) return;
      const done = () => { el.textContent = "Copied"; setTimeout(() => (el.textContent = "Copy"), 1500); };
      if (navigator.clipboard) navigator.clipboard.writeText(p.setup).then(done, () => toast("Copy failed: select the code instead."));
    },
    ppick(el) {
      const p = curProb();
      const q = partOf(p, el.dataset.part);
      const s = pstate(p, q);
      const i = +el.dataset.i;
      s.tried = s.tried || [];
      s.n++;
      if (i === q.answer) {
        if (s.n === 1 && !s.sol) solveNow(p, q, 1);
        else { s.ok = true; s.pts = s.pts || 0; s.t = Date.now(); }
      } else { s.tried.push(i); s.t = Date.now(); }
      saveR();
      rePart(p, q);
    },
    pcheck(el) { probCheckFill(el.dataset.part); },
    pcheckc(el) { probRun(el.dataset.part, "check"); },
    prun(el) { probRun(el.dataset.part, "run"); },
    phint(el) {
      const p = curProb();
      const q = partOf(p, el.dataset.part);
      const s = pstate(p, q);
      s.hintOpen = !s.hintOpen;
      if (s.hintOpen) s.hint = true;
      saveR();
      rePart(p, q);
    },
    async psol(el) {
      const p = curProb();
      const q = partOf(p, el.dataset.part);
      const s = pstate(p, q);
      if (!s.solOpen && !s.ok && !s.sol) {
        const ok = await confirmModal({ title: "Show the solution?", body: "This part will no longer earn points. Try the hint first if you have not.", ok: "Show it" });
        if (!ok) return;
      }
      s.solOpen = !s.solOpen;
      if (s.solOpen) s.sol = true;
      s.t = s.t || Date.now();
      saveR();
      rePart(p, q, q.type !== "code" && q.type !== "open");
      if (q.type === "code" || q.type === "open") rePart(p, q);
    },
    pmodel(el) {
      const p = curProb();
      const q = partOf(p, el.dataset.part);
      const s = pstate(p, q);
      s.sol = true;
      s.t = Date.now();
      saveR();
      rePart(p, q);
    },
    pself(el) {
      const p = curProb();
      const q = partOf(p, el.dataset.part);
      const s = pstate(p, q);
      s.self = el.dataset.v;
      s.n = Math.max(1, s.n);
      if (s.self === "ok") { s.ok = true; s.pts = q.points; } else { s.ok = false; s.pts = 0; }
      s.t = Date.now();
      saveR();
      rePart(p, q);
    },
    async preset(el) {
      const p = curProb();
      const q = partOf(p, el.dataset.part);
      const ok = await confirmModal({ title: "Reset the code?", body: "Your code for this part is replaced by the starter code.", ok: "Reset", danger: true });
      if (!ok) return;
      const key = pkey(p, q);
      PR.code[key] = null;
      PR.ct[key] = Date.now();
      delete PCS[key];
      saveR();
      rePart(p, q, true);
    },
  };
  app.addEventListener("input", (e) => {
    const t = e.target;
    if (t.matches && t.matches("textarea[data-pfree]")) {
      const p = curProb();
      if (!p) return;
      const q = partOf(p, t.dataset.pfree);
      clearTimeout(codeSaveTimer);
      codeSaveTimer = setTimeout(() => { const s = pstate(p, q); s.note = t.value; s.t = s.t || Date.now(); saveR(); }, 500);
    } else if (t.matches && t.matches("input[data-pfill]")) {
      t.value = t.value.replace(/\D/g, "").slice(0, 3);
    }
  });
  app.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.matches && e.target.matches("input[data-pfill], input[data-pans]")) { e.preventDefault(); probCheckFill(e.target.dataset.pfill || e.target.dataset.pans); }
  });

  // ------------------------------------------------------------ merging (file import and account sync)
  // Each merge copies into dst whatever src has that dst lacks or has an older copy of, and returns how many
  // records changed, so merging the other way round tells whether the cloud copy needs an update.
  const isObj = (o) => !!o && typeof o === "object" && !Array.isArray(o);
  const normP = (o) => ({ v: 1, q: isObj(o && o.q) ? o.q : {}, hist: Array.isArray(o && o.hist) ? o.hist : [] });
  const normL = (o) => ({ done: isObj(o && o.done) ? o.done : {}, at: isObj(o && o.at) ? o.at : {}, read: isObj(o && o.read) ? o.read : {}, qz: isObj(o && o.qz) ? o.qz : {} });
  const normC = (o) => ({ code: isObj(o && o.code) ? o.code : {}, done: isObj(o && o.done) ? o.done : {}, tried: isObj(o && o.tried) ? o.tried : {}, ct: isObj(o && o.ct) ? o.ct : {} });
  function mergeProgress(dst, src) {
    let q = 0, h = 0;
    if (!isObj(src)) return { q, n: 0 };
    if (isObj(src.q)) for (const [id, s] of Object.entries(src.q)) {
      if (!isObj(s) || typeof s.t !== "number") continue;
      if (!dst.q[id] || s.t > dst.q[id].t) { dst.q[id] = s; q++; }
    }
    if (Array.isArray(src.hist)) {
      const seen = new Set(dst.hist.map((x) => x.t));
      const added = new Set();
      for (const x of src.hist) if (isObj(x) && typeof x.t === "number" && !seen.has(x.t)) { dst.hist.push(x); seen.add(x.t); added.add(x); }
      if (added.size) {
        dst.hist.sort((a, b) => a.t - b.t);
        if (dst.hist.length > 200) dst.hist = dst.hist.slice(-200);
        h = dst.hist.filter((x) => added.has(x)).length;
      }
    }
    return { q, n: q + h };
  }
  function mergeLearn(dst, src) {
    let n = 0;
    if (!isObj(src)) return 0;
    const ok = { done: (id) => EX[id], read: (id) => READ_SEC[id], qz: () => true, at: (id) => EX[id] };
    for (const f of ["done", "read"]) if (isObj(src[f])) for (const [id, t] of Object.entries(src[f])) if (typeof t === "number" && !dst[f][id] && ok[f](id)) { dst[f][id] = t; n++; }
    for (const f of ["qz", "at"]) if (isObj(src[f])) for (const [id, v] of Object.entries(src[f])) if (isObj(v) && !dst[f][id] && ok[f](id) && (f !== "at" || Array.isArray(v.log))) { dst[f][id] = v; n++; }
    return n;
  }
  const normR = (o) => ({ p: isObj(o && o.p) ? o.p : {}, code: isObj(o && o.code) ? o.code : {}, ct: isObj(o && o.ct) ? o.ct : {} });
  function mergeProb(dst, src) {
    let n = 0;
    if (!isObj(src)) return 0;
    if (isObj(src.p)) for (const [k, v] of Object.entries(src.p)) {
      if (!isObj(v) || typeof v.t !== "number") continue;
      if (!dst.p[k] || v.t > (dst.p[k].t || 0)) { dst.p[k] = v; n++; }
    }
    const sct = isObj(src.ct) ? src.ct : {};
    if (isObj(src.code)) for (const [k, c] of Object.entries(src.code)) {
      if (c !== null && typeof c !== "string") continue;
      const st = typeof sct[k] === "number" ? sct[k] : 0;
      if (dst.code[k] === undefined || st > (dst.ct[k] || 0)) {
        if (dst.code[k] !== c || dst.ct[k] !== st) n++;
        dst.code[k] = c;
        if (st) dst.ct[k] = st;
      }
    }
    return n;
  }
  function mergeCode(dst, src) {
    let n = 0;
    if (!isObj(src)) return 0;
    const sct = isObj(src.ct) ? src.ct : {};
    if (isObj(src.code)) for (const [id, c] of Object.entries(src.code)) {
      if (!CX[id] || (c !== null && typeof c !== "string")) continue;
      const st = typeof sct[id] === "number" ? sct[id] : 0, dt = dst.ct[id] || 0;
      if (dst.code[id] === undefined || st > dt) {
        if (dst.code[id] !== c || dst.ct[id] !== st) n++;
        dst.code[id] = c;
        if (st) dst.ct[id] = st;
      }
    }
    if (isObj(src.done)) for (const [id, t] of Object.entries(src.done)) if (CX[id] && typeof t === "number" && !dst.done[id]) { dst.done[id] = t; n++; }
    if (isObj(src.tried)) for (const [id, t] of Object.entries(src.tried)) if (CX[id] && typeof t === "number" && !(dst.tried[id] >= t)) { dst.tried[id] = t; n++; }
    return n;
  }

  // ------------------------------------------------------------ account sync (Supabase, email + password)
  // One row per user and kind ("progress", "learn", "code") in table aio_sync; row-level security limits
  // every account to its own rows. The client library loads only when someone has signed in on this browser.
  const SB_URL = "https://vglajyqjrhxxurdkovpy.supabase.co";
  const SB_KEY = "sb_publishable_1XhNMv-JqezIzh5Tbp-yBg_8WCS_4ek";
  const SB_LIB = "assets/vendor/supabase-2.119.2.min.js";
  const SB_STORE = "aio-auth";
  const KEY_SY = "aio-sync-v1"; // { uid: account whose data this browser holds, at: last good sync, epoch: last reset seen }
  const SYNC_KINDS = ["progress", "learn", "code", "problems"];
  const SY = Object.assign({ uid: null, at: 0, epoch: 0 }, readJSON(KEY_SY, {}));
  const saveSY = () => writeJSON(KEY_SY, SY);
  let sb = null, sbLoad = null, sbUser = null, recovering = false;
  const sync = { busy: false, again: false, timer: null, err: "", dirty: false, fresh: false };
  const siteURL = () => location.origin + location.pathname;
  const authInHash = () => /(^#|&)(access_token|error_description)=/.test(location.hash);
  const localBlob = (k) => (k === "progress" ? P : k === "learn" ? L : k === "code" ? CP : PR);
  const normOf = { progress: normP, learn: normL, code: normC, problems: normR };
  const mergeOf = { progress: (d, s) => mergeProgress(d, s).n, learn: mergeLearn, code: mergeCode, problems: mergeProb };
  const hasLocalData = () => Object.keys(P.q).length + P.hist.length + Object.keys(L.done).length + Object.keys(L.read || {}).length + Object.keys(CP.code).length + Object.keys(CP.done).length + Object.keys(PR.p).length > 0;

  function loadSb() {
    if (sbLoad) return sbLoad;
    sbLoad = new Promise((res, rej) => {
      const el = document.createElement("script");
      el.src = SB_LIB;
      el.onload = res;
      el.onerror = () => rej(new Error("Could not load the sign-in library."));
      document.head.appendChild(el);
    }).then(() => {
      sb = window.supabase.createClient(SB_URL, SB_KEY, { auth: { storageKey: SB_STORE, persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
      sb.auth.onAuthStateChange((ev, session) => setTimeout(() => onAuth(ev, session), 0));
      return sb;
    });
    sbLoad.catch(() => { sbLoad = null; });
    return sbLoad;
  }
  function onAuth(ev, session) {
    const u = session ? session.user : null;
    const was = sbUser && sbUser.id;
    sbUser = u;
    if (authInHash()) history.replaceState(null, "", location.pathname + location.search + (current === "practice" ? "#/practice" : "#/" + current));
    if (ev === "PASSWORD_RECOVERY") { recovering = true; acctModal(); }
    if (u && u.id !== was) signedIn(u);
    if (!u && was) { clearTimeout(sync.timer); sync.err = ""; }
    acctBtn();
    if (current === "progress") render();
  }
  async function signedIn(u) {
    if (SY.uid && SY.uid !== u.id && hasLocalData()) {
      const merge = await confirmModal({ title: "Progress from another account", body: "This browser holds progress from a different account. Add it to this account, or replace it with this account's progress?", ok: "Add it to this account", cancel: "Replace it" });
      if (!merge) wipeLocal();
    }
    if (SY.uid !== u.id) sync.fresh = true; // this browser's data predates the account: merge it, never wipe it
    SY.uid = u.id;
    saveSY();
    syncNow();
  }
  function wipeLocal() {
    P = { v: 1, q: {}, hist: [] };
    L = { done: {}, at: {}, read: {}, qz: {} };
    CP = { code: {}, done: {}, tried: {}, ct: {} };
    PR = { p: {}, code: {}, ct: {} };
    CT = null;
    writeJSON(KEY_P, P); writeJSON(KEY_L, L); writeJSON(KEY_C, CP); writeJSON(KEY_PR, PR); saveCT();
    updateBadge();
  }
  syncDirty = () => {
    if (!sbUser) return;
    sync.dirty = true;
    clearTimeout(sync.timer);
    sync.timer = setTimeout(syncNow, 4000);
    acctBtn();
  };
  async function syncNow() {
    clearTimeout(sync.timer);
    if (!sbUser || !sb) return;
    if (sync.busy) { sync.again = true; return; }
    sync.busy = true;
    sync.dirty = false;
    acctBtn();
    try {
      for (let tries = 0; ; tries++) {
        if (await syncOnce()) break;
        if (tries >= 3) throw new Error("Another device kept changing the data. Try again.");
      }
      sync.err = "";
      SY.at = Date.now();
      saveSY();
    } catch (e) {
      sync.err = errText(e);
      sync.dirty = true;
    } finally {
      sync.busy = false;
      acctBtn();
      if (document.querySelector(".acct")) acctModal();
      if (sync.again) { sync.again = false; syncNow(); }
    }
  }
  async function syncOnce() {
    const uid = sbUser.id;
    const { data: rows, error } = await sb.from("aio_sync").select("key,data,rev");
    if (error) throw error;
    const remote = {};
    for (const r of rows) remote[r.key] = r;
    // A reset on another device leaves {epoch} in the "meta" row; data here older than that reset is dropped.
    const epoch = remote.meta && isObj(remote.meta.data) && typeof remote.meta.data.epoch === "number" ? remote.meta.data.epoch : 0;
    if (epoch > SY.epoch) {
      if (!sync.fresh) { wipeLocal(); refreshView(); }
      SY.epoch = epoch;
      saveSY();
    }
    sync.fresh = false;
    let pulled = 0;
    for (const k of SYNC_KINDS) if (remote[k]) pulled += mergeOf[k](localBlob(k), remote[k].data);
    if (pulled) {
      writeJSON(KEY_P, P); writeJSON(KEY_L, L); writeJSON(KEY_C, CP); writeJSON(KEY_PR, PR);
      updateBadge();
      refreshView();
    }
    for (const k of SYNC_KINDS) {
      const r = remote[k];
      if (r && mergeOf[k](normOf[k](JSON.parse(JSON.stringify(r.data))), localBlob(k)) === 0) continue;
      if (!r && !mergeOf[k](normOf[k]({}), localBlob(k))) continue;
      if (r) {
        const { data, error: e2 } = await sb.from("aio_sync").update({ data: localBlob(k), rev: r.rev + 1, updated_at: new Date().toISOString() }).eq("user_id", uid).eq("key", k).eq("rev", r.rev).select("rev");
        if (e2) throw e2;
        if (!data.length) return false; // changed elsewhere since we read it: read again and merge
      } else {
        const { error: e2 } = await sb.from("aio_sync").insert({ user_id: uid, key: k, data: localBlob(k) });
        if (e2) { if (e2.code === "23505") return false; throw e2; }
      }
    }
    return true;
  }
  function refreshView() {
    if (document.querySelector(".modal-back")) return;
    const [a] = learnParts();
    const safe = ["practice", "review", "mistakes", "progress"].includes(current) || (current === "problems" && !probId) || (current === "contest" && !CT) || (current === "learn" && (!a || /^\d+$/.test(a))) || (current === "course" && !readSec);
    if (safe) render();
  }
  function errText(e) {
    const m = String((e && (e.message || e.error_description)) || e || "");
    if (/invalid login credentials/i.test(m)) return "Wrong email or password.";
    if (/email not confirmed/i.test(m)) return "Confirm your email first: open the link we sent you, then sign in.";
    if (/already registered|already been registered/i.test(m)) return "That email already has an account. Sign in instead.";
    if (/rate limit|too many/i.test(m)) return "Too many tries. Wait a few minutes and try again.";
    if (/password should be|weak password/i.test(m)) return m.replace(/\.$/, "") + ".";
    if (/failed to fetch|network|load failed|could not load/i.test(m)) return "Can't reach the sync server. Check your connection.";
    return m || "Something went wrong.";
  }
  const agoText = (t) => {
    if (!t) return "never";
    const s = Math.round((Date.now() - t) / 1000);
    if (s < 45) return "just now";
    if (s < 3600) return plural(Math.round(s / 60), "minute") + " ago";
    if (s < 86400) return plural(Math.round(s / 3600), "hour") + " ago";
    return fmtWhen(t);
  };

  const acctEl = document.getElementById("acct-btn");
  function acctBtn() {
    if (!acctEl) return;
    const st = !sbUser ? "" : sync.err ? "err" : sync.busy || sync.dirty ? "busy" : "ok";
    acctEl.dataset.st = st;
    const t = !sbUser ? "Sign in to sync your progress" : sync.err ? "Sync problem: " + sync.err : sync.busy ? "Syncing…" : `Signed in as ${sbUser.email}. Synced ${agoText(SY.at)}.`;
    acctEl.title = t;
    acctEl.setAttribute("aria-label", t);
  }
  if (acctEl) acctEl.addEventListener("click", () => acctModal());

  async function acctModal(msg) {
    const root = document.getElementById("modal-root");
    if (document.querySelector(".modal-back") && !document.querySelector(".acct")) return;
    if (!sb) {
      root.innerHTML = `<div class="modal-back"><div class="modal glass acct" role="dialog" aria-modal="true" aria-label="Account"><p class="muted">Loading…</p></div></div>`;
      try { await loadSb(); await sb.auth.getSession(); } catch (e) { root.innerHTML = ""; toast(errText(e)); return; }
    }
    let body;
    if (recovering && sbUser) {
      body = `<h3 id="acct-t">Set a new password</h3>
        <form class="acct-form" data-f="newpw" novalidate>
          <label class="acct-l">New password<input class="acct-in" type="password" name="pw" autocomplete="new-password" minlength="6" required></label>
          <div class="acct-msg" role="alert">${msg ? esc(msg) : ""}</div>
          <div class="row"><button type="button" class="btn btn-ghost" data-a="close">Cancel</button><button type="submit" class="btn btn-primary">Save password</button></div>
        </form>`;
    } else if (sbUser) {
      const st = sync.err ? `<span class="acct-err">Sync problem: ${esc(sync.err)}</span>` : sync.busy ? "Syncing…" : `Last synced ${agoText(SY.at)}.`;
      body = `<h3 id="acct-t">Account</h3>
        <p>Signed in as <b>${esc(sbUser.email)}</b>.<br>${st}</p>
        <p class="small muted">Answers, worked examples, reading and code sync to every browser you sign in on.</p>
        <div class="row"><button type="button" class="btn btn-ghost" data-a="signout">Sign out</button><button type="button" class="btn btn-primary" data-a="sync" ${sync.busy ? "disabled" : ""}>Sync now</button></div>`;
    } else {
      body = `<h3 id="acct-t">Sign in to sync</h3>
        <p class="small muted">Keep your progress on every device. New here? Enter an email and a password, then Create account.</p>
        <form class="acct-form" data-f="signin" novalidate>
          <label class="acct-l">Email<input class="acct-in" type="email" name="email" autocomplete="email" required></label>
          <label class="acct-l">Password<input class="acct-in" type="password" name="pw" autocomplete="current-password" minlength="6" required></label>
          <div class="acct-aux"><button type="button" class="linkbtn" data-a="forgot">Forgot password?</button></div>
          <div class="acct-msg" role="alert">${msg ? esc(msg) : ""}</div>
          <div class="row"><button type="button" class="btn btn-ghost" data-a="signup">Create account</button><button type="submit" class="btn btn-primary">Sign in</button></div>
        </form>`;
    }
    const prev = root.querySelector(".acct");
    const keep = prev && prev.querySelector('[name="email"]') ? prev.querySelector('[name="email"]').value : "";
    root.innerHTML = `<div class="modal-back"><div class="modal glass acct" role="dialog" aria-modal="true" aria-labelledby="acct-t">${body}</div></div>`;
    const back = root.firstElementChild;
    const em = back.querySelector('[name="email"]');
    if (em && keep) em.value = keep;
    const first = back.querySelector("input") || back.querySelector(".btn-primary");
    if (first) first.focus();
    const close = () => { root.innerHTML = ""; document.removeEventListener("keydown", onKey, true); recovering = false; };
    const onKey = (e) => { if (e.key === "Escape" && root.contains(back)) { e.preventDefault(); close(); } };
    document.addEventListener("keydown", onKey, true);
    const say = (t, good) => { const m = back.querySelector(".acct-msg"); if (m) { m.textContent = t; m.classList.toggle("good", !!good); } };
    const busy = (on) => back.querySelectorAll("button, input").forEach((b) => (b.disabled = on));
    const creds = () => {
      const f = back.querySelector("form");
      const email = f.email.value.trim(), pw = f.pw.value;
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { say("Enter your email address."); f.email.focus(); return null; }
      if (pw.length < 6) { say("Passwords have at least 6 characters."); f.pw.focus(); return null; }
      return { email, password: pw };
    };
    back.addEventListener("click", async (e) => {
      if (e.target === back) { close(); return; }
      const b = e.target.closest("[data-a]");
      if (!b) return;
      const a = b.dataset.a;
      if (a === "close") close();
      else if (a === "sync") syncNow();
      else if (a === "signout") {
        busy(true);
        await syncNow();
        await sb.auth.signOut({ scope: "local" });
        close();
        toast("Signed out. Your progress stays in this browser.");
      } else if (a === "signup") {
        const c = creds();
        if (!c) return;
        busy(true);
        const { data, error } = await sb.auth.signUp({ email: c.email, password: c.password, options: { emailRedirectTo: siteURL() } });
        busy(false);
        if (error) say(errText(error));
        else if (data.session) close();
        else if (data.user && Array.isArray(data.user.identities) && !data.user.identities.length) say("That email already has an account. Sign in instead.");
        else say(`Check ${c.email} for a confirmation link, then sign in here.`, true);
      } else if (a === "forgot") {
        const f = back.querySelector("form");
        const email = f.email.value.trim();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { say("Enter your email first, then press Forgot password."); f.email.focus(); return; }
        busy(true);
        const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: siteURL() });
        busy(false);
        say(error ? errText(error) : "If that email has an account, a reset link is on its way.", !error);
      }
    });
    back.addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = e.target;
      if (f.dataset.f === "signin") {
        const c = creds();
        if (!c) return;
        busy(true);
        const { error } = await sb.auth.signInWithPassword(c);
        busy(false);
        if (error) say(errText(error));
        else { close(); toast("Signed in. Syncing your progress…"); }
      } else if (f.dataset.f === "newpw") {
        const pw = f.pw.value;
        if (pw.length < 6) { say("Passwords have at least 6 characters."); return; }
        busy(true);
        const { error } = await sb.auth.updateUser({ password: pw });
        busy(false);
        if (error) say(errText(error));
        else { close(); toast("Password changed."); }
      }
    });
  }
  async function wipeCloud() {
    if (!sbUser || !sb) return;
    const uid = sbUser.id, epoch = Date.now();
    const { error } = await sb.from("aio_sync").upsert({ user_id: uid, key: "meta", data: { epoch }, updated_at: new Date().toISOString() });
    if (error) throw error;
    const { error: e2 } = await sb.from("aio_sync").delete().eq("user_id", uid).neq("key", "meta");
    if (e2) throw e2;
    SY.epoch = epoch;
    saveSY();
  }
  document.addEventListener("visibilitychange", () => {
    if (!sbUser) return;
    if (document.visibilityState === "hidden" && sync.dirty) syncNow();
    if (document.visibilityState === "visible" && Date.now() - SY.at > 60000) syncNow();
  });
  window.addEventListener("online", () => { if (sbUser) syncNow(); });
  {
    const m = location.hash.match(/(?:^#|&)error_description=([^&]*)/);
    if (m) {
      const t = decodeURIComponent(m[1].replace(/\+/g, " "));
      history.replaceState(null, "", location.pathname + location.search + "#/practice");
      setTimeout(() => toast(/expired|invalid/i.test(t) ? "That email link has expired. Ask for a new one." : t), 300);
    }
    let stored = false;
    try { stored = !!localStorage.getItem(SB_STORE); } catch (e) { /* no storage */ }
    if (stored || authInHash()) loadSb().catch(() => {});
    acctBtn();
  }

  // ------------------------------------------------------------ actions
  function curItem() { return S && S.items[S.i]; }
  function choose(d) {
    const it = curItem();
    if (!it || it.done) return;
    const q = BY_ID.get(it.id);
    if (q.type === "fill" || d >= it.perm.length) return;
    const orig = it.perm[d];
    if (q.type === "mcq") it.ans = it.ans && it.ans[0] === orig && S.feedback === "end" ? [] : [orig];
    else {
      const set = new Set(it.ans || []);
      set.has(orig) ? set.delete(orig) : set.add(orig);
      it.ans = [...set].sort((a, b) => a - b);
    }
    saveS();
    render();
  }
  function check() {
    const it = curItem();
    if (!it || it.done || !hasAnswer(it)) return;
    const q = BY_ID.get(it.id);
    it.ok = grade(q, it);
    it.done = true;
    record(q.id, it.ok, it.hint);
    saveP();
    saveS();
    render();
  }
  function next() {
    if (!S) return;
    if (S.i < S.items.length - 1) {
      S.i++;
      saveS();
      render(true);
      window.scrollTo({ top: 0 });
    } else if (S.feedback === "instant") finishSession();
    else submitTest(false);
  }
  function primary() {
    const it = curItem();
    if (!it) return;
    if (S.feedback === "instant") {
      if (it.done) next();
      else if (hasAnswer(it)) check();
    } else next();
  }

  const ACTIONS = {
    calc() { calcToggle(); },
    "cell-run"(el) { runCell(+el.dataset.k); },
    "cell-reset"(el) {
      const sec = secData(readSec);
      const k = +el.dataset.k;
      if (!sec) return;
      delete rsOf(readSec).code[k];
      const cell = el.closest(".cell");
      const ta = cell.querySelector("textarea");
      ta.value = sec.cells[k].code;
      if (ta.classList.contains("md-ta")) mdEdited(ta);
      else { syncEditor(ta); cellEdited(ta); }
      el.hidden = true;
    },
    "read-runall"() { runAllCells(); },
    "nb-restart"(el) { restartNotebook(+el.dataset.g); },
    "read-at"(el, e) {
      e.preventDefault();
      history.replaceState(null, "", el.getAttribute("href"));
      scrollToAt(el.dataset.at);
    },
    "read-retry"() { const t = READ_SEC[readSec]; if (t && t.unit) { const box = document.getElementById("read-load"); if (box) box.textContent = "Loading…"; whenUnit(t.unit); return; } const n = t ? t.ch : +learnParts()[0]; if (n) { const box = document.getElementById("read-load"); if (box) box.textContent = "Loading…"; whenRead(n); } },
    rv(el) {
      const body = el.nextElementSibling;
      if (!body) return;
      body.hidden = !body.hidden;
      el.textContent = el.textContent.replace(/^(Show|Hide)/, body.hidden ? "Show" : "Hide");
      el.classList.toggle("is-open", !body.hidden);
    },
    "qz-pick"(el) {
      const sec = secData(readSec);
      const k = +el.dataset.q, i = +el.dataset.i;
      const q = sec && sec.qz[k];
      if (!q) return;
      const st = qzState(k);
      if (st.done) return;
      st.tried = st.tried || [];
      if (i === q.correct) { st.done = true; st.first = st.tried.length === 0; }
      st.tried.push(i);
      saveL();
      paintQz(k);
    },
    "qz-check"(el) { qzCheckNum(+el.dataset.q); },
    "qz-show"(el) {
      const st = qzState(+el.dataset.q);
      st.done = true;
      st.first = false;
      st.shown = true;
      saveL();
      paintQz(+el.dataset.q);
    },
    pref(el) {
      const k = el.dataset.pref;
      const v = el.dataset.val;
      U[k] = typeof PREF_DEFAULT[k] === "number" ? Number(v) : v;
      saveU();
      render();
    },
    cround(el) {
      const r = Number(el.dataset.val);
      if (r === U.contestRound) return;
      U.contestRound = r;
      U.contestChs = ROUND_CHS[r].slice();
      saveU();
      render();
    },
    chip(el) {
      const k = el.dataset.pref;
      const raw = el.dataset.val;
      const v = /^\d+$/.test(raw) ? Number(raw) : raw;
      const arr = U[k];
      const i = arr.indexOf(v);
      if (i >= 0) {
        if (arr.length === 1) return toast("Keep at least one selected.");
        arr.splice(i, 1);
      } else arr.push(v);
      saveU();
      render();
    },
    open(el) {
      const k = el.dataset.k;
      const i = U.open.indexOf(k);
      i >= 0 ? U.open.splice(i, 1) : U.open.push(k);
      saveU();
      render();
    },
    sel(el) {
      const leaves = scopeLeaves(el.dataset.scope);
      const sel = new Set(U.sel);
      setScope(el.dataset.scope, !leaves.every((l) => sel.has(l)));
    },
    "sel-all"() { U.sel = LEAVES.map((l) => l.id); saveU(); render(); },
    "sel-none"() { U.sel = []; saveU(); render(); },
    "start-practice"() { startPractice(); },
    "learn-practice"(el) {
      const [kind, id] = el.dataset.scope.split(":");
      startPractice(scopeLeaves(el.dataset.scope), kind === "ch" ? `Chapter ${id}` : `§${id} ${SEC[id].title}`);
    },
    lpick(el) {
      const st = exState(walkId);
      if (st.log[st.open]) return;
      st.cur = +el.dataset.i;
      if (st.miss[st.open]) st.miss[st.open].last = false;
      saveL();
      render();
    },
    lcheck() { lcheck(); },
    crun() { pyRun("run"); },
    ccheck() { pyRun("check"); },
    chint() { const s = cs(codeId); s.hint = !s.hint; renderCodeExtra(); },
    csol() { const s = cs(codeId); s.sol = !s.sol; renderCodeExtra(); renderCodeRes(); if (s.sol) document.getElementById("code-extra").scrollIntoView({ behavior: "smooth", block: "nearest" }); },
    async creset() {
      const ok = await confirmModal({ title: "Reset the code?", body: "Your code for this exercise is replaced by the starter code.", ok: "Reset", danger: true });
      if (!ok) return;
      setCode(codeId, null); // a dated blank, so sync does not bring the old code back
      saveC();
      Object.assign(cs(codeId), { out: "", res: null, fatal: null, status: "" });
      render();
    },
    async cuse() {
      const ok = await confirmModal({ title: "Replace your code?", body: "The editor will contain the reference solution instead of your code.", ok: "Replace" });
      if (!ok) return;
      setCode(codeId, CX[codeId].solution);
      saveC();
      render();
    },
    lreveal() { lreveal(); },
    lnext() { lnext(); },
    async lrestart() {
      L.at[walkId] = { open: 0, log: [], miss: {}, cur: null };
      saveL();
      render();
      window.scrollTo({ top: 0 });
    },
    "start-review": startReview,
    "start-mistakes": startMistakes,
    "start-contest": startContest,
    "start-coding": startCoding,
    cpart(el) {
      const v = Number(el.dataset.val);
      if (v === U.contestPart) return;
      U.contestPart = v;
      saveU();
      render();
    },
    "ct-task"(el) {
      if (!CT || CT.submitted) return;
      ctFlush();
      CT.i = Math.max(0, Math.min(CT.ids.length - 1, Number(el.dataset.val)));
      saveCT();
      render();
      window.scrollTo({ top: 0 });
    },
    "ct-run"() { ctRun("run"); },
    "ct-sample"() { ctRun("sample"); },
    async "ct-reset"() {
      if (!CT || CT.submitted) return;
      const ok = await confirmModal({ title: "Reset this task?", body: "Your code for this task goes back to the starter code.", ok: "Reset", danger: true });
      if (!ok) return;
      const id = CT.ids[CT.i];
      delete CT.code[id];
      delete CT.sample[id];
      CS["ct:" + id] = {};
      saveCT();
      render();
    },
    async "ct-submit"() {
      if (!CT || CT.submitted) return;
      ctFlush();
      const left = CT.deadline - Date.now();
      const untouched = CT.ids.filter((id) => CT.code[id] == null || CT.code[id] === CX[id].starter).length;
      const ok = await confirmModal({
        title: "Submit your code?",
        body: `${left > 0 ? fmtClock(left) + " is left. " : ""}${untouched ? `${plural(untouched, "task")} still ${untouched === 1 ? "has" : "have"} the starter code. ` : ""}All tests run on your final code.`,
        ok: "Submit",
      });
      if (!ok || !CT || CT.submitted) return;
      CT.submitted = Date.now();
      saveCT();
      render();
    },
    async "ct-discard"() {
      const ok = await confirmModal({ title: "Discard this coding round?", body: "Your code for these tasks will be lost.", ok: "Discard", danger: true });
      if (!ok) return;
      CT = null;
      saveCT();
      render();
    },
    "ct-new"() {
      CT = null;
      saveCT();
      U.contestPart = 2;
      saveU();
      location.hash = "#/contest";
    },
    resume() { location.hash = "#/quiz"; },
    async discard() {
      const ok = await confirmModal({ title: "Discard this session?", body: "Answers you already checked stay in your progress. Unchecked answers are dropped.", ok: "Discard", danger: true });
      if (!ok) return;
      S = null;
      saveS();
      render();
    },
    choose(el) { choose(+el.dataset.d); },
    hint() {
      const it = curItem();
      if (!it || it.done || S.mode === "contest") return;
      it.hint = true;
      saveS();
      render();
    },
    check,
    next,
    prev() {
      if (S.i > 0) { S.i--; saveS(); render(true); window.scrollTo({ top: 0 }); }
    },
    goto(el) { S.i = +el.dataset.k; saveS(); render(true); },
    flag() { const it = curItem(); it.flag = !it.flag; saveS(); render(); },
    clear() { const it = curItem(); it.ans = null; saveS(); render(); },
    submit() { submitTest(false); },
    async end() {
      const answered = S.items.filter((it) => it.done).length;
      if (!answered) {
        const ok = await confirmModal({ title: "Leave this session?", body: "You have not checked any answers yet.", ok: "Leave", danger: true });
        if (!ok) return;
        const mode = S.mode;
        S = null;
        saveS();
        location.hash = "#/" + mode;
        return;
      }
      const ok = await confirmModal({ title: "End the session now?", body: `You have checked ${answered} of ${S.items.length}. The rest will be marked as skipped.`, ok: "End session" });
      if (ok) finishSession();
    },
    retry() {
      const qs = S.items.filter((it) => it.ok !== true).map((it) => BY_ID.get(it.id));
      makeSession(S.mode === "contest" ? "practice" : S.mode, "Retry missed questions", shuffle(qs), "instant");
    },
    rfilter(el) {
      const miss = el.dataset.val === "miss";
      el.parentElement.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === el)));
      app.querySelectorAll(".ritem").forEach((d) => (d.hidden = miss && d.dataset.st === "ok"));
    },
    account() { acctModal(); },
    export: exportData,
    import() { document.getElementById("import-file").click(); },
    async reset() {
      const acct = sbUser ? ` It also clears your account (${esc(sbUser.email)}) and every device signed in to it.` : "";
      const ok = await confirmModal({ title: "Reset all progress?", body: `This erases every answer record, your mistake list, your session history, your worked-example, reading and problem progress and your saved code in this browser.${acct} Export first if you might want it back.`, ok: "Reset", danger: true });
      if (!ok) return;
      if (sbUser) {
        try { await wipeCloud(); } catch (e) { toast("Could not clear your account: " + errText(e)); return; }
      }
      wipeLocal();
      render();
      toast("Progress reset.");
    },
  };

  Object.assign(ACTIONS, PROB_ACTIONS);

  app.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.matches && e.target.matches("input[data-qnum]")) { e.preventDefault(); qzCheckNum(+e.target.dataset.qnum); }
  });
  app.addEventListener("input", (e) => {
    const t = e.target;
    if (t.matches && t.matches("input[data-qnum]") && t.classList.contains("is-wrong")) t.classList.remove("is-wrong");
  });
  app.addEventListener("click", (e) => {
    const a = e.target.closest("a.xref");
    if (a && readSec) {
      const m = a.getAttribute("href").match(/^#\/(?:learn\/read|course)\/([\w.]+)\?at=([\w.-]+)$/);
      if (m && m[1] === readSec) { e.preventDefault(); history.replaceState(null, "", a.getAttribute("href")); scrollToAt(m[2]); return; }
    }
  });
  app.addEventListener("click", (e) => {
    const el = e.target.closest("[data-act]");
    if (!el || !app.contains(el) || el.disabled) return;
    const fn = ACTIONS[el.dataset.act];
    if (!fn) return;
    if (el.tagName !== "A") e.preventDefault();
    fn(el, e);
  });
  app.addEventListener("change", (e) => {
    const t = e.target;
    if (t.matches("input[data-scope]")) setScope(t.dataset.scope, t.checked);
    else if (t.matches("input[data-pref]")) { U[t.dataset.pref] = t.checked; saveU(); render(); }
    else if (t.id === "import-file") { importFile(t.files[0]); t.value = ""; }
  });
  app.addEventListener("input", (e) => {
    const t = e.target;
    if (t.matches("input[data-lnum]") && walkId) {
      const st = exState(walkId);
      st.cur = t.value;
      if (st.miss[st.open] && st.miss[st.open].last) {
        st.miss[st.open].last = false;
        t.classList.remove("is-wrong");
        const msg = t.closest(".lstep").querySelector(".lmsg");
        if (msg) msg.remove();
      }
      saveL();
      const chk = app.querySelector('[data-act="lcheck"]');
      if (chk) chk.disabled = !t.value.trim();
      return;
    }
    if (!t.matches("input[data-fill]")) return;
    const v = t.value.replace(/\D/g, "").slice(0, 3);
    if (t.value !== v) t.value = v;
    const it = curItem();
    if (!it || it.done) return;
    it.ans = v === "" ? null : v;
    saveS();
    const chk = app.querySelector('[data-act="check"]');
    if (chk) chk.disabled = !hasAnswer(it);
    const pal = app.querySelector(`.palette [data-k="${S.i}"]`);
    if (pal) pal.classList.toggle("answered", hasAnswer(it));
  });
  app.addEventListener("toggle", (e) => {
    const d = e.target;
    if (d.matches && d.matches("details.ritem") && d.open && !d.dataset.ready) {
      d.dataset.ready = "1";
      fillReview(d);
    }
  }, true);

  document.addEventListener("keydown", (e) => {
    if (current === "learn" && walkId) {
      if (document.querySelector(".modal-back") || e.metaKey || e.ctrlKey || e.altKey) return;
      const e2 = EX[walkId];
      const st = exState(walkId);
      const v = e2.steps[st.open];
      if (e.key === "Enter") {
        if (e.target.closest && (e.target.closest(".topbar") || e.target.closest("a, button:not([data-act])"))) return;
        e.preventDefault();
        if (!st.log[st.open]) (v.kind === "think" ? lreveal() : lcheck());
        else if (st.open < e2.steps.length - 1) lnext();
        return;
      }
      if (e.target.matches && e.target.matches("input, textarea")) return;
      const d = "abcdef".indexOf(e.key.toLowerCase());
      if (d >= 0 && e.key.length === 1 && v && v.kind === "pick" && !st.log[st.open] && d < v.choices.length) {
        const tried = (st.miss[st.open] && st.miss[st.open].tried) || [];
        if (tried.includes(d)) return;
        e.preventDefault();
        ACTIONS.lpick({ dataset: { i: d } });
      }
      return;
    }
    if (current !== "quiz" || !S || S.finished) return;
    if (document.querySelector(".modal-back")) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const inInput = e.target.matches && e.target.matches("input, textarea");
    if (e.key === "Enter") {
      if (e.target.closest && e.target.closest(".topbar")) return;
      e.preventDefault();
      primary();
      return;
    }
    if (inInput) return;
    const it = curItem();
    const k = e.key.toLowerCase();
    if (S.feedback === "end" && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
      e.preventDefault();
      e.key === "ArrowRight" ? (S.i < S.items.length - 1 && ACTIONS.goto({ dataset: { k: S.i + 1 } })) : ACTIONS.prev();
      return;
    }
    if (k === "h" && S.mode !== "contest") { ACTIONS.hint(); return; }
    const d = "abcdef".indexOf(k) >= 0 ? "abcdef".indexOf(k) : "123456".indexOf(k);
    if (d >= 0 && k.length === 1 && it && !it.done) {
      const q = BY_ID.get(it.id);
      if (q.type === "fill") {
        const inp = app.querySelector("input[data-fill]");
        if (inp && /\d/.test(k)) { inp.focus(); }
        return;
      }
      e.preventDefault();
      choose(d);
    }
  });

  // ------------------------------------------------------------ boot
  updateBadge();
  if (!location.hash) history.replaceState(null, "", "#/practice");
  route();
})();
