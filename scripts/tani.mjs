// Geçici tanı: statisticsv2.iddaa.com adreslerinin yolunu bul.
const H = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130 Safari/537.36', Accept: '*/*' };
async function txt(u) { try { const r = await fetch(u, { headers: H, signal: AbortSignal.timeout(20000) }); const t = await r.text(); return [r.status, t]; } catch (e) { return [0, '']; } }
const [, home] = await txt('https://www.iddaa.com/program/futbol');
const scripts = new Set([...home.matchAll(/src="([^"]+\.js)"/g)].map((m) => new URL(m[1], 'https://www.iddaa.com/').href));
const [, bm] = await txt([...scripts].find((s) => s.includes('_buildManifest')) || '');
for (const m of (bm || '').matchAll(/"(static\/chunks\/[^"]+\.js)"/g)) scripts.add('https://s.iddaa.com/_next/' + m[1]);
console.log('script', scripts.size);
const seen = new Set();
for (const s of scripts) {
  const [, t] = await txt(s);
  for (const kw of ['statisticsMatches', 'statisticsMatchCard', 'getSummaryData', 'statisticsStandings', 'scoreDetails', 'live-events-for-widget']) {
    let i = t.indexOf(kw);
    let n = 0;
    while (i >= 0 && n < 3) {
      const parca = t.slice(Math.max(0, i - 250), i + 350).replace(/\s+/g, ' ');
      const k = kw + parca.slice(200, 260);
      if (!seen.has(k)) { seen.add(k); console.log(`\n--- ${kw} @ ${s.split('/').pop()}\n${parca}`); }
      i = t.indexOf(kw, i + 1); n++;
    }
  }
}
