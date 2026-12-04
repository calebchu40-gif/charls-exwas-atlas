/* CHARLS ExWAS Atlas v3 — NHANES-style atlas */
"use strict";

const state = { index: null, cache: new Map(), tab: "", wave: "all" };
const app = document.getElementById("app");
const nf = new Intl.NumberFormat("zh-CN");

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmtNum = (v, d = 3) => (v === null || v === undefined || Number.isNaN(v) ? "—" : Number(v).toFixed(d));
const fmtP = (v) => (v === null || v === undefined || Number.isNaN(v) ? "—" : (v < 1e-4 ? v.toExponential(1) : Number(v).toFixed(4)));
const effectText = (r) => (r.et === "odds_ratio" ? "OR " + fmtNum(r.b) : "β " + fmtNum(r.b));

async function loadIndex() {
  if (state.index) return state.index;
  const res = await fetch("index.json");
  if (!res.ok) throw new Error("index.json " + res.status);
  state.index = await res.json();
  return state.index;
}

async function loadGz(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(url + " " + res.status);
  const enc = res.headers.get("content-encoding") || "";
  if (enc.includes("gzip")) return res.json();
  const buf = await res.arrayBuffer();
  const head = new Uint8Array(buf, 0, 2);
  if (head[0] === 0x1f && head[1] === 0x8b) {
    const ds = new DecompressionStream("gzip");
    const text = await new Response(new Response(buf).body.pipeThrough(ds)).text();
    return JSON.parse(text);
  }
  return JSON.parse(new TextDecoder("utf-8").decode(buf));
}

async function getRows(kind, id) {
  const key = kind + ":" + id;
  if (state.cache.has(key)) return state.cache.get(key);
  const payload = await loadGz("data/" + kind + "/" + encodeURIComponent(id) + ".json.gz");
  const keys = payload.keys;
  const rows = payload.rows.map((r) => Object.fromEntries(keys.map((k, i) => [k, r[i]])));
  state.cache.set(key, rows);
  return rows;
}

const metaOf = (kind) => (kind === "e" ? state.index.exposures : state.index.phenotypes);
const LABEL_FIX = {
  cog_animal_fluency: "动物流畅性测验：46–60 秒正确数",
  cog_csid_items: "认知测验：指向正确数",
  cog_wordlist_repetition_count: "词语表重复次数",
};
const labelOf = (kind, id) => {
  const meta = metaOf(kind)[id] || { label: id, code: [] };
  const zh = LABEL_FIX[id] || meta.label_zh || meta.label || id;
  return { ...meta, label: zh };
};
const kindName = (kind) => (kind === "e" ? "暴露" : "结局");

function setNav(id) {
  document.querySelectorAll(".nav a").forEach((a) => a.classList.toggle("active", a.dataset.nav === id));
}
function tableHead(cols) {
  return "<thead><tr>" + cols.map((c) => '<th class="' + (c.num ? "num" : "") + '">' + c.t + "</th>").join("") + "</tr></thead>";
}

/* ---------- 关于（只有介绍） ---------- */
function aboutPage() {
  return `<section class="hero">
    <h1>CHARLS 表型组-暴露组图谱</h1>
    <p class="lead">中国健康与养老追踪调查（CHARLS）2011–2020 五波的横断面暴露组-表型组关联图谱。选择暴露或结局后可查看对应关联结果；显著与不显著都列出，仅供检索参考。</p>
  </section>
  <div class="about-grid">
    <div class="schematic" aria-label="研究示意">
      <svg viewBox="0 0 520 240" role="img">
        <circle cx="95" cy="120" r="66" fill="#e8f1f7" stroke="#9bb7c9"/>
        <text x="95" y="112" text-anchor="middle" font-size="15" fill="#1a1a1a">暴露</text>
        <text x="95" y="134" text-anchor="middle" font-size="12" fill="#5b6770">环境 / 行为</text>
        <circle cx="425" cy="120" r="66" fill="#f3ece2" stroke="#c9b79b"/>
        <text x="425" y="112" text-anchor="middle" font-size="15" fill="#1a1a1a">结局</text>
        <text x="425" y="134" text-anchor="middle" font-size="12" fill="#5b6770">健康表型</text>
        <rect x="215" y="92" width="90" height="56" rx="6" fill="#fff" stroke="#9bb7c9"/>
        <text x="260" y="116" text-anchor="middle" font-size="13" fill="#1a1a1a">ExWAS</text>
        <text x="260" y="134" text-anchor="middle" font-size="11" fill="#5b6770">逐波加权回归</text>
        <line x1="163" y1="120" x2="211" y2="120" stroke="#8a9aa5" marker-end="url(#a)"/>
        <line x1="309" y1="120" x2="357" y2="120" stroke="#8a9aa5" marker-end="url(#a)"/>
        <defs><marker id="a" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6" fill="#8a9aa5"/></marker></defs>
      </svg>
    </div>
    <div>
      <h2>概述</h2>
      <p class="muted">非遗传的环境与行为暴露可能影响多种健康表型，但证据分散。本图谱在 CHARLS 五个调查波次中，按结局模块分别做调查加权的暴露组-表型组关联扫描（ExWAS），并把结果整理为可检索的网页：按暴露浏览、按结局浏览或按暴露组浏览。</p>
      <p class="muted">本页只做介绍。关联结果只在选择具体暴露或结局后显示；所有结果均为横断面关联，不作因果解释。</p>
    </div>
  </div>
  <div class="card about-links">
    <h2>数据与代码</h2>
    <p class="muted">数据来自 CHARLS 官方发布；本站只发布聚合结果，不含个体记录。分析代码与站点源码见
      <a href="https://github.com/calebchu40-gif/charls-exwas-atlas" target="_blank" rel="noopener">GitHub 仓库</a>。</p>
    <p class="muted">方法、权重与多重检验的具体说明见 <a href="#/methods">方法与数据</a>。</p>
  </div>`;
}

