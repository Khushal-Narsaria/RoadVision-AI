// Captures README screenshots from the demo build: `npx vite --port 5109` then `node scripts/screenshots.mjs`.
import { chromium } from '@playwright/test';

const BASE = process.env.SHOT_URL || 'http://localhost:5109/RoadVision-AI/';
const OUT = 'docs/screenshots';
const sizes = { mobile: { width: 375, height: 812 }, tablet: { width: 768, height: 1024 }, desktop: { width: 1280, height: 1100 } };
const shots = [
  ['login', null, '#/login'],
  ['citizen-overview', 'Citizen', '#/'],
  ['report', 'Citizen', '#/report'],
  ['map', 'Citizen', '#/map'],
  ['authority-overview', 'Road authority', '#/'],
  ['queue', 'Road authority', '#/queue'],
  ['report-detail', 'Road authority', '#/reports/1'],
  ['analytics', 'Road authority', '#/analytics'],
];

const browser = await chromium.launch();
const errors = [];
for (const [size, viewport] of Object.entries(sizes)) {
  for (const [name, who, hash] of shots) {
    if (size !== 'desktop' && !['login', 'citizen-overview', 'authority-overview', 'queue'].includes(name)) continue;
    const page = await browser.newPage({ viewport, reducedMotion: 'reduce' });
    page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
    await page.goto(`${BASE}#/login`);
    if (who) {
      await page.getByRole('button', { name: `Continue as ${who}` }).click();
      await page.waitForURL(/#\/$/);
      await page.getByRole('heading', { name: /Hello|City overview/ }).waitFor();
      if (hash !== '#/') await page.evaluate((h) => { window.location.hash = h; }, hash);
      await page.waitForTimeout(1200);
    }
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${OUT}/${name}-${size}.png`, fullPage: false });
    await page.close();
  }
}
await browser.close();
console.log(errors.length ? errors.join('\n') : 'no page errors');
