/* PriorFlat page: demos and charts. Plain JavaScript; the data is in assets/data/demo.js (window.PF). */
(function () {
  "use strict";
  const PF = window.PF;
  const MODELS = Object.keys(PF.models);              // qwen3vl-8b, internvl-8b, gemma3-12b
  const SETS = PF.sets;                                // key -> label
  const NS = "http://www.w3.org/2000/svg";
  const $ = (s, root) => (root || document).querySelector(s);

  // ------------------------------------------------------------------ helpers
  function el(tag, attrs, parent, text) {
    const e = document.createElement(tag);
    for (const k in attrs || {}) e.setAttribute(k, attrs[k]);
    if (text !== undefined) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }
  function sv(tag, attrs, parent, text) {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs || {}) e.setAttribute(k, attrs[k]);
    if (text !== undefined) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }
  function svgRoot(parent, w, h, label) {
    parent.innerHTML = "";
    return sv("svg", { viewBox: `0 0 ${w} ${h}`, width: w, height: h, role: "img", "aria-label": label || "" }, parent);
  }
  const fmt = (x, d = 2) => Number(x).toFixed(d);
  const signed = (x, d = 2) => (x > 0 ? "+" : x < 0 ? "−" : "±") + Math.abs(x).toFixed(d);
  const tip = $("#tip");
  function showTip(html, ev) {
    tip.innerHTML = html;
    tip.classList.add("show");
    const pad = 14, r = tip.getBoundingClientRect();
    let x = ev.clientX + pad, y = ev.clientY + pad;
    if (x + r.width > window.innerWidth - 8) x = ev.clientX - r.width - pad;
    if (y + r.height > window.innerHeight - 8) y = ev.clientY - r.height - pad;
    tip.style.left = x + "px";
    tip.style.top = y + "px";
  }
  const hideTip = () => tip.classList.remove("show");
  // Tooltip on hover and on tap. On touch, pointerleave follows every tap, so the tip stays until the next tap.
  function hoverTip(node, html) {
    node.setAttribute("data-tip", "");
    const show = (ev) => showTip(typeof html === "function" ? html(ev) : html, ev);
    node.addEventListener("pointermove", show);
    node.addEventListener("pointerdown", show);
    node.addEventListener("pointerleave", (ev) => { if (ev.pointerType !== "touch") hideTip(); });
  }
  document.addEventListener("pointerdown", (ev) => { if (!(ev.target.closest && ev.target.closest("[data-tip]"))) hideTip(); }, true);
  // Flat tabs. The buttons are rebuilt on every pick, so focus moves to the new button of the picked value.
  function segmented(container, options, current, onPick) {
    container.innerHTML = "";
    options.forEach((o) => {
      const b = el("button", { type: "button", "aria-pressed": String(o.value === current), "data-value": String(o.value) }, container, o.label);
      if (o.disabled) b.disabled = true;
      if (o.title) b.title = o.title;
      b.addEventListener("click", () => {
        const hadFocus = document.activeElement === b;
        onPick(o.value);
        const nb = container.querySelector(`button[data-value="${CSS.escape(String(o.value))}"]`);
        if (hadFocus && nb) nb.focus();
      });
    });
  }
  const cleanAnswer = (t) => String(t).replace(/\*\*/g, "").replace(/\s+/g, " ").trim();
  function cut(t, n) {
    if (t.length <= n) return t;
    const s = t.slice(0, n);
    return s.slice(0, s.lastIndexOf(" ")) + " …";
  }
  function onResize(fn) {
    let w = window.innerWidth, timer;
    window.addEventListener("resize", () => {
      clearTimeout(timer);
      timer = setTimeout(() => { if (window.innerWidth !== w) { w = window.innerWidth; fn(); } }, 120);
    });
  }

  // ================================================================== image-access demo (prior-consistent peacock)
  const EX = PF.explorer;
  const ex = { model: MODELS[0], idx: null };          // idx: cell index, 0 = no image access (layer -1)
  const CAT = {
    noimg: { color: "var(--c-noimg)", label: "Non-vision answer" },
    mem: { color: "var(--c-true)", label: "True answer, also the memorized answer" },
    other: { color: "var(--c-other)", label: "Other answer" },
  };
  // On a prior-consistent image the true answer and the memorized answer are the same.
  const category = (a, d) => (a === d.gt ? "mem" : a === d.answers[0] ? "noimg" : "other");

  function buildExplorer() {
    $("#ex-img").src = EX.image;
    const q = $("#ex-q");
    el("b", {}, q, "Prompt: ");
    q.appendChild(document.createTextNode(EX.full_prompt));
    buildModelTabs();
  }
  function buildModelTabs() {
    segmented($("#ex-model"), MODELS.map((m) => ({ value: m, label: PF.models[m] })), ex.model, selectModel);
  }
  function selectModel(m) {
    if (ex.model === m) return;
    ex.model = m;
    ex.idx = null;
    buildModelTabs();
    renderExplorer();
  }

  function renderExplorer() {
    const d = EX.models[ex.model];
    const n = d.answers.length;
    if (ex.idx === null || ex.idx >= n) ex.idx = n - 1;
    const range = $("#ex-range");
    range.min = 0; range.max = n - 1; range.value = ex.idx;
    drawStrip(d);
    drawReadout(d);
    // legend: only the answer kinds that occur for this model
    const legend = $("#ex-legend");
    legend.innerHTML = "";
    const kinds = new Set(d.answers.map((a) => category(a, d)));
    ["noimg", "mem", "other"].filter((k) => kinds.has(k)).forEach((k) => {
      const s = el("span", {}, legend);
      el("i", { style: `background:${CAT[k].color}${k === "other" ? ";box-shadow:inset 0 0 0 1px var(--rule)" : ""}` }, s);
      s.appendChild(document.createTextNode(CAT[k].label.toLowerCase()));
    });
    // summary sentence: where the final answer starts
    const name = PF.models[ex.model], kr = PF.curves[ex.model].kr, last = d.answers[n - 1], none = d.answers[0];
    let from = n - 1;
    while (from > 0 && d.answers[from - 1] === last) from--;
    const L = from - 1;
    const summary = $("#ex-summary");
    if (d.answers.every((a) => a === none)) {
      summary.textContent = `${name} gives {${none}} for every cut.`;
    } else if (last === none) {
      summary.textContent = `${name} gives {${none}} with no image access and with full image access. Some cuts in between give other answers.`;
    } else {
      const where = L < kr[0] ? "before" : L > kr[1] ? "after" : "inside";
      summary.textContent = `${name} gives the non-vision answer {${none}} with no image access. From a cut at layer ${L} on, ` +
        `it gives {${last}}. Layer ${L} is ${where} the KR region (layers ${kr[0]}–${kr[1]}).`;
    }
    renderPanels();
  }

  function drawStrip(d) {
    const wrap = $("#ex-strip");
    const n = d.answers.length;
    const W = Math.max(300, Math.round(wrap.clientWidth || 600)), H = 92;
    const padL = 2, padR = 2, top = 30, cellH = 34;
    const cw = (W - padL - padR) / n;
    const svg = svgRoot(wrap, W, H, "Answer for each cut layer");
    const kr = PF.curves[ex.model].kr;
    // KR bracket over the cells of layers b..e (cell index = layer + 1)
    const x0 = padL + (kr[0] + 1) * cw, x1 = padL + (kr[1] + 2) * cw;
    sv("rect", { x: x0, y: top - 4, width: x1 - x0, height: cellH + 8, rx: 3, style: "fill:var(--kr-fill);stroke:var(--kr-line);stroke-dasharray:4 3;stroke-width:1.2" }, svg);
    sv("text", { x: (x0 + x1) / 2, y: top - 10, "text-anchor": "middle", style: "fill:var(--c-pf-text);font-size:12px;font-weight:600" }, svg, `KR region ${kr[0]}–${kr[1]}`);
    d.answers.forEach((a, i) => {
      const c = category(a, d);
      sv("rect", { x: padL + i * cw + 1, y: top, width: Math.max(1, cw - 2), height: cellH, rx: Math.min(2, cw / 4), style: `fill:${CAT[c].color}` }, svg);
    });
    const sel = sv("rect", { y: top - 2, height: cellH + 4, rx: 3, style: "fill:none;stroke:var(--ink);stroke-width:2" }, svg);
    const step = n > 40 ? 12 : 10;
    const labs = [[0, "none"]];
    for (let L = step; L < n - 1; L += step) labs.push([L + 1, String(L)]);
    labs.forEach(([i, t]) => sv("text", { x: padL + (i + 0.5) * cw, y: top + cellH + 16, "text-anchor": "middle", style: "fill:var(--ink-3);font-size:12px" }, svg, t));
    if (W >= 520) sv("text", { x: W - padR, y: top + cellH + 16, "text-anchor": "end", style: "fill:var(--ink-3);font-size:12px" }, svg, "cut layer →");
    function place() {
      sel.setAttribute("x", padL + ex.idx * cw);
      sel.setAttribute("width", cw);
    }
    place();
    function pick(ev) {
      const r = svg.getBoundingClientRect();
      const x = (ev.clientX - r.left) * (W / r.width);
      const i = Math.max(0, Math.min(n - 1, Math.floor((x - padL) / cw)));
      if (i !== ex.idx) setIdx(i);
    }
    svg.addEventListener("pointermove", pick);
    svg.addEventListener("pointerdown", (ev) => { svg.setPointerCapture(ev.pointerId); pick(ev); });
    wrap._place = place;
  }

  // move the demo to cell i: strip outline, slider, readout and the cursor in the lit panel
  function setIdx(i) {
    ex.idx = i;
    const d = EX.models[ex.model];
    $("#ex-range").value = i;
    if ($("#ex-strip")._place) $("#ex-strip")._place();
    drawReadout(d);
    renderPanels();
  }

  function drawReadout(d) {
    const a = d.answers[ex.idx], c = category(a, d);
    const L = ex.idx - 1, full = d.answers.length - 2;
    const access = L < 0 ? "No image access" : L === full ? `Full image access (layers 0–${L})` : `Image access through layer ${L}`;
    const desc = L < 0 ? "No layer reads the image." : L === full ? "Every layer reads the image." : `Layers 0–${L} read the image. Later layers do not.`;
    const box = $("#ex-readout");
    box.innerHTML = "";
    el("div", { class: "big", style: `--cat:${CAT[c].color}` }, box, `{${a}}`);
    const what = el("div", { class: "what" }, box);
    el("b", {}, what, access);
    what.appendChild(document.createTextNode(desc));
    const kind = el("span", { class: "kind" }, what);
    el("i", { style: `background:${CAT[c].color}${c === "other" ? ";box-shadow:inset 0 0 0 1px var(--rule)" : ""}` }, kind);
    kind.appendChild(document.createTextNode(CAT[c].label));
  }

  $("#ex-range").addEventListener("input", (e) => setIdx(+e.target.value));

  // three cut-curve panels; the selected model is lit, the other two are dimmed
  function renderPanels() {
    const host = $("#ex-panels");
    if (!host.children.length) {
      MODELS.forEach((m) => {
        const c = PF.curves[m];
        const p = el("div", { class: "panel", tabindex: "0", role: "button", "aria-label": `Select ${PF.models[m]}` }, host);
        p.dataset.model = m;
        el("h4", {}, p, PF.models[m]);
        el("div", { class: "sub" }, p, `${c.n_layers} layers · KR region ${c.kr[0]}–${c.kr[1]} · ${c.kept} images`);
        el("div", { class: "plot" }, p);
        // the plot is redrawn while the pointer moves over it, so the stable panel element hides the tip
        p.addEventListener("pointerleave", (ev) => { if (ev.pointerType !== "touch") hideTip(); });
        p.addEventListener("click", () => selectModel(m));
        p.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); selectModel(m); } });
      });
    }
    [...host.children].forEach((p) => {
      const m = p.dataset.model, on = m === ex.model;
      p.classList.toggle("on", on);
      p.classList.toggle("dim", !on);
      p.setAttribute("aria-pressed", String(on));
      drawCurve($(".plot", p), m, on);
    });
  }

  function drawCurve(host, m, on) {
    const c = PF.curves[m];
    const W = Math.max(240, Math.round(host.clientWidth || 280)), H = 180;
    const ml = 30, mr = 8, mt = 10, mb = 24;
    const L = c.n_layers;
    const xmin = -1.6, xmax = L - 1 + 0.6;
    const X = (x) => ml + ((x - xmin) / (xmax - xmin)) * (W - ml - mr);
    const Y = (y) => mt + (1 - y / 100) * (H - mt - mb);
    const svg = svgRoot(host, W, H, `${c.label}: answer shares for each cut layer`);
    const w1 = Math.ceil(0.8 * L) - 1;                // the rule searches layers 4 .. ceil(0.8 L) - 1
    sv("rect", { x: X(xmin), y: Y(100), width: X(3.5) - X(xmin), height: Y(0) - Y(100), style: "fill:var(--excluded)" }, svg);
    sv("rect", { x: X(w1 + 0.5), y: Y(100), width: X(xmax) - X(w1 + 0.5), height: Y(0) - Y(100), style: "fill:var(--excluded)" }, svg);
    sv("rect", { x: X(c.kr[0] - 0.5), y: Y(100), width: X(c.kr[1] + 0.5) - X(c.kr[0] - 0.5), height: Y(0) - Y(100), style: "fill:var(--kr-fill)" }, svg);
    [c.kr[0] - 0.5, c.kr[1] + 0.5].forEach((x) => sv("line", { x1: X(x), x2: X(x), y1: Y(0), y2: Y(100), style: "stroke:var(--kr-line);stroke-width:1;stroke-dasharray:3 3" }, svg));
    [0, 25, 50, 75, 100].forEach((g) => {
      sv("line", { x1: X(xmin), x2: X(xmax), y1: Y(g), y2: Y(g), style: `stroke:${g === 0 ? "var(--rule)" : "var(--grid)"};stroke-width:1` }, svg);
      sv("text", { x: ml - 5, y: Y(g) + 4, "text-anchor": "end", style: "fill:var(--ink-3);font-size:11px" }, svg, g);
    });
    const step = L > 40 ? 12 : 10;
    const ticks = [-1];
    for (let t = step; t < L; t += step) ticks.push(t);
    ticks.forEach((t) => sv("text", { x: X(t), y: H - 7, "text-anchor": "middle", style: "fill:var(--ink-3);font-size:11px" }, svg, t === -1 ? "none" : t));
    const line = (key, color) => sv("polyline", { points: c.layer.map((l, i) => `${X(l)},${Y(c[key][i])}`).join(" "), style: `fill:none;stroke:${color};stroke-width:2;stroke-linejoin:round` }, svg);
    line("t", "var(--c-noimg)");
    line("g", "var(--c-true)");
    if (on && ex.idx !== null) {                      // cursor at the demo's cut layer
      const l = ex.idx - 1, i = c.layer.indexOf(l);
      if (i >= 0) {
        sv("line", { x1: X(l), x2: X(l), y1: Y(0), y2: Y(100), style: "stroke:var(--ink);stroke-width:1.2" }, svg);
        sv("circle", { cx: X(l), cy: Y(c.t[i]), r: 4, style: "fill:var(--c-noimg);stroke:#fff;stroke-width:2" }, svg);
        sv("circle", { cx: X(l), cy: Y(c.g[i]), r: 4, style: "fill:var(--c-true);stroke:#fff;stroke-width:2" }, svg);
      }
    }
    // hover: values at the nearest layer; on the lit panel it also moves the demo
    const hit = sv("rect", { x: X(xmin), y: Y(100), width: X(xmax) - X(xmin), height: Y(0) - Y(100), style: "fill:transparent" }, svg);
    const layerAt = (ev) => {
      const r = svg.getBoundingClientRect();
      const x = xmin + (((ev.clientX - r.left) * (W / r.width) - ml) / (W - ml - mr)) * (xmax - xmin);
      return Math.max(-1, Math.min(L - 1, Math.round(x)));
    };
    hoverTip(hit, (ev) => {
      const l = layerAt(ev), i = c.layer.indexOf(l);
      return `<b>${c.label}</b> · ${l < 0 ? "no image access" : "access through layer " + l}<br>
        <i style="background:var(--c-noimg)"></i>non-vision answer: ${fmt(c.t[i], 1)}%<br>
        <i style="background:var(--c-true)"></i>true answer: ${fmt(c.g[i], 1)}%`;
    });
    hit.addEventListener("pointermove", (ev) => { const l = layerAt(ev); if (on && ex.idx !== l + 1) setIdx(l + 1); });
  }

  // ================================================================== method figure
  (function method() {
    const fig = $("#layers-fig"), axis = $("#layers-axis");
    const kr = PF.curves["qwen3vl-8b"].kr;
    for (let i = 0; i < 36; i++) {
      el("div", { class: i >= kr[0] && i <= kr[1] ? "kr" : "" }, fig);
      el("span", {}, axis, [0, kr[0], kr[1], 35].includes(i) ? String(i) : "");
    }
    const v = PF.vase, host = $("#samples");
    [["Prior-consistent", v.consistent.prompt, v.consistent.target],
      ["Prior-conflict", v.conflict.prompt, v.conflict.target],
      ["Question-only", v.no_evidence.prompt, null]].forEach(([h, p, t]) => {
      const c = el("div", { class: "sample" }, host);
      el("h4", {}, c, h);
      el("p", {}, c, p);
      const d = el("div", { class: "target" }, c, "Target: ");
      if (t) {
        el("b", {}, d, t);
      } else {
        d.appendChild(document.createTextNode(`the same probability for each of the ${PF.materials.length} materials (${PF.materials.join(", ")})`));
        const bars = el("div", { class: "flatbars", "aria-hidden": "true" }, c);
        PF.materials.forEach(() => el("i", {}, bars));
      }
    });
  })();

  // ================================================================== results
  const T3 = PF.table3;
  const BASELINES = ["EnAR", "VCD", "M3ID", "DeGF", "ImageDPO"];
  const MODEL_T3 = { "qwen3vl-8b": "Qwen3-VL-8B", "internvl-8b": "InternVL3.5-8B", "gemma3-12b": "Gemma-3-12B" };
  const row = (m, meth) => T3.find((r) => r.model === MODEL_T3[m] && r.method === meth);

  (function stats() {
    const s = PF.summary, q = row("qwen3vl-8b", "Base"), qp = row("qwen3vl-8b", "PriorFlat");
    const vilpMax = Math.max(...BASELINES.map((b) => Math.max(...MODELS.map((m) => Math.abs(row(m, b)["ViLP-P Acc"] - row(m, "Base")["ViLP-P Acc"])))));
    const tiles = [
      [`${s.priorflat_acc_up} / ${s.priorflat_acc_n}`, "pairs of model and test set where PriorFlat raises accuracy"],
      [`${s.priorflat_bias_down} / ${s.priorflat_bias_n}`, "pairs where PriorFlat lowers the bias rate"],
      [`${signed(qp["ViLP-P Acc"] - q["ViLP-P Acc"])}%`, `ViLP-P accuracy of Qwen3-VL-8B, from ${fmt(q["ViLP-P Acc"])}% to ${fmt(qp["ViLP-P Acc"])}%`],
      [`${fmt(vilpMax)}%`, "largest ViLP-P accuracy change of the five existing methods"],
    ];
    const host = $("#stats");
    tiles.forEach(([n, l]) => {
      const c = el("div", { class: "stat" }, host);
      el("div", { class: "num" }, c, n);
      el("div", { class: "lbl" }, c, l);
    });
  })();

  function drawScatter() {
    const host = $("#scatter");
    const W = Math.max(320, Math.round(host.clientWidth || 640)), H = Math.round(Math.min(420, Math.max(300, W * 0.52)));
    const ml = 46, mr = 14, mt = 14, mb = 44;
    const X = (x) => ml + ((x + 30) / 35) * (W - ml - mr);
    const Y = (y) => mt + (1 - (y + 5) / 35) * (H - mt - mb);
    const svg = svgRoot(host, W, H, "Change in accuracy against change in bias rate, mean over three VLMs");
    [-30, -20, -10, 0].forEach((x) => {
      sv("line", { x1: X(x), x2: X(x), y1: Y(-5), y2: Y(30), style: x === 0 ? "stroke:var(--rule);stroke-dasharray:4 3" : "stroke:var(--grid)" }, svg);
      sv("text", { x: X(x), y: Y(-5) + 17, "text-anchor": "middle", style: "fill:var(--ink-3);font-size:12px" }, svg, x === 0 ? "0" : "−" + -x);
    });
    [0, 10, 20, 30].forEach((y) => {
      sv("line", { x1: X(-30), x2: X(5), y1: Y(y), y2: Y(y), style: y === 0 ? "stroke:var(--rule);stroke-dasharray:4 3" : "stroke:var(--grid)" }, svg);
      sv("text", { x: X(-30) - 7, y: Y(y) + 4, "text-anchor": "end", style: "fill:var(--ink-3);font-size:12px" }, svg, y);
    });
    sv("text", { x: (X(-30) + X(5)) / 2, y: H - 6, "text-anchor": "middle", style: "fill:var(--ink-2);font-size:12.5px" }, svg, "change in bias rate (%)");
    sv("text", { x: 12, y: (Y(-5) + Y(30)) / 2, "text-anchor": "middle", transform: `rotate(-90 12 ${(Y(-5) + Y(30)) / 2})`, style: "fill:var(--ink-2);font-size:12.5px" }, svg, "change in accuracy (%)");
    sv("text", { x: X(-29), y: Y(28.5), style: "fill:var(--ink-3);font-size:12px" }, svg, "↖ better");
    const dot = (p, r, style) => {
      sv("circle", { cx: X(p.d_bias), cy: Y(p.d_acc), r, style }, svg);
      const h = sv("circle", { cx: X(p.d_bias), cy: Y(p.d_acc), r: Math.max(r + 6, 10), style: "fill:transparent" }, svg);
      hoverTip(h, `<b>${p.method}</b> · ${p.set}<br><span class="k">accuracy</span> ${signed(p.d_acc)}%<br><span class="k">bias rate</span> ${signed(p.d_bias)}%`);
    };
    PF.scatter.filter((p) => p.method !== "PriorFlat").forEach((p) => dot(p, 4.5, "fill:var(--c-method);stroke:var(--c-method-line);stroke-width:1"));
    PF.scatter.filter((p) => p.method === "PriorFlat").forEach((p) => {
      dot(p, 7, "fill:var(--c-pf);stroke:#fff;stroke-width:2");
      const right = p.set === "VCF size";
      sv("text", { x: X(p.d_bias) + (right ? 11 : 0), y: Y(p.d_acc) + (right ? 4 : -12), "text-anchor": right ? "start" : "middle", style: "fill:var(--ink);font-size:12.5px;font-weight:600" }, svg, p.set);
    });
  }
  $("#sc-legend").innerHTML = `<span><i class="dot" style="background:var(--c-pf)"></i>PriorFlat</span>
    <span><i class="dot" style="background:var(--c-method);box-shadow:inset 0 0 0 1px var(--c-method-line)"></i>five existing methods</span>`;

  // per-model chart: base model and PriorFlat, existing methods as small dots
  const db = { set: "vilp", metric: "Acc" };
  const SET_COL = { vlmbias: "VLMBias", vilp: "ViLP-P", vcf_color: "VCF color", vcf_size: "VCF size", phd_ccs: "PhD-ccs" };
  function buildDbControls() {
    segmented($("#db-set"), Object.keys(SET_COL).map((k) => ({ value: k, label: SET_COL[k] })), db.set, (k) => {
      db.set = k; if (k === "phd_ccs") db.metric = "Acc"; buildDbControls(); drawDumbbell();
    });
    segmented($("#db-metric"), [{ value: "Acc", label: "Accuracy" },
      { value: "Bias", label: "Bias rate", disabled: db.set === "phd_ccs", title: db.set === "phd_ccs" ? "PhD-ccs reports accuracy only" : "" }],
    db.metric, (k) => { db.metric = k; buildDbControls(); drawDumbbell(); });
  }
  $("#db-legend").innerHTML = `<span><i class="dot" style="background:#fff;box-shadow:inset 0 0 0 2px var(--c-base)"></i>base model</span>
    <span><i class="dot" style="background:var(--c-pf)"></i>PriorFlat</span>
    <span><i class="dot" style="background:var(--c-method);box-shadow:inset 0 0 0 1px var(--c-method-line)"></i>five existing methods</span>`;
  function drawDumbbell() {
    const host = $("#dumbbell");
    const col = `${SET_COL[db.set]} ${db.metric}`;
    const lowBetter = db.metric === "Bias";
    $("#db-cap").innerHTML = `<b>${lowBetter ? "Bias rate" : "Accuracy"} on counterfactual images (%): ${SET_COL[db.set]}.</b> ` +
      `${lowBetter ? "Lower" : "Higher"} is better. Select a test set and a measure, and hover over a dot for its value.`;
    const vals = [];
    MODELS.forEach((m) => ["Base", "PriorFlat", ...BASELINES].forEach((meth) => vals.push(row(m, meth)[col])));
    let lo = Math.floor((Math.min(...vals) - 4) / 5) * 5, hi = Math.ceil((Math.max(...vals) + 4) / 5) * 5;
    lo = Math.max(0, lo); hi = Math.min(100, hi);
    const W = Math.max(320, Math.round(host.clientWidth || 640)), rowH = 58;
    const labelW = W < 520 ? 104 : 132, ml = labelW + 10, mr = 78, mt = 8, mb = 30;
    const H = mt + MODELS.length * rowH + mb;
    const X = (x) => ml + ((x - lo) / (hi - lo)) * (W - ml - mr);
    const svg = svgRoot(host, W, H, `${col} for each model`);
    const tick = hi - lo > 40 || W < 560 ? 10 : 5;
    for (let t = lo; t <= hi + 1e-9; t += tick) {
      sv("line", { x1: X(t), x2: X(t), y1: mt, y2: H - mb, style: "stroke:var(--grid)" }, svg);
      sv("text", { x: X(t), y: H - mb + 17, "text-anchor": "middle", style: "fill:var(--ink-3);font-size:12px" }, svg, t);
    }
    MODELS.forEach((m, j) => {
      const y = mt + j * rowH + rowH / 2;
      sv("text", { x: 0, y: y + 4, style: "fill:var(--ink);font-size:13.5px;font-weight:600" }, svg, PF.models[m]);
      const b = row(m, "Base")[col], p = row(m, "PriorFlat")[col];
      sv("line", { x1: X(b), x2: X(p), y1: y, y2: y, style: "stroke:var(--c-pf);stroke-width:3;stroke-linecap:round;opacity:.5" }, svg);
      const hover = (cx, cy, r, html) => hoverTip(sv("circle", { cx, cy, r, style: "fill:transparent" }, svg), html);
      BASELINES.forEach((meth) => {
        const v = row(m, meth)[col];
        sv("circle", { cx: X(v), cy: y - 13, r: 3.6, style: "fill:var(--c-method);stroke:var(--c-method-line);stroke-width:1" }, svg);
        hover(X(v), y - 13, 7, `<b>${meth}</b> · ${PF.models[m]}<br>${fmt(v)}% <span class="k">(base ${fmt(b)}%)</span>`);
      });
      sv("circle", { cx: X(b), cy: y, r: 6, style: "fill:#fff;stroke:var(--c-base);stroke-width:2.2" }, svg);
      sv("circle", { cx: X(p), cy: y, r: 7, style: "fill:var(--c-pf);stroke:#fff;stroke-width:2" }, svg);
      hover(X(b), y, 11, `<b>Base model</b> · ${PF.models[m]}<br>${fmt(b)}%`);
      hover(X(p), y, 11, `<b>PriorFlat</b> · ${PF.models[m]}<br>${fmt(p)}% (${signed(p - b)}%)`);
      const right = p >= b;
      sv("text", { x: X(p) + (right ? 12 : -12), y: y + 4.5, "text-anchor": right ? "start" : "end", style: "fill:var(--ink);font-size:13px;font-weight:600" }, svg, `${signed(p - b)}%`);
    });
  }

  function tables() {
    const cols = ["VLMBias Acc", "VLMBias Bias", "VLMBias Orig", "ViLP-P Acc", "ViLP-P Bias", "ViLP-P Orig",
      "VCF color Acc", "VCF color Bias", "VCF color Orig", "VCF size Acc", "VCF size Bias", "VCF size Orig", "PhD-ccs Acc"];
    let h = "<table><thead><tr><th>Model</th><th>Method</th>" + cols.map((c) => `<th>${c}</th>`).join("") + "</tr></thead><tbody>";
    T3.forEach((r) => {
      h += `<tr class="${r.method === "PriorFlat" ? "pf" : ""}"><td>${r.method === "Base" ? r.model : ""}</td><td>${r.method}</td>` +
        cols.map((c) => `<td>${fmt(r[c])}</td>`).join("") + "</tr>";
    });
    $("#table3").innerHTML = h + "</tbody></table><p class='fig-note'>Acc and Bias: accuracy and bias rate on counterfactual images (%). " +
      "Orig: accuracy on prior-consistent images (%). Higher is better for Acc and Orig; lower is better for Bias.</p>";
    let g = "<table><thead><tr><th>Model</th><th>MMMU base</th><th>MMMU PriorFlat</th><th>RealWorldQA base</th><th>RealWorldQA PriorFlat</th>" +
      "<th>InfoVQA base</th><th>InfoVQA PriorFlat</th></tr></thead><tbody>";
    PF.general.forEach((r) => {
      g += `<tr><td>${r.model}</td>` + ["MMMU", "RealWorldQA", "InfoVQA"].map((k) => `<td>${fmt(r[k][0])}</td><td>${fmt(r[k][1])}</td>`).join("") + "</tr>";
    });
    $("#table4").innerHTML = g + "</tbody></table><p class='fig-note'>MMMU validation (900 questions), RealWorldQA (765) and " +
      "InfoVQA validation (ANLS, 2,801). PriorFlat uses s = 1 for all three models.</p>";
  }

  // ================================================================== before / after gallery
  const gal = { filter: "all" };
  function facts(e, fail) {
    if (e.set === "phd_ccs") return [["Correct answer", e.truth]];
    if (e.set === "vcf_size") return fail ? [["Bigger in the image", e.truth]] : [["Bigger in the image", e.truth], ["Bigger in real life", e.prior]];
    const shown = e.set === "vcf_color" ? "Color in the image" : "In the image";
    return fail ? [[shown, e.truth]] : [[shown, e.truth], ["Memorized", e.prior]];
  }
  function verdict(e, which, fail) {
    const ok = which === "pf" ? e.pf_ok : e.base_ok, biased = which === "pf" ? e.pf_biased : e.base_biased;
    if (ok) return `<span class="verdict ok">✓ ${fail ? "Correct" : "Matches the image"}</span>`;
    if (fail) return `<span class="verdict bad">✗ Wrong</span>`;
    if (e.set === "phd_ccs") return `<span class="verdict bad">✗ Common-sense answer, not the image</span>`;
    return `<span class="verdict bad">✗ ${biased ? "Memorized answer" : "Wrong"}</span>`;
  }
  function card(e, host, fail) {
    const c = el("article", { class: "flip" }, host);
    c.dataset.set = e.set;
    if (e.mode) {   // failure type and one sentence, above the image
      const md = el("p", { class: "mode" }, c);
      el("b", {}, md, `${e.mode}.`);
      md.appendChild(document.createTextNode(` ${e.why}`));
    }
    const im = el("div", { class: "img" }, c);
    el("img", { loading: "lazy", alt: e.question, src: e.image }, im);   // Firefox needs loading set before src
    if (e.zoom) {   // enlarged crop of a small detail; display only
      const z = el("span", { class: "zoom" }, im);
      el("img", { loading: "lazy", alt: "Detail, enlarged", src: e.zoom }, z);
      el("small", {}, z, "enlarged");
    }
    el("div", { class: "tag" }, c, `${PF.models[e.model]} · ${SETS[e.set]}${fail ? " · prior-consistent image" : ""}${e.s ? ` · s = ${e.s}` : ""}`);
    el("div", { class: "q" }, c, e.question.replace(/ ?Answer yes or no\.?$/, ""));
    const fx = el("div", { class: "facts" }, c);
    facts(e, fail).forEach(([k, v]) => el("span", {}, fx, `${k}: ${v}`));
    const ans = el("div", { class: "ans", "aria-live": "polite" }, c);
    const rowEl = el("div", { class: "row" }, c);
    const sw = el("label", { class: "switch" }, rowEl);
    const input = el("input", { type: "checkbox" }, sw);
    sw.appendChild(document.createTextNode("PriorFlat"));
    if (!fail) {
      const also = MODELS.filter((m) => m !== e.model && !e.all_models[m].base_ok && e.all_models[m].pf_ok).map((m) => PF.models[m]);
      if (also.length) el("div", { class: "also" }, rowEl, `Also corrected for ${also.join(" and ")}`);
    }
    function show(on) {
      c.classList.toggle("on", on);
      input.checked = on;
      const t = cleanAnswer(on ? e.priorflat : e.base), short = cut(t, 170);
      ans.innerHTML = `<div class="who">${on ? "With PriorFlat" : "Base model"}</div><div class="txt"></div>${verdict(e, on ? "pf" : "base", fail)}`;
      $(".txt", ans).textContent = short;
      if (short !== t) {
        const d = el("details", {}, ans);
        el("summary", {}, d, "Full answer");
        el("div", {}, d, t);
      }
    }
    input.addEventListener("change", () => show(input.checked));
    c._show = show;
    show(false);
  }
  function buildGallery() {
    const host = $("#gallery");
    PF.flips.forEach((e) => card(e, host, false));
    PF.fails.forEach((e) => card(e, $("#fails"), true));
    const counts = {};
    PF.flips.forEach((e) => (counts[e.set] = (counts[e.set] || 0) + 1));
    const opts = [{ value: "all", label: `All (${PF.flips.length})` }].concat(
      Object.keys(SETS).filter((k) => counts[k]).map((k) => ({ value: k, label: SETS[k] })));
    const draw = () => segmented($("#g-filter"), opts, gal.filter, (v) => {
      gal.filter = v;
      draw();
      [...host.children].forEach((c) => { c.hidden = !(v === "all" || c.dataset.set === v); });
    });
    draw();
    const all = $("#g-all");
    all.addEventListener("change", () => [...host.children].forEach((c) => c._show(all.checked)));
    if (all.checked) [...host.children].forEach((c) => c._show(true));   // a browser can restore the switch on reload
  }

  // ------------------------------------------------------------------ start
  buildExplorer();
  renderExplorer();
  drawScatter();
  buildDbControls();
  drawDumbbell();
  tables();
  buildGallery();
  document.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;        // keep browser shortcuts such as Alt+Left
    const active = document.activeElement;
    // act only when nothing has focus or the focus is inside the demo; the slider handles its own keys
    if (active && active !== document.body && !(active.closest("#explorer") && active.id !== "ex-range")) return;
    const r = $("#explorer").getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight) return;              // only while the demo is on screen
    e.preventDefault();
    const range = $("#ex-range");
    setIdx(Math.max(0, Math.min(+range.max, ex.idx + (e.key === "ArrowRight" ? 1 : -1))));
  });
  onResize(() => { renderExplorer(); drawScatter(); drawDumbbell(); });
})();
