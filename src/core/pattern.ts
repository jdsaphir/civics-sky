import { STOP, tokenize, type Tok } from './tokens';

/** One position in a pattern. Any alternative may fill it; an alternative can span several words. */
export interface Slot { alts: Tok[][]; optional: boolean; exact: boolean }
export interface Pattern { item: string; slots: Slot[]; good: boolean; src: string; context?: string; whole?: boolean }

const clean = (ts: Tok[]) => ts.filter(t => t.k !== 's' && !(t.k === 'w' && STOP.has(t.t)));
/**
 * Pattern language, used in data/checker.txt:
 *   word        must appear (misspellings allowed)      a|b      either one
 *   word?       may appear                              a_b      two words in a row
 *   &word       counts only if this word appears anywhere in the whole answer
 *   ^ (first)    fits only as the whole answer, with nothing else said
 *   =word       no misspellings                         #27 #14th  a number, compared by value
 */
export function parsePattern(src: string, item: string, good = true): Pattern {
  const slots: Slot[] = [];
  let context: string | undefined; const whole = src.trim()[0] === '^'; if (whole) src = src.trim().slice(1);
  for (let p of src.trim().split(/\s+/)) {
    if (p[0] === '&') { context = p.slice(1); continue; }
    const optional = p.endsWith('?'); if (optional) p = p.slice(0, -1);
    const exact = p.startsWith('='); if (exact) p = p.slice(1);
    const alts = p.split('|').map(a => clean(tokenize(a.replace(/_/g, ' ').replace(/#/g, ''), () => true))).filter(a => a.length);
    if (alts.length) slots.push({ alts, optional, exact });
  }
  return { item, slots, good, src, ...(context ? { context } : {}), ...(whole ? { whole } : {}) };
}
/** Official wording as patterns: words in parentheses are optional. */
export function officialPatterns(text: string, item: string): Pattern[] {
  const body = text.replace(/\[[^\]]*\]/g, ' ').replace(/[“”"]/g, '');
  const make = (s: string): Pattern => {
    const slots: Slot[] = [];
    for (const seg of s.split(/(\([^)]*\))/)) {
      const opt = seg.startsWith('(');
      for (const t of clean(tokenize(seg.replace(/[()]/g, ' '), () => true))) slots.push({ alts: [[t]], optional: opt, exact: false });
    }
    return { item, slots, good: true, src: s };
  };
  return [make(body)].filter(p => p.slots.some(s => !s.optional));
}
