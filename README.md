# 🔍 AI Destekli Haftalık Site Denetimi

`mirayincibasaran.com` için her pazartesi 09:00'da otomatik çalışan kalite kontrol sistemi.
Kullanılan araçlar: **GitHub Actions + Playwright + axe-core + Lighthouse + Claude API**

## Neyi denetler?
| Alan | Nasıl |
|---|---|
| Mobil uyumluluk | Playwright 390px görünüm, yatay taşma tespiti, küçük dokunma alanları, ekran görüntüsü |
| TR / EN tutarlılığı | `/` ve `/en/` altındaki tüm sayfaların metinleri Claude tarafından karşılaştırılır |
| Yazım & dil bilgisi | Claude, iki dildeki metni "yanlış → doğru" biçiminde raporlar |
| Bozuk bağlantılar | Tüm dahili/harici linklere HEAD/GET isteği |
| SEO | title, description, canonical, hreflang, og:image, H1 + Lighthouse SEO |
| Hız | Lighthouse mobil: LCP, CLS, TBT, iyileştirme fırsatları |
| Görsel/tasarım | Mobil + masaüstü ekran görüntüleri Claude'a gösterilir |
| Erişilebilirlik | axe-core (WCAG 2.1 AA) + Lighthouse |
| Kod kalitesi | Konsol hataları, başarısız istekler, kırık görseller, eksik alt metinleri |
| UX | Claude'un ekran görüntüsü ve veriye dayalı değerlendirmesi |
| **Düzeltme promptları** | Her sorun için Claude Code'a yapıştırılabilir hazır prompt |

Sonuç her hafta bir **GitHub Issue** olarak açılır (önceki kapatılır). Ekran görüntüleri ve ham JSON çalıştırmanın Artifacts bölümündedir. Geçen haftanın puanlarıyla karşılaştırma yapılır.

## Kurulum (5 dakika)
1. GitHub'da yeni bir depo açın (ör. `site-audit`) ya da bu klasörü site deponuzun içine koyun ve dosyaları yükleyin.
2. [console.anthropic.com](https://console.anthropic.com) üzerinden bir API anahtarı alın.
3. Depo → **Settings → Secrets and variables → Actions → New repository secret**
   Ad: `ANTHROPIC_API_KEY`, değer: anahtarınız.
4. **Actions** sekmesi → "Haftalık Site Denetimi" → **Run workflow** ile ilk denemeyi yapın.

## Yerelde çalıştırma
```bash
npm install && npx playwright install chromium
export ANTHROPIC_API_KEY=sk-ant-...
npm run audit          # rapor: audit-output/report.md
```

## Ayarlar (`audit/config.mjs`)
- `LIGHTHOUSE_PATHS`: hız ölçümü yapılacak sayfalar
- `MAX_PAGES`: taranacak en fazla sayfa (varsayılan 60)
- Model: `CLAUDE_MODEL` ortam değişkeni (varsayılan `claude-sonnet-5-5`)
- Zamanlama: `.github/workflows/weekly-audit.yml` içindeki `cron`

## Maliyet
GitHub Actions açık depolarda ücretsizdir. Claude API bir çalıştırma için kabaca birkaç on sentlik kullanım yapar (sayfa sayısı ve görsellere bağlı).

## Düzeltme promptlarını kullanma
Issue'daki `text` bloklarından birini kopyalayın, site deponuzda `claude` komutunu çalıştırın ve yapıştırın.
