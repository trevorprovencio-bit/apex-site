(() => {
const $ = (q, r = document) => r.querySelector(q), $$ = (q, r = document) => [...r.querySelectorAll(q)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = { get(k) { try { return JSON.parse(localStorage.getItem('apex-m1-' + k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem('apex-m1-' + k, JSON.stringify(v)); } catch {} } };
const DASH = '—';
const usd = (n, d = 0) => n == null || !isFinite(n) ? DASH : (n < 0 ? '-' : '') + '$' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const pct = (n, d = 0) => n == null || !isFinite(n) ? DASH : (n * 100).toFixed(d) + '%';
const dec = n => n == null || !isFinite(n) ? DASH : n.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const int = n => n.toLocaleString('en-US');
const day = d => d ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : DASH;
const plural = (n, w) => `${int(n)} ${w}${n === 1 ? '' : 's'}`;
const badge = k => ({ ok: '<span class="apx-badge apx-badge--ok">On target</span>', watch: '<span class="apx-badge apx-badge--watch">Watch</span>', fix: '<span class="apx-badge apx-badge--fix">Off target</span>', na: '<span class="apx-badge apx-badge--neutral">No data</span>' }[k]);
// At or above target is on target; within `near` below is Watch; lower is Off target.
const grade = (v, t, near) => v == null || !t ? 'na' : v >= t - 1e-9 ? 'ok' : v >= t - near ? 'watch' : 'fix';

const DEF = { gp: 60, parts: 50, labor: 60, posted: null };
let targets = { ...DEF, ...(store.get('targets') || {}) };
let P = null, pq = '', pst = 'all', psort = { k: 'gap', dir: -1 }, pshow = 50; // P is the parts list, S the invoice file
let S = null, tab = 'overview', metric = 'sales', period = 'all', q = '', sort = { k: 'date', dir: -1 }, show = 100, st = 'all', who = 'advisor';
const TABS = { overview: 'Overview', leaks: 'Leaks', parts: 'Parts', invoices: 'Invoices', people: 'People', file: 'File check' };
const ICON = { parts: '<path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>', overview: '<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>', leaks: '<path d="m22 17-8.5-8.5-5 5L2 7"/><path d="M16 17h6v-6"/>', invoices: '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8"/><path d="M12 17.5v-11"/>', people: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>', file: '<path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/>' };
const svg = p => `<svg class="apx-icon" viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;

function say(msg) { const e = $('#err'); e.hidden = !msg; $('#errtext').textContent = msg || ''; if (msg) e.scrollIntoView({ block: 'nearest' }); }
async function open(file, want) {
  say('');
  if (file.size > 60 * 1024 * 1024) return say('That file is over 60 MB. Run the report for a shorter date range.');
  let text; try { text = M1.decode(await file.arrayBuffer()); } catch (e) {
    return say(e.message === 'EXCEL' ? 'That is an Excel file. Open it in Excel, choose File, Save As, CSV, then drop the CSV here.' : e.message === 'PDF' ? 'That is a PDF. Export the report as a spreadsheet, save it as CSV, then drop it here.' : 'The file could not be read. Save it as CSV again and retry.');
  }
  load(text, file.name, want);
}
const saved = k => (store.get('maps') || {})[k], money = m => M1.MONEYISH.some(k => m[k] != null);
function read(text, name, kind) {
  const f = kind === 'parts' ? M1.parse(text, M1.PALIAS) : M1.parse(text), auto = kind === 'parts' ? M1.automap(f.headers, M1.PARTS) : M1.automap(f.headers);
  const key = (kind === 'parts' ? 'p:' : '') + sig(f.headers), old = saved(key);
  return { kind, f, name, text, key, map: old || auto, old: !!old, basis: old?.basis || 'each' };
}
function load(text, name, want) {
  let p, i; try { p = read(text, name, 'parts'); i = read(text, name, 'invoices'); } catch { return say('That file is empty. Run the report again and check the date range.'); }
  if (p.old || M1.isParts(p.f.headers, p.map)) return commit(p);
  if (want === 'parts') {
    if (money(i.map) && Object.keys(i.map).length > 4) return say('That looks like an invoice report. It has one total for parts on each invoice, not a row for each part. Choose a file with one row per part.');
    return mapping(p, true);
  }
  if (!money(i.map)) return want === 'drop-parts' ? mapping(p, true) : mapping(i, true);
  commit(i);
}
// Sample and real files never sit side by side, and a new invoice file starts fresh so two shops are not mixed.
function commit(x) {
  if (x.kind === 'parts') { if (S?.sample && !x.sample) S = null; P = x; P.t = x.t || S?.t || targets; pq = ''; pst = 'all'; pshow = 50; psort = { k: 'gap', dir: -1 }; calcParts(); return go('parts'); }
  if (S || P?.sample) P = null;
  S = x; S.t = x.t || targets; period = 'all'; q = ''; show = 100; st = 'all'; sort = { k: 'date', dir: -1 };
  calc(); go('overview');
}
function sample() { const t = { ...targets, posted: targets.posted || 165 }; S = P = null; commit({ ...read(sampleCSV(), 'Sample file', 'invoices'), sample: true, t }); const p = { ...read(samplePartsCSV(), 'Sample parts file', 'parts'), sample: true, t }; P = p; calcParts(); go('overview'); }
function setTargets(n) { const smp = (S || P).sample; if (S) S.t = n; if (P) P.t = n; if (!smp) { targets = n; store.set('targets', n); } }
function calcParts() { Object.assign(P, M1.buildParts(P.f, P.map, P.basis)); }
const sig = h => h.map(M1.norm).join('|').slice(0, 1500);
function calc() {
  Object.assign(S, M1.build(S.f, S.map)); S.months = [];
  const m = new Map(); for (const e of S.inv) if (e.date) m.set(e.date.getFullYear() * 12 + e.date.getMonth(), 1);
  S.months = [...m.keys()].sort((a, b) => b - a);
  if (period !== 'all' && !S.months.includes(+period)) period = 'all';
}
const rows = () => period === 'all' ? S.inv : S.inv.filter(e => e.date && e.date.getFullYear() * 12 + e.date.getMonth() === +period);
const mname = k => new Date(Math.floor(k / 12), k % 12, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

function mapping(x, forced) {
  const { f } = x, isP = x.kind === 'parts', F = isP ? M1.PARTS : M1.FIELDS, valid = isP ? M1.partsReady : money, samp = i => { const r = f.body.find(r => r[i]); return r ? r[i] : ''; };
  say(''); $('#start').hidden = true; $('#dash').hidden = true; const el = $('#map'); el.hidden = false;
  const intro = !forced ? 'Pick which column in your file holds each figure. Leave the ones your file does not have.' : isP ? 'This file does not name its columns in a way we know. Pick the part, what you paid and what you sold it for. Use the price you charged, not list price.' : 'No sales columns were found in this file. If it is a customer or follow-up list, run the Invoice Summary report instead. If the sales are here under another name, pick the columns below.';
  el.innerHTML = `<div class="head"><div class="apx-eyebrow">${esc(x.name)}</div><h1>Match the columns</h1>
  <p class="apx-muted">${intro}</p>${forced && !isP ? '<p style="margin-top:8px"><button type="button" class="linkbtn" id="asparts">This is a parts list</button></p>' : ''}</div>
  <form id="mapform"><div class="apx-panel mapgrid">${Object.entries(F).map(([k, d]) => `<label class="maprow" for="m-${k}"><span><b>${d[0]}</b><small id="s-${k}" class="apx-muted"></small></span><select class="apx-input" id="m-${k}" data-k="${k}"><option value="">Not in this file</option>${f.headers.map((h, i) => `<option value="${i}"${x.map[k] === i ? ' selected' : ''}>${esc(h)}</option>`).join('')}</select></label>`).join('')}</div>
  <div class="apx-alert apx-alert--fix" id="maperr" role="alert" hidden><span class="apx-alert__tag">Fix</span><span>${isP ? 'Pick a part name or number, one column for what you paid, and one for what you sold it for.' : 'Pick at least one sales column: parts, labor, sublet or invoice total.'}</span></div>
  <div class="foot"><button type="button" class="apx-btn apx-btn--secondary" id="mapcancel">${S || P ? 'Cancel' : 'Choose another file'}</button><button class="apx-btn apx-btn--primary">Use these columns</button></div></form>`;
  const ex = () => $$('select', el).forEach(s => { $('#s-' + s.dataset.k).textContent = s.value === '' ? '' : 'Example: ' + (samp(+s.value) || 'empty'); }); ex();
  el.onchange = ex;
  $('#mapform').onsubmit = e => {
    e.preventDefault(); const m = {}; $$('select', el).forEach(s => { if (s.value !== '') m[s.dataset.k] = +s.value; });
    if (!valid(m)) { $('#maperr').hidden = false; return; }
    x.map = m; if (isP) m.basis = x.basis; remember(x);
    if (x === S) { calc(); go('overview'); } else if (x === P) { calcParts(); go('parts'); } else commit(x);
  };
  if ($('#asparts')) $('#asparts').onclick = () => mapping(read(x.text, x.name, 'parts'), true);
  $('#mapcancel').onclick = () => S || P ? go(tab) : home();
  scrollTo(0, 0); $('h1', el).tabIndex = -1; $('h1', el).focus();
}
function remember(x) { if (x.sample) return; const all = store.get('maps') || {}; all[x.key] = x.map; store.set('maps', all); }
function home() { S = P = null; $('#dash').hidden = $('#map').hidden = true; $('#start').hidden = false; $('#file').value = ''; say(''); chrome(); }
function go(t) { say(''); tab = TABS[t] ? t : 'overview'; $('#start').hidden = $('#map').hidden = true; $('#dash').hidden = false; if (location.hash !== '#' + tab) { try { history.replaceState(null, '', '#' + tab); } catch {} } draw(); }
function chrome() {
  $('#tabs').innerHTML = S || P ? Object.entries(TABS).map(([k, n]) => `<a class="apx-tab" href="#${k}" data-tab="${k}"${k === tab ? ' aria-current="page"' : ''}>${svg(ICON[k])}${n}</a>`).join('') : '';
  $('#new').hidden = !S && !P;
  $('#meta').textContent = S || P ? ((S || P).sample ? 'Sample data, not a real shop' : (S || P).name) : '';
}

function draw() {
  chrome(); if (tab === 'parts') return drawParts(); if (!S) return drawNeed(); const R = rows(), s = M1.stats(R, S.t), d = $('#dash');
  const dates = R.filter(e => e.date); let lo = null, hi = null; for (const e of dates) { if (!lo || e.date < lo) lo = e.date; if (!hi || e.date > hi) hi = e.date; }
  const bar = `<div class="bar"><div><h1>${TABS[tab]}</h1><div class="apx-muted small">${S.rep.hasInvoice ? plural(R.length, 'invoice') : plural(R.length, 'row')}${lo ? `, ${day(lo)} to ${day(hi)}` : ''}</div></div>
  ${S.months.length > 1 ? `<label class="inline" for="period">Period<select class="apx-input" id="period"><option value="all">All dates</option>${S.months.map(k => `<option value="${k}"${String(k) === period ? ' selected' : ''}>${mname(k)}</option>`).join('')}</select></label>` : ''}</div>`;
  const body = !S.inv.length ? `<div class="apx-alert apx-alert--fix" role="alert"><span class="apx-alert__tag">Fix</span><span>No invoices could be read from this file. Open File check to see what was skipped, or match the columns again.</span></div>${tab === 'file' ? vFile() : ''}` : ({ overview: vOver, leaks: vLeaks, invoices: vInv, people: vPeople, file: vFile })[tab](R, s);
  d.innerHTML = bar + warn(s) + body;
  if (tab === 'overview' && S.inv.length) chart(R);
}
const drawNeed = () => { $('#dash').innerHTML = `<h1>${TABS[tab]}</h1><div class="apx-panel blank"><h2>Add your invoice file</h2><p class="apx-muted">This page comes from the Invoice Summary report. Your parts list stays loaded.</p><button class="apx-btn apx-btn--primary" data-pick="">Choose a file</button></div>`; };
const pgrade = p => !p.known || !p.cost || (p.kSold <= 0 && p.q <= 0) ? 'na' : p.kSold <= 0 ? 'fix' : grade(p.margin, P.t.parts / 100, .03);
const invs = p => { const a = [...p.inv]; return a.length ? a.slice(0, 2).map(x => '#' + esc(x.replace(/^#/, ''))).join(', ') + (a.length > 2 ? ` +${int(a.length - 2)}` : '') : DASH; };
const PCOLS = [['name', 'Part', p => p.name], ['num', 'Number', p => p.num], ['q', 'Qty', p => p.q, 1], ['paid', 'Paid each', p => p.paidEach, 1], ['soldEach', 'Sold each', p => p.soldEach, 1], ['margin', 'Margin', p => p.margin, 1], ['gap', 'Short by', p => p.known ? p.gap : null, 1], ['inv', 'Invoices', p => p.inv.size]];
function order(L, f, dir) { return [...L].sort((a, b) => { const x = f(a), y = f(b); if (x == null || x === '') return y == null || y === '' ? 0 : 1; if (y == null || y === '') return -1; return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true })) * dir; }); }
const qty = n => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
function drawParts() {
  const d = $('#dash');
  if (!P) { d.innerHTML = `<h1>Parts</h1><div class="apx-panel blank"><h2>Add a parts list</h2><p class="apx-muted">The invoice file only has one parts total per invoice. A list with a row for each part shows which ones are priced too low.</p><p class="apx-muted">It needs the part name or number, quantity, what you paid and what you sold it for. Add the invoice number if the report has it.</p><button class="apx-btn apx-btn--primary" data-pick="parts">Choose a parts file</button></div>`; return; }
  const s = P.s = M1.partStats(P.lines, P.t.parts), r = P.rep, t = P.t.parts, g = grade(s.margin, t / 100, .03), top = order(s.parts, p => p.gap, -1)[0], hasInv = P.has('invoice');
  const head = `<div class="bar"><div><h1>Parts</h1><div class="apx-muted small">${plural(s.parts.length, 'part')} on ${plural(r.lines, 'line')}, from ${esc(P.name)}</div></div><button class="apx-btn apx-btn--secondary" data-pick="parts">Change parts file</button></div>`;
  if (!P.lines.length) { d.innerHTML = head + `<div class="apx-alert apx-alert--fix" role="alert"><span class="apx-alert__tag">Fix</span><span>No parts with a price could be read from this file. Check the columns below.</span></div>` + partsCheck(s); return; }
  d.innerHTML = head +
  (r.ask ? `<div class="apx-alert apx-alert--watch"><span class="apx-alert__tag">Check</span><span>When the quantity is more than one, are the cost and price in this file for each part or for the whole line? <span class="seg ask" role="group" aria-label="Cost and price are">${[['each', 'Each part'], ['line', 'Whole line']].map(b => `<button type="button" data-basis="${b[0]}" aria-pressed="${b[0] === P.basis}">${b[1]}</button>`).join('')}</span></span></div>` : '') +
  (r.noCost ? `<div class="apx-alert apx-alert--watch" role="status"><span class="apx-alert__tag">Watch</span><span>${plural(r.noCost, 'line')} ${r.noCost === 1 ? 'has' : 'have'} no cost entered. They count in parts sales but not in margin.</span></div>` : '') +
  `<div class="apx-grid apx-grid--4">
  ${tile('Parts sales', usd(s.sold), `${usd(s.cost)} paid`)}
  ${tile('Parts margin', pct(s.margin), s.margin == null ? 'No costs to compare' : `${badge(g)} Target ${t}%`)}
  ${tile('Short of target', usd(s.gap) + ' <span class="est">est.</span>', `${plural(s.under, 'part')} under ${t}%`)}
  ${tile('Sold below cost', usd(s.lost), s.losses.length ? plural(s.losses.length, 'line') : 'None')}</div>` +
  (top && top.gap ? `<div class="apx-alert apx-alert--fix"><span class="apx-alert__tag">Fix</span><span>Start with ${esc(top.name)}. ${top.paidEach != null && top.soldEach != null ? `You paid ${usd(top.paidEach, 2)} each and sold them for ${usd(top.soldEach, 2)}. At ${t}% the price is ${usd(top.paidEach / (1 - t / 100), 2)}.` : `It fell ${usd(top.gap)} short of ${t}%.`}</span></div>` : '') +
  `<div class="filters"><label class="apx-field" for="pq"><span class="apx-field__label">Find</span><input class="apx-input" id="pq" type="search" placeholder="Part, number${hasInv ? ', invoice' : ''}" value="${esc(pq)}"></label><label class="apx-field" for="pst"><span class="apx-field__label">Status</span><select class="apx-input" id="pst">${[['all', 'All'], ['fix', 'Off target'], ['watch', 'Watch'], ['ok', 'On target'], ['na', 'No data']].map(x => `<option value="${x[0]}"${x[0] === pst ? ' selected' : ''}>${x[1]}</option>`).join('')}</select></label><label class="apx-field" for="ptarget"><span class="apx-field__label">Margin target, %</span><input class="apx-input apx-input--figure" id="ptarget" inputmode="decimal" autocomplete="off" value="${t}"></label></div><div id="partbox" class="listbox">${partTable()}</div>
  <p class="apx-muted small">Paid each and sold each are averages. Short by is what the part would have added at your target, and it overlaps with the parts list under Leaks, so do not add the two.</p>` +
  (s.losses.length ? `<section class="apx-panel"><div class="lhead"><div><h2>Sold below cost</h2><p class="apx-muted small">Check these for typing mistakes, warranty work or a price that was never updated.</p></div><div class="apx-num big">${usd(s.lost)}</div></div><div class="scroll"><table class="apx-table"><thead><tr>${hasInv ? '<th>Invoice</th>' : ''}<th>Part</th><th class="apx-num">Qty</th><th class="apx-num">Paid</th><th class="apx-num">Sold for</th><th class="apx-num">Lost</th></tr></thead><tbody>${s.losses.slice(0, 20).map(l => `<tr>${hasInv ? `<td class="apx-muted">${l.invoice ? '#' + esc(l.invoice.replace(/^#/, '')) : DASH}</td>` : ''}<td>${esc(l.name)}</td>${[qty(l.q), usd(l.cost, 2), usd(l.sold, 2), usd(l.loss, 2)].map(x => `<td class="apx-num">${x}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${s.losses.length > 20 ? `<p class="more apx-muted small">Showing the 20 largest of ${int(s.losses.length)}.</p>` : ''}</section>` : '') + partsCheck(s);
}
function partTable() {
  const k = pq.trim().toLowerCase(), cols = PCOLS.filter(c => ({ num: P.has('num'), q: P.has('qty'), inv: P.has('invoice') })[c[0]] ?? true);
  const L = order(P.s.parts.filter(p => (pst === 'all' || pgrade(p) === pst) && (!k || [p.name, p.num, ...p.inv].join(' ').toLowerCase().includes(k))), (PCOLS.find(c => c[0] === psort.k) || PCOLS[6])[2], psort.dir);
  const cell = (c, p) => ({ q: () => qty(p.q), paid: () => usd(p.paidEach, 2), soldEach: () => usd(p.soldEach, 2), margin: () => pct(p.margin), gap: () => p.known ? usd(p.gap) : DASH, inv: () => invs(p) }[c[0]]?.() ?? esc(c[2](p) || DASH));
  return L.length ? `<p class="apx-muted small" role="status">${plural(L.length, 'part')} found</p><div class="apx-panel scroll"><table class="apx-table"><thead><tr>${cols.map(c => `<th class="${c[3] ? 'apx-num' : ''}" aria-sort="${psort.k === c[0] ? (psort.dir > 0 ? 'ascending' : 'descending') : 'none'}"><button class="thbtn" data-psort="${c[0]}">${c[1]}${psort.k === c[0] ? (psort.dir > 0 ? ' ↑' : ' ↓') : ''}</button></th>`).join('')}<th>Status</th></tr></thead><tbody>${L.slice(0, pshow).map(p => `<tr>${cols.map(c => `<td class="${c[3] ? 'apx-num' : c[0] === 'name' ? '' : 'apx-muted nw'}">${cell(c, p)}</td>`).join('')}<td>${badge(pgrade(p))}</td></tr>`).join('')}</tbody></table></div>${L.length > pshow ? '<button class="apx-btn apx-btn--secondary" data-act="pmore">Show 50 more</button>' : ''}` : '<div class="apx-panel"><p class="empty apx-muted">Nothing matches. Clear the search or the status.</p></div>';
}
function partsCheck(s) {
  const r = P.rep, L = [['Rows read', int(r.read), `${plural(r.lines, 'line')} counted.`]];
  if (r.skipped) L.push(['Total and unnamed rows skipped', int(r.skipped), 'No part name or number on the row.']);
  if (r.cores) L.push(['Core charges left out', int(r.cores), 'Deposits, not parts sales.']);
  if (r.noFigures) L.push(['Lines with no cost or price', int(r.noFigures), 'Skipped.']);
  if (r.noPrice) L.push(['Lines with no sold price', int(r.noPrice), 'Skipped, since the price is blank.', 1]);
  if (r.noCost) L.push(['Lines with no cost', int(r.noCost), 'Blank or $0. Left out of margin.', 1]);
  if (r.noQty) L.push(['Lines with no quantity', int(r.noQty), 'Counted as one.', 1]);
  if (!P.has('qty')) L.push(['Quantity', 'Not in file', 'Each row is counted as one.', 1]);
  if (r.returns) L.push(['Returns and credits', int(r.returns), 'Taken off sales and cost.']);
  if (S && P.has('invoice')) { const x = M1.crossCheck(P.lines, S.inv), off = x.both ? Math.abs(x.parts - x.invoices) > Math.max(1, Math.abs(x.invoices) * .02) : true; if (S.rep.hasInvoice) L.push(['Invoices also in your invoice file', `${int(x.both)} of ${int(x.listed)}`, x.both ? `Parts sales on those: ${usd(x.parts)} here, ${usd(x.invoices)} there.${off ? ' Cores, discounts or missing lines can cause a gap.' : ''}` : 'No invoice numbers match. Check that both files cover the same shop and dates.', off || x.both < x.listed * .9]); }
  return `<section class="apx-panel"><div class="lhead"><div><h2>Parts file check</h2><p class="apx-muted small">${Object.entries(M1.PARTS).filter(([k]) => P.has(k)).map(([k, d]) => `${d[0]}: ${esc(P.f.headers[P.map[k]])}`).join('. ')}.</p></div><button class="apx-btn apx-btn--secondary" data-act="pmap">Change columns</button></div><div class="scroll"><table class="apx-table"><thead><tr><th>Check</th><th class="apx-num">Result</th><th>What it means</th><th></th></tr></thead><tbody>${L.map(x => `<tr><td>${x[0]}</td><td class="apx-num nw">${x[1]}</td><td class="apx-muted">${x[2]}</td><td>${x[3] ? '<span class="apx-badge apx-badge--watch">Check</span>' : ''}</td></tr>`).join('')}</tbody></table></div></section>`;
}
function warn(s) {
  if (tab === 'file' || !S.inv.length) return ''; const r = S.rep, n = [];
  if (r.zeroLaborCost) n.push(`Labor cost is $0 on ${int(r.zeroLaborCost)} of ${int(r.invoices)} ${r.hasInvoice ? 'invoices' : 'rows'}, so gross profit looks better than it is. Enter technician pay in Mitchell 1 to fix it.`);
  if (r.zeroPartsCost) n.push(`Parts were sold with a $0 cost on ${int(r.zeroPartsCost)} ${r.hasInvoice ? 'invoices' : 'rows'}. Those margins read as 100%.`);
  return n.length ? `<div class="apx-alert apx-alert--watch" role="status"><span class="apx-alert__tag">Watch</span><span>${n.join(' ')}</span></div>` : '';
}
const tile = (l, v, n) => `<div class="apx-tile"><div class="apx-tile__label">${l}</div><div class="apx-tile__value">${v}</div><div class="apx-tile__note">${n}</div></div>`;
const need = c => `<span>Needs the ${c} column</span>`;
const rateGrade = s => S.t.posted ? grade(s.elr, S.t.posted * .95, S.t.posted * .1) : 'na';

function vOver(R, s) {
  const t = S.t, g = grade(s.gpPct, t.gp / 100, .1);
  const r = [
    ['Overall gross profit', pct(s.gpPct, 1), `${t.gp}% or more`, g],
    ['Parts gross profit', pct(s.partsPct, 1), `${t.parts}% or more`, grade(s.partsPct, t.parts / 100, .03)],
    ['Labor gross profit', pct(s.laborPct, 1), `${t.labor}% or more`, grade(s.laborPct, t.labor / 100, .05)],
    ['Effective labor rate', usd(s.elr, 2), t.posted ? `${usd(t.posted)} posted` : 'Set your posted rate', rateGrade(s)],
    ...(s.clocked > 0 && s.hours ? [['Hours billed per hour clocked', pct(s.hours / s.clocked), 'No target set', null]] : []),
    ['Hours per invoice', S.rep.hasInvoice ? dec(s.hpi) : DASH, 'No target set', null],
    ['Discounts, share of sales', S.has('partsDisc') || S.has('laborDisc') ? pct(s.discPct, 1) : DASH, 'No target set', null]];
  return `<div class="apx-grid apx-grid--4">
  ${tile('Sales before tax', usd(s.sales), s.gpPct != null ? `${usd(s.gp)} gross profit` : 'Parts, labor and sublet')}
  ${tile('Gross profit', pct(s.gpPct), s.gpPct == null ? need('Parts Cost and Labor Cost') : `${badge(g)} Target ${t.gp}%`)}
  ${tile('Effective labor rate', usd(s.elr), s.elr == null ? need('Labor Hours') : t.posted ? `${badge(rateGrade(s))} Posted ${usd(t.posted)}` : '<button class="linkbtn" data-act="targets">Set your posted rate</button>')}
  ${tile('Average invoice', S.rep.hasInvoice ? usd(s.aro) : DASH, S.rep.hasInvoice ? plural(s.count, 'invoice') : need('Invoice #'))}</div>
  <section class="apx-panel" id="chartbox"></section>
  <div class="two"><div class="apx-panel scroll"><table class="apx-table"><thead><tr><th>Scorecard measure</th><th class="apx-num">Your shop</th><th>Target</th><th>Status</th></tr></thead><tbody>${r.map(x => `<tr><td>${x[0]}</td><td class="apx-num">${x[1]}</td><td class="apx-muted">${x[2]}</td><td>${x[3] ? badge(x[3]) : ''}</td></tr>`).join('')}</tbody></table></div>
  ${targetForm()}</div>`;
}
function targetForm() {
  const f = (k, l, h, v) => `<label class="apx-field" for="t-${k}"><span class="apx-field__label">${l}</span><input class="apx-input apx-input--figure" id="t-${k}" inputmode="decimal" autocomplete="off" value="${v ?? ''}"${k === 'posted' ? ' placeholder="$0"' : ''}><span class="apx-field__help">${h}</span></label>`;
  return `<form class="apx-panel targets" id="targets"><h2>Your targets</h2><div class="tg">${f('posted', 'Posted labor rate, $', 'Per hour', S.t.posted)}${f('gp', 'Gross profit, %', 'Overall', S.t.gp)}${f('parts', 'Parts margin, %', 'Floor', S.t.parts)}${f('labor', 'Labor margin, %', 'Floor', S.t.labor)}</div><div class="apx-field__help" id="terr" role="status"></div><button class="apx-btn apx-btn--primary">Save targets</button></form>`;
}
const METRICS = { sales: ['Sales', a => a.reduce((x, e) => x + e.rev, 0), usd, () => null], gp: ['Gross profit %', a => M1.stats(a, S.t).gpPct, v => pct(v), () => S.t.gp / 100], parts: ['Parts margin', a => M1.stats(a, S.t).partsPct, v => pct(v), () => S.t.parts / 100], elr: ['Effective labor rate', a => M1.stats(a, S.t).elr, v => usd(v), () => S.t.posted] };
function chart(R) {
  const box = $('#chartbox'), p = M1.periods(R); if (!p.unit) { box.hidden = true; return; }
  const [name, fn, fmt, tg] = METRICS[metric], target = tg(), data = p.list.map(x => ({ ...x, v: x.rows.length ? fn(x.rows) : null }));
  const lab = d => p.unit === 'week' ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : d.toLocaleDateString('en-US', { month: 'short', year: data.length > 12 ? '2-digit' : undefined });
  const W = Math.max(320, box.clientWidth - 48), H = 240, L = 58, B = 28, T = 22, RR = target ? 76 : 8, vals = data.map(d => d.v).filter(v => v != null);
  const head = `<div class="chead"><h2>${name} by ${p.unit}</h2><div class="seg" role="group" aria-label="Measure">${Object.entries(METRICS).map(([k, m]) => `<button type="button" data-metric="${k}" aria-pressed="${k === metric}">${m[0]}</button>`).join('')}</div></div>`;
  if (!vals.length) { box.innerHTML = head + `<p class="empty apx-muted">This file does not have the columns for this measure.</p>`; return; }
  const raw = Math.max(...vals, target || 0, 0) * 1.08 || 1, mag = 10 ** Math.floor(Math.log10(raw / 4)), step = [1, 2, 2.5, 5, 10].map(x => x * mag).find(x => raw / x <= 4.5), max = Math.ceil(raw / step) * step, min = Math.min(0, Math.floor(Math.min(...vals) / step) * step);
  const y = v => T + (H - T - B) * (1 - (v - min) / (max - min)), bw = (W - L - RR) / data.length, w = Math.min(44, Math.max(2, bw - (bw > 8 ? 6 : 1))), every = Math.ceil(data.length / Math.max(1, Math.floor((W - L - RR) / 62)));
  let g = ''; for (let v = min; v <= max + step / 2; v += step) g += `<line x1="${L}" x2="${W - RR}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${fmt(v)}</text>`;
  data.forEach((d, i) => { const cx = L + bw * (i + .5), v = d.v; if (v != null) { const a = Math.min(y(v), y(0)), h = Math.max(1, Math.abs(y(v) - y(0))), r = Math.min(4, w / 2, h); g += v >= 0 ? `<path class="mark" d="M${cx - w / 2},${a + h}V${a + r}q0,${-r} ${r},${-r}H${cx + w / 2 - r}q${r},0 ${r},${r}V${a + h}Z"/>` : `<rect class="mark" x="${cx - w / 2}" y="${a}" width="${w}" height="${h}"/>`; if (data.length <= 14 && bw > 44) g += `<text x="${cx}" y="${a - 6}" text-anchor="middle" class="val">${fmt(v)}</text>`; }
    if (i % every === 0) g += `<text x="${cx}" y="${H - 8}" text-anchor="middle">${lab(d.start)}</text>`;
    g += `<rect class="hit" x="${cx - bw / 2}" y="${T}" width="${bw}" height="${H - T - B}" data-i="${i}"/>`; });
  if (target) g += `<line class="target" x1="${L}" x2="${W - RR}" y1="${y(target)}" y2="${y(target)}"/><text x="${W - RR + 6}" y="${y(target) + 4}">${metric === 'elr' ? 'Posted' : 'Target'}</text>`;
  box.innerHTML = head + `<div class="cwrap"><svg width="${W}" height="${H}" role="img" aria-label="${name} by ${p.unit}. ${data.length} bars. The table below lists each value.">${g}</svg><div class="tip" hidden></div></div><details><summary>Show as a table</summary><div class="scroll"><table class="apx-table"><thead><tr><th>${p.unit === 'week' ? 'Week of' : 'Month'}</th><th class="apx-num">${name}</th><th class="apx-num">Invoices</th></tr></thead><tbody>${data.map(d => `<tr><td>${lab(d.start)}</td><td class="apx-num">${fmt(d.v)}</td><td class="apx-num">${d.rows.length}</td></tr>`).join('')}</tbody></table></div></details>`;
  const tip = $('.tip', box), wrap = $('.cwrap', box);
  wrap.onpointermove = wrap.onpointerdown = e => { const i = e.target.dataset?.i; if (i == null) { tip.hidden = true; return; } const d = data[i]; tip.innerHTML = `<b>${p.unit === 'week' ? 'Week of ' : ''}${lab(d.start)}</b><br>${name}: ${fmt(d.v)}<br>${plural(d.rows.length, 'invoice')}`; tip.hidden = false; const x = L + bw * (+i + .5); tip.style.left = Math.min(Math.max(0, x - 80), W - 170) + 'px'; };
  wrap.onpointerleave = () => { tip.hidden = true; };
}
const label = e => S.rep.hasInvoice ? '#' + esc(String(e.id).replace(/^#/, '')) : esc(e.tech || e.advisor || e.customer || 'Row');
function leakTable(title, total, sub, head, list, row, empty) {
  return `<section class="apx-panel"><div class="lhead"><div><h2>${title}</h2><p class="apx-muted small">${sub}</p></div><div class="apx-num big">${total}</div></div>${list.length ? `<div class="scroll"><table class="apx-table"><thead><tr>${head.map((h, i) => `<th${i > 2 ? ' class="apx-num"' : ''}>${h}</th>`).join('')}</tr></thead><tbody>${list.slice(0, 10).map(row).join('')}</tbody></table></div>${list.length > 10 ? `<p class="more apx-muted small">Showing the 10 largest of ${int(list.length)}.</p>` : ''}` : `<p class="empty apx-muted">${empty}</p>`}</section>`;
}
function vLeaks(R, s) {
  const c = e => `<td class="apx-muted">${label(e)}</td><td>${day(e.date)}</td><td>${esc(e.vehicle || e.customer || DASH)}</td>`, n = x => `<td class="apx-num">${x}</td>`, t = S.t, noun = S.rep.hasInvoice ? 'invoice' : 'row', top = s.partsLeaks[0];
  return (top ? `<div class="apx-alert apx-alert--fix"><span class="apx-alert__tag">Fix</span><span>${S.rep.hasInvoice ? 'Invoice ' : ''}${label(top.e)} sold parts at a ${pct(top.pct)} margin. At ${t.parts}% they would have sold for ${usd(top.e.partsCost / (1 - t.parts / 100))}, ${usd(top.gap)} more.</span></div>` : '') +
  leakTable(`Parts sold under a ${t.parts}% margin`, s.partsPct == null ? DASH : usd(s.partsGap) + ' est.', s.partsPct == null ? '' : `${plural(s.partsLeaks.length, noun)}. What they would have added at your floor.`, ['Invoice', 'Date', 'Vehicle', 'Parts cost', 'Sold for', 'Margin', 'Short by'], s.partsLeaks, l => `<tr>${c(l.e)}${n(usd(l.e.partsCost))}${n(usd(l.e.partsRev))}${n(pct(l.pct))}${n(usd(l.gap))}</tr>`, s.partsPct == null ? 'Needs the Parts Total and Parts Cost columns.' : 'None in this period.') +
  (t.posted ? leakTable(`Labor billed under ${usd(t.posted)} an hour`, s.elr == null ? DASH : usd(s.laborGap) + ' est.', s.elr == null ? '' : `${plural(s.laborLeaks.length, noun)}. Billed hours at your posted rate, less what was charged.`, ['Invoice', 'Date', 'Vehicle', 'Hours', 'Labor sold', 'Rate', 'Short by'], s.laborLeaks, l => `<tr>${c(l.e)}${n(dec(l.e.hours))}${n(usd(l.e.laborRev))}${n(usd(l.rate))}${n(usd(l.gap))}</tr>`, s.elr == null ? 'Needs the Labor Total and Labor Hours columns.' : 'None in this period.') : `<section class="apx-panel"><div class="lhead"><div><h2>Labor billed under your posted rate</h2><p class="apx-muted small">Add your posted rate to see which invoices fell short.</p></div><button class="apx-btn apx-btn--secondary" data-act="targets">Set posted rate</button></div></section>`) +
  leakTable('Discounts given', S.has('partsDisc') || S.has('laborDisc') ? usd(s.disc) : DASH, s.disc ? `${plural(s.discounted.length, noun)}, ${pct(s.discPct, 1)} of sales.` : '', ['Invoice', 'Date', 'Vehicle', 'Advisor', 'Parts', 'Labor', 'Discount'], s.discounted, e => `<tr>${c(e)}${n(esc(e.advisor || DASH))}${n(usd(e.partsDisc || 0))}${n(usd(e.laborDisc || 0))}${n(usd(e.disc))}</tr>`, S.has('partsDisc') || S.has('laborDisc') ? 'None in this period.' : 'Needs the discount columns.') +
  `<p class="apx-muted small">These lists can count the same dollar twice, since a discount also lowers a margin or a rate. Do not add them together.</p>`;
}
const egp = e => e.gp != null && e.rev > 0 ? e.gp / e.rev : null;
const egrade = e => grade(egp(e), S.t.gp / 100, .1);
const COLS = [['id', 'Invoice', e => S.rep.hasInvoice ? (isNaN(+e.id) ? e.id : +e.id) : 0], ['date', 'Date', e => e.date ? +e.date : null], ['customer', 'Customer', e => e.customer], ['vehicle', 'Vehicle', e => e.vehicle], ['advisor', 'Advisor', e => e.advisor], ['tech', 'Tech', e => e.tech], ['rev', 'Sales', e => e.rev, 1], ['parts', 'Parts margin', e => e.partsGp != null && e.partsRev > 0 ? e.partsGp / e.partsRev : null, 1], ['rate', 'Labor rate', e => e.hours > 0 && e.laborRev != null ? e.laborRev / e.hours : null, 1], ['gp', 'Gross profit', egp, 1]];
function vInv() {
  return `<div class="filters"><label class="apx-field" for="q"><span class="apx-field__label">Find</span><input class="apx-input" id="q" type="search" placeholder="Invoice, customer, vehicle, name" value="${esc(q)}"></label><label class="apx-field" for="st"><span class="apx-field__label">Status</span><select class="apx-input" id="st">${[['all', 'All'], ['fix', 'Off target'], ['watch', 'Watch'], ['ok', 'On target'], ['na', 'No data']].map(x => `<option value="${x[0]}"${x[0] === st ? ' selected' : ''}>${x[1]}</option>`).join('')}</select></label></div><div id="invbox">${invTable()}</div>`;
}
function invTable() {
  const k = q.trim().toLowerCase(); let L = rows().filter(e => (st === 'all' || egrade(e) === st) && (!k || [e.id, e.customer, e.vehicle, e.advisor, e.tech].join(' ').toLowerCase().includes(k)));
  const cols = COLS.filter(c => ({ id: S.rep.hasInvoice, date: S.rep.hasDate, customer: S.has('customer'), vehicle: S.has('model') || S.has('make'), advisor: S.has('advisor'), tech: S.has('tech') })[c[0]] ?? true);
  const f = (COLS.find(c => c[0] === sort.k) || COLS[1])[2];
  L = [...L].sort((a, b) => { const x = f(a), y = f(b); if (x == null || x === '') return y == null || y === '' ? 0 : 1; if (y == null || y === '') return -1; return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true })) * sort.dir; });
  const cell = (c, e) => { const v = c[2](e); return { id: () => `<td class="apx-muted">${label(e)}</td>`, date: () => `<td class="nw">${day(e.date)}</td>`, rev: () => `<td class="apx-num">${usd(v)}</td>`, rate: () => `<td class="apx-num">${usd(v)}</td>`, parts: () => `<td class="apx-num">${pct(v)}</td>`, gp: () => `<td class="apx-num">${pct(v)}</td>` }[c[0]]?.() ?? `<td>${esc(v || DASH)}</td>`; };
  return L.length ? `<p class="apx-muted small" role="status">${int(L.length)} found, ${usd(L.reduce((x, e) => x + e.rev, 0))} in sales</p><div class="apx-panel scroll"><table class="apx-table"><thead><tr>${cols.map(c => `<th class="${c[3] ? 'apx-num' : ''}" aria-sort="${sort.k === c[0] ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none'}"><button class="thbtn" data-sort="${c[0]}">${c[1]}${sort.k === c[0] ? (sort.dir > 0 ? ' ↑' : ' ↓') : ''}</button></th>`).join('')}<th>Status</th></tr></thead><tbody>${L.slice(0, show).map(e => `<tr>${cols.map(c => cell(c, e)).join('')}<td>${badge(egrade(e))}</td></tr>`).join('')}</tbody></table></div>${L.length > show ? `<button class="apx-btn apx-btn--secondary" data-act="more">Show 100 more</button>` : ''}` : `<div class="apx-panel"><p class="empty apx-muted">Nothing matches. Clear the search or the status.</p></div>`;
}
function vPeople(R) {
  const opts = [['advisor', 'Service advisors'], ['tech', 'Technicians']].filter(o => S.has(o[0])); if (!opts.length) return `<div class="apx-panel"><p class="empty apx-muted">This file has no Service Advisor or Technician column.</p></div>`;
  if (!opts.some(o => o[0] === who)) who = opts[0][0];
  const G = M1.group(R, who).map(g => ({ ...g, s: M1.stats(g.rows, S.t) })).sort((a, b) => b.s.sales - a.s.sales);
  return `${opts.length > 1 ? `<div class="seg" role="group" aria-label="Show">${opts.map(o => `<button type="button" data-who="${o[0]}" aria-pressed="${o[0] === who}">${o[1]}</button>`).join('')}</div>` : ''}<div class="apx-panel scroll"><table class="apx-table"><thead><tr><th>Name</th>${['Invoices', 'Sales', 'Average', 'Hours billed', 'Labor rate', 'Parts margin', 'Discounts', 'Gross profit'].map(h => `<th class="apx-num">${h}</th>`).join('')}<th>Status</th></tr></thead><tbody>${G.map(g => `<tr><td>${esc(g.name)}</td>${[S.rep.hasInvoice ? int(g.s.count) : DASH, usd(g.s.sales), S.rep.hasInvoice ? usd(g.s.aro) : DASH, g.s.hours ? dec(g.s.hours) : DASH, usd(g.s.elr), pct(g.s.partsPct), usd(g.s.disc), pct(g.s.gpPct)].map(x => `<td class="apx-num">${x}</td>`).join('')}<td>${badge(grade(g.s.gpPct, S.t.gp / 100, .1))}</td></tr>`).join('')}</tbody></table></div>${who === 'tech' ? '<p class="apx-muted small">An invoice with more than one technician is listed under both names together, since the file does not split its dollars.</p>' : ''}`;
}
function vFile() {
  const r = S.rep, f = S.f, L = [];
  L.push(['Rows read', int(r.read), f.titleRows ? `Skipped ${plural(f.titleRows, 'title line')} above the column names.` : '']);
  L.push([r.hasInvoice ? 'Invoices counted' : 'Rows counted', int(r.invoices), r.hasInvoice && r.invoices < r.read - r.totals - r.notInvoices - r.noFigures ? 'Lines with the same invoice number and date were added together.' : '']);
  if (r.totals) L.push(['Total and blank rows skipped', int(r.totals), 'So nothing is counted twice.']);
  if (r.notInvoices) L.push(['Estimates and open orders skipped', int(r.notInvoices), 'Only finished invoices count.']);
  if (r.noFigures) L.push(['Rows with no dollar figures', int(r.noFigures), 'Skipped.']);
  if (r.credits) L.push(['Credits', int(r.credits), 'Taken off sales.']);
  if (r.badDates) L.push(['Dates that could not be read', int(r.badDates), 'Counted in the totals, left out of the chart and month filter.', 1]);
  if (r.duplicates) L.push(['Identical rows', int(r.duplicates), 'Counted as they are. Check that the file was not pasted together twice.', 1]);
  if (r.costMissing) L.push(['Invoices with a blank cost', int(r.costMissing), 'Counted in sales, left out of gross profit.', 1]);
  if (r.zeroLaborCost) L.push(['Labor sold at $0 cost', int(r.zeroLaborCost), 'Makes gross profit look better than it is.', 1]);
  if (r.zeroPartsCost) L.push(['Parts sold at $0 cost', int(r.zeroPartsCost), 'Makes parts margin look better than it is.', 1]);
  L.push(['Gross profit comes from', { costs: 'Sales less cost', 'gp$': 'The GP$ column', 'gp%': 'The GP% column' }[r.gpFrom] || DASH, r.gpFrom === 'costs' ? 'Parts, labor and sublet. Shop supplies and tax are left out.' : r.gpFrom ? 'The file has no full set of cost columns.' : 'Needs cost columns or a GP column.', !r.gpFrom]);
  if (r.gpAgree && r.gpAgree[1]) L.push(["Matches the file's own GP%", `${int(r.gpAgree[0])} of ${int(r.gpAgree[1])}`, r.gpAgree[0] === r.gpAgree[1] ? 'Every invoice agrees within a point.' : 'Mitchell 1 may count supplies, discounts or other charges differently.', r.gpAgree[0] < r.gpAgree[1] * .95]);
  if (S.has('partsDisc') || S.has('laborDisc')) L.push(['Discounts', r.discountsNet === false ? 'Taken off here' : 'Already taken off', r.discountsNet == null ? 'Assumed. The file does not have enough to check.' : 'Checked against the invoice totals.', r.discountsNet == null]);
  return `<div class="apx-panel scroll"><table class="apx-table"><thead><tr><th>Check</th><th class="apx-num">Result</th><th>What it means</th><th></th></tr></thead><tbody>${L.map(x => `<tr><td>${x[0]}</td><td class="apx-num nw">${x[1]}</td><td class="apx-muted">${x[2]}</td><td>${x[3] ? '<span class="apx-badge apx-badge--watch">Check</span>' : ''}</td></tr>`).join('')}</tbody></table></div>
  <section class="apx-panel"><div class="lhead"><div><h2>Columns in use</h2><p class="apx-muted small">${esc(S.name)}</p></div><button class="apx-btn apx-btn--secondary" data-act="map">Change columns</button></div><div class="scroll"><table class="apx-table"><thead><tr><th>Figure</th><th>Column in your file</th></tr></thead><tbody>${Object.entries(M1.FIELDS).map(([k, d]) => `<tr><td>${d[0]}</td><td class="${S.has(k) ? '' : 'apx-muted'}">${S.has(k) ? esc(S.f.headers[S.map[k]]) : 'Not in this file'}</td></tr>`).join('')}</tbody></table></div></section>`;
}

let want;
document.addEventListener('click', e => {
  const b = e.target.closest('button,a'); if (!b) return; const d = b.dataset;
  if (d.tab) { e.preventDefault(); go(d.tab); scrollTo(0, 0); }
  else if (d.metric) { metric = d.metric; chart(rows()); $(`[data-metric="${metric}"]`).focus(); }
  else if (d.who) { who = d.who; draw(); $(`[data-who="${who}"]`).focus(); }
  else if (d.sort) { sort = { k: d.sort, dir: sort.k === d.sort ? -sort.dir : /^(rev|date)$/.test(d.sort) ? -1 : 1 }; $('#invbox').innerHTML = invTable(); $(`[data-sort="${d.sort}"]`).focus(); }
  else if (d.act === 'more') { show += 100; $('#invbox').innerHTML = invTable(); }
  else if (d.act === 'targets') { go('overview'); $('#t-posted').scrollIntoView({ block: 'center' }); $('#t-posted').focus(); }
  else if (d.psort) { psort = { k: d.psort, dir: psort.k === d.psort ? -psort.dir : /^(gap|q|inv)$/.test(d.psort) ? -1 : 1 }; $('#partbox').innerHTML = partTable(); $(`[data-psort="${d.psort}"]`).focus(); }
  else if (d.act === 'pmore') { pshow += 50; $('#partbox').innerHTML = partTable(); }
  else if (d.basis) { P.basis = P.map.basis = d.basis; remember(P); calcParts(); draw(); $(`[data-basis="${d.basis}"]`).focus(); }
  else if (d.act === 'pmap') mapping(P, false);
  else if (d.act === 'map') mapping(S, false);
  else if (b.id === 'sample') sample();
  else if (b.id === 'new') home();
  else if (b.id === 'pick' || d.pick != null) { want = d.pick; $('#file').value = ''; $('#file').click(); }
});
document.addEventListener('input', e => { if (e.target.id === 'pq') { pq = e.target.value; pshow = 50; $('#partbox').innerHTML = partTable(); } if (e.target.id === 'q') { q = e.target.value; show = 100; $('#invbox').innerHTML = invTable(); } });
document.addEventListener('change', e => { const t = e.target; if (t.id === 'file' && t.files[0]) open(t.files[0], want); else if (t.id === 'pst') { pst = t.value; pshow = 50; $('#partbox').innerHTML = partTable(); } else if (t.id === 'ptarget') { const v = M1.num(t.value); if (v > 0 && v < 100) { setTargets({ ...P.t, parts: v }); draw(); } else t.value = P.t.parts; } else if (t.id === 'period') { period = t.value; show = 100; draw(); $('#period').focus(); } else if (t.id === 'st') { st = t.value; show = 100; $('#invbox').innerHTML = invTable(); } });
document.addEventListener('submit', e => {
  if (e.target.id !== 'targets') return; e.preventDefault(); const n = {}, bad = [];
  for (const k of ['posted', 'gp', 'parts', 'labor']) { const v = M1.num($('#t-' + k).value); if (k === 'posted') { if (v != null && v <= 0) bad.push(k); n[k] = v; } else if (v == null || v <= 0 || v >= 100) bad.push(k); else n[k] = v; $('#t-' + k).closest('.apx-field').classList.toggle('is-error', bad.includes(k)); }
  if (bad.length) { $('#terr').textContent = 'Percentages go from 1 to 99. The posted rate is dollars per hour.'; return; }
  setTargets(n); draw(); $('#terr').textContent = 'Saved.';
});
const drop = $('#drop'); let depth = 0;
addEventListener('dragenter', e => { e.preventDefault(); depth++; drop.classList.add('over'); });
addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; drop.classList.remove('over'); } });
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => { e.preventDefault(); depth = 0; drop.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) open(f, tab === 'parts' && (S || P) && !$('#dash').hidden ? 'drop-parts' : undefined); });
addEventListener('hashchange', () => { const h = location.hash.slice(1); if ((S || P) && TABS[h] && h !== tab) go(h); });
let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (S?.inv && tab === 'overview' && !$('#dash').hidden) chart(rows()); }, 120); });
chrome();
})();
