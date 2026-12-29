import type { Change, CivicsData, Extra, Place, Question, Seat, Term } from '../src/core/types';
import { samePerson } from '../src/core/names';
import capitals from '../data/capitals.json' with { type: 'json' };
import { congressEnd, type Fetched, type Obs, type Reading } from './sources';
import type { ParsedPdf } from './parse-pdf';

export interface Issue { key: string; title: string; body: string }
export interface MergeResult { data: CivicsData; issues: Issue[] }
export const TEST_ID = '2025';
const KNOWN_VERSIONS = ['2008', '2020', '2025'];
const LABEL: Record<string, string> = { president: 'President', vicePresident: 'Vice President', speaker: 'Speaker of the House', chiefJustice: 'Chief Justice' };
const STATEWIDE = ['president', 'vicePresident', 'speaker', 'chiefJustice'];
/** Structured names first, then the fullest official form. */
const PREFER = ['legislators', 'executive', 'wikipedia', 'clerk', 'scotus', 'senate', 'uscis'];

export const seatLabel = (k: string) => {
  const [t, st, n] = k.split(':');
  const s = (capitals as unknown as Record<string, [string, string]>)[st]?.[0] ?? st;
  return LABEL[k] ?? (t === 'gov' ? `Governor of ${s}` : t === 'sen' ? `U.S. senator, ${s} (class ${n})` : `U.S. representative, ${s}${n === '0' ? '' : ` district ${n}`}`);
};
const same = (a: Obs, b: Obs) => a.person === null || b.person === null ? a.person === b.person : a.id && b.id ? a.id === b.id : samePerson(a.person.full, b.person.full);
const day = (iso: string) => iso.slice(0, 10);

function toTerm(group: [string, Obs][], today: string, key: string): Term {
  const sorted = [...group].sort((a, b) => (PREFER.indexOf(a[0]) + 99) % 99 - (PREFER.indexOf(b[0]) + 99) % 99);
  const base = sorted[0][1].person!, uscis = group.find(g => g[1].uscis)?.[1].uscis;
  const dated = sorted.find(g => g[1].start)?.[1], full = key.startsWith('gov:') ? group.find(g => g[0] === 'nga')?.[1].person!.full ?? base.full : base.full;
  const end = sorted.find(g => g[1].end)?.[1].end ?? (key === 'speaker' ? congressEnd(today) : null), endYear = sorted.find(g => g[1].endYear)?.[1].endYear;
  return { person: { ...base, full }, ...(uscis ? { uscis } : {}), start: dated?.start ?? null, end, ...(endYear ? { endYear } : {}), sources: group.map(g => g[0]).sort() };
}

