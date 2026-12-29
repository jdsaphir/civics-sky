import type { TestRules } from './types';
import type { Mode } from './progress';

export interface Outcome { q: string; ok: boolean; t: number; a: string; hits: string[]; fixed?: boolean }
export interface Session {
  id: string; mode: Mode; queue: string[]; results: Outcome[]; startedAt: number;
  rules: Pick<TestRules, 'ask' | 'pass' | 'fail'>;
  interview?: boolean;
  /** Survival: the best streak before this run started. */
  bestBefore?: number;
  closed?: boolean;
}
export const PRACTICE_SIZE = 20;

export function start(mode: Mode, shuffled: string[], rules: Session['rules'], now: number, extra: Partial<Session> = {}): Session {
  const n = mode === 'practice' ? PRACTICE_SIZE : mode === 'test' ? rules.ask : shuffled.length;
  return { id: `${now.toString(36)}${mode[0]}`, mode, queue: [...new Set(shuffled)].slice(0, n), results: [], startedAt: now, rules: { ask: rules.ask, pass: rules.pass, fail: rules.fail }, ...extra };
}
export const count = (s: Session) => { const right = s.results.filter(r => r.ok).length; return { right, wrong: s.results.length - right }; };
export function ended(s: Session): boolean {
  const { right, wrong } = count(s);
  if (s.results.length >= s.queue.length) return true;
  if (s.mode === 'test') return right >= s.rules.pass || wrong >= s.rules.fail;
  if (s.mode === 'survival') return wrong > 0;
  return false;
}
export const passed = (s: Session) => count(s).right >= s.rules.pass;
export const current = (s: Session): string | undefined => ended(s) ? undefined : s.queue[s.results.length];
export const runLength = (s: Session) => { const i = s.results.findIndex(r => !r.ok); return i < 0 ? s.results.length : i; };
export const record = (s: Session, r: Outcome): Session => current(s) === r.q ? { ...s, results: [...s.results, r] } : s;
/** Correct a bad call. Counters, pass or fail and the streak all follow. */
export function flip(s: Session, index: number): Session {
  return { ...s, results: s.results.map((r, i) => i === index ? { ...r, ok: !r.ok, fixed: !r.fixed } : r) };
}
/** After a data update: drop questions that no longer exist, never the ones already answered. */
export const prune = (s: Session, exists: (q: string) => boolean): Session => ({ ...s, queue: s.queue.filter((q, i) => i < s.results.length || exists(q)) });
