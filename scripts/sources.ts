import { createHash } from 'node:crypto';
import type { Person, TestRules } from '../src/core/types';
import { nameTokens, splitName } from '../src/core/names';
import capitals from '../data/capitals.json' with { type: 'json' };
import { parsePdf, type ParsedPdf } from './parse-pdf';

export const URLS = {
  pdf: 'https://www.uscis.gov/sites/default/files/document/questions-and-answers/2025-Civics-Test-128-Questions-and-Answers.pdf',
  updates: 'https://www.uscis.gov/citizenship/find-study-materials-and-resources/check-for-test-updates',
  about: 'https://www.uscis.gov/citizenship-resource-center/naturalization-test-and-study-resources/2025-civics-test',
  legislators: 'https://unitedstates.github.io/congress-legislators/legislators-current.json',
  executive: 'https://unitedstates.github.io/congress-legislators/executive.json',
  senate: 'https://www.senate.gov/general/contact_information/senators_cfm.xml',
  clerk: 'https://clerk.house.gov/xml/lists/MemberData.xml',
  whitehouse: 'https://www.whitehouse.gov/administration/',
  speaker: 'https://www.speaker.gov/',
  house: 'https://www.house.gov/leadership',
  scotus: 'https://www.supremecourt.gov/about/biographies.aspx',
  nga: 'https://www.nga.org/governors/',
  wikipedia: 'https://en.wikipedia.org/w/api.php?action=parse&page=List_of_current_United_States_governors&prop=wikitext&format=json',
  usagov: 'https://www.usa.gov/states/',
};
/** What one source says about one seat today. */
export interface Obs { person: Person | null; id?: string; start?: string; end?: string; endYear?: number; uscis?: string[]; dated?: boolean }
export interface Reading { seats: Record<string, Obs>; future?: Record<string, Obs>; districts?: Record<string, number[]> }
export interface QuestionReading { parsed: ParsedPdf; hash: string }
export interface UscisMeta { rules: Pick<TestRules, 'ask' | 'pass' | 'fail'>; versions: string[] }