/** One seat, one day. The core rule: a new name needs two sources; doubt keeps the old name and says so. */
export function mergeSeat(key: string, prev: Seat | undefined, obs: [string, Obs][], now: string, future: [string, Obs][] = []): { seat: Seat; issue?: Issue; changed?: { old: string; new: string } } {
  const today = day(now), label = seatLabel(key), stale = { ...prev?.stale };
  const active = prev?.terms.filter(t => !t.start || t.start <= today).at(-1);
  const expired = !!active?.end && active.end <= today;
  const wasVacant = prev?.status === 'vacant';
  const say = (list: [string, Obs][]) => list.map(([s, o]) => `- ${s}: ${o.person?.full ?? '(vacant)'}`).join('\n');
  const groups: [string, Obs][][] = [];
  for (const o of obs) { const g = groups.find(g => same(g[0][1], o[1])); if (g) g.push(o); else groups.push([o]); }
  groups.sort((a, b) => b.length - a.length);
  const top = groups[0]?.length >= 2 && groups[0].length > (groups[1]?.length ?? 0) ? groups[0] : undefined;
  const isActive = (o: Obs) => wasVacant ? o.person === null : !!active && !!o.person && samePerson(o.person.full, active.person.full);
  const keep = (status: Seat['status'], note?: string): Seat => {
    const s: Seat = { terms: prev?.terms ?? [], status, checkedAt: prev?.checkedAt ?? now, ...(note ? { note } : {}) };
    if (Object.keys(stale).length) s.stale = stale;
    return s;
  };
  const doubt = (why: string) => ({ seat: keep('checking', why), issue: { key: `seat ${key}`, title: `Check: ${label}`, body: `${why}\n\nWhat the sources say today:\n${say(obs) || '(nothing)'}\n\nThe app keeps the last confirmed answer (${wasVacant ? 'vacant' : active?.person.full ?? 'none'}) and marks it "being checked". It fixes itself as soon as two sources agree.` } });
  if (!top) {
    const others = obs.filter(([s, o]) => !isActive(o) && !(o.person && stale[s] === o.person.full));
    if (expired) return doubt(`The term on file ended on ${active!.end} and two sources have not yet confirmed who holds the seat.`);
    if (others.length || !prev) return doubt('The sources disagree, or only one of them could be read.');
    return { seat: keep(prev.status, prev.note) };
  }
  if (isActive(top[0][1])) {
    // After a term ends, pages without dates may simply be out of date. Wait for one that carries a new term.
    if (expired && !wasVacant && !top.some(([, o]) => o.dated && (!o.start || !o.end || o.end > active!.end!))) return doubt(`The term on file ended on ${active!.end}. Undated pages still show the same name, but no dated source confirms a new term.`);
    const past = (o: Obs) => o.person && prev!.terms.some(t => t !== active && samePerson(t.person.full, o.person!.full));
    const dissent = obs.filter(([s, o]) => !top.some(t => t[0] === s) && !past(o) && !(o.person && stale[s] === o.person.full));
    if (dissent.length) return doubt('One source now shows a different name. This may be a handover that the others have not caught up with.');
    if (wasVacant) return { seat: { ...keep('vacant'), checkedAt: now } };
    const fresh = toTerm(top, today, key), renewed = expired;
    const term: Term = { ...fresh, start: renewed ? fresh.start : active!.start ?? fresh.start, uscis: fresh.uscis ?? active!.uscis };
    if (!term.uscis) delete term.uscis;
    return { seat: { ...keep('ok'), terms: [...prev!.terms.filter(t => t !== active && t.start && t.start <= today).slice(-1), term, ...confirmedFuture(future, today, key)], checkedAt: now } };
  }
  // A different name, confirmed twice.
  for (const [s, o] of obs) if (!top.some(t => t[0] === s) && o.person) stale[s] = o.person.full;
  const old = wasVacant ? 'Vacant' : active?.person.full ?? '';
  const closed = active && !wasVacant ? [{ ...active, end: active.end && active.end <= today ? active.end : today }] : prev?.terms.slice(-1) ?? [];
  if (top[0][1].person === null) return { seat: { ...keep('vacant', 'This seat is vacant.'), terms: closed, checkedAt: now }, ...(old ? { changed: { old, new: 'Vacant' } } : {}) };
  const term = toTerm(top, today, key);
  if (!term.start && prev) term.start = today;
  return { seat: { ...keep('ok'), terms: [...closed, term, ...confirmedFuture(future, today, key)], checkedAt: now }, ...(old ? { changed: { old, new: term.person.full } } : {}) };
}
const confirmedFuture = (f: [string, Obs][], today: string, key: string): Term[] =>
  f.length >= 2 && f.every(o => same(f[0][1], o[1])) && f[0][1].person && f[0][1].start! > today ? [toTerm(f, today, key)] : [];

