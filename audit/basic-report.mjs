// API anahtarı olmadan çalışan, kurala dayalı rapor.
// Sonuna Claude sohbetine yapıştırılacak hazır bir prompt ekler.
import fs from 'node:fs/promises';
import { OUT } from './config.mjs';

export async function basicReport() {
  const c = JSON.parse(await fs.readFile(`${OUT}/collect.json`, 'utf8'));
  const lh = JSON.parse(await fs.readFile(`${OUT}/lighthouse.json`, 'utf8').catch(() => '[]'));
  const L = [];
  const icon = (bad, warn) => bad ? '🔴' : warn ? '🟡' : '🟢';

  const mob = c.pages.map(p => ({ url: p.url, ...p.viewports.mobile }));
  const desk = c.pages.map(p => ({ url: p.url, ...p.viewports.desktop }));
  const overflow = mob.filter(p => p.horizontalOverflow);
  const axe = desk.flatMap(p => (p.axe || []).map(v => ({ ...v, url: p.url })));
  const axeSerious = axe.filter(v => ['critical', 'serious'].includes(v.impact));
  const errs = desk.filter(p => p.consoleErrors?.length || p.failedRequests?.length || p.brokenImgs?.length);
  const seo = desk.map(p => {
    const issues = [];
    if (!p.title) issues.push('title yok');
    if (!p.description) issues.push('meta description yok');
    if (!p.canonical) issues.push('canonical yok');
    if (!p.hreflang?.length) issues.push('hreflang yok');
    if (!p.ogImage) issues.push('og:image yok');
    if ((p.h1?.length ?? 0) !== 1) issues.push(`${p.h1?.length ?? 0} adet H1`);
    if (p.imgsNoAlt?.length) issues.push(`${p.imgsNoAlt.length} görselde alt yok`);
    return { url: p.url, issues };
  }).filter(x => x.issues.length);
  const tr = desk.filter(p => !new URL(p.url).pathname.startsWith('/en'));
  const en = desk.filter(p => new URL(p.url).pathname.startsWith('/en'));
  const avg = k => lh.length ? Math.round(lh.reduce((s, x) => s + (x.scores?.[k] ?? 0), 0) / lh.length) : null;

  L.push(`# 🔍 Haftalık Site Denetimi — ${new Date().toLocaleDateString('tr-TR')}`, '',
    `Taranan sayfa: **${c.pages.length}** (TR ${tr.length} · EN ${en.length}) · Kırık bağlantı: **${c.brokenLinks.length}**`, '',
    '| Alan | Durum | Not |', '|---|---|---|',
    `| Mobil uyumluluk | ${icon(overflow.length, mob.some(p => p.smallTargets > 5))} | ${overflow.length} sayfada yatay taşma |`,
    `| TR/EN eşleşmesi | ${icon(false, tr.length !== en.length)} | TR ${tr.length}, EN ${en.length} sayfa |`,
    `| Bozuk bağlantılar | ${icon(c.brokenLinks.length, false)} | ${c.brokenLinks.length} adet |`,
    `| SEO | ${icon(avg('seo') !== null && avg('seo') < 80, seo.length)} | Lighthouse ort. ${avg('seo') ?? '-'}, ${seo.length} sayfada eksik etiket |`,
    `| Hız | ${icon(avg('performance') !== null && avg('performance') < 50, avg('performance') < 90)} | Lighthouse ort. ${avg('performance') ?? '-'} |`,
    `| Erişilebilirlik | ${icon(axeSerious.length, axe.length)} | ${axeSerious.length} ciddi, ${axe.length} toplam axe ihlali |`,
    `| Kod kalitesi | ${icon(false, errs.length)} | ${errs.length} sayfada konsol/istek/görsel hatası |`, '');

  if (c.brokenLinks.length) {
    L.push('## Bozuk bağlantılar', ...c.brokenLinks.map(b => `- \`${b.status}\` ${b.url} — bulunduğu sayfa: ${b.foundOn[0]}`), '');
  }
  if (overflow.length) L.push('## Mobilde yatay taşma', ...overflow.map(p => `- ${p.url}: ${p.overflowing.join(', ')}`), '');
  if (seo.length) L.push('## SEO eksikleri', ...seo.map(s => `- ${s.url}: ${s.issues.join(', ')}`), '');
  if (axe.length) L.push('## Erişilebilirlik (axe)', ...axe.map(v => `- **${v.impact}** ${v.help} (${v.count}×) — ${v.url} \`${v.sample}\``), '');
  if (errs.length) L.push('## Konsol ve yükleme hataları', ...errs.flatMap(p =>
    [...(p.consoleErrors || []), ...(p.failedRequests || []), ...(p.brokenImgs || []).map(i => `Kırık görsel: ${i}`)]
      .slice(0, 5).map(e => `- ${p.url}: ${e}`)), '');
  if (lh.length) L.push('## Lighthouse (mobil)', '| Sayfa | Perf | Erişim | SEO | LCP | CLS |', '|---|---|---|---|---|---|',
    ...lh.map(x => `| ${new URL(x.url).pathname} | ${x.scores?.performance ?? '-'} | ${x.scores?.accessibility ?? '-'} | ${x.scores?.seo ?? '-'} | ${x.metrics?.LCP ?? '-'} | ${x.metrics?.CLS ?? '-'} |`),
    '', ...lh.flatMap(x => (x.opportunities || []).map(o => `- ${new URL(x.url).pathname}: ${o}`)), '');

  L.push('---', '## 🤖 Yapay zekâ değerlendirmesi için',
    'Bu çalıştırmanın **Artifacts** bölümünden `site-audit` zip\'ini indir. İçindeki `collect.json`, `lighthouse.json` ve `screens/` klasöründen birkaç `_mobile_fold.png` görselini Claude sohbetine ekle ve şunu yapıştır:', '',
    '```text',
    'Ekteki dosyalar mirayincibasaran.com sitemin haftalık otomatik denetim verileri (Playwright, axe, Lighthouse).',
    'Varsayılan dil Türkçe, İngilizce sürüm /en/ altında. Lütfen:',
    '1) TR ve EN sayfaların metinlerini karşılaştır: eksik çeviri, iki dilde farklı bilgi, karşılığı olmayan sayfa.',
    '2) Türkçe ve İngilizce yazım/dil bilgisi hatalarını "yanlış → doğru" biçiminde listele.',
    '3) Ekran görüntülerinden görsel, tasarım ve UX sorunlarını belirt.',
    '4) Sorunları önem sırasına koy.',
    '5) Her sorun grubu için sitenin kaynak kodu deposunda Claude Code\'a yapıştırabileceğim, kendi başına anlaşılır bir düzeltme promptu yaz.',
    '```');

  await fs.writeFile(`${OUT}/report.md`, L.join('\n') + '\n');
  console.log('Temel rapor hazır (AI olmadan): audit-output/report.md');
}