/* ---------- 选择页 ---------- */
function selectorPage(kind) {
  return `<div class="hero"><h1>按${kindName(kind)}浏览</h1><p class="lead">先选择一个${kindName(kind)}，再查看它的关联结果。</p></div>
  <div class="browse-layout">
    <aside class="browse-side">
      <div class="side-title">By ${kind === "e" ? "Exposure" : "Phenotype"}</div>
      <select id="selselect" size="18" class="sel-select"></select>
      <input id="selfilter" class="sel-filter" placeholder="搜索">
    </aside>
    <section class="browse-main">
      <div class="empty">从左侧选择一个${kindName(kind)}以查看结果。</div>
    </section>
  </div>`;
}

function fillSelector(kind, q) {
  const sel = document.getElementById("selselect");
  if (!sel) return;
  const list = Object.entries(metaOf(kind)).map(([id, v]) => ({ id, label: labelOf(kind, id).label, code: (v.code || [])[0] || id }))
    .filter((x) => !q || x.label.toLowerCase().includes(q) || x.id.toLowerCase().includes(q) || x.code.toLowerCase().includes(q))
    .sort((a, b) => String(a.label).localeCompare(String(b.label), "zh"));
  sel.innerHTML = list.map((x) => '<option value="' + esc(x.id) + '">' + esc(x.label) + "（" + esc(x.code) + "）</option>").join("");
  sel.onchange = () => { if (sel.value) location.hash = "#/" + kind + "/" + encodeURIComponent(sel.value); };
}

/* ---------- 实体页 ---------- */
function tabsFor(kind) {
  if (kind === "p") return [
    ["group", "-log(P) vs 暴露组"], ["effect", "效应量"], ["scatter", "-log(P) vs 效应量"],
    ["r2", "R²"], ["globe", "Globe"], ["sens", "规格敏感性"],
  ];
  return [
    ["scatter", "-log(P) vs 效应量"], ["hist", "效应量直方图"], ["effect", "效应量"],
    ["r2", "R²"], ["globe", "Globe"], ["sens", "规格敏感性"],
  ];
}

function filterBar() {
  return `<div class="controls">
    <label>模块<select id="fm"><option value="">全部</option></select></label>
    <label>模型<select id="fmo"><option value="">全部</option><option value="M1" selected>M1</option><option value="M0">M0</option></select></label>
    <label>q 阈值<select id="fq"><option value="">全部</option><option value="0.05">q&lt;0.05</option><option value="0.01">q&lt;0.01</option></select></label>
    <label>最小 n<input id="fn" type="number" min="0" step="50" placeholder="0"></label>
    <label>排序<select id="fs"><option value="q">q 升序</option><option value="p">p 升序</option><option value="n">n 降序</option></select></label>
  </div>`;
}
function fillFilters(rows) {
  const sel = document.getElementById("fm");
  if (!sel) return;
  [...new Set(rows.map((r) => r.m))].sort().forEach((v) => { const o = document.createElement("option"); o.textContent = v; o.value = v; sel.appendChild(o); });
}
function applyFilters(rows) {
  const m = document.getElementById("fm").value;
  const mo = document.getElementById("fmo").value;
  const qmax = Number(document.getElementById("fq").value || Infinity);
  const nmin = Number(document.getElementById("fn").value || 0);
  const sort = document.getElementById("fs").value;
  const out = rows.filter((r) => (!m || r.m === m) && (!mo || r.mo === mo) && (r.n || 0) >= nmin && (qmax === Infinity || (r.q !== null && r.q < qmax)));
  if (sort === "q") out.sort((a, b) => (a.q === null ? 2 : a.q) - (b.q === null ? 2 : b.q));
  if (sort === "p") out.sort((a, b) => (a.pv === null ? 1 : a.pv) - (b.pv === null ? 1 : b.pv));
  if (sort === "n") out.sort((a, b) => (b.n || 0) - (a.n || 0));
  return out;
}

function summaryTable(rows, kind) {
  const other = kind === "e" ? "p" : "e";
  return "<table>" + tableHead([
    { t: kindName(other) }, { t: "效应量", num: true }, { t: "-log10(P)", num: true }, { t: "显著性" },
    { t: "样本量 n", num: true }, { t: "波次" }, { t: "模块" },
  ]) + "<tbody>" + rows.slice(0, 500).map((r) => {
    const lab = labelOf(other, r[other]);
    const neglog = r.pv && r.pv > 0 ? (-Math.log10(r.pv)).toFixed(1) : "—";
    const sig = r.q !== null && r.q < 0.05 ? '<span class="tag q">q&lt;0.05</span>' : (r.pv !== null && r.pv < 0.05 ? '<span class="tag">p&lt;0.05</span>' : "");
    const ord = r.pf === "ordinal_score" ? ' <span class="tag ord">序数</span>' : "";
    return "<tr>" +
      '<td><a href="#/pair/' + encodeURIComponent(r.e) + "/" + encodeURIComponent(r.p) + '">' + esc(lab.label) + "</a></td>" +
      '<td class="num">' + esc(effectText(r)) + " (" + fmtNum(r.lo) + " – " + fmtNum(r.hi) + ")" + "</td>" +
      '<td class="num">' + neglog + "</td>" +
      "<td>" + sig + ord + "</td>" +
      '<td class="num">' + (r.n === null ? "—" : nf.format(r.n)) + "</td>" +
      "<td>" + esc(r.w) + "</td><td>" + esc(r.m) + "</td></tr>";
  }).join("") + "</tbody></table>";
}

