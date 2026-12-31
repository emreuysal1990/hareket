// Takım modeli ve geçmiş testleri.
//
// Her lig için geçmiş maçlar tarih sırasıyla okunur; her takımın Elo puanı, oranlardan beslenen
// ikinci bir Elo ("oran Elo") ve son maç formu tutulur. Bunlardan Poisson gol dağılımıyla
// MS 1/0/2 ve 2,5 Alt/Üst ihtimali çıkarılır.
//
// 2025 maçlarında hangi yöntemin (piyasa, Poisson, Dixon-Coles, oran Elo, kalibrasyon) ve
// hangi ağırlığın en düşük Brier hatası verdiği seçilir; 2026 ve sonrası yalnızca ölçüm içindir.
//
// Çıktılar (veri/model/):
//   tahmin.json  bültendeki maçlar için model ihtimalleri ve takım formu
//   rapor.json   yöntem karşılaştırması, kalibrasyon, oran bantları
//   hareket.json açılış -> kapanış hareketi testi için sade satırlar (football-data + iddaa arşivi)

import { oku, yaz } from './ortak.mjs';
import { ligKodu } from './ligler.mjs';
import { benzerlik } from './eslesme.mjs';

const t0 = Date.now();
// Deneme için: MODEL_SIMDI=ISO tarih, MODEL_BULTEN=veri içindeki başka bir dosya
const SIMDI = process.env.MODEL_SIMDI ? Date.parse(process.env.MODEL_SIMDI) : Date.now();
const sum = (a) => a.reduce((v, x) => v + x, 0);
const clip = (x, a, b) => Math.min(b, Math.max(a, x));
const valid = (o) => Number.isFinite(o) && o > 1 && o < 10000;
const r4 = (x) => Math.round(x * 10000) / 10000;
const gun = (t) => new Date(+t + 3 * 3600e3).toISOString().slice(0, 10);

function norm(a) {
  if (!a.length || !a.every(valid)) return null;
  const x = a.map((o) => 1 / o), s = sum(x);
  return x.map((z) => z / s);
}
// m = 0: MS (0 ev, 1 beraberlik, 2 deplasman); m = 1: 2,5 (0 Üst, 1 Alt)
function sonucIdx(h, a, m) {
  if (!Number.isInteger(h) || !Number.isInteger(a)) return -1;
  return m ? (h + a > 2 ? 0 : 1) : h > a ? 0 : h === a ? 1 : 2;
}
function goal(h, a) {
  const pois = (l) => { const x = [Math.exp(-l)]; for (let i = 1; i <= 16; i++) x.push((x[i - 1] * l) / i); return x; };
  const p = [0, 0, 0], u = [0, 0], aa = pois(a);
  pois(h).forEach((x, i) => aa.forEach((y, j) => { p[i > j ? 0 : i === j ? 1 : 2] += x * y; u[i + j > 2 ? 0 : 1] += x * y; }));
  return [p, u].map((v) => v.map((x) => x / sum(v)));
}
// Düşük skor düzeltmesi (sabit rho). 0-0, 1-1, 1-0, 0-1 hücreleri 2,5 altında kaldığı için A/Ü değişmez.
function dc(h, a, rho = -0.08) {
  const [p, u] = goal(h, a), x = h * a * Math.exp(-h - a) * rho;
  return [[p[0] + x, p[1] - 2 * x, p[2] + x], u];
}
function form(t, n = 10, home = null) {
  const g = t.games.filter((x) => home === null || x.home === home).slice(-n);
  return { n: g.length, pts: sum(g.map((x) => x.pts)), gf: sum(g.map((x) => x.gf)), ga: sum(g.map((x) => x.ga)), seq: g.map((x) => (x.pts === 3 ? 'G' : x.pts ? 'B' : 'M')).join('') };
}
const mix = (p, q, w) => p.map((x, i) => x * (1 - w) + q[i] * w);
const loss = (p, k) => sum(p.map((v, i) => (v - Number(i === k)) ** 2));
const power = (a, t) => { const v = a.map((x) => x ** t), s = sum(v); return v.map((x) => x / s); };
function predict(r, [kind, w]) {
  if (kind === 'scale') return power(r.p, w);
  return kind === 'market' ? r.p : mix(r.p, r[kind] || r.q, w);
}

