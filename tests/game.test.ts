import { expect, test } from 'vitest';
import { shuffle } from '../src/core/random';
import * as S from '../src/core/session';
import { DAY, compact, dayOf, earned, mastery, pace, readiness, streak, tally, weakQueue, type Event } from '../src/core/progress';
import { loadData } from './helpers';

const d = loadData(), ids = d.questions.map(q => q.id), now = Date.UTC(2026, 11, 29, 18);
const play = (s: S.Session, oks: (i: number) => boolean) => { for (let q; (q = S.current(s));) s = S.record(s, { q, ok: oks(s.results.length), t: now + s.results.length, a: '', hits: [] }); return s; };

test('test mode follows the published rules and stops at exactly the passing or failing score', () => {
  expect(d.test).toMatchObject({ bank: 128, ask: 20, pass: 12, fail: 9 });
  for (let k = 0; k < 3000; k++) {
    const p = Math.random(), s = play(S.start('test', shuffle(ids), d.test, now), () => Math.random() < p), c = S.count(s);
    expect(c.right === 12 ? c.wrong < 9 : c.wrong === 9 && c.right < 12).toBe(true);
    expect(s.results.at(-1)!.ok).toBe(c.right === 12); expect(S.passed(s)).toBe(c.right === 12);
    expect(new Set(s.queue).size).toBe(20);
  }
  expect(play(S.start('test', ids, d.test, now), () => true).results.length).toBe(12);
  expect(play(S.start('test', ids, d.test, now), () => false).results.length).toBe(9);
  expect(play(S.start('test', ids, d.test, now), i => i % 20 >= 8).results.length).toBe(20);
});
test('the rules come from the data, not the code', () => {
  const s = play(S.start('test', shuffle(ids), { ask: 10, pass: 6, fail: 5 }, now), () => true); expect(s.results.length).toBe(6); expect(s.queue.length).toBe(10);
});
test('survival never repeats, ends at the first miss, and can be won', () => {
  const s = play(S.start('survival', shuffle(ids), d.test, now), () => true); expect(s.results.length).toBe(128); expect(new Set(s.results.map(r => r.q)).size).toBe(128); expect(S.ended(s)).toBe(true);
  const m = play(S.start('survival', shuffle(ids), d.test, now), i => i !== 7); expect(S.runLength(m)).toBe(7); expect(S.ended(m)).toBe(true);
  const f = S.flip(m, 7); expect(S.ended(f)).toBe(false); expect(S.current(f)).toBe(m.queue[8]); // "I was right" lets the run go on
});
test('correcting a call in a finished test can reopen it or change the result', () => {
  const s = play(S.start('test', shuffle(ids), d.test, now), () => false), f = S.flip(s, 3); expect(S.count(f)).toEqual({ right: 1, wrong: 8 }); expect(S.ended(f)).toBe(false);
});
test('practice asks 20 different questions and never stops early', () => { const s = play(S.start('practice', shuffle(ids), d.test, now), () => false); expect(s.results.length).toBe(20); expect(new Set(s.queue).size).toBe(20); });
test('draws are evenly spread', () => {
  const n: Record<string, number> = {}, rounds = 20000; for (let i = 0; i < rounds; i++) for (const q of shuffle(ids).slice(0, 20)) n[q] = (n[q] ?? 0) + 1;
  const e = rounds * 20 / 128, chi = ids.reduce((a, q) => a + ((n[q] ?? 0) - e) ** 2 / e, 0); expect(chi).toBeLessThan(190); // 127 degrees of freedom, p < 0.0003
});
test('stats add up across modes and a correction moves one answer, not two', () => {
  const ev: Event[] = []; let right = 0;
  (['practice', 'survival', 'test', 'weak'] as const).forEach((m, k) => { const s = play(S.start(m, shuffle(ids), d.test, now), () => Math.random() < .8); s.results.forEach((r, i) => { ev.push({ t: now + k * 1000 + i, q: r.q, ok: r.ok, m, s: s.id, a: '' }); right += +r.ok; }); });
  const T = tally(ev), sum = (f: 'right' | 'wrong') => Object.values(T.q).reduce((a, s) => a + s[f], 0);
  expect(sum('right')).toBe(right); expect(sum('right') + sum('wrong')).toBe(ev.length); expect(Object.values(T.days).reduce((a, b) => a + b)).toBe(ev.length);
  const i = ev.findIndex(e => 'ok' in e && !e.ok), fixed = ev.map((e, j) => j === i ? { ...e, ok: true } : e), F = tally(fixed as Event[]);
  expect(Object.values(F.q).reduce((a, s) => a + s.right, 0)).toBe(right + 1);
  expect(tally(compact(ev, undefined, 40).events, compact(ev, undefined, 40).base)).toEqual(T); // folding old answers loses nothing
});
test('mastery needs spaced successes; a miss or a changed answer brings the question back', () => {
  const a = (day: number, ok = true): Event => ({ t: now + day * DAY, q: 'q001', ok, m: 'practice', s: 'x', a: '' });
  expect(mastery(tally([a(0), a(.01), a(.02), a(.03)]).q.q001)).toBe('learning');
  const T = tally([a(0), a(1), a(4)]); expect(mastery(T.q.q001)).toBe('mastered');
  expect(mastery(tally([a(0), a(1), a(4), a(5, false)]).q.q001)).toBe('learning');
  const R = tally([a(0), a(1), a(4), { t: now + 5 * DAY, q: 'q001', relearn: true }]); expect(R.q.q001).toMatchObject({ right: 3, wrong: 0, box: 1, due: now + 5 * DAY });
  expect(weakQueue(d.questions, R, now + 5 * DAY, 20, shuffle)).toContain('q001');
});
test('weak spots puts missed questions first and never repeats one', () => {
  const ev: Event[] = ids.slice(0, 6).map(q => ({ t: now, q, ok: false, m: 'practice', s: 'x', a: '' })); const w = weakQueue(d.questions, tally(ev), now + DAY, 20, shuffle);
  expect(w.length).toBe(20); expect(new Set(w).size).toBe(20); for (const q of ids.slice(0, 6)) expect(w).toContain(q);
});
test('a missed day or two does not break the streak', () => {
  const days = (l: number[]) => Object.fromEntries(l.map(n => [dayOf(now - n * DAY), 5]));
  expect(streak(days([5, 4, 3]), now).current).toBe(3); expect(streak(days([9, 8, 5, 4, 1]), now)).toMatchObject({ current: 5, resting: true }); expect(streak(days([20, 19]), now)).toMatchObject({ current: 0, best: 2 });
});
test('readiness: unknown at first, low for guessers, high for the prepared, never 100%', () => {
  expect(readiness(d.questions, tally([]), d.test, now)).toBeNull();
  const all = (ok: boolean) => tally(ids.flatMap(q => [0, 1, 2].map(k => ({ t: now - k, q, ok, m: 'practice', s: 'x', a: '' } as Event))));
  expect(readiness(d.questions, all(true), d.test, now)!.percent).toBeGreaterThan(90); expect(readiness(d.questions, all(true), d.test, now)!.percent).toBeLessThan(100); expect(readiness(d.questions, all(false), d.test, now)!.percent).toBeLessThan(5);
  expect(pace(d.questions, tally([]), '2027-01-28', now)!.days).toBe(30);
  expect(earned(d.questions, d.sections, tally([]), [], 0, false)).toEqual([]);
});
