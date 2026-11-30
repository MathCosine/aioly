/* Runs Python (Pyodide) off the main thread for the coding exercises. */
const PYODIDE = "https://cdn.jsdelivr.net/pyodide/v0.26.4/full/";
importScripts(PYODIDE + "pyodide.js");

let booting = null;
const loaded = new Set();

async function boot() {
  const py = await loadPyodide({ indexURL: PYODIDE });
  const harness = await (await fetch("harness.py")).text();
  py.runPython(harness);
  return py;
}

self.onmessage = async (e) => {
  const { id, code, tests, packages, mode } = e.data;
  let out = "";
  try {
    if (!booting) {
      postMessage({ id, status: "boot" });
      booting = boot();
    }
    const py = await booting;
    const need = (packages || []).filter((p) => !loaded.has(p));
    if (need.length) {
      postMessage({ id, status: "packages", detail: need.join(", ") });
      await py.loadPackage(need);
      need.forEach((p) => loaded.add(p));
    }
    py.setStdout({ batched: (s) => { if (out.length < 20000) out += s + "\n"; } });
    py.setStderr({ batched: (s) => { if (out.length < 20000) out += s + "\n"; } });
    postMessage({ id, status: "running" });
    let res;
    if (mode === "cells") {
      const run = py.globals.get("_cells");
      res = run(JSON.stringify(e.data.cells || []), e.data.key || "", !!e.data.reset);
      run.destroy();
    } else {
      const run = py.globals.get("_run");
      res = run(code, JSON.stringify(tests || []), mode === "check");
      run.destroy();
    }
    postMessage({ id, done: true, out, res: JSON.parse(res) });
  } catch (err) {
    postMessage({ id, done: true, out, fatal: String((err && err.message) || err) });
  }
};