function engine() {
  const teams = new Map(), seen = new Set(), records = [];
  let count = 0, H = 90, A = 72;
  const team = (n) => { if (!teams.has(n)) teams.set(n, { games: [], elo: 1500, oe: 1500 }); return teams.get(n); };
  function estimate(h, a) {
    const x = team(h), y = team(a), f = form(x, 20), g = form(y, 20), l = form(x, 10, true), r = form(y, 10, false);
    if (Math.min(f.n, g.n) < 8) return null;
    const home = H / (60 + count), away = A / (60 + count), avg = (home + away) / 2;
    const rate = (t, v, k, base) => ((t[k] + 8 * avg) / (t.n + 8) / avg) * 0.65 + ((v[k] + 5 * base) / (v.n + 5) / base) * 0.35;
    const edge = clip((x.elo - y.elo) / 1600, -0.22, 0.22);
    const lh = clip(home * rate(f, l, 'gf', home) * rate(g, r, 'ga', home) * Math.exp(edge), 0.2, 4);
    const la = clip(away * rate(g, r, 'gf', away) * rate(f, l, 'ga', away) * Math.exp(-edge), 0.2, 4);
    const shift = clip((x.oe - y.oe) / 1600, -0.22, 0.22) - edge;
    return { ps: goal(lh, la), dc: dc(lh, la), oe: dc(clip(lh * Math.exp(shift), 0.2, 4), clip(la * Math.exp(-shift), 0.2, 4)), lh, la, x, y };
  }
  function read(rows, cut, kayit) {
    let batch = [], last = '';
    const update = () => {
      for (const raw of batch) {
        const [d, h, a, i, j] = raw;
        const x = team(h), y = team(a);
        const delta = 20 * ((i > j ? 1 : i === j ? 0.5 : 0) - 1 / (1 + 10 ** ((y.elo - x.elo) / 400)));
        const pr = norm([raw[21], raw[22], raw[23]]);
        if (pr) { const ch = 32 * (pr[0] + pr[1] / 2 - 1 / (1 + 10 ** ((y.oe - x.oe - 55) / 400))); x.oe += ch; y.oe -= ch; }
        x.elo += delta; y.elo -= delta;
        x.games.push({ home: true, gf: i, ga: j, pts: i > j ? 3 : i === j ? 1 : 0, d });
        y.games.push({ home: false, gf: j, ga: i, pts: j > i ? 3 : i === j ? 1 : 0, d });
        H += i; A += j; count++;
      }
      batch = [];
    };
    for (const row of [...rows].sort((p, q) => (p[0] < q[0] ? -1 : p[0] > q[0] ? 1 : 0))) {
      const [d, h, a, i, j] = row, id = d + '|' + h + '|' + a;
      if (d >= cut || !h || !a || seen.has(id) || !Number.isInteger(i) || !Number.isInteger(j)) continue;
      seen.add(id);
      if (d !== last) { update(); last = d; }
      batch.push(row);
      if (!kayit || d < '2025-01-01') continue;
      const e = estimate(h, a);
      if (!e) continue;
      for (let m = 0; m < 2; m++) {
        const o = m ? [row[24], row[25]] : [row[21], row[22], row[23]];
        const p = norm(o);
        if (!p) continue;
        records.push({ d, m, o, p, q: e.ps[m], dc: e.dc[m], oe: e.oe[m], k: sonucIdx(i, j, m) });
      }
    }
    update();
  }
  return { read, estimate, team, teams, records, get count() { return count; } };
}

