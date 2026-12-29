import type { Question, Section, TestRules } from './types';

export type Mode = 'practice' | 'survival' | 'test' | 'weak';
/** One counted answer. Everything on screen is worked out from this list, so the numbers always add up. */
export interface Answered { t: number; q: string; ok: boolean; m: Mode; s: string; a: string; fixed?: boolean }
/** The right answer changed: put the question back into practice, keep its history. */
export interface Relearn { t: number; q: string; relearn: true }
export type Event = Answered | Relearn;
export interface QStat { right: number; wrong: number; last: number; box: number; due: number; run: number; missRun: number; comeback: boolean; recent: boolean[] }
export interface Totals { q: Record<string, QStat>; xp: number; days: Record<string, number> }

export const DAY = 86400000;
/** Waiting time after each step, in days. Three spaced successes make a question "mastered". */
export const WAIT = [0, .4, 2, 6, 15, 35];
export const MASTERED = 3;
export const XP = { right: 10, wrong: 2, mastered: 25, passed: 60 };
export const isAnswer = (e: Event): e is Answered => !('relearn' in e);
export const dayOf = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const fresh = (): QStat => ({ right: 0, wrong: 0, last: 0, box: 0, due: 0, run: 0, missRun: 0, comeback: false, recent: [] });

export function tally(events: Event[], base?: Totals): Totals {
  const T: Totals = base ? structuredClone(base) : { q: {}, xp: 0, days: {} };
  for (const e of events) {
    const s = T.q[e.q] ??= fresh();
    if (!isAnswer(e)) { s.box = Math.min(s.box, 1); s.due = e.t; s.run = 0; continue; }
    const d = dayOf(e.t); T.days[d] = (T.days[d] ?? 0) + 1;
    s.recent = [...s.recent, e.ok].slice(-5);
    if (e.ok) {
      s.right++; s.run++; T.xp += XP.right;
      if (s.missRun >= 3) s.comeback = true;
      s.missRun = 0;
      // Answering the same question twice in a row is not proof of memory: move up only once it is due.
      if (s.box === 0 || e.t >= s.due) { s.box = Math.min(s.box + 1, WAIT.length - 1); if (s.box === MASTERED) T.xp += XP.mastered; s.due = e.t + WAIT[s.box] * DAY; }
    } else { s.wrong++; s.missRun++; s.run = 0; T.xp += XP.wrong; s.box = Math.floor(s.box / 2) && 1; s.due = e.t; }
    s.last = e.t;
  }
  return T;
}
export type Level = 'new' | 'learning' | 'mastered';
export const mastery = (s?: QStat): Level => !s || s.right + s.wrong === 0 ? 'new' : s.box >= MASTERED ? 'mastered' : 'learning';
/** Keeps storage small: old answers are folded into totals. */
export function compact(events: Event[], base: Totals | undefined, limit = 6000): { events: Event[]; base?: Totals } {
  if (events.length <= limit) return { events, base };
  const cut = events.length - Math.floor(limit / 2);
  return { base: tally(events.slice(0, cut), base), events: events.slice(cut) };
}
export function levelOf(xp: number) { let n = 1, need = 150, at = 0; while (xp >= at + need) { at += need; n++; need = 150 + (n - 1) * 75; } return { level: n, into: xp - at, need }; }

/** Days in a row, forgiving up to two missed days between visits. */
export function streak(days: Record<string, number>, now: number): { current: number; best: number; today: number; resting: boolean } {
  const list = Object.keys(days).filter(d => days[d] > 0).sort(), num = (d: string) => Math.round(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8)) / DAY);
  let run = 0, best = 0, prev = -99; for (const d of list) { run = num(d) - prev <= 3 ? run + 1 : 1; prev = num(d); best = Math.max(best, run); }
  const gap = num(dayOf(now)) - prev;
  return { current: gap <= 3 ? run : 0, best, today: days[dayOf(now)] ?? 0, resting: gap >= 1 && gap <= 3 };
}

