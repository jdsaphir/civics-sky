import { beforeAll, expect, test } from 'vitest';
import { merge, questionProblems } from '../scripts/merge';
import type { Fetched, Obs, Reading } from '../scripts/sources';
import { congressEnd } from '../scripts/sources';
import type { CivicsData, Seat } from '../src/core/types';
import { check } from '../src/core/checker';
import { fingerprint, holder, resolve } from '../src/core/officials';
import { validateData } from '../src/core/validate';
import { splitName } from '../src/core/names';
import { loadData } from './helpers';

/** Sources rebuilt from the published file, so each test changes exactly one thing. */
let base: CivicsData;
beforeAll(() => { base = loadData(); base.checkedAt = '2026-12-29T09:00:00.000Z'; for (const s of Object.values(base.seats)) delete s.checkedAt; });
const NAMES = ['legislators', 'executive', 'senate', 'clerk', 'uscis', 'whitehouse', 'speaker', 'house', 'scotus', 'nga', 'wikipedia', 'usagov'];
function sources(d: CivicsData): Fetched {
  const r: Record<string, Reading> = Object.fromEntries(NAMES.map(n => [n, { seats: {} }]));
  for (const [k, s] of Object.entries(d.seats)) {
    const t = s.terms.at(-1);
    const who = k.startsWith('rep') ? ['legislators', 'clerk'] : k.startsWith('sen') ? ['legislators', 'senate'] : t!.sources;
    for (const n of who) { if (s.status === 'vacant') { if (n === 'clerk') r[n].seats[k] = { person: null }; continue; }
      const dated = !['senate', 'uscis', 'whitehouse', 'speaker', 'house', 'scotus', 'nga', 'usagov'].includes(n);
      r[n].seats[k] = { person: t!.person, ...(dated ? { start: t!.start ?? undefined, end: t!.end ?? undefined, endYear: t!.endYear, dated } : {}), ...(n === 'uscis' ? { uscis: t!.uscis } : {}) }; }
    for (const [n, name] of Object.entries(s.stale ?? {})) r[n].seats[k] = { person: splitName(name) };
  }
  r.clerk.districts = Object.fromEntries(d.places.map(p => [p.code, p.districts]));
  return { readings: Object.fromEntries(Object.entries(r).map(([k, value]) => [k, { ok: true as const, value }])), questions: { ok: true, value: { hash: d.pdfHash, parsed: { form: d.test.form, title: '2025 version', rules: { form: d.test.form, bank: d.test.bank, ask: d.test.ask, pass: d.test.pass }, sections: d.sections, questions: d.questions } } }, meta: { ok: true, value: { rules: { ask: 20, pass: 12, fail: 9 }, versions: ['2008', '2020', '2025'] } } };
}
/** Everyone re-elected: the state of things once the new Congress has settled in. */
function renew(f: Fetched) {
  for (const s of ['legislators', 'clerk']) for (const o of Object.values(seats(f, s))) if (o.end && o.end <= '2027-01-03') Object.assign(o, { start: '2027-01-03', end: '2029-01-03' });
  return f;
}
const seats = (f: Fetched, s: string) => { const r = f.readings[s]; if (!r.ok) throw new Error(s); return r.value.seats; };
const down = (f: Fetched, ...s: string[]) => { for (const x of s) f.readings[x] = { ok: false, error: 'HTTP 403' }; };
const run = (d: CivicsData, f: Fetched, at: string) => { const r = merge(d, f, d.extras, at); expect(validateData(r.data)).toEqual([]); return r; };
const TX = { state: 'TX', district: 1 }, Q = (d: CivicsData, n: number) => d.questions[n - 1];
const says = (d: CivicsData, n: number, on: string, r = TX) => resolve(Q(d, n), d, r, on);
const obs = (name: string, extra: Partial<Obs> = {}): Obs => ({ person: splitName(name), ...extra });

