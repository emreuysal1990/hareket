// Geçmiş doldurma: açık bir GitHub projesinin (Armann13/valuebet) 30 Eylül 2026'dan beri
// tuttuğu iddaa oran kayıtlarını okur.
//   - Başlamış maçlar → arşiv gün dosyalarına açılış/kapanış olarak yazılır.
//   - Henüz başlamamış maçlar → canlı veriye eklenir; daha erken açılış varsa ona çekilir.
// Bir kez çalıştırmak yeterli; tekrar çalıştırmak zarar vermez.
//
// O proje 3 saatte bir ve yalnızca ~22 lig, Avrupa kupaları ve milli maçlar için kayıt tutuyor:
// buradan gelen açılış birkaç saat geç olabilir, diğer ligler arşivde yer almaz.

import { oku, yaz, dk, oran, pazarAnahtari, gunAnahtari, acilisiGeriCek } from './ortak.mjs';

const KAYNAK = 'https://raw.githubusercontent.com/Armann13/valuebet/main/data/raw/iddaa/odds_2026.csv';

const LIG_ADI = {
  E0: 'İngiltere Premier Lig', E1: 'İngiltere Championship', E2: 'İngiltere 1. Lig', E3: 'İngiltere 2. Lig',
  EC: 'İngiltere Ulusal Lig', SC0: 'İskoçya Premiership', SC1: 'İskoçya Championship', SC2: 'İskoçya 1. Lig',
  SC3: 'İskoçya 2. Lig', D1: 'Almanya Bundesliga', D2: 'Almanya 2. Bundesliga', I1: 'İtalya Serie A',
  I2: 'İtalya Serie B', SP1: 'İspanya La Liga', SP2: 'İspanya La Liga 2', F1: 'Fransa Ligue 1', F2: 'Fransa Ligue 2',
  N1: 'Hollanda Eredivisie', B1: 'Belçika Pro Lig', P1: 'Portekiz Premier Lig', T1: 'Türkiye Süper Lig',
  G1: 'Yunanistan Süper Lig', AVRUPA: 'Avrupa Kupaları', MILLI: 'Milli Maçlar',
};

// [t, st, baraj (sütun adı ya da "=sabit"), sonuç adı, odd sütunu, wodd sütunu]
const ESLEME = [
  [1, 1, null, '1', 'odd_1', 'wodd_1'], [1, 1, null, '0', 'odd_x', 'wodd_x'], [1, 1, null, '2', 'odd_2', 'wodd_2'],
  [2, 101, 'ou_line', 'Alt', 'odd_alt', 'wodd_alt'], [2, 101, 'ou_line', 'Üst', 'odd_ust', 'wodd_ust'],
  [2, 92, null, '1 ve 0', 'odd_1x'], [2, 92, null, '1 ve 2', 'odd_12'], [2, 92, null, '0 ve 2', 'odd_x2'],
  [2, 89, null, 'Var', 'odd_kg_var'], [2, 89, null, 'Yok', 'odd_kg_yok'],
  [2, 7, '=2.5', '1 ve Üst', 'odd_ms1_ust'], [2, 7, '=2.5', '2 ve Üst', 'odd_ms2_ust'],
  [2, 698, null, '1 ve Var', 'odd_ms1_kg'], [2, 698, null, '0 ve Var', 'odd_msx_kg'], [2, 698, null, '2 ve Var', 'odd_ms2_kg'],
];
for (const a of '1x2') for (const b of '1x2') {
  ESLEME.push([2, 90, null, `${a.replace('x', '0')}/${b.replace('x', '0')}`, `odd_iyms_${a}${b}`]);
}
// Maç detayından gelen pazarlar (korner) ayrı dosyaya
const DETAY_ESLEME = [
  [2, 48, 'kor_line', 'Alt', 'odd_kor_alt'], [2, 48, 'kor_line', 'Üst', 'odd_kor_ust'],
  [2, 52, null, '1', 'odd_kor_1'], [2, 52, null, '0', 'odd_kor_x'], [2, 52, null, '2', 'odd_kor_2'],
];
const PAZAR_ADI = {
  '1_1': 'Maç Sonucu', '2_101': 'Altı/Üstü {0}', '2_92': 'Çifte Şans', '2_89': 'Karşılıklı Gol',
  '2_7': 'Maç Sonucu ve Altı/Üstü {0}', '2_698': 'Maç Sonucu ve Karşılıklı Gol', '2_90': 'İlk Yarı/Maç Sonucu',
  '2_48': 'Toplam Korner Altı/Üstü {0}', '2_52': 'En Çok Korner',
};

