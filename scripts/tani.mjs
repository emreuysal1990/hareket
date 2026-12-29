// Geçici tanı: iddaa.com'un sonuç sayfasının kullandığı veri adreslerini bul.
const H = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36', Accept: '*/*', 'Accept-Language': 'tr-TR,tr;q=0.9' };
async function txt(u) { try { const r = await fetch(u, { headers: H, signal: AbortSignal.timeout(20000) }); const t = await r.text(); console.log(`${r.status} ${t.length}B ${u}`); return t; } catch (e) { console.log('HATA', u, e.message); return ''; } }
const sayfalar = ['https://www.iddaa.com/', 'https://www.iddaa.com/sonuclar', 'https://www.iddaa.com/program/sonuclar', 'https://www.iddaa.com/spor-bahis/sonuclar', 'https://www.iddaa.com/mac-sonuclari'];
const scripts = new Set();
for (const s of sayfalar) {
  const h = await txt(s);
  for (const m of h.matchAll(/(?:src|href)="([^"]+\.js[^"]*)"/g)) scripts.add(new URL(m[1], s).href);
  for (const m of h.matchAll(/https?:\/\/[a-z0-9.-]*iddaa\.com[^"'\s<>)]*/gi)) if (!/\.(png|jpg|svg|webp|css|ico|woff)/i.test(m[0])) console.log('  html adres:', m[0].slice(0, 160));
}
console.log('script sayısı', scripts.size);
const bul = new Map();
for (const s of [...scripts].slice(0, 80)) {
  const t = await txt(s);
  for (const m of t.matchAll(/["'`](https?:\/\/[a-z0-9.-]+\.(?:iddaa|sportradar|betradar)[a-z0-9.-]*[^"'`]{0,80})["'`]/gi)) bul.set(m[1], (bul.get(m[1]) || 0) + 1);
  for (const m of t.matchAll(/["'`]((?:\/|)(?:sportsbook|statistic|result|sonuc|score|livescore|event|match)[a-zA-Z0-9_\-\/]*(?:\?[^"'`]{0,60})?)["'`]/gi)) bul.set(m[1], (bul.get(m[1]) || 0) + 1);
}
console.log([...bul.entries()].sort((a, b) => b[1] - a[1]).slice(0, 120).map(([k, v]) => v + ' ' + k).join('\n'));
// Doğrudan tahminler
const B = 'https://sportsbookv2.iddaa.com/sportsbook/';
for (const p of ['results?st=1', 'result?st=1', 'events?st=1&type=2&version=0', 'events?st=1&type=3&version=0', 'event-results?st=1', 'finished-events?st=1']) {
  const t = await txt(B + p); console.log('   ', t.slice(0, 200).replace(/\s+/g, ' '));
}
