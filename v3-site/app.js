/* CHARLS ExWAS Atlas v3 — vanilla single-page atlas */
"use strict";

const state = { index: null, cache: new Map(), catalogPage: { e: 0, p: 0 } };
const app = document.getElementById("app");
const nf = new Intl.NumberFormat("zh-CN");

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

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

const labelOf = (kind, id) => {
  const meta = state.index[kind === "e" ? "exposures" : "phenotypes"][id] || { label: id, code: [] };
  return { ...meta, label: meta.label_zh || meta.label || id };
};
const fmtNum = (v, d = 3) => (v === null || v === undefined || Number.isNaN(v) ? "—" : Number(v).toFixed(d));
const fmtP = (v) => (v === null || v === undefined || Number.isNaN(v) ? "—" : (v < 1e-4 ? v.toExponential(1) : Number(v).toFixed(4)));
const effectText = (r) => (r.et === "odds_ratio" ? "OR " + fmtNum(r.b) : "β " + fmtNum(r.b));

function pairStats(rows) {
  const byWave = new Map();
  for (const r of rows) {
    if (r.mo !== "M1" || r.b === null || r.b === undefined) continue;
    if (!byWave.has(r.w)) byWave.set(r.w, r);
  }
  let pos = 0, neg = 0, hit = 0;
  for (const r of byWave.values()) {
    if (r.b > 0) pos++;
    else if (r.b < 0) neg++;
    if (r.pv !== null && r.pv < 0.05) hit++;
  }
  const k = byWave.size;
  const same = Math.max(pos, neg), opp = Math.min(pos, neg);
  return { k, pos, neg, same, opp, hit, dir: pos === neg ? "tie" : pos > neg ? "positive" : "negative" };
}

function setNav(id) {
  document.querySelectorAll(".nav a").forEach((a) => a.classList.toggle("active", a.dataset.nav === id));
}

function tableHead(cols) {
  return "<thead><tr>" + cols.map((c) => '<th class="' + (c.num ? "num" : "") + '">' + c.t + "</th>").join("") + "</tr></thead>";
}

function hero() {
  const i = state.index;
  const sig = Object.values(i.exposures).reduce((a, b) => a + (b.n_sig_q05 || 0), 0);
  return `
  <section class="hero">
    <h1>从生活环境，查到健康指标</h1>
    <p>CHARLS 2011–2020 五波横断面暴露组-表型组图谱。选择暴露看全部结局、选择结局看全部暴露、或直接查一对；<b>显著与不显著都列</b>，供检索参考，不作因果结论。</p>
  </section>
  <div class="stats">
    <div class="stat"><b>${nf.format(i.n_rows)}</b><span>展示层结果行</span></div>
    <div class="stat"><b>${nf.format(i.n_exposures)}</b><span>暴露概念</span></div>
    <div class="stat"><b>${nf.format(i.n_phenotypes)}</b><span>结局概念</span></div>
    <div class="stat"><b>${nf.format(sig)}</b><span>M1 q&lt;0.05 行（family BY）</span></div>
  </div>
  <div class="search">
    <input id="q" placeholder="搜索暴露、结局或变量码，例如 炊事燃料 / i022 / 尿酸">
    <button class="chip" id="go">搜索</button>
  </div>
  <div class="two">
    <div class="card"><h2>按暴露查</h2><p class="muted">选一个暴露，查看它在各波、各模块配对到的全部结局。</p><p><a href="#/catalog?type=e">进入暴露目录 →</a></p></div>
    <div class="card"><h2>按结局查</h2><p class="muted">选一个结局，查看对应到的全部暴露。</p><p><a href="#/catalog?type=p">进入结局目录 →</a></p></div>
  </div>
  <div class="card"><h2>显著行最多的暴露（全层）</h2><div id="top"></div></div>`;
}

