// Geçici tanı: live-results adresini dene.
const H = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130 Safari/537.36', Accept: 'application/json', Origin: 'https://www.iddaa.com', Referer: 'https://www.iddaa.com/' };
async function txt(u) { try { const r = await fetch(u, { headers: H, signal: AbortSignal.timeout(20000) }); return [r.status, await r.text()]; } catch (e) { return [0, String(e.message)]; } }
const [, home] = await txt('https://www.iddaa.com/program/futbol');
const app = [...home.matchAll(/src="([^"]+_app-[^"]+\.js)"/g)].map((m) => new URL(m[1], 'https://www.iddaa.com/').href)[0];
const [, t] = await txt(app);
let i = t.indexOf('/live-results?sportId=');
console.log('BAĞLAM:', t.slice(Math.max(0, i - 1500), i + 300).replace(/\s+/g, ' '));
for (const kw of ['live-results', 'liveResults', 'getLiveResults']) { let j = t.indexOf(kw, i + 50); let n = 0; while (j >= 0 && n < 4) { console.log('\nKULLANIM', kw, ':', t.slice(Math.max(0, j - 300), j + 300).replace(/\s+/g, ' ')); j = t.indexOf(kw, j + 1); n++; } }
const hosts = ['https://statisticsv2.iddaa.com', 'https://statisticsv2.iddaa.com/statistics', 'https://sportsbookv2.iddaa.com/sportsbook', 'https://sportsbookv2.iddaa.com', 'https://commonv2.iddaa.com'];
const dates = ['2026-12-28', '28.12.2026', '20261228'];
for (const h of hosts) for (const d of dates) {
  const [s, b] = await txt(`${h}/live-results?sportId=1&date=${d}`);
  console.log(`\n${s} ${b.length}B ${h}/live-results?sportId=1&date=${d}\n  ${b.slice(0, 700).replace(/\s+/g, ' ')}`);
  if (s === 200 && b.length > 200) break;
}
