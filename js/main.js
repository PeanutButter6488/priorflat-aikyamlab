/* PriorFlat project page: demos and charts. Plain JavaScript; all data is in data/demo.js (window.PF). */
(function () {
  "use strict";
  const PF = window.PF;
  const MODELS = Object.keys(PF.models);              // qwen3vl-8b, internvl-8b, gemma3-12b
  const SETS = PF.sets;                                // key -> label
  const NS = "http://www.w3.org/2000/svg";
  const $ = (s, el) => (el || document).querySelector(s);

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
  const sign = (x, d = 2) => (x > 0 ? "+" : x < 0 ? "−" : "±") + Math.abs(x).toFixed(d);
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
  function segmented(container, options, current, onPick) {
    container.innerHTML = "";
    options.forEach((o) => {
      const b = el("button", { type: "button", "aria-pressed": String(o.value === current) }, container, o.label);
      if (o.disabled) b.disabled = true;
      if (o.title) b.title = o.title;
      b.addEventListener("click", () => onPick(o.value));
    });
  }
  function cleanAnswer(t) {
    return String(t).replace(/\*\*/g, "").replace(/\s+/g, " ").trim();
  }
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

  // ------------------------------------------------------------------ theme
  $("#theme-btn").addEventListener("click", () => {
    const root = document.documentElement;
    const dark = root.getAttribute("data-theme")
      ? root.getAttribute("data-theme") === "dark"
      : window.matchMedia("(prefers-color-scheme: dark)").matches;
    const next = dark ? "light" : "dark";
    root.setAttribute("data-theme", next);
    try { localStorage.setItem("pf-theme", next); } catch (e) { /* storage blocked */ }
  });

  // ================================================================== 2. image-access explorer
  const ex = { item: 0, view: "original", model: MODELS[0], idx: null };
  const CAT = {
    noimg: { color: "var(--c-noimg)", label: "Same as the no-image answer" },
    mem: { color: "var(--c-mem)", label: "True answer (also the remembered one)" },
    memEdit: { color: "var(--c-mem)", label: "Remembered answer" },
    img: { color: "var(--c-img)", label: "Answer shown in the image" },
    other: { color: "var(--c-other)", label: "Other answer" },
  };

  function exData() {
    const item = PF.explorer[ex.item];
    const v = item[ex.view] || item.original;
    return { item, v, d: v.models[ex.model] };
  }
  function category(a, d, edited) {
    if (edited) {
      if (a === d.gt) return "img";
      if (a === d.bias) return "memEdit";
      if (a === d.answers[0]) return "noimg";
      return "other";
    }
    if (a === d.gt) return "mem";
    if (a === d.answers[0]) return "noimg";
    return "other";
  }

  function buildExplorerControls() {
    const th = $("#ex-thumbs");
    th.innerHTML = "";
    PF.explorer.forEach((it, i) => {
      const b = el("button", { type: "button", "aria-pressed": String(i === ex.item), title: it.label, "aria-label": it.label }, th);
      el("img", { src: it.original.image, alt: "" }, b);
      b.addEventListener("click", () => {
        ex.item = i;
        if (!PF.explorer[i].edited) ex.view = "original";
        ex.idx = null;
        buildExplorerControls();
        renderExplorer();
      });
    });
    const item = PF.explorer[ex.item];
    segmented($("#ex-view"), [
      { value: "original", label: "Original" },
      { value: "edited", label: "Edited", disabled: !item.edited, title: item.edited ? "" : "No edited version in this demo" },
    ], ex.view, (v) => { ex.view = v; ex.idx = null; buildExplorerControls(); renderExplorer(); });
    segmented($("#ex-model"), MODELS.map((m) => ({ value: m, label: PF.models[m] })), ex.model, (m) => {
      ex.model = m; ex.idx = null; buildExplorerControls(); renderExplorer();
    });
  }

  function renderExplorer() {
    const { item, v, d } = exData();
    const edited = ex.view === "edited";
    $("#ex-img").src = v.image;
    $("#ex-img").alt = `${edited ? "Edited" : "Original"} image: ${item.label}`;
    const q = $("#ex-q");
    q.innerHTML = "";
    el("b", {}, q, "Question: ");
    q.appendChild(document.createTextNode(item.prompt));
    const strip = $("#ex-strip"), range = $("#ex-range"), readout = $("#ex-readout");
    const legend = $("#ex-legend"), summary = $("#ex-summary");
    if (!d) {
      strip.innerHTML = `<div class="nodata">We did not record per-layer answers on edited images for ${PF.models[ex.model]}.
        Select Qwen3-VL-8B or InternVL3.5-8B, or select the original image.</div>`;
      range.style.display = "none";
      readout.innerHTML = "";
      legend.innerHTML = "";
      summary.textContent = "";
      renderPanels();
      return;
    }
    range.style.display = "";
    const n = d.answers.length;                      // index 0 = no image access (layer −1)
    if (ex.idx === null || ex.idx >= n) ex.idx = n - 1;
    range.min = 0; range.max = n - 1; range.value = ex.idx;
    drawStrip(d, edited);
    drawReadout(d, edited);
    // legend: only the answer kinds present for this image
    legend.innerHTML = "";
    const kinds = [...new Set(d.answers.map((a) => category(a, d, edited)))];
    const order = ["noimg", "mem", "memEdit", "img", "other"];
    order.filter((k) => kinds.includes(k)).forEach((k) => {
      const s = el("span", {}, legend);
      el("i", { style: `background:${CAT[k].color}` }, s);
      s.appendChild(document.createTextNode(CAT[k].label.toLowerCase()));
    });
    // summary sentence
    const kr = PF.curves[ex.model].kr, last = d.answers[n - 1], none = d.answers[0];
    let from = n - 1;
    while (from > 0 && d.answers[from - 1] === last) from--;
    const layerOf = (i) => i - 1;
    if (last === none) {
      summary.textContent = `For this image, ${PF.models[ex.model]} gives {${none}} at every layer.`;
    } else {
      const L = layerOf(from);
      const where = L < kr[0] ? "before the KR region" : L > kr[1] ? "after the KR region" : "inside the KR region";
      summary.textContent = `${PF.models[ex.model]} answers {${none}} with no image access. With access through layer ${L} or later, ` +
        `it answers {${last}} (${where}, layers ${kr[0]}–${kr[1]}).`;
      if (edited && !d.answers.includes(d.gt)) summary.textContent += ` No layer gives {${d.gt}}, the count in the image.`;
    }
    renderPanels();
  }

  function drawStrip(d, edited) {
    const wrap = $("#ex-strip");
    const n = d.answers.length;
    const W = Math.max(300, Math.round(wrap.clientWidth || 640)), H = 92;
    const padL = 2, padR = 2, top = 30, cellH = 34;
    const cw = (W - padL - padR) / n;
    const svg = svgRoot(wrap, W, H, "Answer at each layer");
    const kr = PF.curves[ex.model].kr;
    // KR bracket over the cells of layers b..e (cell index = layer + 1)
    const x0 = padL + (kr[0] + 1) * cw, x1 = padL + (kr[1] + 2) * cw;
    sv("rect", { x: x0, y: top - 4, width: x1 - x0, height: cellH + 8, rx: 5, style: "fill:var(--kr-fill);stroke:var(--c-mem);stroke-dasharray:4 3;stroke-width:1.2" }, svg);
    sv("text", { x: (x0 + x1) / 2, y: top - 10, "text-anchor": "middle", style: "fill:var(--c-mem);font-size:12.5px;font-weight:650" }, svg, `KR region ${kr[0]}–${kr[1]}`);
    const cells = [];
    d.answers.forEach((a, i) => {
      const c = category(a, d, edited);
      const r = sv("rect", { x: padL + i * cw + 1, y: top, width: Math.max(1, cw - 2), height: cellH, rx: Math.min(3, cw / 4), style: `fill:${CAT[c].color}` }, svg);
      cells.push(r);
    });
    // selected cell outline
    const sel = sv("rect", { y: top - 2, height: cellH + 4, rx: 4, style: "fill:none;stroke:var(--text);stroke-width:2.2" }, svg);
    // x labels
    const step = n > 40 ? 12 : 10;
    const labs = [[0, "none"]];
    for (let L = step; L < n - 1; L += step) labs.push([L + 1, String(L)]);
    labs.forEach(([i, t]) => sv("text", { x: padL + (i + 0.5) * cw, y: top + cellH + 16, "text-anchor": "middle", style: "fill:var(--text-3);font-size:12px" }, svg, t));
    if (W >= 520) sv("text", { x: W - padR, y: top + cellH + 16, "text-anchor": "end", style: "fill:var(--text-3);font-size:12px" }, svg, "layer ℓ →");
    function place() {
      sel.setAttribute("x", padL + ex.idx * cw);
      sel.setAttribute("width", cw);
    }
    place();
    function pick(ev) {
      const r = svg.getBoundingClientRect();
      const x = (ev.clientX - r.left) * (W / r.width);
      const i = Math.max(0, Math.min(n - 1, Math.floor((x - padL) / cw)));
      if (i !== ex.idx) { ex.idx = i; place(); $("#ex-range").value = i; drawReadout(d, edited); renderPanels(); }
    }
    svg.addEventListener("pointermove", pick);
    svg.addEventListener("pointerdown", (ev) => { svg.setPointerCapture(ev.pointerId); pick(ev); });
    wrap._place = place;
  }

  function drawReadout(d, edited) {
    const a = d.answers[ex.idx], c = category(a, d, edited);
    const L = ex.idx - 1;
    const access = L < 0 ? "No image access" : L === d.answers.length - 2 ? `Full image access (layers 0–${L})` : `Image access through layer ${L}`;
    const desc = L < 0 ? "The text cannot read the image in any layer." : `Layers 0–${L} can read the image. Later layers cannot.`;
    $("#ex-readout").innerHTML = `<div class="big" style="color:${CAT[c].color}">{${a}}</div>
      <div class="what"><b>${access}</b>${desc}<br><span style="color:var(--text)">${CAT[c].label}</span></div>`;
  }

  $("#ex-range").addEventListener("input", (e) => {
    ex.idx = +e.target.value;
    const { d } = exData();
    if (!d) return;
    $("#ex-strip")._place && $("#ex-strip")._place();
    drawReadout(d, ex.view === "edited");
    renderPanels();
  });

  // three cut-curve panels; the selected model is lit, the others are dimmed
  function renderPanels() {
    const host = $("#ex-panels");
    if (!host.children.length) {
      MODELS.forEach((m) => {
        const p = el("div", { class: "card panel", tabindex: "0", role: "button", "aria-label": `Select ${PF.models[m]}` }, host);
        p.dataset.model = m;
        el("h4", {}, p, PF.models[m]);
        el("div", { class: "sub" }, p, `${PF.curves[m].n_layers} layers · KR region ${PF.curves[m].kr[0]}–${PF.curves[m].kr[1]} · ${PF.curves[m].kept} images`);
        el("div", { class: "plot" }, p);
        const pickModel = () => { if (ex.model !== m) { ex.model = m; ex.idx = null; buildExplorerControls(); renderExplorer(); } };
        p.addEventListener("click", pickModel);
        p.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pickModel(); } });
      });
    }
    [...host.children].forEach((p) => {
      const m = p.dataset.model, on = m === ex.model;
      p.classList.toggle("on", on);
      p.classList.toggle("dim", !on);
      drawCurve($(".plot", p), m, on);
    });
  }

  function drawCurve(host, m, on) {
    const c = PF.curves[m];
    const W = Math.max(260, Math.round(host.clientWidth || 300)), H = 190;
    const ml = 30, mr = 8, mt = 10, mb = 24;
    const L = c.n_layers;
    const xmin = -1.6, xmax = L - 1 + 0.6;
    const X = (x) => ml + ((x - xmin) / (xmax - xmin)) * (W - ml - mr);
    const Y = (y) => mt + (1 - y / 100) * (H - mt - mb);
    const svg = svgRoot(host, W, H, `${c.label} cut curve`);
    const w1 = Math.ceil(0.8 * L) - 1;                // the rule's window: layers 4 .. ceil(0.8 L) - 1
    sv("rect", { x: X(xmin), y: Y(100), width: X(3.5) - X(xmin), height: Y(0) - Y(100), style: "fill:var(--excluded)" }, svg);
    sv("rect", { x: X(w1 + 0.5), y: Y(100), width: X(xmax) - X(w1 + 0.5), height: Y(0) - Y(100), style: "fill:var(--excluded)" }, svg);
    sv("rect", { x: X(c.kr[0] - 0.5), y: Y(100), width: X(c.kr[1] + 0.5) - X(c.kr[0] - 0.5), height: Y(0) - Y(100), style: "fill:var(--kr-fill)" }, svg);
    [c.kr[0] - 0.5, c.kr[1] + 0.5].forEach((x) => sv("line", { x1: X(x), x2: X(x), y1: Y(0), y2: Y(100), style: "stroke:var(--c-mem);stroke-width:1;stroke-dasharray:3 3" }, svg));
    [0, 25, 50, 75, 100].forEach((g) => {
      sv("line", { x1: X(xmin), x2: X(xmax), y1: Y(g), y2: Y(g), style: `stroke:var(--grid);stroke-width:${g === 0 ? 1.2 : 1}` }, svg);
      sv("text", { x: ml - 5, y: Y(g) + 4, "text-anchor": "end", style: "fill:var(--text-3);font-size:11px" }, svg, g);
    });
    const step = L > 40 ? 12 : 10;
    const ticks = [-1];
    for (let t = step; t < L; t += step) ticks.push(t);
    ticks.forEach((t) => sv("text", { x: X(t), y: H - 7, "text-anchor": "middle", style: "fill:var(--text-3);font-size:11px" }, svg, t === -1 ? "none" : t));
    const line = (key, color) => sv("polyline", { points: c.layer.map((l, i) => `${X(l)},${Y(c[key][i])}`).join(" "), style: `fill:none;stroke:${color};stroke-width:2;stroke-linejoin:round` }, svg);
    line("t", "var(--c-noimg)");
    line("g", "var(--c-mem)");
    // cursor at the explorer's layer (selected model only)
    const { d } = exData();
    if (on && d && ex.idx !== null) {
      const l = ex.idx - 1, i = c.layer.indexOf(l);
      if (i >= 0) {
        sv("line", { x1: X(l), x2: X(l), y1: Y(0), y2: Y(100), style: "stroke:var(--text);stroke-width:1.2" }, svg);
        sv("circle", { cx: X(l), cy: Y(c.t[i]), r: 4, style: "fill:var(--c-noimg);stroke:var(--surface);stroke-width:2" }, svg);
        sv("circle", { cx: X(l), cy: Y(c.g[i]), r: 4, style: "fill:var(--c-mem);stroke:var(--surface);stroke-width:2" }, svg);
      }
    }
    // hover: values at the nearest layer; on the selected panel it also moves the explorer
    const hit = sv("rect", { x: X(xmin), y: Y(100), width: X(xmax) - X(xmin), height: Y(0) - Y(100), style: "fill:transparent" }, svg);
    hit.addEventListener("pointermove", (ev) => {
      const r = svg.getBoundingClientRect();
      const x = xmin + (((ev.clientX - r.left) * (W / r.width) - ml) / (W - ml - mr)) * (xmax - xmin);
      const l = Math.max(-1, Math.min(L - 1, Math.round(x))), i = c.layer.indexOf(l);
      showTip(`<b>${c.label}</b> · ${l < 0 ? "no image access" : "access through layer " + l}<br>
        <span style="color:var(--c-noimg)">■</span> same as no-image answer: ${fmt(c.t[i], 1)}%<br>
        <span style="color:var(--c-mem)">■</span> true answer: ${fmt(c.g[i], 1)}%`, ev);
      if (on && exData().d && ex.idx !== l + 1) {
        ex.idx = l + 1;
        $("#ex-range").value = ex.idx;
        $("#ex-strip")._place && $("#ex-strip")._place();
        drawReadout(exData().d, ex.view === "edited");
        // redraw only the cursor of this panel
        drawCurve(host, m, on);
      }
    });
    hit.addEventListener("pointerleave", hideTip);
  }

  // ================================================================== 3. method figure
  (function method() {
    const fig = $("#layers-fig"), axis = $("#layers-axis");
    const kr = PF.curves["qwen3vl-8b"].kr;
    for (let i = 0; i < 36; i++) {
      el("div", { class: i >= kr[0] && i <= kr[1] ? "kr" : "" }, fig);
      el("span", {}, axis, [0, kr[0], kr[1], 35].includes(i) ? String(i) : "");
    }
    const v = PF.vase;
    const host = $("#samples");
    const specs = [
      ["Evidence agrees", "var(--c-mem)", v.consistent.prompt, v.consistent.target],
      ["Evidence conflicts", "var(--c-noimg)", v.conflict.prompt, v.conflict.target],
      ["No evidence", "var(--c-img)", v.no_evidence.prompt, null],
    ];
    specs.forEach(([h, col, p, t]) => {
      const c = el("div", { class: "card sample", style: `--c:${col}` }, host);
      el("h4", {}, c, h);
      el("p", {}, c, p);
      if (t) {
        const d = el("div", { class: "target" }, c, "Target: ");
        el("b", {}, d, t);
      } else {
        el("div", { class: "target" }, c, "Target: the same probability for all 8 materials");
        const bars = el("div", { class: "flatbars", "aria-hidden": "true" }, c);
        const labs = el("div", { class: "flatlabels", "aria-hidden": "true" }, c);
        PF.materials.forEach((mat) => { el("i", {}, bars); el("span", {}, labs, mat.slice(0, 5)); });
      }
    });
  })();

  // ================================================================== 4. results
  const T3 = PF.table3;
  const BASELINES = ["EnAR", "VCD", "M3ID", "DeGF", "ImageDPO"];
  const MODEL_T3 = { "qwen3vl-8b": "Qwen3-VL-8B", "internvl-8b": "InternVL3.5-8B", "gemma3-12b": "Gemma-3-12B" };
  const row = (m, meth) => T3.find((r) => r.model === MODEL_T3[m] && r.method === meth);

  (function stats() {
    const s = PF.summary, q = row("qwen3vl-8b", "Base"), qp = row("qwen3vl-8b", "PriorFlat");
    const tiles = [
      [`${s.priorflat_acc_up} / ${s.priorflat_acc_n}`, "model–test set pairs where PriorFlat raises accuracy on edited images"],
      [`${s.priorflat_bias_down} / ${s.priorflat_bias_n}`, "pairs where PriorFlat lowers the bias rate"],
      [sign(qp["ViLP-P Acc"] - q["ViLP-P Acc"]), `points on ViLP-P for Qwen3-VL-8B (${fmt(q["ViLP-P Acc"])}% to ${fmt(qp["ViLP-P Acc"])}%)`],
      [`${fmt(Math.max(...BASELINES.map((b) => Math.max(...MODELS.map((m) => Math.abs(row(m, b)["ViLP-P Acc"] - row(m, "Base")["ViLP-P Acc"]))))))}`,
        "points: the largest ViLP-P accuracy change of the five existing methods"],
    ];
    const host = $("#stats");
    tiles.forEach(([n, l]) => {
      const c = el("div", { class: "card stat" }, host);
      el("div", { class: "num" }, c, n);
      el("div", { class: "lbl" }, c, l);
    });
  })();

  function drawScatter() {
    const host = $("#scatter");
    const W = Math.max(320, Math.round(host.clientWidth || 640)), H = Math.round(Math.min(420, Math.max(300, W * 0.55)));
    const ml = 46, mr = 14, mt = 14, mb = 44;
    const X = (x) => ml + ((x + 30) / 35) * (W - ml - mr);
    const Y = (y) => mt + (1 - (y + 5) / 35) * (H - mt - mb);
    const svg = svgRoot(host, W, H, "Change in accuracy against change in bias rate");
    [-30, -20, -10, 0].forEach((x) => {
      sv("line", { x1: X(x), x2: X(x), y1: Y(-5), y2: Y(30), style: `stroke:var(--grid);stroke-width:1${x === 0 ? ";stroke-dasharray:4 3;stroke:var(--text-3)" : ""}` }, svg);
      sv("text", { x: X(x), y: Y(-5) + 17, "text-anchor": "middle", style: "fill:var(--text-3);font-size:12px" }, svg, x === 0 ? "0" : "−" + -x);
    });
    [0, 10, 20, 30].forEach((y) => {
      sv("line", { x1: X(-30), x2: X(5), y1: Y(y), y2: Y(y), style: `stroke:var(--grid);stroke-width:1${y === 0 ? ";stroke-dasharray:4 3;stroke:var(--text-3)" : ""}` }, svg);
      sv("text", { x: X(-30) - 7, y: Y(y) + 4, "text-anchor": "end", style: "fill:var(--text-3);font-size:12px" }, svg, y);
    });
    sv("text", { x: (X(-30) + X(5)) / 2, y: H - 6, "text-anchor": "middle", style: "fill:var(--text-2);font-size:12.5px" }, svg, "change in bias rate (points)");
    sv("text", { x: 12, y: (Y(-5) + Y(30)) / 2, "text-anchor": "middle", transform: `rotate(-90 12 ${(Y(-5) + Y(30)) / 2})`, style: "fill:var(--text-2);font-size:12.5px" }, svg, "change in accuracy (points)");
    sv("text", { x: X(-29), y: Y(28.5), style: "fill:var(--text-3);font-size:12px" }, svg, "↖ better");
    const pts = PF.scatter;
    const dot = (p, r, style) => {
      const c = sv("circle", { cx: X(p.d_bias), cy: Y(p.d_acc), r, style }, svg);
      const hitc = sv("circle", { cx: X(p.d_bias), cy: Y(p.d_acc), r: Math.max(r + 6, 10), style: "fill:transparent;cursor:default" }, svg);
      hitc.addEventListener("pointermove", (ev) => showTip(`<b>${p.method}</b> · ${p.set}<br><span class="k">accuracy</span> ${sign(p.d_acc)} points<br><span class="k">bias rate</span> ${sign(p.d_bias)} points`, ev));
      hitc.addEventListener("pointerleave", hideTip);
      return c;
    };
    pts.filter((p) => p.method !== "PriorFlat").forEach((p) => dot(p, 4.5, "fill:var(--c-other);stroke:var(--surface);stroke-width:1.5"));
    pts.filter((p) => p.method === "PriorFlat").forEach((p) => {
      dot(p, 7, "fill:var(--c-pf);stroke:var(--surface);stroke-width:2");
      const right = p.set === "VCF size";
      sv("text", { x: X(p.d_bias) + (right ? 11 : 0), y: Y(p.d_acc) + (right ? 4 : -12), "text-anchor": right ? "start" : "middle", style: "fill:var(--text);font-size:12.5px;font-weight:650" }, svg, p.set);
    });
  }
  (function scatterLegend() {
    $("#sc-legend").innerHTML = `<span><i style="background:var(--c-pf);border-radius:50%"></i>PriorFlat</span>
      <span><i style="background:var(--c-other);border-radius:50%"></i>5 existing methods</span>`;
  })();

  // dumbbell: base -> PriorFlat for each model, existing methods as small dots
  const db = { set: "vilp", metric: "Acc" };
  const SET_COL = { vlmbias: "VLMBias", vilp: "ViLP-P", vcf_color: "VCF color", vcf_size: "VCF size", phd_ccs: "PhD-ccs" };
  function buildDbControls() {
    segmented($("#db-set"), Object.keys(SET_COL).map((k) => ({ value: k, label: SET_COL[k] })), db.set, (k) => {
      db.set = k; if (k === "phd_ccs") db.metric = "Acc"; buildDbControls(); drawDumbbell();
    });
    segmented($("#db-metric"), [{ value: "Acc", label: "Accuracy" }, { value: "Bias", label: "Bias rate", disabled: db.set === "phd_ccs", title: db.set === "phd_ccs" ? "PhD-ccs has no bias rate" : "" }],
      db.metric, (k) => { db.metric = k; buildDbControls(); drawDumbbell(); });
    $("#db-legend").innerHTML = `<span><i style="background:transparent;border:2px solid var(--c-base);border-radius:50%"></i>base model</span>
      <span><i style="background:var(--c-pf);border-radius:50%"></i>PriorFlat</span>
      <span><i style="background:var(--c-other);border-radius:50%"></i>5 existing methods</span>`;
  }
  function drawDumbbell() {
    const host = $("#dumbbell");
    const col = `${SET_COL[db.set]} ${db.metric}`;
    const lowBetter = db.metric === "Bias";
    $("#db-title").textContent = `${lowBetter ? "Bias rate" : "Accuracy"} on edited images (%): ${SET_COL[db.set]}`;
    $("#db-note").textContent = lowBetter ? "Lower is better. Hover over a dot for its value." : "Higher is better. Hover over a dot for its value.";
    const vals = [];
    MODELS.forEach((m) => ["Base", "PriorFlat", ...BASELINES].forEach((meth) => vals.push(row(m, meth)[col])));
    let lo = Math.floor((Math.min(...vals) - 4) / 5) * 5, hi = Math.ceil((Math.max(...vals) + 4) / 5) * 5;
    lo = Math.max(0, lo); hi = Math.min(100, hi);
    const W = Math.max(320, Math.round(host.clientWidth || 640)), rowH = 58;
    const labelW = W < 520 ? 104 : 132, ml = labelW + 10, mr = 64, mt = 8, mb = 30;
    const H = mt + MODELS.length * rowH + mb;
    const X = (x) => ml + ((x - lo) / (hi - lo)) * (W - ml - mr);
    const svg = svgRoot(host, W, H, `${col} per model`);
    const span = hi - lo, tick = span > 40 || W < 560 ? 10 : 5;
    for (let t = lo; t <= hi + 1e-9; t += tick) {
      sv("line", { x1: X(t), x2: X(t), y1: mt, y2: H - mb, style: "stroke:var(--grid);stroke-width:1" }, svg);
      sv("text", { x: X(t), y: H - mb + 17, "text-anchor": "middle", style: "fill:var(--text-3);font-size:12px" }, svg, t);
    }
    MODELS.forEach((m, j) => {
      const y = mt + j * rowH + rowH / 2;
      sv("text", { x: 0, y: y + 4, style: "fill:var(--text);font-size:13.5px;font-weight:600" }, svg, PF.models[m]);
      const b = row(m, "Base")[col], p = row(m, "PriorFlat")[col];
      sv("line", { x1: X(b), x2: X(p), y1: y, y2: y, style: "stroke:var(--c-pf);stroke-width:3;stroke-linecap:round;opacity:.55" }, svg);
      const hover = (cx, html) => {
        const h = sv("circle", { cx, cy: y, r: 11, style: "fill:transparent" }, svg);
        h.addEventListener("pointermove", (ev) => showTip(html, ev));
        h.addEventListener("pointerleave", hideTip);
      };
      BASELINES.forEach((meth, k) => {
        const v = row(m, meth)[col];
        sv("circle", { cx: X(v), cy: y - 13, r: 3.6, style: "fill:var(--c-other)" }, svg);
        const h = sv("circle", { cx: X(v), cy: y - 13, r: 7, style: "fill:transparent" }, svg);
        h.addEventListener("pointermove", (ev) => showTip(`<b>${meth}</b> · ${PF.models[m]}<br>${fmt(v)}% <span class="k">(base ${fmt(b)}%)</span>`, ev));
        h.addEventListener("pointerleave", hideTip);
      });
      sv("circle", { cx: X(b), cy: y, r: 6, style: "fill:var(--surface);stroke:var(--c-base);stroke-width:2.2" }, svg);
      sv("circle", { cx: X(p), cy: y, r: 7, style: "fill:var(--c-pf);stroke:var(--surface);stroke-width:2" }, svg);
      hover(X(b), `<b>Base model</b> · ${PF.models[m]}<br>${fmt(b)}%`);
      hover(X(p), `<b>PriorFlat</b> · ${PF.models[m]}<br>${fmt(p)}% (${sign(p - b)} points)`);
      const right = p >= b;
      sv("text", { x: X(p) + (right ? 12 : -12), y: y + 4.5, "text-anchor": right ? "start" : "end", style: "fill:var(--text);font-size:13px;font-weight:700" }, svg, sign(p - b));
    });
  }

  function table3() {
    const cols = ["VLMBias Acc", "VLMBias Bias", "VLMBias Orig", "ViLP-P Acc", "ViLP-P Bias", "ViLP-P Orig",
      "VCF color Acc", "VCF color Bias", "VCF color Orig", "VCF size Acc", "VCF size Bias", "VCF size Orig", "PhD-ccs Acc"];
    let h = "<table><thead><tr><th>Model</th><th>Method</th>" + cols.map((c) => `<th>${c}</th>`).join("") + "</tr></thead><tbody>";
    T3.forEach((r) => {
      h += `<tr class="${r.method === "PriorFlat" ? "pf" : ""}"><td>${r.method === "Base" ? r.model : ""}</td><td>${r.method}</td>` +
        cols.map((c) => `<td>${fmt(r[c])}</td>`).join("") + "</tr>";
    });
    $("#table3").innerHTML = h + "</tbody></table><p class='note'>Acc and Bias: accuracy and bias rate on edited images (%). Orig: accuracy on the original images (%). Higher is better for Acc and Orig; lower is better for Bias.</p>";
    let g = "<table><thead><tr><th>Model</th><th></th><th>MMMU base</th><th>MMMU PriorFlat</th><th>RealWorldQA base</th><th>RealWorldQA PriorFlat</th><th>InfoVQA base</th><th>InfoVQA PriorFlat</th></tr></thead><tbody>";
    PF.general.forEach((r) => {
      g += `<tr><td>${r.model}</td><td></td>` + ["MMMU", "RealWorldQA", "InfoVQA"].map((k) => `<td>${fmt(r[k][0])}</td><td>${fmt(r[k][1])}</td>`).join("") + "</tr>";
    });
    $("#table4").innerHTML = g + "</tbody></table><p class='note'>MMMU validation (900 questions), RealWorldQA (765), InfoVQA validation (ANLS, 2,801). PriorFlat at s = 1 for all three models.</p>";
  }

  // ================================================================== 5. before / after gallery
  const gal = { filter: "all", all: false };
  function facts(e, fail) {
    const f = [];
    if (e.set === "phd_ccs") f.push(["Correct answer", e.truth]);
    else if (e.set === "vcf_size") { f.push(["Bigger in the image", e.truth]); f.push(["Bigger in real life", e.prior]); }
    else if (e.set === "vcf_color") { f.push([fail ? "Color in the image" : "Color in the image", e.truth]); if (!fail) f.push(["Remembered", e.prior]); }
    else { f.push(["In the image", e.truth]); f.push(["Remembered", e.prior]); }
    return f;
  }
  function verdict(e, which, fail) {
    const ok = which === "pf" ? e.pf_ok : e.base_ok;
    if (ok) return `<span class="verdict ok">✓ ${fail ? "Correct" : "Matches the image"}</span>`;
    if (fail) return `<span class="verdict bad">✗ Wrong</span>`;
    return `<span class="verdict bad">✗ ${e.set === "phd_ccs" ? "Common-sense answer, not the image" : "Remembered answer"}</span>`;
  }
  function card(e, host, fail) {
    const c = el("article", { class: "card flip" }, host);
    c.dataset.set = e.set;
    const im = el("div", { class: "img" }, c);
    el("img", { src: e.image, alt: e.question, loading: "lazy" }, im);
    const b = el("div", { class: "body" }, c);
    el("div", { class: "tag" }, b, `${PF.models[e.model]} · ${SETS[e.set]}${fail ? " · original image" : ""}`);
    el("div", { class: "q" }, b, e.question.replace(/ ?Answer yes or no\.?$/, ""));
    const fx = el("div", { class: "facts" }, b);
    facts(e, fail).forEach(([k, v]) => el("span", {}, fx, `${k}: ${v}`));
    const ans = el("div", { class: "ans", "aria-live": "polite" }, b);
    const rowEl = el("div", { class: "row" }, b);
    const sw = el("label", { class: "switch" }, rowEl);
    const input = el("input", { type: "checkbox", "aria-label": "PriorFlat" }, sw);
    sw.appendChild(document.createTextNode("PriorFlat"));
    if (!fail) {
      const also = MODELS.filter((m) => m !== e.model && !e.all_models[m].base_ok && e.all_models[m].pf_ok).map((m) => PF.models[m]);
      if (also.length) el("div", { class: "also" }, rowEl, `Also fixed for ${also.join(" and ")}`);
    }
    function show(on) {
      c.classList.toggle("on", on);
      input.checked = on;
      const t = cleanAnswer(on ? e.priorflat : e.base);
      const short = cut(t, 170);
      ans.innerHTML = `<div class="who">${on ? "With PriorFlat" : "Base model"}</div><div class="txt fade"></div>${verdict(e, on ? "pf" : "base", fail)}`;
      $(".txt", ans).textContent = short;
      if (short !== t) {
        const d = el("details", { class: "small muted" }, ans);
        el("summary", {}, d, "Full answer");
        el("div", {}, d, t);
      }
    }
    input.addEventListener("change", () => show(input.checked));
    c._show = show;
    show(false);
    return c;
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
      gal.filter = v; draw();
      [...host.children].forEach((c) => (c.style.display = v === "all" || c.dataset.set === v ? "" : "none"));
    });
    draw();
    $("#g-all").addEventListener("change", (ev) => [...host.children].forEach((c) => c._show(ev.target.checked)));
  }

  // ------------------------------------------------------------------ start
  buildExplorerControls();
  renderExplorer();
  drawScatter();
  buildDbControls();
  drawDumbbell();
  table3();
  buildGallery();
  document.addEventListener("keydown", (e) => {
    if (document.activeElement && document.activeElement.id === "ex-range") return;   // the slider handles its own keys
    const r = $("#explorer").getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight) return;                             // only while the demo is visible
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    if (["INPUT", "TEXTAREA", "SELECT"].includes((document.activeElement || {}).tagName)) return;
    const range = $("#ex-range");
    if (range.style.display === "none") return;
    e.preventDefault();
    range.value = Math.max(0, Math.min(+range.max, +range.value + (e.key === "ArrowRight" ? 1 : -1)));
    range.dispatchEvent(new Event("input"));
  });
  onResize(() => { renderExplorer(); drawScatter(); drawDumbbell(); });
})();
