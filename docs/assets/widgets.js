/* Interactive figures for the reading pages. Each widget mounts into <div class="wdg" data-w="name" data-p="{json}">. */
(() => {
  "use strict";
  const NS = "http://www.w3.org/2000/svg";
  const svgEl = (tag, attrs, parent) => {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs || {}) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const tex = (s, display) => {
    if (!window.katex) return esc(s);
    try { return window.katex.renderToString(s, { throwOnError: false, displayMode: !!display }); } catch (e) { return esc(s); }
  };
  const num = (x, d = 2) => {
    if (!Number.isFinite(x)) return x > 0 ? "\\infty" : "-\\infty";
    const v = Math.abs(x) < 0.5 * 10 ** -d ? 0 : x;
    return String(+v.toFixed(d));
  };
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const snap = (x, s) => (s ? Math.round(x / s) * s : x);
  const vec = (v, d = 2) => `(${v.map((x) => num(x, d)).join(",\\ ")})`;
  // "a x" with a written the way people write it: x, -x, 2x
  const term = (a, x, first) => {
    const s = num(Math.abs(a));
    const body = s === "1" ? x : s === "0" ? `0${x}` : `${s}${x}`;
    return first ? `${a < 0 ? "-" : ""}${body}` : `${a < 0 ? "-" : "+"} ${body}`;
  };
  const div = (cls, html) => { const d = document.createElement("div"); if (cls) d.className = cls; if (html != null) d.innerHTML = html; return d; };

  // ---- a coordinate plane with draggable points
  function Plane(host, o = {}) {
    const xlim = o.xlim || [-4, 4], ylim = o.ylim || [-4, 4];
    const W = o.w || 360, H = Math.round((W * (ylim[1] - ylim[0])) / (xlim[1] - xlim[0]));
    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, class: "wplane", role: "img" }, host);
    if (o.label) svg.setAttribute("aria-label", o.label);
    const X = (x) => ((x - xlim[0]) / (xlim[1] - xlim[0])) * W;
    const Y = (y) => H - ((y - ylim[0]) / (ylim[1] - ylim[0])) * H;
    const inv = (px, py) => [xlim[0] + (px / W) * (xlim[1] - xlim[0]), ylim[0] + ((H - py) / H) * (ylim[1] - ylim[0])];
    const grid = svgEl("g", { class: "wgrid" }, svg);
    if (o.grid !== false) {
      const step = o.step || 1;
      for (let x = Math.ceil(xlim[0] / step) * step; x <= xlim[1] + 1e-9; x += step) svgEl("line", { x1: X(x), x2: X(x), y1: 0, y2: H, class: Math.abs(x) < 1e-9 ? "wax" : "wgl" }, grid);
      for (let y = Math.ceil(ylim[0] / step) * step; y <= ylim[1] + 1e-9; y += step) svgEl("line", { y1: Y(y), y2: Y(y), x1: 0, x2: W, class: Math.abs(y) < 1e-9 ? "wax" : "wgl" }, grid);
    }
    const layer = svgEl("g", {}, svg);
    const top = svgEl("g", {}, svg);
    const P = {
      svg, X, Y, inv, W, H, xlim, ylim, layer, top,
      clear() { layer.textContent = ""; },
      line(a, b, cls) { return svgEl("line", { x1: X(a[0]), y1: Y(a[1]), x2: X(b[0]), y2: Y(b[1]), class: cls || "wl" }, layer); },
      // an infinite line through p with direction d, clipped to the view
      ray(p, d, cls) {
        const L = 4 * Math.max(xlim[1] - xlim[0], ylim[1] - ylim[0]);
        const n = Math.hypot(d[0], d[1]) || 1;
        return P.line([p[0] - (L * d[0]) / n, p[1] - (L * d[1]) / n], [p[0] + (L * d[0]) / n, p[1] + (L * d[1]) / n], cls);
      },
      poly(pts, cls) { return svgEl("polygon", { points: pts.map((p) => `${X(p[0])},${Y(p[1])}`).join(" "), class: cls || "wfill" }, layer); },
      path(pts, cls, closed) { return svgEl("path", { d: pts.map((p, i) => `${i ? "L" : "M"}${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join("") + (closed ? "Z" : ""), class: cls || "wl" }, layer); },
      dot(p, cls, r) { return svgEl("circle", { cx: X(p[0]), cy: Y(p[1]), r: r || 3.5, class: cls || "wdot" }, layer); },
      text(p, s, cls, dx, dy) { const t = svgEl("text", { x: X(p[0]) + (dx || 0), y: Y(p[1]) + (dy || 0), class: cls || "wtx" }, layer); t.textContent = s; return t; },
      // a label just beyond the tip of the arrow from the origin to p
      tip(p, s, cls) {
        const n = Math.hypot(p[0], p[1]) || 1, ux = p[0] / n, uy = p[1] / n;
        const t = svgEl("text", { x: X(p[0]) + ux * 13, y: Y(p[1]) - uy * 13 + 4.5, class: (cls || "wtx"), "text-anchor": ux < -0.35 ? "end" : ux > 0.35 ? "start" : "middle" }, layer);
        t.textContent = s;
        return t;
      },
      arrow(a, b, cls) {
        const g = svgEl("g", { class: "warr " + (cls || "") }, layer);
        const x1 = X(a[0]), y1 = Y(a[1]), x2 = X(b[0]), y2 = Y(b[1]);
        const len = Math.hypot(x2 - x1, y2 - y1);
        if (len < 1) return g;
        const ux = (x2 - x1) / len, uy = (y2 - y1) / len, hl = Math.min(10, len * 0.6), hw = hl * 0.5;
        svgEl("line", { x1, y1, x2: x2 - ux * hl * 0.8, y2: y2 - uy * hl * 0.8 }, g);
        svgEl("path", { d: `M${x2},${y2}L${x2 - ux * hl - uy * hw},${y2 - uy * hl + ux * hw}L${x2 - ux * hl + uy * hw},${y2 - uy * hl - ux * hw}Z` }, g);
        return g;
      },
      // a draggable handle; get() returns the point, set(p) receives the new point
      handle(get, set, cls, s) {
        const g = svgEl("g", { class: "whandle " + (cls || ""), tabindex: "0" }, top);
        svgEl("circle", { r: 17, class: "whit" }, g);
        svgEl("circle", { r: 6.5, class: "wknob" }, g);
        const place = () => { const p = get(); g.setAttribute("transform", `translate(${X(p[0])},${Y(p[1])})`); };
        const toPlane = (ev) => {
          const pt = svg.createSVGPoint();
          pt.x = ev.clientX; pt.y = ev.clientY;
          const q = pt.matrixTransform(svg.getScreenCTM().inverse());
          const [x, y] = inv(q.x, q.y);
          return [clamp(snap(x, s), xlim[0], xlim[1]), clamp(snap(y, s), ylim[0], ylim[1])];
        };
        g.addEventListener("pointerdown", (ev) => {
          ev.preventDefault();
          g.setPointerCapture(ev.pointerId);
          g.classList.add("is-drag");
          const move = (e2) => { set(toPlane(e2)); };
          const up = () => {
            g.classList.remove("is-drag");
            g.removeEventListener("pointermove", move);
            g.removeEventListener("pointerup", up);
            g.removeEventListener("pointercancel", up);
          };
          g.addEventListener("pointermove", move);
          g.addEventListener("pointerup", up);
          g.addEventListener("pointercancel", up);
        });
        g.addEventListener("keydown", (e) => {
          const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
          if (!d) return;
          e.preventDefault();
          const p = get(), st = s || 0.1;
          set([clamp(p[0] + d[0] * st, xlim[0], xlim[1]), clamp(p[1] + d[1] * st, ylim[0], ylim[1])]);
        });
        place();
        return { place, g };
      },
    };
    return P;
  }

  function slider(label, min, max, step, value, onInput, fmt) {
    const wrap = div("wsl");
    wrap.innerHTML = `<label><span class="wsl-l">${label}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${value}"><output></output></label>`;
    const inp = wrap.querySelector("input"), out = wrap.querySelector("output");
    const show = () => { out.innerHTML = fmt ? fmt(+inp.value) : num(+inp.value); };
    inp.addEventListener("input", () => { show(); onInput(+inp.value); });
    show();
    return { el: wrap, set(v) { inp.value = v; show(); }, get: () => +inp.value };
  }
  function buttons(list, onClick, cls) {
    const row = div("wbtns" + (cls ? " " + cls : ""));
    list.forEach(([key, label]) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "btn btn-sm";
      b.dataset.k = key;
      b.innerHTML = label;
      b.addEventListener("click", () => onClick(key, b));
      row.appendChild(b);
    });
    return row;
  }
  const setPressed = (row, key) => row.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.k === key)));

  const W = {};

  // ---- names and objects (Python's memory model), stepped through frame by frame
  W.memory = (root, p) => {
    const frames = p.frames || [];
    let i = 0;
    root.classList.add("wmem");
    const code = div("wmem-code");
    code.innerHTML = `<pre class="code"><code>${(p.code || []).map((l, k) => `<span class="wl-line" data-l="${k}">${esc(l)}</span>`).join("\n")}</code></pre>`;
    const pic = div("wmem-pic");
    const note = div("wnote");
    const ctr = div("wctl");
    const back = Object.assign(document.createElement("button"), { type: "button", className: "btn btn-sm", textContent: "Back" });
    const next = Object.assign(document.createElement("button"), { type: "button", className: "btn btn-sm btn-primary", textContent: "Run next line" });
    const reset = Object.assign(document.createElement("button"), { type: "button", className: "btn btn-sm btn-ghost", textContent: "Start over" });
    const pos = div("wpos");
    ctr.append(back, next, reset, pos);
    const grid = div("wmem-grid");
    grid.append(code, pic);
    root.append(grid, note, ctr);
    back.onclick = () => { if (i > 0) { i--; draw(); } };
    next.onclick = () => { if (i < frames.length - 1) { i++; draw(); } };
    reset.onclick = () => { i = 0; draw(); };
    function draw() {
      const f = frames[i], prev = frames[i - 1];
      code.querySelectorAll(".wl-line").forEach((s) => {
        const l = +s.dataset.l;
        s.className = "wl-line" + (l === f.line ? " is-cur" : l > f.line ? " is-later" : "");
      });
      const objs = f.objs, names = f.names;
      const prevObj = {};
      if (prev) prev.objs.forEach(([id, v]) => (prevObj[id] = v));
      const inner = new Set();
      objs.forEach(([, v]) => v.forEach((x) => { if (typeof x === "string" && x[0] === "@") inner.add(x.slice(1)); }));
      const CW = 34, CH = 28, NX = 6, NW = 58, OX = 118;
      const pos = {};
      let y = 10;
      for (const [id, v] of objs) {
        const nNames = names.filter((n) => n[1] === id).length;
        const rowH = Math.max(CH + 16, nNames * 32 + 8);
        const x = inner.has(id) ? OX + 70 : OX;
        pos[id] = { x, y: y + (rowH - CH) / 2, w: Math.max(1, v.length) * CW, v };
        y += rowH;
      }
      const H = y + 6, Wd = Math.max(320, ...Object.values(pos).map((q) => q.x + q.w + 12));
      pic.textContent = "";
      const svg = svgEl("svg", { viewBox: `0 0 ${Wd} ${H}`, class: "wmem-svg" }, pic);
      const arrows = svgEl("g", { class: "wmem-arr" }, svg);
      const arrowTo = (x1, y1, x2, y2) => {
        const mx = (x1 + x2) / 2;
        svgEl("path", { d: `M${x1},${y1} C${mx},${y1} ${x2 - 30},${y2} ${x2 - 7},${y2}` }, arrows);
        svgEl("path", { d: `M${x2},${y2} l-8,-4.5 l0,9 Z`, class: "head" }, arrows);
      };
      // objects
      for (const [id, v] of objs) {
        const q = pos[id];
        const g = svgEl("g", { class: "wobj" }, svg);
        const old = prevObj[id];
        v.forEach((x, k) => {
          const changed = prev && (!old || JSON.stringify(old[k]) !== JSON.stringify(x));
          svgEl("rect", { x: q.x + k * CW, y: q.y, width: CW, height: CH, class: "wcell" + (changed ? " is-new" : "") }, g);
          if (typeof x === "string" && x[0] === "@") {
            svgEl("circle", { cx: q.x + k * CW + CW / 2, cy: q.y + CH / 2, r: 3.5, class: "wref" }, g);
            const t = pos[x.slice(1)];
            if (t) {
              const sx = q.x + k * CW + CW / 2, sy = q.y + CH / 2;
              svgEl("path", { d: `M${sx},${sy} C${sx},${t.y + CH / 2} ${t.x - 34},${t.y + CH / 2} ${t.x - 7},${t.y + CH / 2}` }, arrows);
              svgEl("path", { d: `M${t.x},${t.y + CH / 2} l-8,-4.5 l0,9 Z`, class: "head" }, arrows);
            }
          } else {
            const t = svgEl("text", { x: q.x + k * CW + CW / 2, y: q.y + CH / 2 + 4.5, class: "wcv" }, g);
            t.textContent = String(x);
          }
        });
        if (!v.length) svgEl("rect", { x: q.x, y: q.y, width: CW, height: CH, class: "wcell" }, g);
        const lab = svgEl("text", { x: q.x, y: q.y - 4, class: "wol" }, g);
        lab.textContent = "list";
      }
      // names
      const byObj = {};
      for (const [nm, id] of names) {
        const q = pos[id];
        const k = (byObj[id] = (byObj[id] || 0) + 1) - 1;
        const cnt = names.filter((n) => n[1] === id).length;
        const ny = q.y + CH / 2 - ((cnt - 1) * 32) / 2 + k * 32;
        const g = svgEl("g", { class: "wname" }, svg);
        svgEl("rect", { x: NX, y: ny - 13, width: NW, height: 26, rx: 8 }, g);
        const t = svgEl("text", { x: NX + NW / 2, y: ny + 4.5 }, g);
        t.textContent = nm;
        arrowTo(NX + NW, ny, q.x, q.y + CH / 2);
      }
      note.innerHTML = f.note ? esc(f.note) : "&nbsp;";
      ctr.querySelector(".wpos").textContent = `Line ${f.line + 1} of ${(p.code || []).length}`;
      back.disabled = i === 0;
      next.disabled = i === frames.length - 1;
    }
    draw();
  };

  // ---- linear combinations, span and coordinates in a basis
  W.lincomb = (root, p) => {
    let u = p.u || [2, 1], v = p.v || [1, 2], c1 = p.c ? p.c[0] : 1, c2 = p.c ? p.c[1] : 1;
    const host = div("wfig-plane");
    const side = div("wside");
    root.append(host, side);
    const P = Plane(host, { xlim: [-5, 5], ylim: [-5, 5], label: "Linear combination of u and v" });
    const read = div("wread");
    const s1 = slider(tex("c_1"), -3, 3, 0.1, c1, (x) => { c1 = x; draw(); });
    const s2 = slider(tex("c_2"), -3, 3, 0.1, c2, (x) => { c2 = x; draw(); });
    const sw = div("wtog", `<label><input type="checkbox" ${p.grid === false ? "" : "checked"}> Show the grid of combinations</label>`);
    const tog = sw.querySelector("input");
    tog.onchange = draw;
    side.append(s1.el, s2.el, sw, read);
    const hu = P.handle(() => u, (q) => { u = q; draw(); }, "h1", 0.5);
    const hv = P.handle(() => v, (q) => { v = q; draw(); }, "h2", 0.5);
    function draw() {
      P.clear();
      const det = u[0] * v[1] - u[1] * v[0];
      const indep = Math.abs(det) > 1e-9;
      if (tog.checked) {
        if (indep) for (let k = -8; k <= 8; k++) { P.ray([k * v[0], k * v[1]], u, "wspan"); P.ray([k * u[0], k * u[1]], v, "wspan"); }
        else if (Math.hypot(...u) + Math.hypot(...v) > 0) P.ray([0, 0], Math.hypot(...u) > 1e-9 ? u : v, "wspan-line");
      }
      const a = [c1 * u[0], c1 * u[1]], b = [c2 * v[0], c2 * v[1]], w = [a[0] + b[0], a[1] + b[1]];
      P.poly([[0, 0], a, w, b], "wpar");
      P.line(a, w, "wl-d"); P.line(b, w, "wl-d");
      P.arrow([0, 0], a, "c1"); P.arrow([0, 0], b, "c2");
      P.arrow([0, 0], u, "a1"); P.arrow([0, 0], v, "a2");
      P.arrow([0, 0], w, "a3");
      P.tip(u, "u", "wtx t1"); P.tip(v, "v", "wtx t2");
      if (Math.hypot(w[0] - u[0], w[1] - u[1]) > 0.6 && Math.hypot(w[0] - v[0], w[1] - v[1]) > 0.6) P.tip(w, "c₁u + c₂v", "wtx t3");
      hu.place(); hv.place();
      read.innerHTML = `<div>${tex(`c_1\\mathbf{u} + c_2\\mathbf{v} = ${num(c1, 1)}${vec(u, 1)} ${c2 < 0 ? "-" : "+"} ${num(Math.abs(c2), 1)}${vec(v, 1)} = ${vec(w)}`)}</div>
        <div class="wmsg ${indep ? "ok" : "warn"}">${indep ? "Independent: every point of the plane is exactly one combination of u and v (the skewed grid gives its coordinates)." : "Dependent: v is a multiple of u (or one is zero), so every combination stays on one line."}</div>`;
    }
    draw();
  };

  // ---- dot product, angle and projection
  W.dot = (root, p) => {
    let u = p.u || [3, 1], v = p.v || [1, 2];
    const [nu_, nv_] = p.names || ["u", "v"];
    const host = div("wfig-plane"), side = div("wside");
    root.append(host, side);
    const P = Plane(host, { xlim: [-4, 4], ylim: [-4, 4], label: "Dot product, angle and projection" });
    const read = div("wread");
    side.append(read);
    const hu = P.handle(() => u, (q) => { u = q; draw(); }, "h1", 0.5);
    const hv = P.handle(() => v, (q) => { v = q; draw(); }, "h2", 0.5);
    function draw() {
      P.clear();
      const d = u[0] * v[0] + u[1] * v[1], nu = Math.hypot(...u), nv = Math.hypot(...v);
      const ok = nu > 1e-9 && nv > 1e-9;
      if (ok) {
        P.ray([0, 0], u, "wspan-line");
        const t = d / (nu * nu), pr = [t * u[0], t * u[1]];
        P.line(v, pr, "wl-d");
        P.arrow([0, 0], pr, "a3");
        const a0 = Math.atan2(u[1], u[0]), a1 = Math.atan2(v[1], v[0]);
        let da = a1 - a0;
        while (da > Math.PI) da -= 2 * Math.PI;
        while (da < -Math.PI) da += 2 * Math.PI;
        const r = 0.7, pts = [];
        for (let k = 0; k <= 24; k++) { const a = a0 + (da * k) / 24; pts.push([r * Math.cos(a), r * Math.sin(a)]); }
        P.path(pts, "warc");
        P.text(pr, "proj", "wtx t3", 6, 16);
      }
      P.arrow([0, 0], u, "a1"); P.arrow([0, 0], v, "a2");
      P.tip(u, nu_, "wtx t1"); P.tip(v, nv_, "wtx t2");
      hu.place(); hv.place();
      const cos = ok ? d / (nu * nv) : NaN, th = ok ? (Math.acos(clamp(cos, -1, 1)) * 180) / Math.PI : NaN;
      const kind = !ok ? "" : Math.abs(d) < 1e-9 ? "Orthogonal: the dot product is zero." : d > 0 ? "Acute angle: positive dot product." : "Obtuse angle: negative dot product.";
      const U = `\\mathbf{${nu_}}`, V = `\\mathbf{${nv_}}`;
      read.innerHTML = `<table class="wtab">
        <tr><td>${tex(`${U}\\cdot${V}`)}</td><td>${tex(`${num(u[0], 1)}\\cdot ${num(v[0], 1)} + ${num(u[1], 1)}\\cdot ${num(v[1], 1)} = ${num(d)}`)}</td></tr>
        <tr><td>${tex(`\\|${U}\\|,\\ \\|${V}\\|`)}</td><td>${tex(`${num(nu, 3)},\\ ${num(nv, 3)}`)}</td></tr>
        <tr><td>${tex("\\cos\\theta")}</td><td>${ok ? tex(num(cos, 3)) : "–"}</td></tr>
        <tr><td>${tex("\\theta")}</td><td>${ok ? tex(`${num(th, 1)}^\\circ`) : "–"}</td></tr>
        <tr><td>projection of ${tex(V)} on ${tex(U)}</td><td>${ok ? tex(vec([(d / (nu * nu)) * u[0], (d / (nu * nu)) * u[1]])) : "–"}</td></tr></table>
        <div class="wmsg">${kind}</div>`;
    }
    draw();
  };

  // ---- unit balls of the l1, l2, l-infinity and lp norms
  W.norms = (root, p) => {
    let v = p.v || [1.5, -1], pp = 3;
    const host = div("wfig-plane"), side = div("wside");
    root.append(host, side);
    const P = Plane(host, { xlim: [-2.5, 2.5], ylim: [-2.5, 2.5], step: 0.5, label: "Unit balls of several norms" });
    const read = div("wread");
    const sp = slider(tex("p"), 1, 12, 0.1, pp, (x) => { pp = x; draw(); }, (x) => (x >= 12 ? tex("\\infty") : num(x, 1)));
    const sw = div("wtog", `<label><input type="checkbox"> Draw the balls through ${tex("\\mathbf{v}")}</label>`);
    const tog = sw.querySelector("input");
    tog.onchange = draw;
    side.append(sp.el, sw, read);
    const hv = P.handle(() => v, (q) => { v = q; draw(); }, "h2", 0.1);
    const lp = (x, q) => (q >= 12 ? Math.max(Math.abs(x[0]), Math.abs(x[1])) : (Math.abs(x[0]) ** q + Math.abs(x[1]) ** q) ** (1 / q));
    const ball = (q, r, cls) => {
      const pts = [];
      for (let k = 0; k < 240; k++) {
        const a = (2 * Math.PI * k) / 240, d = [Math.cos(a), Math.sin(a)];
        const s = r / lp(d, q);
        pts.push([s * d[0], s * d[1]]);
      }
      P.path(pts, cls, true);
    };
    function draw() {
      P.clear();
      const n1 = lp(v, 1), n2 = lp(v, 2), ni = lp(v, 12), np_ = lp(v, pp);
      ball(12, 1, "wball b3"); ball(2, 1, "wball b2"); ball(1, 1, "wball b1");
      if (pp > 1.05 && pp < 11.9 && Math.abs(pp - 2) > 0.05) ball(pp, 1, "wball bp");
      if (tog.checked) { ball(1, n1, "wball b1 thin"); ball(2, n2, "wball b2 thin"); ball(12, ni, "wball b3 thin"); }
      P.arrow([0, 0], v, "a2");
      P.tip(v, "v", "wtx t2");
      hv.place();
      read.innerHTML = `<div class="wkey"><span class="k1"></span>${tex("\\ell_1")} diamond <span class="k2"></span>${tex("\\ell_2")} disc <span class="k3"></span>${tex("\\ell_\\infty")} square ${pp > 1.05 && pp < 11.9 && Math.abs(pp - 2) > 0.05 ? `<span class="kp"></span>${tex(`\\ell_{${num(pp, 1)}}`)}` : ""}</div>
        <table class="wtab"><tr><td>${tex("\\mathbf{v}")}</td><td>${tex(vec(v, 1))}</td></tr>
        <tr><td>${tex("\\|\\mathbf{v}\\|_\\infty")}</td><td>${tex(num(ni, 3))}</td></tr>
        <tr><td>${tex("\\|\\mathbf{v}\\|_2")}</td><td>${tex(num(n2, 3))}</td></tr>
        <tr><td>${tex("\\|\\mathbf{v}\\|_1")}</td><td>${tex(num(n1, 3))}</td></tr>
        <tr><td>${tex("\\sqrt2\\,\\|\\mathbf{v}\\|_2")}</td><td>${tex(num(Math.SQRT2 * n2, 3))}</td></tr>
        ${pp < 11.9 ? `<tr><td>${tex(`\\|\\mathbf{v}\\|_{${num(pp, 1)}}`)}</td><td>${tex(num(np_, 3))}</td></tr>` : ""}</table>
        <div class="wmsg">${tex("\\|\\mathbf{v}\\|_\\infty \\le \\|\\mathbf{v}\\|_2 \\le \\|\\mathbf{v}\\|_1 \\le \\sqrt2\\,\\|\\mathbf{v}\\|_2")} holds for every ${tex("\\mathbf{v}")}: the smaller ball always sits inside the larger.</div>`;
    }
    draw();
  };

  // ---- a 2x2 matrix as a map of the plane
  const F_SHAPE = [[0, 0], [0, 1.6], [1, 1.6], [1, 1.35], [0.28, 1.35], [0.28, 0.95], [0.8, 0.95], [0.8, 0.7], [0.28, 0.7], [0.28, 0]];
  const PRESETS = {
    I: { name: "identity", A: [[1, 0], [0, 1]] },
    S: { name: "scale", A: [[2, 0], [0, 0.5]] },
    R: { name: "rotate 30°", A: [[Math.cos(Math.PI / 6), -Math.sin(Math.PI / 6)], [Math.sin(Math.PI / 6), Math.cos(Math.PI / 6)]] },
    R90: { name: "rotate 90°", A: [[0, -1], [1, 0]] },
    F: { name: "reflect in x₁-axis", A: [[1, 0], [0, -1]] },
    D: { name: "reflect in x₂ = x₁", A: [[0, 1], [1, 0]] },
    H: { name: "shear", A: [[1, 1], [0, 1]] },
    Pj: { name: "project on x₁-axis", A: [[1, 0], [0, 0]] },
    Ex: { name: "Figure 3.3", A: [[2, 1], [1, 2]] },
  };
  const mapPt = (A, x) => [A[0][0] * x[0] + A[0][1] * x[1], A[1][0] * x[0] + A[1][1] * x[1]];
  const mat = (A, d = 2) => `\\begin{bmatrix} ${num(A[0][0], d)} & ${num(A[0][1], d)} \\\\ ${num(A[1][0], d)} & ${num(A[1][1], d)} \\end{bmatrix}`;
  W.linmap = (root, p) => {
    let A = JSON.parse(JSON.stringify(p.A || [[2, 1], [1, 2]]));
    const host = div("wfig-plane"), side = div("wside");
    root.append(host, side);
    const P = Plane(host, { xlim: [-4, 4], ylim: [-4, 4], label: "A 2 by 2 matrix acting on the plane" });
    const keys = p.presets || ["I", "S", "R", "F", "D", "H", "Pj", "Ex"];
    const pre = buttons(keys.map((k) => [k, PRESETS[k].name]), (k) => { A = JSON.parse(JSON.stringify(PRESETS[k].A)); setPressed(pre, k); draw(); }, "wpre");
    const read = div("wread");
    side.append(pre, read);
    const h1 = P.handle(() => [A[0][0], A[1][0]], (q) => { A[0][0] = q[0]; A[1][0] = q[1]; setPressed(pre, ""); draw(); }, "h1", 0.25);
    const h2 = P.handle(() => [A[0][1], A[1][1]], (q) => { A[0][1] = q[0]; A[1][1] = q[1]; setPressed(pre, ""); draw(); }, "h2", 0.25);
    function draw() {
      P.clear();
      for (let k = -6; k <= 6; k++) {
        P.path([mapPt(A, [k, -8]), mapPt(A, [k, 8])], "wtg");
        P.path([mapPt(A, [-8, k]), mapPt(A, [8, k])], "wtg");
      }
      P.poly([[0, 0], [1, 0], [1, 1], [0, 1]], "wsq0");
      P.poly(F_SHAPE, "wF0");
      const det = A[0][0] * A[1][1] - A[0][1] * A[1][0];
      P.poly([[0, 0], mapPt(A, [1, 0]), mapPt(A, [1, 1]), mapPt(A, [0, 1])], det < 0 ? "wsq neg" : "wsq");
      P.poly(F_SHAPE.map((x) => mapPt(A, x)), "wF");
      P.arrow([0, 0], [A[0][0], A[1][0]], "a1");
      P.arrow([0, 0], [A[0][1], A[1][1]], "a2");
      P.tip([A[0][0], A[1][0]], "Ae₁", "wtx t1");
      P.tip([A[0][1], A[1][1]], "Ae₂", "wtx t2");
      h1.place(); h2.place();
      read.innerHTML = `<div class="wbig">${tex(`A = ${mat(A)}`)}</div>
        <div>Columns: ${tex(`A\\mathbf{e}_1 = ${vec([A[0][0], A[1][0]])}`)}, ${tex(`A\\mathbf{e}_2 = ${vec([A[0][1], A[1][1]])}`)}</div>
        <div>${tex(`\\det A = ${num(det, 3)}`)}: the unit square's area is multiplied by ${tex(num(Math.abs(det), 3))}${det < 0 ? ", and orientation flips (the F is mirrored)" : Math.abs(det) < 1e-9 ? ": the plane collapses onto a line" : ""}.</div>`;
    }
    draw();
  };

  // ---- composition of two maps in both orders
  W.compose = (root, p) => {
    const names = p.maps || ["R90", "F", "D", "H", "S"];
    let a = p.first || "R90", b = p.second || "F";
    root.classList.add("wcomp");
    const ctl = div("wcomp-ctl");
    const sel = (val, on) => {
      const s = document.createElement("select");
      s.className = "wsel";
      s.innerHTML = names.map((k) => `<option value="${k}"${k === val ? " selected" : ""}>${esc(PRESETS[k].name)}</option>`).join("");
      s.onchange = () => { on(s.value); draw(); };
      return s;
    };
    const la = document.createElement("label"), lb = document.createElement("label");
    la.innerHTML = `<span>${tex("A")}</span>`; lb.innerHTML = `<span>${tex("B")}</span>`;
    la.append(sel(a, (v) => (a = v))); lb.append(sel(b, (v) => (b = v)));
    ctl.append(la, lb);
    const panes = div("wcomp-panes");
    root.append(ctl, panes);
    const mk = () => { const d = div("wcomp-pane"); const h = div("wfig-plane"); const cap = div("wcap"); d.append(h, cap); panes.append(d); return { P: Plane(h, { xlim: [-2.5, 2.5], ylim: [-2.5, 2.5], w: 240 }), cap }; };
    const L = mk(), R = mk();
    const mul = (X, Y) => [[X[0][0] * Y[0][0] + X[0][1] * Y[1][0], X[0][0] * Y[0][1] + X[0][1] * Y[1][1]], [X[1][0] * Y[0][0] + X[1][1] * Y[1][0], X[1][0] * Y[0][1] + X[1][1] * Y[1][1]]];
    function pane(o, first, second, label) {
      const P = o.P;
      P.clear();
      const M1 = PRESETS[first].A, M = mul(PRESETS[second].A, M1);
      P.poly(F_SHAPE, "wF0");
      P.poly(F_SHAPE.map((x) => mapPt(M1, x)), "wF mid");
      P.poly(F_SHAPE.map((x) => mapPt(M, x)), "wF");
      o.cap.innerHTML = `${label}: first ${esc(PRESETS[first].name)}, then ${esc(PRESETS[second].name)}<div>${tex(`${label} = ${mat(M)}`)}</div>`;
      return M;
    }
    function draw() {
      const M1 = pane(L, a, b, "BA"), M2 = pane(R, b, a, "AB");
      const same = M1.every((r, i) => r.every((x, j) => Math.abs(x - M2[i][j]) < 1e-9));
      let msg = root.querySelector(".wmsg");
      if (!msg) { msg = div("wmsg"); root.append(msg); }
      msg.textContent = same ? "Here the two orders agree: these two maps commute." : "The two orders give different maps, so BA ≠ AB. Faint: the original F; mid-tone: after the first map.";
    }
    draw();
  };

  // ---- the entry view of a matrix product
  W.matmul = (root, p) => {
    const A = p.A || [[1, 2], [3, 4]], B = p.B || [[5, 6], [7, 8]];
    const m = A.length, n = B.length, q = B[0].length;
    const C = A.map((r) => B[0].map((_, j) => r.reduce((s, a, k) => s + a * B[k][j], 0)));
    let sel = [0, 0];
    root.classList.add("wmm");
    const grid = div("wmm-grid");
    const tbl = (M, id, click) => `<table class="wmat" data-m="${id}">${M.map((r, i) => `<tr>${r.map((x, j) => `<td data-i="${i}" data-j="${j}"${click ? ' tabindex="0"' : ""}>${num(x, 2)}</td>`).join("")}</tr>`).join("")}</table>`;
    grid.innerHTML = `<div class="wmm-cell"><div class="wcap">${tex("A")}</div>${tbl(A, "A")}</div><div class="wmm-op">${tex("\\times")}</div>
      <div class="wmm-cell"><div class="wcap">${tex("B")}</div>${tbl(B, "B")}</div><div class="wmm-op">=</div>
      <div class="wmm-cell"><div class="wcap">${tex("AB")} <span class="muted">(click an entry)</span></div>${tbl(C, "C", true)}</div>`;
    const read = div("wread");
    root.append(grid, read);
    grid.querySelectorAll('[data-m="C"] td').forEach((td) => {
      const go = () => { sel = [+td.dataset.i, +td.dataset.j]; draw(); };
      td.addEventListener("click", go);
      td.addEventListener("mouseenter", go);
      td.addEventListener("focus", go);
    });
    function draw() {
      const [i, j] = sel;
      grid.querySelectorAll("td").forEach((td) => {
        const M = td.closest("table").dataset.m, r = +td.dataset.i, c = +td.dataset.j;
        td.classList.toggle("hl", (M === "A" && r === i) || (M === "B" && c === j) || (M === "C" && r === i && c === j));
      });
      const terms = A[i].map((a, k) => `${num(a)}\\cdot ${num(B[k][j])}`).join(" + ");
      read.innerHTML = `${tex(`(AB)_{${i + 1}${j + 1}} = \\text{row } ${i + 1} \\text{ of } A \\cdot \\text{column } ${j + 1} \\text{ of } B = ${terms} = ${num(C[i][j])}`)}`;
    }
    void m; void n; void q;
    draw();
  };

  // ---- exact fractions for the elimination stepper
  const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a || 1; };
  class Fr {
    constructor(n, d = 1) { if (d < 0) { n = -n; d = -d; } const g = gcd(n, d); this.n = n / g; this.d = d / g; }
    static of(x) {
      if (x instanceof Fr) return x;
      const s = String(x).trim();
      const m = s.match(/^(-?\d+)\s*\/\s*(\d+)$/);
      if (m) return new Fr(+m[1], +m[2]);
      if (!/^-?\d*\.?\d+$/.test(s)) throw new Error("bad number " + s);
      const k = (s.split(".")[1] || "").length;
      return new Fr(Math.round(parseFloat(s) * 10 ** k), 10 ** k);
    }
    add(o) { return new Fr(this.n * o.d + o.n * this.d, this.d * o.d); }
    sub(o) { return new Fr(this.n * o.d - o.n * this.d, this.d * o.d); }
    mul(o) { return new Fr(this.n * o.n, this.d * o.d); }
    div(o) { return new Fr(this.n * o.d, this.d * o.n); }
    get zero() { return this.n === 0; }
    get one() { return this.n === 1 && this.d === 1; }
    tex() { return this.d === 1 ? String(this.n) : `${this.n < 0 ? "-" : ""}\\tfrac{${Math.abs(this.n)}}{${this.d}}`; }
  }

  // ---- Gaussian elimination, one row operation at a time
  W.gauss = (root, p) => {
    const presets = p.presets || [];
    let src = p.M || (presets[0] && presets[0].M);
    root.classList.add("w-blocks");
    const top = div("wctl wtop");
    const sel = document.createElement("select");
    sel.className = "wsel";
    sel.innerHTML = presets.map((q, i) => `<option value="${i}">${esc(q.name)}</option>`).join("") + `<option value="own">Your own matrix…</option>`;
    top.append(sel);
    const own = div("wown");
    own.innerHTML = `<label class="wcap" style="text-align:left">One row per line, a bar before the right-hand side:</label><textarea class="md-ta" rows="3" spellcheck="false"></textarea><div class="wctl"><button type="button" class="btn btn-sm">Use this matrix</button><span class="wmsg bad" hidden></span></div>`;
    own.hidden = true;
    const box = div("wgauss"), msg = div("wnote"), ctl = div("wctl");
    const back = Object.assign(document.createElement("button"), { type: "button", className: "btn btn-sm", textContent: "Back" });
    const next = Object.assign(document.createElement("button"), { type: "button", className: "btn btn-sm btn-primary", textContent: "Next step" });
    const reset = Object.assign(document.createElement("button"), { type: "button", className: "btn btn-sm btn-ghost", textContent: "Start over" });
    const pos = div("wpos");
    ctl.append(back, next, reset, pos);
    root.append(top, own, box, msg, ctl);
    let steps = [], i = 0, aug = true;
    const fmtM = (M) => M.map((r) => r.map((x) => (x.d === 1 ? x.n : `${x.n}/${x.d}`)).join(" ")).join("\n");
    function build(rows) {
      aug = rows.some((r) => r.includes("|"));
      const M = rows.map((r) => r.replace("|", " ").trim().split(/[\s,]+/).filter(Boolean).map(Fr.of));
      if (!M.length || M.some((r) => r.length !== M[0].length)) throw new Error("Every row needs the same number of entries.");
      const m = M.length, n = M[0].length, nc = aug ? n - 1 : n;
      const cp = (A) => A.map((r) => r.slice());
      steps = [{ M: cp(M), msg: "The starting matrix." }];
      const piv = [];
      let r = 0;
      for (let c = 0; c < nc && r < m; c++) {
        let q = r;
        while (q < m && M[q][c].zero) q++;
        if (q === m) { steps.push({ M: cp(M), msg: `Column ${c + 1} has no pivot below row ${r}, so $x_{${c + 1}}$ will be a free variable.`, col: c }); continue; }
        if (q !== r) { [M[q], M[r]] = [M[r], M[q]]; steps.push({ M: cp(M), msg: `Swap: $R_{${r + 1}} \\leftrightarrow R_{${q + 1}}$, to bring a nonzero entry into the pivot position.`, rows: [r, q], piv: [r, c] }); }
        for (let k = r + 1; k < m; k++) {
          if (M[k][c].zero) continue;
          const f = M[k][c].div(M[r][c]);
          M[k] = M[k].map((x, j) => x.sub(f.mul(M[r][j])));
          steps.push({ M: cp(M), msg: `$R_{${k + 1}} \\leftarrow R_{${k + 1}} ${f.n < 0 ? "+" : "-"} ${f.one || (f.n === -1 && f.d === 1) ? "" : new Fr(Math.abs(f.n), f.d).tex()}R_{${r + 1}}$ clears the entry below the pivot.`, rows: [k], piv: [r, c] });
        }
        piv.push([r, c]);
        r++;
      }
      steps.push({ M: cp(M), msg: "Row echelon form: every pivot is to the right of the one above it.", pivs: piv.slice() });
      for (let t = piv.length - 1; t >= 0; t--) {
        const [pr, pc] = piv[t];
        if (!M[pr][pc].one) {
          const s = M[pr][pc];
          M[pr] = M[pr].map((x) => x.div(s));
          steps.push({ M: cp(M), msg: `$R_{${pr + 1}} \\leftarrow R_{${pr + 1}} / ${s.tex()}$ makes the pivot 1.`, rows: [pr], piv: [pr, pc] });
        }
        for (let k = pr - 1; k >= 0; k--) {
          if (M[k][pc].zero) continue;
          const f = M[k][pc];
          M[k] = M[k].map((x, j) => x.sub(f.mul(M[pr][j])));
          steps.push({ M: cp(M), msg: `$R_{${k + 1}} \\leftarrow R_{${k + 1}} ${f.n < 0 ? "+" : "-"} ${f.one || (f.n === -1 && f.d === 1) ? "" : new Fr(Math.abs(f.n), f.d).tex()}R_{${pr + 1}}$ clears the entry above the pivot.`, rows: [k], piv: [pr, pc] });
        }
      }
      // read off the answer
      let end;
      if (!aug) {
        const leftI = n === 2 * m && M.every((row, a) => row.slice(0, m).every((x, b) => (a === b ? x.one : x.zero)));
        end = leftI ? "The left block is now I, so the right block is the inverse of the original left block." : `${piv.length} pivots, so the rank is ${piv.length}.`;
      }
      else {
        const bad = M.findIndex((row) => row.slice(0, nc).every((x) => x.zero) && !row[nc].zero);
        const pc = piv.map((q) => q[1]);
        const free = [...Array(nc).keys()].filter((c) => !pc.includes(c));
        if (bad >= 0) end = `Row ${bad + 1} reads $0 = ${M[bad][nc].tex()}$: the system has no solution.`;
        else if (!free.length) end = `Unique solution: $${piv.map(([pr, c]) => `x_{${c + 1}} = ${M[pr][nc].tex()}`).join(",\\ ")}$.`;
        else {
          const expr = piv.map(([pr, c]) => {
            let s = M[pr][nc].tex();
            for (const f of free) { const a = M[pr][f]; if (!a.zero) s += ` ${a.n > 0 ? "-" : "+"} ${new Fr(Math.abs(a.n), a.d).one ? "" : new Fr(Math.abs(a.n), a.d).tex()}x_{${f + 1}}`; }
            return `x_{${c + 1}} = ${s}`;
          });
          end = `Infinitely many solutions: ${free.map((f) => `$x_{${f + 1}}$`).join(", ")} free, and $${expr.join(",\\ ")}$.`;
        }
      }
      steps.push({ M: cp(M), msg: `Reduced row echelon form. ${end}`, pivs: piv.slice() });
      i = 0;
      own.querySelector("textarea").value = fmtM(steps[0].M).split("\n").map((l) => { const a = l.split(" "); return aug ? a.slice(0, -1).join(" ") + " | " + a[a.length - 1] : l; }).join("\n");
      draw();
    }
    const texify = (s) => s.replace(/\$([^$]+)\$/g, (m, t) => tex(t));
    function draw() {
      const st = steps[i];
      const M = st.M, n = M[0].length;
      const pv = st.pivs ? st.pivs.map((q) => q.join(",")) : st.piv ? [st.piv.join(",")] : [];
      box.innerHTML = `<table class="wmat waug">${M.map((r, a) => `<tr class="${st.rows && st.rows.includes(a) ? "rowhl" : ""}">${r.map((x, b) => `<td class="${pv.includes(a + "," + b) ? "hl" : ""}${aug && b === n - 1 ? " rhs" : ""}${st.col === b ? " hl2" : ""}">${tex(x.tex())}</td>`).join("")}</tr>`).join("")}</table>`;
      msg.innerHTML = texify(st.msg);
      pos.textContent = `Step ${i} of ${steps.length - 1}`;
      back.disabled = i === 0;
      next.disabled = i === steps.length - 1;
    }
    back.onclick = () => { if (i > 0) { i--; draw(); } };
    next.onclick = () => { if (i < steps.length - 1) { i++; draw(); } };
    reset.onclick = () => { i = 0; draw(); };
    const load = (rows) => { try { build(rows); own.querySelector(".wmsg").hidden = true; } catch (e) { const w = own.querySelector(".wmsg"); w.hidden = false; w.textContent = e.message.startsWith("bad number") ? "Use numbers such as 3, -1.5 or 2/3." : e.message; } };
    sel.onchange = () => {
      if (sel.value === "own") { own.hidden = false; own.querySelector("textarea").focus(); return; }
      own.hidden = true;
      load(presets[+sel.value].M);
    };
    own.querySelector("button").onclick = () => load(own.querySelector("textarea").value.split("\n").filter((l) => l.trim()));
    load(src);
  };

  // ---- a 2x2 system: row picture and column picture together
  W.system2 = (root, p) => {
    let a1 = [p.A[0][0], p.A[1][0]], a2 = [p.A[0][1], p.A[1][1]], b = p.b.slice();
    root.classList.add("w-blocks");
    const panes = div("wcomp-panes");
    const mk = (cap) => { const d = div("wcomp-pane"); const h = div("wfig-plane"); const c = div("wcap", cap); d.append(h, c); panes.append(d); return Plane(h, { xlim: [-4, 4], ylim: [-4, 4], w: 260 }); };
    const R = mk("Row picture: each equation is a line"), C = mk("Column picture: combine the columns to reach b (drag a₁, a₂, b)");
    const read = div("wread");
    root.append(panes, read);
    const h1 = C.handle(() => a1, (q) => { a1 = q; draw(); }, "h1", 0.5);
    const h2 = C.handle(() => a2, (q) => { a2 = q; draw(); }, "h2", 0.5);
    const hb = C.handle(() => b, (q) => { b = q; draw(); }, "h3", 0.5);
    function lineEq(P, a, c, rhs, cls) {
      // a*x + c*y = rhs
      if (Math.abs(a) < 1e-9 && Math.abs(c) < 1e-9) return;
      const pt = Math.abs(c) > Math.abs(a) ? [0, rhs / c] : [rhs / a, 0];
      P.ray(pt, [c, -a], cls);
    }
    function draw() {
      R.clear(); C.clear();
      const det = a1[0] * a2[1] - a2[0] * a1[1];
      lineEq(R, a1[0], a2[0], b[0], "wln1");
      lineEq(R, a1[1], a2[1], b[1], "wln2");
      let msg;
      if (Math.abs(det) > 1e-9) {
        const x1 = (b[0] * a2[1] - a2[0] * b[1]) / det, x2 = (a1[0] * b[1] - b[0] * a1[1]) / det;
        R.dot([x1, x2], "wdot d3", 5);
        R.tip([x1, x2], `(${num(x1)}, ${num(x2)})`, "wtx t3");
        const s1 = [x1 * a1[0], x1 * a1[1]];
        C.arrow([0, 0], s1, "c1");
        C.arrow(s1, b, "c2");
        msg = `${tex(`x_1 = ${num(x1)},\\ x_2 = ${num(x2)}`)}: the lines meet at one point, and ${tex(`${num(x1)}\\,\\mathbf{a}_1 ${x2 < 0 ? "-" : "+"} ${num(Math.abs(x2))}\\,\\mathbf{a}_2 = \\mathbf{b}`)}.`;
      } else {
        const d = Math.hypot(...a1) > 1e-9 ? a1 : a2;
        const inSpan = Math.abs(d[0] * b[1] - d[1] * b[0]) < 1e-9;
        if (Math.hypot(...d) > 1e-9) C.ray([0, 0], d, "wspan-line");
        msg = inSpan ? "The columns are parallel and b lies on their line: the two equations describe the same line, so there are infinitely many solutions." : "The columns are parallel and b is off their line: the lines are parallel, so there is no solution.";
      }
      C.arrow([0, 0], a1, "a1"); C.arrow([0, 0], a2, "a2"); C.arrow([0, 0], b, "a3");
      C.tip(a1, "a₁", "wtx t1"); C.tip(a2, "a₂", "wtx t2"); C.tip(b, "b", "wtx t3");
      h1.place(); h2.place(); hb.place();
            read.innerHTML = `<div class="wbig weqs"><span class="k1"></span>${tex(`${term(a1[0], "x_1", true)} ${term(a2[0], "x_2")} = ${num(b[0])}`)}<span class="k2"></span>${tex(`${term(a1[1], "x_1", true)} ${term(a2[1], "x_2")} = ${num(b[1])}`)}</div><div class="wmsg">${msg}</div>`;
    }
    draw();
  };

  // ---- least squares: drag the data, see the best line and its residuals
  W.lsq = (root, p) => {
    let pts = (p.pts || [[0, 1], [1, 1], [2, 3]]).map((q) => q.slice());
    let mine = false, m0 = 0, m1 = 1, sq = false;
    const host = div("wfig-plane"), side = div("wside");
    root.append(host, side);
    const P = Plane(host, { xlim: [-1, 5], ylim: [-1, 5], label: "Least-squares line through draggable points" });
    const ctl = div("wbtns");
    const add = Object.assign(document.createElement("button"), { type: "button", className: "btn btn-sm", textContent: "Add a point" });
    const del = Object.assign(document.createElement("button"), { type: "button", className: "btn btn-sm", textContent: "Remove one" });
    ctl.append(add, del);
    const tg = div("wtog", `<label><input type="checkbox" data-t="sq"> Draw the squared errors</label><label><input type="checkbox" data-t="mine"> Try your own line</label>`);
    const s0 = slider(tex("c_0"), -2, 4, 0.05, m0, (x) => { m0 = x; draw(); });
    const s1 = slider(tex("c_1"), -2, 3, 0.05, m1, (x) => { m1 = x; draw(); });
    const mineBox = div("wmine");
    mineBox.append(s0.el, s1.el);
    mineBox.hidden = true;
    const read = div("wread");
    side.append(ctl, tg, mineBox, read);
    tg.querySelectorAll("input").forEach((inp) => (inp.onchange = () => { if (inp.dataset.t === "sq") sq = inp.checked; else { mine = inp.checked; mineBox.hidden = !mine; } draw(); }));
    let handles = [];
    const mkHandles = () => { handles.forEach((h) => h.g.remove()); handles = pts.map((q, k) => P.handle(() => pts[k], (z) => { pts[k] = z; draw(); }, "h2", 0.25)); };
    add.onclick = () => { if (pts.length < 8) { pts.push([0.5 + ((pts.length * 1.7) % 4), 1 + ((pts.length * 1.3) % 3)]); mkHandles(); draw(); } };
    del.onclick = () => { if (pts.length > 2) { pts.pop(); mkHandles(); draw(); } };
    function fit() {
      const n = pts.length;
      let St = 0, Sy = 0, Stt = 0, Sty = 0;
      for (const [t, y] of pts) { St += t; Sy += y; Stt += t * t; Sty += t * y; }
      const den = n * Stt - St * St;
      if (Math.abs(den) < 1e-9) return null;
      const c1 = (n * Sty - St * Sy) / den;
      return [(Sy - c1 * St) / n, c1];
    }
    const sse = (c) => pts.reduce((s, [t, y]) => s + (y - c[0] - c[1] * t) ** 2, 0);
    function drawLine(c, cls, showRes) {
      P.line([-1, c[0] - c[1]], [5, c[0] + 5 * c[1]], cls);
      if (!showRes) return;
      for (const [t, y] of pts) {
        const yh = c[0] + c[1] * t, e = y - yh;
        if (sq) P.poly([[t, yh], [t, y], [t - Math.abs(e), y], [t - Math.abs(e), yh]], "wsqerr");
        P.line([t, y], [t, yh], "wres");
      }
    }
    function draw() {
      P.clear();
      const c = fit();
      if (c) drawLine(c, "wfit", !mine);
      if (mine) drawLine([m0, m1], "wfit mine", true);
      handles.forEach((h) => h.place());
      if (!c) { read.innerHTML = `<div class="wmsg warn">All the points have the same t, so the columns of A are dependent and the line is not determined.</div>`; return; }
      const res = pts.map(([t, y]) => y - c[0] - c[1] * t);
      read.innerHTML = `<table class="wtab"><tr><td>best line</td><td>${tex(`y = ${num(c[0], 3)} ${term(c[1], "\\,t")}`)}</td></tr>
        <tr><td>sum of squared errors</td><td>${tex(num(sse(c), 3))}</td></tr>
        ${mine ? `<tr><td>your line's error</td><td>${tex(num(sse([m0, m1]), 3))}</td></tr>` : ""}
        <tr><td>sum of residuals</td><td>${tex(num(res.reduce((s, x) => s + x, 0), 6))}</td></tr></table>
        <div class="wmsg">${mine ? "No setting of the sliders beats the best line: it is the unique minimizer (Theorem 4.37)." : "The residuals always sum to zero, because the column of ones is orthogonal to the residual vector."}</div>`;
    }
    mkHandles();
    draw();
  };

  // ---- Gram-Schmidt in the plane
  W.gram = (root, p) => {
    let a1 = p.a1 || [3, 1], a2 = p.a2 || [1, 2];
    const host = div("wfig-plane"), side = div("wside");
    root.append(host, side);
    const P = Plane(host, { xlim: [-3.5, 3.5], ylim: [-3.5, 3.5], step: 0.5, label: "Gram-Schmidt in the plane" });
    const read = div("wread");
    side.append(read);
    const h1 = P.handle(() => a1, (q) => { a1 = q; draw(); }, "h1", 0.25);
    const h2 = P.handle(() => a2, (q) => { a2 = q; draw(); }, "h2", 0.25);
    function draw() {
      P.clear();
      const n1 = Math.hypot(...a1);
      P.arrow([0, 0], a1, "a1 faint"); P.arrow([0, 0], a2, "a2 faint");
      P.tip(a1, "a₁", "wtx t1"); P.tip(a2, "a₂", "wtx t2");
      if (n1 < 1e-9) { read.innerHTML = `<div class="wmsg warn">a₁ is zero, so it cannot be normalized.</div>`; h1.place(); h2.place(); return; }
      const q1 = [a1[0] / n1, a1[1] / n1], r12 = q1[0] * a2[0] + q1[1] * a2[1];
      const pr = [r12 * q1[0], r12 * q1[1]], u2 = [a2[0] - pr[0], a2[1] - pr[1]], n2 = Math.hypot(...u2);
      P.ray([0, 0], q1, "wspan-line");
      P.line(pr, a2, "wl-d");
      P.arrow([0, 0], pr, "c1");
      P.arrow(pr, a2, "c2");
      P.arrow([0, 0], q1, "a1");
      if (n2 > 1e-9) {
        const q2 = [u2[0] / n2, u2[1] / n2];
        P.arrow([0, 0], q2, "a3");
        P.tip(q2, "q₂", "wtx t3");
        const k = 0.22;
        P.path([[pr[0] + k * q2[0], pr[1] + k * q2[1]], [pr[0] + k * q2[0] - k * Math.sign(r12 || 1) * q1[0], pr[1] + k * q2[1] - k * Math.sign(r12 || 1) * q1[1]], [pr[0] - k * Math.sign(r12 || 1) * q1[0], pr[1] - k * Math.sign(r12 || 1) * q1[1]]], "wl");
        read.innerHTML = `<table class="wtab"><tr><td>${tex("\\mathbf{q}_1 = \\mathbf{a}_1/\\|\\mathbf{a}_1\\|")}</td><td>${tex(vec(q1, 3))}</td></tr>
          <tr><td>${tex("\\mathbf{u}_2 = \\mathbf{a}_2 - (\\mathbf{q}_1\\cdot\\mathbf{a}_2)\\mathbf{q}_1")}</td><td>${tex(vec(u2, 3))}</td></tr>
          <tr><td>${tex("\\mathbf{q}_2 = \\mathbf{u}_2/\\|\\mathbf{u}_2\\|")}</td><td>${tex(vec(q2, 3))}</td></tr>
          <tr><td>${tex("\\mathbf{q}_1\\cdot\\mathbf{q}_2")}</td><td>${tex(num(q1[0] * q2[0] + q1[1] * q2[1], 6))}</td></tr></table>
          <div>${tex(`R = \\begin{bmatrix} ${num(n1, 3)} & ${num(r12, 3)} \\\\ 0 & ${num(n2, 3)} \\end{bmatrix}`)}, so ${tex("A = QR")}.</div>`;
      } else read.innerHTML = `<div class="wmsg warn">a₂ is a multiple of a₁: nothing is left after removing its projection, so the vectors are dependent.</div>`;
      P.tip(q1, "q₁", "wtx t1");
      h1.place(); h2.place();
    }
    draw();
  };

  // ---- NumPy indexing: type an expression, see which entries it picks (evaluated by real NumPy)
  W.slicer = (root, p, ctx) => {
    const R = p.rows || 3, C = p.cols || 4;
    const presets = p.presets || ["A[1, 2]", "A[0]", "A[:, 1]", "A[:, 1:2]", "A[1:, ::2]", "A[::-1, -1]", "A[A > 6]", "A[[0, 2]]", "A[[0, 1, 2], [3, 2, 1]]"];
    root.classList.add("w-blocks");
    const grid = div("wsl-grid");
    const form = div("wsl-form");
    form.innerHTML = `<input type="text" class="wsl-in" spellcheck="false" autocomplete="off" aria-label="NumPy expression" value="${esc(presets[0])}"><button type="button" class="btn btn-sm btn-primary">Evaluate</button>`;
    const inp = form.querySelector("input"), go = form.querySelector("button");
    const pre = buttons(presets.map((x) => [x, `<code>${esc(x)}</code>`]), (k) => { inp.value = k; run(); }, "wpre wcode");
    const out = div("wsl-out");
    const left = div("wsl-left");
    left.innerHTML = `<div class="wcap" style="text-align:left">${tex(`A`)} = <code>np.arange(${R * C}).reshape(${R}, ${C})</code></div>`;
    left.append(grid);
    const top = div("wsl-top");
    top.append(left, out);
    root.append(form, pre, top);
    const cells = [];
    grid.innerHTML = `<table class="wmat">${[...Array(R).keys()].map((i) => `<tr>${[...Array(C).keys()].map((j) => `<td data-id="${i * C + j}">${i * C + j}</td>`).join("")}</tr>`).join("")}</table>`;
    grid.querySelectorAll("td").forEach((td) => cells.push(td));
    let seq = 0;
    function run() {
      const expr = inp.value.trim();
      if (!expr) return;
      const my = ++seq;
      cells.forEach((td) => td.classList.remove("hl", "dim"));
      if (!ctx.py) { out.innerHTML = `<div class="wmsg warn">Python is not available here.</div>`; return; }
      out.innerHTML = `<div class="run-status busy"><span class="spin"></span>Running…</div>`;
      const code = `import numpy as np, json\nA = np.arange(${R * C}).reshape(${R}, ${C})\n_r = eval(${JSON.stringify(expr)}, {"np": np, "A": A})\n_a = np.asarray(_r)\nprint(json.dumps({"shape": list(_a.shape), "kind": _a.dtype.kind, "ids": _a.ravel().tolist() if _a.size <= 400 else [], "text": repr(_r)}))`;
      ctx.py({ mode: "cells", cells: [code], key: "w-slicer", reset: true, packages: ["numpy"] }, (st) => { if (my === seq) out.innerHTML = `<div class="run-status busy"><span class="spin"></span>${esc(st)}</div>`; }).then((r) => {
        if (my !== seq) return;
        const x = r.res && r.res[0];
        if (!x || x.err) {
          const msg = x && x.err ? x.err.replace(/^Line \d+: /, "") : r.fatal || "Python stopped.";
          out.innerHTML = `<pre class="run-out cell-err">${esc(msg)}</pre>`;
          return;
        }
        let d;
        try { d = JSON.parse(x.out.trim().split("\n").pop()); } catch (e) { out.innerHTML = `<pre class="run-out">${esc(x.out)}</pre>`; return; }
        const sel = new Set(d.kind === "i" || d.kind === "u" ? d.ids : []);
        if (/^A\s*\[/.test(expr) && sel.size) cells.forEach((td) => td.classList.add(sel.has(+td.dataset.id) ? "hl" : "dim"));
        const shape = `(${d.shape.join(", ")}${d.shape.length === 1 ? "," : ""})`;
        out.innerHTML = `<div class="wcap" style="text-align:left">Result, shape <code>${esc(shape)}</code>${d.shape.length === 0 ? " (a single number)" : ""}</div><pre class="run-out">${esc(d.text)}</pre>`;
      });
    }
    go.onclick = run;
    inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); run(); } });
    out.innerHTML = `<div class="muted small">Press Evaluate, or pick an example. The first run loads Python, which takes a few seconds.</div>`;
  };

  // ---- reductions along an axis
  W.axis = (root, p) => {
    const X = p.X || [[1, 2, 3], [4, 5, 6]];
    const m = X.length, n = X[0].length;
    let op = "sum", ax = "0", keep = false;
    root.classList.add("w-blocks");
    const ops = buttons([["sum", "sum"], ["mean", "mean"], ["max", "max"], ["argmax", "argmax"]], (k) => { op = k; setPressed(ops, k); draw(); });
    const axes = buttons([["none", "axis=None"], ["0", "axis=0"], ["1", "axis=1"]], (k) => { ax = k; setPressed(axes, k); draw(); });
    const kd = div("wtog", `<label><input type="checkbox"> keepdims=True</label>`);
    kd.querySelector("input").onchange = (e) => { keep = e.target.checked; draw(); };
    const ctl = div("wax-ctl");
    ctl.append(ops, axes, kd);
    const pic = div("wax-pic");
    root.append(ctl, pic);
    setPressed(ops, op); setPressed(axes, ax);
    const red = (v) => {
      if (op === "sum") return v.reduce((s, x) => s + x, 0);
      if (op === "mean") return v.reduce((s, x) => s + x, 0) / v.length;
      if (op === "max") return Math.max(...v);
      return v.indexOf(Math.max(...v));
    };
    const fmt = (x) => (op === "mean" ? num(x, 3) : String(x));
    function draw() {
      let res, shape, groupOf;
      if (ax === "none") { res = [[red(X.flat())]]; shape = keep ? "(1, 1)" : "()"; groupOf = () => 0; }
      else if (ax === "0") { res = [[...Array(n).keys()].map((j) => red(X.map((r) => r[j])))]; shape = keep ? `(1, ${n})` : `(${n},)`; groupOf = (i, j) => j; }
      else { res = X.map((r) => [red(r)]); shape = keep ? `(${m}, 1)` : `(${m},)`; groupOf = (i) => i; }
      const flatRes = ax === "1" && !keep ? [res.map((r) => r[0])] : res;
      const call = `X.${op}(${ax === "none" ? "" : `axis=${ax}`}${keep ? `${ax === "none" ? "" : ", "}keepdims=True` : ""})`;
      pic.innerHTML = `<div class="wax-row"><div><div class="wcap">X, shape (${m}, ${n})</div><table class="wmat">${X.map((r, i) => `<tr>${r.map((x, j) => `<td class="g${groupOf(i, j) % 4}">${x}</td>`).join("")}</tr>`).join("")}</table></div>
        <div class="wmm-op">→</div>
        <div><div class="wcap"><code>${esc(call)}</code>, shape ${shape}</div><table class="wmat">${flatRes.map((r, i) => `<tr>${r.map((x, j) => `<td class="g${(ax === "0" ? j : ax === "1" ? (keep ? i : j) : 0) % 4}">${fmt(x)}</td>`).join("")}</tr>`).join("")}</table></div></div>
        <div class="wmsg">${ax === "none" ? "With no axis, every entry is combined into one number." : ax === "0" ? `axis=0 collapses the rows: entries that differ only in their row index are combined, giving one result per column.` : `axis=1 collapses the columns: one result per row.`}${keep ? " keepdims keeps the collapsed axis with length 1, so the result still broadcasts against X." : ""}</div>`;
    }
    draw();
  };

  // ---- broadcasting: align two shapes from the right
  W.broadcast = (root, p) => {
    const presets = p.presets || [["(3,1)", "(4,)"], ["(3,4)", "(4,)"], ["(3,4)", "(3,1)"], ["(3,4)", "(3,)"], ["(2,1,4)", "(3,1)"], ["(3,)", "(3,1)"]];
    let sa = presets[0][0], sb = presets[0][1];
    root.classList.add("w-blocks");
    const form = div("wbc-form");
    form.innerHTML = `<label>${tex("a")} shape <input type="text" class="wsl-in short" value="${sa}" spellcheck="false"></label><label>${tex("b")} shape <input type="text" class="wsl-in short" value="${sb}" spellcheck="false"></label>`;
    const [ia, ib] = form.querySelectorAll("input");
    const pre = buttons(presets.map(([a, b], k) => [String(k), `<code>${a}</code> and <code>${b}</code>`]), (k) => { [sa, sb] = presets[+k]; ia.value = sa; ib.value = sb; draw(); }, "wpre wcode");
    const out = div("wbc-out");
    root.append(form, pre, out);
    const parse = (s) => {
      const t = s.replace(/[()\s]/g, "");
      if (t === "") return [];
      const parts = t.split(",").filter((x) => x !== "");
      if (!parts.every((x) => /^\d+$/.test(x))) throw new Error("bad");
      return parts.map(Number);
    };
    const shp = (s) => `(${s.join(", ")}${s.length === 1 ? "," : ""})`;
    function grid(shape, val, stretchTo) {
      // a 2-D (or 1-D) picture; stretched cells are dashed
      const [r, c] = shape.length === 1 ? [1, shape[0]] : shape;
      const [R2, C2] = stretchTo || [r, c];
      let h = `<table class="wmat wbc">`;
      for (let i = 0; i < R2; i++) {
        h += "<tr>";
        for (let j = 0; j < C2; j++) {
          const real = i < r && j < c;
          h += `<td class="${real ? "" : "ghost"}">${val(Math.min(i, r - 1), Math.min(j, c - 1))}</td>`;
        }
        h += "</tr>";
      }
      return h + "</table>";
    }
    function draw() {
      sa = ia.value; sb = ib.value;
      let A, B;
      try { A = parse(sa); B = parse(sb); } catch (e) { out.innerHTML = `<div class="wmsg warn">Write shapes like (3, 4) or (4,).</div>`; return; }
      const nd = Math.max(A.length, B.length);
      const PA = Array(nd - A.length).fill(1).concat(A), PB = Array(nd - B.length).fill(1).concat(B);
      const res = [], rows = [];
      let ok = true;
      for (let k = 0; k < nd; k++) {
        const a = PA[k], b = PB[k];
        let r, note;
        if (a === b) { r = a; note = "equal"; }
        else if (a === 1) { r = b; note = `stretch a: 1 → ${b}`; }
        else if (b === 1) { r = a; note = `stretch b: 1 → ${a}`; }
        else { r = null; note = `${a} ≠ ${b}: incompatible`; ok = false; }
        res.push(r);
        rows.push(`<tr class="${r === null ? "bad" : ""}"><td>axis ${k - nd}</td><td>${k < nd - A.length ? `<span class="pad">1</span>` : a}</td><td>${k < nd - B.length ? `<span class="pad">1</span>` : b}</td><td>${r === null ? "error" : r}</td><td class="muted">${note}</td></tr>`);
      }
      let html = `<table class="wtab wbc-tab"><tr><td></td><td>${tex("a")}</td><td>${tex("b")}</td><td>result</td><td></td></tr>${rows.join("")}</table>`;
      if (!ok) html += `<div class="wmsg bad">ValueError: operands could not be broadcast together with shapes ${shp(A)} ${shp(B)}.</div>`;
      else {
        html += `<div class="wmsg ok">${tex("a + b")} has shape <code>${shp(res)}</code>.${A.length !== B.length ? ` The shorter shape was padded with 1s on the left (the faded 1s).` : ""}${(sa.replace(/\s/g, "") === "(3,)" && sb.replace(/\s/g, "") === "(3,1)") ? " This is the silent bug of §5.1.6: no error, but a (3, 3) table instead of 3 numbers." : ""}</div>`;
        if (nd <= 2 && res.every((x) => x <= 6)) {
          const two = (s) => (s.length === 1 ? [1, s[0]] : s.length === 0 ? [1, 1] : s);
          const RA = two(PA), RB = two(PB), RR = two(res);
          const vb = (i, j) => (RB[0] > 1 ? 10 * i : 0) + j;
          const aval = (i, j) => (RA[0] > 1 ? 10 * i : 0) + (RA[1] > 1 ? j : 0);
          html += `<div class="wbc-pics"><div><div class="wcap">${tex("a")} ${shp(A)}</div>${grid(RA, aval, RR)}</div><div class="wmm-op">+</div>
            <div><div class="wcap">${tex("b")} ${shp(B)}</div>${grid(RB, vb, RR)}</div><div class="wmm-op">=</div>
            <div><div class="wcap">result ${shp(res)}</div>${grid(RR, (i, j) => aval(Math.min(i, RA[0] - 1), Math.min(j, RA[1] - 1)) + vb(Math.min(i, RB[0] - 1), Math.min(j, RB[1] - 1)))}</div></div>
            <div class="wcap">Faded cells are copies made by stretching a size-1 axis; NumPy does this without copying memory.</div>`;
        }
      }
      out.innerHTML = html;
    }
    ia.addEventListener("input", draw); ib.addEventListener("input", draw);
    draw();
  };

  // ---- mount
  window.AIO_W = {
    mount(el, ctx) {
      if (el.dataset.ready) return;
      const name = el.dataset.w;
      const fn = W[name];
      if (!fn) { el.textContent = `Unknown figure: ${name}`; return; }
      let params = {};
      try { params = JSON.parse(el.dataset.p || "{}"); } catch (e) { params = {}; }
      el.dataset.ready = "1";
      el.classList.add("w-" + name);
      fn(el, params, ctx || {});
    },
    W,
    util: { Plane, slider, buttons, setPressed, tex, num, vec, div, esc, svgEl, clamp },
  };
})();
