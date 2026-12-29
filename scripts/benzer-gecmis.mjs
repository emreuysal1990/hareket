// Benzer oranlı maçlar için geçmiş + arşivdeki maçlara sonuç ekleme.
//
// 1) football-data.co.uk'tan 22 ligin son sezonlarını indirir (skor, ilk yarı skoru, oranlar).
//    Her maç için kapanış ortalama oranlarından marjı arındırılmış ihtimaller hesaplanır
//    (p1, p0, p2, 2,5 Üst ihtimali). Böylece iddaa oranlarıyla karşılaştırılabilir olur.
//    Çıktı: veri/benzer/{lig}.json, veri/benzer/dizin.json
// 2) Arşivdeki (30 Eylül 2026'dan beri) maçları football-data sonuçlarıyla eşleştirip skorları yazar.
//
// Günde bir çalışması yeterli (football-data sonuçları haftada birkaç kez günceller).

import { oku, yaz } from './ortak.mjs';
import { LIGLER, ligKodu } from './ligler.mjs';

const FD = 'https://www.football-data.co.uk/mmz4281/';
const SEZON_SAYISI = Number(process.env.SEZON_SAYISI || 8);
const ZORLA = /^(1|true|evet)$/i.test(process.env.ZORLA || '');

function sezonlar(simdi = new Date()) {
  const y = simdi.getUTCMonth() >= 6 ? simdi.getUTCFullYear() : simdi.getUTCFullYear() - 1;
  const out = [];
  for (let k = SEZON_SAYISI - 1; k >= 0; k--) {
    const a = (y - k) % 100, b = (y - k + 1) % 100;
    out.push(String(a).padStart(2, '0') + String(b).padStart(2, '0'));
  }
  return out;
}

function csvSatirlari(metin) {
  const out = [];
  let alan = '', satir = [], tirnak = false;
  for (let i = 0; i < metin.length; i++) {
    const c = metin[i];
    if (tirnak) { if (c === '"') { if (metin[i + 1] === '"') { alan += '"'; i++; } else tirnak = false; } else alan += c; }
    else if (c === '"') tirnak = true;
    else if (c === ',') { satir.push(alan); alan = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && metin[i + 1] === '\n') i++;
      satir.push(alan); alan = '';
      if (satir.length > 1 || satir[0] !== '') out.push(satir);
      satir = [];
    } else alan += c;
  }
  if (alan || satir.length) { satir.push(alan); out.push(satir); }
  return out;
}

const sayi = (x) => { const v = Number(x); return Number.isFinite(v) ? v : null; };
const oranMi = (x) => { const v = sayi(x); return v && v > 1 ? v : null; };
function ihtimal(oranlar) {
  if (oranlar.some((o) => !o)) return null;
  const ters = oranlar.map((o) => 1 / o);
  const t = ters.reduce((a, b) => a + b, 0);
  return ters.map((x) => Math.round((x / t) * 1000) / 1000);
}
function tarih(s) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(String(s || '').trim());
  if (!m) return null;
  const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
}

async function indir(url) {
  for (let d = 1; d <= 3; d++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'oran-hareketleri (kisisel)' }, signal: AbortSignal.timeout(30000) });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.text();
    } catch (e) { if (d === 3) throw e; await new Promise((r) => setTimeout(r, 1500 * d)); }
  }
}

