import { useEffect, useState } from 'preact/hooks';
import type { CivicsData, Residence } from '../core/types';
import { askable, fingerprint } from '../core/officials';
import { shuffle } from '../core/random';
import { AWARDS, compact, dayOf, earned, isAnswer, mastery, tally, weakQueue, type Event, type Mode, type TestRecord, type Totals } from '../core/progress';
import * as S from '../core/session';
import type { Result } from '../core/checker';

export interface Settings { theme: 'system' | 'light' | 'dark'; motion: 'system' | 'less'; sound: boolean; vibration: boolean; autoRead: boolean; goal: number; interview: string; voiceOk: boolean; oral: boolean }
export interface Changed { q: string; old: string; new: string; at: string; seen?: boolean }
export interface Correction { t: number; q: string; question: string; a: string; checker: string; now: 'right' | 'wrong' }
export interface Saved {
  v: 1; home: (Residence & { at: string }) | null; settings: Settings; events: Event[]; base?: Totals; tests: TestRecord[]; best: number; lastRun: number;
  active: Partial<Record<Mode, S.Session>>; answers: Record<string, string>; changed: Changed[]; awards: Record<string, number>; corrections: Correction[]; clean: boolean;
}
const KEY = 'civics-sky';
const blank = (): Saved => ({ v: 1, home: null, settings: { theme: 'system', motion: 'system', sound: true, vibration: true, autoRead: false, goal: 20, interview: '', voiceOk: false, oral: false }, events: [], tests: [], best: 0, lastRun: 0, active: {}, answers: {}, changed: [], awards: {}, corrections: [], clean: false });
export type View = { name: 'home' | 'progress' | 'settings' | 'setup' } | { name: 'browse'; section?: string; filter?: string } | { name: 'play'; mode: Mode } | { name: 'done'; mode: Mode; session: S.Session };

export let saved: Saved = load();
export let data: CivicsData;
export let view: View = { name: 'home' };
export let toast: { text: string; id: number } | null = null;
let totalsCache: Totals | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach(f => f());
export function useApp() { const [, set] = useState(0); useEffect(() => { const f = () => set(n => n + 1); subs.add(f); return () => { subs.delete(f); }; }, []); return { saved, data, view, totals: totals() }; }

/** Reads saved progress defensively: anything missing gets a default, nothing is thrown away. */
export function parseSaved(x: unknown): Saved | null {
  const s = x as Saved; if (!s || typeof s !== 'object' || s.v !== 1 || !Array.isArray(s.events)) return null;
  const b = blank(), events = s.events.filter(e => e && typeof e.t === 'number' && typeof e.q === 'string');
  const list = <T>(l: T[] | undefined): T[] => Array.isArray(l) ? l : [];
  const home = s.home && typeof s.home.state === 'string' ? { state: s.home.state, district: typeof s.home.district === 'number' ? s.home.district : null, at: String(s.home.at ?? '') } : null;
  return { ...b, ...s, home, settings: { ...b.settings, ...s.settings }, events, tests: list(s.tests), changed: list(s.changed), corrections: list(s.corrections), active: Object.fromEntries(Object.entries(s.active ?? {}).filter(([, x]) => x && Array.isArray(x.queue) && Array.isArray(x.results) && x.rules)), answers: s.answers ?? {}, awards: s.awards ?? {}, best: Number(s.best) || 0, lastRun: Number(s.lastRun) || 0 };
}
function load(): Saved { try { const raw = localStorage.getItem(KEY); if (raw) { const p = parseSaved(JSON.parse(raw)); if (p) return p; localStorage.setItem(KEY + '-unreadable', raw); } } catch { /* private mode */ } return blank(); }
let warned = false;
export function commit(patch: Partial<Saved>) {
  saved = { ...saved, ...patch };
  if (patch.events || patch.base) { Object.assign(saved, compact(saved.events, saved.base)); totalsCache = null; }
  try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { if (!warned) { warned = true; say('This browser is not letting the app save. Export your progress in Settings.'); } }
  emit();
}
export const totals = () => totalsCache ??= tally(saved.events, saved.base);
export const setSetting = <K extends keyof Settings>(k: K, v: Settings[K]) => commit({ settings: { ...saved.settings, [k]: v } });
export function go(v: View, replace = false) { view = v; const h = '#' + v.name; if (replace) history.replaceState(v.name, '', h); else if (location.hash !== h) history.pushState(v.name, '', h); window.scrollTo(0, 0); emit(); }
addEventListener('popstate', () => { const n = location.hash.slice(1); view = ['browse', 'progress', 'settings'].includes(n) ? { name: n } as View : { name: 'home' }; emit(); });
export function say(text: string) { toast = { text, id: Date.now() }; emit(); const id = toast.id; setTimeout(() => { if (toast?.id === id) { toast = null; emit(); } }, 3200); }
export const today = () => dayOf(Date.now());
export const residence = (): Residence => saved.home ?? { state: 'DC', district: 0 };
export const pool = () => data.questions.filter(q => askable(q, data, residence(), today()));

