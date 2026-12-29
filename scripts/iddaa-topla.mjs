// Oran Hareketleri — iddaa oran toplayıcı
// GitHub Actions'ta 20 dakikada bir çalışır (Node 20+, ek paket yok).
//
// Kaynak: iddaa.com'un kendi sitesinin kullandığı JSON adresleri (resmi API değildir):
//   competitions       → lig adları
//   get_market_config  → pazar adları ("Alt/Üst {0}" gibi)
//   events?st=1...     → futbol bülteni: maç başına ~55 oran (MS, ÇŞ, Alt/Üst, KG, İY, İY/MS...)
//   event/{no}         → maç detayı: maç başına ~120 oran (korner, kart, handikap, skor...)
//
// Her sonuç için ilk görülen oran (açılış) ve son oran saklanır. Maç başlayınca oranlar
// donar; son oran kapanış olur ve maç o günün arşiv dosyasına yazılır.

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { ROOT, oku, yaz, dk, oran, pazarAnahtari, isle, arsivPazarlari, gunAnahtari } from './ortak.mjs';

const BASE = 'https://sportsbookv2.iddaa.com/sportsbook/';
const BASLIK = {
  'User-Agent': 'Mozilla/5.0 (kisisel oran takip; github.com/emreuysal1990/hareket)',
  Accept: 'application/json',
  Origin: 'https://www.iddaa.com',
  Referer: 'https://www.iddaa.com/',
};

const ayar = Object.assign({
  detayCek: true,          // maç detayındaki tüm pazarları da çek
  detayLimit: 250,         // bir çalışmada en fazla kaç maçın detayı
  detayAralikDk: 180,      // detay normalde kaç dakikada bir yenilensin
  detayMacOncesiDk: 120,   // maça bu kadar kala detay her çalışmada yenilensin
  detayBeklemeMs: 120,     // detay istekleri arası bekleme
  gecmisPazarlar: ['1_1_', '2_101_2.5', '2_89_', '2_92_'], // grafik için hareket geçmişi tutulanlar
  gecmisNokta: 30,
  macSonrasiTutSaat: 36,   // başlayan maç ana dosyada kaç saat daha görünsün
  arsivGecikmeDk: 5,       // maç başladıktan kaç dakika sonra arşive yazılsın
}, JSON.parse(await readFile(path.join(ROOT, 'ayarlar.json'), 'utf8').catch(() => '{}')));

const SIMDI = process.env.SIMDI ? Date.parse(process.env.SIMDI) : Date.now();
const T = dk(SIMDI);
const bekle = (ms) => new Promise((r) => setTimeout(r, ms));