function renderTop() {
  const list = Object.entries(state.index.exposures)
    .map(([id, v]) => ({ id, ...v }))
    .sort((a, b) => (b.n_sig_q05 || 0) - (a.n_sig_q05 || 0))
    .slice(0, 12);
  const max = Math.max(1, list[0] ? list[0].n_sig_q05 : 1);
  document.getElementById("top").innerHTML = '<ul class="list">' + list
    .map(
      (x) => '<li><a href="#/e/' + encodeURIComponent(x.id) + '">' + esc(x.label) + '</a>' +
      '<span class="muted"><span class="bar" style="display:inline-block;width:120px;vertical-align:middle"><i style="width:' + Math.round(((x.n_sig_q05 || 0) / max) * 100) + '%"></i></span> ' +
      nf.format(x.n_sig_q05 || 0) + " / " + nf.format(x.n_rows) + "</span></li>"
    )
    .join("") + "</ul>";
}

function catalogPage(type) {
  const kind = type === "p" ? "p" : "e";
  const meta = kind === "e" ? state.index.exposures : state.index.phenotypes;
  const n = Object.keys(meta).length;
  return `
  <div class="card">
    <h2>${kind === "e" ? "暴露目录" : "结局目录"}</h2>
    <p class="muted">共 ${nf.format(n)} 个概念。点击进入该概念的全部结果。</p>
    <div class="search"><input id="cq" placeholder="搜索名称或变量码"><button class="chip" id="ctoggle">${kind === "e" ? "切到结局目录" : "切到暴露目录"}</button></div>
    <div id="clist"></div>
  </div>`;
}

function renderCatalog(kind) {
  const meta = kind === "e" ? state.index.exposures : state.index.phenotypes;
  const items = Object.entries(meta).map(([id, v]) => ({ id, ...v }));
  const q = (document.getElementById("cq").value || "").trim().toLowerCase();
  const filtered = items.filter((x) => !q || x.id.toLowerCase().includes(q) || x.label.toLowerCase().includes(q) || (x.code || []).join(" ").toLowerCase().includes(q));
  filtered.sort((a, b) => (b.n_sig_q05 || 0) - (a.n_sig_q05 || 0));
  const pageSize = 100;
  const maxPage = Math.max(0, Math.ceil(filtered.length / pageSize) - 1);
  const page = Math.max(0, Math.min(maxPage, state.catalogPage[kind] || 0));
  state.catalogPage[kind] = page;
  const slice = filtered.slice(page * pageSize, (page + 1) * pageSize);
  document.getElementById("clist").innerHTML =
    "<table>" + tableHead([{ t: "概念" }, { t: "变量码" }, { t: "波次" }, { t: "结果行", num: true }, { t: "q<0.05", num: true }]) +
    "<tbody>" + slice
      .map(
        (x) => '<tr><td><a class="rowlink" href="#/' + kind + "/" + encodeURIComponent(x.id) + '">' + esc(x.label) + "</a></td>" +
        '<td><span class="tag">' + esc((x.code || []).slice(0, 2).join(", ")) + "</span></td>" +
        '<td class="muted">' + esc((x.waves || []).join(" / ")) + "</td>" +
        '<td class="num">' + nf.format(x.n_rows) + "</td><td class=\"num\">" + nf.format(x.n_sig_q05 || 0) + "</td></tr>"
      )
      .join("") + "</tbody></table>" +
    '<div class="pager"><button id="cprev" ' + (page === 0 ? "disabled" : "") + ">上一页</button>" +
    '<span class="muted">第 ' + (page + 1) + " / " + Math.max(1, Math.ceil(filtered.length / pageSize)) + " 页</span>" +
    '<button id="cnext" ' + ((page + 1) * pageSize >= filtered.length ? "disabled" : "") + ">下一页</button></div>";
  const prev = document.getElementById("cprev"), next = document.getElementById("cnext");
  if (prev) prev.onclick = () => { state.catalogPage[kind] = page - 1; renderCatalog(kind); };
  if (next) next.onclick = () => { state.catalogPage[kind] = page + 1; renderCatalog(kind); };
}