// Bir sezon dosyasını sade satırlara çevir:
// [tarih, ev, dep, evGol, depGol, evİY, depİY, p1, p0, p2, pÜst2.5]
function sezonuCoz(metin) {
  const satirlar = csvSatirlari(metin.replace(/^\uFEFF/, ''));
  const bas = satirlar.shift() || [];
  const ix = Object.fromEntries(bas.map((b, i) => [b.trim(), i]));
  const al = (s, ad) => (ad in ix ? s[ix[ad]] : undefined);
  const ilk = (s, adlar) => { for (const a of adlar) { const v = oranMi(al(s, a)); if (v) return v; } return null; };
  const out = [];
  for (const s of satirlar) {
    const t = tarih(al(s, 'Date'));
    const fh = sayi(al(s, 'FTHG')), fa = sayi(al(s, 'FTAG'));
    if (!t || fh == null || fa == null || al(s, 'FTHG') === '') continue;
    const hh = al(s, 'HTHG') === '' ? null : sayi(al(s, 'HTHG')), ha = al(s, 'HTAG') === '' ? null : sayi(al(s, 'HTAG'));
    // Kapanış ortalaması, yoksa Pinnacle kapanış, yoksa Bet365 kapanış, yoksa maç öncesi ortalama
    const setler = [['AvgCH', 'AvgCD', 'AvgCA'], ['PSCH', 'PSCD', 'PSCA'], ['B365CH', 'B365CD', 'B365CA'], ['AvgH', 'AvgD', 'AvgA'], ['BbAvH', 'BbAvD', 'BbAvA'], ['PSH', 'PSD', 'PSA'], ['B365H', 'B365D', 'B365A']];
    let p = null;
    for (const [a, b, c] of setler) { p = ihtimal([oranMi(al(s, a)), oranMi(al(s, b)), oranMi(al(s, c))]); if (p) break; }
    if (!p) continue;
    const ust = ilk(s, ['AvgC>2.5', 'PC>2.5', 'B365C>2.5', 'Avg>2.5', 'BbAv>2.5', 'P>2.5', 'B365>2.5']);
    const alt = ilk(s, ['AvgC<2.5', 'PC<2.5', 'B365C<2.5', 'Avg<2.5', 'BbAv<2.5', 'P<2.5', 'B365<2.5']);
    const pu = ust && alt ? ihtimal([ust, alt])[0] : null;
    out.push([t, al(s, 'HomeTeam'), al(s, 'AwayTeam'), fh, fa, hh, ha, p[0], p[1], p[2], pu]);
  }
  return out;
}

// ---- Takım adı benzerliği (iddaa adı ↔ football-data adı) ----
const KISA = { manchester: 'man', united: 'utd', utd: 'utd', city: 'city', wolverhampton: 'wolves', nottingham: 'nottm', 'nott\'m': 'nottm',
  sheffield: 'sheffield', wednesday: 'weds', athletic: 'ath', atletico: 'ath', munchen: 'munich', muenchen: 'munich', borussia: '',
  monchengladbach: 'mgladbach', 'm\'gladbach': 'mgladbach', eintracht: 'ein', internazionale: 'inter', saint: 'st', sporting: 'sp',
  basaksehir: 'buyuksehyr', istanbul: '', queens: 'qpr', park: '', rangers: 'rangers', paris: 'paris', germain: '', psg: 'paris sg',
  olympique: '', olympiakos: 'olympiakos', olympiacos: 'olympiakos', real: '', deportivo: '', club: '', calcio: '', hellas: '', ssc: '', ss: '', ac: '', as: '', afc: '', fc: '', cf: '', sc: '', sk: '', fk: '', cd: '', ud: '', rc: '', sv: '', vfb: '', vfl: '', tsg: '', '1': '', fsv: '', the: '', de: '', spor: '', kulubu: '', jk: '', kv: '', krc: '', kaa: '', rsc: '', sd: '', bk: '' };
