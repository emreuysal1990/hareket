# Oran Hareketleri

iddaa bültenindeki futbol maçlarının açılış, güncel ve kapanış oranlarını toplar; en çok düşen ve yükselen oranları gösterir.

**Sayfa:** https://emreuysal1990.github.io/hareket/

## Nasıl çalışır

- `.github/workflows/iddaa.yml` her 20 dakikada bir çalışır.
- `scripts/iddaa-topla.mjs` iddaa.com'un sitesinin kullandığı bülten verisini çeker:
  - bülten: maç başına ~55 oran (Maç Sonucu, Çifte Şans, Alt/Üst, KG, İY, İY/MS…)
  - maç detayı: maç başına ~120 oran (korner, kart, handikap, skor…)
- Her sonuç için iki oran saklanır: **bayi oranı** (Nesine, Misli, Bilyoner…) ve **iddaa.com oranı** (Kral Oran'lı maçlarda biraz daha yüksek).
- Açılış = maçın bültende ilk görüldüğü oran. Maç başlayınca oranlar donar, son oran kapanış olur ve maç o günün arşiv dosyasına yazılır.
- Veriler `veri` dalında tutulur (tek kayıt, depo şişmez):
  - `oranlar.json` — bültendeki ve son 36 saatte başlamış maçlar
  - `detay.json` — maç detayı pazarları
  - `arsiv/GGGG-AA-GG.json` ve `arsiv/GGGG-AA-GG-detay.json` — biten maçların açılış/kapanış oranları

## Sonuçlar ve benzer oranlı maçlar

- Skorlar iddaa'nın sonuç servisinden (son 3 gün, tüm ligler; ilk yarı, korner, kart dahil) her çalışmada eklenir.
- `scripts/benzer-gecmis.mjs` günde bir football-data.co.uk'tan 22 ligin son 8 sezonunu indirir (`veri/benzer/`), arşivdeki eski maçlara skor eşleştirir ve diğer ligler için arşivden iddaa havuzları oluşturur.
- Sayfada bir maça dokunup "Benzer oranlı maçlar" sekmesi açılınca aynı ligde 1-0-2 (ve istenirse Alt/Üst) ihtimalleri yakın geçmiş maçlar, sonuç istatistikleri ve iddaa oranıyla karşılaştırması gösterilir.

## Geçmiş

Actions → **İddaa Oranları** → Run workflow → "30 Eylül 2026'dan beri olan açık arşivi de içe aktar" seçilirse, açık bir projenin (Armann13/valuebet) 3 saatte bir tuttuğu kayıtlardan 22 lig, Avrupa kupaları ve milli maçların açılış/kapanış oranları arşive eklenir.

## Ayarlar

`ayarlar.json`: maç detayı çekilsin mi, bir çalışmada en fazla kaç maç, ne sıklıkla yenilensin, başlayan maç ana dosyada kaç saat kalsın.

## Not

iddaa'nın resmi bir API'si yoktur; bu veri sitenin kendi kullandığı adreslerden alınır ve adres değişirse kodun güncellenmesi gerekir. Kişisel kullanım içindir.