const WAVE_COLORS = { 2011: "#1f77b4", 2013: "#d62728", 2015: "#2ca02c", 2018: "#9467bd", 2020: "#ff7f0e" };

function scatterEffect(rows) {
  const pts = rows.filter((r) => r.mo === "M1" && r.b !== null && r.pv !== null && r.pv > 0);
  if (!pts.length) return '<div class="empty">没有可绘制的 M1 结果</div>';
  const xs = pts.map((r) => r.b), ys = pts.map((r) => Math.min(30, -Math.log10(r.pv)));
  const xmin = Math.min(...xs), xmax = Math.max(...xs), ymax = Math.max(2, ...ys);
  const W = 900, H = 430, pad = 60;
  const sx = (x) => pad + ((x - xmin) / (xmax - xmin || 1)) * (W - 2 * pad);
  const sy = (y) => H - pad - (y / ymax) * (H - 2 * pad);
  const dots = pts.slice(0, 5000).map((r) => {
    const y = Math.min(30, -Math.log10(r.pv));
    const sig = r.q !== null && r.q < 0.05;
    return '<circle cx="' + sx(r.b).toFixed(1) + '" cy="' + sy(y).toFixed(1) + '" r="' + (sig ? 3.4 : 2.2) + '" fill="' + (WAVE_COLORS[r.w] || "#888") + '" opacity="' + (sig ? 0.9 : 0.4) + '"><title>' + esc(labelOf("e", r.e).label) + " / " + esc(labelOf("p", r.p).label) + " · " + r.w + " · " + esc(effectText(r)) + " · p=" + fmtP(r.pv) + "</title></circle>";
  }).join("");
  const presentWaves = [...new Set(pts.map((r) => r.w))].sort();
  const legend = presentWaves.length > 1 ? presentWaves.map((w) => '<button class="chip wavechip" data-wave="' + w + '" style="border-left:4px solid ' + (WAVE_COLORS[w] || "#888") + ';cursor:pointer">' + w + "</button>").join("") : "";
  return '<div class="chips">' + legend + '<span class="chip">共 ' + nf.format(pts.length) + " 个 M1 结果</span></div>" +
    '<svg class="scatter" viewBox="0 0 ' + W + " " + H + '">' +
    '<line x1="' + pad + '" y1="' + (H - pad) + '" x2="' + (W - pad) + '" y2="' + (H - pad) + '" stroke="#999"/>' +
    '<line x1="' + pad + '" y1="' + pad + '" x2="' + pad + '" y2="' + (H - pad) + '" stroke="#999"/>' +
    '<text x="' + (W / 2) + '" y="' + (H - 16) + '" text-anchor="middle" font-size="13" fill="#555">效应量（β 或 log OR）</text>' +
    '<text x="18" y="' + (H / 2) + '" text-anchor="middle" font-size="13" fill="#555" transform="rotate(-90 18 ' + (H / 2) + ')">−log10(p)</text>' +
    dots + "</svg>";
}

function scatterGroup(rows) {
  const pts = rows.filter((r) => r.mo === "M1" && r.b !== null && r.pv !== null && r.pv > 0);
  if (!pts.length) return '<div class="empty">没有可绘制的 M1 结果</div>';
  const groups = [...new Set(pts.map((r) => labelOf("e", r.e).group_zh || "未分类"))].sort((a, b) => a.localeCompare(b, "zh"));
  const idx = new Map(groups.map((g, i) => [g, i]));
  const ys = pts.map((r) => Math.min(30, -Math.log10(r.pv)));
  const ymax = Math.max(2, ...ys);
  const W = 940, H = 440, pad = 60, gw = (W - 2 * pad) / Math.max(1, groups.length);
  const sy = (y) => H - pad - (y / ymax) * (H - 2 * pad);
  const colors = ["#1f77b4", "#d62728", "#2ca02c", "#9467bd", "#ff7f0e", "#17becf", "#8c564b", "#7f7f7f", "#bcbd22"];
  const dots = pts.slice(0, 5000).map((r, i) => {
    const g = labelOf("e", r.e).group_zh || "未分类";
    const cx = pad + idx.get(g) * gw + gw / 2 + (((i * 37) % 100) / 100 - 0.5) * gw * 0.5;
    const y = Math.min(30, -Math.log10(r.pv));
    const sig = r.q !== null && r.q < 0.05;
    return '<circle cx="' + cx.toFixed(1) + '" cy="' + sy(y).toFixed(1) + '" r="' + (sig ? 3.2 : 2.0) + '" fill="' + colors[idx.get(g) % colors.length] + '" opacity="' + (sig ? 0.85 : 0.3) + '"><title>' + esc(labelOf("e", r.e).label) + " · " + esc(g) + " · " + esc(effectText(r)) + " · p=" + fmtP(r.pv) + "</title></circle>";
  }).join("");
  const labels = groups.map((g, i) => '<text x="' + (pad + i * gw + gw / 2) + '" y="' + (H - pad + 16) + '" text-anchor="end" font-size="11" fill="#555" transform="rotate(-35 ' + (pad + i * gw + gw / 2) + " " + (H - pad + 16) + ')">' + esc(g) + "</text>").join("");
  return '<svg class="scatter" viewBox="0 0 ' + W + " " + H + '">' +
    '<line x1="' + pad + '" y1="' + (H - pad) + '" x2="' + (W - pad) + '" y2="' + (H - pad) + '" stroke="#999"/>' +
    '<line x1="' + pad + '" y1="' + pad + '" x2="' + pad + '" y2="' + (H - pad) + '" stroke="#999"/>' +
    '<text x="' + (W / 2) + '" y="' + (H - 8) + '" text-anchor="middle" font-size="12" fill="#555">暴露组</text>' +
    '<text x="16" y="' + (H / 2) + '" text-anchor="middle" font-size="12" fill="#555" transform="rotate(-90 16 ' + (H / 2) + ')">−log10(p)</text>' +
    dots + labels + "</svg>";
}

