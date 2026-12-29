// Geçici tanı: istatistik URL kurucularını bul ve bitmiş bir maçla dene.
const H = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130 Safari/537.36', Accept: '*/*' };
async function txt(u) { try { const r = await fetch(u, { headers: { ...H, Origin: 'https://www.iddaa.com', Referer: 'https://www.iddaa.com/' }, signal: AbortSignal.timeout(20000) }); return [r.status, await r.text()]; } catch (e) { return [0, String(e.message)]; } }
const [, home] = await txt('https://www.iddaa.com/program/futbol');
const app = [...home.matchAll(/src="([^"]+_app-[^"]+\.js)"/g)].map((m) => new URL(m[1], 'https://www.iddaa.com/').href)[0];
const [, t] = await txt(app);
console.log('app', app, t.length);
const kws = ['statisticsv2', 'match-card', 'matchcard', 'matchCard', 'recent-matches', 'summary', 'standings', 'score', 'result'];
const seen = new Set();
for (const m of t.matchAll(/["'`]\/[a-zA-Z0-9_\-]+(?:\/[a-zA-Z0-9_\-${}.]+)*(?:\?[^"'`]{0,80})?["'`]/g)) {
  const s = m[0];
  if (/statist|match|score|result|summary|standing|recent|h2h|fixture|team|card/i.test(s) && !seen.has(s)) { seen.add(s); console.log('yol', s, '|', t.slice(Math.max(0, m.index - 120), m.index + 120).replace(/\s+/g, ' ')); }
}
for (const m of t.matchAll(/`[^`]{0,40}\$\{[^`]{0,160}`/g)) {
  const s = m[0];
  if (/statist|match|score|result|summary|standing|recent|card/i.test(s) && !seen.has(s)) { seen.add(s); console.log('şablon', s.slice(0, 220)); }
}