async function al(yol) {
  let son;
  for (let deneme = 1; deneme <= 3; deneme++) {
    try {
      const r = await fetch(BASE + yol, { headers: BASLIK, signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = await r.json();
      if (j && j.isSuccess === false) throw new Error(`iddaa yanıtı başarısız: ${j.message || ''}`);
      return j.data;
    } catch (e) {
      son = e;
      if (deneme < 3) await bekle(1500 * deneme);
    }
  }
  throw new Error(`${yol}: ${son?.message || son}`);
}

const gecmisSet = new Set(ayar.gecmisPazarlar);

// Bir maçın pazar listesini kayda işler. hedef: pazarlar nesnesi. Döner: değişen sonuç sayısı.
function pazarlariIsle(hedef, pazarlar, mk, sadece) {
  let degisen = 0;
  for (const p of pazarlar || []) {
    const pk = pazarAnahtari(p.t, p.st, p.sov);
    if (sadece && !sadece(pk)) continue;
    const ad = mk[`${p.t}_${p.st}`];
    if (!ad) continue;
    const tut = gecmisSet.has(pk);
    const kayitlar = (hedef[pk] ||= {});
    for (const o of p.o || []) {
      if (!o || o.n == null) continue;
      const n = String(o.n);
      const r = isle(kayitlar[n], oran(o.odd), oran(o.wodd), T, tut, ayar.gecmisNokta);
      if (r.kayit) kayitlar[n] = r.kayit;
      if (r.degisti) degisen++;
    }
    if (!Object.keys(kayitlar).length) delete hedef[pk];
  }
  return degisen;
}

// iddaa'nın sonuç servisi (son birkaç gün): skor, ilk yarı, korner, kart
async function sonuclariAl(gunSayisi) {
  const out = new Map();
  for (let g = 0; g < gunSayisi; g++) {
    const gun = gunAnahtari(new Date(SIMDI - g * 86400000).toISOString());
    try {
      const r = await fetch(`https://statisticsv2.iddaa.com/live-results?sportId=1&date=${gun}`, { headers: BASLIK, signal: AbortSignal.timeout(30000) });
      if (!r.ok) continue;
      const j = await r.json();
      const sc = j?.data?.sc || {};
      for (const e of j?.data?.events || []) {
        const x = sc[e.eventId] || sc[String(e.eventId)];
        if (!x || !x.ht || !x.at) continue;
        if ((e.eventDate || 0) * 1000 + 105 * 60000 > SIMDI) continue; // bitmemiş olabilir
        const h = x.ht, a = x.at;
        const fh = h.r ?? h.c, fa = a.r ?? a.c;
        if (fh == null || fa == null) continue;
        out.set(String(e.eventId), [fh, fa, h.ht ?? null, a.ht ?? null, h.co ?? null, a.co ?? null, h.yc ?? null, a.yc ?? null, h.rc ?? null, a.rc ?? null]);
      }
    } catch { /* sonuç alınamazsa bir sonraki çalışmada tekrar denenir */ }
  }
  return out;
}

async function arsiveYaz(gruplar, ek) {
  const dizin = await oku('arsiv/dizin.json', { gunler: {} });
  dizin.gunler ||= {};
  for (const [gun, maclar] of gruplar) {
    const dosya = `arsiv/${gun}${ek}.json`;
    const a = await oku(dosya, { v: 2, gun, events: {} });
    for (const [id, ev] of maclar) {
      const eski = a.events[id];
      if (!eski) { a.events[id] = ev; continue; }
      // Önceden yazılmış (geçmiş doldurma vb.) kayıtla birleştir: eksik sonuçları tamamla, kapanışı güncelle.
      eski.h ||= ev.h; eski.a ||= ev.a; eski.ln ||= ev.ln; eski.mbc ??= ev.mbc; eski.d = ev.d || eski.d;
      for (const [pk, s] of Object.entries(ev.m || {})) {
        const hp = (eski.m[pk] ||= {});
        for (const [n, k] of Object.entries(s)) {
          if (!hp[n]) hp[n] = k;
          else { hp[n][2] = k[2] ?? hp[n][2]; hp[n][3] = k[3] ?? hp[n][3]; }
        }
      }
    }
    await yaz(dosya, a);
    const g = (dizin.gunler[gun] ||= {});
    if (ek) g.detay = true; else g.mac = Object.keys(a.events).length;
  }
  await yaz('arsiv/dizin.json', dizin);
}

async function main() {
  const t0 = Date.now();
  const durum = await oku('oranlar.json', null) || { v: 2, kaynak: 'iddaa', events: {}, mk: {} };
  durum.events ||= {}; durum.mk ||= {};
  const detay = await oku('detay.json', null) || { v: 2, events: {} };
  detay.events ||= {};

  try {
    // 1) Lig ve pazar adları, bülten
    const [ligler, pazarAyari, bulten] = await Promise.all([
      al('competitions'),
      al('get_market_config'),
      al('events?st=1&type=0&version=0'),
    ]);
    const ligAdi = new Map((ligler || []).map((c) => [String(c.i), String(c.n || '').trim()]));
    const mk = {};
    for (const [k, v] of Object.entries(pazarAyari?.m || {})) if (v && v.n) mk[k] = v.n;
    const olaylar = (bulten?.events || []).filter((e) => e && e.i != null && (e.sid == null || e.sid === 1));
    if (!olaylar.length) throw new Error('Bültende futbol maçı yok (yanıt boş geldi).');

    // 2) Bülteni işle
    const kullanilan = new Set();
    let yeniMac = 0, degisen = 0;
    for (const e of olaylar) {
      const dMs = Number(e.d) * 1000;
      if (!Number.isFinite(dMs) || dMs <= SIMDI) continue; // başlamış maçın kapanışı bozulmasın
      const id = String(e.i);
      let ev = durum.events[id];
      if (!ev) { ev = durum.events[id] = { m: {} }; yeniMac++; }
      if (ev.ar) delete ev.ar; // ertelenip bültene geri dönen maç yeniden arşivlenebilsin
      ev.h = e.hn; ev.a = e.an; ev.d = new Date(dMs).toISOString();
      ev.ln = ligAdi.get(String(e.ci)) || ev.ln || '';
      ev.mbc = e.mbc ?? ev.mbc;
      if (e.kOdd) ev.k = 1; else delete ev.k; // Kral Oran'lı maç
      ev.sg = T; // son görülme
      degisen += pazarlariIsle(ev.m, e.m, mk);
      for (const p of e.m || []) kullanilan.add(`${p.t}_${p.st}`);
    }

    // 3) Maç detayları (bültende olmayan pazarlar detay.json'a)
    let detayOk = 0, detayHata = 0, detayDegisen = 0;
    if (ayar.detayCek) {
      const adaylar = [];
      for (const [id, ev] of Object.entries(durum.events)) {
        const dMs = Date.parse(ev.d);
        if (!(dMs > SIMDI) || ev.sg !== T) continue;
        const son = detay.events[id]?.t;
        const kalan = (dMs - SIMDI) / 60000;
        const gerek = son == null || T - son >= ayar.detayAralikDk || (kalan <= ayar.detayMacOncesiDk && T - son >= 15);
        if (gerek) adaylar.push({ id, son: son ?? -1, kalan });
      }
      // Hiç detayı alınmamış maçlar önce, sonra başlamasına en az kalanlar
      adaylar.sort((a, b) => ((a.son === -1 ? 0 : 1) - (b.son === -1 ? 0 : 1)) || (a.kalan - b.kalan));
      for (const { id } of adaylar.slice(0, ayar.detayLimit)) {
        try {
          const d = await al(`event/${id}`);
          const ev = durum.events[id];
          const de = (detay.events[id] ||= { m: {} });
          // Bültendeki pazarlar ana dosyada güncellenir, diğerleri detay dosyasına
          degisen += pazarlariIsle(ev.m, d?.m, mk, (pk) => pk in ev.m);
          detayDegisen += pazarlariIsle(de.m, d?.m, mk, (pk) => !(pk in ev.m));
          for (const p of d?.m || []) kullanilan.add(`${p.t}_${p.st}`);
          de.t = T;
          detayOk++;
        } catch (e) {
          detayHata++;
          if (detayHata >= 10 && detayOk === 0) { console.warn('Detay alınamıyor, bu çalışmada bırakıldı:', e.message); break; }
        }
        await bekle(ayar.detayBeklemeMs);
      }
    }

    // 4) Pazar adlarını sakla (yalnız kullanılanlar); sayfa için detay pazarlarının listesi
    for (const k of kullanilan) if (mk[k]) durum.mk[k] = mk[k];
    const detayPazar = {};
    for (const de of Object.values(detay.events)) for (const pk of Object.keys(de.m || {})) detayPazar[pk] = (detayPazar[pk] || 0) + 1;
    durum.detayPazar = detayPazar;

    // 5) Başlayan maçları arşive yaz, eskileri ana dosyadan çıkar
    const arsivListe = new Map(), arsivDetay = new Map();
    for (const [id, ev] of Object.entries(durum.events)) {
      const dMs = Date.parse(ev.d);
      if (!Number.isFinite(dMs)) { delete durum.events[id]; continue; }
      if (!ev.ar && SIMDI - dMs >= ayar.arsivGecikmeDk * 60000) {
        const gun = gunAnahtari(ev.d);
        if (!arsivListe.has(gun)) arsivListe.set(gun, new Map());
        arsivListe.get(gun).set(id, { h: ev.h, a: ev.a, d: ev.d, ln: ev.ln, mbc: ev.mbc, k: ev.k, m: arsivPazarlari(ev.m) });
        const de = detay.events[id];
        if (de && Object.keys(de.m || {}).length) {
          if (!arsivDetay.has(gun)) arsivDetay.set(gun, new Map());
          arsivDetay.get(gun).set(id, { m: arsivPazarlari(de.m) });
        }
        ev.ar = 1;
      }
      if (SIMDI - dMs > ayar.macSonrasiTutSaat * 3600000) {
        delete durum.events[id];
        delete detay.events[id];
      }
    }
    // Ana dosyada artık olmayan detayları temizle
    for (const id of Object.keys(detay.events)) if (!durum.events[id]) delete detay.events[id];
    if (arsivListe.size) await arsiveYaz(arsivListe, '');
    if (arsivDetay.size) await arsiveYaz(arsivDetay, '-detay');

    // 6) Sonuçlar: başlamış maçlara skor yaz (ana dosya + arşiv gün dosyaları)
    let sonucSay = 0;
    const sonuclar = await sonuclariAl(3);
    if (sonuclar.size) {
      for (const [id, ev] of Object.entries(durum.events)) if (sonuclar.has(id)) ev.s = sonuclar.get(id);
      const gunler = new Set();
      for (const ev of Object.values(durum.events)) if (ev.s) gunler.add(gunAnahtari(ev.d));
      for (let g = 0; g < 4; g++) gunler.add(gunAnahtari(new Date(SIMDI - g * 86400000).toISOString()));
      const adz = await oku('arsiv/dizin.json', { gunler: {} });
      for (const gun of gunler) {
        if (!adz.gunler?.[gun]) continue;
        const a = await oku(`arsiv/${gun}.json`, null);
        if (!a) continue;
        let deg = false;
        for (const [id, ev] of Object.entries(a.events)) {
          const s = sonuclar.get(id);
          if (s && JSON.stringify(ev.s) !== JSON.stringify(s)) { ev.s = s; ev.fd = 'iddaa'; deg = true; sonucSay++; }
        }
        if (deg) { await yaz(`arsiv/${gun}.json`, a); adz.gunler[gun].sonuc = Object.values(a.events).filter((e) => e.s).length; }
      }
      await yaz('arsiv/dizin.json', adz);
    }

    const gelecek = Object.values(durum.events).filter((ev) => Date.parse(ev.d) > SIMDI).length;
    durum.guncelleme = new Date(SIMDI).toISOString();
    durum.calisma = { zaman: durum.guncelleme, bulten: olaylar.length, gelecek, yeniMac, degisen, detayOk, detayHata, detayDegisen, sonuc: sonucSay, sureSn: Math.round((Date.now() - t0) / 1000) };
    durum.hata = null;
    await yaz('oranlar.json', durum);
    detay.guncelleme = durum.guncelleme;
    await yaz('detay.json', detay);
    console.log(`Bülten: ${olaylar.length} maç (${yeniMac} yeni), ${degisen} oran değişti. Detay: ${detayOk} tamam, ${detayHata} hata, ${detayDegisen} değişiklik. Arşiv: ${[...arsivListe.values()].reduce((s, m) => s + m.size, 0)} maç. Sonuç: ${sonucSay}. ${durum.calisma.sureSn} sn.`);
  } catch (e) {
    const ardArda = (durum.hata?.ardArda || 0) + 1;
    durum.hata = { mesaj: String(e.message || e), zaman: new Date(SIMDI).toISOString(), ardArda };
    await yaz('oranlar.json', durum);
    console.error(`Oranlar alınamadı (${ardArda}. kez üst üste): ${durum.hata.mesaj}`);
    // Tek seferlik kesintide görevi kırmızıya düşürme; 2 saattir sürüyorsa uyar.
    if (ardArda >= 6) process.exit(1);
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
