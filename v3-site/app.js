/* CHARLS ExWAS Atlas v3 — NHANES-style browse-by-concept atlas */
"use strict";

const state = { index: null, cache: new Map(), tab: "effect" };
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
const labelOf = (kind, id) => {
  const meta = metaOf(kind)[id] || { label: id, code: [] };
  return { ...meta, label: meta.label_zh || meta.label || id };
};
const kindName = (kind) => (kind === "e" ? "暴露" : "结局");

function setNav(id) {
  document.querySelectorAll(".nav a").forEach((a) => a.classList.toggle("active", a.dataset.nav === id));
}

function tableHead(cols) {
  return "<thead><tr>" + cols.map((c) => '<th class="' + (c.num ? "num" : "") + '">' + c.t + "</th>").join("") + "</tr></thead>";
}

/* ---------- 关于 ---------- */
function aboutPage() {
  const i = state.index;
  return `
  <section class="hero">
    <h1>CHARLS 暴露组-表型组图谱</h1>
    <p>中国健康与养老追踪调查（CHARLS）2011–2020 五波的横断面暴露组-表型组关联图谱。按暴露或按结局浏览关联结果：显著与不显著都列出，仅供检索参考，不作因果结论。</p>
  </section>
  <div class="stats">
    <div class="stat"><b>${nf.format(i.n_rows)}</b><span>公开层结果行</span></div>
    <div class="stat"><b>${nf.format(i.n_exposures)}</b><span>暴露概念</span></div>
    <div class="stat"><b>${nf.format(i.n_phenotypes)}</b><span>结局概念</span></div>
    <div class="stat"><b>${nf.format(Object.keys(i.groups || {}).length)}</b><span>暴露组</span></div>
  </div>
  <div class="cards3">
    <a class="entry" href="#/p"><b>按结局浏览</b><span>选择一个健康结局，查看与它关联的全部暴露。</span></a>
    <a class="entry" href="#/e"><b>按暴露浏览</b><span>选择一个环境或行为暴露，查看它关联的全部结局。</span></a>
    <a class="entry" href="#/groups"><b>按暴露组浏览</b><span>按环境/行为领域分组进入，再选择具体暴露。</span></a>
  </div>
  <div class="card">
    <h2>数据与方法</h2>
    <p class="muted">逐波、逐模块的横断面 survey-weighted ExWAS；统一 M1（年龄、年龄²、性别、教育、城乡/地区）；按结局模块选择权重；family 内 BY + Bonferroni。ADL/IADL、情绪、自评健康等有序量表按序数分数估计。跨波不合并。</p>
    <p><a href="#/methods">查看完整方法与限制 →</a></p>
  </div>`;
}

/* ---------- 选择页 ---------- */
function selectorPage(kind) {
  return `<div class="hero"><h1>按${kindName(kind)}浏览</h1><p>先选择一个${kindName(kind)}，再查看它的关联结果；未选择时不显示任何关联结果。</p></div>
  <div class="search"><input id="sel" placeholder="搜索${kindName(kind)}名称或变量码"></div>
  <div id="sellist" class="select-list"></div>`;
}

function renderSelector(kind) {
  const q = (document.getElementById("sel").value || "").trim().toLowerCase();
  const list = Object.entries(metaOf(kind)).map(([id, v]) => ({ id, ...v, label: v.label_zh || v.label || id }))
    .filter((x) => !q || x.label.toLowerCase().includes(q) || x.id.toLowerCase().includes(q) || (x.code || []).join(" ").toLowerCase().includes(q))
    .sort((a, b) => String(a.label).localeCompare(String(b.label), "zh"));
  document.getElementById("sellist").innerHTML = list.length
    ? list.map((x) => '<a class="select-item" href="#/' + kind + "/" + encodeURIComponent(x.id) + '"><span>' + esc(x.label) + '</span><span class="code">' + esc((x.code || []).slice(0, 2).join(", ")) + "</span></a>").join("")
    : '<div class="empty">没有匹配的' + kindName(kind) + "</div>";
}

