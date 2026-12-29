// Tanı: iddaa uç noktalarının yapısını loglara yazar (geçici).
const BASE = 'https://sportsbookv2.iddaa.com/sportsbook/';
const H = { 'User-Agent': 'Mozilla/5.0 (kisisel oran takip)', Accept: 'application/json', Origin: 'https://www.iddaa.com', Referer: 'https://www.iddaa.com/' };
async function get(p) {
  const t0 = Date.now();
  const r = await fetch(BASE + p, { headers: H });
  const txt = await r.text();
  console.log(`\n### ${p} -> HTTP ${r.status}, ${txt.length} bayt, ${Date.now() - t0} ms`);
  let j; try { j = JSON.parse(txt); } catch { console.log(txt.slice(0, 500)); return null; }
  console.log('üst anahtarlar:', Object.keys(j), 'isSuccess:', j.isSuccess, 'message:', j.message);
  return j;
}
const short = (o, n = 1500) => JSON.stringify(o).slice(0, n);
const comps = await get('competitions');
if (comps) {
  const d = comps.data; console.log('competitions adet:', Array.isArray(d) ? d.length : typeof d);
  if (Array.isArray(d)) { const si = {}; d.forEach((c) => (si[c.si] = (si[c.si] || 0) + 1)); console.log('si dağılımı:', si); console.log('örnek:', short(d.slice(0, 4))); }
}
const mc = await get('get_market_config');
if (mc) { const m = mc.data?.m || {}; const k = Object.keys(m); console.log('market config adet:', k.length); console.log('örnek:', short(k.slice(0, 12).map((x) => [x, m[x]]), 3000)); }
const ev = await get('events?st=1&type=0&version=0');
let first = null;
if (ev) {
  const d = ev.data; console.log('data anahtarları:', d && Object.keys(d));
  const list = d?.events || []; console.log('events adet:', list.length);
  const sid = {}, mk = {}, keys = {}; let outs = 0, minD = Infinity, maxD = 0, wodd = 0, oddN = 0;
  for (const e of list) {
    sid[e.sid] = (sid[e.sid] || 0) + 1; Object.keys(e).forEach((k) => (keys[k] = (keys[k] || 0) + 1));
    minD = Math.min(minD, e.d); maxD = Math.max(maxD, e.d);
    for (const m of e.m || []) { const k = `${m.t}_${m.st}`; mk[k] = (mk[k] || 0) + 1; for (const o of m.o || []) { outs++; if (o.wodd != null) wodd++; if (o.odd != null) oddN++; } }
  }
  console.log('event alanları:', keys); console.log('sid dağılımı:', sid);
  console.log('tarih aralığı:', new Date(minD * 1000).toISOString(), '→', new Date(maxD * 1000).toISOString());
  console.log('toplam sonuç:', outs, 'odd dolu:', oddN, 'wodd dolu:', wodd);
  console.log('pazar sayıları:', short(Object.entries(mk).sort((a, b) => b[1] - a[1]), 2500));
  first = list.find((e) => (e.m || []).length > 5) || list[0];
  console.log('örnek maç:', short(first, 4000));
  console.log('ek data alanları:', short(Object.fromEntries(Object.entries(d || {}).filter(([k]) => k !== 'events')), 800));
}
if (first) {
  const det = await get('event/' + first.i);
  if (det) {
    const d = det.data; console.log('detay data anahtarları:', d && Object.keys(d));
    const ms = d?.m || []; const mk = {}; let outs = 0; ms.forEach((m) => { const k = `${m.t}_${m.st}`; mk[k] = (mk[k] || 0) + 1; outs += (m.o || []).length; });
    console.log('detay pazar adet:', ms.length, 'sonuç:', outs); console.log('detay pazarlar:', short(mk, 2500)); console.log('detay örnek:', short(d, 2500));
  }
}
for (const p of ['events?st=1&type=1&version=0', 'highlighted-events?st=1&type=0&version=0']) { const j = await get(p); if (j) console.log(short(j.data, 600)); }
