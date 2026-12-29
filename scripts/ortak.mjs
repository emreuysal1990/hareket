// Oran Hareketleri — toplayıcı ve geçmiş doldurma için ortak parçalar.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const VERI = process.env.VERI_DIZINI ? path.resolve(process.env.VERI_DIZINI) : path.join(ROOT, 'veri');

// Zamanlar dosyada "Unix dakikası" (tam sayı) olarak tutulur.
export const dk = (ms) => Math.floor(ms / 60000);

export async function oku(dosya, varsayilan) {
  try { return JSON.parse(await readFile(path.join(VERI, dosya), 'utf8')); } catch { return varsayilan; }
}
export async function yaz(dosya, veri) {
  const p = path.join(VERI, dosya);
  await mkdir(path.dirname(p), { recursive: true });
  await writeFile(p, JSON.stringify(veri));
}

// Oran: 1.00 ve altı iddaa'da "oynanamaz" demek; boş sayılır.
export function oran(x) {
  if (x === undefined || x === null || x === '') return null;
  const v = typeof x === 'string' ? Number(x.replace(',', '.')) : Number(x);
  return Number.isFinite(v) && v > 1 ? Math.round(v * 100) / 100 : null;
}

// Baraj (Alt/Üst 2.5 gibi) metni: "2.5", "-1", "" (yok)
export function baraj(sov) {
  if (sov === undefined || sov === null || sov === '') return '';
  const v = Number(String(sov).replace(',', '.'));
  return Number.isFinite(v) ? String(v) : String(sov);
}
export const pazarAnahtari = (t, st, sov) => `${t}_${st}_${baraj(sov)}`;

// Canlı kayıt: [açılışOdd, açılışWodd, açılışZamanı, sonOdd, sonWodd, sonZamanı, geçmiş?]
//   odd  = iddaa.com oranı (Kral Oran'lı maçlarda daha yüksek)
//   wodd = standart iddaa oranı (Nesine, Misli, Bilyoner gibi bayilerdeki)
//   geçmiş yalnız ana pazarlarda: [[zaman, odd, wodd], ...]
export function isle(kayit, odd, wodd, T, gecmisTut, sinir) {
  if (odd == null && wodd == null) return { kayit, degisti: false };
  if (!kayit) {
    const k = [odd, wodd, T, odd, wodd, T];
    if (gecmisTut) k[6] = [[T, odd, wodd]];
    return { kayit: k, degisti: true };
  }
  let degisti = false;
  if (kayit[0] == null && odd != null) { kayit[0] = odd; degisti = true; }
  if (kayit[1] == null && wodd != null) { kayit[1] = wodd; degisti = true; }
  const yeniOdd = odd ?? kayit[3], yeniWodd = wodd ?? kayit[4];
  if (kayit[3] !== yeniOdd || kayit[4] !== yeniWodd) {
    kayit[3] = yeniOdd; kayit[4] = yeniWodd; kayit[5] = T; degisti = true;
    if (gecmisTut) {
      const g = (kayit[6] ||= [[kayit[2], kayit[0], kayit[1]]]);
      g.push([T, yeniOdd, yeniWodd]);
      if (g.length > sinir) g.splice(1, g.length - sinir); // ilk nokta (açılış) kalır
    }
  }
  return { kayit, degisti };
}

// Daha erken bir açılış bilgisi gelirse (geçmiş arşivden) açılışı ona çek.
export function acilisiGeriCek(kayit, odd, wodd, T) {
  if (!kayit || !(T < kayit[2])) return false;
  kayit[0] = odd ?? kayit[0];
  kayit[1] = wodd ?? kayit[1];
  kayit[2] = T;
  if (kayit[6]) kayit[6].unshift([T, kayit[0], kayit[1]]);
  return true;
}

// Arşiv kaydı: [açılışOdd, açılışWodd, kapanışOdd, kapanışWodd] (zamanlar ve geçmiş atılır)
export function arsivPazarlari(m) {
  const out = {};
  for (const [pk, sonuclar] of Object.entries(m || {})) {
    out[pk] = {};
    for (const [n, k] of Object.entries(sonuclar)) out[pk][n] = k.length === 4 ? k.slice() : [k[0], k[1], k[3], k[4]];
  }
  return out;
}

// İstanbul saatine göre gün: "2026-12-29"
const gunBicim = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit' });
export const gunAnahtari = (dIso) => gunBicim.format(new Date(dIso));
