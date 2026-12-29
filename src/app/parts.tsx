import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import type { Question, Section } from '../core/types';
import { resolve } from '../core/officials';
import { data, residence, today } from './store';
import { Icon } from './icons';
import tips from '../../data/tips.json';

export const day = (iso: string, long = true) => new Date(iso.length === 10 ? iso + 'T12:00:00' : iso).toLocaleDateString('en-US', { month: long ? 'long' : 'short', day: 'numeric', year: 'numeric' });
export const shortName = (s: Section) => s.name.replace(/ and Other.*/, '').replace('Principles of American Government', 'Principles');
export const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
export const Tag = ({ children, kind }: { children: ComponentChildren; kind?: 'ok' | 'bad' | 'warn' }) => <span class={`tag ${kind ?? ''}`}>{children}</span>;
export const Star = () => <span class="star65" title="USCIS marks this question for applicants 65 or older with 20 years of residence"><span aria-hidden="true">*</span><span class="sr">Marked with an asterisk by USCIS</span></span>;

/** The accepted answers, always saying where they come from. */
export function Answers({ q, hits = [] }: { q: Question; hits?: string[] }) {
  const [all, setAll] = useState(false), x = resolve(q, data, residence(), today());
  const list = [...x.answers].sort((a, b) => +hits.includes(b.text) - +hits.includes(a.text)), show = all || list.length <= 7 ? list : list.slice(0, 5);
  return <div class="answers">
    <p class="source">{!q.office ? (q.needs > 1 ? `USCIS answers, any ${q.needs} count` : 'USCIS answers') : x.answers.some(a => a.official) ? 'Current answer, as USCIS lists it' : 'Current answer for your place, from government records'}</p>
    {x.none && <p class="none">{x.none.text}{x.answers.length > 0 && ' You may name the non-voting member:'}</p>}
    {x.status === 'vacant' && !x.answers.length && <p class="none">This seat is vacant right now, so the app does not ask this question.</p>}
    {!x.answers.length && !x.none && x.status !== 'vacant' && <p class="none">{q.office === 'representative' && residence().district === null ? 'Choose your district in Settings to see this answer.' : 'No confirmed answer yet.'}</p>}
    <ul>{show.map(a => <li class={hits.includes(a.text) ? 'hit' : ''}>{hits.includes(a.text) && <Icon n="check" size={16} />}<span>{a.text}</span>{hits.includes(a.text) && <span class="sr">(matched)</span>}</li>)}</ul>
    {show.length < list.length && <button class="link" onClick={() => setAll(true)}>Show all {list.length}</button>}
    {q.note && <p class="note">USCIS note: {q.note}</p>}
    {q.office && x.status === 'checking' && <p class="checking"><Icon n="clock" size={16} /> Being checked. {x.note}</p>}
    {q.office && x.status !== 'checking' && x.note && <p class="note">{x.note}</p>}
    {q.office && <p class="note">Checked on {day(x.checkedAt)}</p>}
  </div>;
}
export function Tip({ q }: { q: Question }) {
  const t = (tips as Record<string, string>)[q.id]; if (!t) return null;
  return <p class="tip"><b>Memory tip, not from USCIS</b>{t}</p>;
}
export function Switch({ label, hint, on, set }: { label: string; hint?: string; on: boolean; set: (v: boolean) => void }) {
  return <label class="row switch"><span><span class="label">{label}</span>{hint && <small>{hint}</small>}</span><input type="checkbox" role="switch" checked={on} onChange={e => set(e.currentTarget.checked)} /><i aria-hidden="true" /></label>;
}
export function Choice<T extends string>({ label, value, options, set }: { label: string; value: T; options: [T, string][]; set: (v: T) => void }) {
  return <fieldset class="choice"><legend>{label}</legend><div>{options.map(([v, t]) => <label class={v === value ? 'on' : ''}><input type="radio" name={label} checked={v === value} onChange={() => set(v)} />{t}</label>)}</div></fieldset>;
}
export function Ring({ value, max, size = 44 }: { value: number; max: number; size?: number }) {
  const c = 2 * Math.PI * 19;
  return <svg class="ring" width={size} height={size} viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="19" /><circle cx="22" cy="22" r="19" class="fill" stroke-dasharray={`${Math.min(1, value / max) * c} ${c}`} transform="rotate(-90 22 22)" />{value >= max && <path d="M15 22.500 20 27.500 29.500 17.500" class="tick" />}</svg>;
}
/** State and district picker, shared by the first screen and Settings. */
export function PlacePicker({ value, set }: { value: { state: string; district: number | null }; set: (v: { state: string; district: number | null }, sure: boolean) => void }) {
  const p = data.places.find(x => x.code === value.state), one = p && p.districts.length === 1, [dk, setDk] = useState(false);
  const group = (k: string) => data.places.filter(x => (x.kind === 'state') === (k === 'state')).map(x => <option value={x.code}>{x.name}</option>);
  return <div class="picker">
    <label class="field"><span>State or territory</span><select value={value.state} onChange={e => { const c = e.currentTarget.value, n = data.places.find(x => x.code === c); setDk(false); set({ state: c, district: n?.districts.length === 1 ? n.districts[0] : null }, n?.districts.length === 1); }}>
      <option value="" disabled>Choose</option><optgroup label="States">{group('state')}</optgroup><optgroup label="D.C. and territories">{group('other')}</optgroup></select></label>
    {p && !one && <label class="field"><span>U.S. House district</span><select value={value.district === null ? (dk ? '?' : '') : String(value.district)} onChange={e => { const v = e.currentTarget.value; setDk(v === '?'); set({ state: value.state, district: v === '?' ? null : +v }, true); }}>
      <option value="" disabled>Choose</option>{p.districts.map(n => <option value={n}>District {n}</option>)}<option value="?">I don’t know yet</option></select></label>}
    {p && one && <p class="note">{p.kind === 'state' ? `${p.name} has one representative for the whole state, so there is no district to choose.` : `${p.name} has one non-voting member in the House.`}</p>}
    {p && !one && <p class="note"><a href="https://www.house.gov/representatives/find-your-representative" target="_blank" rel="noopener noreferrer">Find your representative on house.gov</a>. District lines can move, so check again before your interview.</p>}
  </div>;
}
export function Officials() {
  const rows: [string, string][] = [['senator', 'U.S. senators'], ['representative', 'U.S. representative'], ['governor', 'Governor'], ['capital', 'State capital']];
  return <dl class="officials">{rows.map(([o, t]) => { const q = data.questions.find(x => x.office === o); if (!q) return null; const x = resolve(q, data, residence(), today()); return <div><dt>{t}</dt><dd>{[x.none?.text, ...x.answers.map(a => a.text)].filter(Boolean).join(', ') || (x.status === 'vacant' ? 'Vacant' : 'Choose a district')}{x.status === 'checking' && x.answers.length > 0 && <> <Tag kind="warn">being checked</Tag></>}</dd></div>; })}</dl>;
}