function histPanel(rows) {
  const vals = rows.filter((r) => r.mo === "M1" && r.b !== null).map((r) => r.b);
  if (!vals.length) return '<div class="empty">没有可绘制的 M1 结果</div>';
  const min = Math.min(...vals), max = Math.max(...vals), bins = 50;
  const width = (max - min) / bins || 1;
  const counts = new Array(bins).fill(0);
  vals.forEach((v) => { const i = Math.min(bins - 1, Math.floor((v - min) / width)); counts[i]++; });
  const maxC = Math.max(...counts);
  const W = 900, H = 380, pad = 50;
  const bw = (W - 2 * pad) / bins;
  const bars = counts.map((c, i) => '<rect x="' + (pad + i * bw).toFixed(1) + '" y="' + (H - pad - (c / maxC) * (H - 2 * pad)).toFixed(1) + '" width="' + (bw - 1).toFixed(1) + '" height="' + ((c / maxC) * (H - 2 * pad)).toFixed(1) + '" fill="#1f5c8b" opacity="0.75"><title>' + (min + i * width).toFixed(2) + " ~ " + (min + (i + 1) * width).toFixed(2) + "：" + c + " 行</title></rect>").join("");
  return '<svg class="scatter" viewBox="0 0 ' + W + " " + H + '">' +
    '<line x1="' + pad + '" y1="' + (H - pad) + '" x2="' + (W - pad) + '" y2="' + (H - pad) + '" stroke="#999"/>' +
    '<text x="' + (W / 2) + '" y="' + (H - 10) + '" text-anchor="middle" font-size="12" fill="#555">效应量（β 或 log OR）</text>' +
    bars + "</svg>";
}

function r2Panel(rows, kind) {
  const other = kind === "e" ? "p" : "e";
  const pts = rows.filter((r) => r.mo === "M1" && r.r2 !== null && r.r2 !== undefined && r.pv !== null && r.pv > 0);
  if (!pts.length) {
    return '<div class="empty">暂无 R² 数值</div>';
  }
  const vals = pts.map((r) => r.r2).sort((a, b) => a - b);
  const med = vals.length ? vals[Math.floor(vals.length / 2)] : null;
  const top = [...pts].sort((a, b) => (b.r2 || 0) - (a.r2 || 0)).slice(0, 40);
  return '<div class="chips"><span class="chip">M1 结果 ' + nf.format(pts.length) + ' 行</span><span class="chip">中位 R² ' + (med === null ? "—" : fmtNum(med, 4)) + "</span></div>" +
    "<table>" + tableHead([{ t: kindName(other) }, { t: "R²", num: true }, { t: "调整 R²", num: true }, { t: "−log10(P)", num: true }, { t: "q", num: true }, { t: "n", num: true }]) +
    "<tbody>" + top.map((r) => {
      const neglog = r.pv > 0 ? (-Math.log10(r.pv)).toFixed(1) : "—";
      return "<tr><td>" + esc(labelOf(other, r[other]).label) + "</td>" +
        '<td class="num">' + fmtNum(r.r2, 4) + '</td><td class="num">' + fmtNum(r.r2a, 4) + '</td>' +
        '<td class="num">' + neglog + '</td><td class="num">' + (r.q === null ? "—" : fmtP(r.q)) + '</td>' +
        '<td class="num">' + (r.n === null ? "—" : nf.format(r.n)) + "</td></tr>";
    }).join("") + "</tbody></table>";
}

const MODULE_COLORS = { interview: "#2ca02c", blood: "#9467bd", anthropometry: "#ff7f0e", covid: "#17becf", hcap_cognition: "#8c564b" };
const GROUP_COLORS = ["#2ca02c", "#9467bd", "#ff7f0e", "#17becf", "#8c564b", "#bcbd22", "#e377c2", "#7f7f7f", "#1f9e89"];

