'use strict';
/* Tie every Petromin branch to its BE# from the copied station list, and find the ones on the Permanent Closed list.
   plan() only reads. Exact matches (same BE#, or the same name once) are applied; anything unclear is reported and saved only if the office accepts it. */
const SHEETS = ['PE Stations List', 'Diesel Stations List', 'Permanent Closed Stations'], CLOSED = 'Permanent Closed Stations';
const STOP = new Set(['station', 'petromin', 'express', 'branch', 'the', 'road', 'rd', 'street', 'st', 'center', 'centre']);
const toks = s => String(s || '').toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]+/g, ' ').trim().split(' ').filter(t => t && !STOP.has(t));
const key = s => toks(s).join(' ');
const iso = v => { const n = +v; return isFinite(n) && n > 20000 && n < 80000 ? new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 864e5).toISOString().slice(0, 10) : ''; };
function score(a, b) {
  const x = new Set(toks(a)), y = new Set(toks(b)); if (!x.size || !y.size) return 0;
  const inter = [...x].filter(t => y.has(t)).length; if (!inter) return 0;
  if (key(a) === key(b)) return 1;
  if (inter === x.size || inter === y.size) return 0.8;
  return inter / (x.size + y.size - inter);
}
/* raw = rows of the copied file [{sheet,row,vals}] */
function codeMap(raw) {
  const codes = new Map(), open = new Set();
  for (const r of raw) if (SHEETS.includes(r.sheet) && r.row > 1) {
    const code = String(r.vals[0] || '').trim(), name = String(r.vals[1] || '').trim();
    if (!/^\d+$/.test(code) || !name) continue;
    const closed = r.sheet === CLOSED; if (!closed) open.add(code);
    if (!codes.has(code) || !closed) codes.set(code, { code, name, closed, closedOn: closed ? iso(r.vals[12]) : '' });
  }
  for (const c of codes.values()) if (c.closed && open.has(c.code)) c.closed = false;   /* on both lists: treat as open, the office can check */
  return codes;
}
/* branches = [{b, where:'station'|'nested'}] for one customer; jobs = count of jobs per branch id */
function plan(branches, raw, jobs) {
  const codes = codeMap(raw), list = [...codes.values()], out = { exact: [], unclear: [], none: [], has: 0, close: [], codes: codes.size };
  const stationCodes = new Map(branches.filter(x => x.where === 'station' && /^\d+$/.test(String(x.b.num || ''))).map(x => [String(x.b.num), x.b]));
  const byName = new Map(); for (const c of list) { const k = key(c.name); (byName.get(k) || byName.set(k, []).get(k)).push(c); }
  const need = (b, be, info) => { const c = codes.get(be.slice(3)); if (c && c.closed && !b.closed) out.close.push(Object.assign({ id: b.id, name: b.name, be, closedOn: c.closedOn, jobs: (jobs && jobs[b.id]) || 0 }, info || {})); };
  for (const { b, where } of branches) {
    if (b.be) { out.has++; need(b, String(b.be)); continue; }
    if (where === 'station') {
      const n = String(b.num || ''), c = codes.get(n);
      if (/^\d+$/.test(n) && c) { const be = 'BE-' + n; out.exact.push({ id: b.id, name: b.name, be, how: 'code', closed: c.closed }); need(b, be); } else out.none.push({ id: b.id, name: b.name, why: 'its code is not on the BE# lists' });
      continue;
    }
    /* an older branch saved on the customer: match by name, never by guess */
    const k = key(b.name), same = k ? byName.get(k) || [] : [];
    const taken = c => stationCodes.has(c.code) ? stationCodes.get(c.code) : null;
    if (same.length === 1 && !taken(same[0])) { const be = 'BE-' + same[0].code; out.exact.push({ id: b.id, name: b.name, be, how: 'name', closed: same[0].closed }); need(b, be, { how: 'name' }); continue; }
    const byNum = /^\d+$/.test(String(b.num || '')) && codes.get(String(b.num)) ? [codes.get(String(b.num))] : [];
    const cands = new Map(); same.forEach(c => cands.set(c.code, { c, s: 1 })); byNum.forEach(c => { if (!cands.has(c.code)) cands.set(c.code, { c, s: Math.max(0.5, score(b.name, c.name)) }); });
    for (const c of list) { const s = score(b.name, c.name); if (s >= 0.5 && !cands.has(c.code)) cands.set(c.code, { c, s }); }
    const top = [...cands.values()].sort((a, z) => z.s - a.s).slice(0, 4);
    if (!top.length) out.none.push({ id: b.id, name: b.name, why: 'no station with a similar name' });
    else out.unclear.push({ id: b.id, name: b.name, num: b.num || '', cands: top.map(x => { const t = taken(x.c); return { be: 'BE-' + x.c.code, name: x.c.name, score: Math.round(x.s * 100), closed: x.c.closed, dup: t ? t.id + ' ' + t.name : '' }; }) });
  }
  return out;
}
module.exports = { plan, codeMap, key, score, SHEETS };