function filterBar(rows) {
  const waves = [...new Set(rows.map((r) => r.w))].sort();
  const mods = [...new Set(rows.map((r) => r.m))].sort();
  const models = [...new Set(rows.map((r) => r.mo))].sort();
  return '<div class="controls">' +
    '<label>波次<select id="fw"><option value="">全部</option>' + waves.map((w) => "<option>" + esc(w) + "</option>").join("") + "</select></label>" +
    '<label>模块<select id="fm"><option value="">全部</option>' + mods.map((w) => "<option>" + esc(w) + "</option>").join("") + "</select></label>" +
    '<label>模型<select id="fmo"><option value="">全部</option>' + models.map((w) => "<option>" + esc(w) + "</option>").join("") + "</select></label>" +
    '<label>q 阈值<select id="fq"><option value="">全部</option><option value="0.05">q&lt;0.05</option><option value="0.01">q&lt;0.01</option></select></label>' +
    '<label>最小 n<input id="fn" type="number" min="0" step="50" placeholder="0"></label>' +
    '<label>按<select id="fs"><option value="q">q 升序</option><option value="p">p 升序</option><option value="n">n 降序</option></select></label>' +
    "</div>";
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
    { t: kind === "e" ? "结局" : "暴露" },
    { t: "波次" }, { t: "模块" }, { t: "模型" }, { t: "效应" },
    { t: "95% CI" }, { t: "p", num: true }, { t: "q (BY)", num: true }, { t: "n", num: true }, { t: "标记" },
  ]);
  const body = rows
    .slice(0, 500)
    .map((r) => {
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
    })
    .join("");
  return "<table>" + head + "<tbody>" + body + "</tbody></table>" + (rows.length > 500 ? '<p class="muted">只显示前 500 行，请用筛选缩小范围。</p>' : "");
}

async function conceptPage(kind, id) {
  const meta = labelOf(kind, id);
  const rows = await getRows(kind, id);
  const sig = rows.filter((r) => r.q !== null && r.q < 0.05 && r.mo === "M1").length;
  const partners = new Set(rows.map((r) => (kind === "e" ? r.p : r.e))).size;
  const partnerKey = kind === "e" ? "p" : "e";
  const grouped = new Map();
  for (const r of rows) {
    if (r.mo !== "M1" || r.b === null) continue;
    const pid = r[partnerKey];
    if (!grouped.has(pid)) grouped.set(pid, []);
    grouped.get(pid).push(r);
  }
  let multi = 0, consistent = 0;
  for (const arr of grouped.values()) {
    const s = pairStats(arr);
    if (s.k >= 2) { multi++; if (s.opp === 0) consistent++; }
  }
  app.innerHTML = `
    <div class="card">
      <p class="muted">${kind === "e" ? "暴露" : "结局"} · ${esc((meta.modules || []).join(" / "))}</p>
      <h2>${esc(meta.label)}</h2>
      <div class="chips">
        <span class="chip">变量码 ${esc((meta.code || []).slice(0, 3).join(", ") || "—")}</span>
        <span class="chip">${nf.format(rows.length)} 行结果</span>
        <span class="chip">${nf.format(partners)} 个配对概念</span>
        <span class="chip sig">${nf.format(sig)} 行 q&lt;0.05</span>
        <span class="chip">${nf.format(multi)} 个配对跨 ≥2 波</span>
        <span class="chip">${nf.format(consistent)} 个方向一致</span>
        <span class="chip">波次 ${esc((meta.waves || []).join(" / "))}</span>
        ${meta.group ? '<span class="chip"><a href="#/group/' + encodeURIComponent(meta.group) + '">' + esc(meta.group_zh || meta.group) + "</a></span>" : ""}
      </div>
      ${sig === 0 ? '<p class="muted">该概念在展示层没有 q&lt;0.05 的结果；下表仍列出全部可显示结果。</p>' : ""}
      ${filterBar(rows)}
      <div id="tbody"></div>
    </div>`;
  const draw = () => { document.getElementById("tbody").innerHTML = rowsTable(applyFilters(rows), kind); };
  ["fw", "fm", "fmo", "fq", "fs"].forEach((x) => (document.getElementById(x).onchange = draw));
  document.getElementById("fn").oninput = draw;
  draw();
}