/** Checks a freshly parsed question set. An empty list means it is safe to publish. */
export function questionProblems(p: ParsedPdf, prev?: CivicsData): string[] {
  const out: string[] = [];
  if (!p.title.startsWith(TEST_ID)) out.push(`The PDF is for "${p.title}", not the ${TEST_ID} test.`);
  if (p.questions.length !== p.rules.bank) out.push(`The PDF announces ${p.rules.bank} questions but ${p.questions.length} were read.`);
  p.questions.forEach((q, i) => {
    if (q.n !== i + 1) out.push(`Numbering breaks at question ${i + 1}.`);
    if (!q.answers.length && !q.office) out.push(`Question ${q.n} has no answers.`);
    if (!q.office && q.answers.length < (q.needs > 1 && q.answers.length > 2 ? q.needs : 1)) out.push(`Question ${q.n} needs ${q.needs} answers but lists ${q.answers.length}.`);
    if (!/[.?]$/.test(q.text) || q.text.length < 12 || q.answers.some(a => !a.text || a.text.length > 260)) out.push(`Question ${q.n} looks garbled.`);
    if (q.note && !q.office) out.push(`Question ${q.n} has changing answers of a kind the app does not know.`);
  });
  if (!(p.rules.pass > 0 && p.rules.pass <= p.rules.ask && p.rules.ask <= p.rules.bank)) out.push('The passing rules make no sense.');
  if (prev) {
    const before = new Map(prev.questions.map(q => [q.text, JSON.stringify(q.answers.map(a => a.text))]));
    const n = p.questions.filter(q => before.get(q.text) !== JSON.stringify(q.answers.map(a => a.text))).length + Math.max(0, prev.questions.length - p.questions.length);
    if (n > Math.max(5, prev.questions.length * .15)) out.push(`${n} questions changed at once, which is not plausible for a routine update.`);
  }
  return out;
}
const words = (s: string) => new Set(s.toLowerCase().match(/[a-z0-9]+/g) ?? []);
const alike = (a: string, b: string) => { const x = words(a), y = words(b), c = [...x].filter(w => y.has(w)).length; return c / Math.max(1, x.size + y.size - c); };
/** Keeps IDs stable when questions move or are reworded; new questions get new IDs. */
export function keepIds(next: Question[], prev: Question[]): Question[] {
  const used = new Set<string>(), ids = new Map<Question, string>();
  const claim = (q: Question, o?: Question) => { if (o && !used.has(o.id)) { used.add(o.id); ids.set(q, o.id); } };
  for (const q of next) claim(q, prev.find(o => o.text === q.text && !used.has(o.id)));
  for (const q of next) if (!ids.has(q)) claim(q, prev.filter(o => !used.has(o.id) && !next.some(x => x.text === o.text)).map(o => [o, alike(o.text, q.text)] as const).filter(x => x[1] > .6).sort((a, b) => b[1] - a[1])[0]?.[0]);
  const taken = new Set(prev.map(o => o.id));
  return next.map(q => {
    let id = ids.get(q);
    if (!id) { id = q.id; for (let c = 98; taken.has(id); c++) id = q.id + String.fromCharCode(c); taken.add(id); }
    return { ...q, id, answers: q.answers.map((a, i) => ({ ...a, id: `${id}.${i}` })) };
  });
}

