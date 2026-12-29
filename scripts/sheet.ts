/** Puts several pictures side by side. Usage: tsx scripts/sheet.ts <folder> <out> <height> <name...> */
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
const [dir, out, h, ...names] = process.argv.slice(2), b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage({ viewport: { width: 200, height: +h } });
await p.setContent(`<style>*{margin:0}body{display:inline-flex;gap:10px;background:#888;align-items:start}img{height:${h}px;object-fit:contain;object-position:top}</style>` + names.map(n => `<img src="data:image/png;base64,${readFileSync(`${dir}/${n}.png`).toString('base64')}">`).join(''));
const w = await p.evaluate(() => document.body.scrollWidth); await p.setViewportSize({ width: w, height: +h }); await p.screenshot({ path: `${dir}/${out}.png` }); await b.close();