async function pairPage(e, p) {
  const rows = (await getRows("e", e)).filter((r) => r.p === p);
  const el = labelOf("e", e), pl = labelOf("p", p);
  const st = pairStats(rows);
  app.innerHTML = '<div class="card">' +
    '<p class="muted">配对查询</p>' +
    "<h2>" + esc(el.label) + ' <span class="muted">→</span> ' + esc(pl.label) + "</h2>" +
    '<div class="chips">' +
    '<span class="chip">暴露码 ' + esc((el.code || [])[0] || "—") + "</span>" +
    '<span class="chip">结局码 ' + esc((pl.code || [])[0] || "—") + "</span>" +
    '<span class="chip">' + rows.length + " 行结果</span>" +
    '<span class="chip">出现于 ' + st.k + " 波</span>" +
    '<span class="chip">方向一致 ' + st.same + " / " + st.k + "</span>" +
    '<span class="chip">nominal p&lt;0.05: ' + st.hit + " 波</span></div>" +
    (rows.length ? "" : '<div class="empty">这一对在展示层没有共同波次/模块的可显示结果；可能是未测量、样本不足或不稳定，不代表无关联。</div>') +
    '<div id="ptable"></div>' +
    '<p class="muted">注：跨波不合并；每行是一个波次×模块的横断面关联。q 为该 family 内 BY 校正值；方向一致只是描述，不是复现率。</p></div>';
  if (rows.length) document.getElementById("ptable").innerHTML = rowsTable(rows, "e");
}

function groupsPage() {
  const gs = Object.entries(state.index.groups).map(([id, v]) => ({ id, ...v })).sort((a, b) => b.n_rows - a.n_rows);
  app.innerHTML = '<div class="card"><h2>按暴露组</h2><p class="muted">按环境/行为领域分组，共 ' + gs.length + ' 组。选择一组查看该组的暴露概念。</p>' +
    "<table>" + tableHead([{ t: "暴露组" }, { t: "概念数", num: true }, { t: "结果行", num: true }, { t: "q<0.05", num: true }]) +
    "<tbody>" + gs.map((g) => '<tr><td><a class="rowlink" href="#/group/' + encodeURIComponent(g.id) + '">' + esc(g.group_zh || g.id) + '</a> <span class="muted">' + esc(g.id) + "</span></td>" +
      '<td class="num">' + nf.format(g.n_concepts) + '</td><td class="num">' + nf.format(g.n_rows) + '</td><td class="num">' + nf.format(g.n_sig_q05) + "</td></tr>").join("") +
    "</tbody></table></div>";
}

function groupPage(name) {
  const items = Object.entries(state.index.exposures).filter(([, v]) => v.group === name).map(([id, v]) => ({ id, ...v })).sort((a, b) => (b.n_sig_q05 || 0) - (a.n_sig_q05 || 0));
  const label = items.length ? items[0].group_zh || name : name;
  app.innerHTML = '<div class="card"><p class="muted">暴露组</p><h2>' + esc(label) + '</h2><p class="muted">' + items.length + " 个概念。</p>" +
    "<table>" + tableHead([{ t: "概念" }, { t: "变量码" }, { t: "波次" }, { t: "结果行", num: true }, { t: "q<0.05", num: true }]) +
    "<tbody>" + items.map((x) => '<tr><td><a class="rowlink" href="#/e/' + encodeURIComponent(x.id) + '">' + esc(x.label) + "</a></td>" +
      '<td><span class="tag">' + esc((x.code || []).slice(0, 2).join(", ")) + "</span></td>" +
      '<td class="muted">' + esc((x.waves || []).join(" / ")) + "</td>" +
      '<td class="num">' + nf.format(x.n_rows) + '</td><td class="num">' + nf.format(x.n_sig_q05 || 0) + "</td></tr>").join("") +
    "</tbody></table></div>";
}

function browsePage() {
  return `<div class="hero"><h1>浏览</h1><p>从暴露、结局或暴露组任一端进入，查看全部配对结果。</p></div>
  <div class="two">
    <div class="card"><h2>按暴露浏览</h2><p class="muted">选一个暴露，查看它在各波、各模块配对到的全部结局。</p><p><a href="#/catalog?type=e">进入暴露目录 →</a></p></div>
    <div class="card"><h2>按结局浏览</h2><p class="muted">选一个结局，查看对应到的全部暴露。</p><p><a href="#/catalog?type=p">进入结局目录 →</a></p></div>
  </div>
  <div class="card"><h2>按暴露组浏览</h2><p class="muted">按环境/行为领域分组查看，如社会决定因素、社会保障、住房与建成环境等。</p><p><a href="#/groups">进入暴露组 →</a></p></div>`;
}