function globePanel(rows, kind) {
  const other = kind === "e" ? "p" : "e";
  const by = new Map();
  for (const r of rows) {
    if (r.mo !== "M1" || r.b === null || r.pv === null || r.pv <= 0) continue;
    const id = r[other];
    const score = Math.min(30, -Math.log10(r.pv));
    if (!by.has(id)) by.set(id, { id, score, dir: Math.sign(r.b) || 1, n: 0, group: "" });
    const cur = by.get(id);
    if (score > cur.score) { cur.score = score; cur.dir = Math.sign(r.b) || 1; }
    cur.n += 1;
  }
  const nodes = [...by.values()].sort((a, b) => b.score - a.score).slice(0, 36);
  if (!nodes.length) return '<div class="empty">没有可绘制的关联</div>';
  for (const n of nodes) {
    const meta = labelOf(other, n.id);
    n.label = meta.label;
    n.group = kind === "p" ? (meta.group_zh || meta.group || "未分类") : ((meta.modules || [])[0] || "—");
  }
  const W = 900, H = 560, cx = W / 2, cy = H / 2, R = 200;
  const groups = [...new Set(nodes.map((n) => n.group))];
  const colorOf = (n) => (kind === "p" ? GROUP_COLORS[groups.indexOf(n.group) % GROUP_COLORS.length] : (MODULE_COLORS[n.group] || "#777"));
  const edges = nodes.map((n, i) => {
    const a = (i / nodes.length) * Math.PI * 2 - Math.PI / 2;
    n.x = cx + Math.cos(a) * R;
    n.y = cy + Math.sin(a) * R;
    const w = Math.max(0.6, Math.min(4, n.score / 6));
    return '<line x1="' + cx + '" y1="' + cy + '" x2="' + n.x.toFixed(1) + '" y2="' + n.y.toFixed(1) + '" stroke="' + (n.dir > 0 ? "#c0392b" : "#2e6da4") + '" stroke-width="' + w.toFixed(1) + '" opacity="0.55"><title>' + esc(n.label) + " · " + (n.dir > 0 ? "正向" : "负向") + " · −log10(P)=" + n.score.toFixed(1) + "</title></line>";
  }).join("");
  const circles = nodes.map((n) => '<circle cx="' + n.x.toFixed(1) + '" cy="' + n.y.toFixed(1) + '" r="' + (5 + Math.min(7, n.score / 4)).toFixed(1) + '" fill="' + colorOf(n) + '" opacity="0.9"><title>' + esc(n.label) + " · " + esc(n.group) + " · −log10(P)=" + n.score.toFixed(1) + " · " + (n.dir > 0 ? "正向" : "负向") + "</title></circle>").join("");
  const legend = kind === "p"
    ? groups.map((g, i) => '<span class="chip" style="border-left:4px solid ' + GROUP_COLORS[i % GROUP_COLORS.length] + '">' + esc(g) + "</span>").join("")
    : [...new Set(nodes.map((n) => n.group))].map((g) => '<span class="chip" style="border-left:4px solid ' + (MODULE_COLORS[g] || "#777") + '">' + esc(g) + "</span>").join("");
  const centerLabel = labelOf(kind, state.currentId).label;
  const topRows = nodes.slice(0, 10).map((n) => '<tr><td>' + esc(n.label) + "</td><td>" + esc(n.group) + "</td><td>" + (n.dir > 0 ? "正向" : "负向") + '</td><td class="num">' + n.score.toFixed(1) + "</td></tr>").join("");
  return '<p class="muted">Globe：以「' + esc(centerLabel) + '」为中心，连线指向与其关联最强的 ' + nodes.length + " 个配对；节点颜色表示" + (kind === "p" ? "暴露组" : "结局模块") + "，连线红=正向、蓝=负向，线越粗越显著。鼠标悬停可看名称。</p>" +
    '<div class="chips">' + legend + '<span class="chip" style="border-left:4px solid #c0392b">连线：正向</span><span class="chip" style="border-left:4px solid #2e6da4">连线：负向</span></div>' +
    '<svg class="scatter" viewBox="0 0 ' + W + " " + H + '">' + edges + circles +
    '<circle cx="' + cx + '" cy="' + cy + '" r="10" fill="#1a1a1a"/><text x="' + cx + '" y="' + (cy - 16) + '" text-anchor="middle" font-size="12" fill="#1a1a1a">' + esc(centerLabel) + "</text></svg>" +
    "<table>" + tableHead([{ t: "配对" }, { t: kind === "p" ? "暴露组" : "模块" }, { t: "方向" }, { t: "−log10(P)", num: true }]) +
    "<tbody>" + topRows + "</tbody></table>";
}

function sensPanel(rows, kind) {
  const other = kind === "e" ? "p" : "e";
  const m0 = new Map(), m1 = new Map();
  for (const r of rows) {
    if (r.b === null) continue;
    const key = [r[other], r.w, r.m].join("|");
    if (r.mo === "M0") m0.set(key, r);
    else if (r.mo === "M1") m1.set(key, r);
  }
  const pairs = [];
  for (const [key, r1] of m1) if (m0.has(key)) pairs.push({ r0: m0.get(key), r1 });
  if (!pairs.length) return '<div class="empty">没有同时具备 M0 与 M1 的配对</div>';
  pairs.sort((a, b) => Math.abs(b.r1.b - b.r0.b) - Math.abs(a.r1.b - a.r0.b));
  return '<p class="muted">M0（未调整）与 M1（年龄/性别/教育/城乡）在同一配对上的估计对比，列出变化最大的 40 对。</p>' +
    "<table>" + tableHead([{ t: kindName(other) }, { t: "波次" }, { t: "M0" }, { t: "M1" }, { t: "差值", num: true }]) +
    "<tbody>" + pairs.slice(0, 40).map((p) => '<tr><td>' + esc(labelOf(other, p.r1[other]).label) + "</td><td>" + esc(p.r1.w) +
      '</td><td>' + esc(effectText(p.r0)) + '</td><td>' + esc(effectText(p.r1)) + '</td><td class="num">' + fmtNum(p.r1.b - p.r0.b) + "</td></tr>").join("") +
    "</tbody></table>";
}

