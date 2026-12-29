/** Opens the built app in Chrome at phone and desktop size and saves a picture of every screen. Usage: tsx scripts/look.ts <url> <folder> */
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
const [url, dir] = process.argv.slice(2); mkdirSync(dir, { recursive: true });
const d = JSON.parse(readFileSync('public/data/civics.json', 'utf8')), now = Date.now(), DAY = 86400000;
const events: object[] = []; d.questions.slice(0, 74).forEach((q: { id: string }, i: number) => { const ok = i % 6 !== 5; for (const back of i % 3 ? [9, 7, 3] : [2]) events.push({ t: now - back * DAY + i * 1000, q: q.id, ok, m: 'practice', s: 'a', a: 'x' }); });
events.sort((a: any, b: any) => a.t - b.t);
const seed = { v: 1, home: { state: 'TX', district: 1, at: '2026-12-20' }, settings: { interview: '2027-02-15', sound: false }, events, best: 14, lastRun: 6, awards: { first: 1, run10: 1, comeback: 1 }, answers: {}, tests: [{ t: now - 3 * DAY, s: 'z', right: 12, wrong: 3, passed: true }, { t: now - 5 * DAY, s: 'y', right: 9, wrong: 9, passed: false }], changed: [{ q: 'q061', old: 'Old Name', new: 'New Name', at: '2027-01-19' }] };
const b = await chromium.launch({ channel: 'chrome' }), errors: string[] = [];
async function tour(name: string, w: number, h: number, scheme: 'light' | 'dark') {
  const c = await b.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, serviceWorkers: 'block', hasTouch: w < 700, isMobile: w < 700 }), p = await c.newPage(); p.setDefaultTimeout(6000);
  p.on('pageerror', e => errors.push(`${name}: ${e.message}`)); p.on('console', m => { if (m.type() === 'error') errors.push(`${name}: ${m.text()}`); });
  const shot = async (n: string, full = false) => { await p.waitForTimeout(320); const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (wide > 0) errors.push(`${name} ${n}: ${wide}px too wide`);
    const small = await p.evaluate(() => [...document.querySelectorAll('button, select, a, summary, input:not([type=radio]):not([type=checkbox]):not([hidden])')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.height < 40 || r.width < 40) && e.tagName !== 'A'; }).map(e => (e.textContent || e.tagName).slice(0, 30))); if (small.length) errors.push(`${name} ${n}: small targets ${small.slice(0, 4)}`);
    await p.screenshot({ path: `${dir}/${name}-${n}.png`, fullPage: full }); };
  const tab = (t: string) => p.click(`nav button:has-text("${t}")`), give = async (t: string) => { await p.fill('textarea', t); await p.click('text=Check answer'); };
  await p.goto(url); await p.waitForSelector('.setup'); await shot('setup');
  await p.evaluate(s => localStorage.setItem('civics-sky', JSON.stringify(s)), seed); await p.reload(); await p.waitForSelector('.home'); await shot('home', true);
  for (const t of ['Browse', 'Progress', 'Settings']) { await tab(t); if (t === 'Browse') { await p.locator('.qlist summary').first().click(); await p.locator('.qlist summary').nth(60).click(); await shot('browse'); } else await shot(t.toLowerCase(), true); }
  await tab('Home'); await p.click('text=20 random questions'); await shot('play'); await give('banana split'); if (await p.locator('.retry').count()) await give('banana split'); await shot('wrong');
  await p.click('text=I was right'); await p.waitForTimeout(50); await p.click('.after .main'); await p.click('text=I don’t know'); await p.click('.after .main'); await p.keyboard.press('Escape');
  await p.click('.modes li:has-text("Survival") .mode'); await shot('survival'); await p.click('text=I don’t know'); await p.click('.after .main'); await shot('survival-end', true); await p.click('text=Home');
  await p.click('text=Start test'); for (let i = 0; i < 9; i++) await p.click('text=I don’t know'); await shot('test-end'); await c.close();
}
await Promise.all([tour('phone-light', 375, 812, 'light'), tour('phone-dark', 375, 812, 'dark'), tour('desk-light', 1280, 860, 'light'), tour('desk-dark', 1280, 860, 'dark'), tour('small', 320, 568, 'dark')].map(t => t.catch(e => errors.push(String(e.message).slice(0, 400)))));
await b.close(); console.log(errors.length ? [...new Set(errors)].join('\n') : 'No errors, nothing too wide, no small targets.');