async function analysisPage() {
  const res = await fetch("analysis.json");
  if (!res.ok) throw new Error("analysis.json " + res.status);
  const a = await res.json();
  const s = a.summary;
  const pct = (v) => (v === null || v === undefined ? "—" : (v * 100).toFixed(1) + "%");
  const topRows = a.top_pairs.slice(0, 40).map((r) => {
    const href = "#/pair/" + encodeURIComponent(r.e) + "/" + encodeURIComponent(r.p);
    return "<tr><td><a href=\"" + href + "\">" + esc(r.e_label) + "</a></td>" +
      "<td><a href=\"" + href + "\">" + esc(r.p_label) + "</a></td>" +
      "<td>" + esc(r.group) + "</td><td>" + esc(r.wave) + "</td>" +
      "<td>" + esc(r.estimate_type === "odds_ratio" ? "OR " + fmtNum(r.estimate) : "β " + fmtNum(r.estimate)) + "</td>" +
      '<td class="num">' + fmtP(r.q) + '</td><td class="num">' + (r.n || "—") + "</td></tr>";
  }).join("");
  const groups = [...new Set(a.heatmap.map((x) => x.group))];
  const modules = [...new Set(a.heatmap.map((x) => x.module))];
  const cell = (g, m) => {
    const hit = a.heatmap.find((x) => x.group === g && x.module === m);
    if (!hit || !hit.total) return '<td class="num muted">—</td>';
    const frac = hit.sig / hit.total;
    const alpha = Math.min(1, frac * 8);
    return '<td class="num" style="background:rgba(31,122,140,' + alpha.toFixed(2) + ');color:' + (alpha > 0.55 ? "#fff" : "inherit") + '">' + hit.sig + "</td>";
  };
  app.innerHTML = `<div class="hero"><h1>分析视图</h1><p>基于展示层的横断面结果：最强关联、暴露组×模块显著数、跨波一致性。</p></div>
  <div class="stats">
    <div class="stat"><b>${nf.format(s.pairs_k_ge_2)}</b><span>跨 ≥2 波的配对</span></div>
    <div class="stat"><b>${pct(s.direction_consistent_fraction)}</b><span>方向一致比例（描述）</span></div>
    <div class="stat"><b>${pct(s.nominal_replication_fraction)}</b><span>≥2 波 nominal p&lt;0.05</span></div>
    <div class="stat"><b>${pct(s.discovery_replication_fraction)}</b><span>发现配对中 ≥2 波命中</span></div>
  </div>
  <div class="card"><h2>最强关联（按 q 排序前 40）</h2>
  <table><thead><tr><th>暴露</th><th>结局</th><th>暴露组</th><th>波次</th><th>效应</th><th class="num">q</th><th class="num">n</th></tr></thead><tbody>${topRows}</tbody></table></div>
  <div class="card"><h2>暴露组 × 结局模块：q&lt;0.05 行数</h2>
  <p class="muted">单元格数字为显著行数；颜色越深表示占该组该模块结果的比例越高。</p>
  <table><thead><tr><th>暴露组</th>${modules.map((m) => "<th class=\"num\">" + esc(m) + "</th>").join("")}</tr></thead><tbody>
  ${groups.map((g) => "<tr><td>" + esc(g) + "</td>" + modules.map((m) => cell(g, m)).join("") + "</tr>").join("")}
  </tbody></table></div>
  <p class="muted">注：方向一致与 nominal 命中都是描述性统计，不是因果或复现率；跨波不合并。</p>`;
}