/* ---------- 实体页（选择后才显示结果） ---------- */
function entityTabs() {
  return `<div class="tabs">
    <button class="tab ${state.tab === "effect" ? "active" : ""}" data-tab="effect">效应量</button>
    <button class="tab ${state.tab === "scatter" ? "active" : ""}" data-tab="scatter">−log(P) vs 效应量</button>
    <button class="tab ${state.tab === "cross" ? "active" : ""}" data-tab="cross">跨波一致性</button>
    <button class="tab ${state.tab === "sens" ? "active" : ""}" data-tab="sens">调整敏感性</button>
  </div><div id="panel" class="panel"></div>`;
}

function filterBar() {
  return `<div class="controls">
    <label>波次<select id="fw"><option value="">全部</option></select></label>
    <label>模块<select id="fm"><option value="">全部</option></select></label>
    <label>模型<select id="fmo"><option value="">全部</option><option value="M1" selected>M1</option><option value="M0">M0</option></select></label>
    <label>q 阈值<select id="fq"><option value="">全部</option><option value="0.05">q&lt;0.05</option><option value="0.01">q&lt;0.01</option></select></label>
    <label>最小 n<input id="fn" type="number" min="0" step="50" placeholder="0"></label>
    <label>按<select id="fs"><option value="q">q 升序</option><option value="p">p 升序</option><option value="n">n 降序</option></select></label>
  </div>`;
}

function fillFilters(rows) {
  const add = (id, vals) => {
    const sel = document.getElementById(id);
    if (!sel) return;
    vals.forEach((v) => { const o = document.createElement("option"); o.textContent = v; o.value = v; sel.appendChild(o); });
  };
  add("fw", [...new Set(rows.map((r) => r.w))].sort());
  add("fm", [...new Set(rows.map((r) => r.m))].sort());
}

function applyFilters(rows) {
  const w = document.getElementById("fw").value;
  const m = document.getElementById("fm").value;
  const mo = document.getElementById("fmo").value;
  const qmax = Number(document.getElementById("fq").value || Infinity);
  const nmin = Number(document.getElementById("fn").value || 0);
  const sort = document.getElementById("fs").value;
  const out = rows.filter((r) => (!w || r.w === w) && (!m || r.m === m) && (!mo || r.mo === mo) && (r.n || 0) >= nmin && (qmax === Infinity || (r.q !== null && r.q < qmax)));
  if (sort === "q") out.sort((a, b) => (a.q === null ? 2 : a.q) - (b.q === null ? 2 : b.q));
  if (sort === "p") out.sort((a, b) => (a.pv === null ? 1 : a.pv) - (b.pv === null ? 1 : b.pv));
  if (sort === "n") out.sort((a, b) => (b.n || 0) - (a.n || 0));
  return out;
}

function rowsTable(rows, kind) {
  const other = kind === "e" ? "p" : "e";
  const head = tableHead([
    { t: kindName(other) }, { t: "波次" }, { t: "模块" }, { t: "模型" }, { t: "效应" },
    { t: "95% CI" }, { t: "p", num: true }, { t: "q (BY)", num: true }, { t: "n", num: true }, { t: "标记" },
  ]);
  const body = rows.slice(0, 500).map((r) => {
    const oid = r[other];
    const lab = labelOf(other, oid);
    const href = "#/pair/" + encodeURIComponent(r.e) + "/" + encodeURIComponent(r.p);
    const qtag = r.q !== null && r.q < 0.05 ? '<span class="tag q">q&lt;0.05</span>' : "";
    const ord = r.pf === "ordinal_score" ? '<span class="tag ord">序数分数</span>' : "";
    return "<tr>" +
      '<td><a href="' + href + '">' + esc(lab.label) + "</a></td>" +
      "<td>" + esc(r.w) + "</td><td>" + esc(r.m) + "</td><td>" + esc(r.mo) + "</td>" +
      "<td>" + esc(effectText(r)) + "</td>" +
      '<td class="muted">' + fmtNum(r.lo) + " – " + fmtNum(r.hi) + "</td>" +
      '<td class="num">' + fmtP(r.pv) + "</td>" +
      '<td class="num">' + (r.q === null ? "—" : fmtP(r.q)) + "</td>" +
      '<td class="num">' + (r.n === null ? "—" : nf.format(r.n)) + "</td>" +
      "<td>" + qtag + " " + ord + "</td></tr>";
  }).join("");
  return "<table>" + head + "<tbody>" + body + "</tbody></table>" + (rows.length > 500 ? '<p class="muted">只显示前 500 行，请用筛选缩小范围。</p>' : "");
}