function compare(a, c) {
  if (!a.length) return { bs: null, ll: null };
  let bs = 0, ll = 0;
  for (const r of a) { const p = predict(r, c); bs += loss(p, r.k); ll -= Math.log(Math.max(1e-12, p[r.k])); }
  return { bs: bs / a.length, ll: ll / a.length };
}
function audit(records, m) {
  const rows = records.filter((x) => x.m === m);
  const train = rows.filter((x) => x.d < '2026-01-01'), test = rows.filter((x) => x.d >= '2026-01-01');
  const choices = [['market', 0], ...['q', 'dc', 'oe'].flatMap((k) => [0.05, 0.15, 0.3, 0.5, 1].map((t) => [k, t])), ...[0.9, 0.95, 1.05, 1.1].map((t) => ['scale', t])];
  const scores = choices.map((c) => ({ c, fit: compare(train, c).bs }));
  let sel = scores[0];
  if (train.length >= 300) for (const s of scores) if (s.fit < sel.fit - 1e-9) sel = s;
  const choice = sel.c;
  const bench = [...new Set([...scores.filter((x) => x.c[1] === 1 || x.c[0] === 'market'), sel])]
    .map((x) => { const t = compare(test, x.c); return { c: x.c, fit: x.fit, bs: t.bs, ll: t.ll }; });
  const bands = Array.from({ length: 6 }, () => ({ n: 0, win: 0, net: 0 }));
  const bins = Array.from({ length: 10 }, () => ({ n: 0, win: 0, exp: 0 }));
  const q80 = [0, 0], q70 = [0, 0];
  for (const r of test) {
    const q = predict(r, choice);
    r.o.forEach((o, i) => {
      const win = +(i === r.k);
      const b = bins[Math.min(9, Math.floor(q[i] * 10))]; b.n++; b.win += win; b.exp += q[i];
      // 1,40-1,99 arası 0,10'luk bantlar
      const g = bands[Math.floor(Math.round(o * 100) / 10) - 14];
      if (!g) return;
      g.n++; g.win += win; g.net += (win ? o : 0) - 1;
      if (o < 1.8 && q[i] >= 0.8) { q80[0]++; q80[1] += win; }
      if (o < 1.8 && q[i] >= 0.7) { q70[0]++; q70[1] += win; }
    });
  }
  return { choice, bench, base: compare(test, choices[0]).bs, brier: compare(test, choice).bs, n: test.length, train: train.length, bands, bins: bins.map((b) => ({ n: b.n, win: b.win, exp: r4(b.exp) })), qn: q80[0], qw: q80[1], q70n: q70[0], q70w: q70[1] };
}

