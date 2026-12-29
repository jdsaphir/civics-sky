import type { CivicsData, Person, Place, Question, Residence, Seat, Term } from './types';

export interface Resolved {
  /** What the app shows as the accepted answers. */
  answers: { text: string; official: boolean; person?: Person; uscis?: string[] }[];
  /** "none": the right answer is that there is no such official or place. */
  none?: { text: string; what: 'senators' | 'governor' | 'capital' | 'voting' };
  status: 'ok' | 'checking' | 'vacant';
  note?: string;
  checkedAt: string;
}
export const seatKeys = (q: Question, r: Residence, data: CivicsData): string[] => {
  switch (q.office) {
    case 'senator': return Object.keys(data.seats).filter(k => k.startsWith(`sen:${r.state}:`)).sort();
    case 'representative': return [`rep:${r.state}:${r.district ?? 0}`];
    case 'governor': return [`gov:${r.state}`];
    case 'speaker': case 'president': case 'vicePresident': case 'chiefJustice': return [q.office];
    default: return [];
  }
};
export const place = (d: CivicsData, code: string): Place | undefined => d.places.find(p => p.code === code);

/** Who holds a seat on a given day. Someone elected but not yet in office is never returned. */
export function holder(seat: Seat | undefined, today: string): { term?: Term; status: Seat['status'] } {
  if (!seat) return { status: 'checking' };
  if (seat.status === 'vacant' && !seat.terms.some(t => t.start && t.start > '1' && t.start <= today && (!t.end || t.end > today))) return { status: 'vacant' };
  const term = seat.terms.filter(t => !t.start || t.start <= today).at(-1);
  if (!term) return { status: 'checking' };
  const over = (term.end && term.end <= today) || (term.endYear && +today.slice(0, 4) > term.endYear);
  return { term, status: over ? 'checking' : seat.status === 'vacant' ? 'ok' : seat.status };
}

export function resolve(q: Question, data: CivicsData, r: Residence, today: string): Resolved {
  if (!q.office) return { answers: q.answers.map(a => ({ text: a.text, official: true })), status: 'ok', checkedAt: data.questionsCheckedAt };
  const pl = place(data, r.state), name = pl?.kind === 'dc' ? 'D.C.' : pl?.name ?? r.state;
  if (q.office === 'capital') {
    if (pl?.capital) return { answers: [{ text: pl.capital, official: false }], status: 'ok', checkedAt: data.checkedAt };
    return { answers: [], none: { what: 'capital', text: 'D.C. is not a state and does not have a capital.' }, status: 'ok', checkedAt: data.questionsCheckedAt };
  }
  if (q.office === 'senator' && pl?.kind !== 'state') return { answers: [], none: { what: 'senators', text: `${name} has no U.S. senators.` }, status: 'ok', checkedAt: data.questionsCheckedAt };
  if (q.office === 'governor' && pl?.kind === 'dc') return { answers: [], none: { what: 'governor', text: 'D.C. does not have a governor.' }, status: 'ok', checkedAt: data.questionsCheckedAt };
  const answers: Resolved['answers'] = []; let status: Resolved['status'] = 'ok', checkedAt = data.checkedAt; const notes: string[] = [];
  for (const k of seatKeys(q, r, data)) {
    const seat = data.seats[k], h = holder(seat, today);
    if (seat?.checkedAt && seat.checkedAt < checkedAt) checkedAt = seat.checkedAt;
    if (h.status === 'checking') { status = 'checking'; notes.push(h.term?.end && h.term.end <= today ? `The term on file ended on ${h.term.end}. The app is waiting for two sources to confirm who holds the office now.` : 'The sources do not agree yet. This is the last confirmed answer.'); }
    if (h.status === 'vacant') { if (q.office !== 'senator') status = 'vacant'; notes.push(q.office === 'senator' ? 'The other Senate seat is vacant.' : 'This seat is vacant right now.'); }
    if (h.term && h.status !== 'vacant') answers.push({ text: h.term.person.full, official: !!h.term.uscis, person: h.term.person, uscis: h.term.uscis });
  }
  const none = q.office === 'representative' && pl?.kind !== 'state' ? { what: 'voting' as const, text: `${name} has no voting representative in Congress.` } : undefined;
  if (none && status === 'vacant') status = 'ok';
  if (!answers.length && status !== 'vacant' && !none) status = 'checking';
  return { answers, ...(none ? { none } : {}), status, ...(notes.length ? { note: [...new Set(notes)].join(' ') } : {}), checkedAt };
}
/** A question can be asked only when the app knows an answer to it. */
export const askable = (q: Question, data: CivicsData, r: Residence, today: string) => { const x = resolve(q, data, r, today); return x.answers.length > 0 || !!x.none; };
/** Short fingerprint of the current answer, used to notice changes. */
export const fingerprint = (q: Question, data: CivicsData, r: Residence, today: string) => { const x = resolve(q, data, r, today); return [...x.answers.map(a => a.text), x.none?.text].filter(Boolean).join(' / '); };