test('a quiet day changes nothing but the date', () => {
  const r = run(base, sources(base), '2026-12-30T09:00:00.000Z');
  expect(r.issues).toEqual([]); expect(r.data.changes).toEqual(base.changes); expect(r.data.checkedAt.slice(0, 10)).toBe('2026-12-30');
  for (const q of base.questions) expect(fingerprint(q, r.data, TX, '2026-12-30')).toBe(fingerprint(q, base, TX, '2026-12-30'));
});
test('a day offline: everything is kept, and the check date does not move forward', () => {
  const f = sources(base); down(f, ...NAMES); f.questions = { ok: false, error: 'timeout' }; f.meta = { ok: false, error: 'timeout' };
  let d = base; const old = JSON.stringify(base.seats['gov:TX'].terms);
  for (const day of ['30', '31']) { const r = run(d, f, `2026-12-${day}T09:00:00.000Z`); expect(r.issues).toEqual([]); d = r.data; }
  expect(JSON.stringify(d.seats['gov:TX'].terms)).toBe(old); expect(d.questions).toEqual(base.questions); expect(says(d, 61, '2026-12-31').checkedAt.slice(0, 10)).toBe('2026-12-29');
  expect(run(d, f, '2027-01-01T09:00:00.000Z').issues.length).toBeGreaterThan(10); // third failure in a row: tell the owner
});
test('one source announces a new governor: the old answer stays, marked as being checked, with one issue', () => {
  const f = renew(sources(base)); seats(f, 'nga')['gov:TX'] = obs('Pat Example');
  const r = run(base, f, '2027-01-19T18:00:00.000Z'); expect(says(r.data, 61, '2027-01-19')).toMatchObject({ status: 'checking', answers: [{ text: base.seats['gov:TX'].terms.at(-1)!.person.full }] });
  expect(r.issues.map(i => i.key)).toEqual(['seat gov:TX']); expect(r.data.changes).toEqual(base.changes);
});
test('Texas governor handover: the day before, the day itself and the day after', () => {
  const old = base.seats['gov:TX'].terms.at(-1)!.person.full, before = run(base, renew(sources(base)), '2027-01-18T09:00:00.000Z').data;
  expect(says(before, 61, '2027-01-18')).toMatchObject({ status: 'ok', answers: [{ text: old }] }); expect(check(Q(before, 61), 'Pat Example', before, TX, '2027-01-18').verdict).not.toBe('right');
  const f = sources(before); seats(f, 'nga')['gov:TX'] = obs('Pat Example'); seats(f, 'wikipedia')['gov:TX'] = obs('Pat Example', { start: '2027-01-19', endYear: 2031, dated: true });
  const r = run(before, f, '2027-01-19T20:00:00.000Z'); expect(says(r.data, 61, '2027-01-19')).toMatchObject({ status: 'ok', answers: [{ text: 'Pat Example' }] });
  expect(says(r.data, 61, '2027-01-18').answers[0].text).toBe(old); expect(r.data.changes[0]).toMatchObject({ seat: 'gov:TX', old, new: 'Pat Example', questions: ['q061'] });
  expect(check(Q(r.data, 61), old, r.data, TX, '2027-01-20').verdict).toBe('wrong'); expect(check(Q(r.data, 61), 'Governor Example', r.data, TX, '2027-01-20').verdict).toBe('right');
  // usa.gov still shows the old name for weeks: known to lag, no alarm.
  expect(run(r.data, f, '2027-01-20T09:00:00.000Z').issues).toEqual([]);
});
test('a governor-elect listed early with a future start date is not the answer yet', () => {
  const f = sources(base); delete seats(f, 'wikipedia')['gov:TX']; // our reader skips rows whose term starts later
  expect(says(run(base, f, '2027-01-10T09:00:00.000Z').data, 61, '2027-01-10').answers[0].text).toBe(base.seats['gov:TX'].terms.at(-1)!.person.full);
});
test('new Congress: January 2, 3, 4 and after both sources update', () => {
  const rep = (d: CivicsData, on: string) => says(d, 29, on), old = base.seats['rep:TX:1'].terms.at(-1)!.person.full, sen = base.seats['sen:TX:2'].terms.at(-1)!.person.full;
  const d2 = run(base, sources(base), '2027-01-02T09:00:00.000Z').data;
  expect(rep(d2, '2027-01-02')).toMatchObject({ status: 'ok', answers: [{ text: old }] }); expect(says(d2, 23, '2027-01-02').status).toBe('ok');
  // Phone offline since January 2: from the 3rd on it warns by itself.
  expect(rep(d2, '2027-01-03').status).toBe('checking'); expect(says(d2, 23, '2027-01-04').status).toBe('checking'); expect(says(d2, 30, '2027-01-03').status).toBe('checking'); expect(says(d2, 38, '2027-01-03').status).toBe('ok');
  // January 3: old lists have run out, no new ones yet. One summary issue, nothing lost.
  const f3 = sources(d2); down(f3, 'clerk'); for (const [k, o] of Object.entries(seats(f3, 'legislators'))) if (o.end && o.end <= '2027-01-03') delete seats(f3, 'legislators')[k];
  f3.readings.legislators = { ok: false, error: 'implausible file' };
  const r3 = run(d2, f3, '2027-01-03T20:00:00.000Z'); expect(rep(r3.data, '2027-01-03')).toMatchObject({ status: 'checking', answers: [{ text: old }] }); expect(r3.issues.length).toBe(1); expect(r3.issues[0].key).toBe('seats');
  // January 4: only congress-legislators has the new member.
  const f4 = sources(r3.data), terms = { start: '2027-01-03', end: '2029-01-03', dated: true };
  for (const s of ['legislators', 'clerk']) for (const [k, o] of Object.entries(seats(f4, s))) if (o.end === '2027-01-03') Object.assign(o, k.startsWith('sen') ? { ...terms, end: '2033-01-03' } : terms);
  seats(f4, 'legislators')['rep:TX:1'] = obs('Robin Sample', terms); seats(f4, 'legislators')['sen:TX:2'] = obs('Alex Newcomer', { ...terms, end: '2033-01-03' });
  const both = structuredClone(f4); const r4 = run(r3.data, f4, '2027-01-04T09:00:00.000Z');
  expect(rep(r4.data, '2027-01-04')).toMatchObject({ status: 'checking', answers: [{ text: old }] }); expect(says(r4.data, 23, '2027-01-04').answers.map(a => a.text)).toContain(sen);
  // A re-elected member is confirmed at once.
  expect(says(r4.data, 29, '2027-01-04', { state: 'TX', district: 2 }).status).toBe('ok');
  // January 5: the second sources agree.
  seats(both, 'clerk')['rep:TX:1'] = obs('Robin Sample', terms); seats(both, 'senate')['sen:TX:2'] = obs('Alex Newcomer');
  const r5 = run(r4.data, both, '2027-01-05T09:00:00.000Z'); expect(rep(r5.data, '2027-01-05')).toMatchObject({ status: 'ok', answers: [{ text: 'Robin Sample' }] });
  const two = says(r5.data, 23, '2027-01-05'); expect(two.status).toBe('ok'); expect(two.answers.map(a => a.text)).toContain('Alex Newcomer'); expect(two.answers.map(a => a.text)).not.toContain(sen);
  expect(check(Q(r5.data, 29), old, r5.data, TX, '2027-01-05').verdict).not.toBe('right'); expect(r5.data.changes.filter(c => c.at === '2027-01-05').map(c => c.seat).sort()).toEqual(['rep:TX:1', 'sen:TX:2']);
});
test('a member-elect both sources list early switches on the day the term starts, even offline', () => {
  const f = sources(base), t = { start: '2027-01-03', end: '2029-01-03', dated: true };
  (f.readings.legislators as any).value.future = { 'rep:TX:1': obs('Robin Sample', t) }; (f.readings.clerk as any).value.future = { 'rep:TX:1': obs('Robin Sample', t) };
  const d = run(base, f, '2026-12-30T09:00:00.000Z').data;
  expect(says(d, 29, '2027-01-02').answers[0].text).not.toBe('Robin Sample'); expect(says(d, 29, '2027-01-03')).toMatchObject({ status: 'ok', answers: [{ text: 'Robin Sample' }] });
});
test('Speaker: undated pages alone cannot renew an expired term; a new name on two pages can', () => {
  const f = sources(base); delete seats(f, 'legislators').speaker;
  expect(run(base, f, '2027-01-03T20:00:00.000Z').data.seats.speaker.status).toBe('checking');
  seats(f, 'speaker').speaker = obs('Casey Newspeaker'); seats(f, 'house').speaker = obs('Casey Newspeaker');
  const r = run(base, f, '2027-01-04T09:00:00.000Z'); expect(says(r.data, 30, '2027-01-04')).toMatchObject({ status: 'ok', answers: [{ text: 'Casey Newspeaker' }] }); expect(holder(r.data.seats.speaker, '2028-12-31').status).toBe('ok');
  expect(congressEnd('2027-01-04')).toBe('2029-01-03'); expect(congressEnd('2026-12-29')).toBe('2027-01-03');
});
test('a seat becomes vacant only when two sources say so', () => {
  const f = sources(base); delete seats(f, 'legislators')['rep:TX:1']; expect(run(base, f, '2026-12-30T09:00:00.000Z').data.seats['rep:TX:1'].status).toBe('checking');
  seats(f, 'clerk')['rep:TX:1'] = { person: null }; const r = run(base, f, '2026-12-30T09:00:00.000Z'); expect(says(r.data, 29, '2026-12-30').status).toBe('vacant'); expect(r.data.changes[0].new).toBe('Vacant');
});
test('question updates: a new question, a reworded answer, and changed rules follow the data', () => {
  const f = renew(sources(base)), p = structuredClone((f.questions as any).value.parsed);
  p.questions.push({ ...structuredClone(p.questions[1]), id: 'q129', n: 129, text: 'What is a brand new question?' }); p.questions[4].answers[0].text = 'Constitutional amendments'; p.rules = { ...p.rules, bank: 129, ask: 24, pass: 14 };
  f.questions = { ok: true, value: { hash: 'new', parsed: p } }; (f.meta as any).value.rules = { ask: 24, pass: 14, fail: 11 };
  const r = run(base, f, '2027-02-01T09:00:00.000Z'); expect(r.issues).toEqual([]); expect(r.data.test).toMatchObject({ bank: 129, ask: 24, pass: 14, fail: 11 });
  expect(r.data.changes.slice(0, 2).map(c => [c.kind, c.questions[0]])).toEqual([['answers', 'q005'], ['question', 'q129']]); expect(check(r.data.questions[128], 'the constitution', r.data, TX, '2027-02-01').verdict).toBe('right');
});
test('questions keep their IDs when one is inserted in front', () => {
  const f = sources(base), p = structuredClone((f.questions as any).value.parsed); p.questions.splice(10, 0, { ...structuredClone(p.questions[1]), text: 'What is an inserted question?' }); p.questions.forEach((q: any, i: number) => { q.n = i + 1; q.id = `q${String(i + 1).padStart(3, '0')}`; }); p.rules.bank = 129;
  f.questions = { ok: true, value: { hash: 'new', parsed: p } }; const r = run(base, f, '2027-02-01T09:00:00.000Z');
  for (const q of base.questions) expect(r.data.questions.find(x => x.id === q.id)!.text).toBe(q.text); expect(r.data.questions[10].id).toBe('q011b');
});
test('bad question files are held back: garbled, incomplete, implausible, or for another test', () => {
  const broken: ((p: any) => void)[] = [p => p.questions.pop(), p => { p.questions[3].answers = []; }, p => { p.questions[7].n = 9; }, p => p.questions.forEach((q: any) => { q.text = 'Changed: ' + q.text; }), p => { p.title = '2028 version'; }, p => { p.questions = []; }];
  for (const b of broken) { const f = sources(base), p = structuredClone((f.questions as any).value.parsed); b(p); expect(questionProblems(p, base).length).toBeGreaterThan(0); f.questions = { ok: true, value: { hash: 'new', parsed: p } }; const r = run(base, f, '2027-02-01T09:00:00.000Z'); expect(r.data.questions).toEqual(base.questions); expect(r.issues.map(i => i.key)).toContain('questions'); }
});
test('page and PDF disagree about the rules: keep the old ones and open an issue', () => { const f = sources(base); (f.meta as any).value.rules = { ask: 20, pass: 13, fail: 8 }; (f.questions as any).value.hash = 'new'; const r = run(base, f, '2027-02-01T09:00:00.000Z'); expect(r.data.test).toEqual(base.test); expect(r.issues[0].key).toBe('questions'); });
test('a new test version is reported, never switched to', () => { const f = sources(base); (f.meta as any).value.versions.push('2028'); const r = run(base, f, '2027-02-01T09:00:00.000Z'); expect(r.data.test.id).toBe('2025'); expect(r.issues[0].key).toBe('version'); });
test('damaged downloads are refused by the app', () => {
  for (const x of [null, {}, [], 'x', { ...base, questions: [] }, { ...base, questions: base.questions.slice(1) }, { ...base, seats: {} as Record<string, Seat> }, { ...base, test: { ...base.test, pass: 30 } }]) expect(validateData(x).length).toBeGreaterThan(0);
  expect(validateData(base)).toEqual([]);
});
