import type { CivicsData } from './types';

/** Structural check, run before publishing and again in the app before a download replaces anything. */
export function validateData(d: unknown): string[] {
  const x = d as CivicsData, out: string[] = [];
  try {
    if (x.schema !== 1) return ['unknown data format'];
    const { test: t, questions: q } = x;
    if (q.length !== t.bank) out.push(`expected ${t.bank} questions, got ${q.length}`);
    if (new Set(q.map(a => a.id)).size !== q.length) out.push('duplicate question ids');
    q.forEach((a, i) => {
      if (a.n !== i + 1) out.push(`numbering breaks at ${i + 1}`);
      if (!a.text || !(a.needs >= 1) || (!a.answers.length && !a.office)) out.push(`question ${a.n} is incomplete`);
      if (!x.sections.some(s => s.id === a.section)) out.push(`question ${a.n} has no section`);
    });
    if (!(t.ask <= t.bank && t.pass > 0 && t.fail > 0 && t.pass + t.fail === t.ask + 1)) out.push('impossible passing rules');
    if (x.places.length < 56) out.push('places missing');
    for (const p of x.places) for (const n of p.districts) if (!x.seats[`rep:${p.code}:${n}`]) out.push(`no seat for ${p.code}-${n}`);
    for (const k of ['president', 'vicePresident', 'speaker', 'chiefJustice']) if (!x.seats[k]?.terms.length) out.push(`no ${k}`);
    if (Object.keys(x.seats).filter(k => k.startsWith('sen:')).length !== 100) out.push('not 100 senators');
    if (Object.keys(x.seats).filter(k => k.startsWith('gov:')).length !== 55) out.push('governors missing');
    if (Number.isNaN(Date.parse(x.checkedAt)) || Number.isNaN(Date.parse(x.version))) out.push('bad dates');
  } catch (e) { out.push(`unreadable: ${e instanceof Error ? e.message : e}`); }
  return out;
}
