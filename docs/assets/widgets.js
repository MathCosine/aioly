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

  // ---- small 2x2 helpers
  const eig2 = (A) => {
    // real eigenvalues and unit eigenvectors of a 2x2 matrix, or null if complex
    const tr = A[0][0] + A[1][1], det = A[0][0] * A[1][1] - A[0][1] * A[1][0], disc = tr * tr / 4 - det;
    if (disc < -1e-12) return { tr, det, complex: [tr / 2, Math.sqrt(-disc)] };
    const s = Math.sqrt(Math.max(0, disc)), lams = [tr / 2 + s, tr / 2 - s];
    const vecs = lams.map((l) => {
      const a = A[0][0] - l, b = A[0][1], c = A[1][0], d = A[1][1] - l;
      let v = Math.hypot(a, b) > Math.hypot(c, d) ? [-b, a] : [-d, c];
      if (Math.hypot(...v) < 1e-12) v = Math.abs(a) + Math.abs(b) + Math.abs(c) + Math.abs(d) < 1e-12 ? [1, 0] : [1, 0];
      const n = Math.hypot(...v);
      return [v[0] / n, v[1] / n];
    });
    return { tr, det, lams, vecs, repeated: s < 1e-9 };
  };
  const matPresets = (keys, extra) => Object.assign({}, ...keys.map((k) => ({ [k]: PRESETS[k] })), extra || {});

  // ---- eigenvectors: drag x and watch Ax
  W.eigen = (root, p) => {
    const P0 = matPresets([], {
      e62: { name: "Example 6.2", A: [[2, 1], [1, 2]] }, e67: { name: "Example 6.7", A: [[4, 1], [2, 3]] },
      ind: { name: "[1 2; 2 1]", A: [[1, 2], [2, 1]] }, rot: { name: "rotation", A: [[0, -1], [1, 0]] },
      sh: { name: "shear", A: [[1, 1], [0, 1]] }, sc: { name: "scale", A: [[2, 0], [0, 0.5]] },
    });
    let key = p.preset || "e62", A = JSON.parse(JSON.stringify(P0[key].A)), x = p.x || [1, 0.3], circ = !!p.circle;
    const host = div("wfig-plane"), side = div("wside");
    root.append(host, side);
    const P = Plane(host, { xlim: [-4.5, 4.5], ylim: [-4.5, 4.5], label: "A vector x and its image Ax" });
    const pre = buttons(Object.entries(P0).map(([k, v]) => [k, v.name]), (k) => { key = k; A = JSON.parse(JSON.stringify(P0[k].A)); setPressed(pre, k); draw(); }, "wpre");
    setPressed(pre, key);
    const tg = div("wtog", `<label><input type="checkbox" ${circ ? "checked" : ""}> Show the unit circle and its image</label>`);
    tg.querySelector("input").onchange = (e) => { circ = e.target.checked; draw(); };
    const read = div("wread");
    side.append(pre, tg, read);
    const hx = P.handle(() => x, (q) => { x = q; draw(); }, "h1", 0.05);
    function draw() {
      P.clear();
      const E = eig2(A);
      if (E.vecs) E.vecs.forEach((v, i) => { if (i === 0 || !E.repeated) P.ray([0, 0], v, "wspan-line"); });
      if (circ) {
        const c = [], im = [];
        for (let k = 0; k <= 96; k++) { const t = (2 * Math.PI * k) / 96; const u = [Math.cos(t), Math.sin(t)]; c.push(u); im.push(mapPt(A, u)); }
        P.path(c, "wl-d", true); P.path(im, "wellipse", true);
      }
      const Ax = mapPt(A, x);
      P.arrow([0, 0], Ax, "a2");
      P.arrow([0, 0], x, "a1");
      P.tip(x, "x", "wtx t1"); P.tip(Ax, "Ax", "wtx t2");
      hx.place();
      const nx = Math.hypot(...x), nA = Math.hypot(...Ax);
      const cross = x[0] * Ax[1] - x[1] * Ax[0];
      const par = nx > 1e-6 && (nA < 1e-6 || Math.abs(cross) / (nx * nA) < 0.03);
      const lam = par ? (nA < 1e-6 ? 0 : (x[0] * Ax[0] + x[1] * Ax[1]) / (nx * nx)) : null;
      const eigTxt = E.complex ? `complex: ${tex(`${num(E.complex[0])} \\pm ${num(E.complex[1])}i`)}, so no real direction is kept` :
        `${tex(`\\lambda = ${num(E.lams[0], 3)}`)} and ${tex(num(E.lams[1], 3))}${E.repeated ? " (a double root)" : ""}`;
      read.innerHTML = `<div class="wbig">${tex(`A = ${mat(A)}`)}</div>
        <table class="wtab"><tr><td>${tex("\\operatorname{tr}A,\\ \\det A")}</td><td>${tex(`${num(E.tr, 3)},\\ ${num(E.det, 3)}`)}</td></tr>
        <tr><td>${tex("p(\\lambda)")}</td><td>${tex(`\\lambda^2 ${term(-E.tr, "\\lambda")} ${E.det < 0 ? "-" : "+"} ${num(Math.abs(E.det), 3)}`)}</td></tr>
        <tr><td>eigenvalues</td><td>${eigTxt}</td></tr></table>
        <div class="wmsg ${par ? "ok" : ""}">${par ? `Ax is parallel to x: x is an eigenvector, with ${tex(`\\lambda \\approx ${num(lam, 2)}`)}.` : "Drag x until Ax points along the same line (the faint lines are the eigenvector directions)."}</div>`;
    }
    draw();
  };

  // ---- quadratic forms: contours of x^T A x and definiteness
  W.quadform = (root, p) => {
    let a = p.a != null ? p.a : 2, b = p.b != null ? p.b : -1, c = p.c != null ? p.c : 2;
    const host = div("wfig-plane"), side = div("wside");
    root.append(host, side);
    const P = Plane(host, { xlim: [-3, 3], ylim: [-3, 3], label: "Level curves of a quadratic form" });
    const sa = slider(tex("a"), -3, 3, 0.1, a, (v) => { a = v; draw(); });
    const sb = slider(tex("b"), -3, 3, 0.1, b, (v) => { b = v; draw(); });
    const sc = slider(tex("c"), -3, 3, 0.1, c, (v) => { c = v; draw(); });
    const read = div("wread");
    side.append(sa.el, sb.el, sc.el, read);
    function level(lams, Q, k, cls) {
      // points with lams[0] y1^2 + lams[1] y2^2 = k, y = Q^T x
      const [l1, l2] = lams, pts = [];
      const toX = (y1, y2) => [Q[0][0] * y1 + Q[0][1] * y2, Q[1][0] * y1 + Q[1][1] * y2];
      if (l1 * k > 0 && l2 * k > 0) {
        for (let t = 0; t <= 96; t++) { const s = (2 * Math.PI * t) / 96; pts.push(toX(Math.sqrt(k / l1) * Math.cos(s), Math.sqrt(k / l2) * Math.sin(s))); }
        P.path(pts, cls, true);
      } else if (l1 * k > 0 && l2 * k < 0) {
        for (const sg of [1, -1]) { const br = []; for (let t = -40; t <= 40; t++) { const u = t / 13; br.push(toX(sg * Math.sqrt(k / l1) * Math.cosh(u), Math.sqrt(-k / l2) * Math.sinh(u))); } P.path(br, cls); }
      } else if (l2 * k > 0 && l1 * k < 0) {
        for (const sg of [1, -1]) { const br = []; for (let t = -40; t <= 40; t++) { const u = t / 13; br.push(toX(Math.sqrt(-k / l1) * Math.sinh(u), sg * Math.sqrt(k / l2) * Math.cosh(u))); } P.path(br, cls); }
      } else if (Math.abs(l2) < 1e-9 && l1 * k > 0) {
        for (const sg of [1, -1]) P.ray(toX(sg * Math.sqrt(k / l1), 0), toX(0, 1), cls);
      } else if (Math.abs(l1) < 1e-9 && l2 * k > 0) {
        for (const sg of [1, -1]) P.ray(toX(0, sg * Math.sqrt(k / l2)), toX(1, 0), cls);
      }
    }
    function draw() {
      P.clear();
      const A = [[a, b], [b, c]], E = eig2(A);
      const Q = [[E.vecs[0][0], E.vecs[1][0]], [E.vecs[0][1], E.vecs[1][1]]];
      for (const k of [0.5, 1, 2, 4, 7]) { level(E.lams, Q, k, "wlev pos"); level(E.lams, Q, -k, "wlev neg"); }
      if (E.lams[0] * E.lams[1] < -1e-9) {
        // zero level set: two lines through the origin
        const [l1, l2] = E.lams, r = Math.sqrt(-l1 / l2);
        for (const sg of [1, -1]) P.ray([0, 0], [Q[0][0] + sg * r * Q[0][1], Q[1][0] + sg * r * Q[1][1]], "wlev zero");
      }
      E.vecs.forEach((v, i) => { P.arrow([0, 0], v, i ? "a2" : "a1"); });
      const [l1, l2] = E.lams, eps = 1e-9;
      const kind = l2 > eps ? ["positive definite", "ok", "every level curve is an ellipse: the bowl has a single lowest point"] :
        l2 > -eps && l1 > eps ? ["positive semidefinite, not definite", "warn", "a whole line through the origin has value 0: a valley floor"] :
        l1 < -eps && l2 < -eps ? ["negative definite", "warn", "an upside-down bowl"] :
        l1 > eps && l2 < -eps ? ["indefinite", "bad", "positive in some directions, negative in others: a saddle"] :
        l1 < eps && l1 > -eps && l2 < -eps ? ["negative semidefinite", "warn", "a ridge"] : ["zero", "", ""];
      read.innerHTML = `<div class="wbig">${tex(`A = ${mat(A, 1)}`)}</div>
        <div>${tex(`\\mathbf{x}^\\top A\\mathbf{x} = ${term(a, "x_1^2", true)} ${term(2 * b, "x_1x_2")} ${term(c, "x_2^2")}`)}</div>
        <table class="wtab"><tr><td>eigenvalues</td><td>${tex(`${num(l1, 3)},\\ ${num(l2, 3)}`)}</td></tr>
        <tr><td>${tex("\\det A")}</td><td>${tex(num(a * c - b * b, 3))}</td></tr></table>
        <div class="wmsg ${kind[1]}"><b>${kind[0]}</b>${kind[2] ? `: ${kind[2]}.` : ""}</div>
        <div class="wkey"><span class="k1"></span>positive levels <span class="k3"></span>negative levels; arrows: eigenvectors</div>`;
    }
    draw();
  };

  // ---- the SVD of a 2x2 matrix: circle to ellipse
  const svd2 = (A) => {
    const AtA = [[A[0][0] ** 2 + A[1][0] ** 2, A[0][0] * A[0][1] + A[1][0] * A[1][1]], [0, A[0][1] ** 2 + A[1][1] ** 2]];
    AtA[1][0] = AtA[0][1];
    const E = eig2(AtA);
    const s = E.lams.map((l) => Math.sqrt(Math.max(0, l)));
    const V = E.vecs;
    const U = V.map((v, i) => { const w = mapPt(A, v); const n = s[i] > 1e-9 ? s[i] : 1; return s[i] > 1e-9 ? [w[0] / n, w[1] / n] : [-V[0][1], V[0][0]]; });
    return { s, U, V };
  };
  W.svd = (root, p) => {
    let A = JSON.parse(JSON.stringify(p.A || [[3, 0], [4, 5]]));
    const host = div("wfig-plane"), side = div("wside");
    root.append(host, side);
    const P = Plane(host, { xlim: [-7, 7], ylim: [-7, 7], label: "The SVD: a circle and its image ellipse" });
    const pre = buttons([["e", "Example 6.18"], ["f", "Figure 6.1"], ["r", "rotation"], ["k", "rank one"]], (k) => {
      A = { e: [[3, 0], [4, 5]], f: [[2, 1], [1, 2]], r: [[0, -2], [2, 0]], k: [[2, 4], [1, 2]] }[k]; setPressed(pre, k); draw();
    }, "wpre");
    setPressed(pre, "e");
    const read = div("wread");
    side.append(pre, read);
    const h1 = P.handle(() => [A[0][0], A[1][0]], (q) => { A[0][0] = q[0]; A[1][0] = q[1]; setPressed(pre, ""); draw(); }, "h1", 0.5);
    const h2 = P.handle(() => [A[0][1], A[1][1]], (q) => { A[0][1] = q[0]; A[1][1] = q[1]; setPressed(pre, ""); draw(); }, "h2", 0.5);
    function draw() {
      P.clear();
      const { s, U, V } = svd2(A);
      const c = [], im = [];
      for (let k = 0; k <= 120; k++) { const t = (2 * Math.PI * k) / 120; const u = [Math.cos(t), Math.sin(t)]; c.push(u); im.push(mapPt(A, u)); }
      P.path(c, "wl-d", true);
      P.path(im, "wellipse", true);
      P.arrow([0, 0], V[0], "c1"); P.arrow([0, 0], V[1], "c2");
      P.arrow([0, 0], [s[0] * U[0][0], s[0] * U[0][1]], "a1");
      P.arrow([0, 0], [s[1] * U[1][0], s[1] * U[1][1]], "a2");
      P.tip([s[0] * U[0][0], s[0] * U[0][1]], "σ₁u₁", "wtx t1");
      if (s[1] > 0.3) P.tip([s[1] * U[1][0], s[1] * U[1][1]], "σ₂u₂", "wtx t2");
      P.tip(V[0], "v₁", "wtx sm"); P.tip(V[1], "v₂", "wtx sm");
      h1.place(); h2.place();
      const det = A[0][0] * A[1][1] - A[0][1] * A[1][0];
      read.innerHTML = `<div class="wbig">${tex(`A = ${mat(A, 1)}`)}</div>
        <table class="wtab"><tr><td>${tex("\\sigma_1,\\ \\sigma_2")}</td><td>${tex(`${num(s[0], 3)},\\ ${num(s[1], 3)}`)}</td></tr>
        <tr><td>${tex("\\mathbf{v}_1,\\ \\mathbf{v}_2")}</td><td>${tex(`${vec(V[0], 3)},\\ ${vec(V[1], 3)}`)}</td></tr>
        <tr><td>${tex("\\mathbf{u}_1,\\ \\mathbf{u}_2")}</td><td>${tex(`${vec(U[0], 3)},\\ ${vec(U[1], 3)}`)}</td></tr>
        <tr><td>${tex("\\sigma_1\\sigma_2")} vs ${tex("|\\det A|")}</td><td>${tex(`${num(s[0] * s[1], 3)},\\ ${num(Math.abs(det), 3)}`)}</td></tr>
        <tr><td>rank</td><td>${tex(String((s[0] > 1e-9) + (s[1] > 1e-9)))}</td></tr></table>
        <div class="wmsg">The unit circle (dashed) maps to the ellipse. The right singular vectors ${tex("\\mathbf{v}_i")} (faint) land on its axes ${tex("\\sigma_i\\mathbf{u}_i")}.</div>`;
    }
    draw();
  };

  // ---- best rank-k approximation of an image (Eckart-Young)
  W.lowrank = (root, p) => {
    const N = 64;
    // a synthetic grey-scale picture: soft shapes and a gradient
    const img = [];
    for (let i = 0; i < N; i++) {
      const row = [];
      for (let j = 0; j < N; j++) {
        const x = j / (N - 1), y = i / (N - 1);
        let v = 0.25 + 0.35 * x;
        if ((x - 0.32) ** 2 + (y - 0.36) ** 2 < 0.045) v = 0.95;
        if (Math.abs(x - 0.68) < 0.14 && Math.abs(y - 0.62) < 0.2) v = 0.08;
        if (Math.abs(y - 0.85) < 0.035 && x > 0.1 && x < 0.9) v = 0.7;
        if (Math.abs(x - y) < 0.03 && x < 0.5) v = 0.1;
        row.push(v);
      }
      img.push(row);
    }
    // top singular triples by power iteration with deflation on A^T A
    const K = 24, comps = [];
    const R = img.map((r) => r.slice());
    let total = 0;
    for (const r of img) for (const v of r) total += v * v;
    for (let k = 0; k < K; k++) {
      let v = Array.from({ length: N }, (_, j) => Math.sin(1 + j * (k + 1.3)));
      let sig = 0, u = null;
      for (let it = 0; it < 120; it++) {
        const w = R.map((r) => r.reduce((s, a, j) => s + a * v[j], 0));
        const z = Array(N).fill(0);
        for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) z[j] += R[i][j] * w[i];
        const n = Math.hypot(...z) || 1;
        v = z.map((t) => t / n);
      }
      const w = R.map((r) => r.reduce((s, a, j) => s + a * v[j], 0));
      sig = Math.hypot(...w);
      u = w.map((t) => t / (sig || 1));
      for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) R[i][j] -= sig * u[i] * v[j];
      comps.push({ sig, u, v });
    }
    let k = p.k || 3;
    root.classList.add("w-blocks");
    const row = div("wlr-row");
    const mk = (cap) => { const d = div("wlr-pane"); const cv = document.createElement("canvas"); cv.width = N; cv.height = N; const c2 = div("wcap", cap); d.append(cv, c2); row.append(d); return { cv, c2 }; };
    const orig = mk("original (64 × 64)"), appr = mk("");
    const bars = div("wlr-bars");
    const sl = slider(tex("k"), 1, K, 1, k, (x) => { k = x; draw(); }, (x) => String(x));
    const read = div("wread");
    root.append(row, sl.el, bars, read);
    const paint = (cv, M) => {
      const ctx = cv.getContext("2d"), im = ctx.createImageData(N, N);
      for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const g = Math.max(0, Math.min(255, Math.round(M[i][j] * 255))); const o = 4 * (i * N + j); im.data[o] = im.data[o + 1] = im.data[o + 2] = g; im.data[o + 3] = 255; }
      ctx.putImageData(im, 0, 0);
    };
    paint(orig.cv, img);
    const smax = comps[0].sig;
    bars.innerHTML = comps.map((c, i) => `<i style="height:${Math.max(2, (60 * c.sig) / smax)}px" data-i="${i}"></i>`).join("");
    function draw() {
      const M = Array.from({ length: N }, () => Array(N).fill(0));
      for (let t = 0; t < k; t++) { const { sig, u, v } = comps[t]; for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) M[i][j] += sig * u[i] * v[j]; }
      paint(appr.cv, M);
      let kept = 0;
      for (let t = 0; t < k; t++) kept += comps[t].sig ** 2;
      const err = Math.sqrt(Math.max(0, total - kept) / total);
      appr.c2.textContent = `rank ${k} approximation`;
      bars.querySelectorAll("i").forEach((b) => b.classList.toggle("on", +b.dataset.i < k));
      read.innerHTML = `<div>Relative error ${tex(`\\|A - A_k\\|_F / \\|A\\|_F = ${num(100 * err, 1)}\\%`)}. Storage: ${tex(`k(m + n + 1) = ${k * (2 * N + 1)}`)} numbers instead of ${tex(`mn = ${N * N}`)}.</div>
        <div class="wmsg">The bars are the singular values ${tex("\\sigma_1 \\ge \\sigma_2 \\ge \\cdots")}; the highlighted ones are kept. Eckart–Young says no rank-${k} matrix is closer to the image.</div>`;
    }
    draw();
  };

  // ---- contour lines of f over the plane (marching squares)
  function contours(P, f, levels, clsOf, n = 70) {
    const [x0, x1] = P.xlim, [y0, y1] = P.ylim;
    const dx = (x1 - x0) / n, dy = (y1 - y0) / n;
    const V = [];
    for (let i = 0; i <= n; i++) { V.push([]); for (let j = 0; j <= n; j++) V[i].push(f(x0 + j * dx, y0 + i * dy)); }
    for (const L of levels) {
      let d = "";
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const a = V[i][j], b = V[i][j + 1], c = V[i + 1][j + 1], e = V[i + 1][j];
        const pts = [];
        const edge = (p, q, va, vb) => { if ((va - L) * (vb - L) < 0) { const t = (L - va) / (vb - va); pts.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]); } };
        const A = [x0 + j * dx, y0 + i * dy], B = [A[0] + dx, A[1]], C = [A[0] + dx, A[1] + dy], E = [A[0], A[1] + dy];
        edge(A, B, a, b); edge(B, C, b, c); edge(C, E, c, e); edge(E, A, e, a);
        for (let k = 0; k + 1 < pts.length; k += 2) d += `M${P.X(pts[k][0]).toFixed(1)},${P.Y(pts[k][1]).toFixed(1)}L${P.X(pts[k + 1][0]).toFixed(1)},${P.Y(pts[k + 1][1]).toFixed(1)}`;
      }
      if (d) svgEl("path", { d, class: clsOf(L) }, P.layer);
    }
  }
  const FUN2 = {
    bowl: { name: "x² + 3y²", f: (x, y) => x * x + 3 * y * y, g: (x, y) => [2 * x, 6 * y], H: () => [[2, 0], [0, 6]], tex: "x^2 + 3y^2", lv: [0.5, 1, 2, 4, 7, 11, 16] },
    tilt: { name: "x² + xy + y²", f: (x, y) => x * x + x * y + y * y, g: (x, y) => [2 * x + y, x + 2 * y], H: () => [[2, 1], [1, 2]], tex: "x^2 + xy + y^2", lv: [0.5, 1, 2, 4, 7, 11] },
    sad: { name: "x² − y²", f: (x, y) => x * x - y * y, g: (x, y) => [2 * x, -2 * y], H: () => [[2, 0], [0, -2]], tex: "x^2 - y^2", lv: [-6, -4, -2, -1, -0.3, 0.3, 1, 2, 4, 6] },
    cub: { name: "x³ − 3x + y²", f: (x, y) => x ** 3 - 3 * x + y * y, g: (x, y) => [3 * x * x - 3, 2 * y], H: (x) => [[6 * x, 0], [0, 2]], tex: "x^3 - 3x + y^2", lv: [-3, -2, -1.5, -1, 0, 1, 2, 3, 5] },
    ex73: { name: "x²y + sin y", f: (x, y) => x * x * y + Math.sin(y), g: (x, y) => [2 * x * y, x * x + Math.cos(y)], H: (x, y) => [[2 * y, 2 * x], [2 * x, -Math.sin(y)]], tex: "x^2y + \\sin y", lv: [-6, -4, -2, -1, 0, 1, 2, 4, 6] },
  };

  // ---- gradient, directional derivative and the Hessian on a contour map
  W.gradient = (root, p) => {
    let key = p.f || "bowl", pt = p.at || [1, 1], ang = p.angle != null ? p.angle : 53.13;
    const host = div("wfig-plane"), side = div("wside");
    root.append(host, side);
    const P = Plane(host, { xlim: [-3, 3], ylim: [-3, 3], label: "Contours, gradient and a direction" });
    const keys = p.fs || Object.keys(FUN2);
    const pre = buttons(keys.map((k) => [k, FUN2[k].name]), (k) => { key = k; setPressed(pre, k); draw(); }, "wpre");
    setPressed(pre, key);
    const sa = slider("u", 0, 360, 1, ang, (v) => { ang = v; draw(); }, (v) => `${Math.round(v)}°`);
    const read = div("wread");
    side.append(pre, sa.el, read);
    const h = P.handle(() => pt, (q) => { pt = q; draw(); }, "h1", 0.25);
    function draw() {
      P.clear();
      const F = FUN2[key];
      contours(P, F.f, F.lv, (L) => (L < 0 ? "wlev neg" : Math.abs(L) < 1e-9 ? "wlev zero" : "wlev pos"));
      const g = F.g(pt[0], pt[1]), ng = Math.hypot(...g);
      const u = [Math.cos((ang * Math.PI) / 180), Math.sin((ang * Math.PI) / 180)];
      const sc = ng > 1.5 ? 1.5 / ng : 1;
      P.arrow(pt, [pt[0] + sc * g[0], pt[1] + sc * g[1]], "a3");
      P.arrow(pt, [pt[0] + u[0], pt[1] + u[1]], "a2");
      P.text([pt[0] + sc * g[0], pt[1] + sc * g[1]], "∇f", "wtx t3", 6, -6);
      P.text([pt[0] + u[0], pt[1] + u[1]], "u", "wtx t2", 6, -6);
      h.place();
      const H = F.H(pt[0], pt[1]), E = eig2(H), du = g[0] * u[0] + g[1] * u[1];
      const crit = ng < 1e-6;
      const cls = !crit ? "" : E.lams[1] > 1e-9 ? "a local minimum" : E.lams[0] < -1e-9 ? "a local maximum" : E.lams[0] > 1e-9 && E.lams[1] < -1e-9 ? "a saddle point" : "not settled by the Hessian";
      read.innerHTML = `<div>${tex(`f(x, y) = ${F.tex}`)}</div>
        <table class="wtab"><tr><td>point</td><td>${tex(vec(pt))}</td></tr>
        <tr><td>${tex("\\nabla f")}</td><td>${tex(vec(g, 3))}, length ${tex(num(ng, 3))}</td></tr>
        <tr><td>${tex("D_{\\mathbf{u}}f = \\nabla f\\cdot\\mathbf{u}")}</td><td>${tex(num(du, 3))}</td></tr>
        <tr><td>Hessian</td><td>${tex(mat(H))}, eigenvalues ${tex(`${num(E.lams[0], 2)},\\ ${num(E.lams[1], 2)}`)}</td></tr></table>
        <div class="wmsg ${crit ? "ok" : ""}">${crit ? `${tex("\\nabla f = \\mathbf{0}")}: a critical point, ${cls}.` : `The gradient (green) is perpendicular to the level curve and points uphill. Turn ${tex("\\mathbf{u}")}: ${tex("D_{\\mathbf{u}}f")} is largest, equal to ${tex("\\|\\nabla f\\|")}, when ${tex("\\mathbf{u}")} points along the gradient, and 0 along the level curve.`}</div>`;
    }
    draw();
  };

  // ---- one-variable functions: tangent line, Taylor and finite differences
  const FUN1 = {
    sin: { name: "sin x", f: Math.sin, d: Math.cos, d2: (x) => -Math.sin(x), xl: [-4, 4], yl: [-2, 2], tex: "\\sin x" },
    sig: { name: "sigmoid", f: (x) => 1 / (1 + Math.exp(-x)), d: (x) => { const s = 1 / (1 + Math.exp(-x)); return s * (1 - s); }, d2: (x) => { const s = 1 / (1 + Math.exp(-x)); return s * (1 - s) * (1 - 2 * s); }, xl: [-6, 6], yl: [-0.5, 1.5], tex: "\\sigma(x)" },
    cub: { name: "x³ − 3x", f: (x) => x ** 3 - 3 * x, d: (x) => 3 * x * x - 3, d2: (x) => 6 * x, xl: [-2.5, 2.5], yl: [-4, 4], tex: "x^3 - 3x" },
    exp: { name: "eˣ", f: Math.exp, d: Math.exp, d2: Math.exp, xl: [-3, 2.5], yl: [-1, 7], tex: "e^x" },
  };
  W.tangent = (root, p) => {
    let key = p.f || "sin", x0 = p.x != null ? p.x : 1, lh = 0, quad = false;
    const host = div("wfig-plane"), side = div("wside");
    root.append(host, side);
    let P;
    const mkPlane = () => { host.textContent = ""; const F = FUN1[key]; P = Plane(host, { xlim: F.xl, ylim: F.yl, step: 1 }); return P; };
    const pre = buttons(Object.entries(FUN1).map(([k, v]) => [k, v.name]), (k) => { key = k; x0 = Math.max(FUN1[k].xl[0] + 0.5, Math.min(FUN1[k].xl[1] - 0.5, x0)); setPressed(pre, k); build(); }, "wpre");
    setPressed(pre, key);
    const sx = slider(tex("x"), -3, 3, 0.05, x0, (v) => { x0 = v; draw(); });
    const sh = slider(tex("h"), -6, 0, 0.1, lh, (v) => { lh = v; draw(); }, (v) => (v <= -5.95 ? "10⁻⁶" : `10<sup>${num(v, 1)}</sup>`));
    const tg = div("wtog", `<label><input type="checkbox"> Add the quadratic Taylor term</label>`);
    tg.querySelector("input").onchange = (e) => { quad = e.target.checked; draw(); };
    const read = div("wread");
    side.append(pre, sx.el, sh.el, tg, read);
    function build() { mkPlane(); const F = FUN1[key]; const inp = sx.el.querySelector("input"); inp.min = F.xl[0] + 0.2; inp.max = F.xl[1] - 0.2; sx.set(x0); draw(); }
    function draw() {
      P.clear();
      const F = FUN1[key], h = 10 ** lh;
      const xs = [];
      for (let k = 0; k <= 200; k++) xs.push(F.xl[0] + ((F.xl[1] - F.xl[0]) * k) / 200);
      P.path(xs.map((x) => [x, F.f(x)]), "wcurve");
      const y0 = F.f(x0), m = F.d(x0), c2 = F.d2(x0) / 2;
      P.path(xs.map((x) => [x, y0 + m * (x - x0)]), "wtan");
      if (quad) P.path(xs.map((x) => [x, y0 + m * (x - x0) + c2 * (x - x0) ** 2]), "wtan q");
      const hv = Math.min(h, 3);
      P.line([x0 - 0.3, y0 - 0.3 * ((F.f(x0 + hv) - y0) / hv)], [x0 + hv + 0.3, F.f(x0 + hv) + 0.3 * ((F.f(x0 + hv) - y0) / hv)], "wsec");
      P.dot([x0, y0], "wdot", 4.5);
      P.dot([x0 + hv, F.f(x0 + hv)], "wdot d2", 3.5);
      const fwd = (F.f(x0 + h) - y0) / h, ctr = (F.f(x0 + h) - F.f(x0 - h)) / (2 * h);
      const e = (v) => (Math.abs(v - m) === 0 ? "0" : Math.abs(v - m).toExponential(1).replace(/e([+-])(\d+)/, (s, sg, d) => `\\times 10^{${sg === "-" ? "-" : ""}${d}}`));
      read.innerHTML = `<table class="wtab"><tr><td>${tex(`f(x) = ${F.tex}`)}</td><td>${tex(`f'(${num(x0)}) = ${num(m, 4)}`)}</td></tr>
        <tr><td>forward difference</td><td>${tex(num(fwd, 6))}, error ${tex(e(fwd))}</td></tr>
        <tr><td>central difference</td><td>${tex(num(ctr, 6))}, error ${tex(e(ctr))}</td></tr></table>
        <div class="wmsg">Blue: the tangent line ${tex("f(x_0) + f'(x_0)(x - x_0)")}${quad ? ", dashed: plus the quadratic term" : ""}. Orange: the secant through ${tex("x_0")} and ${tex("x_0 + h")}. Shrink ${tex("h")}: both errors fall, the central one much faster, until rounding takes over below about ${tex("10^{-8}")}.</div>`;
    }
    build();
  };

  // ---- softmax, cross-entropy and its gradient
  W.softmax = (root, p) => {
    let z = (p.z || [2, 1, 0.1]).slice(), c = p.c || 0, T = 1;
    root.classList.add("w-blocks");
    const top = div("wsm-top");
    const sl = z.map((v, i) => slider(tex(`z_${i + 1}`), -5, 5, 0.1, v, (x) => { z[i] = x; draw(); }));
    const st = slider(tex("T"), 0.1, 5, 0.05, T, (x) => { T = x; draw(); });
    const cls = buttons(z.map((_, i) => [String(i), `correct class ${i + 1}`]), (k) => { c = +k; setPressed(cls, k); draw(); }, "wpre");
    setPressed(cls, String(c));
    const ctl = div("wside");
    sl.forEach((s) => ctl.append(s.el));
    ctl.append(st.el, cls);
    const pic = div("wsm-pic");
    top.append(ctl, pic);
    const read = div("wread");
    root.append(top, read);
    function draw() {
      const zz = z.map((v) => v / T), m = Math.max(...zz), e = zz.map((v) => Math.exp(v - m)), s = e.reduce((a, b) => a + b, 0), pr = e.map((v) => v / s);
      const loss = -Math.log(pr[c]);
      pic.innerHTML = `<div class="wsm-bars">${pr.map((q, i) => `<div class="wsm-col"><div class="wsm-bar${i === c ? " on" : ""}" style="height:${Math.max(1, 120 * q)}px"></div><div class="wsm-v">${num(q, 3)}</div><div class="wsm-l">${tex(`p_${i + 1}`)}</div></div>`).join("")}</div>
        <div class="wsm-bars grad">${pr.map((q, i) => { const g = (q - (i === c ? 1 : 0)) / T; return `<div class="wsm-col"><div class="wsm-g ${g < 0 ? "neg" : ""}" style="height:${Math.max(1, 60 * Math.abs(g))}px"></div><div class="wsm-v">${num(g, 3)}</div></div>`; }).join("")}</div>`;
      read.innerHTML = `<div>${tex(`\\ell = -\\log p_{${c + 1}} = ${num(loss, 3)}`)}, and ${tex(`\\nabla_{\\mathbf{z}}\\ell = ${T === 1 ? "" : "\\tfrac1T"}(\\mathbf{p} - \\mathbf{y})`)} (the lower bars): negative for the correct class, so gradient descent raises its score and lowers the others.</div>
        <div class="wmsg">Adding the same number to every score changes nothing. A temperature ${tex("T < 1")} sharpens the distribution; ${tex("T > 1")} flattens it.</div>`;
    }
    draw();
  };

  // ---- seeded random numbers for the probability figures
  const mulberry = (seed) => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const gaussFrom = (u) => () => { let a = 0; while (!a) a = u(); return Math.sqrt(-2 * Math.log(a)) * Math.cos(2 * Math.PI * u()); };
  const pct2 = (x) => `${num(100 * x, 1)}%`;

  // ---- Bayes' rule with natural frequencies
  W.bayes = (root, p) => {
    let prev = p.prior || 0.01, sens = p.sens || 0.99, fpr = p.fpr || 0.05;
    root.classList.add("w-blocks");
    const top = div("wsm-top");
    const ctl = div("wside");
    const s1 = slider("prior", 0.001, 0.5, 0.001, prev, (v) => { prev = v; draw(); }, pct2);
    const s2 = slider("detect", 0.5, 1, 0.005, sens, (v) => { sens = v; draw(); }, pct2);
    const s3 = slider("false +", 0, 0.5, 0.005, fpr, (v) => { fpr = v; draw(); }, pct2);
    [s1, s2, s3].forEach((s) => s.el.classList.add("wsl-wide"));
    const read = div("wread");
    ctl.append(s1.el, s2.el, s3.el, read);
    const grid = div("wbayes");
    top.append(grid, ctl);
    root.append(top);
    function draw() {
      const N = 1000, sick = Math.round(N * prev), tp = Math.round(sick * sens), fp = Math.round((N - sick) * fpr);
      let h = "";
      for (let i = 0; i < N; i++) {
        let c;
        if (i < sick) c = i < tp ? "tp" : "fn"; else c = i - sick < fp ? "fp" : "tn";
        h += `<i class="${c}"></i>`;
      }
      grid.innerHTML = h;
      const post = (sens * prev) / (sens * prev + fpr * (1 - prev));
      read.innerHTML = `<div class="wkey bayes-key"><span class="k-tp"></span>sick, positive <span class="k-fn"></span>sick, negative <span class="k-fp"></span>healthy, positive</div>
        <div>Of 1000 people, ${tp} sick people and ${fp} healthy people test positive.</div>
        <div class="wbig">${tex(`\\Pr(D \\mid +) = \\frac{${num(sens, 3)}\\cdot ${num(prev, 3)}}{${num(sens, 3)}\\cdot ${num(prev, 3)} + ${num(fpr, 3)}\\cdot ${num(1 - prev, 3)}} = ${num(100 * post, 1)}\\%`)}</div>`;
    }
    draw();
  };

  // ---- a small bar chart helper in its own SVG
  function chartBox(host, xlim, ylim, w = 420, h = 220) {
    const P = Plane(host, { xlim, ylim, w, grid: false });
    P.svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    const X = (x) => 36 + ((x - xlim[0]) / (xlim[1] - xlim[0])) * (w - 46), Y = (y) => h - 24 - ((y - ylim[0]) / (ylim[1] - ylim[0])) * (h - 34);
    return { svg: P.svg, layer: P.layer, X, Y, w, h, P };
  }

  // ---- the central limit theorem
  const DISTS = {
    unif: { name: "uniform[0, 1]", draw: (u) => u(), mu: 0.5, sd: Math.sqrt(1 / 12) },
    exp: { name: "exponential(1)", draw: (u) => -Math.log(1 - u()), mu: 1, sd: 1 },
    bern: { name: "Bernoulli(0.2)", draw: (u) => (u() < 0.2 ? 1 : 0), mu: 0.2, sd: Math.sqrt(0.16) },
    die: { name: "a die", draw: (u) => 1 + Math.floor(6 * u()), mu: 3.5, sd: Math.sqrt(35 / 12) },
  };
  W.clt = (root, p) => {
    let key = p.dist || "exp", n = p.n || 1, seed = 7;
    root.classList.add("w-blocks");
    const pre = buttons(Object.entries(DISTS).map(([k, v]) => [k, v.name]), (k) => { key = k; setPressed(pre, k); draw(); }, "wpre");
    setPressed(pre, key);
    const sn = slider(tex("n"), 1, 60, 1, n, (v) => { n = v; draw(); }, (v) => String(v));
    const again = Object.assign(document.createElement("button"), { type: "button", className: "btn btn-sm", textContent: "New samples" });
    again.onclick = () => { seed++; draw(); };
    const host = div("wclt");
    const read = div("wread");
    const row = div("wctl wtop"); row.append(again);
    root.append(pre, sn.el, row, host, read);
    function draw() {
      const D = DISTS[key], u = mulberry(seed * 9973 + n), M = 4000, means = [];
      for (let i = 0; i < M; i++) { let s = 0; for (let j = 0; j < n; j++) s += D.draw(u); means.push(s / n); }
      const sd = D.sd / Math.sqrt(n), lo = D.mu - 4.2 * sd, hi = D.mu + 4.2 * sd;
      const lo2 = Math.min(lo, Math.min(...means)), hi2 = Math.max(hi, Math.max(...means));
      const B = 40, bw = (hi2 - lo2) / B, cnt = Array(B).fill(0);
      for (const m of means) cnt[Math.min(B - 1, Math.max(0, Math.floor((m - lo2) / bw)))]++;
      const dens = cnt.map((c) => c / (M * bw)), peak = 1 / (sd * Math.sqrt(2 * Math.PI));
      const ymax = Math.max(peak, ...dens) * 1.08;
      host.textContent = "";
      const C = chartBox(host, [lo2, hi2], [0, ymax]);
      let bars = "";
      dens.forEach((d, i) => { const x0 = C.X(lo2 + i * bw), x1 = C.X(lo2 + (i + 1) * bw); bars += `M${x0.toFixed(1)},${C.Y(0).toFixed(1)}V${C.Y(d).toFixed(1)}H${x1.toFixed(1)}V${C.Y(0).toFixed(1)}Z`; });
      svgEl("path", { d: bars, class: "whist" }, C.layer);
      let curve = "";
      for (let k = 0; k <= 160; k++) { const x = lo2 + ((hi2 - lo2) * k) / 160; const y = peak * Math.exp(-0.5 * ((x - D.mu) / sd) ** 2); curve += `${k ? "L" : "M"}${C.X(x).toFixed(1)},${C.Y(y).toFixed(1)}`; }
      svgEl("path", { d: curve, class: "wnorm" }, C.layer);
      svgEl("line", { x1: C.X(lo2), x2: C.X(hi2), y1: C.Y(0), y2: C.Y(0), class: "wax" }, C.layer);
      const t = svgEl("text", { x: C.X(D.mu), y: C.h - 6, class: "wtx sm", "text-anchor": "middle" }, C.layer); t.textContent = `μ = ${num(D.mu, 2)}`;
      const avg = means.reduce((a, b) => a + b, 0) / M, sdd = Math.sqrt(means.reduce((a, b) => a + (b - avg) ** 2, 0) / M);
      read.innerHTML = `<div>4000 sample means of ${n} draw${n > 1 ? "s" : ""} each: average ${tex(num(avg, 4))}, standard deviation ${tex(num(sdd, 4))} against ${tex(`\\sigma/\\sqrt{n} = ${num(sd, 4)}`)}.</div>
        <div class="wmsg">The curve is ${tex("\\mathcal{N}(\\mu, \\sigma^2/n)")}. However skewed or lumpy the single draws are (${tex("n = 1")}), the means look Gaussian after a few dozen draws.</div>`;
    }
    draw();
  };

  // ---- a 2-D Gaussian: samples, covariance ellipses and eigenvectors
  W.gauss2d = (root, p) => {
    let s1 = p.s1 || 1.5, s2 = p.s2 || 0.7, rho = p.rho != null ? p.rho : 0.6, seed = 3;
    const host = div("wfig-plane"), side = div("wside");
    root.append(host, side);
    const P = Plane(host, { xlim: [-5, 5], ylim: [-5, 5], label: "Samples from a two-dimensional Gaussian" });
    const a = slider(tex("\\sigma_1"), 0.2, 2.5, 0.05, s1, (v) => { s1 = v; draw(); });
    const b = slider(tex("\\sigma_2"), 0.2, 2.5, 0.05, s2, (v) => { s2 = v; draw(); });
    const c = slider(tex("\\rho"), -0.95, 0.95, 0.05, rho, (v) => { rho = v; draw(); });
    const read = div("wread");
    side.append(a.el, b.el, c.el, read);
    function draw() {
      P.clear();
      const S = [[s1 * s1, rho * s1 * s2], [rho * s1 * s2, s2 * s2]];
      const l11 = s1, l21 = rho * s2, l22 = s2 * Math.sqrt(1 - rho * rho);
      const g = gaussFrom(mulberry(seed));
      let d = "";
      for (let i = 0; i < 400; i++) { const z1 = g(), z2 = g(); const x = l11 * z1, y = l21 * z1 + l22 * z2; d += `M${P.X(x).toFixed(1)},${P.Y(y).toFixed(1)}h0.01`; }
      svgEl("path", { d, class: "wscatter" }, P.layer);
      const E = eig2(S);
      for (const k of [1, 2]) {
        const pts = [];
        for (let t = 0; t <= 96; t++) { const s = (2 * Math.PI * t) / 96, y1 = k * Math.sqrt(E.lams[0]) * Math.cos(s), y2 = k * Math.sqrt(E.lams[1]) * Math.sin(s); pts.push([E.vecs[0][0] * y1 + E.vecs[1][0] * y2, E.vecs[0][1] * y1 + E.vecs[1][1] * y2]); }
        P.path(pts, "wellipse line", true);
      }
      P.arrow([0, 0], [Math.sqrt(E.lams[0]) * E.vecs[0][0], Math.sqrt(E.lams[0]) * E.vecs[0][1]], "a1");
      P.arrow([0, 0], [Math.sqrt(E.lams[1]) * E.vecs[1][0], Math.sqrt(E.lams[1]) * E.vecs[1][1]], "a2");
      read.innerHTML = `<div class="wbig">${tex(`\\Sigma = ${mat(S)}`)}</div>
        <div>Eigenvalues ${tex(`${num(E.lams[0], 3)},\\ ${num(E.lams[1], 3)}`)}; the arrows are ${tex("\\sqrt{\\lambda_i}\\,\\mathbf{q}_i")}.</div>
        <div class="wmsg">The ellipses are the contours ${tex("(\\mathbf{x} - \\boldsymbol\\mu)^\\top\\Sigma^{-1}(\\mathbf{x} - \\boldsymbol\\mu) = 1, 4")}: their axes are the eigenvectors of ${tex("\\Sigma")}, as in Figure 6.1. Samples are ${tex("L\\mathbf{z}")} with ${tex("LL^\\top = \\Sigma")} (Cholesky) and ${tex("\\mathbf{z} \\sim \\mathcal{N}(\\mathbf{0}, I)")}.</div>`;
    }
    draw();
  };

  // ---- Hoeffding, Chebyshev and the exact tail for coin flips
  const lgam = (x) => { // Lanczos log-gamma
    const g = [676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
    if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgam(1 - x);
    x -= 1; let a = 0.99999999999980993; const t = x + 7.5;
    for (let i = 0; i < 8; i++) a += g[i] / (x + i + 1);
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
  };
  const tailExact = (n, eps) => { let s = 0; for (let k = 0; k <= n; k++) if (Math.abs(k / n - 0.5) >= eps - 1e-12) s += Math.exp(lgam(n + 1) - lgam(k + 1) - lgam(n - k + 1) - n * Math.LN2); return Math.min(1, s); };
  W.hoeffding = (root, p) => {
    let eps = p.eps || 0.1, delta = 0.05;
    root.classList.add("w-blocks");
    const se = slider(tex("\\varepsilon"), 0.02, 0.25, 0.01, eps, (v) => { eps = v; draw(); });
    const sd = slider(tex("\\delta"), 0.01, 0.2, 0.01, delta, (v) => { delta = v; draw(); });
    const host = div("wclt");
    const read = div("wread");
    root.append(se.el, sd.el, host, read);
    function draw() {
      const ns = [], N = 1000;
      for (let n = 10; n <= N; n += 10) ns.push(n);
      host.textContent = "";
      const C = chartBox(host, [0, N], [-9, 0]);
      const ly = (v) => Math.log10(Math.max(1e-9, Math.min(1, v)));
      for (const k of [0, -3, -6, -9]) { svgEl("line", { x1: C.X(0), x2: C.X(N), y1: C.Y(k), y2: C.Y(k), class: "wgl" }, C.layer); const t = svgEl("text", { x: 4, y: C.Y(k) + 4, class: "wtx sm" }, C.layer); t.textContent = k === 0 ? "1" : `1e${k}`; }
      const line = (f, cls) => svgEl("path", { d: ns.map((n, i) => `${i ? "L" : "M"}${C.X(n).toFixed(1)},${C.Y(ly(f(n))).toFixed(1)}`).join(""), class: cls }, C.layer);
      line((n) => 0.25 / (n * eps * eps), "wb cheb");
      line((n) => 2 * Math.exp(-2 * n * eps * eps), "wb hoef");
      svgEl("path", { d: ns.filter((n) => tailExact(n, eps) > 1e-9).map((n, i) => `${i ? "L" : "M"}${C.X(n).toFixed(1)},${C.Y(ly(tailExact(n, eps))).toFixed(1)}`).join(""), class: "wb exact" }, C.layer);
      svgEl("line", { x1: C.X(0), x2: C.X(N), y1: C.Y(ly(delta)), y2: C.Y(ly(delta)), class: "wl-d" }, C.layer);
      const nH = Math.ceil(Math.log(2 / delta) / (2 * eps * eps)), nC = Math.ceil(0.25 / (delta * eps * eps));
      for (let k = 0; k <= N; k += 200) { const t = svgEl("text", { x: C.X(k), y: C.h - 6, class: "wtx sm", "text-anchor": k === N ? "end" : "middle" }, C.layer); t.textContent = k; }
      read.innerHTML = `<div class="wkey"><span class="k2"></span>exact probability ${tex("\\Pr(|\\bar X - 0.5| \\ge \\varepsilon)")} for a fair coin <span class="k1"></span>Hoeffding <span class="k3"></span>Chebyshev; dashed: ${tex("\\delta")}. Log scale, against ${tex("n")}.</div>
        <div>To push the failure probability below ${tex(`\\delta = ${num(delta, 2)}`)}: Hoeffding needs ${tex(`n \\ge ${nH}`)}, Chebyshev ${tex(`n \\ge ${nC}`)}.</div>`;
    }
    draw();
  };

  // ---- the log-likelihood of coin flips
  W.mle = (root, p) => {
    let n = p.n || 10, k = p.k || 7;
    const host = div("wclt"), side = div("wside");
    root.append(host, side);
    const sn = slider(tex("n"), 1, 50, 1, n, (v) => { n = v; if (k > n) { k = n; sk.set(k); } draw(); }, (v) => String(v));
    const sk = slider(tex("k"), 0, 50, 1, k, (v) => { k = Math.min(v, n); draw(); }, (v) => String(v));
    const read = div("wread");
    side.append(sn.el, sk.el, read);
    function draw() {
      const ll = (q) => (k ? k * Math.log(q) : 0) + (n - k ? (n - k) * Math.log(1 - q) : 0);
      const qs = []; for (let i = 1; i < 200; i++) qs.push(i / 200);
      const vals = qs.map(ll), top = Math.max(...vals), bot = Math.max(top - 12, Math.min(...vals));
      host.textContent = "";
      const C = chartBox(host, [0, 1], [bot, top + 0.6], 380, 220);
      svgEl("path", { d: qs.map((q, i) => `${i ? "L" : "M"}${C.X(q).toFixed(1)},${C.Y(Math.max(bot, vals[i])).toFixed(1)}`).join(""), class: "wcurve" }, C.layer);
      const ph = k / n;
      svgEl("line", { x1: C.X(ph), x2: C.X(ph), y1: C.Y(bot), y2: C.Y(top + 0.6), class: "wl-d" }, C.layer);
      for (const q of [0, 0.5, 1]) { const t = svgEl("text", { x: C.X(q), y: C.h - 6, class: "wtx sm", "text-anchor": "middle" }, C.layer); t.textContent = q; }
      const t = svgEl("text", { x: C.X(ph) + 6, y: C.Y(top) + 14, class: "wtx t3" }, C.layer); t.textContent = `p̂ = ${num(ph, 3)}`;
      read.innerHTML = `<div>${tex(`\\ell(p) = ${k}\\log p + ${n - k}\\log(1 - p)`)}</div><div class="wmsg">The log-likelihood peaks at ${tex(`\\hat p = k/n = ${num(ph, 3)}`)}. With more flips (same proportion) the peak gets sharper: the data pin ${tex("p")} down more precisely.</div>`;
    }
    draw();
  };

  // ---- gradient descent, momentum and Adam on f = (x1^2 + k x2^2)/2
  W.gd = (root, p) => {
    let kap = p.kappa || 10, lr = p.lr || 0.1, x0 = (p.x0 || [-9, 1.5]).slice(), method = p.method || "gd", steps = p.steps || 30;
    root.classList.add("w-blocks");
    const panes = div("wgd-panes");
    const left = div("wfig-plane"), right = div("wclt");
    panes.append(left, right);
    const P = Plane(left, { xlim: [-10, 10], ylim: [-4, 4], w: 420, step: 2, label: "Gradient descent paths over the contours" });
    const ctl = div("wgd-ctl");
    const meth = buttons([["gd", "gradient descent"], ["mom", "momentum 0.9"], ["adam", "Adam"]], (k) => { method = k; setPressed(meth, k); draw(); }, "wpre");
    setPressed(meth, method);
    const sk = slider(tex("\\kappa"), 1, 30, 1, kap, (v) => { kap = v; draw(); }, (v) => String(v));
    const sl = slider(tex("\\eta"), 0.005, 0.6, 0.005, lr, (v) => { lr = v; draw(); }, (v) => num(v, 3));
    const ss = slider("steps", 5, 80, 1, steps, (v) => { steps = v; draw(); }, (v) => String(v));
    [sk, sl, ss].forEach((x) => x.el.classList.add("wsl-wide"));
    ctl.append(meth, sk.el, sl.el, ss.el);
    const read = div("wread");
    root.append(panes, ctl, read);
    const h = P.handle(() => x0, (q) => { x0 = q; draw(); }, "h2", 0.5);
    const f = (x) => 0.5 * (x[0] * x[0] + kap * x[1] * x[1]);
    function run() {
      let x = x0.slice(), v = [0, 0], m = [0, 0], s2 = [0, 0];
      const xs = [x.slice()];
      for (let t = 1; t <= steps; t++) {
        const g = [x[0], kap * x[1]];
        if (method === "gd") x = [x[0] - lr * g[0], x[1] - lr * g[1]];
        else if (method === "mom") { v = [0.9 * v[0] + g[0], 0.9 * v[1] + g[1]]; x = [x[0] - lr * v[0], x[1] - lr * v[1]]; }
        else {
          m = [0.9 * m[0] + 0.1 * g[0], 0.9 * m[1] + 0.1 * g[1]];
          s2 = [0.999 * s2[0] + 0.001 * g[0] * g[0], 0.999 * s2[1] + 0.001 * g[1] * g[1]];
          const mh = [m[0] / (1 - 0.9 ** t), m[1] / (1 - 0.9 ** t)], sh = [s2[0] / (1 - 0.999 ** t), s2[1] / (1 - 0.999 ** t)];
          x = [x[0] - (lr * mh[0]) / (Math.sqrt(sh[0]) + 1e-8), x[1] - (lr * mh[1]) / (Math.sqrt(sh[1]) + 1e-8)];
        }
        if (!Number.isFinite(x[0]) || Math.abs(x[0]) > 1e6 || Math.abs(x[1]) > 1e6) { xs.push(x.slice()); break; }
        xs.push(x.slice());
      }
      return xs;
    }
    function draw() {
      P.clear();
      contours(P, (a, b) => 0.5 * (a * a + kap * b * b), [0.5, 2, 5, 10, 20, 35, 50], () => "wlev pos thin", 60);
      const xs = run();
      const clip = (q) => [clamp(q[0], -10.5, 10.5), clamp(q[1], -4.5, 4.5)];
      P.path(xs.map(clip), "wgdpath");
      xs.forEach((q, i) => { if (i && Math.abs(q[0]) < 10.5 && Math.abs(q[1]) < 4.5) P.dot(q, "wdot", 2.4); });
      P.dot([0, 0], "wdot d3", 3.5);
      h.place();
      // loss curve on a log scale
      right.textContent = "";
      const C = chartBox(right, [0, steps], [-6, 4], 300, 240);
      const ly = (v) => Math.log10(Math.max(1e-6, Math.min(1e4, v)));
      for (const k of [4, 2, 0, -2, -4, -6]) { svgEl("line", { x1: C.X(0), x2: C.X(steps), y1: C.Y(k), y2: C.Y(k), class: "wgl" }, C.layer); const t = svgEl("text", { x: 2, y: C.Y(k) + 4, class: "wtx sm" }, C.layer); t.textContent = `1e${k}`; }
      svgEl("path", { d: xs.map((q, i) => `${i ? "L" : "M"}${C.X(i).toFixed(1)},${C.Y(ly(f(q))).toFixed(1)}`).join(""), class: "wb hoef" }, C.layer);
      const t1 = svgEl("text", { x: C.X(steps / 2), y: C.h - 6, class: "wtx sm", "text-anchor": "middle" }, C.layer); t1.textContent = "step";
      const last = xs[xs.length - 1], diverged = !Number.isFinite(f(last)) || f(last) > f(x0) * 1.5;
      const lim = 2 / kap, best = 2 / (1 + kap);
      read.innerHTML = `<div>${tex(`f(\\mathbf{x}) = \\tfrac12(x_1^2 + ${kap}x_2^2)`)}: eigenvalues 1 and ${kap}, condition number ${tex(`\\kappa = ${kap}`)}. Right: ${tex("f(\\mathbf{x}_k)")} on a log scale.</div>
        <div class="wmsg ${diverged ? "bad" : ""}">${method === "gd" ? `Plain gradient descent converges exactly when ${tex(`\\eta < 2/\\lambda_{\\max} = ${num(lim, 3)}`)}; the best fixed step is ${tex(`2/(1 + \\kappa) = ${num(best, 3)}`)}, with error factor ${tex(`\\frac{\\kappa - 1}{\\kappa + 1} = ${num((kap - 1) / (kap + 1), 3)}`)} per step.` : method === "mom" ? "Momentum accumulates velocity along the valley floor, while the zigzag across it partly cancels." : "Adam divides each coordinate's step by a running estimate of its gradient size, so both directions move at a similar pace."} ${diverged ? "<b>Diverged.</b>" : `After ${xs.length - 1} steps ${tex(`f = ${f(last) < 1e-4 ? f(last).toExponential(1).replace(/e([+-])(\d+)/, (s0, sg, d) => `\\times 10^{${sg === "-" ? "-" : ""}${d}}`) : num(f(last), 4)}`)}.`}</div>`;
    }
    draw();
  };

  // ---- convexity: chords above, tangents below
  const FUNC = {
    sq: { name: "x²", f: (x) => x * x, d: (x) => 2 * x, xl: [-2.5, 2.5], yl: [-1, 6], cv: true },
    exp: { name: "eˣ", f: Math.exp, d: Math.exp, xl: [-2.5, 2], yl: [-1, 7], cv: true },
    abs: { name: "|x|", f: Math.abs, d: Math.sign, xl: [-2.5, 2.5], yl: [-1, 3], cv: true },
    cube: { name: "x³", f: (x) => x ** 3, d: (x) => 3 * x * x, xl: [-2, 2], yl: [-6, 6], cv: false },
    log: { name: "log x", f: Math.log, d: (x) => 1 / x, xl: [0.05, 4], yl: [-3, 2], cv: false },
    hinge: { name: "max(0, 1 − x)", f: (x) => Math.max(0, 1 - x), d: (x) => (x < 1 ? -1 : 0), xl: [-2, 3], yl: [-1, 3.5], cv: true },
  };
  W.convex = (root, p) => {
    let key = p.f || "sq", a = p.a != null ? p.a : -1.5, b = p.b != null ? p.b : 1.2, tan = true;
    const host = div("wfig-plane"), side = div("wside");
    root.append(host, side);
    let P;
    const sa = slider(tex("x"), -2.5, 2.5, 0.05, a, (v) => { a = v; draw(); });
    const sb = slider(tex("y"), -2.5, 2.5, 0.05, b, (v) => { b = v; draw(); });
    const pre = buttons(Object.entries(FUNC).map(([k, v]) => [k, v.name]), (k) => { key = k; setPressed(pre, k); build(); }, "wpre");
    setPressed(pre, key);
    const tg = div("wtog", `<label><input type="checkbox" checked> Tangent line at x</label>`);
    tg.querySelector("input").onchange = (e) => { tan = e.target.checked; draw(); };
    const read = div("wread");
    side.append(pre, sa.el, sb.el, tg, read);
    function build() {
      host.textContent = "";
      const F = FUNC[key];
      P = Plane(host, { xlim: F.xl, ylim: F.yl, step: 1 });
      for (const [s, v] of [[sa, a], [sb, b]]) { const inp = s.el.querySelector("input"); inp.min = F.xl[0] + 0.05; inp.max = F.xl[1] - 0.05; }
      a = clamp(a, F.xl[0] + 0.05, F.xl[1] - 0.05); b = clamp(b, F.xl[0] + 0.05, F.xl[1] - 0.05); sa.set(a); sb.set(b);
      draw();
    }
    function draw() {
      P.clear();
      const F = FUNC[key], xs = [];
      for (let k = 0; k <= 240; k++) xs.push(F.xl[0] + ((F.xl[1] - F.xl[0]) * k) / 240);
      P.path(xs.map((x) => [x, F.f(x)]), "wcurve");
      const fa = F.f(a), fb = F.f(b);
      let worst = 0;
      for (let k = 1; k < 60; k++) { const t = k / 60, z = t * a + (1 - t) * b, gap = t * fa + (1 - t) * fb - F.f(z); worst = Math.min(worst, gap); }
      P.line([a, fa], [b, fb], worst < -1e-9 ? "wchord bad" : "wchord");
      if (tan) P.path(xs.map((x) => [x, fa + F.d(a) * (x - a)]), "wtan");
      P.dot([a, fa], "wdot", 4.5); P.dot([b, fb], "wdot d2", 4.5);
      const below = tan && xs.some((x) => F.f(x) < fa + F.d(a) * (x - a) - 1e-9);
      read.innerHTML = `<div class="wmsg ${worst < -1e-9 ? "bad" : "ok"}">${worst < -1e-9 ? "The chord dips below the graph between these two points: not convex." : "The chord lies on or above the graph between these points."}${tan ? (below ? " The tangent line crosses above the graph somewhere, which a convex function never allows." : " The tangent line stays below the graph.") : ""}</div>
        <div>${F.cv ? `${esc(F.name)} is convex: every chord lies above the graph and every tangent below it.` : `${esc(F.name)} is not convex: find two points whose chord dips below the graph.`}</div>`;
    }
    build();
  };

  // ---- Lagrange multipliers: closest point on a line to the origin
  W.lagrange = (root, p) => {
    let a = (p.a || [1, 1]).slice(), b = p.b != null ? p.b : 2, t = p.t != null ? p.t : -1.2;
    const host = div("wfig-plane"), side = div("wside");
    root.append(host, side);
    const P = Plane(host, { xlim: [-4, 4], ylim: [-4, 4], label: "Minimizing the distance to the origin on a line" });
    const sb = slider(tex("b"), -4, 4, 0.1, b, (v) => { b = v; draw(); });
    const st = slider("move", -3, 3, 0.05, t, (v) => { t = v; draw(); }, (v) => num(v, 2));
    const read = div("wread");
    side.append(sb.el, st.el, read);
    const ha = P.handle(() => a, (q) => { if (Math.hypot(...q) > 0.3) { a = q; draw(); } }, "h1", 0.25);
    function draw() {
      P.clear();
      contours(P, (x, y) => x * x + y * y, [0.5, 1, 2, 4, 6, 9, 12], () => "wlev pos thin", 50);
      const n2 = a[0] * a[0] + a[1] * a[1], xs = [(b / n2) * a[0], (b / n2) * a[1]];
      const dir = [-a[1] / Math.sqrt(n2), a[0] / Math.sqrt(n2)];
      P.ray(xs, dir, "wln2");
      const x = [xs[0] + t * dir[0], xs[1] + t * dir[1]];
      const g = [2 * x[0], 2 * x[1]];
      const sc = Math.hypot(...g) > 2.2 ? 2.2 / Math.hypot(...g) : 1;
      P.arrow(x, [x[0] + sc * g[0], x[1] + sc * g[1]], "a3");
      P.arrow([0, 0], a, "a1");
      P.tip(a, "a", "wtx t1");
      P.dot(xs, "wdot d3", 4);
      P.dot(x, "wdot d2", 5);
      ha.place();
      const cos = (g[0] * a[0] + g[1] * a[1]) / ((Math.hypot(...g) || 1) * Math.sqrt(n2));
      const nu = -b * 2 / n2;
      read.innerHTML = `<div>Constraint ${tex(`\\mathbf{a}^\\top\\mathbf{x} = b`)} with ${tex(`\\mathbf{a} = ${vec(a)}`)}, ${tex(`b = ${num(b, 1)}`)}. Orange point: ${tex(`\\|\\mathbf{x}\\|^2 = ${num(x[0] * x[0] + x[1] * x[1], 3)}`)}; green arrow: ${tex("\\nabla f = 2\\mathbf{x}")}.</div>
        <div class="wmsg ${Math.abs(Math.abs(cos) - 1) < 1e-3 ? "ok" : ""}">${Math.abs(Math.abs(cos) - 1) < 1e-3 ? `Here ${tex("\\nabla f")} is parallel to ${tex("\\mathbf{a}")}: this is the optimum ${tex(`\\mathbf{x}^* = \\frac{b}{\\|\\mathbf{a}\\|^2}\\mathbf{a}`)}, with multiplier ${tex(`\\nu = ${num(nu, 3)}`)}, and the level curve touches the line.` : "Slide the point along the line. While the gradient has a component along the line, moving that way lowers f; at the optimum (green dot) the gradient is parallel to the normal a."}</div>`;
    }
    draw();
  };

  // ---- least squares by Householder QR (ridge via extra rows)
  function lstsq(A, b, lam = 0) {
    const n = A[0].length;
    const M = A.map((r, i) => [...r, b[i]]);
    if (lam > 0) for (let j = 0; j < n; j++) { const r = Array(n + 1).fill(0); r[j] = Math.sqrt(lam); M.push(r); }
    const m = M.length;
    for (let k = 0; k < n; k++) {
      let s = 0;
      for (let i = k; i < m; i++) s += M[i][k] * M[i][k];
      const nrm = Math.sqrt(s);
      if (nrm < 1e-300) continue;
      const alpha = M[k][k] > 0 ? -nrm : nrm;
      const v = Array(m).fill(0);
      v[k] = M[k][k] - alpha;
      for (let i = k + 1; i < m; i++) v[i] = M[i][k];
      const vv = v.reduce((a, x) => a + x * x, 0);
      if (vv < 1e-300) continue;
      for (let j = k; j <= n; j++) {
        let d = 0;
        for (let i = k; i < m; i++) d += v[i] * M[i][j];
        const f = (2 * d) / vv;
        for (let i = k; i < m; i++) M[i][j] -= f * v[i];
      }
    }
    const w = Array(n).fill(0);
    for (let k = n - 1; k >= 0; k--) {
      let s = M[k][n];
      for (let j = k + 1; j < n; j++) s -= M[k][j] * w[j];
      w[k] = Math.abs(M[k][k]) > 1e-14 ? s / M[k][k] : 0;
    }
    return w;
  }

  // ---- underfitting, overfitting and variance with polynomial features
  W.polyfit = (root, p) => {
    let deg = p.deg != null ? p.deg : 3, llam = p.llam != null ? p.llam : -12, seed = 2, many = !!p.many;
    const n = p.n || 20;
    const truth = (x) => Math.sin(2 * Math.PI * x);
    const sample = (s, m) => { const u = mulberry(s), g = gaussFrom(u); const xs = [], ys = []; for (let i = 0; i < m; i++) { const x = u(); xs.push(x); ys.push(truth(x) + 0.25 * g()); } return [xs, ys]; };
    const test = sample(999, 400);
    const host = div("wfig-plane"), side = div("wside");
    root.append(host, side);
    // Plane keeps equal scales, so draw x in [0, 1] stretched to [0, 6]
    const S = 6, P0 = Plane(host, { xlim: [0, S], ylim: [-2, 2], w: 420, grid: false, label: "Polynomial fits to noisy samples" });
    const gr = P0.svg.querySelector(".wgrid");
    for (const x of [0.25, 0.5, 0.75]) svgEl("line", { x1: P0.X(S * x), x2: P0.X(S * x), y1: 0, y2: P0.H, class: "wgl" }, gr);
    for (const y of [-1, 0, 1]) svgEl("line", { x1: 0, x2: P0.W, y1: P0.Y(y), y2: P0.Y(y), class: y ? "wgl" : "wax" }, gr);
    const P = { clear: () => P0.clear(), path: (pts, c) => P0.path(pts.map(([x, y]) => [S * x, y]), c), dot: ([x, y], c, r) => P0.dot([S * x, y], c, r) };
    const sd = slider("degree", 0, 15, 1, deg, (v) => { deg = v; draw(); }, (v) => String(v));
    const sl = slider(tex("\\lambda"), -12, 1, 0.5, llam, (v) => { llam = v; draw(); }, (v) => (v <= -11.9 ? "0" : `10<sup>${num(v, 1)}</sup>`));
    [sd, sl].forEach((x) => x.el.classList.add("wsl-wide"));
    const row = div("wbtns");
    const again = Object.assign(document.createElement("button"), { type: "button", className: "btn btn-sm", textContent: "New training set" });
    again.onclick = () => { seed++; draw(); };
    row.append(again);
    const tg = div("wtog", `<label><input type="checkbox"${many ? " checked" : ""}> Show fits from 12 other training sets</label>`);
    tg.querySelector("input").onchange = (e) => { many = e.target.checked; draw(); };
    const read = div("wread");
    side.append(sd.el, sl.el, row, tg, read);
    const feats = (x) => { const r = []; for (let k = 0; k <= deg; k++) r.push((2 * x - 1) ** k); return r; };
    const fit = (xs, ys) => lstsq(xs.map(feats), ys, llam <= -11.9 ? 0 : 10 ** llam);
    const pred = (w, x) => feats(x).reduce((s, f, k) => s + f * w[k], 0);
    const mse = (w, [xs, ys]) => xs.reduce((s, x, i) => s + (pred(w, x) - ys[i]) ** 2, 0) / xs.length;
    const curve = (w) => { const pts = []; for (let k = 0; k <= 200; k++) { const x = k / 200; pts.push([x, clamp(pred(w, x), -3, 3)]); } return pts; };
    function draw() {
      P.clear();
      const tr = sample(seed, n);
      if (many) for (let s = 0; s < 12; s++) P.path(curve(fit(...sample(100 + s * 7 + seed, n))), "wfaint");
      const ts = []; for (let k = 0; k <= 100; k++) ts.push([k / 100, truth(k / 100)]);
      P.path(ts, "wtruth");
      const w = fit(...tr);
      P.path(curve(w), "wfit");
      tr[0].forEach((x, i) => P.dot([x, tr[1][i]], "wdot d2", 3.5));
      const a = mse(w, tr), b = mse(w, test);
      read.innerHTML = `<table class="wtab"><tr><td>training MSE</td><td>${tex(num(a, 4))}</td></tr><tr><td>test MSE (400 new points)</td><td>${tex(b > 1e4 ? b.toExponential(1).replace(/e\+?(\d+)/, "\\times 10^{$1}") : num(b, 4))}</td></tr><tr><td>noise floor ${tex("\\sigma^2")}</td><td>${tex("0.0625")}</td></tr></table>
        <div class="wmsg ${b > 1 ? "bad" : b < 0.1 ? "ok" : "warn"}">${deg <= 1 || (deg === 2 && b >= 0.1) ? "Underfitting: too rigid to follow the curve (high bias)." : b < 0.1 ? "A good fit: test error close to the noise floor." : deg >= 4 ? "Overfitting: the curve chases the training points and swings between them (high variance). Try a little ridge penalty." : "Close, but this training set pulls the curve away from the truth. Try a new training set."} ${many ? "The faint curves are fits to other training sets: their spread is the variance, and the distance of their average from the dashed truth is the bias." : ""}</div>`;
    }
    draw();
  };

  // ---- regularization paths for ridge and lasso
  W.regpath = (root, p) => {
    const d = 6, n = 60, wtrue = [3, -2, 1.5, 0, 0, 0];
    const u = mulberry(11), g = gaussFrom(u);
    const X = [], y = [];
    for (let i = 0; i < n; i++) { const r = []; for (let j = 0; j < d; j++) r.push(g()); X.push(r); y.push(r.reduce((s, v, j) => s + v * wtrue[j], 0) + 0.8 * g()); }
    // standardize columns, centre y
    for (let j = 0; j < d; j++) { const m = X.reduce((s, r) => s + r[j], 0) / n, sdv = Math.sqrt(X.reduce((s, r) => s + (r[j] - m) ** 2, 0) / n); X.forEach((r) => (r[j] = (r[j] - m) / sdv)); }
    const ym = y.reduce((a, b) => a + b, 0) / n; for (let i = 0; i < n; i++) y[i] -= ym;
    const ridge = (lam) => lstsq(X, y, lam * n);
    const lasso = (alpha) => { // coordinate descent on (1/2n)||Xw - y||^2 + alpha ||w||_1
      const w = Array(d).fill(0), r = y.slice();
      for (let it = 0; it < 200; it++) for (let j = 0; j < d; j++) {
        let rho = 0; for (let i = 0; i < n; i++) rho += X[i][j] * (r[i] + X[i][j] * w[j]);
        rho /= n;
        const nw = Math.sign(rho) * Math.max(Math.abs(rho) - alpha, 0);
        if (nw !== w[j]) { for (let i = 0; i < n; i++) r[i] -= X[i][j] * (nw - w[j]); w[j] = nw; }
      }
      return w;
    };
    let kind = p.kind || "lasso", la = -1;
    root.classList.add("w-blocks");
    const pre = buttons([["lasso", "lasso"], ["ridge", "ridge"]], (k) => { kind = k; setPressed(pre, k); draw(); }, "wpre");
    setPressed(pre, kind);
    const sl = slider(tex("\\log_{10}\\lambda"), -3, 1.5, 0.05, la, (v) => { la = v; draw(); }, (v) => num(v, 2));
    sl.el.classList.add("wsl-wide");
    const host = div("wclt"), read = div("wread");
    root.append(pre, sl.el, host, read);
    const grid = []; for (let t = -3; t <= 1.5001; t += 0.05) grid.push(t);
    const paths = { lasso: grid.map((t) => lasso(10 ** t)), ridge: grid.map((t) => ridge(10 ** t)) };
    const cols = ["var(--accent)", "var(--d3)", "var(--ok)", "var(--text-3)", "var(--text-3)", "var(--text-3)"];
    function draw() {
      host.textContent = "";
      const C = chartBox(host, [-3, 1.5], [-2.6, 3.4], 520, 240);
      svgEl("line", { x1: C.X(-3), x2: C.X(1.5), y1: C.Y(0), y2: C.Y(0), class: "wax" }, C.layer);
      for (let j = 0; j < d; j++) svgEl("path", { d: grid.map((t, i) => `${i ? "L" : "M"}${C.X(t).toFixed(1)},${C.Y(paths[kind][i][j]).toFixed(1)}`).join(""), style: `fill:none;stroke:${cols[j]};stroke-width:2${j >= 3 ? ";stroke-dasharray:4 3" : ""}` }, C.layer);
      svgEl("line", { x1: C.X(la), x2: C.X(la), y1: C.Y(-2.6), y2: C.Y(3.4), class: "wl-d" }, C.layer);
      for (const t of [-3, -2, -1, 0, 1]) { const tx = svgEl("text", { x: C.X(t), y: C.h - 6, class: "wtx sm", "text-anchor": "middle" }, C.layer); tx.textContent = `1e${t}`; }
      for (const v of [-2, 0, 2]) { const tx = svgEl("text", { x: 30, y: C.Y(v) + 4, class: "wtx sm", "text-anchor": "end" }, C.layer); tx.textContent = v ? String(v).replace("-", "−") : "0"; }
      const w = kind === "lasso" ? lasso(10 ** la) : ridge(10 ** la);
      const zeros = w.filter((x) => Math.abs(x) < 1e-9).length;
      read.innerHTML = `<div class="wkey"><span class="k1"></span>${tex("w_1")} (true 3) <span class="k3"></span>${tex("w_2")} (true −2) <span class="k2"></span>${tex("w_3")} (true 1.5); grey dashed: three irrelevant features (true 0)</div>
        <div>Coefficients at the dashed line: ${tex(vec(w, 2))}.</div>
        <div class="wmsg">${kind === "lasso" ? `Lasso: ${zeros} of 6 weights are exactly zero. As ${tex("\\lambda")} grows the irrelevant features drop out first, then the weak ones.` : "Ridge: every weight shrinks smoothly toward zero, but none becomes exactly zero."}</div>`;
    }
    draw();
  };

  // ---- decision regions: logistic regression against k-nearest neighbours
  W.classify = (root, p) => {
    let method = p.method || "logistic", k = p.k || 15, seed = 3;
    const ntr = 200, G = 48, lim = 4;
    const blobs = (s, n) => { const u = mulberry(s), g = gaussFrom(u), X = [], y = []; for (let i = 0; i < n; i++) { const c = u() < 0.5 ? 0 : 1, m = c ? 1 : -1; X.push([g() + m, g() + m]); y.push(c); } return [X, y]; };
    const test = blobs(4242, 1000);
    const host = div("wfig-plane"), side = div("wside");
    root.append(host, side);
    const P = Plane(host, { xlim: [-lim, lim], ylim: [-lim, lim], step: 1, label: "Decision regions of two classifiers" });
    // the regions are a G x G bitmap, painted on a canvas and shown as an SVG image
    const img = svgEl("image", { x: 0, y: 0, width: P.W, height: P.H, preserveAspectRatio: "none" }, P.svg); P.svg.insertBefore(img, P.layer);
    const cv = document.createElement("canvas"); cv.width = cv.height = G;
    const ctx2 = cv.getContext("2d");
    const cw = (2 * lim) / G, centres = [];
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) centres.push([-lim + (i + 0.5) * cw, lim - (j + 0.5) * cw]);   // row j from the top
    const pre = buttons([["logistic", "logistic regression"], ["knn", "k-nearest neighbours"]], (m) => { method = m; setPressed(pre, m); draw(); }, "wpre");
    setPressed(pre, method);
    const sk = slider(tex("k"), 1, 199, 1, k, (v) => { k = v; draw(); }, (v) => String(v));
    sk.el.classList.add("wsl-wide");
    const row = div("wbtns");
    const again = Object.assign(document.createElement("button"), { type: "button", className: "btn btn-sm", textContent: "New training set" });
    again.onclick = () => { seed++; refit(); draw(); };
    row.append(again);
    const read = div("wread");
    side.append(pre, sk.el, row, read);
    let tr, wlog, order = {};
    const sig = (t) => 1 / (1 + Math.exp(-t));
    function logistic([X, y]) { // Newton's method (IRLS) on w1, w2, b, with a tiny ridge
      let w = [0, 0, 0];
      for (let it = 0; it < 25; it++) {
        const g = [0, 0, 0], H = [[1e-6, 0, 0], [0, 1e-6, 0], [0, 0, 1e-6]];
        X.forEach((x, i) => { const f = [x[0], x[1], 1], pr = sig(f[0] * w[0] + f[1] * w[1] + w[2]), s = pr * (1 - pr); for (let a = 0; a < 3; a++) { g[a] += (pr - y[i]) * f[a]; for (let b = 0; b < 3; b++) H[a][b] += s * f[a] * f[b]; } });
        const step = lstsq(H, g);
        w = w.map((v, a) => v - step[a]);
        if (Math.hypot(...step) < 1e-10) break;
      }
      return w;
    }
    const sortedNbrs = (Q, X) => Q.map((q) => X.map((x, i) => [(x[0] - q[0]) ** 2 + (x[1] - q[1]) ** 2, i]).sort((a, b) => a[0] - b[0]).map((t) => t[1]));
    function refit() {
      tr = blobs(seed, ntr);
      wlog = logistic(tr);
      order = { grid: sortedNbrs(centres, tr[0]), test: sortedNbrs(test[0], tr[0]), train: sortedNbrs(tr[0], tr[0]) };
    }
    const vote = (nb) => { let s = 0; for (let t = 0; t < k; t++) s += tr[1][nb[t]]; return s / k; };
    const plog = (x) => sig(wlog[0] * x[0] + wlog[1] * x[1] + wlog[2]);
    const acc = (probs, y) => probs.reduce((s, q, i) => s + ((q > 0.5 ? 1 : 0) === y[i] ? 1 : 0), 0) / y.length;
    function draw() {
      sk.el.style.display = method === "knn" ? "" : "none";
      const score = method === "knn" ? (i, set) => vote(order[set][i]) : (i, set) => plog(set === "grid" ? centres[i] : set === "test" ? test[0][i] : tr[0][i]);
      const cs = getComputedStyle(root), c1 = cs.getPropertyValue("--accent").trim() || "#2f5fd0", c0 = cs.getPropertyValue("--d3").trim() || "#d17a26";
      ctx2.clearRect(0, 0, G, G);
      centres.forEach((_, i) => { const q = score(i, "grid"); ctx2.globalAlpha = 0.1 + 0.32 * Math.abs(2 * q - 1); ctx2.fillStyle = q > 0.5 ? c1 : c0; ctx2.fillRect(i % G, Math.floor(i / G), 1, 1); });
      img.setAttribute("href", cv.toDataURL());
      img.style.imageRendering = method === "knn" ? "pixelated" : "auto";
      P.clear();
      if (method === "logistic") {
        const [a, b, c] = wlog, pts = [];
        if (Math.abs(b) > 1e-9) pts.push([-lim, (-c - a * -lim) / b], [lim, (-c - a * lim) / b]); else pts.push([-c / a, -lim], [-c / a, lim]);
        P.path(pts, "wl-d");
      }
      tr[0].forEach((x, i) => P.dot(x, tr[1][i] ? "wdot wpt1" : "wdot d2 wpt0", 3.2));
      const at = acc(tr[0].map((_, i) => score(i, "train")), tr[1]), ae = acc(test[0].map((_, i) => score(i, "test")), test[1]);
      read.innerHTML = `<div class="wkey"><span class="k3"></span>class 0 <span class="k1"></span>class 1; the shading shows the predicted class, darker where the model is surer</div>
        <table class="wtab"><tr><td>training accuracy</td><td>${tex(num(at, 3))}</td></tr><tr><td>test accuracy (1000 new points)</td><td>${tex(num(ae, 3))}</td></tr></table>
        ${method === "logistic" ? `<div>${tex(`\\mathbf{w} = ${vec(wlog.slice(0, 2), 2)},\\ b = ${num(wlog[2], 2)}`)}; the dashed line is ${tex("\\mathbf{w}^\\top\\mathbf{x} + b = 0")}.</div>` : ""}
        <div class="wmsg ${method === "knn" && k <= 3 ? "warn" : method === "knn" && k >= 150 ? "bad" : ""}">${method === "logistic" ? "A straight boundary: the best possible here, because the two classes are Gaussians with the same covariance (Problem 11.8)." : k === 1 ? "k = 1: every training point is its own nearest neighbour, so training accuracy is 1, and the boundary wraps around single points (high variance)." : k <= 3 ? "Very small k: a jagged boundary that follows individual points." : k >= 150 ? "Huge k: almost the whole training set votes, so the prediction is nearly always the majority class (high bias)." : "A moderate k smooths the boundary; compare the test accuracy with logistic regression."}</div>`;
    }
    refit(); draw();
  };

  // ---- thresholds, the confusion matrix and the ROC curve
  const erf = (x) => { const s = Math.sign(x); x = Math.abs(x); const t = 1 / (1 + 0.3275911 * x); return s * (1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x)); };
  const Phi = (z) => 0.5 * (1 + erf(z / Math.SQRT2));
  W.roc = (root, p) => {
    let d = p.d != null ? p.d : 2, t = p.t != null ? p.t : 1, pi = p.pi || 0.5;
    root.classList.add("w-blocks");
    const sd = slider("separation", 0, 4, 0.05, d, (v) => { d = v; draw(); }, (v) => num(v, 2));
    const st = slider("threshold", -3, 6, 0.05, t, (v) => { t = v; draw(); }, (v) => num(v, 2));
    const sp = slider("positives", 0.01, 0.5, 0.01, pi, (v) => { pi = v; draw(); }, pct2);
    [sd, st, sp].forEach((s) => s.el.classList.add("wsl-wide"));
    const ctl = div("wroc-ctl"); ctl.append(sd.el, st.el, sp.el);
    const pics = div("wroc-pics"), h1 = div("wclt"), h2 = div("wclt wroc-sq");
    pics.append(h1, h2);
    const read = div("wread");
    root.append(ctl, pics, read);
    const dens = (x, m) => Math.exp(-0.5 * (x - m) ** 2) / Math.sqrt(2 * Math.PI);
    function draw() {
      h1.textContent = ""; h2.textContent = "";
      const A = chartBox(h1, [-3.5, 6.5], [0, 0.45], 420, 200);
      const xs = []; for (let x = -3.5; x <= 6.5001; x += 0.05) xs.push(x);
      const area = (m, cls) => { const r = xs.filter((x) => x >= t); if (r.length < 2) return; svgEl("path", { d: `M${A.X(r[0])},${A.Y(0)}` + r.map((x) => `L${A.X(x).toFixed(1)},${A.Y(dens(x, m)).toFixed(1)}`).join("") + `L${A.X(r[r.length - 1])},${A.Y(0)}Z`, class: cls }, A.layer); };
      area(0, "wroc-fp"); area(d, "wroc-tp");
      for (const [m, cls] of [[0, "wroc-c0"], [d, "wroc-c1"]]) svgEl("path", { d: xs.map((x, i) => `${i ? "L" : "M"}${A.X(x).toFixed(1)},${A.Y(dens(x, m)).toFixed(1)}`).join(""), class: cls }, A.layer);
      svgEl("line", { x1: A.X(-3.5), x2: A.X(6.5), y1: A.Y(0), y2: A.Y(0), class: "wax" }, A.layer);
      svgEl("line", { x1: A.X(t), x2: A.X(t), y1: A.Y(0), y2: A.Y(0.45), class: "wl-d" }, A.layer);
      const lab = svgEl("text", { x: A.X(t) + 4, y: A.Y(0.42), class: "wtx sm" }, A.layer); lab.textContent = "predict positive →";
      const tpr = 1 - Phi(t - d), fpr = 1 - Phi(t), auc = Phi(d / Math.SQRT2);
      const B = chartBox(h2, [0, 1], [0, 1], 220, 220);
      svgEl("path", { d: `M${B.X(0)},${B.Y(0)}L${B.X(1)},${B.Y(1)}`, class: "wl-d" }, B.layer);
      const rp = []; for (let s = 7; s >= -4; s -= 0.05) rp.push([1 - Phi(s), 1 - Phi(s - d)]);
      svgEl("path", { d: rp.map((q, i) => `${i ? "L" : "M"}${B.X(q[0]).toFixed(1)},${B.Y(q[1]).toFixed(1)}`).join(""), class: "wroc-curve" }, B.layer);
      svgEl("rect", { x: B.X(0), y: B.Y(1), width: B.X(1) - B.X(0), height: B.Y(0) - B.Y(1), class: "wroc-box" }, B.layer);
      svgEl("circle", { cx: B.X(fpr), cy: B.Y(tpr), r: 5, class: "wroc-pt" }, B.layer);
      const e1 = svgEl("text", { x: B.X(0.5), y: B.h - 6, class: "wtx sm", "text-anchor": "middle" }, B.layer); e1.textContent = "false positive rate";
      const yc = (B.Y(0) + B.Y(1)) / 2, e2 = svgEl("text", { x: 20, y: yc, class: "wtx sm", "text-anchor": "middle", transform: `rotate(-90 20 ${yc})` }, B.layer); e2.textContent = "true positive rate";
      const N = 1000, P = Math.round(N * pi), Nn = N - P, TP = Math.round(P * tpr), FN = P - TP, FP = Math.round(Nn * fpr), TN = Nn - FP;
      const prec = TP + FP ? TP / (TP + FP) : NaN, rec = P ? TP / P : NaN, f1 = prec + rec ? (2 * prec * rec) / (prec + rec) : NaN;
      const f = (x) => (Number.isFinite(x) ? num(x, 3) : "\\text{undefined}");
      read.innerHTML = `<div class="wkey"><span class="k3"></span>scores of negatives <span class="k1"></span>scores of positives; shaded: predicted positive</div>
        <div class="wroc-out"><table class="wtab wcm"><tr><td></td><td>predicted 0</td><td>predicted 1</td></tr><tr><td>actual 0</td><td>TN ${TN}</td><td>FP ${FP}</td></tr><tr><td>actual 1</td><td>FN ${FN}</td><td>TP ${TP}</td></tr></table>
        <table class="wtab"><tr><td>accuracy</td><td>${tex(f((TP + TN) / N))}</td></tr><tr><td>precision</td><td>${tex(f(prec))}</td></tr><tr><td>recall (TPR)</td><td>${tex(f(rec))}</td></tr><tr><td>${tex("F_1")}</td><td>${tex(f(f1))}</td></tr><tr><td>FPR</td><td>${tex(f(FP / Nn))}</td></tr><tr><td>AUC</td><td>${tex(num(auc, 3))}</td></tr></table></div>
        <div class="wmsg">Expected counts for 1000 examples. Moving the threshold slides the dot along the ROC curve; the separation changes the curve itself (AUC ${tex(`= \\Phi(d/\\sqrt2)`)}). ${pi <= 0.05 ? "With rare positives, notice how many of the predicted positives are false, and how good the accuracy looks anyway." : "Make positives rare and watch precision and accuracy."}</div>`;
    }
    draw();
  };

  // ---- soft-margin SVM trained by SMO (maximal violating pair)
  function smo(K, y, C, tol = 1e-4, maxit = 40000) {
    const n = y.length, a = Array(n).fill(0), F = y.map((v) => -v);   // F_k = sum_l a_l y_l K_lk - y_k
    for (let it = 0; it < maxit; it++) {
      let i = -1, j = -1, m = -Infinity, M = Infinity;
      for (let t = 0; t < n; t++) {
        const up = (y[t] > 0 && a[t] < C) || (y[t] < 0 && a[t] > 0), low = (y[t] < 0 && a[t] < C) || (y[t] > 0 && a[t] > 0);
        if (up && -F[t] > m) { m = -F[t]; i = t; }
        if (low && -F[t] < M) { M = -F[t]; j = t; }
      }
      if (i < 0 || j < 0 || m - M < tol) break;
      const eta = Math.max(K[i][i] + K[j][j] - 2 * K[i][j], 1e-12);
      const L = y[i] !== y[j] ? Math.max(0, a[j] - a[i]) : Math.max(0, a[i] + a[j] - C);
      const H = y[i] !== y[j] ? Math.min(C, C + a[j] - a[i]) : Math.min(C, a[i] + a[j]);
      const aj = clamp(a[j] + (y[j] * (F[i] - F[j])) / eta, L, H), dj = aj - a[j], di = -y[i] * y[j] * dj;
      a[j] = aj; a[i] += di;
      for (let t = 0; t < n; t++) F[t] += y[i] * di * K[i][t] + y[j] * dj * K[j][t];
    }
    const eps = 1e-7 * C, free = [];
    for (let t = 0; t < n; t++) if (a[t] > eps && a[t] < C - eps) free.push(-F[t]);
    let b;
    if (free.length) b = free.reduce((s, v) => s + v, 0) / free.length;
    else { let lo = -Infinity, hi = Infinity; for (let t = 0; t < n; t++) { const up = (y[t] > 0 && a[t] < C) || (y[t] < 0 && a[t] > 0); if (up) lo = Math.max(lo, -F[t]); else hi = Math.min(hi, -F[t]); } b = Number.isFinite(lo) && Number.isFinite(hi) ? (lo + hi) / 2 : Number.isFinite(lo) ? lo : hi; }
    return { a, b };
  }
  W.svm = (root, p) => {
    let data = p.data || "clouds", kern = p.kernel || "linear", lc = p.logC != null ? p.logC : 0, lg = p.logGamma != null ? p.logGamma : 0, seed = 5;
    const n = 80, G = 60;
    const makeData = () => {
      const u = mulberry(seed), g = gaussFrom(u), X = [], y = [];
      if (data === "clouds") for (let i = 0; i < n; i++) { const c = u() < 0.5 ? 1 : -1; X.push([0.7 * g() + 1.5 * c, 0.7 * g() + 1.5 * c]); y.push(c); }
      else {
        for (let i = 0; i < n; i++) { const c = i % 2 ? 1 : -1, t = Math.PI * u(); X.push(c < 0 ? [Math.cos(t) + 0.2 * g(), Math.sin(t) + 0.2 * g()] : [1 - Math.cos(t) + 0.2 * g(), 0.5 - Math.sin(t) + 0.2 * g()]); y.push(c); }
        for (let d = 0; d < 2; d++) { const m = X.reduce((s, r) => s + r[d], 0) / n, s = Math.sqrt(X.reduce((q, r) => q + (r[d] - m) ** 2, 0) / n); X.forEach((r) => (r[d] = (r[d] - m) / s)); }
      }
      return [X, y];
    };
    const host = div("wfig-plane"), side = div("wside");
    root.append(host, side);
    const pd = buttons([["clouds", "two clouds"], ["moons", "moons"]], (k) => { data = k; setPressed(pd, k); setup(); }, "wpre");
    const pk = buttons([["linear", "linear kernel"], ["rbf", "RBF kernel"]], (k) => { kern = k; setPressed(pk, k); fit(); }, "wpre");
    setPressed(pd, data); setPressed(pk, kern);
    const sc = slider(tex("C"), -2, 3, 0.1, lc, (v) => { lc = v; fit(); }, (v) => num(10 ** v, v < 0 ? 2 : 1));
    const sg = slider(tex("\\gamma"), -1, 1.5, 0.05, lg, (v) => { lg = v; fit(); }, (v) => num(10 ** v, 2));
    [sc, sg].forEach((s) => s.el.classList.add("wsl-wide"));
    const row = div("wbtns");
    const again = Object.assign(document.createElement("button"), { type: "button", className: "btn btn-sm", textContent: "New data" });
    again.onclick = () => { seed++; setup(); };
    row.append(again);
    const read = div("wread");
    side.append(pd, pk, sc.el, sg.el, row, read);
    let P, img, cv, ctx2, X, y, K, centres;
    const kf = (s, t) => (kern === "linear" ? s[0] * t[0] + s[1] * t[1] : Math.exp(-(10 ** lg) * ((s[0] - t[0]) ** 2 + (s[1] - t[1]) ** 2)));
    function setup() {
      host.textContent = "";
      const lim = data === "clouds" ? 4 : 3;
      P = Plane(host, { xlim: [-lim, lim], ylim: [-lim, lim], step: 1, label: "A soft-margin support vector machine" });
      img = svgEl("image", { x: 0, y: 0, width: P.W, height: P.H, preserveAspectRatio: "none" }, P.svg); P.svg.insertBefore(img, P.layer);
      cv = document.createElement("canvas"); cv.width = cv.height = G; ctx2 = cv.getContext("2d");
      const cw = (2 * lim) / G; centres = [];
      for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) centres.push([-lim + (i + 0.5) * cw, lim - (j + 0.5) * cw]);
      [X, y] = makeData();
      fit();
    }
    function fit() {
      sg.el.style.display = kern === "rbf" ? "" : "none";
      const C = 10 ** lc;
      K = X.map((s) => X.map((t) => kf(s, t)));
      const { a, b } = smo(K, y, C);
      const sv = a.map((v, i) => (v > 1e-7 * C ? i : -1)).filter((i) => i >= 0);
      const f = (x) => sv.reduce((s, i) => s + a[i] * y[i] * kf(X[i], x), b);
      const cs = getComputedStyle(root), c1 = cs.getPropertyValue("--accent").trim() || "#2f5fd0", c0 = cs.getPropertyValue("--d3").trim() || "#d17a26";
      ctx2.clearRect(0, 0, G, G);
      centres.forEach((c, i) => { const v = f(c); ctx2.globalAlpha = 0.1 + 0.25 * Math.min(1, Math.abs(v)); ctx2.fillStyle = v > 0 ? c1 : c0; ctx2.fillRect(i % G, Math.floor(i / G), 1, 1); });
      img.setAttribute("href", cv.toDataURL());
      P.clear();
      contours(P, (u, v) => f([u, v]), [-1, 0, 1], (L) => (L ? "wsv-m" : "wsv-0"), 60);
      X.forEach((x, i) => P.dot(x, y[i] > 0 ? "wdot wpt1" : "wdot d2 wpt0", 3.2));
      sv.forEach((i) => svgEl("circle", { cx: P.X(X[i][0]), cy: P.Y(X[i][1]), r: 6.5, class: a[i] >= C * (1 - 1e-6) ? "wsv-ring bound" : "wsv-ring" }, P.layer));
      const onM = sv.filter((i) => a[i] < C * (1 - 1e-6)).length, acc = X.filter((x, i) => f(x) * y[i] > 0).length / n;
      let lin = "";
      if (kern === "linear") { const w = [0, 1].map((d) => sv.reduce((s, i) => s + a[i] * y[i] * X[i][d], 0)); lin = `<div>${tex(`\\mathbf{w} = ${vec(w, 2)},\\ b = ${num(b, 2)}`)}, margin ${tex(`1/\\|\\mathbf{w}\\| = ${num(1 / Math.hypot(...w), 3)}`)}.</div>`; }
      read.innerHTML = `<div class="wkey"><span class="k3"></span>${tex("y = -1")} <span class="k1"></span>${tex("y = +1")}; solid: ${tex("f(\\mathbf{x}) = 0")}, dashed: ${tex("f(\\mathbf{x}) = \\pm1")}</div>
        <table class="wtab"><tr><td>support vectors</td><td>${sv.length} of ${n}</td></tr><tr><td>on the margin (${tex("0 < \\alpha_i < C")})</td><td>${onM}</td></tr><tr><td>inside or wrong side (${tex("\\alpha_i = C")}, dashed rings)</td><td>${sv.length - onM}</td></tr><tr><td>training accuracy</td><td>${tex(num(acc, 3))}</td></tr></table>${lin}
        <div class="wmsg">${kern === "linear" && data === "moons" ? "A straight line cannot follow the moons. Switch to the RBF kernel." : kern === "rbf" && lg > 0.9 && lc > 1.5 ? "Large γ and large C: very local bumps, a boundary that wraps around single points, and near-perfect training accuracy. This is overfitting (Problem 12.8)." : lc < -0.5 ? "Small C: violations are cheap, so the margin is wide and many points become support vectors." : "Only the circled points determine the boundary; moving any other point slightly would not change it."}</div>`;
    }
    setup();
  };

  // ---- the hinge loss against the 0-1 and logistic losses
  W.hinge = (root, p) => {
    let m = p.m != null ? p.m : 0.5;
    root.classList.add("w-blocks");
    const sm = slider(`margin ${tex("m")}`, -2, 3, 0.05, m, (v) => { m = v; draw(); }, (v) => num(v, 2));
    sm.el.classList.add("wsl-wide");
    const host = div("wclt"), read = div("wread");
    root.append(sm.el, host, read);
    const L = { zo: (t) => (t <= 0 ? 1 : 0), hinge: (t) => Math.max(0, 1 - t), logi: (t) => Math.log2(1 + Math.exp(-t)) };
    function draw() {
      host.textContent = "";
      const B = chartBox(host, [-2, 3], [0, 3.2], 520, 230);
      const xs = []; for (let t = -2; t <= 3.0001; t += 0.02) xs.push(t);
      svgEl("line", { x1: B.X(-2), x2: B.X(3), y1: B.Y(0), y2: B.Y(0), class: "wax" }, B.layer);
      svgEl("line", { x1: B.X(0), x2: B.X(0), y1: B.Y(0), y2: B.Y(3.2), class: "wax" }, B.layer);
      const line = (f, cls) => svgEl("path", { d: xs.map((t, i) => `${i ? "L" : "M"}${B.X(t).toFixed(1)},${B.Y(Math.min(f(t), 3.2)).toFixed(1)}`).join(""), class: cls }, B.layer);
      svgEl("path", { d: `M${B.X(-2)},${B.Y(1)}L${B.X(0)},${B.Y(1)}M${B.X(0)},${B.Y(0)}L${B.X(3)},${B.Y(0)}`, class: "wloss zo" }, B.layer);
      line(L.logi, "wloss lg"); line(L.hinge, "wloss hg");
      svgEl("line", { x1: B.X(m), x2: B.X(m), y1: B.Y(0), y2: B.Y(3.2), class: "wl-d" }, B.layer);
      for (const [f, c] of [[L.hinge, "wdot"], [L.logi, "wdot d3"]]) svgEl("circle", { cx: B.X(m), cy: B.Y(Math.min(f(m), 3.2)), r: 4.5, class: c }, B.layer);
      for (const t of [-2, -1, 0, 1, 2, 3]) { const e = svgEl("text", { x: B.X(t), y: B.h - 6, class: "wtx sm", "text-anchor": "middle" }, B.layer); e.textContent = String(t).replace("-", "−"); }
      for (const v of [1, 2, 3]) { const e = svgEl("text", { x: 30, y: B.Y(v) + 4, class: "wtx sm", "text-anchor": "end" }, B.layer); e.textContent = String(v); }
      read.innerHTML = `<div class="wkey"><span class="k1"></span>hinge ${tex("\\max(0, 1 - m)")} <span class="k2"></span>logistic ${tex("\\log_2(1 + e^{-m})")} <span class="kp"></span>0–1 loss ${tex("\\mathbb{1}[m \\le 0]")}</div>
        <table class="wtab"><tr><td>hinge</td><td>${tex(num(L.hinge(m), 3))}</td></tr><tr><td>logistic</td><td>${tex(num(L.logi(m), 3))}</td></tr><tr><td>0–1</td><td>${tex(String(L.zo(m)))}</td></tr></table>
        <div class="wmsg">${m >= 1 ? "Margin at least 1: the hinge loss is exactly zero, so this point does not affect the SVM at all. The logistic loss is small but never zero." : m > 0 ? "Correct, but inside the margin: the hinge loss still charges for it." : "Misclassified: both surrogate losses grow linearly as the margin gets more negative."}</div>`;
    }
    draw();
  };

  // ---- is it a kernel? Gram matrices and their eigenvalues
  function jacobiEig(A0) {
    const n = A0.length, A = A0.map((r) => r.slice());
    for (let sweep = 0; sweep < 60; sweep++) {
      let off = 0;
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += A[i][j] ** 2;
      if (off < 1e-22) break;
      for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
        if (Math.abs(A[p][q]) < 1e-300) continue;
        const th = (A[q][q] - A[p][p]) / (2 * A[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
        for (let k = 0; k < n; k++) { const akp = A[k][p], akq = A[k][q]; A[k][p] = c * akp - s * akq; A[k][q] = s * akp + c * akq; }
        for (let k = 0; k < n; k++) { const apk = A[p][k], aqk = A[q][k]; A[p][k] = c * apk - s * aqk; A[q][k] = s * apk + c * aqk; }
      }
    }
    return A.map((r, i) => r[i]).sort((a, b) => a - b);
  }
  const KERNELS = {
    lin: { name: "x·z", tex: "\\mathbf{x}^\\top\\mathbf{z}", f: (a, b) => a[0] * b[0] + a[1] * b[1], ok: true },
    poly: { name: "(x·z + 1)²", tex: "(\\mathbf{x}^\\top\\mathbf{z} + 1)^2", f: (a, b) => (a[0] * b[0] + a[1] * b[1] + 1) ** 2, ok: true },
    rbf: { name: "RBF", tex: "e^{-\\|\\mathbf{x} - \\mathbf{z}\\|^2}", f: (a, b) => Math.exp(-((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2)), ok: true },
    cos: { name: "cosine", tex: "\\frac{\\mathbf{x}^\\top\\mathbf{z}}{\\|\\mathbf{x}\\|\\,\\|\\mathbf{z}\\|}", f: (a, b) => (a[0] * b[0] + a[1] * b[1]) / (Math.hypot(...a) * Math.hypot(...b)), ok: true },
    dist: { name: "‖x − z‖", tex: "\\|\\mathbf{x} - \\mathbf{z}\\|", f: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), ok: false },
    m1: { name: "x·z − 1", tex: "\\mathbf{x}^\\top\\mathbf{z} - 1", f: (a, b) => a[0] * b[0] + a[1] * b[1] - 1, ok: false },
    tanh: { name: "tanh(x·z − 1)", tex: "\\tanh(\\mathbf{x}^\\top\\mathbf{z} - 1)", f: (a, b) => Math.tanh(a[0] * b[0] + a[1] * b[1] - 1), ok: false },
  };
  W.kernel = (root, p) => {
    let key = p.kernel || "rbf", seed = 1;
    const npts = 5;
    root.classList.add("w-blocks");
    const pre = buttons(Object.entries(KERNELS).map(([k, v]) => [k, v.name]), (k) => { key = k; setPressed(pre, k); draw(); }, "wpre");
    setPressed(pre, key);
    const row = div("wbtns");
    const again = Object.assign(document.createElement("button"), { type: "button", className: "btn btn-sm", textContent: "New points" });
    again.onclick = () => { seed++; draw(); };
    row.append(again);
    const out = div("wread");
    root.append(pre, row, out);
    function draw() {
      const u = mulberry(seed * 977), g = gaussFrom(u), pts = [];
      for (let i = 0; i < npts; i++) pts.push([g(), g()]);
      const k = KERNELS[key], Kx = pts.map((a) => pts.map((b) => k.f(a, b)));
      const ev = jacobiEig(Kx), psd = ev[0] > -1e-9;
      const cell = (v) => { const a = Math.min(1, Math.abs(v) / 2.5); return `<td style="background:color-mix(in srgb, var(${v < 0 ? "--d3" : "--accent"}) ${Math.round(35 * a)}%, transparent)">${num(v, 2)}</td>`; };
      out.innerHTML = `<div>${tex(`k(\\mathbf{x}, \\mathbf{z}) = ${k.tex}`)} on ${npts} random points ${tex("\\mathbf{x}_i \\in \\mathbb{R}^2")}. The Gram matrix ${tex("K_{ij} = k(\\mathbf{x}_i, \\mathbf{x}_j)")}:</div>
        <div class="wgram-wrap"><table class="wgram">${Kx.map((r) => `<tr>${r.map(cell).join("")}</tr>`).join("")}</table></div>
        <div>Eigenvalues: ${tex(ev.map((v) => num(Math.abs(v) < 5e-10 ? 0 : v, 3)).join(",\\ "))}</div>
        <div class="wmsg ${psd ? "ok" : "bad"}">${psd ? (k.ok ? "All eigenvalues are nonnegative: positive semidefinite, as every Gram matrix of a valid kernel must be." : "PSD for these points, but that proves nothing: try new points. One bad Gram matrix is enough to show a kernel is invalid.") : `A negative eigenvalue: this Gram matrix is not PSD, so ${tex(k.tex)} is <b>not</b> a valid kernel.${key === "dist" ? " Its diagonal is all zeros, so already a 2 × 2 minor has determinant −‖x − z‖² < 0." : key === "m1" ? " Even simpler: k(0, 0) = −1 is a negative diagonal entry." : ""}`}</div>`;
    }
    draw();
  };

  // ---- one split of a decision tree: impurity decrease for every threshold
  const IMP = {
    gini: { name: "Gini", f: (p) => 1 - p * p - (1 - p) * (1 - p) },
    ent: { name: "entropy", f: (p) => (p <= 0 || p >= 1 ? 0 : -p * Math.log2(p) - (1 - p) * Math.log2(1 - p)) },
    mis: { name: "misclassification", f: (p) => 1 - Math.max(p, 1 - p) },
  };
  W.split = (root, p) => {
    let feat = 0, imp = p.imp || "gini", t = p.t != null ? p.t : 0.5;
    const u = mulberry(21), g = gaussFrom(u), X = [], y = [];
    for (let i = 0; i < 40; i++) { const c = i % 2; const pt = c ? [1.1 + 0.9 * g(), 0.6 + 1.1 * g()] : [-0.6 + 0.9 * g(), -0.2 + 1.1 * g()]; X.push(pt.map((v) => clamp(v, -2.9, 2.9))); y.push(c); }
    const host = div("wfig-plane"), side = div("wside");
    root.append(host, side);
    const P = Plane(host, { xlim: [-3, 3], ylim: [-3, 3], step: 1, label: "One split of a decision tree" });
    const pf = buttons([["0", "split on x₁"], ["1", "split on x₂"]], (k) => { feat = +k; setPressed(pf, k); draw(); }, "wpre");
    const pi = buttons(Object.entries(IMP).map(([k, v]) => [k, v.name]), (k) => { imp = k; setPressed(pi, k); draw(); }, "wpre");
    setPressed(pf, "0"); setPressed(pi, imp);
    const st = slider("threshold", -3, 3, 0.02, t, (v) => { t = v; draw(); }, (v) => num(v, 2));
    st.el.classList.add("wsl-wide");
    const best = Object.assign(document.createElement("button"), { type: "button", className: "btn btn-sm", textContent: "Jump to the best split" });
    const row = div("wbtns"); row.append(best);
    const ch = div("wclt"), read = div("wread");
    side.append(pf, pi, st.el, row, ch, read);
    const stats = (thr) => {
      const L = [0, 0], R = [0, 0];
      X.forEach((x, i) => (x[feat] <= thr ? L : R)[y[i]]++);
      const nL = L[0] + L[1], nR = R[0] + R[1], n = nL + nR, f = IMP[imp].f;
      const parent = f(20 / 40), iL = nL ? f(L[1] / nL) : 0, iR = nR ? f(R[1] / nR) : 0;
      return { L, R, nL, nR, parent, iL, iR, gain: parent - (nL / n) * iL - (nR / n) * iR };
    };
    const cands = () => { const v = [...new Set(X.map((x) => x[feat]))].sort((a, b) => a - b); return v.slice(1).map((b, i) => (v[i] + b) / 2); };
    best.onclick = () => { let bt = 0, bg = -1; for (const c of cands()) { const s = stats(c); if (s.gain > bg + 1e-12) { bg = s.gain; bt = c; } } t = bt; st.set(bt); draw(); };
    function draw() {
      P.clear();
      const s = stats(t);
      const rect = (x0, y0, x1, y1, cls) => svgEl("rect", { x: P.X(x0), y: P.Y(y1), width: P.X(x1) - P.X(x0), height: P.Y(y0) - P.Y(y1), class: cls }, P.layer);
      if (feat === 0) { rect(-3, -3, t, 3, "wside-l"); rect(t, -3, 3, 3, "wside-r"); P.path([[t, -3], [t, 3]], "wsplit"); }
      else { rect(-3, -3, 3, t, "wside-l"); rect(-3, t, 3, 3, "wside-r"); P.path([[-3, t], [3, t]], "wsplit"); }
      X.forEach((x, i) => P.dot(x, y[i] ? "wdot wpt1" : "wdot d2 wpt0", 4));
      ch.textContent = "";
      const C = chartBox(ch, [-3, 3], [0, 0.6], 320, 130);
      const xs = []; for (let v = -3; v <= 3.0001; v += 0.02) xs.push(v);
      svgEl("path", { d: xs.map((v, i) => `${i ? "L" : "M"}${C.X(v).toFixed(1)},${C.Y(Math.max(0, stats(v).gain)).toFixed(1)}`).join(""), class: "wfit" }, C.layer);
      svgEl("line", { x1: C.X(-3), x2: C.X(3), y1: C.Y(0), y2: C.Y(0), class: "wax" }, C.layer);
      svgEl("circle", { cx: C.X(t), cy: C.Y(Math.max(0, s.gain)), r: 4.5, class: "wdot" }, C.layer);
      const lab = svgEl("text", { x: C.X(-2.9), y: C.Y(0.55), class: "wtx sm" }, C.layer); lab.textContent = "impurity decrease Δ for every threshold";
      const f3 = (v) => num(v, 3);
      read.innerHTML = `<table class="wtab"><tr><td>parent (20, 20)</td><td>${tex(f3(s.parent))}</td></tr><tr><td>left (${s.L[1]} blue, ${s.L[0]} orange)</td><td>${tex(f3(s.iL))}</td></tr><tr><td>right (${s.R[1]} blue, ${s.R[0]} orange)</td><td>${tex(f3(s.iR))}</td></tr><tr><td>${tex("\\Delta = I_{\\text{parent}} - \\tfrac{n_L}{n}I_L - \\tfrac{n_R}{n}I_R")}</td><td>${tex(f3(s.gain))}</td></tr></table>`;
    }
    draw();
  };

  // ---- CART trees and random forests on two moons
  function growTree(X, y, idx, depth, maxDepth, rnd) {
    let n1 = 0; for (const i of idx) n1 += y[i];
    const pr = n1 / idx.length;
    if (pr === 0 || pr === 1 || (maxDepth != null && depth >= maxDepth) || idx.length < 2) return { leaf: pr };
    let best = null;
    const feats = rnd ? [rnd() < 0.5 ? 0 : 1] : [0, 1];
    for (const f of feats) {
      const s = idx.slice().sort((a, b) => X[a][f] - X[b][f]);
      let l1 = 0;
      for (let k = 0; k < s.length - 1; k++) {
        l1 += y[s[k]];
        if (X[s[k + 1]][f] === X[s[k]][f]) continue;
        const nl = k + 1, nr = s.length - nl, r1 = n1 - l1, pl = l1 / nl, pr2 = r1 / nr;
        const w = (nl * (1 - pl * pl - (1 - pl) ** 2) + nr * (1 - pr2 * pr2 - (1 - pr2) ** 2)) / s.length;
        if (!best || w < best.w - 1e-12) best = { w, f, t: (X[s[k]][f] + X[s[k + 1]][f]) / 2 };
      }
    }
    if (!best) return { leaf: pr };
    const L = idx.filter((i) => X[i][best.f] <= best.t), R = idx.filter((i) => X[i][best.f] > best.t);
    return { f: best.f, t: best.t, l: growTree(X, y, L, depth + 1, maxDepth, rnd), r: growTree(X, y, R, depth + 1, maxDepth, rnd) };
  }
  const treeProb = (nd, x) => { while (nd.leaf == null) nd = x[nd.f] <= nd.t ? nd.l : nd.r; return nd.leaf; };
  const treeLeaves = (nd) => (nd.leaf != null ? 1 : treeLeaves(nd.l) + treeLeaves(nd.r));
  function moons(seed, n, noise) {
    const u = mulberry(seed), g = gaussFrom(u), X = [], y = [];
    for (let i = 0; i < n; i++) { const c = i % 2, t = Math.PI * u(); X.push(c ? [1 - Math.cos(t) + noise * g(), 0.5 - Math.sin(t) + noise * g()] : [Math.cos(t) + noise * g(), Math.sin(t) + noise * g()]); y.push(c); }
    return [X, y];
  }
  W.forest = (root, p) => {
    let mode = p.mode || "tree", depth = p.depth != null ? p.depth : 3, B = p.trees || 50, seed = 2;
    const G = 64, xl = [-1.6, 2.6], yl = [-1.3, 1.7], test = moons(777, 1000, 0.3);
    const host = div("wfig-plane"), side = div("wside");
    root.append(host, side);
    const P = Plane(host, { xlim: xl, ylim: yl, w: 420, grid: false, label: "Decision trees and a random forest" });
    const img = svgEl("image", { x: 0, y: 0, width: P.W, height: P.H, preserveAspectRatio: "none" }, P.svg); P.svg.insertBefore(img, P.layer);
    const cv = document.createElement("canvas"); cv.width = G; cv.height = G; const c2 = cv.getContext("2d");
    const pm = buttons([["tree", "one tree"], ["forest", "random forest"]], (k) => { mode = k; setPressed(pm, k); draw(); }, "wpre");
    setPressed(pm, mode);
    const sd = slider("depth", 1, 12, 1, depth, (v) => { depth = v; draw(); }, (v) => (v >= 12 ? "none" : String(v)));
    const sb = slider("trees", 1, 100, 1, B, (v) => { B = v; draw(); }, (v) => String(v));
    [sd, sb].forEach((s) => s.el.classList.add("wsl-wide"));
    const row = div("wbtns");
    const again = Object.assign(document.createElement("button"), { type: "button", className: "btn btn-sm", textContent: "New training set" });
    again.onclick = () => { seed++; draw(); };
    row.append(again);
    const read = div("wread");
    side.append(pm, sd.el, sb.el, row, read);
    function draw() {
      sb.el.style.display = mode === "forest" ? "" : "none";
      const [X, y] = moons(seed, 150, 0.3), md = depth >= 12 ? null : depth;
      let trees;
      if (mode === "tree") trees = [growTree(X, y, X.map((_, i) => i), 0, md, null)];
      else { const r = mulberry(seed * 31 + 7); trees = []; for (let b = 0; b < B; b++) { const idx = X.map(() => Math.floor(r() * X.length)); trees.push(growTree(X, y, idx, 0, md, r)); } }
      const prob = (x) => trees.reduce((s, t) => s + treeProb(t, x), 0) / trees.length;
      const cs = getComputedStyle(root), c1 = cs.getPropertyValue("--accent").trim() || "#2f5fd0", c0 = cs.getPropertyValue("--d3").trim() || "#d17a26";
      c2.clearRect(0, 0, G, G);
      for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
        const q = prob([xl[0] + ((i + 0.5) / G) * (xl[1] - xl[0]), yl[1] - ((j + 0.5) / G) * (yl[1] - yl[0])]);
        c2.globalAlpha = 0.1 + 0.32 * Math.abs(2 * q - 1); c2.fillStyle = q > 0.5 ? c1 : c0; c2.fillRect(i, j, 1, 1);
      }
      img.setAttribute("href", cv.toDataURL());
      img.style.imageRendering = mode === "tree" ? "pixelated" : "auto";
      P.clear();
      X.forEach((x, i) => P.dot(x, y[i] ? "wdot wpt1" : "wdot d2 wpt0", 3));
      const acc = (S) => S[0].filter((x, i) => (prob(x) > 0.5 ? 1 : 0) === S[1][i]).length / S[0].length;
      const at = acc([X, y]), ae = acc(test);
      read.innerHTML = `<table class="wtab"><tr><td>training accuracy</td><td>${tex(num(at, 3))}</td></tr><tr><td>test accuracy (1000 new points)</td><td>${tex(num(ae, 3))}</td></tr><tr><td>${mode === "tree" ? "leaves" : "average leaves per tree"}</td><td>${num(trees.reduce((s, t) => s + treeLeaves(t), 0) / trees.length, 1)}</td></tr></table>
        <div class="wmsg">${mode === "tree" ? (md == null || md >= 8 ? "No useful depth limit: the tree carves tiny boxes around single points, reaching (nearly) perfect training accuracy. Press New training set and watch the whole picture change: high variance." : md <= 2 ? "A shallow tree: a few axis-aligned boxes, too coarse for the moons (underfitting)." : "Each split tests one feature against a threshold, so every region is an axis-aligned box.") : `${B} trees, each grown on a bootstrap sample and choosing a random feature at each split. Their average is smoother than any single tree${B < 5 ? "; add more trees" : ", and more trees never hurt, they only stop helping"}.`}</div>`;
    }
    draw();
  };

  // ---- gradient boosting with small regression trees
  function regTree(x, r, idx, depth) {
    const m = idx.reduce((s, i) => s + r[i], 0) / idx.length;
    if (depth === 0 || idx.length < 2) return { v: m };
    const s = idx.slice().sort((a, b) => x[a] - x[b]);
    let tot = 0, tot2 = 0; for (const i of s) { tot += r[i]; tot2 += r[i] * r[i]; }
    let best = null, ls = 0, ls2 = 0;
    for (let k = 0; k < s.length - 1; k++) {
      ls += r[s[k]]; ls2 += r[s[k]] ** 2;
      if (x[s[k + 1]] === x[s[k]]) continue;
      const nl = k + 1, nr = s.length - nl, sse = ls2 - (ls * ls) / nl + (tot2 - ls2) - ((tot - ls) ** 2) / nr;
      if (!best || sse < best.sse) best = { sse, t: (x[s[k]] + x[s[k + 1]]) / 2 };
    }
    if (!best) return { v: m };
    return { t: best.t, l: regTree(x, r, s.filter((i) => x[i] <= best.t), depth - 1), r: regTree(x, r, s.filter((i) => x[i] > best.t), depth - 1) };
  }
  const regPred = (nd, v) => { while (nd.v == null) nd = v <= nd.t ? nd.l : nd.r; return nd.v; };
  W.boost = (root, p) => {
    let M = p.m != null ? p.m : 10, eta = p.eta || 0.1, dep = p.depth || 2;
    const u = mulberry(5), g = gaussFrom(u), n = 100;
    const x = Array.from({ length: n }, () => u()).sort((a, b) => a - b), yv = x.map((v) => Math.sin(2 * Math.PI * v) + 0.2 * g());
    const host = div("wfig-plane"), side = div("wside");
    root.append(host, side);
    const S = 6, P0 = Plane(host, { xlim: [0, S], ylim: [-2, 2], w: 420, grid: false, label: "Gradient boosting" });
    const gr = P0.svg.querySelector(".wgrid");
    for (const v of [-1, 0, 1]) svgEl("line", { x1: 0, x2: P0.W, y1: P0.Y(v), y2: P0.Y(v), class: v ? "wgl" : "wax" }, gr);
    const sm = slider("trees", 0, 200, 1, M, (v) => { M = v; draw(); }, (v) => String(v));
    const se = slider(tex("\\eta"), 0.02, 1, 0.01, eta, (v) => { eta = v; fitAll(); draw(); }, (v) => num(v, 2));
    const sdp = slider("depth", 1, 4, 1, dep, (v) => { dep = v; fitAll(); draw(); }, (v) => String(v));
    [sm, se, sdp].forEach((s) => s.el.classList.add("wsl-wide"));
    const tg = div("wtog", `<label><input type="checkbox" checked> Show residuals (what the next tree fits)</label>`);
    let showR = true; tg.querySelector("input").onchange = (e) => { showR = e.target.checked; draw(); };
    const read = div("wread");
    side.append(sm.el, se.el, sdp.el, tg, read);
    const grid = Array.from({ length: 241 }, (_, k) => k / 240);
    let trees = [], base = 0;
    function fitAll() {
      base = yv.reduce((s, v) => s + v, 0) / n; trees = [];
      const F = Array(n).fill(base), idx = x.map((_, i) => i);
      for (let m = 0; m < 200; m++) { const r = yv.map((v, i) => v - F[i]), t = regTree(x, r, idx, dep); trees.push(t); for (let i = 0; i < n; i++) F[i] += eta * regPred(t, x[i]); }
    }
    const Fat = (v, m) => { let s = base; for (let k = 0; k < m; k++) s += eta * regPred(trees[k], v); return s; };
    function draw() {
      P0.clear();
      const pts = (f) => grid.map((v) => [S * v, clamp(f(v), -2.2, 2.2)]);
      P0.path(pts((v) => Math.sin(2 * Math.PI * v)), "wtruth");
      const F = x.map((v) => Fat(v, M));
      if (showR) x.forEach((v, i) => P0.path([[S * v, F[i]], [S * v, yv[i]]], "wresid"));
      x.forEach((v, i) => P0.dot([S * v, yv[i]], "wdot d2", 2.8));
      P0.path(pts((v) => Fat(v, M)), "wfit");
      if (M > 0 && M <= 200) { const last = trees[M - 1]; P0.path(pts((v) => eta * regPred(last, v)), "wlast"); }
      const mse = F.reduce((s, f, i) => s + (yv[i] - f) ** 2, 0) / n;
      read.innerHTML = `<div class="wkey"><span class="k1"></span>ensemble ${tex("F")} after ${M} trees <span class="k2"></span>the last tree's step ${tex("\\eta h")} <span class="kp"></span>truth ${tex("\\sin 2\\pi x")}</div>
        <table class="wtab"><tr><td>training MSE</td><td>${tex(num(mse, 4))}</td></tr><tr><td>noise floor ${tex("\\sigma^2")}</td><td>${tex("0.04")}</td></tr></table>
        <div class="wmsg">${M === 0 ? "Zero trees: the prediction is the mean of the targets. The grey lines are the residuals the first tree will fit." : eta >= 0.7 && M > 60 ? "A large learning rate and many trees: the fit starts chasing the noise. Smaller steps need more trees but generalize better." : M < 15 ? "Each tree is a crude staircase, and each one only adds a fraction η of it. Add more trees." : "Every tree fits the current residuals, so the ensemble keeps correcting what it has not yet explained."}</div>`;
    }
    fitAll(); draw();
  };

  // ---- Lloyd's algorithm, one half-step at a time
  const KCOL = ["--accent", "--d3", "--ok", "--bad", "--t-fn", "--warn"];
  W.kmeans = (root, p) => {
    let data = p.data || "blobs", k = p.k || 3, seed = 1, init = 0;
    const G = 64, lim = 5;
    const makeData = () => {
      const u = mulberry(seed), g = gaussFrom(u), X = [];
      if (data === "blobs") { const cs = [[-2.2, -1.5], [2, -1.6], [0, 2.3]]; for (const c of cs) for (let i = 0; i < 60; i++) X.push([c[0] + 0.8 * g(), c[1] + 0.8 * g()]); }
      else if (data === "stretched") { for (const c of [-1.3, 1.3]) for (let i = 0; i < 90; i++) X.push([3.2 * g(), c + 0.35 * g()]); }
      else { for (let i = 0; i < 180; i++) { const r = i % 2 ? 3.6 : 1.2, t = 2 * Math.PI * u(); X.push([r * Math.cos(t) + 0.2 * g(), r * Math.sin(t) + 0.2 * g()]); } }
      return X;
    };
    const host = div("wfig-plane"), side = div("wside");
    root.append(host, side);
    const P = Plane(host, { xlim: [-lim, lim], ylim: [-lim, lim], step: 1, label: "k-means clustering" });
    const img = svgEl("image", { x: 0, y: 0, width: P.W, height: P.H, preserveAspectRatio: "none" }, P.svg); P.svg.insertBefore(img, P.layer);
    const cv = document.createElement("canvas"); cv.width = cv.height = G; const c2 = cv.getContext("2d");
    const pd = buttons([["blobs", "three blobs"], ["stretched", "two long clusters"], ["rings", "two rings"]], (key) => { data = key; setPressed(pd, key); X = makeData(); restart(); }, "wpre");
    setPressed(pd, data);
    const sk = slider(tex("k"), 1, 6, 1, k, (v) => { k = v; restart(); }, (v) => String(v));
    sk.el.classList.add("wsl-wide");
    const row = div("wbtns");
    const mk = (t, f) => { const b = Object.assign(document.createElement("button"), { type: "button", className: "btn btn-sm", textContent: t }); b.onclick = f; row.append(b); return b; };
    const stepB = mk("Step", () => { step(); draw(); });
    mk("Run to the end", () => { for (let i = 0; i < 200 && !done; i++) step(); draw(); });
    mk("New start", () => { init++; restart(); });
    const ch = div("wclt"), read = div("wread");
    side.append(pd, sk.el, row, ch, read);
    let X = makeData(), C, lab, phase, hist, done;
    const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
    const J = () => X.reduce((s, x, i) => s + d2(x, C[lab[i]]), 0);
    function restart() {   // k-means++ initialization
      const r = mulberry(1000 + 97 * init + seed);
      C = [X[Math.floor(r() * X.length)].slice()];
      while (C.length < k) {
        const w = X.map((x) => Math.min(...C.map((c) => d2(x, c)))), tot = w.reduce((a, b) => a + b, 0);
        let t = r() * tot, i = 0; while (i < X.length - 1 && t > w[i]) { t -= w[i]; i++; }
        C.push(X[i].slice());
      }
      lab = null; phase = "assign"; hist = []; done = false;
      draw();
    }
    function step() {
      if (done) return;
      if (phase === "assign") {
        const nl = X.map((x) => { let b = 0; C.forEach((c, j) => { if (d2(x, c) < d2(x, C[b])) b = j; }); return b; });
        const same = lab && nl.every((v, i) => v === lab[i]);
        lab = nl; hist.push(J()); phase = "update";
        if (same) done = true;
      } else {
        C = C.map((c, j) => { const S = X.filter((_, i) => lab[i] === j); return S.length ? [S.reduce((s, x) => s + x[0], 0) / S.length, S.reduce((s, x) => s + x[1], 0) / S.length] : c; });
        hist.push(J()); phase = "assign";
      }
    }
    function draw() {
      const cs = getComputedStyle(root), col = KCOL.map((v) => cs.getPropertyValue(v).trim() || "#888");
      c2.clearRect(0, 0, G, G); c2.globalAlpha = 0.16;
      for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
        const q = [-lim + ((i + 0.5) / G) * 2 * lim, lim - ((j + 0.5) / G) * 2 * lim];
        let b = 0; C.forEach((c, t) => { if (d2(q, c) < d2(q, C[b])) b = t; });
        c2.fillStyle = col[b]; c2.fillRect(i, j, 1, 1);
      }
      img.setAttribute("href", cv.toDataURL());
      P.clear();
      X.forEach((x, i) => { const d = P.dot(x, "wdot wkm", 3); d.style.fill = lab ? col[lab[i]] : "var(--text-3)"; });
      C.forEach((c, j) => { const s = 7, x = P.X(c[0]), y = P.Y(c[1]); svgEl("path", { d: `M${x - s},${y - s}L${x + s},${y + s}M${x - s},${y + s}L${x + s},${y - s}`, class: "wkm-c", style: `stroke:${col[j]}` }, P.layer); });
      ch.textContent = "";
      if (hist.length) {
        const top = Math.max(...hist), C2 = chartBox(ch, [0, Math.max(hist.length - 1, 1)], [0, top * 1.05], 320, 120);
        svgEl("path", { d: hist.map((v, i) => `${i ? "L" : "M"}${C2.X(i).toFixed(1)},${C2.Y(v).toFixed(1)}`).join(""), class: "wfit" }, C2.layer);
        hist.forEach((v, i) => svgEl("circle", { cx: C2.X(i), cy: C2.Y(v), r: 2.5, class: "wdot" }, C2.layer));
        const t = svgEl("text", { x: C2.X(0) + 4, y: 14, class: "wtx sm" }, C2.layer); t.textContent = "objective J after each step";
      }
      stepB.textContent = done ? "Converged" : phase === "assign" ? "Step: assign points" : "Step: move centres";
      stepB.disabled = done;
      read.innerHTML = `<div>${lab ? `${tex(`J = ${num(J(), 1)}`)} after ${hist.length} half-steps.` : "Crosses: the starting centres, chosen by k-means++. Shading: the region each centre would claim."}</div>
        <div class="wmsg ${done ? "ok" : ""}">${done ? (data === "rings" ? "Converged, but to a split of the plane into halves, not the two rings: k-means only finds compact, roughly round clusters." : data === "stretched" && k === 2 ? "Converged. With long, thin clusters the answer depends heavily on the start; often k-means cuts across them. Try New start." : "Converged: an assignment step changed nothing. J never went up (Theorem 14.4), but different starts can end in different local minima.") : "Each assignment step and each update step can only lower J."}</div>`;
    }
    restart();
  };

  // ---- PCA: the direction of maximum variance is the direction of minimum error
  W.pca = (root, p) => {
    let th = p.theta != null ? p.theta : 100, seed = 3, showPC = false;
    const n = 120;
    const make = () => {
      const u = mulberry(seed), g = gaussFrom(u), a = (32 * Math.PI) / 180, X = [];
      for (let i = 0; i < n; i++) { const s = 1.6 * g(), t = 0.6 * g(); X.push([s * Math.cos(a) - t * Math.sin(a), s * Math.sin(a) + t * Math.cos(a)]); }
      const m = [0, 1].map((d) => X.reduce((s, x) => s + x[d], 0) / n);
      return X.map((x) => [x[0] - m[0], x[1] - m[1]]);
    };
    let X = make();
    const host = div("wfig-plane"), side = div("wside");
    root.append(host, side);
    const P = Plane(host, { xlim: [-5, 5], ylim: [-4, 4], w: 400, step: 1, label: "Projections onto a direction" });
    const sth = slider(tex("\\theta"), 0, 180, 1, th, (v) => { th = v; draw(); }, (v) => `${v}°`);
    sth.el.classList.add("wsl-wide");
    const row = div("wbtns");
    const snap = Object.assign(document.createElement("button"), { type: "button", className: "btn btn-sm", textContent: "Snap to the first principal direction" });
    const again = Object.assign(document.createElement("button"), { type: "button", className: "btn btn-sm", textContent: "New data" });
    row.append(snap, again);
    const tg = div("wtog", `<label><input type="checkbox"> Show both principal directions (length ${"2√λ"})</label>`);
    tg.querySelector("input").onchange = (e) => { showPC = e.target.checked; draw(); };
    const ch = div("wclt"), read = div("wread");
    side.append(sth.el, row, tg, ch, read);
    const cov = () => { let a = 0, b = 0, c = 0; X.forEach(([x, y]) => { a += x * x; b += x * y; c += y * y; }); return [[a / (n - 1), b / (n - 1)], [b / (n - 1), c / (n - 1)]]; };
    const eig = (C) => { const [[a, b], [, c]] = C, m = (a + c) / 2, r = Math.hypot((a - c) / 2, b), l1 = m + r, l2 = m - r; const ang = Math.atan2(l1 - a, b || 1e-12); return { l1, l2, ang }; };
    snap.onclick = () => { const e = eig(cov()); th = Math.round((((e.ang * 180) / Math.PI) % 180 + 180) % 180); sth.set(th); draw(); };
    again.onclick = () => { seed++; X = make(); draw(); };
    function draw() {
      const C = cov(), e = eig(C), t = (th * Math.PI) / 180, v = [Math.cos(t), Math.sin(t)];
      const varv = v[0] * v[0] * C[0][0] + 2 * v[0] * v[1] * C[0][1] + v[1] * v[1] * C[1][1], tot = C[0][0] + C[1][1];
      P.clear();
      P.path([[-6 * v[0], -6 * v[1]], [6 * v[0], 6 * v[1]]], "wpca-line");
      X.forEach((x) => { const s = x[0] * v[0] + x[1] * v[1], q = [s * v[0], s * v[1]]; P.path([x, q], "wresid"); });
      X.forEach((x) => P.dot(x, "wdot d2", 2.8));
      X.forEach((x) => { const s = x[0] * v[0] + x[1] * v[1]; P.dot([s * v[0], s * v[1]], "wdot", 2.2); });
      if (showPC) for (const [l, a, cls] of [[e.l1, e.ang, "a1"], [e.l2, e.ang + Math.PI / 2, "a2"]]) P.arrow([0, 0], [2 * Math.sqrt(l) * Math.cos(a), 2 * Math.sqrt(l) * Math.sin(a)], cls);
      ch.textContent = "";
      const B = chartBox(ch, [0, 180], [0, e.l1 * 1.15], 320, 120), angs = []; for (let a = 0; a <= 180; a += 2) angs.push(a);
      const vv = (a) => { const r = (a * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r); return c * c * C[0][0] + 2 * c * s * C[0][1] + s * s * C[1][1]; };
      svgEl("path", { d: angs.map((a, i) => `${i ? "L" : "M"}${B.X(a).toFixed(1)},${B.Y(vv(a)).toFixed(1)}`).join(""), class: "wfit" }, B.layer);
      svgEl("path", { d: angs.map((a, i) => `${i ? "L" : "M"}${B.X(a).toFixed(1)},${B.Y(tot - vv(a)).toFixed(1)}`).join(""), class: "wroc-c0" }, B.layer);
      svgEl("circle", { cx: B.X(th), cy: B.Y(varv), r: 4, class: "wdot" }, B.layer);
      svgEl("circle", { cx: B.X(th), cy: B.Y(tot - varv), r: 4, class: "wdot d2" }, B.layer);
      read.innerHTML = `<div class="wkey"><span class="k1"></span>variance kept ${tex("\\mathbf{v}^\\top C\\mathbf{v}")} <span class="k3"></span>variance lost, against ${tex("\\theta")}</div>
        <table class="wtab"><tr><td>variance along ${tex("\\mathbf{v}")}</td><td>${tex(num(varv, 3))}</td></tr><tr><td>variance lost (in the residuals)</td><td>${tex(num(tot - varv, 3))}</td></tr><tr><td>total ${tex("\\operatorname{tr}C = \\lambda_1 + \\lambda_2")}</td><td>${tex(num(tot, 3))}</td></tr><tr><td>${tex("\\lambda_1,\\ \\lambda_2")}</td><td>${tex(`${num(e.l1, 3)},\\ ${num(e.l2, 3)}`)}</td></tr></table>
        <div class="wmsg ${Math.abs(varv - e.l1) < 0.005 * e.l1 ? "ok" : ""}">${Math.abs(varv - e.l1) < 0.005 * e.l1 ? "The first principal direction: the most variance kept and, because kept + lost is fixed, the least error lost (Theorem 14.6)." : "Rotate the line. Kept and lost always add up to the total variance, so the same angle maximizes one and minimizes the other."}</div>`;
    }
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
