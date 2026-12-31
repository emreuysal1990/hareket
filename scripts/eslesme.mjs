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
export function benzerlik(a, b) {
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

