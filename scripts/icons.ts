/** Renders the PNG icons from the SVGs with the Chrome that is installed. Run only when the artwork changes. */
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
const b = await chromium.launch({ channel: 'chrome' });
for (const [src, out, n] of [['icon', 'icon-192', 192], ['icon', 'icon-512', 512], ['maskable', 'maskable-512', 512]] as const) {
  const p = await b.newPage({ viewport: { width: n, height: n } });
  await p.setContent(`<style>*{margin:0}svg{display:block;width:${n}px;height:${n}px}</style>${readFileSync(`public/icons/${src}.svg`, 'utf8')}`);
  await p.screenshot({ path: `public/icons/${out}.png`, omitBackground: true }); await p.close();
}
await b.close();