function methodsPage() {
  return '<div class="card"><h2>方法与数据</h2><dl class="kv">' +
    "<dt>数据</dt><dd>CHARLS 2011 / 2013 / 2015 / 2018 / 2020 五波；只发布聚合结果，不含个体记录。</dd>" +
    "<dt>设计</dt><dd>逐波、逐模块的横断面 survey-weighted ExWAS；不做跨波合并（pooled）。</dd>" +
    "<dt>模型</dt><dd>M0：仅截距；M1：年龄 + 年龄² + 性别 + 教育 + 城乡/地区；M2 未运行。</dd>" +
    "<dt>权重</dt><dd>按结局模块选择（interview / blood / anthropometry / covid）；配对继承结局模块权重；<code>not_measured</code> 即阻断。</dd>" +
    "<dt>多重检验</dt><dd>每个 wave×module×model family 内 BY + Bonferroni；q 是 family 内校正，不是全局 FDR。</dd>" +
    '<dt>序数分数</dt><dd>ADL、IADL、情绪、自评健康等 1–k 有序量表按序数分数（线性模型）估计，标记为 <span class="tag ord">序数分数</span>。</dd>' +
    "<dt>展示门槛</dt><dd>n ≥ 100、design df &gt; 5、PSU ≥ 30、稳定性检查通过；未通过的行不展示。</dd>" +
    "<dt>不能写的</dt><dd>关联不是因果；q 不是全局 FDR；跨波方向一致性不是复现率。</dd></dl></div>";
}

async function route() {
  await loadIndex();
  document.getElementById("release").textContent = state.index.release_id + " · " + nf.format(state.index.n_rows) + " 行 · 只发布聚合结果";
  const hash = location.hash.replace(/^#/, "") || "/";
  const hashParts = hash.split("?");
  const pathPart = hashParts[0];
  const queryPart = hashParts[1] || "";
  const parts = pathPart.split("/").filter(Boolean);
  setNav(parts[0] === "catalog" ? "catalog" : parts[0] === "methods" ? "methods" : parts[0] === "browse" ? "browse" : parts[0] === "analysis" ? "analysis" : parts[0] === "groups" || parts[0] === "group" ? "browse" : "home");
  try {
    if (parts.length === 0) {
      app.innerHTML = hero();
      renderTop();
      const go = document.getElementById("go");
      const q = document.getElementById("q");
      const doSearch = () => {
        const t = q.value.trim().toLowerCase();
        if (!t) return;
        const hit = Object.entries(state.index.exposures).find(([id, v]) => id.toLowerCase().includes(t) || v.label.toLowerCase().includes(t) || (v.code || []).join(" ").toLowerCase().includes(t));
        if (hit) location.hash = "#/e/" + encodeURIComponent(hit[0]);
        else location.hash = "#/catalog?type=e&q=" + encodeURIComponent(q.value.trim());
      };
      go.onclick = doSearch;
      q.onkeydown = (ev) => { if (ev.key === "Enter") doSearch(); };
    } else if (parts[0] === "e" || parts[0] === "p") {
      await conceptPage(parts[0], decodeURIComponent(parts[1] || ""));
    } else if (parts[0] === "pair") {
      await pairPage(decodeURIComponent(parts[1] || ""), decodeURIComponent(parts[2] || ""));
    } else if (parts[0] === "catalog") {
      const params = new URLSearchParams(queryPart);
      const type = params.get("type") || "e";
      app.innerHTML = catalogPage(type);
      const qp = params.get("q");
      if (qp) document.getElementById("cq").value = qp;
      renderCatalog(type);
      document.getElementById("cq").oninput = () => { state.catalogPage[type] = 0; renderCatalog(type); };
      document.getElementById("ctoggle").onclick = () => { location.hash = "#/catalog?type=" + (type === "e" ? "p" : "e"); };
    } else if (parts[0] === "browse") {
      app.innerHTML = browsePage();
    } else if (parts[0] === "analysis") {
      await analysisPage();
    } else if (parts[0] === "methods") {
      app.innerHTML = methodsPage();
    } else if (parts[0] === "groups") {
      groupsPage();
    } else if (parts[0] === "group") {
      groupPage(decodeURIComponent(parts[1] || ""));
    } else {
      app.innerHTML = '<div class="empty">页面不存在，<a href="#/">回到总览</a></div>';
    }
  } catch (err) {
    app.innerHTML = '<div class="empty">加载失败：' + esc(err.message) + '<br><a href="#/">回到总览</a></div>';
    console.error(err);
  }
}

window.addEventListener("hashchange", route);
route();
