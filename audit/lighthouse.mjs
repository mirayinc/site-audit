// Önemli sayfalar için mobil Lighthouse ölçümü (performans, erişilebilirlik, SEO, en iyi uygulamalar).
import lighthouse from 'lighthouse';
import * as chromeLauncher from 'chrome-launcher';
import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import { SITE, LIGHTHOUSE_PATHS, OUT } from './config.mjs';

const chrome = await chromeLauncher.launch({
  chromePath: process.env.CHROME_PATH || chromium.executablePath(),
  chromeFlags: ['--headless=new', '--no-sandbox']
});
const results = [];
for (const p of LIGHTHOUSE_PATHS) {
  const url = SITE + p;
  try {
    const { lhr } = await lighthouse(url, { port: chrome.port, output: 'json', logLevel: 'error',
      onlyCategories: ['performance', 'accessibility', 'seo', 'best-practices'] });
    const score = k => Math.round((lhr.categories[k]?.score ?? 0) * 100);
    const a = lhr.audits;
    results.push({
      url,
      scores: { performance: score('performance'), accessibility: score('accessibility'), seo: score('seo'), bestPractices: score('best-practices') },
      metrics: { LCP: a['largest-contentful-paint']?.displayValue, CLS: a['cumulative-layout-shift']?.displayValue,
        TBT: a['total-blocking-time']?.displayValue, FCP: a['first-contentful-paint']?.displayValue },
      opportunities: Object.values(a)
        .filter(x => x.details?.type === 'opportunity' && (x.details.overallSavingsMs ?? 0) > 100)
        .sort((x, y) => y.details.overallSavingsMs - x.details.overallSavingsMs)
        .slice(0, 5).map(x => `${x.title} (~${Math.round(x.details.overallSavingsMs)} ms)`),
      failedSeoA11y: Object.values(a).filter(x => x.score === 0 && x.scoreDisplayMode === 'binary').map(x => x.title).slice(0, 15)
    });
    console.log(`✓ Lighthouse ${url}`);
  } catch (e) { results.push({ url, error: e.message }); }
}
await chrome.kill();
await fs.writeFile(`${OUT}/lighthouse.json`, JSON.stringify(results, null, 2));