async function main() {
  const dizin = await oku('benzer/dizin.json', null);
  const bulten = await oku(process.env.MODEL_BULTEN || 'oranlar.json', null);
  if (!dizin || !bulten) { console.log('Model: veri yok, atlandı.'); return; }
  const bugun = gun(SIMDI);
  const motor = {}, tumKayit = [], hareketFd = [], ligAdlari = [];
  const ligNo = (ad) => { let i = ligAdlari.indexOf(ad); if (i < 0) { ligAdlari.push(ad); i = ligAdlari.length - 1; } return i; };

  // Ana ligler (football-data)
  for (const [kod, l] of Object.entries(dizin.ligler || {})) {
    const d = await oku(`benzer/${kod}.json`, null);
    if (!d || !d.maclar || !d.maclar.length) continue;
    const en = engine();
    en.read(d.maclar, bugun, true);
    motor[kod] = { en, fd: true, ad: l.ad };
    tumKayit.push(...en.records);
    const li = ligNo(l.ad);
    // Hareket testi: 2025'ten beri açılışa yakın oran -> kapanış
    for (const r of d.maclar) {
      if (r[0] < '2025-01-01' || r[0] >= bugun || !Number.isInteger(r[3])) continue;
      for (let m = 0; m < 2; m++) {
        const ac = m ? [r[24], r[25]] : [r[21], r[22], r[23]];
        const kp = m ? [r[10], r[11]] : [r[7], r[8], r[9]];
        if (!norm(ac) || !norm(kp)) continue;
        if (ac.every((v, i) => v === kp[i])) continue; // ayrı kapanış yok
        hareketFd.push([li, r[0], m, sonucIdx(r[3], r[4], m), ...ac, ...kp]);
      }
    }
  }
  // Diğer ligler: sistemin kendi iddaa arşivi (yalnızca model, birleştirme yok)
  for (const [ln, x] of Object.entries(dizin.iddaa || {})) {
    if (ligKodu(ln)) continue;
    const d = await oku(`benzer/${x.dosya}.json`, null);
    if (!d || !d.maclar || d.maclar.length < 40) continue;
    const en = engine();
    en.read(d.maclar, bugun, false);
    motor['i:' + ln] = { en, fd: false, ad: ln };
  }

  const rapor = { guncelleme: new Date().toISOString(), pazar: [0, 1].map((m) => audit(tumKayit, m)), ligSayisi: Object.values(motor).filter((x) => x.fd).length, macSayisi: sum(Object.values(motor).filter((x) => x.fd).map((x) => x.en.count)) };

  // Bültendeki maçlar için tahmin
  const tahmin = { guncelleme: rapor.guncelleme, ev: {} };
  let denenen = 0, bulunan = 0;
  const sinir = gun(SIMDI - 400 * 86400e3);
  for (const [id, ev] of Object.entries(bulten.events || {})) {
    if (!ev.ln || Date.parse(ev.d) < SIMDI - 6 * 3600e3) continue;
    const kod = ligKodu(ev.ln);
    const mo = kod ? motor[kod] : motor['i:' + ev.ln];
    if (!mo) continue;
    denenen++;
    const adaylar = [...mo.en.teams.entries()].filter(([, t]) => t.games.length && t.games[t.games.length - 1].d >= sinir);
    const bul = (ad) => {
      let en = null, ep = 0;
      for (const [n] of adaylar) { const p = benzerlik(ad, n); if (p > ep) { ep = p; en = n; } }
      return ep >= 0.6 ? en : null;
    };
    const h = bul(ev.h), a = bul(ev.a);
    if (!h || !a || h === a) continue;
    const e = mo.en.estimate(h, a);
    if (!e) continue;
    bulunan++;
    const tk = (t, ad, home) => {
      const f20 = form(t, 20), f10 = form(t, 10), f5 = form(t, 5), saha = form(t, 10, home);
      return { ad, elo: Math.round(t.elo), oe: Math.round(t.oe), son5: f5.seq, p10: f10.pts, n10: f10.n, gf20: f20.gf, ga20: f20.ga, n20: f20.n, sgf: saha.gf, sga: saha.ga, sn: saha.n, son: t.games[t.games.length - 1].d };
    };
    const yuv = (arr) => arr.map((v) => v.map(r4));
    tahmin.ev[id] = { fd: mo.fd, lh: r4(e.lh), la: r4(e.la), ps: yuv(e.ps), dc: yuv(e.dc), oe: yuv(e.oe), t: [tk(e.x, h, true), tk(e.y, a, false)] };
  }

  // iddaa arşivi hareket satırları (bayi açılış -> kapanış, sonucu olanlar)
  const hareketId = [];
  const adizin = await oku('arsiv/dizin.json', { gunler: {} });
  for (const g of Object.keys(adizin.gunler || {}).sort()) {
    if (g >= bugun) continue;
    const a = await oku(`arsiv/${g}.json`, null);
    if (!a) continue;
    for (const ev of Object.values(a.events || {})) {
      if (!ev.s || !ev.m) continue;
      const li = ligNo(ev.ln || 'Diğer');
      for (let m = 0; m < 2; m++) {
        const pz = ev.m[m ? '2_101_2.5' : '1_1_'];
        if (!pz) continue;
        const ad = m ? ['Üst', 'Alt'] : ['1', '0', '2'];
        const rec = ad.map((n) => pz[n]);
        if (rec.some((x) => !x)) continue;
        const ac = rec.map((x) => x[1] ?? x[0]), kp = rec.map((x) => x[3] ?? x[2]);
        if (!norm(ac) || !norm(kp)) continue;
        hareketId.push([li, g, m, sonucIdx(ev.s[0], ev.s[1], m), ...ac, ...kp]);
      }
    }
  }

  await yaz('model/rapor.json', rapor);
  await yaz('model/tahmin.json', tahmin);
  await yaz('model/hareket.json', { guncelleme: rapor.guncelleme, ligler: ligAdlari, sutunlar: ['lig', 'tarih', 'pazar(0 MS,1 A/Ü)', 'sonuç', 'açılış oranları...', 'kapanış oranları...'], fd: hareketFd, iddaa: hareketId });
  console.log(`Model: ${rapor.ligSayisi} ana lig, ${rapor.macSayisi} maç; seçim MS=${rapor.pazar[0].choice.join(' ')} A/Ü=${rapor.pazar[1].choice.join(' ')}; bülten ${bulunan}/${denenen} maç eşleşti; hareket ${hareketFd.length}+${hareketId.length} satır. ${((Date.now() - t0) / 1000).toFixed(1)} sn.`);
}

main().catch((e) => { console.error(e.stack || e); process.exit(1); });
