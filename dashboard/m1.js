// Core: reads a Mitchell 1 report file and works out the numbers. No page code here.
const M1 = (() => {
  const norm = s => String(s ?? '').toLowerCase().replace(/%/g, ' pct ').replace(/\$/g, ' usd ').replace(/#/g, ' num ').replace(/[^a-z0-9]+/g, '');
  // field -> [label, kind, names seen in Mitchell 1 reports and common variants]
  const FIELDS = {
    invoice: ['Invoice number', 'id', ['Invoice #', 'Invoice Number', 'Invoice No', 'Invoice', 'Inv #', 'RO #', 'RO Number', 'RO', 'Repair Order', 'Repair Order #', 'Ref #', 'Work Order #', 'Work Order']],
    date: ['Invoice date', 'date', ['Invoiced', 'Invoice Date', 'Date Invoiced', 'Posted', 'Date Posted', 'Posted Date', 'Service Date', 'Closed', 'Date Closed', 'Close Date', 'Date']],
    type: ['Type', 'text', ['Type', 'Invoice Type', 'Order Type']],
    partsRev: ['Parts sales', 'money', ['Parts Total', 'Parts $', 'Part $', 'Total Parts', 'Parts Sales', 'Parts Sale', 'Parts Sold', 'Invoiced (P)', 'Parts']],
    partsCost: ['Parts cost', 'money', ['Parts Cost', 'Part Cost', 'Cost of Parts', 'Cost (P)', 'Total Parts Cost']],
    laborRev: ['Labor sales', 'money', ['Labor Total', 'Labor $', 'Total Labor', 'Labor Sales', 'Labor Sale', 'Labor Sold', 'Invoiced (L)', 'Labor']],
    laborCost: ['Labor cost', 'money', ['Labor Cost', 'Cost of Labor', 'Cost (L)', 'Total Labor Cost', 'Tech Cost']],
    hours: ['Labor hours billed', 'num', ['Labor Hours', 'Hours Billed', 'Billed Hours', 'Hours Sold', 'Sold Hours', 'Invoiced Hours', 'Hours']],
    clocked: ['Hours clocked', 'num', ['Hours Clocked', 'Clocked Hours', 'Actual Hours', 'Hours Worked']],
    subRev: ['Sublet sales', 'money', ['Sublet Total', 'Sublet $', 'Total Sublet', 'Sublet Sales', 'Sublet']],
    subCost: ['Sublet cost', 'money', ['Sublet Cost', 'Cost of Sublet']],
    partsDisc: ['Parts discount', 'money', ['Parts Discount', 'Discount (P)', 'Part Discount']],
    laborDisc: ['Labor discount', 'money', ['Labor Discount', 'Discount (L)']],
    subDisc: ['Sublet discount', 'money', ['Sublet Discount']],
    total: ['Invoice total', 'money', ['Total', 'Invoice Total', 'Total Invoice', 'Grand Total', 'Amount', 'Total Sale', 'Total Sales']],
    tax: ['Tax', 'money', ['Taxes All', 'Tax', 'Sales Tax', 'Total Tax', 'Taxes']],
    other: ['Other charges', 'money', ['Other Charge', 'Other Charges', 'Shop Supplies', 'Supplies', 'Fees']],
    gpUsd: ['Gross profit $', 'money', ['GP$', 'GP $', 'Gross Profit', 'Gross Profit $', 'Profit', 'Profit $']],
    gpPct: ['Gross profit %', 'pct', ['GP%', 'GP %', 'Gross Profit %', 'Profit %', 'Margin %', 'GP Percent']],
    advisor: ['Service advisor', 'text', ['Service Advisor', 'Advisor', 'Service Writer', 'Writer', 'Written By']],
    tech: ['Technician', 'text', ['Technician', 'Tech', 'Mechanic', 'Technicians', 'Technician Name']],
    customer: ['Customer', 'text', ['File As', 'Customer', 'Customer Name', 'Company', 'Last', 'Last Name', 'Name']],
    year: ['Vehicle year', 'text', ['Year', 'Vehicle Year']],
    make: ['Vehicle make', 'text', ['Make', 'Vehicle Make']],
    model: ['Vehicle model', 'text', ['Model', 'Vehicle Model', 'Vehicle']],
  };
  const MONEYISH = ['partsRev', 'laborRev', 'subRev', 'total'];

  function decode(buf) {
    const b = new Uint8Array(buf);
    if (b[0] === 0xFF && b[1] === 0xFE) return new TextDecoder('utf-16le').decode(b.subarray(2));
    if (b[0] === 0xFE && b[1] === 0xFF) return new TextDecoder('utf-16be').decode(b.subarray(2));
    if ((b[0] === 0x50 && b[1] === 0x4B) || (b[0] === 0xD0 && b[1] === 0xCF)) throw new Error('EXCEL');
    if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44) throw new Error('PDF');
    try { return new TextDecoder('utf-8', { fatal: true }).decode(b).replace(/^﻿/, ''); }
    catch { return new TextDecoder('windows-1252').decode(b); }
  }
  function split(text, d) {
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"' && cell.trim() === '') { q = true; cell = ''; }
      else if (c === d) { row.push(cell.trim()); cell = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell.trim()); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell.trim()); rows.push(row); }
    return rows.filter(r => r.some(x => x !== ''));
  }
  const ALIAS = new Set(Object.values(FIELDS).flatMap(f => f[2].map(norm)));
  // Parts list: one row per part on a job. "Each" is per unit, "line total" is already times quantity.
  const COST_VAGUE = ['Cost', 'Part Cost', 'Parts Cost', 'Your Cost', 'Shop Cost', 'Cost $'], SOLD_VAGUE = ['Price', 'Sale Price', 'Sales Price', 'Sell Price', 'Selling Price', 'Sell', 'Sold For', 'Sold', 'Sale', 'Retail', 'Retail Price', 'Price $'];
  const PARTS = {
    desc: ['Part name', 'text', ['Part Description', 'Part Name', 'Part Desc', 'Item Description', 'Description', 'Item', 'Part']],
    num: ['Part number', 'text', ['Part #', 'Part Number', 'Part No', 'Part Num', 'P/N', 'PN', 'Item #', 'Item Number', 'SKU']],
    qty: ['Quantity', 'num', ['Qty', 'Quantity', 'Qty Sold', 'Quantity Sold', 'Units', 'Units Sold']],
    costEach: ['What you paid, each', 'money', ['Unit Cost', 'Cost Each', 'Each Cost', 'Cost Per Unit', 'Cost/Unit', 'Cost Ea', ...COST_VAGUE]],
    costTotal: ['What you paid, line total', 'money', ['Ext Cost', 'Extended Cost', 'Cost Ext', 'Cost Extended', 'Total Cost', 'Cost Total', 'Line Cost']],
    soldEach: ['What you sold it for, each', 'money', ['Unit Price', 'Price Each', 'Each Price', 'Price Per Unit', 'Price/Unit', 'Price Ea', 'Unit Sale', 'Unit Sell', ...SOLD_VAGUE]],
    soldTotal: ['What you sold it for, line total', 'money', ['Ext Price', 'Extended Price', 'Price Ext', 'Price Extended', 'Total Price', 'Price Total', 'Ext Sale', 'Ext Sell', 'Total Sale', 'Total Sold', 'Line Total', 'Extended', 'Parts Total', 'Amount', 'Total']],
    invoice: ['Invoice number', 'id', FIELDS.invoice[2]],
  };
  const PALIAS = new Set(Object.values(PARTS).flatMap(f => f[2].map(norm))), VAGUE = new Set([...COST_VAGUE, ...SOLD_VAGUE].map(norm));
  const partsReady = m => (m.desc != null || m.num != null) && (m.costEach != null || m.costTotal != null) && (m.soldEach != null || m.soldTotal != null);
  // A plain "Description" column is also used for jobs, so it needs a quantity or part number beside it.
  const isParts = (headers, m) => partsReady(m) && (m.num != null || m.qty != null || /^part/.test(norm(headers[m.desc])));
  function parse(text, known = ALIAS) {
    const score = r => new Set(r.map(norm).filter(x => known.has(x))).size;
    let best = null;
    for (const d of [',', '\t', ';', '|']) {
      const rows = split(text, d);
      let h = -1, s = 0;
      rows.slice(0, 40).forEach((r, i) => { const k = score(r); if (k > s) { s = k; h = i; } });
      const width = Math.max(0, ...rows.slice(0, 40).map(r => r.length));
      const cand = { rows, h, s, width, d };
      if (!best || s > best.s || (s === best.s && width > best.width)) best = cand;
    }
    if (!best || !best.rows.length) throw new Error('EMPTY');
    if (best.s < 2) best.h = Math.max(0, best.rows.findIndex(r => r.filter(Boolean).length >= Math.min(3, best.width)));
    const raw = best.rows[best.h], seen = {};
    const n = Math.max(raw.length, ...best.rows.slice(best.h + 1, best.h + 50).map(r => r.length));
    const headers = Array.from({ length: n }, (_, i) => { let x = raw[i] || `Column ${i + 1}`; seen[x] = (seen[x] || 0) + 1; return seen[x] > 1 ? `${x} (${seen[x]})` : x; });
    const hk = raw.join('\u0001');
    const body = best.rows.slice(best.h + 1).filter(r => r.join('\u0001') !== hk);
    return { headers, body, titleRows: best.h, repeated: best.rows.length - best.h - 1 - body.length };
  }
  function automap(headers, fields = FIELDS) {
    const n = headers.map(norm), used = new Set(), map = {};
    // Best alias first across all fields, so "Invoice Total" is never taken as the invoice number.
    for (const [f, def] of Object.entries(fields)) {
      for (const a of def[2]) { const i = n.findIndex((x, j) => x === norm(a) && !used.has(j)); if (i >= 0) { map[f] = i; used.add(i); break; } }
    }
    return map;
  }
  function num(s) {
    if (s == null) return null; let t = String(s).trim(); if (!t || /^[-–—]+$/.test(t) || /^n\/?a$/i.test(t)) return null;
    const neg = /^\(.*\)$/.test(t) || /-\s*$/.test(t) || /^[^\d]*-/.test(t) || /\bCR$/i.test(t);
    t = t.replace(/\bCR$/i, '').replace(/[^\d.]/g, ''); if (!t || isNaN(+t)) return null; return neg ? -t : +t;
  }
  const MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
  function date(s, dayFirst) {
    s = String(s ?? '').trim(); let m, y, mo, d;
    if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) [y, mo, d] = [+m[1], +m[2] - 1, +m[3]];
    else if ((m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})/))) { y = +m[3]; if (y < 100) y += y < 70 ? 2000 : 1900; [mo, d] = dayFirst ? [+m[2] - 1, +m[1]] : [+m[1] - 1, +m[2]]; }
    else if ((m = s.match(/([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/i)) && MON[m[1].toLowerCase()] != null) [y, mo, d] = [+m[3], MON[m[1].toLowerCase()], +m[2]];
    else if ((m = s.match(/^(\d{1,2})[- ]([a-z]{3})[a-z]*[- ](\d{2,4})/i)) && MON[m[2].toLowerCase()] != null) { y = +m[3]; if (y < 100) y += 2000; [mo, d] = [MON[m[2].toLowerCase()], +m[1]]; }
    else if (/^\d{5}(\.\d+)?$/.test(s) && +s > 30000 && +s < 60000) { const x = new Date(Date.UTC(1899, 11, 30) + Math.floor(+s) * 864e5); [y, mo, d] = [x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate()]; }
    else return null;
    const x = new Date(y, mo, d); return x.getFullYear() === y && x.getMonth() === mo && x.getDate() === d ? x : null;
  }
  const TOTAL = /^(grand |report |sub ?)?totals?\b|^averages?\b|^page \d+/i;

  function build(file, map) {
    const has = f => map[f] != null && map[f] >= 0;
    const get = (r, f) => has(f) ? (r[map[f]] ?? '') : '';
    const rep = { read: file.body.length, totals: 0, notInvoices: 0, badDates: 0, noFigures: 0, duplicates: 0, zeroLaborCost: 0, zeroPartsCost: 0, costMissing: 0, credits: 0, notes: [] };
    let dayFirst = false;
    if (has('date')) { let a = 0, b = 0; for (const r of file.body) { const m = String(get(r, 'date')).match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-]\d{2,4}/); if (m) { if (+m[1] > 12) a++; if (+m[2] > 12) b++; } } dayFirst = a > 0 && b === 0; }
    let frac = false;
    if (has('gpPct')) { const v = file.body.map(r => get(r, 'gpPct')); frac = !v.some(x => /%/.test(x)) && Math.max(0, ...v.map(x => Math.abs(num(x) ?? 0))) <= 1.5; }
    const by = new Map(), seenRows = new Map(), keyed = has('invoice');
    let rowNo = 0;
    for (const r of file.body) {
      const key0 = r.join('\u0001');
      const id = String(get(r, 'invoice')).trim();
      const first = r.find(x => x !== '') || '';
      if (TOTAL.test(first) || TOTAL.test(id) || (keyed && !id && (!has('date') || !get(r, 'date')))) { rep.totals++; continue; }
      if (/estimate|quote|deferred|void|appointment|in progress/i.test(get(r, 'type'))) { rep.notInvoices++; continue; }
      const v = {}; for (const [f, d] of Object.entries(FIELDS)) if (d[1] === 'money' || d[1] === 'num') v[f] = has(f) ? num(get(r, f)) : null;
      if (MONEYISH.every(f => v[f] == null)) { rep.noFigures++; continue; }
      if (seenRows.has(key0)) rep.duplicates++; seenRows.set(key0, 1);
      const dt = has('date') ? date(get(r, 'date'), dayFirst) : null;
      if (has('date') && !dt) rep.badDates++;
      let pct = has('gpPct') ? num(get(r, 'gpPct')) : null; if (pct != null && !frac) pct /= 100;
      const k = keyed && id ? id + '|' + (dt ? dt.getTime() : '') + '|' + get(r, 'type') : 'row' + (++rowNo);
      const own = v.partsRev != null || v.laborRev != null || v.subRev != null;
      const lineRev = own ? (v.partsRev || 0) + (v.laborRev || 0) + (v.subRev || 0) : (v.total || 0) - (v.tax || 0);
      let e = by.get(k);
      if (!e) {
        e = { id: id || '', date: dt, advisor: get(r, 'advisor'), tech: get(r, 'tech'), customer: get(r, 'customer'), vehicle: ['year', 'make', 'model'].map(f => get(r, f)).filter(Boolean).join(' '), lines: 0, total: v.total, tax: v.tax, other: v.other, _pctRev: 0, _pctGp: 0 };
        for (const f of ['partsRev', 'partsCost', 'laborRev', 'laborCost', 'subRev', 'subCost', 'partsDisc', 'laborDisc', 'subDisc', 'hours', 'clocked', 'gpUsd']) e[f] = null;
        e.lineRev = 0; by.set(k, e);
      } else { if (e.tech && get(r, 'tech') && !e.tech.split(', ').includes(get(r, 'tech'))) e.tech += ', ' + get(r, 'tech'); }
      e.lines++;
      for (const f of ['partsRev', 'partsCost', 'laborRev', 'laborCost', 'subRev', 'subCost', 'partsDisc', 'laborDisc', 'subDisc', 'hours', 'clocked', 'gpUsd']) if (v[f] != null) e[f] = (e[f] || 0) + (/Disc$/.test(f) ? Math.abs(v[f]) : v[f]);
      if (own || e.lines === 1) e.lineRev += lineRev;
      if (pct != null) { e._pctRev += lineRev; e._pctGp += pct * lineRev; }
    }
    const inv = [...by.values()];
    // Are discounts already taken off the totals? Compare with the invoice total where the file lets us.
    let net = null;
    if (has('total') && (has('partsDisc') || has('laborDisc'))) {
      let a = 0, b = 0; for (const e of inv) { const d = (e.partsDisc || 0) + (e.laborDisc || 0) + (e.subDisc || 0); if (!d || e.total == null || e.lines > 1) continue; const t = e.total - (e.tax || 0) - (e.other || 0); if (Math.abs(t - e.lineRev) < 0.05) a++; else if (Math.abs(t - (e.lineRev - d)) < 0.05) b++; }
      if (a || b) net = a >= b;
    }
    rep.discountsNet = net;
    const canCost = has('partsCost') || has('laborCost');
    for (const e of inv) {
      e.disc = (e.partsDisc || 0) + (e.laborDisc || 0) + (e.subDisc || 0);
      if (net === false) { if (e.partsRev != null) e.partsRev -= e.partsDisc || 0; if (e.laborRev != null) e.laborRev -= e.laborDisc || 0; if (e.subRev != null) e.subRev -= e.subDisc || 0; }
      const own = e.partsRev != null || e.laborRev != null || e.subRev != null;
      e.rev = own ? (e.partsRev || 0) + (e.laborRev || 0) + (e.subRev || 0) : e.lineRev;
      const needP = e.partsRev && e.partsCost == null, needL = e.laborRev && e.laborCost == null;
      if (canCost && own && has('partsCost') && has('laborCost') && !needP && !needL) e.gp = e.rev - (e.partsCost || 0) - (e.laborCost || 0) - (e.subCost || 0);
      else if (e.gpUsd != null) e.gp = e.gpUsd;
      else if (e._pctRev) e.gp = e._pctGp;
      else { e.gp = null; if (canCost) rep.costMissing++; }
      e.partsGp = e.partsRev != null && e.partsCost != null ? e.partsRev - e.partsCost : null;
      e.laborGp = e.laborRev != null && e.laborCost != null ? e.laborRev - e.laborCost : null;
      if (has('laborCost') && e.laborRev > 0 && !e.laborCost) rep.zeroLaborCost++;
      if (has('partsCost') && e.partsRev > 0 && !e.partsCost) rep.zeroPartsCost++;
      if (e.rev < 0) rep.credits++;
    }
    inv.sort((a, b) => (b.date || 0) - (a.date || 0));
    rep.invoices = inv.length; rep.hasInvoice = keyed; rep.hasDate = has('date');
    rep.gpFrom = has('partsCost') && has('laborCost') ? 'costs' : has('gpUsd') ? 'gp$' : has('gpPct') ? 'gp%' : null;
    // If the file states its own GP%, see how often ours agrees.
    if (rep.gpFrom === 'costs' && has('gpPct')) { let n = 0, ok = 0; for (const e of inv) if (e._pctRev && e.gp != null && e.rev) { n++; if (Math.abs(e.gp / e.rev - e._pctGp / e._pctRev) <= 0.011) ok++; } rep.gpAgree = [ok, n]; }
    return { inv, rep, has };
  }
  const sum = (a, f) => a.reduce((s, e) => s + (e[f] || 0), 0);
  // Ratios use only rows where both sides are known, so a missing cost never reads as pure profit.
  const ratio = (a, n, d) => { let x = 0, y = 0, k = 0; for (const e of a) if (e[n] != null && e[d] != null) { x += e[n]; y += e[d]; k++; } return k && y > 0 ? x / y : null; };
  function stats(inv, t) {
    const floor = t.parts / 100, sales = sum(inv, 'rev'), pos = inv.filter(e => e.rev > 0).length;
    const s = { sales, count: inv.length, aro: pos ? sales / pos : null, gp: sum(inv, 'gp'), gpPct: ratio(inv, 'gp', 'rev'), partsPct: ratio(inv, 'partsGp', 'partsRev'), laborPct: ratio(inv, 'laborGp', 'laborRev'), elr: ratio(inv.filter(e => e.hours > 0), 'laborRev', 'hours'), hours: sum(inv, 'hours'), clocked: sum(inv, 'clocked'), disc: sum(inv, 'disc'), partsRev: sum(inv, 'partsRev'), laborRev: sum(inv, 'laborRev'), subRev: sum(inv, 'subRev') };
    s.discPct = sales + s.disc > 0 ? s.disc / (sales + s.disc) : null; s.hpi = pos && s.hours ? s.hours / pos : null;
    s.partsLeaks = inv.filter(e => e.partsRev > 0 && e.partsCost > 0 && 1 - e.partsCost / e.partsRev < floor - 1e-9).map(e => ({ e, pct: 1 - e.partsCost / e.partsRev, gap: e.partsCost / (1 - floor) - e.partsRev })).sort((a, b) => b.gap - a.gap);
    s.partsGap = s.partsLeaks.reduce((x, l) => x + l.gap, 0);
    s.laborLeaks = t.posted ? inv.filter(e => e.hours > 0 && e.laborRev != null && e.laborRev / e.hours < t.posted - 0.005).map(e => ({ e, rate: e.laborRev / e.hours, gap: e.hours * t.posted - e.laborRev })).sort((a, b) => b.gap - a.gap) : [];
    s.laborGap = s.laborLeaks.reduce((x, l) => x + l.gap, 0);
    s.discounted = inv.filter(e => e.disc > 0).sort((a, b) => b.disc - a.disc);
    return s;
  }
  function group(inv, f) { const m = new Map(); for (const e of inv) { const k = (e[f] || '').trim() || 'Not listed'; (m.get(k) || m.set(k, []).get(k)).push(e); } return [...m].map(([name, rows]) => ({ name, rows })); }
  function periods(inv) {
    const d = inv.filter(e => e.date); if (!d.length) return { unit: null, list: [] };
    const ts = d.map(e => e.date.getTime()); let lo = Infinity, hi = -Infinity; for (const x of ts) { if (x < lo) lo = x; if (x > hi) hi = x; }
    const week = (hi - lo) / 864e5 <= 70, start = x => week ? new Date(x.getFullYear(), x.getMonth(), x.getDate() - (x.getDay() + 6) % 7) : new Date(x.getFullYear(), x.getMonth(), 1);
    const m = new Map(); for (let x = start(new Date(lo)); x.getTime() <= hi; x = week ? new Date(x.getFullYear(), x.getMonth(), x.getDate() + 7) : new Date(x.getFullYear(), x.getMonth() + 1, 1)) m.set(x.getTime(), []);
    for (const e of d) m.get(start(e.date).getTime()).push(e);
    return { unit: week ? 'week' : 'month', list: [...m].map(([k, rows]) => ({ start: new Date(k), rows })) };
  }
  const PTOTAL = /^(grand |report |sub[ -]?)totals?\b|^totals?\s*(:|$|for\b|parts\b)|^page \d+/i, CORE = /\bcore\s+(charge|deposit|return|credit|exchange|refund)s?\b|^cores?$/i, NONUM = /^(misc|n\/?a|none|0+|[-–—]+|parts?)$/i;
  const idKey = x => String(x ?? '').trim().toUpperCase().replace(/^#?0*/, '');
  // basis says how to read a column just called "Cost" or "Price": 'each' or 'line'.
  function buildParts(file, map, basis = 'each') {
    const has = f => map[f] != null && map[f] >= 0, get = (r, f) => has(f) ? String(r[map[f]] ?? '').trim() : '';
    const rep = { read: file.body.length, skipped: 0, cores: 0, noFigures: 0, noPrice: 0, noCost: 0, noQty: 0, returns: 0, ask: false };
    const vague = f => has(f) && VAGUE.has(norm(file.headers[map[f]])), lines = [];
    const vc = vague('costEach') && !has('costTotal'), vs = vague('soldEach') && !has('soldTotal');
    for (const r of file.body) {
      const desc = get(r, 'desc'), num0 = get(r, 'num'), pn = NONUM.test(num0) ? '' : num0, first = r.find(x => x !== '') || '';
      if ((!desc && !pn) || PTOTAL.test(first) || PTOTAL.test(desc)) { rep.skipped++; continue; }
      if (CORE.test(desc)) { rep.cores++; continue; }
      let q = has('qty') ? num(get(r, 'qty')) : 1;
      const amt = (each, total, v) => { let x = num(get(r, total)); if (x == null) { x = num(get(r, each)); if (x != null && !(v && basis === 'line')) x *= Math.abs(q ?? 1); } return x != null && q < 0 ? -Math.abs(x) : x; };
      const cost = amt('costEach', 'costTotal', vc), sold = amt('soldEach', 'soldTotal', vs);
      if (!cost && !sold) { rep.noFigures++; continue; }
      if (sold == null) { rep.noPrice++; continue; }
      if (q == null) { q = 1; rep.noQty++; }
      if ((vc || vs) && Math.abs(q) !== 1) rep.ask = true;
      if (sold < 0 || q < 0) { rep.returns++; q = -Math.abs(q); }
      const known = !!cost; if (!known) rep.noCost++;
      lines.push({ name: desc || pn, num: pn, q, cost: known ? cost : null, sold, known, invoice: get(r, 'invoice') });
    }
    rep.lines = lines.length; return { lines, rep, has };
  }
  function partStats(lines, target) {
    const fl = target / 100, m = new Map();
    for (const l of lines) {
      const k = l.num ? 'n' + l.num.toUpperCase().replace(/[^A-Z0-9]/g, '') : 'd' + norm(l.name);
      let p = m.get(k); if (!p) m.set(k, p = { name: l.name, num: l.num, q: 0, kq: 0, cost: 0, kSold: 0, sold: 0, known: 0, lines: 0, inv: new Set() });
      p.lines++; p.q += l.q; p.sold += l.sold; if (l.invoice) p.inv.add(l.invoice);
      if (l.known) { p.known++; p.kq += l.q; p.cost += l.cost; p.kSold += l.sold; }
    }
    const parts = [...m.values()]; let cost = 0, kSold = 0, sold = 0, gap = 0, under = 0;
    for (const p of parts) {
      p.margin = p.known && p.kSold > 0 ? (p.kSold - p.cost) / p.kSold : null;
      p.gap = p.known && p.cost > 0 ? Math.max(0, p.cost / (1 - fl) - p.kSold) : 0; if (p.gap < 0.005) p.gap = 0;
      p.paidEach = p.known && p.kq > 0 ? p.cost / p.kq : null; p.soldEach = p.known ? (p.kq > 0 ? p.kSold / p.kq : null) : p.q > 0 ? p.sold / p.q : null;
      cost += p.cost; kSold += p.kSold; sold += p.sold; gap += p.gap; if (p.gap) under++;
    }
    const losses = lines.filter(l => l.known && l.q > 0 && l.cost - l.sold > 0.005).map(l => ({ ...l, loss: l.cost - l.sold })).sort((a, b) => b.loss - a.loss);
    return { parts, sold, kSold, cost, margin: kSold > 0 ? (kSold - cost) / kSold : null, gap, under, losses, lost: losses.reduce((x, l) => x + l.loss, 0) };
  }
  // Compare with the invoice file, on invoice numbers found in both.
  function crossCheck(lines, inv) {
    const a = new Map(), b = new Map();
    for (const l of lines) if (l.invoice) a.set(idKey(l.invoice), (a.get(idKey(l.invoice)) || 0) + l.sold);
    for (const e of inv) if (e.id && e.partsRev != null) b.set(idKey(e.id), (b.get(idKey(e.id)) || 0) + e.partsRev);
    let n = 0, x = 0, y = 0; for (const [k, v] of a) if (b.has(k)) { n++; x += v; y += b.get(k); }
    return { listed: a.size, both: n, parts: x, invoices: y };
  }
  return { PARTS, PALIAS, partsReady, isParts, buildParts, partStats, crossCheck, FIELDS, MONEYISH, decode, parse, automap, build, stats, group, periods, num, date, norm };
})();
if (typeof module !== 'undefined') module.exports = M1;
