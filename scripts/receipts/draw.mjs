// Draws the sample receipts as photos: `pnpm receipts`, or `pnpm receipts r07`.
// Needs Google Chrome. It runs without a window.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { papers } from '../../src/sample/receipts.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = join(here, '../..');
const out = join(root, 'public/sample/receipts');
mkdirSync(out, { recursive: true });

const fonts = { 'Share Tech Mono': 'share-tech-mono', 'Courier Prime': 'courier-prime', VT323: 'vt323' };
const html = `<style>${Object.entries(fonts)
  .map(([name, file]) =>
    [400, 700]
      .filter((weight) => weight === 400 || file === 'courier-prime')
      .map((weight) => `@font-face{font-family:"${name}";font-weight:${weight};src:url(/font/${file}-latin-${weight}-normal.woff2)}`)
      .join('')
  )
  .join('')}</style><script type="module">
import { printPaper, random } from '/paper.js';
import { photograph } from '/photo.js';
const surfaces = ['plywood','asphalt','dash','steel','canvas','concrete','cardboard','table'];
const load = Promise.all(['Share Tech Mono','Courier Prime','VT323'].map((f) => document.fonts.load('30px "' + f + '"')).concat(document.fonts.load('700 30px "Courier Prime"')));
window.draw = async (paper, seed) => {
  await load;
  const flat = printPaper(paper, seed);
  const r = random(seed * 7 + 3);
  const between = (a, b) => a + r() * (b - a);
  const width = 960, height = 1280;
  const ratio = flat.width / flat.height;
  let tall = 1.42; let wide = tall * ratio;
  if (wide > 1.0) { wide = 1.0; tall = wide / ratio; }
  const sign = () => (r() < 0.5 ? -1 : 1);
  const angle = between(0.5, 2.6);
  const shot = photograph(flat, {
    seed: seed * 1.37, on: surfaces.indexOf(paper.on), sheet: [wide, tall],
    pose: [sign() * between(0.02, 0.13), between(-0.13, 0.1), between(-0.07, 0.07)],
    shift: [between(-0.05, 0.05), between(-0.05, 0.05)],
    light: [Math.cos(angle) * between(0.55, 1), Math.sin(angle) * between(0.5, 0.95), 1],
    warm: paper.on === 'table' ? between(0.6, 0.95) : between(0.05, 0.6),
    crumple: r() < 0.3 ? between(0.8, 1.15) : between(0.2, 0.6),
    folds: [between(0.1, 0.42), between(-0.5, -0.18), r() < 0.35 ? 1 : 0, r() < 0.85 ? between(0.6, 1.1) : 0.15],
    hand: [between(-0.4, 0.4), between(-0.9, -0.5), between(-0.6, 0.6), -1]
  }, width, height);
  const small = document.createElement('canvas');
  small.width = 240; small.height = 320;
  const s = small.getContext('2d'); s.imageSmoothingQuality = 'high'; s.drawImage(shot, 0, 0, 240, 320);
  return [shot.toDataURL('image/jpeg', 0.8), small.toDataURL('image/jpeg', 0.78)];
};
</script>`;

const server = createServer((request, response) => {
  const path = new URL(request.url, 'http://x').pathname;
  if (path === '/') return response.setHeader('content-type', 'text/html').end(html);
  const font = /^\/font\/([a-z0-9-]+?)-latin-/.exec(path);
  const file = font
    ? join(root, 'node_modules/@fontsource', font[1], 'files', path.slice(6))
    : join(here, path.slice(1));
  try {
    response.setHeader('content-type', extname(file) === '.js' ? 'text/javascript' : 'font/woff2');
    response.end(readFileSync(file));
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
try {
  const page = await browser.newPage();
  page.on('pageerror', (error) => console.error(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction('window.draw');
  const only = process.argv.slice(2);
  for (const [id, paper] of Object.entries(papers)) {
    if (only.length && !only.includes(id)) continue;
    const [large, small] = await page.evaluate(([p, seed]) => window.draw(p, seed), [paper, Number(id.slice(1))]);
    for (const [data, name] of [[large, `${id}.jpg`], [small, `${id}-small.jpg`]])
      writeFileSync(join(out, name), Buffer.from(data.split(',')[1], 'base64'));
  }
  console.log(`Receipts drawn in public/sample/receipts`);
} finally {
  await browser.close();
  server.close();
}