function renderPanel(rows, kind) {
  const panel = document.getElementById("panel");
  if (!panel) return;
  const view = state.wave === "all" ? rows : rows.filter((r) => r.w === state.wave);
  if (state.tab === "effect") {
    panel.innerHTML = filterBar() + '<div id="tbody"></div>';
    fillFilters(view);
    const draw = () => { document.getElementById("tbody").innerHTML = summaryTable(applyFilters(view), kind); };
    ["fm", "fmo", "fq", "fs"].forEach((x) => (document.getElementById(x).onchange = draw));
    document.getElementById("fn").oninput = draw;
    draw();
  } else if (state.tab === "scatter") {
    panel.innerHTML = scatterEffect(view);
    panel.querySelectorAll(".wavechip").forEach((b) => {
      b.onclick = () => {
        state.wave = b.dataset.wave;
        document.querySelectorAll("#yeartabs .tab").forEach((x) => x.classList.toggle("active", x.dataset.wave === state.wave));
        renderPanel(rows, kind);
      };
    });
  } else if (state.tab === "group") {
    panel.innerHTML = scatterGroup(view);
  } else if (state.tab === "hist") {
    panel.innerHTML = histPanel(view);
  } else if (state.tab === "r2") {
    panel.innerHTML = r2Panel(view, kind);
  } else if (state.tab === "globe") {
    panel.innerHTML = globePanel(view, kind);
  } else {
    panel.innerHTML = sensPanel(view, kind);
  }
}

async function entityPage(kind, id, tab, wave) {
  let rows;
  try { rows = await getRows(kind, id); }
  catch (err) { app.innerHTML = '<div class="empty">未找到该' + kindName(kind) + '。<br><a href="#/' + kind + '">返回列表</a></div>'; return; }
  const meta = labelOf(kind, id);
  state.currentId = id;
  const tabs = tabsFor(kind);
  state.tab = tabs.some((t) => t[0] === tab) ? tab : tabs[0][0];
  const waves = [...new Set(rows.map((r) => r.w))].sort();
  state.wave = wave && waves.includes(wave) ? wave : "all";
  app.innerHTML = `<p class="muted"><a href="#/${kind}">← 按${kindName(kind)}浏览</a></p>
  <div class="entity-head">
    <h1>${esc(meta.label)}</h1>
    <p class="cat">Category: ${esc(kind === "e" ? (meta.group_zh || meta.group || "未分类") : ((meta.modules || []).join(" / ") || "—"))}</p>
    <p class="muted">变量码 ${esc((meta.code || []).slice(0, 3).join(", ") || "—")} · 波次 ${esc((meta.waves || []).join(" / "))} · ${nf.format(rows.length)} 行结果</p>
  </div>
  ${waves.length > 1 ? '<div class="tabs year-tabs" id="yeartabs"><span class="year-label">年份</span><button class="tab ' + (state.wave === "all" ? "active" : "") + '" data-wave="all">总览</button>' + waves.map((w) => '<button class="tab ' + (state.wave === w ? "active" : "") + '" data-wave="' + w + '">' + w + "</button>").join("") + "</div>" : ""}
  <div class="tabs" id="modetabs">${tabs.map((t) => '<button class="tab ' + (state.tab === t[0] ? "active" : "") + '" data-tab="' + t[0] + '">' + t[1] + "</button>").join("")}</div>
  <div id="panel" class="panel"></div>`;
  renderPanel(rows, kind);
  document.querySelectorAll("#yeartabs .tab").forEach((b) => {
    b.onclick = () => { state.wave = b.dataset.wave; document.querySelectorAll("#yeartabs .tab").forEach((x) => x.classList.toggle("active", x === b)); renderPanel(rows, kind); };
  });
  document.querySelectorAll("#modetabs .tab").forEach((b) => {
    b.onclick = () => { state.tab = b.dataset.tab; document.querySelectorAll("#modetabs .tab").forEach((x) => x.classList.toggle("active", x === b)); renderPanel(rows, kind); };
  });
}

/* ---------- 配对页 ---------- */
async function pairPage(e, p) {
  const rows = (await getRows("e", e)).filter((r) => r.p === p);
  const el = labelOf("e", e), pl = labelOf("p", p);
  const waves = new Map();
  for (const r of rows) if (r.mo === "M1" && r.b !== null && !waves.has(r.w)) waves.set(r.w, r);
  const k = waves.size;
  const same = Math.max([...waves.values()].filter((r) => r.b > 0).length, [...waves.values()].filter((r) => r.b < 0).length);
  const hit = [...waves.values()].filter((r) => r.pv !== null && r.pv < 0.05).length;
  app.innerHTML = '<p class="muted"><a href="#/e/' + encodeURIComponent(e) + '">← 返回暴露</a></p>' +
    '<div class="entity-head"><h1>' + esc(el.label) + ' <span class="muted">→</span> ' + esc(pl.label) + "</h1>" +
    '<p class="muted">出现于 ' + k + ' 波 · 方向一致 ' + same + " / " + k + " · nominal p&lt;0.05: " + hit + " 波</p></div>" +
    '<div class="panel" style="border-top:1px solid var(--line);margin-top:6px">' + (rows.length ? summaryTable(rows, "e") : '<div class="empty">这一对在展示层没有可显示结果；可能是未测量、样本不足或不稳定，不代表无关联。</div>') + "</div>";
}

