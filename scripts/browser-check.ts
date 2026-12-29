/** Plays the built app in a real Chrome, served from a sub-folder as on GitHub Pages. Run "npm run build" first. */
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import type { CivicsData } from '../src/core/types';
import { resolve } from '../src/core/officials';

const TYPE: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain', '.webmanifest': 'application/manifest+json' };
/** One server per scenario, so they can run at the same time. "swap" replaces single files. */
async function site() {
  const swap: Record<string, string | null> = {}, asked: string[] = [], srv = createServer((q, r) => {
    let p = q.url!.split('?')[0]; if (!p.startsWith('/civics/')) { r.writeHead(404).end(); return; } p = p.slice(8) || 'index.html'; asked.push(q.url!);
    if (p in swap) { if (swap[p] === null) { q.socket.destroy(); return; } r.writeHead(200, { 'content-type': TYPE[extname(p)] }).end(swap[p]); return; }
    const f = join('dist', p); if (!existsSync(f)) { r.writeHead(404).end(); return; } r.writeHead(200, { 'content-type': TYPE[extname(p)] ?? 'application/octet-stream', 'cache-control': 'max-age=600' }).end(readFileSync(f));
  }); await new Promise<void>(ok => srv.listen(0, '127.0.0.1', ok)); const port = (srv.address() as { port: number }).port;
  return { swap, asked, url: `http://localhost:${port}/civics/`, stop: () => { srv.closeAllConnections(); srv.close(); } };
}
const D = JSON.parse(readFileSync('dist/data/civics.json', 'utf8')) as CivicsData, R = { state: 'VT', district: 0 };
const b = await chromium.launch({ channel: 'chrome' }); let bad = 0;
const eq = (a: unknown, e: unknown, what: string) => { if (JSON.stringify(a) !== JSON.stringify(e)) throw new Error(`${what}: expected ${JSON.stringify(e)}, got ${JSON.stringify(a)}`); };
const store = (p: Page) => p.evaluate(() => JSON.parse(localStorage.getItem('civics-sky')!));
const begin = async (c: BrowserContext, url: string) => { const p = await c.newPage(); p.setDefaultTimeout(6000); await p.goto(url); await p.selectOption('select', R.state); await p.click('text=Start'); await p.waitForSelector('.home'); return p; };
/** A right answer to the question on screen, the way a person would say it. */
const know = async (p: Page, d = D) => { const n = +(await p.locator('.ask .kicker').innerText()).match(/\d+/)![0], q = d.questions[n - 1], x = resolve(q, d, R, new Date().toISOString().slice(0, 10)); return { q, a: x.answers.slice(0, q.needs).map(a => a.text.replace(/\s*\[.*/, '')).join(', ') }; };
const say = async (p: Page, t: string) => { await p.fill('textarea', t); await p.keyboard.press('Enter'); };
const ready = (p: Page) => p.evaluate(async () => { await navigator.serviceWorker.ready; if (!navigator.serviceWorker.controller) await new Promise(r => navigator.serviceWorker.addEventListener('controllerchange', r, { once: true })); });

async function scenario(name: string, run: (s: Awaited<ReturnType<typeof site>>, c: BrowserContext) => Promise<void>, opt: Parameters<typeof b.newContext>[0] = {}) {
  const s = await site(), c = await b.newContext({ viewport: { width: 375, height: 812 }, ...opt }), errors: string[] = []; await c.addInitScript('window.__name = f => f'); c.on('page', p => p.on('pageerror', e => errors.push(e.message)));
  try { await run(s, c); if (errors.length) throw new Error('page errors: ' + errors.join('; ')); console.log(`ok    ${name}`); } catch (e) { bad++; console.log(`FAIL  ${name}\n      ${String((e as Error).message).slice(0, 500)}`); }
  await c.close(); s.stop();
}
await Promise.all([
  scenario('test: 12 right answers end it with a pass, by keyboard only, answers never shown early', async (s, c) => {
    const p = await begin(c, s.url); await p.keyboard.press('1');
    for (let i = 0; i < 12; i++) { await p.waitForSelector('.ask'); eq(await p.locator('.answers').count(), 0, 'answers on screen'); eq((await p.locator('.counters').innerText()).replace(/\s/g, ''), `${i}/120/9`, 'counters'); await say(p, (await know(p)).a); }
    await p.waitForSelector('text=You passed.'); const v = await store(p); eq([v.tests.length, v.tests[0].right, v.tests[0].wrong, v.tests[0].passed], [1, 12, 0, true], 'record'); eq(v.events.length, 12, 'answers counted');
  }),
  scenario('test: 9 wrong end it; "I was right" reopens it and the stats follow', async (s, c) => {
    const p = await begin(c, s.url); await p.click('text=Start test'); for (let i = 0; i < 9; i++) await p.click('text=I don’t know'); await p.waitForSelector('text=Not a pass'); eq((await store(p)).tests.length, 1, 'history');
    await p.locator('.review .link:has-text("I was right")').first().click(); await p.waitForSelector('text=not decided yet'); let v = await store(p); eq(v.tests.length, 0, 'history after reopening'); eq(v.events.filter((e: any) => e.ok).length, 1, 'right answers'); eq(v.corrections.length, 1, 'corrections');
    await p.click('text=Continue'); await p.click('text=I don’t know'); await p.waitForSelector('text=Not a pass'); v = await store(p); eq([v.tests[0].right, v.tests[0].wrong, v.events.length], [1, 9, 10], 'final record');
  }),
  scenario('survival: no repeats, resumes after closing, new best, correction continues the run', async (s, c) => {
    const p = await begin(c, s.url), seen = new Set<string>(); await p.click('.mode:has-text("Survival")');
    const one = async () => { const { q, a } = await know(p); if (seen.has(q.id)) throw new Error('repeat ' + q.id); seen.add(q.id); await say(p, a); await p.waitForSelector('.verdict.ok', { timeout: 4000 }).catch(() => { throw new Error(`"${a}" refused for ${q.text}`); }); await p.keyboard.press('Enter'); await p.waitForSelector('textarea'); };
    for (let i = 0; i < 6; i++) await one(); const at = await p.locator('.ask h2').innerText();
    await p.goto('about:blank'); await p.goto(s.url); await p.click('text=Go on from 6'); eq(await p.locator('.ask h2').innerText(), at, 'question after reopening');
    await p.click('text=I don’t know'); await p.waitForSelector('.verdict.bad'); await p.click('text=I was right'); await p.click('.after .main'); eq((await store(p)).best, 7, 'best');
    for (let i = 0; i < 40; i++) await one(); await p.click('text=I don’t know'); await p.click('text=See results'); await p.waitForSelector('text=New best run'); const v = await store(p); eq([v.best, v.events.length, v.active.survival.results.length], [47, 48, 48], 'numbers');
  }),
  scenario('practice: 20 questions, unclear answers get one more try, score adds up', async (s, c) => {
    const p = await begin(c, s.url); await p.click('.mode:has-text("Practice")'); await say(p, '   '); await p.waitForSelector('text=Type or say an answer first'); let right = 0;
    for (let i = 0; i < 20; i++) { const { a } = await know(p); if (i % 4 === 0) { await say(p, 'seventy bananas'); if (await p.locator('.retry').count()) { eq(await p.locator('.answers').count(), 0, 'answers shown before the second try'); await say(p, 'seventy bananas'); } await p.waitForSelector('.verdict.bad'); } else { await say(p, a); await p.waitForSelector('.verdict.ok'); right++; } await p.keyboard.press('Enter'); if (i < 19) await p.waitForSelector('textarea'); }
    await p.waitForSelector('.done .big'); eq((await p.locator('.done .big').innerText()).trim().replace(/\s+/g, ' '), `${right} of 20`, 'score'); eq(await p.locator('.done > section .review').count(), 20 - right, 'missed list');
  }),
  scenario('airplane mode: opens, plays and saves with the server gone', async (s, c) => {
    const p = await begin(c, s.url); await ready(p); await p.close(); s.stop(); await c.setOffline(true);
    const q = await c.newPage(); await q.goto(s.url); await q.waitForSelector('.home'); await q.click('.mode:has-text("Practice")'); await say(q, (await know(q)).a); await q.waitForSelector('.verdict.ok');
    eq(await q.evaluate(async () => { await document.fonts.ready; return [...document.fonts].filter(f => f.status === 'loaded').length > 2; }), true, 'fonts offline'); await q.reload(); await q.waitForSelector('.home'); eq((await store(q)).events.length, 1, 'saved answers');
    await q.click('nav button:has-text("Settings")'); await q.click('text=Check for updates now'); await q.waitForSelector('text=You are offline');
  }),
  scenario('app update: progress is kept, a running round is not interrupted', async (s, c) => {
    const p = await begin(c, s.url); await ready(p); await p.click('.mode:has-text("Practice")'); await say(p, (await know(p)).a); await p.waitForSelector('.verdict');
    s.swap['index.html'] = readFileSync('dist/index.html', 'utf8').replace('<title>Civics Sky', '<title>Civics Sky 2'); s.swap['sw.js'] = readFileSync('dist/sw.js', 'utf8').replace(/VERSION = '\w+'/, "VERSION = 'new'").replace(/"index.html":"\w+"/, '"index.html":"new"');
    await p.evaluate(async () => { const r = (await navigator.serviceWorker.getRegistration())!; await r.update(); while (!r.waiting) await new Promise(f => setTimeout(f, 50)); }); await p.waitForTimeout(300); eq(await p.title(), 'Civics Sky', 'title during a round');
    await p.keyboard.press('Escape'); await p.click('text=Update now'); await p.waitForFunction(() => document.title === 'Civics Sky 2'); await p.waitForSelector('.home'); eq((await store(p)).events.length, 1, 'saved answers'); await p.waitForSelector('text=Go on from question 2'); eq((await p.evaluate(() => caches.keys())).filter(k => k.startsWith('app-')), ['app-new'], 'old files removed');
  }),
  scenario('new governor: "What changed", back into practice, old results kept; broken files ignored', async (s, c) => {
    const p = await begin(c, s.url); await ready(p); const q61 = D.questions.find(q => q.office === 'governor')!, old = D.seats['gov:VT'].terms.at(-1)!.person.full;
    await p.evaluate(id => { const k = 'civics-sky', v = JSON.parse(localStorage.getItem(k)!); v.events = [9, 7, 3].map(d => ({ t: Date.now() - d * 864e5, q: id, ok: true, m: 'practice', s: 'x', a: '' })); localStorage.setItem(k, JSON.stringify(v)); }, q61.id);
    for (const junk of ['<html>oops', '{"schema":1}', JSON.stringify({ ...D, version: '2099-01-01T00:00:00.000Z', questions: D.questions.slice(1) }), JSON.stringify(D).slice(0, 90000), null]) { s.swap['data/civics.json'] = junk; await p.reload(); await p.waitForSelector('.home'); await p.waitForTimeout(150); eq(await p.locator('.changed').count(), 0, 'change card after a broken file'); }
    const N = structuredClone(D), at = new Date(Date.now() + 1000).toISOString(); N.version = at; N.checkedAt = at; const t = N.seats['gov:VT'].terms.at(-1)!; t.person = { full: 'Robin Sample', first: 'Robin', last: 'Sample' }; N.questions.push({ ...N.questions[1], id: 'q129', n: 129, text: 'A brand new question?' }); N.test.bank = 129; s.swap['data/civics.json'] = JSON.stringify(N);
    await p.reload(); await p.waitForSelector('.changed'); const card = await p.locator('.changed').innerText(); for (const w of [old, 'Robin Sample', 'A brand new question?']) if (!card.includes(w)) throw new Error(`card lacks ${w}: ${card}`);
    const v = await store(p); eq(v.events.filter((e: any) => e.relearn).length, 1, 'back into practice'); eq(v.events.length, 4, 'results kept'); await p.waitForSelector('text=of 129 stars lit'); await p.click('text=Got it');
    s.swap['data/civics.json'] = null; await p.reload(); await p.waitForSelector('text=of 129 stars lit'); eq(await p.locator('.changed').count(), 0, 'card stays away');
  }),
  scenario('old answers: a clear warning after seven days', async (s, c) => { const p = await begin(c, s.url); await p.clock.install({ time: Date.now() + 9 * 864e5 }); s.swap['data/civics.json'] = JSON.stringify(D); await p.reload(); await p.waitForSelector('.notice.warn'); }),
  scenario('phone keyboard open: question, field and button stay visible', async (s, c) => {
    const p = await begin(c, s.url); await p.click('.mode:has-text("Practice")'); for (const [w, h] of [[375, 420], [320, 300], [740, 220]]) { await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(80); for (const sel of ['.ask h2', 'textarea', 'text=Check answer']) { const r = (await p.locator(sel).boundingBox())!; if (r.y < 0 || r.y + Math.min(r.height, 40) > h) throw new Error(`${sel} hidden at ${w}x${h}: ${JSON.stringify(r)}`); } }
  }),
  scenario('export, reset and import give the same numbers back; bad files are refused', async (s, c) => {
    const p = await begin(c, s.url); await p.click('text=Start test'); for (let i = 0; i < 9; i++) await p.click('text=I don’t know'); await p.waitForSelector('text=Not a pass'); await p.click('nav button:has-text("Settings")'); const before = await store(p);
    const [d] = await Promise.all([p.waitForEvent('download'), p.click('button:text-is("Export")')]), file = await d.path(); await p.click('text=Reset stats'); await p.click('text=Delete stats'); eq((await store(p)).events.length, 0, 'after reset');
    await p.setInputFiles('input[type=file]', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"v":7}') }); await p.waitForSelector('text=not a progress file'); await p.setInputFiles('input[type=file]', file); await p.waitForSelector('text=Progress imported'); const v = await store(p); eq([v.events, v.tests, v.home], [before.events, before.tests, before.home], 'after import');
  }),
  scenario('no voice support: no microphone, no interview style, no errors', async (s, c) => { await c.addInitScript(() => { delete (window as any).webkitSpeechRecognition; delete (window as any).SpeechRecognition; Object.defineProperty(window, 'speechSynthesis', { value: undefined }); delete (window as any).speechSynthesis; }); const p = await begin(c, s.url); eq(await p.locator('text=Interview style').count(), 0, 'interview button'); await p.click('text=Start test'); eq(await p.locator('.mic').count(), 0, 'microphone'); await say(p, 'x'); }),
  scenario('interview style: spoken only, voice text can be fixed before it counts, notice shown first', async (s, c) => {
    await c.addInitScript(() => { const w = window as any; w.said = []; w.SpeechRecognition = w.webkitSpeechRecognition = class { onresult: any; onend: any; start() { setTimeout(() => this.onresult?.({ results: [[{ transcript: 'the' }], [{ transcript: 'the president' }]] }), 30); } stop() { setTimeout(() => this.onend?.(), 5); } }; speechSynthesis.speak = (u: any) => { w.said.push(u.text); setTimeout(() => u.onend?.(), 20); }; });
    const p = await begin(c, s.url); await p.click('text=Interview style'); await p.waitForSelector('.spoken'); const said = await p.evaluate(() => (window as any).said); eq(D.questions.some(q => q.text.replace(/[“”]/g, '') === said[0]), true, 'question spoken'); eq((await p.locator('.stage').innerText()).includes(said[0]), false, 'question on screen');
    await p.click('.mic'); await p.waitForSelector('text=leaves your device'); await p.click('text=Use voice'); await p.waitForFunction(() => document.querySelector('textarea')?.value === 'the president'); eq((await store(p)).events.length, 0, 'counted too early'); await p.fill('textarea', 'something else');
  }),
  scenario('private: nothing is requested from any other address', async (s, c) => { const out: string[] = []; c.on('request', r => { if (!r.url().startsWith(s.url) && !r.url().startsWith('blob:')) out.push(r.url()); }); const p = await begin(c, s.url); for (const t of ['Browse', 'Progress', 'Settings', 'Home']) await p.click(`nav button:has-text("${t}")`); eq(out, [], 'other addresses'); eq(s.asked.some(u => u.includes('VT')), false, 'state in a request'); }),
  scenario('contrast: every text is readable in both themes', async (s, c) => {
    const p = await begin(c, s.url), low: string[] = [];
    const look = async (n: string) => { await p.waitForTimeout(350); low.push(...(await p.evaluate(() => {
      const rgb = (x: string) => (x.match(/[\d.]+/g) ?? []).map(Number), L = (c: number[]) => { const [r, g, b] = c.map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; }; const out: string[] = [];
      for (const e of document.querySelectorAll('main *, nav *')) { if (![...e.childNodes].some(n => n.nodeType === 3 && n.textContent!.trim()) || e.closest('.sr, :disabled, svg, option') || !(e as HTMLElement).offsetParent) continue; const cs = getComputedStyle(e); let q: Element | null = e, bg = [0, 0, 0, 0]; while (q) { const x = rgb(getComputedStyle(q).backgroundColor); if (x.length === 3 || x[3] === 1) { bg = x; break; } q = q.parentElement; }
        const a = L(rgb(cs.color).slice(0, 3)), z = L(bg.slice(0, 3)), k = (Math.max(a, z) + .05) / (Math.min(a, z) + .05); if (k < 4.5) out.push(`${e.textContent!.trim().slice(0, 30)} ${k.toFixed(2)}`); } return out; })).map(x => `${n}: ${x}`)); };
    for (const scheme of ['light', 'dark'] as const) { await p.emulateMedia({ colorScheme: scheme }); for (const t of ['Browse', 'Progress', 'Settings', 'Home']) { await p.click(`nav button:has-text("${t}")`); await look(`${scheme} ${t}`); } await p.click('.mode:has-text("Survival")'); await look(`${scheme} play`); await say(p, (await know(p)).a); await look(`${scheme} right`); await p.click('.after .main'); await p.click('text=I don’t know'); await look(`${scheme} wrong`); await p.click('.after .main'); await look(`${scheme} result`); await p.click('text=Home'); } eq([...new Set(low)], [], 'low contrast');
  }),
]);
await b.close(); console.log(bad ? `${bad} failed` : 'All browser checks passed.'); process.exit(bad ? 1 : 0);
