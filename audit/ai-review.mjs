// Toplanan verileri ve ekran görüntülerini Claude'a gönderir; Türkçe denetim raporu
// ve Claude Code için hazır düzeltme promptları üretir.
import fs from 'node:fs/promises';
import { OUT } from './config.mjs';

const KEY = process.env.ANTHROPIC_API_KEY;
const MODEL = process.env.CLAUDE_MODEL || 'claude-sonnet-5-5';
if (!KEY) {
  // Anahtar yoksa ücretsiz mod: kurala dayalı rapor + sohbete yapıştırılacak prompt
  const { basicReport } = await import('./basic-report.mjs');
  await basicReport();
  process.exit(0);
}

const collect = JSON.parse(await fs.readFile(`${OUT}/collect.json`, 'utf8'));
const lh = JSON.parse(await fs.readFile(`${OUT}/lighthouse.json`, 'utf8').catch(() => '[]'));

// Geçen haftanın özeti varsa karşılaştırma için ekle
const previous = await fs.readFile('previous-summary.json', 'utf8').catch(() => null);

// Metinleri ayır: TR ve EN (yazım + tutarlılık kontrolü için)
const texts = collect.pages.map(p => ({ url: p.url, lang: p.viewports.desktop?.lang, text: (p.text || '').slice(0, 3500) }));
const slim = collect.pages.map(p => ({ url: p.url, ...Object.fromEntries(Object.entries(p.viewports).map(([k, v]) => {
  const { screenshot, ...rest } = v; return [k, rest];
})) }));

// En fazla 8 görsel: ilk sayfaların mobil + masaüstü ilk ekranları
const images = [];
for (const p of collect.pages.slice(0, 4)) for (const vp of ['mobile', 'desktop']) {
  const f = p.viewports[vp]?.screenshot?.replace('.png', '_fold.png');
  const data = f && await fs.readFile(f).catch(() => null);
  if (data) images.push({ type: 'text', text: `Ekran görüntüsü: ${p.url} (${vp})` },
    { type: 'image', source: { type: 'base64', media_type: 'image/png', data: data.toString('base64') } });
}

const instructions = `Sen kıdemli bir web QA uzmanısın. ${collect.site} adlı kişisel portföy sitesinin haftalık denetimini yap.
Site varsayılan olarak Türkçe, İngilizce sürümü /en/ altında.

Aşağıdaki başlıklarda, yalnızca VERİYE ve GÖRSELLERE dayanan bulguları yaz (uydurma yok; emin değilsen "doğrulanmalı" de):
1. Özet tablo (alan | durum 🟢/🟡/🔴 | kısa not) — Mobil uyumluluk, TR/EN tutarlılığı, Yazım & dil bilgisi, Bozuk bağlantılar, SEO, Hız, Görsel/tasarım, Erişilebilirlik, Kod kalitesi, UX
2. Kritik sorunlar (önce düzeltilmesi gerekenler)
3. Her alan için ayrıntılı bulgular (sayfa URL'siyle)
   - TR/EN: eksik çevrilmiş bölümler, iki dilde farklı bilgiler (tarih, unvan, proje sayısı), karşılığı olmayan sayfalar, hreflang eksikliği
   - Yazım: Türkçe ve İngilizce metindeki yazım/dil bilgisi hatalarını "yanlış → doğru" biçiminde listele
4. Geçen haftaya göre değişim (veri varsa)
5. "Claude Code için düzeltme promptları": her sorun grubu için, sitenin kaynak kodu deposunda doğrudan çalıştırılabilecek, kendi başına anlaşılır bir prompt yaz. Her prompt bir \`\`\`text kod bloğunda olsun; hangi sayfa, sorun, beklenen sonuç ve doğrulama adımını içersin.

Rapor dili Türkçe, Markdown. Raporun en sonuna tek satır olarak şu biçimde bir JSON yaz:
SUMMARY_JSON: {"critical": <sayı>, "warnings": <sayı>, "scores": {"performance": .., "seo": .., "accessibility": ..}}`;

const payload = { collect: { ...collect, pages: slim }, lighthouse: lh, texts, previousSummary: previous };

const res = await fetch('https://api.anthropic.com/v1/messages', {
  method: 'POST',
  headers: { 'x-api-key': KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
  body: JSON.stringify({
    model: MODEL, max_tokens: 16000,
    messages: [{ role: 'user', content: [
      { type: 'text', text: instructions },
      { type: 'text', text: 'DENETİM VERİSİ (JSON):\n' + JSON.stringify(payload).slice(0, 400000) },
      ...images
    ] }]
  })
});
if (!res.ok) throw new Error(`Claude API hatası ${res.status}: ${await res.text()}`);
const out = await res.json();
const report = out.content.filter(c => c.type === 'text').map(c => c.text).join('\n');

const m = report.match(/SUMMARY_JSON:\s*(\{.*\})/);
if (m) await fs.writeFile(`${OUT}/summary.json`, m[1]);

const header = `# 🔍 Haftalık Site Denetimi — ${new Date().toLocaleDateString('tr-TR')}\n\n` +
  `Taranan sayfa: **${collect.pages.length}** · Kırık bağlantı: **${collect.brokenLinks.length}** · Model: ${MODEL}\n\n` +
  `Ekran görüntüleri ve ham veriler bu çalıştırmanın **Artifacts** bölümünde.\n\n---\n\n`;
let full = header + report.replace(/SUMMARY_JSON:.*$/m, '').trim() + '\n';
if (full.length > 60000) full = full.slice(0, 60000) + '\n\n…(rapor kısaltıldı; tamamı Artifacts içinde)\n';
await fs.writeFile(`${OUT}/report.md`, full);
await fs.writeFile(`${OUT}/report-full.md`, header + report);
console.log('Rapor hazır: audit-output/report.md');