const WAVE_COLORS = { 2011: "#1f77b4", 2013: "#d62728", 2015: "#2ca02c", 2018: "#9467bd", 2020: "#ff7f0e" };

function scatterPanel(rows) {
  const pts = rows.filter((r) => r.mo === "M1" && r.b !== null && r.pv !== null && r.pv > 0);
  if (!pts.length) return '<div class="empty">没有可绘制的 M1 结果</div>';
  const xs = pts.map((r) => r.b);
  const ys = pts.map((r) => Math.min(30, -Math.log10(r.pv)));
  const xmin = Math.min(...xs), xmax = Math.max(...xs), ymax = Math.max(2, ...ys);
  const W = 900, H = 420, pad = 56;
  const sx = (x) => pad + ((x - xmin) / (xmax - xmin || 1)) * (W - 2 * pad);
  const sy = (y) => H - pad - (y / ymax) * (H - 2 * pad);
  const dots = pts.slice(0, 5000).map((r) => {
    const y = Math.min(30, -Math.log10(r.pv));
    const sig = r.q !== null && r.q < 0.05;
    return '<circle cx="' + sx(r.b).toFixed(1) + '" cy="' + sy(y).toFixed(1) + '" r="' + (sig ? 3.2 : 2.2) + '" fill="' + (WAVE_COLORS[r.w] || "#888") + '" opacity="' + (sig ? 0.9 : 0.45) + '"><title>' + esc(labelOf("e", r.e).label) + " / " + esc(labelOf("p", r.p).label) + " · " + r.w + " · " + esc(effectText(r)) + " · p=" + fmtP(r.pv) + "</title></circle>";
  }).join("");
  const legend = Object.entries(WAVE_COLORS).map(([w, c]) => '<span class="chip" style="border-left:4px solid ' + c + '">' + w + "</span>").join("");
  return '<div class="chips">' + legend + '<span class="chip">共 ' + nf.format(pts.length) + " 个 M1 结果</span></div>" +
    '<svg class="scatter" viewBox="0 0 ' + W + " " + H + '" preserveAspectRatio="xMidYMid meet">' +
    '<line x1="' + pad + '" y1="' + (H - pad) + '" x2="' + (W - pad) + '" y2="' + (H - pad) + '" stroke="#999"/>' +
    '<line x1="' + pad + '" y1="' + pad + '" x2="' + pad + '" y2="' + (H - pad) + '" stroke="#999"/>' +
    '<text x="' + (W / 2) + '" y="' + (H - 14) + '" text-anchor="middle" font-size="13" fill="#555">效应量（β 或 log OR）</text>' +
    '<text x="16" y="' + (H / 2) + '" text-anchor="middle" font-size="13" fill="#555" transform="rotate(-90 16 ' + (H / 2) + ')">−log10(p)</text>' +
    dots + "</svg>" +
    '<p class="muted">点为每个波次×模块的 M1 关联；实心表示 q&lt;0.05。悬停可看具体暴露/结局。</p>';
}

