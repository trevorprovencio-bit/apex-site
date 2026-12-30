// Made-up shop, in the column layout of Mitchell 1's Invoice Summary report.
function sampleCSV() {
  let s = 42; const R = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648, P = a => a[Math.floor(R() * a.length)];
  const H = ['Scheduled','Promised','Invoiced','Type','Work Order #','Invoice #','Service Advisor','Technician','Mileage In','Mileage Out','Total','Parts Total','Labor Total','Sublet Total','Parts Discount','Labor Discount','Sublet Discount','Parts Cost','Labor Cost','Sublet Cost','GP%','Labor Hours','Labor Hours Credit','Other Charge','Taxes All','File As','Year','Make','Model'];
  const V = [['Honda','Accord'],['Ford','F-150'],['Toyota','Camry'],['Subaru','Outback'],['Chevrolet','Silverado'],['Honda','CR-V'],['Nissan','Altima'],['Toyota','Tacoma'],['Jeep','Wrangler'],['Mazda','CX-5']];
  const T = { Luis: .93, Dana: 1.0, Marco: .97 }, A = { 'Kim R.': 1, 'Pat S.': .9 }, out = [H]; let n = 15210;
  const f = x => x.toFixed(2);
  for (let d = new Date(2026, 8, 1); d <= new Date(2026, 10, 30); d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
    if (d.getDay() === 0 || d.getDay() === 6) continue;
    for (let i = 0, k = 4 + Math.floor(R() * 4); i < k; i++) {
      const tech = P(Object.keys(T)), adv = P(Object.keys(A)), v = P(V), ds = `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`;
      const hrs = Math.round((.6 + R() * 3.6) * 10) / 10, rate = 165 * T[tech] * (R() < .2 ? .72 : R() < .5 ? .9 : 1);
      const cost = R() < .14 ? 0 : 25 + R() * R() * 520, mg = cost > 260 && R() < .45 ? .09 + R() * .2 : .4 + R() * .18;
      const ld = R() < .16 * (adv === 'Pat S.' ? 2 : 1) ? Math.round(hrs * rate * .1) : 0, pt = cost / (1 - mg), lt = hrs * rate - ld, sub = R() < .06 ? 80 + R() * 120 : 0;
      const pc = cost, lc = hrs * 52, sc = sub * .8, rev = pt + lt + sub, oc = Math.min(45, lt * .06), tax = pt * .0825;
      out.push([ds, ds, ds, 'Invoice', n, n, adv, tech, '', '', f(rev + oc + tax), f(pt), f(lt), f(sub), '0.00', f(ld), '0.00', f(pc), f(lc), f(sc), f((rev - pc - lc - sc) / rev * 100) + '%', hrs.toFixed(1), '0.0', f(oc), f(tax), `Sample customer ${n - 15209}`, String(2009 + Math.floor(R() * 15)), v[0], v[1]]); n++;
    }
  }
  return out.map(r => r.join(',')).join('\r\n');
}
// Part lines for the same made-up invoices. They add up to each invoice's parts sales and cost.
function samplePartsCSV() {
  let s = 7; const R = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  const C = [['OF-1042', 'Oil filter', 7], ['WB-2200', 'Wiper blades', 19, 2], ['CF-3310', 'Cabin air filter', 14], ['AF-3105', 'Engine air filter', 17], ['SP-4406', 'Spark plugs', 9, 4], ['OL-0530', 'Synthetic oil, quart', 6.5, 5], ['BP-5120', 'Front brake pads', 52], ['BP-5121', 'Rear brake pads', 46], ['RT-5210', 'Brake rotors', 48, 2], ['TH-6110', 'Thermostat', 24], ['BT-7024', 'Battery', 118], ['O2-8111', 'Oxygen sensor', 76], ['WP-6120', 'Water pump', 92], ['RD-6300', 'Radiator', 165], ['ST-7200', 'Starter', 148], ['AL-7300', 'Alternator', 214], ['SA-9120', 'Strut assemblies', 124, 2], ['CC-8800', 'Catalytic converter', 345]];
  const out = [['Invoice #', 'Part Number', 'Description', 'Qty', 'Unit Cost', 'Unit Price', 'Ext Cost', 'Ext Price']], f = x => x.toFixed(2);
  for (const line of sampleCSV().split('\r\n').slice(1)) {
    const c = line.split(','), id = c[5]; let sold = Math.round(c[11] * 100), left = Math.round(c[17] * 100), pick = []; if (!left) continue;
    const near = x => C.reduce((a, b) => Math.abs((b[3] || 1) * b[2] * 100 - x) < Math.abs((a[3] || 1) * a[2] * 100 - x) ? b : a);
    while (left > 6000 && pick.length < 2) { const p = near(left * (.35 + R() * .3)), k = Math.round((p[3] || 1) * p[2] * 100); if (k >= left * .85 || pick.some(x => x[0] === p)) break; pick.push([p, k]); left -= k; }
    const last = near(left), same = pick.find(x => x[0] === last); if (same) same[1] += left; else pick.push([last, left]);
    const cost = pick.reduce((a, x) => a + x[1], 0), w = pick.map(x => x[1] * (.85 + R() * .3)), W = w.reduce((a, b) => a + b, 0); let rest = sold;
    pick.forEach(([p, k], i) => { const v = i === pick.length - 1 ? rest : Math.round(sold * w[i] / W), q = p[3] || 1; rest -= v; out.push([id, p[0], `"${p[1]}"`, q, f(k / q / 100), f(v / q / 100), f(k / 100), f(v / 100)]); });
  }
  return out.map(r => r.join(',')).join('\r\n');
}
if (typeof module !== 'undefined') module.exports = Object.assign(sampleCSV, { parts: samplePartsCSV });