/** How likely a right answer is, question by question, from the last five tries. */
export function chance(s: QStat | undefined, now: number): number {
  if (!s || !s.recent.length) return .25;
  let w = 0, sum = 0; s.recent.forEach((ok, i) => { const k = .6 ** (s.recent.length - 1 - i); w += k; sum += ok ? k : 0; });
  const p = (sum + .25 * .8) / (w + .8), idle = Math.max(0, now - Math.max(s.due, s.last)) / DAY;
  return Math.max(.2, p * Math.exp(-idle / 120));
}
/** Chance of reaching the passing score, treating each question drawn as a coin with the average weight. */
export function readiness(qs: Question[], T: Totals, rules: TestRules, now: number): { percent: number; average: number; answered: number } | null {
  const answered = Object.values(T.q).reduce((a, s) => a + s.right + s.wrong, 0);
  if (answered < rules.ask) return null;
  const p = qs.reduce((a, q) => a + chance(T.q[q.id], now), 0) / qs.length; let ok = 0;
  let c = 1; for (let k = 0; k <= rules.ask; k++) { if (k >= rules.pass) ok += c * p ** k * (1 - p) ** (rules.ask - k); c = c * (rules.ask - k) / (k + 1); }
  return { percent: Math.min(99, Math.round(ok * 100)), average: p, answered };
}
export function weakQueue(qs: Question[], T: Totals, now: number, size: number, shuffle: <X>(l: readonly X[]) => X[]): string[] {
  const score = (q: Question) => { const s = T.q[q.id]; if (!s || !s.last) return 40; const late = (now - s.due) / DAY; return s.missRun > 0 ? 100 + Math.min(s.missRun, 5) * 5 : late >= 0 ? 60 + Math.min(late, 20) : s.box < MASTERED ? 20 - s.box * 3 : 0; };
  // Two thirds by need, the rest unseen, so new questions always get a turn.
  const all = shuffle(qs).map(q => [score(q), q] as const).sort((a, b) => b[0] - a[0]), unseen = all.filter(x => x[0] === 40), need = all.filter(x => x[0] !== 40 && x[0] > 0);
  const n = Math.min(size, qs.length), a = need.slice(0, Math.max(Math.ceil(n * 2 / 3), n - unseen.length)), b = unseen.slice(0, n - a.length);
  const picked = [...a, ...b], rest = all.filter(x => !picked.includes(x)).slice(0, n - picked.length);
  return shuffle([...picked, ...rest]).map(x => x[1].id);
}
export interface Award { id: string; name: string; how: string }
export const AWARDS: Award[] = [
  { id: 'first', name: 'First light', how: 'Master your first question' },
  { id: 'pass', name: 'Cleared for landing', how: 'Pass a practice test' },
  { id: 'pass5', name: 'Steady hand', how: 'Pass five practice tests' },
  { id: 'comeback', name: 'The comeback', how: 'Get one right after missing it three times in a row' },
  { id: 'comeback5', name: 'Never lost', how: 'Make five comebacks' },
  { id: 'section', name: 'Constellation', how: 'Master every question in a section' },
  { id: 'clean', name: 'Clear sky', how: 'Finish a practice round without a miss' },
  { id: 'run10', name: 'Low orbit', how: 'Reach 10 in Survival' },
  { id: 'run30', name: 'Deep space', how: 'Reach 30 in Survival' },
  { id: 'seen', name: 'Cartographer', how: 'Answer every question at least once' },
  { id: 'half', name: 'Half the sky', how: 'Master half of all questions' },
  { id: 'all', name: 'The whole sky', how: 'Master every question' },
  { id: 'edge', name: 'Edge of the map', how: 'Answer every question in one Survival run' },
];
export interface TestRecord { t: number; s: string; right: number; wrong: number; passed: boolean }
export function earned(qs: Question[], sections: Section[], T: Totals, tests: TestRecord[], best: number, cleanPractice: boolean): string[] {
  const m = (q: Question) => mastery(T.q[q.id]) === 'mastered', n = qs.filter(m).length, passes = tests.filter(t => t.passed).length, back = Object.values(T.q).filter(s => s.comeback).length;
  const has: Record<string, boolean> = { first: n > 0, pass: passes > 0, pass5: passes >= 5, comeback: back > 0, comeback5: back >= 5, section: sections.some(s => { const l = qs.filter(q => q.section === s.id); return l.length > 0 && l.every(m); }),
    clean: cleanPractice, run10: best >= 10, run30: best >= 30, seen: qs.every(q => T.q[q.id]?.last), half: n * 2 >= qs.length, all: n === qs.length, edge: best >= qs.length };
  return AWARDS.filter(a => has[a.id]).map(a => a.id);
}
/** Questions a day needed to see and master everything in time. */
export function pace(qs: Question[], T: Totals, interview: string, now: number): { days: number; perDay: number } | null {
  const days = Math.round((Date.parse(interview + 'T12:00:00Z') - Date.parse(dayOf(now) + 'T12:00:00Z')) / DAY); if (!(days >= 0)) return null;
  const steps = qs.reduce((a, q) => a + Math.max(0, MASTERED - (T.q[q.id]?.box ?? 0)), 0);
  return { days, perDay: Math.max(5, Math.ceil(steps * 1.3 / Math.max(1, days - 1))) };
}
