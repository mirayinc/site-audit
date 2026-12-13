// Siteyi tarar; her sayfa için mobil/masaüstü ekran görüntüsü, erişilebilirlik (axe),
// SEO etiketleri, taşma, konsol hataları, kırık görseller ve bağlantı durumlarını toplar.
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import fs from 'node:fs/promises';
import { SITE, START_PATHS, MAX_PAGES, OUT, VIEWPORTS } from './config.mjs';

await fs.mkdir(`${OUT}/screens`, { recursive: true });
const browser = await chromium.launch();
const origin = new URL(SITE).origin;

const queue = START_PATHS.map(p => SITE + p);
const seen = new Set(queue);
const allLinks = new Map(); // url -> [bulunduğu sayfalar]
const pages = [];

const norm = u => { const x = new URL(u); x.hash = ''; return x.href; };
const slug = u => (new URL(u).pathname.replace(/\W+/g, '_').replace(/^_|_$/g, '') || 'home');

while (queue.length && pages.length < MAX_PAGES) {
  const url = queue.shift();
  const result = { url, viewports: {} };

  for (const [name, vp] of Object.entries(VIEWPORTS)) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, ...vp });
    const page = await ctx.newPage();
    const consoleErrors = [], failedRequests = [];
    page.on('console', m => m.type() === 'error' && consoleErrors.push(m.text()));
    page.on('pageerror', e => consoleErrors.push(String(e)));
    page.on('requestfailed', r => failedRequests.push(`${r.url()} (${r.failure()?.errorText})`));
    page.on('response', r => r.status() >= 400 && failedRequests.push(`${r.url()} (HTTP ${r.status()})`));

    let status = 0;
    try {
      const resp = await page.goto(url, { waitUntil: 'networkidle', timeout: 45000 });
      status = resp?.status() ?? 0;
    } catch (e) { consoleErrors.push(`Yükleme hatası: ${e.message}`); }

    const info = await page.evaluate(() => {
      const q = s => document.querySelector(s);
      const docW = document.documentElement.scrollWidth, winW = window.innerWidth;
      const overflowing = [...document.querySelectorAll('body *')]
        .filter(el => el.getBoundingClientRect().right > winW + 2)
        .slice(0, 8).map(el => el.tagName.toLowerCase() + (el.className ? '.' + String(el.className).split(' ')[0] : ''));
      const smallTargets = [...document.querySelectorAll('a, button')]
        .filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && (r.width < 24 || r.height < 24); }).length;
      return {
        lang: document.documentElement.lang,
        title: document.title,
        description: q('meta[name="description"]')?.content || null,
        canonical: q('link[rel="canonical"]')?.href || null,
        hreflang: [...document.querySelectorAll('link[rel="alternate"][hreflang]')].map(l => `${l.hreflang}:${l.href}`),
        ogImage: q('meta[property="og:image"]')?.content || null,
        h1: [...document.querySelectorAll('h1')].map(h => h.innerText.trim()),
        imgsNoAlt: [...document.images].filter(i => !i.hasAttribute('alt')).map(i => i.src).slice(0, 10),
        brokenImgs: [...document.images].filter(i => i.complete && i.naturalWidth === 0).map(i => i.src),
        horizontalOverflow: docW > winW + 2, overflowing, smallTargets,
        links: [...document.querySelectorAll('a[href]')].map(a => a.href),
        text: document.body.innerText.replace(/\s+\n/g, '\n').slice(0, 6000)
      };
    }).catch(() => ({ links: [] }));

    const shot = `${OUT}/screens/${slug(url)}_${name}.png`;
    await page.screenshot({ path: shot, fullPage: true }).catch(() => {});
    // AI için ilk ekran görüntüsü (tam sayfa görseller API sınırını aşabilir)
    await page.screenshot({ path: shot.replace('.png', '_fold.png') }).catch(() => {});

    let axe = [];
    if (name === 'desktop') {
      try {
        const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
        axe = r.violations.map(v => ({ id: v.id, impact: v.impact, help: v.help, count: v.nodes.length,
          sample: v.nodes[0]?.target?.join(' ') }));
      } catch {}
    }

    const { links, ...rest } = info;
    result.viewports[name] = { status, screenshot: shot, consoleErrors, failedRequests: [...new Set(failedRequests)], axe, ...rest };

    for (const l of links || []) {
      if (!/^https?:/.test(l)) continue;
      const n = norm(l);
      if (!allLinks.has(n)) allLinks.set(n, new Set());
      allLinks.get(n).add(url);
      if (new URL(n).origin === origin && !seen.has(n) && !/\.(pdf|jpe?g|png|webp|zip|svg|xml|json|txt|gif|ico|mp4)$/i.test(n)) {
        seen.add(n); queue.push(n);
      }
    }
    await ctx.close();
  }
  // Metni yalnızca bir kez sakla
  result.text = result.viewports.desktop?.text; delete result.viewports.desktop?.text; delete result.viewports.mobile?.text;
  pages.push(result);
  console.log(`✓ ${url}`);
}
await browser.close();

// Bağlantı kontrolü (dahili + harici)
const linkResults = [];
const check = async (u) => {
  for (const method of ['HEAD', 'GET']) {
    try {
      const r = await fetch(u, { method, redirect: 'follow', signal: AbortSignal.timeout(15000),
        headers: { 'user-agent': 'Mozilla/5.0 (site-audit bot)' } });
      if (r.status < 400 || method === 'GET') return r.status;
    } catch (e) { if (method === 'GET') return `ERR ${e.cause?.code || e.message}`; }
  }
};
const entries = [...allLinks.entries()];
for (let i = 0; i < entries.length; i += 8) {
  await Promise.all(entries.slice(i, i + 8).map(async ([u, from]) => {
    const status = await check(u);
    // LinkedIn vb. botları 999/429 ile engeller; bunlar "şüpheli" sayılır, kırık değil.
    const blocked = status === 999 || status === 429 || status === 403;
    if (typeof status !== 'number' || (status >= 400 && !blocked))
      linkResults.push({ url: u, status, foundOn: [...from] });
  }));
}

await fs.writeFile(`${OUT}/collect.json`, JSON.stringify({ site: SITE, date: new Date().toISOString(), pages, brokenLinks: linkResults }, null, 2));
console.log(`Bitti: ${pages.length} sayfa, ${linkResults.length} kırık bağlantı.`);