function crossPanel(rows, kind) {
  const other = kind === "e" ? "p" : "e";
  const by = new Map();
  for (const r of rows) {
    if (r.mo !== "M1" || r.b === null) continue;
    const id = r[other];
    if (!by.has(id)) by.set(id, []);
    by.get(id).push(r);
  }
  const out = [];
  for (const [pid, arr] of by) {
    const waves = new Map();
    for (const r of arr) if (!waves.has(r.w)) waves.set(r.w, r);
    const k = waves.size;
    if (k < 2) continue;
    const pos = [...waves.values()].filter((r) => r.b > 0).length;
    const hits = [...waves.values()].filter((r) => r.pv !== null && r.pv < 0.05).length;
    const minq = Math.min(...arr.map((r) => (r.q === null ? 1 : r.q)));
    out.push({ pid, k, pos, neg: k - pos, hits, minq });
  }
  out.sort((a, b) => b.k - a.k || a.minq - b.minq);
  if (!out.length) return '<div class="empty">该' + kindName(kind) + "没有跨 ≥2 波的配对</div>";
  return "<p class=\"muted\">出现于 ≥2 波的配对：" + out.length + " 个。方向一致与 nominal 命中都是描述性统计，不是复现率。</p>" +
    "<table>" + tableHead([{ t: kindName(other) }, { t: "波数", num: true }, { t: "同向", num: true }, { t: "反向", num: true }, { t: "≥2 波 p<0.05", num: true }, { t: "最小 q", num: true }]) +
    "<tbody>" + out.map((x) => {
      const href = kind === "e" ? "#/pair/" + encodeURIComponent(state.currentId) + "/" + encodeURIComponent(x.pid) : "#/pair/" + encodeURIComponent(x.pid) + "/" + encodeURIComponent(state.currentId);
      return '<tr><td><a href="' + href + '">' + esc(labelOf(other, x.pid).label) + "</a></td>" +
        '<td class="num">' + x.k + '</td><td class="num">' + Math.max(x.pos, x.neg) + '</td><td class="num">' + Math.min(x.pos, x.neg) + '</td>' +
        '<td class="num">' + x.hits + '</td><td class="num">' + (x.minq >= 1 ? "—" : fmtP(x.minq)) + "</td></tr>";
    }).join("") + "</tbody></table>";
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
  return '<p class="muted">M0（未调整）与 M1（年龄/性别/教育/城乡）在同一配对上的估计对比，用于观察调整带来的变化。下方列出变化最大的 40 对。</p>' +
    "<table>" + tableHead([{ t: kindName(other) }, { t: "波次" }, { t: "M0" }, { t: "M1" }, { t: "差值", num: true }]) +
    "<tbody>" + pairs.slice(0, 40).map((p) => '<tr><td>' + esc(labelOf(other, p.r1[other]).label) + "</td><td>" + esc(p.r1.w) +
      '</td><td>' + esc(effectText(p.r0)) + '</td><td>' + esc(effectText(p.r1)) + '</td><td class="num">' + fmtNum(p.r1.b - p.r0.b) + "</td></tr>").join("") +
    "</tbody></table>";
}

function renderPanel(rows, kind) {
  const panel = document.getElementById("panel");
  if (!panel) return;
  if (state.tab === "effect") {
    panel.innerHTML = filterBar() + '<div id="tbody"></div>';
    fillFilters(rows);
    const draw = () => { document.getElementById("tbody").innerHTML = rowsTable(applyFilters(rows), kind); };
    ["fw", "fm", "fmo", "fq", "fs"].forEach((x) => (document.getElementById(x).onchange = draw));
    document.getElementById("fn").oninput = draw;
    draw();
  } else if (state.tab === "scatter") {
    panel.innerHTML = scatterPanel(rows);
  } else if (state.tab === "cross") {
    panel.innerHTML = crossPanel(rows, kind);
  } else {
    panel.innerHTML = sensPanel(rows, kind);
  }
}

