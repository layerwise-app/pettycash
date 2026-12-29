/**
 * Draws every icon from design/logo.svg, and the share image.
 * Run `pnpm icons` after changing the logo. It needs Google Chrome.
 */
import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const svg = await readFile('design/logo.svg', 'utf8');
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const page = await browser.newPage();

async function draw(size) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>*{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
  return page.screenshot();
}

const sizes = {
  'public/logo.png': 1024,
  'public/android-chrome-512x512.png': 512,
  'public/android-chrome-192x192.png': 192,
  'public/apple-touch-icon.png': 180,
  'public/favicon.png': 48,
  'public/favicon-32x32.png': 32,
  'public/favicon-16x16.png': 16
};
for (const [file, size] of Object.entries(sizes)) await writeFile(file, await draw(size));
await writeFile('design/logo.png', await draw(1024));
await copyFile('design/logo.svg', 'public/logo.svg');

// An .ico is a short table in front of the same PNG files.
const images = [16, 32, 48];
const files = [];
for (const size of images) files.push(await draw(size));
const head = Buffer.alloc(6 + 16 * files.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(files.length, 4);
let at = head.length;
files.forEach((file, i) => {
  const o = 6 + 16 * i;
  head.writeUInt8(images[i], o);
  head.writeUInt8(images[i], o + 1);
  head.writeUInt16LE(1, o + 4);
  head.writeUInt16LE(32, o + 6);
  head.writeUInt32LE(file.length, o + 8);
  head.writeUInt32LE(at, o + 12);
  at += file.length;
});
await writeFile('public/favicon.ico', Buffer.concat([head, ...files]));

// The share image: the book, the line, and a receipt from the sample.
const font = async (name) =>
  (await readFile(`node_modules/@fontsource-variable/${name}`)).toString('base64');
const receipt = (await readFile('public/sample/receipts/r17.jpg')).toString('base64');
await page.setViewportSize({ width: 1200, height: 630 });
await page.setContent(`<style>
@font-face{font-family:Hepta;font-weight:1 900;src:url(data:font/woff2;base64,${await font('hepta-slab/files/hepta-slab-latin-wght-normal.woff2')})}
@font-face{font-family:Libre;font-weight:100 900;src:url(data:font/woff2;base64,${await font('libre-franklin/files/libre-franklin-latin-wght-normal.woff2')})}
*{margin:0;box-sizing:border-box}body{width:1200px;height:630px;background:#d5d9d4;color:#14130f;font:500 27px/1.3 Libre;overflow:hidden;position:relative}
.s{position:absolute;border:2.5px solid #14130f}.mark{width:56px;height:56px}
h1{font:800 58px/1.07 Hepta;letter-spacing:-.03em}
</style>
<div class="s" style="left:796px;top:78px;width:360px;height:492px;background:#ffbfd0"></div>
<div class="s" style="left:780px;top:62px;width:360px;height:492px;background:#ffe669"></div>
<div class="s" style="left:764px;top:46px;width:360px;height:492px;background:#fff url(data:image/jpeg;base64,${receipt}) center/cover"></div>
<div style="position:absolute;left:64px;top:62px;display:flex;gap:18px;align-items:center;font:800 36px/1 Hepta;letter-spacing:-.03em">
<svg class="mark" ${svg.slice(4)} Petty Cash</div>
<h1 style="position:absolute;left:64px;top:170px;width:670px">Photograph the receipt, send it, and know when the money comes back.</h1>
<p style="position:absolute;left:64px;bottom:64px;width:600px">An expense app for small companies.</p>`);
await page.evaluate(() => document.fonts.ready);
await writeFile('public/og-image.png', await page.screenshot());
await browser.close();