/** Called at start and after each download: finds answers that changed for this person and puts them back into practice. */
export function useData(d: CivicsData) {
  data = d; for (const [m, s] of Object.entries(saved.active)) if (s) saved.active[m as Mode] = S.prune(s, q => d.questions.some(x => x.id === q));
  if (saved.home) noticeChanges(); emit();
}
export function noticeChanges(quiet = false) {
  const r = residence(), t = today(), answers: Record<string, string> = {}, changed = [...saved.changed], events = [...saved.events];
  for (const q of data.questions) {
    const now = q.office ? fingerprint(q, data, r, t) : q.answers.map(a => a.text).join(' / '), old = saved.answers[q.id]; answers[q.id] = now;
    if (quiet || old === now || (old === undefined && !Object.keys(saved.answers).length)) continue;
    changed.unshift({ q: q.id, old: old ?? '', new: now, at: t });
    if (totals().q[q.id]) events.push({ t: Date.now(), q: q.id, relearn: true });
  }
  if (quiet || JSON.stringify(answers) !== JSON.stringify(saved.answers)) commit({ answers, changed: changed.slice(0, 60), ...(events.length !== saved.events.length ? { events } : {}) });
}
export function setHome(state: string, district: number | null) { commit({ home: { state, district, at: today() } }); noticeChanges(true); }

export function begin(mode: Mode, fresh = false, interview = false) {
  const old = saved.active[mode];
  if (!old || fresh || S.ended(old)) {
    const ids = mode === 'weak' ? weakQueue(pool(), totals(), Date.now(), S.PRACTICE_SIZE, shuffle) : shuffle(pool().map(q => q.id));
    commit({ active: { ...saved.active, [mode]: S.start(mode, ids, data.test, Date.now(), { ...(interview ? { interview } : {}), ...(mode === 'survival' ? { bestBefore: saved.best } : {}) }) } });
  }
  go({ name: 'play', mode });
}
export const abandon = (mode: Mode) => commit({ active: { ...saved.active, [mode]: undefined } });

const settle = (s: S.Session): Partial<Saved> => {
  const run = s.mode === 'survival' ? S.runLength(s) : 0, over = S.ended(s), p: Partial<Saved> = {};
  if (s.mode === 'survival') { p.best = Math.max(s.bestBefore ?? 0, run); p.lastRun = run; }
  if (s.mode === 'test') { const c = S.count(s), rest = saved.tests.filter(t => t.s !== s.id); p.tests = over ? [...rest, { t: s.startedAt, s: s.id, ...c, passed: S.passed(s) }] : rest; }
  if (s.mode === 'practice' && over && S.count(s).wrong === 0) p.clean = true;
  return p;
};
function award() {
  const now = earned(data.questions, data.sections, totals(), saved.tests, saved.best, saved.clean).filter(a => !saved.awards[a]);
  if (now.length) { commit({ awards: { ...saved.awards, ...Object.fromEntries(now.map(a => [a, Date.now()])) } }); say(`Achievement: ${now.map(a => AWARDS.find(x => x.id === a)!.name).join(', ')}`); }
  return now;
}
export function answer(mode: Mode, q: string, text: string, r: Result, ok: boolean) {
  const s = saved.active[mode]; if (!s || S.current(s) !== q) return;
  const t = Math.max(Date.now(), (saved.events.at(-1)?.t ?? 0) + 1), n = S.record(s, { q, ok, t, a: text.slice(0, 200), hits: r.hits.map(h => h.label) });
  const was = mastery(totals().q[q]);
  commit({ active: { ...saved.active, [mode]: n }, events: [...saved.events, { t, q, ok, m: mode, s: s.id, a: text.slice(0, 120) }], ...settle(n) });
  award(); return { mastered: was !== 'mastered' && mastery(totals().q[q]) === 'mastered' };
}
/** "I was right" / "I was wrong": one answer moves from one side to the other, everywhere. */
export function correct(s: S.Session, index: number): S.Session {
  const n = S.flip(s, index), r = n.results[index], q = data.questions.find(x => x.id === r.q);
  const corrections = saved.corrections.filter(c => c.t !== r.t);
  if (r.fixed) corrections.push({ t: r.t, q: r.q, question: q?.text ?? '', a: r.a, checker: r.ok ? 'refused' : 'accepted', now: r.ok ? 'right' : 'wrong' });
  commit({ active: { ...saved.active, [s.mode]: n }, events: saved.events.map(e => e.t === r.t && isAnswer(e) && e.q === r.q ? { ...e, ok: r.ok, fixed: r.fixed } : e), corrections, ...settle(n) });
  award(); return n;
}
export const exportAll = () => JSON.stringify({ app: 'civics-sky', exported: new Date().toISOString(), ...saved }, null, 1);
export function importAll(text: string): string | null { try { const p = parseSaved(JSON.parse(text)); if (!p) return 'This file is not a progress file from this app.'; saved = blank(); totalsCache = null; const { app: _a, exported: _e, ...rest } = p as Saved & { app?: string; exported?: string }; if (rest.home && !data.places.some(x => x.code === rest.home!.state && (rest.home!.district === null || x.districts.includes(rest.home!.district)))) rest.home = null; commit(rest); useData(data); return null; } catch { return 'This file could not be read.'; } }
export const resetStats = () => commit({ events: [], base: undefined, tests: [], best: 0, lastRun: 0, active: {}, awards: {}, corrections: [], clean: false });