function csvSatirlari(metin) {
  const out = [];
  let alan = '', satir = [], tirnak = false;
  for (let i = 0; i < metin.length; i++) {
    const c = metin[i];
    if (tirnak) {
      if (c === '"') { if (metin[i + 1] === '"') { alan += '"'; i++; } else tirnak = false; } else alan += c;
    } else if (c === '"') tirnak = true;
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

const utc = (s) => Date.parse(String(s || '').trim().replace(' ', 'T') + 'Z');

function isleSatir(hedef, esleme, al, T) {
  for (const [t, st, bsut, n, os, ws] of esleme) {
    const odd = oran(al(os));
    const wodd = ws ? oran(al(ws)) : null;
    if (odd == null && wodd == null) continue;
    let sov = null;
    if (bsut && bsut.startsWith('=')) sov = bsut.slice(1);
    else if (bsut) { sov = al(bsut); if (sov === '' || sov == null) continue; }
    const p = (hedef[pazarAnahtari(t, st, sov)] ||= {});
    const k = p[n];
    if (!k) p[n] = [odd, wodd, T, odd, wodd, T];
    else {
      if (T < k[2]) { k[0] = odd ?? k[0]; k[1] = wodd ?? k[1]; k[2] = T; }
      if (T >= k[5]) { k[3] = odd ?? k[3]; k[4] = wodd ?? k[4]; k[5] = T; }
    }
  }
}

async function main() {
  const r = await fetch(KAYNAK, { headers: { 'User-Agent': 'oran-hareketleri (kisisel)' }, signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error(`Geçmiş kaynak indirilemedi: HTTP ${r.status}`);
  const satirlar = csvSatirlari(await r.text());
  const bas = satirlar.shift() || [];
  const ix = Object.fromEntries(bas.map((b, i) => [b, i]));
  for (const g of ['snapshot_utc', 'event_id', 'kickoff_utc', 'home_iddaa', 'away_iddaa', 'odd_1']) {
    if (!(g in ix)) throw new Error(`Geçmiş kaynakta "${g}" sütunu yok; biçim değişmiş olabilir.`);
  }

  const maclar = new Map();
  for (const s of satirlar) {
    const al = (ad) => (ad in ix ? s[ix[ad]] : undefined);
    const id = al('event_id');
    const tMs = utc(al('snapshot_utc')), dMs = utc(al('kickoff_utc'));
    if (!id || !Number.isFinite(tMs) || !Number.isFinite(dMs) || tMs > dMs) continue;
    let ev = maclar.get(id);
    if (!ev) {
      ev = { h: al('home_iddaa'), a: al('away_iddaa'), d: new Date(dMs).toISOString(),
        ln: (al('competition') || '').trim() || LIG_ADI[al('div')] || al('div') || '',
        mbc: Number(al('mbs')) || null, m: {}, dm: {} };
      maclar.set(id, ev);
    }
    const T = dk(tMs);
    isleSatir(ev.m, ESLEME, al, T);
    isleSatir(ev.dm, DETAY_ESLEME, al, T);
  }

  const simdi = Date.now();
  const durum = (await oku('oranlar.json', null)) || { v: 2, kaynak: 'iddaa', events: {}, mk: {} };
  durum.events ||= {}; durum.mk ||= {};
  for (const [k, v] of Object.entries(PAZAR_ADI)) durum.mk[k] ||= v;

  const gunler = new Map();
  let arsive = 0, canliyaYeni = 0, acilisGeri = 0;
  const kisalt = (m) => Object.fromEntries(Object.entries(m).map(([pk, s]) => [pk, Object.fromEntries(Object.entries(s).map(([n, k]) => [n, [k[0], k[1], k[3], k[4]]]))]));
  for (const [id, ev] of maclar) {
    if (Date.parse(ev.d) <= simdi) {
      const gun = gunAnahtari(ev.d);
      if (!gunler.has(gun)) gunler.set(gun, { liste: [], detay: [] });
      gunler.get(gun).liste.push([id, { h: ev.h, a: ev.a, d: ev.d, ln: ev.ln, mbc: ev.mbc, m: kisalt(ev.m) }]);
      if (Object.keys(ev.dm).length) gunler.get(gun).detay.push([id, { m: kisalt(ev.dm) }]);
      arsive++;
    } else {
      const canli = durum.events[id];
      if (!canli) {
        durum.events[id] = { h: ev.h, a: ev.a, d: ev.d, ln: ev.ln, mbc: ev.mbc, m: ev.m };
        canliyaYeni++;
      } else {
        for (const [pk, s] of Object.entries(ev.m)) for (const [n, k] of Object.entries(s)) {
          if (canli.m?.[pk]?.[n]) { if (acilisiGeriCek(canli.m[pk][n], k[0], k[1], k[2])) acilisGeri++; }
        }
      }
    }
  }

  const dizin = await oku('arsiv/dizin.json', { gunler: {} });
  dizin.gunler ||= {};
  for (const [gun, { liste, detay }] of gunler) {
    for (const [ek, kayitlar] of [['', liste], ['-detay', detay]]) {
      if (!kayitlar.length) continue;
      const dosya = `arsiv/${gun}${ek}.json`;
      const a = await oku(dosya, { v: 2, gun, events: {} });
      for (const [id, ev] of kayitlar) {
        const eski = a.events[id];
        if (!eski) { a.events[id] = ev; continue; }
        for (const [pk, s] of Object.entries(ev.m)) {
          const hp = (eski.m[pk] ||= {});
          for (const [n, k] of Object.entries(s)) if (!hp[n]) hp[n] = k; // canlı kayıt varsa o öncelikli
        }
      }
      a.kaynaklar = Array.from(new Set([...(a.kaynaklar || []), 'valuebet']));
      await yaz(dosya, a);
      const g = (dizin.gunler[gun] ||= {});
      if (ek) g.detay = true; else g.mac = Object.keys(a.events).length;
    }
  }
  dizin.gecmisDoldurma = { zaman: new Date(simdi).toISOString(), kaynak: KAYNAK, kayit: satirlar.length, mac: maclar.size };
  await yaz('arsiv/dizin.json', dizin);
  await yaz('oranlar.json', durum);

  console.log(`Geçmiş: ${satirlar.length} kayıt, ${maclar.size} maç. Arşive ${arsive} maç (${gunler.size} gün). Canlıya ${canliyaYeni} yeni maç, ${acilisGeri} açılış öne çekildi.`);
}

main().catch((e) => { console.error(e.message || e); process.exit(1); });