export function merge(prev: CivicsData | undefined, f: Fetched, extras: Record<string, Extra>, now: string): MergeResult {
  const today = day(now), issues: Issue[] = [], changes: Change[] = [];
  const sources = { ...prev?.sources };
  const mark = (k: string, r: { ok: boolean; error?: string }) => {
    const p = sources[k] ?? { ok: true, lastOk: null, fails: 0 };
    sources[k] = r.ok ? { ok: true, lastOk: today, fails: 0 } : { ok: false, lastOk: p.lastOk, fails: p.fails + 1, error: r.error?.slice(0, 200) };
    if (sources[k].fails >= 3) issues.push({ key: `source ${k}`, title: `Source not readable: ${k}`, body: `"${k}" has failed ${sources[k].fails} runs in a row (last success: ${sources[k].lastOk ?? 'never'}).\n\nError: ${r.error}\n\nNothing was lost: the app keeps the last confirmed answers.` });
  };
  for (const [k, r] of Object.entries(f.readings)) mark(k, r);
  mark('uscisPdf', f.questions); mark('uscisTestPage', f.meta);
  const ok = Object.entries(f.readings).flatMap(([k, r]) => r.ok ? [[k, r.value] as [string, Reading]] : []);

  // Questions
  let { questions = [], sections = [], test, pdfHash = '', questionsCheckedAt = now } = prev ?? {} as Partial<CivicsData>;
  if (f.questions.ok) {
    const { parsed, hash } = f.questions.value;
    const problems = hash === pdfHash ? [] : questionProblems(parsed, prev);
    const rules = f.meta.ok ? f.meta.value.rules : test && { ask: test.ask, pass: test.pass, fail: test.fail };
    if (!rules) problems.push('The passing rules could not be read.');
    else if (rules.ask !== parsed.rules.ask || rules.pass !== parsed.rules.pass) problems.push(`USCIS's page and PDF give different rules (page: ${rules.pass} of ${rules.ask}; PDF: ${parsed.rules.pass} of ${parsed.rules.ask}).`);
    else if (rules.ask - rules.pass + 1 !== rules.fail) problems.push(`The rules do not add up: ${rules.pass} right or ${rules.fail} wrong out of ${rules.ask}.`);
    if (problems.length) issues.push({ key: 'questions', title: 'USCIS question list needs a look', body: `The official PDF changed, but the new version was not published because:\n\n${problems.map(p => `- ${p}`).join('\n')}\n\nThe app keeps the last good version.` });
    else {
      if (hash !== pdfHash) {
        const next = keepIds(parsed.questions, questions);
        if (prev) for (const q of next) {
          const o = prev.questions.find(o => o.id === q.id), list = (x: Question) => x.answers.map(a => a.text).join(' / ') || x.note || '';
          if (!o) changes.push({ at: today, questions: [q.id], old: '', new: q.text, kind: 'question' });
          else if (o.text !== q.text) changes.push({ at: today, questions: [q.id], old: o.text, new: q.text, kind: 'question' });
          else if (list(o) !== list(q)) changes.push({ at: today, questions: [q.id], old: list(o), new: list(q), kind: 'answers' });
        }
        questions = next; sections = parsed.sections; pdfHash = hash;
      }
      test = { id: TEST_ID, name: `${TEST_ID} civics test`, form: parsed.form, bank: parsed.rules.bank, ...rules! };
      questionsCheckedAt = now;
    }
  }
  if (f.meta.ok) {
    const fresh = f.meta.value.versions.filter(v => !KNOWN_VERSIONS.includes(v));
    if (fresh.length) issues.push({ key: 'version', title: `USCIS mentions a new civics test: ${fresh.join(', ')}`, body: 'The app was not switched. Which version applies depends on when Form N-400 was filed. Read the USCIS page, then decide.' });
  }
  if (!test || !questions.length) throw new Error('No usable question data, and no earlier version to fall back on.');

  // Places and districts
  const clerk = f.readings.clerk?.ok ? f.readings.clerk.value.districts : undefined;
  const places: Place[] = Object.entries(capitals as unknown as Record<string, [string, string | null]>).map(([code, [name, capital]]) => {
    const kind = code === 'DC' ? 'dc' : ['AS', 'GU', 'MP', 'PR', 'VI'].includes(code) ? 'territory' : 'state';
    const districts = clerk?.[code] ?? prev?.places.find(p => p.code === code)?.districts ?? [];
    return { code, name, kind, capital, districts, atLarge: districts.length === 1 };
  });
  if (places.some(p => !p.districts.length)) throw new Error('No district list available.');

  // Officials
  const keys = [...STATEWIDE, ...places.filter(p => p.kind !== 'dc').map(p => `gov:${p.code}`),
    ...places.flatMap(p => p.districts.map(d => `rep:${p.code}:${d}`)),
    ...new Set([...Object.keys(prev?.seats ?? {}), ...ok.flatMap(([, r]) => Object.keys(r.seats))].filter(k => k.startsWith('sen:')))].filter((k, i, a) => a.indexOf(k) === i);
  // A source that lists every member but not this seat is saying "vacant".
  const complete = (s: string, k: string) => k.startsWith('sen:') ? s === 'legislators' || s === 'senate' : k.startsWith('rep:') && s === 'legislators';
  const seats: Record<string, Seat> = {}, seatChanges: Change[] = [], seatIssues: Issue[] = [];
  const office: Record<string, string> = { sen: 'senator', rep: 'representative', gov: 'governor' };
  for (const k of keys) {
    const obs = ok.flatMap(([s, r]) => r.seats[k] ? [[s, r.seats[k]] as [string, Obs]] : complete(s, k) ? [[s, { person: null }] as [string, Obs]] : []);
    const fut = ok.flatMap(([s, r]) => r.future?.[k] ? [[s, r.future[k]] as [string, Obs]] : []);
    // A seat without its own date was last confirmed when the file was: keep that date until it is confirmed again.
    const before = prev?.seats[k] && { ...prev.seats[k], checkedAt: prev.seats[k].checkedAt ?? prev.checkedAt };
    const r = mergeSeat(k, before, obs, now, fut);
    seats[k] = r.seat;
    if (r.seat.checkedAt === now) delete r.seat.checkedAt;
    if (r.issue) seatIssues.push(r.issue);
    if (r.changed) seatChanges.push({ at: today, seat: k, kind: 'official', questions: questions.filter(q => q.office === (office[k.split(':')[0]] ?? k)).map(q => q.id), ...r.changed });
  }
  // Around January 3 of odd years dozens of seats are unclear at once: one issue, not hundreds.
  if (seatIssues.length > 5) issues.push({ key: 'seats', title: 'Several officials are being checked', body: `${seatIssues.length} seats are waiting for two sources to agree. This is normal for a few days after a new Congress takes office.\n\n${seatIssues.map(i => `- ${i.title.replace('Check: ', '')}`).join('\n')}` });
  else issues.push(...seatIssues);
  changes.push(...seatChanges);
  const data: CivicsData = {
    schema: 1, version: now, checkedAt: now, questionsCheckedAt, test, sections, questions,
    extras: Object.fromEntries(Object.entries(extras).filter(([id]) => questions.some(q => q.id === id))), places, seats,
    changes: [...changes, ...(prev?.changes ?? [])].slice(0, 400), sources, pdfHash,
  };
  return { data, issues };
}