async function entityPage(kind, id, tab) {
  let rows;
  try { rows = await getRows(kind, id); }
  catch (err) {
    app.innerHTML = '<div class="empty">未找到该' + kindName(kind) + '，或数据未发布。<br><a href="#/' + kind + '">返回列表</a></div>';
    return;
  }
  const meta = labelOf(kind, id);
  state.currentId = id;
  state.tab = ["effect", "scatter", "cross", "sens"].includes(tab) ? tab : "effect";
  app.innerHTML = `<p class="muted"><a href="#/${kind}">← 返回${kindName(kind)}列表</a> · ${kindName(kind)}</p>
  <div class="hero" style="padding-top:8px"><h1>${esc(meta.label)}</h1>
  <div class="chips">
    <span class="chip">变量码 ${esc((meta.code || []).slice(0, 3).join(", ") || "—")}</span>
    <span class="chip">模块 ${esc((meta.modules || []).join(" / ") || "—")}</span>
    ${meta.group ? '<span class="chip">' + esc(meta.group_zh || meta.group) + "</span>" : ""}
    <span class="chip">波次 ${esc((meta.waves || []).join(" / "))}</span>
    <span class="chip">${nf.format(rows.length)} 行结果</span>
  </div></div>
  ${entityTabs()}`;
  renderPanel(rows, kind);
  document.querySelectorAll(".tab").forEach((b) => {
    b.onclick = () => { state.tab = b.dataset.tab; document.querySelectorAll(".tab").forEach((x) => x.classList.toggle("active", x === b)); renderPanel(rows, kind); };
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
  app.innerHTML = '<p class="muted"><a href="#/e/' + encodeURIComponent(e) + '">← 返回暴露</a> · 配对</p>' +
    '<div class="hero" style="padding-top:8px"><h1>' + esc(el.label) + ' <span class="muted">→</span> ' + esc(pl.label) + "</h1>" +
    '<div class="chips"><span class="chip">暴露码 ' + esc((el.code || [])[0] || "—") + '</span><span class="chip">结局码 ' + esc((pl.code || [])[0] || "—") +
    '</span><span class="chip">出现于 ' + k + ' 波</span><span class="chip">方向一致 ' + same + " / " + k + '</span><span class="chip">nominal p&lt;0.05: ' + hit + " 波</span></div></div>" +
    '<div class="panel" style="border-top:1px solid var(--line);margin-top:18px">' + (rows.length ? rowsTable(rows, "e") : '<div class="empty">这一对在展示层没有可显示结果；可能是未测量、样本不足或不稳定，不代表无关联。</div>') + "</div>";
}

/* ---------- 暴露组 ---------- */
function groupsPage() {
  const gs = Object.entries(state.index.groups || {}).map(([id, v]) => ({ id, ...v })).sort((a, b) => b.n_concepts - a.n_concepts);
  return '<div class="hero"><h1>按暴露组浏览</h1><p>先选择一个暴露组，再选择组内暴露查看结果。</p></div>' +
    '<div class="select-list">' + gs.map((g) => '<a class="select-item" href="#/group/' + encodeURIComponent(g.id) + '"><span>' + esc(g.group_zh || g.id) + '</span><span class="code">' + g.n_concepts + " 个概念</span></a>").join("") + "</div>";
}

function groupPage(name) {
  const items = Object.entries(state.index.exposures).filter(([, v]) => v.group === name).map(([id, v]) => ({ id, ...v })).sort((a, b) => String(a.label_zh || a.label).localeCompare(String(b.label_zh || b.label), "zh"));
  const label = items.length ? items[0].group_zh || name : name;
  return '<p class="muted"><a href="#/groups">← 返回暴露组</a> · 暴露组</p>' +
    '<div class="hero" style="padding-top:8px"><h1>' + esc(label) + "</h1><p>" + items.length + " 个暴露概念；选择其中一个查看关联结果。</p></div>" +
    '<div class="select-list">' + items.map((x) => '<a class="select-item" href="#/e/' + encodeURIComponent(x.id) + '"><span>' + esc(x.label_zh || x.label) + '</span><span class="code">' + esc((x.code || []).slice(0, 2).join(", ")) + "</span></a>").join("") + "</div>";
}

/* ---------- 目录 ---------- */
function catalogPage(kind) {
  const list = Object.entries(metaOf(kind)).map(([id, v]) => ({ id, ...v, label: v.label_zh || v.label || id })).sort((a, b) => String(a.label).localeCompare(String(b.label), "zh"));
  return '<div class="hero"><h1>' + (kind === "e" ? "E 目录：暴露" : "P 目录：结局") + '</h1><p>变量概念目录（' + list.length + " 个）。选择概念进入其关联结果页。</p></div>" +
    '<div class="select-list">' + list.map((x) => '<a class="select-item" href="#/' + kind + "/" + encodeURIComponent(x.id) + '"><span>' + esc(x.label) + '</span><span class="code">' + esc((x.code || []).slice(0, 2).join(", ")) + "</span></a>").join("") + "</div>";
}

/* ---------- 方法 ---------- */
function methodsPage() {
  return '<div class="hero"><h1>方法与数据</h1></div><div class="card"><dl class="kv">' +
    "<dt>数据</dt><dd>CHARLS 2011 / 2013 / 2015 / 2018 / 2020 五波；只发布聚合结果，不含个体记录。</dd>" +
    "<dt>设计</dt><dd>逐波、逐模块的横断面 survey-weighted ExWAS；不做跨波合并（pooled）。</dd>" +
    "<dt>模型</dt><dd>M0：仅截距；M1：年龄 + 年龄² + 性别 + 教育 + 城乡/地区；M2 未运行。</dd>" +
    "<dt>权重</dt><dd>按结局模块选择（interview / blood / anthropometry / covid）；配对继承结局模块权重；not_measured 即阻断。</dd>" +
    "<dt>多重检验</dt><dd>每个 wave×module×model family 内 BY + Bonferroni；q 是 family 内校正，不是全局 FDR。</dd>" +
    '<dt>序数分数</dt><dd>ADL、IADL、情绪、自评健康等 1–k 有序量表按序数分数（线性模型）估计，标记为 <span class="tag ord">序数分数</span>。</dd>' +
    "<dt>展示门槛</dt><dd>n ≥ 100、design df &gt; 5、PSU ≥ 30、稳定性检查通过；未通过的行不展示。</dd>" +
    "<dt>不能写的</dt><dd>关联不是因果；q 不是全局 FDR；跨波方向一致性不是复现率。</dd></dl></div>";
}

/* ---------- 路由 ---------- */
async function route() {
  await loadIndex();
  document.getElementById("release").textContent = state.index.release_id + " · " + nf.format(state.index.n_rows) + " 行 · 只发布聚合结果";
  const hash = location.hash.replace(/^#/, "") || "/";
  const hashParts = hash.split("?");
  const query = new URLSearchParams(hashParts[1] || "");
  const parts = hashParts[0].split("/").filter(Boolean);
  const navMap = { p: "phenotype", e: "exposure", groups: "groups", group: "groups", catalog: "catalog", methods: "about" };
  setNav(navMap[parts[0]] || "about");
  try {
    if (parts.length === 0) {
      app.innerHTML = aboutPage();
    } else if (parts[0] === "p" && parts.length === 1) {
      app.innerHTML = selectorPage("p");
      document.getElementById("sel").oninput = () => renderSelector("p");
      renderSelector("p");
    } else if (parts[0] === "e" && parts.length === 1) {
      app.innerHTML = selectorPage("e");
      document.getElementById("sel").oninput = () => renderSelector("e");
      renderSelector("e");
    } else if ((parts[0] === "p" || parts[0] === "e") && parts.length >= 2) {
      await entityPage(parts[0], decodeURIComponent(parts[1]), query.get("tab"));
    } else if (parts[0] === "pair") {
      await pairPage(decodeURIComponent(parts[1] || ""), decodeURIComponent(parts[2] || ""));
    } else if (parts[0] === "groups") {
      app.innerHTML = groupsPage();
    } else if (parts[0] === "group") {
      app.innerHTML = groupPage(decodeURIComponent(parts[1] || ""));
    } else if (parts[0] === "catalog") {
      app.innerHTML = catalogPage(parts[1] === "p" ? "p" : "e");
    } else if (parts[0] === "methods") {
      app.innerHTML = methodsPage();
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