/* ---------- 暴露组 ---------- */
function groupsPage() {
  const gs = Object.entries(state.index.groups || {}).map(([id, v]) => ({ id, ...v })).sort((a, b) => b.n_concepts - a.n_concepts);
  return '<div class="hero"><h1>按暴露组浏览</h1><p class="lead">先选择一个暴露组，再选择组内暴露查看结果。</p></div>' +
    '<div class="select-list">' + gs.map((g) => '<a class="select-item" href="#/group/' + encodeURIComponent(g.id) + '"><span>' + esc(g.group_zh || g.id) + '</span><span class="code">' + g.n_concepts + " 个概念</span></a>").join("") + "</div>";
}
function groupPage(name) {
  const items = Object.entries(state.index.exposures).filter(([, v]) => v.group === name).map(([id, v]) => ({ id, ...v })).sort((a, b) => String(a.label_zh || a.label).localeCompare(String(b.label_zh || b.label), "zh"));
  const label = items.length ? items[0].group_zh || name : name;
  return '<p class="muted"><a href="#/groups">← 按暴露组浏览</a></p>' +
    '<div class="hero" style="padding-top:6px"><h1>' + esc(label) + "</h1><p>" + items.length + " 个暴露概念；选择其中一个查看关联结果。</p></div>" +
    '<div class="select-list">' + items.map((x) => '<a class="select-item" href="#/e/' + encodeURIComponent(x.id) + '"><span>' + esc(x.label_zh || x.label) + '</span><span class="code">' + esc((x.code || []).slice(0, 2).join(", ")) + "</span></a>").join("") + "</div>";
}

/* ---------- 目录（ID / 类别 / 描述） ---------- */
function catalogPage(kind, page) {
  return '<div class="hero"><h1>' + (kind === "e" ? "暴露目录" : "结局目录") + '</h1><p class="lead">按 ID、类别或名称查找；点击行进入结果页。</p></div>' +
    '<div class="search"><input id="catfilter" placeholder="搜索 ID、类别或描述"></div><div id="cattable"></div>';
}
function renderCatalog(kind, page) {
  const list = Object.entries(metaOf(kind)).map(([id, v]) => ({
    id, label: v.label_zh || v.label || id,
    cat: kind === "e" ? (v.group_zh || v.group || "未分类") : ((v.modules || []).join(" / ") || "—"),
    code: (v.code || []).slice(0, 1).join(""),
  })).sort((a, b) => String(a.label).localeCompare(String(b.label), "zh"));
  const q = (document.getElementById("catfilter").value || "").trim().toLowerCase();
  const filtered = list.filter((x) => !q || x.id.toLowerCase().includes(q) || x.label.toLowerCase().includes(q) || x.cat.toLowerCase().includes(q) || x.code.toLowerCase().includes(q));
  const per = 50;
  const maxPage = Math.max(0, Math.ceil(filtered.length / per) - 1);
  const p = Math.min(maxPage, page || 0);
  const slice = filtered.slice(p * per, (p + 1) * per);
  document.getElementById("cattable").innerHTML =
    "<table>" + tableHead([{ t: "描述" }, { t: "ID" }, { t: "类别" }]) +
    "<tbody>" + slice.map((x) => '<tr><td><a href="#/' + kind + "/" + encodeURIComponent(x.id) + '">' + esc(x.label) + "</a></td><td>" + esc(x.code || x.id) + "</td><td>" + esc(x.cat) + "</td></tr>").join("") + "</tbody></table>" +
    '<div class="pager"><button ' + (p === 0 ? "disabled" : "") + ' data-p="' + (p - 1) + '">上一页</button><span class="muted">' + (filtered.length ? p * per + 1 : 0) + "–" + Math.min((p + 1) * per, filtered.length) + " / " + filtered.length + ' 行</span><button ' + ((p + 1) * per >= filtered.length ? "disabled" : "") + ' data-p="' + (p + 1) + '">下一页</button></div>';
  document.querySelectorAll(".pager button").forEach((b) => (b.onclick = () => renderCatalog(kind, Number(b.dataset.p))));
}