const BROWSER = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Safari/537.36';
export async function get(url: string): Promise<{ bytes: Uint8Array; text: string }> {
  let last: unknown;
  for (let i = 0; i < 3; i++) {
    if (i) await new Promise(r => setTimeout(r, 2000 * i));
    try {
      const r = await fetch(url, { headers: { 'user-agent': url.includes('wikipedia') ? 'civics-trainer/1.0 (open source study app)' : BROWSER, accept: '*/*' }, signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const bytes = new Uint8Array(await r.arrayBuffer());
      return { bytes, text: new TextDecoder().decode(bytes) };
    } catch (e) { last = e; }
  }
  throw new Error(`${url}: ${last instanceof Error ? last.message : last}`);
}

const ENT: Record<string, string> = { amp: '&', nbsp: ' ', rsquo: '’', lsquo: '‘', quot: '"', apos: "'", lt: '<', gt: '>' };
export const decode = (s: string) => s.replace(/&#x([\da-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&(\w+);/g, (m, n) => ENT[n] ?? m);
export const htmlLines = (h: string) => decode(h.replace(/<(script|style|svg|head)\b[\s\S]*?<\/\1>/gi, '').replace(/<\/?(p|div|li|h\d|tr|br|td|section|ul|a)\b[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' '))
  .split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
const tag = (x: string, t: string) => decode(x.match(new RegExp(`<${t}>([^<]*)</${t}>`))?.[1] ?? '').replace(/\s+/g, ' ').trim();
const need = (ok: unknown, msg: string) => { if (!ok) throw new Error(msg); };
const CODE = Object.fromEntries(Object.entries(capitals).map(([k, v]) => [v[0], k]));
CODE['Virgin Islands'] = CODE['United States Virgin Islands'] = 'VI';
const person = (p: Partial<Person> & { full: string; first: string; last: string }): Person => Object.fromEntries(Object.entries(p).filter(([, v]) => v)) as unknown as Person;

/** A Congress always ends on January 3 of the next odd year. */
export const congressEnd = (start: string) => { let y = +start.slice(0, 4); if (y % 2 === 0) y++; else if (start.slice(5) >= '01-03') y += 2; return `${y}-01-03`; };
export function readLegislators(text: string, today: string): Reading {
  const seats: Record<string, Obs> = {}, future: Record<string, Obs> = {};
  let sen = 0, rep = 0;
  for (const l of JSON.parse(text)) {
    const p = person({ full: l.name.official_full ?? `${l.name.first} ${l.name.last}`, first: l.name.first, last: l.name.last, nick: l.name.nickname, middle: l.name.middle, suffix: l.name.suffix });
    for (const t of l.terms) {
      if (t.end <= today) continue;
      const key = t.type === 'sen' ? `sen:${t.state}:${t.class}` : `rep:${t.state}:${t.district}`;
      const obs: Obs = { person: p, id: l.id.bioguide, start: t.start, end: t.end, dated: true };
      if (t.start > today) { future[key] = obs; continue; }
      seats[key] = obs; if (t.type === 'sen') sen++; else rep++;
    }
    for (const r of l.leadership_roles ?? [])
      if (r.title === 'Speaker of the House' && r.start <= today && (r.end ?? congressEnd(r.start)) > today)
        seats.speaker = { person: p, id: l.id.bioguide, start: r.start, end: r.end ?? congressEnd(r.start), dated: true };
  }
  need(sen >= 90 && sen <= 100 && rep >= 400 && rep <= 441, `implausible congress-legislators file: ${sen} senators, ${rep} representatives in office`);
  return { seats, future };
}
export function readExecutive(text: string, today: string): Reading {
  const seats: Record<string, Obs> = {};
  for (const l of JSON.parse(text)) for (const t of l.terms) {
    if (t.start > today || t.end <= today) continue;
    seats[t.type === 'prez' ? 'president' : 'vicePresident'] = { person: person({ full: l.name.official_full ?? [l.name.first, l.name.middle, l.name.last].filter(Boolean).join(' '), first: l.name.first, last: l.name.last, nick: l.name.nickname, middle: l.name.middle, suffix: l.name.suffix }), start: t.start, end: t.end, dated: true };
  }
  need(seats.president, 'no current president in executive.json');
  return { seats };
}
export function readSenate(text: string): Reading {
  const seats: Record<string, Obs> = {}, cls: Record<string, number> = { 'Class I': 1, 'Class II': 2, 'Class III': 3 };
  for (const [, m] of text.matchAll(/<member>([\s\S]*?)<\/member>/g)) {
    const first = tag(m, 'first_name'), last = tag(m, 'last_name'), c = cls[tag(m, 'class')];
    if (last && c) seats[`sen:${tag(m, 'state')}:${c}`] = { person: { ...splitName(`${first} ${last}`), last: last.replace(/,.*$/, '') }, id: tag(m, 'bioguide_id') };
  }
  const n = Object.keys(seats).length;
  need(n >= 90 && n <= 100, `implausible senate.gov file: ${n} senators`);
  return { seats };
}
export function readClerk(text: string, today: string): Reading {
  const congress = Number(text.match(/<congress-num>(\d+)/)?.[1]);
  need(congress > 100, 'Clerk file has no congress number');
  const end = `${1789 + 2 * congress}-01-03`, seats: Record<string, Obs> = {}, districts: Record<string, number[]> = {};
  need(end > today, `Clerk file still lists the ${congress}th Congress, which ended ${end}`);
  let filled = 0;
  for (const [, m] of text.matchAll(/<member>([\s\S]*?)<\/member>/g)) {
    const [, code, d] = m.match(/<statedistrict>(\w\w)(\d\d)</) ?? [];
    if (!code) continue;
    const st = code === 'AQ' ? 'AS' : code; // the Clerk still uses the old FIPS code for American Samoa
    (districts[st] ??= []).push(+d);
    const last = tag(m, 'lastname'), sworn = m.match(/<sworn-date date="(\d{4})(\d\d)(\d\d)"/);
    const start = sworn ? `${sworn[1]}-${sworn[2]}-${sworn[3]}` : undefined;
    if (!last || (start && start > today)) { seats[`rep:${st}:${+d}`] = { person: null }; continue; }
    filled++;
    seats[`rep:${st}:${+d}`] = { person: person({ full: tag(m, 'official-name') || `${tag(m, 'firstname')} ${last}`, first: tag(m, 'firstname'), last, middle: tag(m, 'middlename'), suffix: tag(m, 'suffix') }), id: tag(m, 'bioguideID'), start, end, dated: true };
  }
  const n = Object.keys(seats).length;
  need(n === 441 && filled >= 400, `implausible Clerk file: ${n} seats, ${filled} filled`);
  for (const d of Object.values(districts)) d.sort((a, b) => a - b);
  return { seats, districts };
}
export function readUscis(text: string): Reading {
  const lines = htmlLines(text), from = lines.findIndex(l => /^Civics Test \(2025.*Updates/.test(l));
  need(from >= 0, 'USCIS updates page: 2025 section not found');
  const seats: Record<string, Obs> = {};
  const grab = (re: RegExp, key: string) => {
    const i = lines.findIndex((l, i) => i > from && re.test(l));
    if (i < 0) return;
    const names: string[] = [];
    for (const l of lines.slice(i + 1)) { if (/^\d+\. |^Last Reviewed|^Civics Test/.test(l) || names.length > 5) break; names.push(l); }
    if (!names.length || names.some(n => n.length > 60)) return;
    const full = names.find(n => nameTokens(n).length > 1) ?? names[0];
    seats[key] = { person: splitName(full), uscis: names };
  };
  grab(/name of the Speaker of the House/i, 'speaker'); grab(/name of the President of/i, 'president');
  grab(/name of the Vice President/i, 'vicePresident'); grab(/Chief Justice of the United States now/i, 'chiefJustice');
  need(Object.keys(seats).length === 4, 'USCIS updates page: could not read all four officials');
  return { seats };
}
/** Passing rules and the test versions USCIS mentions, from its two web pages. */
export function readMeta(about: string, updates: string): UscisMeta {
  const t = htmlLines(about).join(' ');
  const n = (re: RegExp, w: string) => { const m = t.match(re); if (!m) throw new Error(`USCIS test page: cannot find ${w}`); return Number(m[1]); };
  const all = `${t} ${htmlLines(updates).join(' ')}`;
  return {
    rules: { ask: n(/consisting of (\d+) questions/, 'questions asked'), pass: n(/must answer (\d+) questions correctly/, 'passing score'), fail: n(/answer (\d+) of the \d+ questions incorrectly/, 'failing score') },
    versions: [...new Set([...all.matchAll(/\b(20\d\d) (?:Naturalization )?Civics Test/gi)].map(m => m[1]))].sort(),
  };
}
const one = (key: string, name: string | undefined, what: string): Reading => { need(name && nameTokens(name).length > 1, `${what}: name not found`); return { seats: { [key]: { person: splitName(name!) } } }; };
export function readWhitehouse(text: string): Reading {
  const l = htmlLines(text), f = (t: string) => l.map(x => x.match(new RegExp(`^${t} ([A-Z].{3,40})$`))?.[1]).find(Boolean);
  return { seats: { ...one('president', f('President'), 'whitehouse.gov').seats, ...one('vicePresident', f('Vice President'), 'whitehouse.gov').seats } };
}
export const readSpeaker = (t: string) => one('speaker', decode(t.match(/<title>[^<]*Speaker of the House ([^<|]+?)\s*(?:[|-] [^<]*)?<\/title>/)?.[1] ?? ''), 'speaker.gov');
export const readHouse = (t: string) => one('speaker', decode(t.match(/Speaker of the House<\/a><\/h2>[\s\S]{0,400}?<h3>(?:Rep\. )?([^<]+)<\/h3>/)?.[1] ?? ''), 'house.gov');
export const readScotus = (t: string) => one('chiefJustice', htmlLines(t).map(l => l.match(/^(.{5,50}?), Chief Justice of the United States,/)?.[1]).find(Boolean), 'supremecourt.gov');
export function readNga(text: string): Reading {
  const seats: Record<string, Obs> = {};
  for (const [, st, n] of text.matchAll(/<small class="state">([^<]+)<\/small>\s*Gov\.\s*([^<]+?)\s*</g)) {
    const c = CODE[decode(st).trim()]; if (c) seats[`gov:${c}`] = { person: splitName(decode(n)) };
  }
  need(Object.keys(seats).length >= 50, `implausible NGA page: ${Object.keys(seats).length} governors`);
  return { seats };
}
export function readWikipedia(text: string, today: string): Reading {
  const w: string = JSON.parse(text).parse.wikitext['*'], seats: Record<string, Obs> = {};
  for (const row of w.split(/\n\|-/)) {
    const st = row.match(/\[\[Governor of [^\]|]+\|([^\]]+)\]\]/)?.[1], nm = row.match(/scope="row"[^|]*\|\s*\{\{sortname\|([^|}]+)\|([^|}]+)/);
    const d = row.match(/\{\{dts\|(\d{4})\|(\d+)\|(\d+)/), c = st && CODE[st.trim()];
    if (!c || !nm) continue;
    const start = d ? `${d[1]}-${d[2].padStart(2, '0')}-${d[3].padStart(2, '0')}` : undefined;
    if (start && start > today) continue;
    const y = row.match(/\n\|\s*(20\d\d)\b/)?.[1], first = nm[1].trim(), last = nm[2].trim().replace(/,? (Jr\.?|Sr\.?|I{2,3}|IV)$/, '');
    seats[`gov:${c}`] = { person: { full: `${first} ${nm[2].trim()}`, first, last }, start, ...(y ? { endYear: +y } : {}), dated: !!start };
  }
  need(Object.keys(seats).length >= 50, `implausible Wikipedia list: ${Object.keys(seats).length} governors`);
  return { seats };
}
export function readUsagov(pages: Record<string, string>): Reading {
  const seats: Record<string, Obs> = {};
  for (const [c, t] of Object.entries(pages)) {
    const n = t.match(/field-governor field--type-link[^>]*>\s*<a[^>]*>\s*Governor ([^<]+?)\s*</)?.[1];
    if (n) seats[`gov:${c}`] = { person: splitName(decode(n)) };
  }
  need(Object.keys(seats).length >= 45, `usa.gov: only ${Object.keys(seats).length} governors readable`);
  return { seats };
}

export type Settled<T> = { ok: true; value: T } | { ok: false; error: string };
export interface Fetched { readings: Record<string, Settled<Reading>>; questions: Settled<QuestionReading>; meta: Settled<UscisMeta> }
const settle = async <T>(f: () => Promise<T>): Promise<Settled<T>> => { try { return { ok: true, value: await f() }; } catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) }; } };

export async function fetchAll(today: string, prevHash = '', prevParsed?: ParsedPdf): Promise<Fetched> {
  const t = async (u: string) => (await get(u)).text, updates = settle(() => t(URLS.updates));
  const usagov = async () => {
    const out: Record<string, string> = {}, todo = Object.entries(capitals).filter(([c]) => c !== 'DC');
    await Promise.all(Array.from({ length: 6 }, async () => { for (let e; (e = todo.pop());) { const slug = e[1][0]!.toLowerCase().replace(/\./g, '-').replace(/[\s-]+/g, '-'); try { out[e[0]] = await t(URLS.usagov + slug); } catch { /* one missing page is fine */ } } }));
    return readUsagov(out);
  };
  const jobs: Record<string, () => Promise<Reading>> = {
    uscis: async () => { const u = await updates; if (!u.ok) throw new Error(u.error); return readUscis(u.value); },
    legislators: async () => readLegislators(await t(URLS.legislators), today), executive: async () => readExecutive(await t(URLS.executive), today),
    senate: async () => readSenate(await t(URLS.senate)), clerk: async () => readClerk(await t(URLS.clerk), today),
    whitehouse: async () => readWhitehouse(await t(URLS.whitehouse)), speaker: async () => readSpeaker(await t(URLS.speaker)),
    house: async () => readHouse(await t(URLS.house)), scotus: async () => readScotus(await t(URLS.scotus)),
    nga: async () => readNga(await t(URLS.nga)), wikipedia: async () => readWikipedia(await t(URLS.wikipedia), today), usagov,
  };
  const [entries, questions, meta] = await Promise.all([
    Promise.all(Object.entries(jobs).map(async ([k, f]) => [k, await settle(f)] as const)),
    settle(async () => {
      const { bytes } = await get(URLS.pdf); need(bytes[0] === 0x25 && bytes[1] === 0x50, 'the USCIS PDF link did not return a PDF');
      const hash = createHash('sha256').update(bytes).digest('hex');
      return { hash, parsed: hash === prevHash && prevParsed ? prevParsed : await parsePdf(bytes) };
    }),
    settle(async () => { const u = await updates; if (!u.ok) throw new Error(u.error); return readMeta(await t(URLS.about), u.value); }),
  ]);
  return { readings: Object.fromEntries(entries), questions, meta };
}