export function normal(ad) {
  let s = String(ad || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i').replace(/İ/g, 'I').toLowerCase();
  s = s.replace(/[^a-z0-9' ]/g, ' ').replace(/\s+/g, ' ').trim();
  const t = s.split(' ').map((w) => (w in KISA ? KISA[w] : w)).filter(Boolean);
  return t.join(' ');
}
function benzerlik(a, b) {
  const x = normal(a), y = normal(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  const tx = new Set(x.split(' ')), ty = new Set(y.split(' '));
  const ortak = [...tx].filter((w) => ty.has(w) && w.length >= 3).length;
  if (ortak && (ortak === tx.size || ortak === ty.size)) return 0.9;
  // ikili harf (bigram) Dice benzerliği
  const bg = (s) => { const m = new Map(); const z = s.replace(/ /g, ''); for (let i = 0; i < z.length - 1; i++) { const k = z.slice(i, i + 2); m.set(k, (m.get(k) || 0) + 1); } return m; };
  const A = bg(x), B = bg(y);
  let kes = 0, na = 0, nb = 0;
  for (const v of A.values()) na += v;
  for (const v of B.values()) nb += v;
  for (const [k, v] of A) kes += Math.min(v, B.get(k) || 0);
  const dice = na + nb ? (2 * kes) / (na + nb) : 0;
  return Math.max(dice, ortak ? 0.6 + 0.1 * ortak : 0);
}

const gunFarki = (a, b) => Math.abs(Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 86400000;

async function main() {
  const t0 = Date.now();
  const dizin = await oku('benzer/dizin.json', { ligler: {} });
  dizin.ligler ||= {};
  const sz = sezonlar();
  const guncelSezon = sz[sz.length - 1];
  const fdLig = {};
  let indirilen = 0;
  for (const [kod, adlar] of Object.entries(LIGLER)) {
    const eski = await oku(`benzer/${kod}.json`, null);
    const sezonVeri = {};
    if (eski) for (const r of eski.maclar) (sezonVeri[r[11]] ||= []).push(r.slice(0, 11));
    for (const s of sz) {
      const elde = sezonVeri[s] && sezonVeri[s].length;
      // Eski sezonlar bir kez indirilir; güncel ve bir önceki sezon her gün yenilenir
      if (elde && !ZORLA && s !== guncelSezon && s !== sz[sz.length - 2]) continue;
      try {
        const metin = await indir(`${FD}${s}/${kod}.csv`);
        indirilen++;
        if (metin) sezonVeri[s] = sezonuCoz(metin);
      } catch (e) { console.warn(`${kod} ${s} indirilemedi: ${e.message}`); }
    }
    const maclar = [];
    for (const s of sz) for (const r of sezonVeri[s] || []) maclar.push([...r, s]);
    maclar.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    if (!maclar.length) continue;
    await yaz(`benzer/${kod}.json`, { kod, ad: adlar[0], guncelleme: new Date().toISOString(), maclar });
    fdLig[kod] = maclar;
    dizin.ligler[kod] = { ad: adlar[0], adlar, mac: maclar.length, ilk: maclar[0][0], son: maclar[maclar.length - 1][0] };
  }
  dizin.guncelleme = new Date().toISOString();
  dizin.sutunlar = ['tarih', 'ev', 'dep', 'evGol', 'depGol', 'evIY', 'depIY', 'p1', 'p0', 'p2', 'pUst25', 'sezon'];
  await yaz('benzer/dizin.json', dizin);

  // 2) Arşivdeki maçlara sonuç ekle
  const adizin = await oku('arsiv/dizin.json', { gunler: {} });
  let denenen = 0, eslesen = 0;
  const gunler = Object.keys(adizin.gunler || {}).sort();
  for (const gun of gunler) {
    const dosya = `arsiv/${gun}.json`;
    const a = await oku(dosya, null);
    if (!a) continue;
    let degisti = false;
    const kullanilan = new Set();
    for (const ev of Object.values(a.events)) if (ev.s && ev.fd) kullanilan.add(ev.fd);
    for (const ev of Object.values(a.events)) {
      if (ev.s) continue;
      const kod = ligKodu(ev.ln);
      if (!kod || !fdLig[kod]) continue;
      denenen++;
      let en = null, enPuan = 0;
      for (const r of fdLig[kod]) {
        if (gunFarki(r[0], gun) > 1) continue;
        const anahtar = `${kod}|${r[0]}|${r[1]}|${r[2]}`;
        if (kullanilan.has(anahtar)) continue;
        const sh = benzerlik(ev.h, r[1]), sa = benzerlik(ev.a, r[2]);
        if (Math.min(sh, sa) < 0.45) continue;
        const puan = (sh + sa) / 2;
        if (puan > enPuan) { en = { r, anahtar }; enPuan = puan; }
      }
      if (en && enPuan >= 0.6) {
        const r = en.r;
        ev.s = [r[3], r[4], r[5], r[6]];
        ev.fd = en.anahtar;
        kullanilan.add(en.anahtar);
        eslesen++; degisti = true;
      }
    }
    if (degisti) {
      await yaz(dosya, a);
      const sonuclu = Object.values(a.events).filter((e) => e.s).length;
      adizin.gunler[gun].sonuc = sonuclu;
    }
  }
  await yaz('arsiv/dizin.json', adizin);
  console.log(`football-data: ${Object.keys(fdLig).length} lig, ${Object.values(fdLig).reduce((s, m) => s + m.length, 0)} maç (${indirilen} dosya indirildi). Arşiv: ${denenen} maç denendi, ${eslesen} sonuç eklendi. ${Math.round((Date.now() - t0) / 1000)} sn.`);
}

main().catch((e) => { console.error(e.message || e); process.exit(1); });