/* ---------- 更多资源 ---------- */
function morePage() {
  const MOD_ZH = { interview: "问卷/访谈", blood: "血液", anthropometry: "体测", hcap_cognition: "HCAP 认知", hcap: "HCAP 认知", covid: "COVID-19" };
  const modCount = {};
  for (const v of Object.values(state.index.exposures)) for (const m of v.modules || []) modCount[m] = (modCount[m] || 0) + 1;
  const rows = Object.entries(modCount).sort((a, b) => b[1] - a[1]);
  return '<div class="hero"><h1>更多 CHARLS 资源</h1><p class="lead">本页汇总与 CHARLS 暴露组-表型组图谱相关的站点、数据与方法入口。</p></div>' +
    '<div class="cards3">' +
    '<a class="entry" href="https://charls.pku.edu.cn/" target="_blank" rel="noopener"><b>CHARLS 官网</b><span>中国健康与养老追踪调查官方数据、问卷、Codebook 与使用协议。</span></a>' +
    '<a class="entry" href="https://github.com/calebchu40-gif/charls-exwas-atlas" target="_blank" rel="noopener"><b>GitHub 仓库</b><span>站点源码、分析代码、方法文档与发布流程。</span></a>' +
    "</div>" +
    '<div class="card"><h2>数据覆盖</h2><p class="muted">本图谱覆盖 CHARLS 2011 / 2013 / 2015 / 2018 / 2020 五个波次，按五个结局模块组织：问卷/访谈、血液、体测、HCAP 认知、COVID-19。同一暴露概念可能同时属于多个模块，因此下表是“概念-模块归属数”；去重后共 781 个暴露概念。</p>' +
    "<table>" + tableHead([{ t: "模块" }, { t: "概念-模块归属数", num: true }]) + "<tbody>" +
    rows.map(([m, n]) => "<tr><td>" + esc(MOD_ZH[m] || m) + '</td><td class="num">' + nf.format(n) + "</td></tr>").join("") +
    '<tr><td><b>去重后</b></td><td class="num"><b>' + nf.format(Object.keys(state.index.exposures).length) + "</b></td></tr>" +
    "</tbody></table>" +
    '<p class="muted">结局覆盖 180 个概念，来自同一组五个模块。</p></div>';
}

/* ---------- 方法 ---------- */
function methodsPage() {
  return '<div class="hero"><h1>方法与数据</h1></div><div class="card"><dl class="kv">' +
    "<dt>数据</dt><dd>CHARLS 2011 / 2013 / 2015 / 2018 / 2020 五波；只发布聚合结果，不含个体记录。</dd>" +
    "<dt>设计</dt><dd>逐波、逐模块的横断面 survey-weighted ExWAS；不做跨波合并（pooled）。</dd>" +
    "<dt>模型</dt><dd>M0：仅截距；M1：年龄 + 年龄² + 性别 + 教育 + 城乡/地区；M2 未运行。</dd>" +
    "<dt>权重</dt><dd>按结局模块选择（interview / blood / anthropometry / covid）；配对继承结局模块权重；not_measured 即阻断。</dd>" +
    "<dt>多重检验</dt><dd>每个 wave×module×model family 内 BY + Bonferroni；q 是 family 内校正，不是全局 FDR。</dd>" +
    '<dt>序数分数</dt><dd>ADL、IADL、情绪、自评健康等 1–k 有序量表按序数分数（线性模型）估计，标记为 <span class="tag ord">序数</span>。</dd>' +
    "<dt>展示门槛</dt><dd>n ≥ 100、design df &gt; 5、PSU ≥ 30、稳定性检查通过；未通过的行不展示。</dd></dl></div>";
}

/* ---------- 路由 ---------- */
async function route() {
  await loadIndex();
  document.getElementById("release").textContent = state.index.release_id + " · " + nf.format(state.index.n_rows) + " 行";
  const hash = location.hash.replace(/^#/, "") || "/";
  const hashParts = hash.split("?");
  const query = new URLSearchParams(hashParts[1] || "");
  const parts = hashParts[0].split("/").filter(Boolean);
  const navMap = { p: "phenotype", e: "exposure", groups: "groups", group: "groups", catalog: "catalog", methods: "about", more: "more" };
  setNav(navMap[parts[0]] || "about");
  try {
    if (parts.length === 0) {
      app.innerHTML = aboutPage();
    } else if (parts[0] === "p" && parts.length === 1) {
      app.innerHTML = selectorPage("p"); fillSelector("p", "");
      document.getElementById("selfilter").oninput = (e) => fillSelector("p", e.target.value.trim().toLowerCase());
    } else if (parts[0] === "e" && parts.length === 1) {
      app.innerHTML = selectorPage("e"); fillSelector("e", "");
      document.getElementById("selfilter").oninput = (e) => fillSelector("e", e.target.value.trim().toLowerCase());
    } else if ((parts[0] === "p" || parts[0] === "e") && parts.length >= 2) {
      await entityPage(parts[0], decodeURIComponent(parts[1]), query.get("tab"), query.get("wave"));
    } else if (parts[0] === "pair") {
      await pairPage(decodeURIComponent(parts[1] || ""), decodeURIComponent(parts[2] || ""));
    } else if (parts[0] === "groups") {
      app.innerHTML = groupsPage();
    } else if (parts[0] === "group") {
      app.innerHTML = groupPage(decodeURIComponent(parts[1] || ""));
    } else if (parts[0] === "catalog") {
      app.innerHTML = catalogPage(parts[1] === "p" ? "p" : "e", 0);
      const kind = parts[1] === "p" ? "p" : "e";
      document.getElementById("catfilter").oninput = () => renderCatalog(kind, 0);
      renderCatalog(kind, 0);
    } else if (parts[0] === "methods") {
      app.innerHTML = methodsPage();
    } else if (parts[0] === "more") {
      app.innerHTML = morePage();
    } else {
      app.innerHTML = '<div class="empty">页面不存在，<a href="#/">回到首页</a></div>';
    }
  } catch (err) {
    app.innerHTML = '<div class="empty">加载失败：' + esc(err.message) + '<br><a href="#/">回到首页</a></div>';
    console.error(err);
  }
}

window.addEventListener("hashchange", route);
route();
