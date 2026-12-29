import type { Person } from './types';

const SUFFIX = /^(jr|sr|ii|iii|iv|v)$/;
/** Lowercase, no accents, okinas, dots or hyphens. */
export const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f\u02bb\u02bc'’‘`ʻ.]/g, '').replace(/[-–,]/g, ' ').toLowerCase().replace(/\s+/g, ' ').trim();
export const nameTokens = (s: string) => plain(s).split(' ').filter(t => t && !SUFFIX.test(t));

/** Same office holder written differently by two sources ("Dan McKee" / "Daniel McKee")? Same surname alone is not enough. */
export function samePerson(a: string, b: string): boolean {
  const x = nameTokens(a), y = nameTokens(b);
  if (!x.length || !y.length || x.at(-1) !== y.at(-1)) return false;
  const gx = x.slice(0, -1), gy = y.slice(0, -1);
  if (gx.join('') === gy.join('')) return true;
  return gx.some(p => gy.some(q => (p.length > 2 && q.length > 2 && (p === q || p.startsWith(q) || q.startsWith(p) || p.slice(0, 3) === q.slice(0, 3)))));
}

/** Best-effort split of a printed name. Sources with separate fields are preferred over this. */
export function splitName(full: string): Person {
  full = full.replace(/\s+/g, ' ').trim();
  const parts = full.split(' ');
  let suffix: string | undefined;
  if (parts.length > 2 && SUFFIX.test(plain(parts.at(-1)!))) suffix = parts.pop();
  const last = parts.pop()!.replace(/,$/, '');
  const first = parts.shift() ?? '';
  return { full, first, last, ...(parts.length ? { middle: parts.join(' ') } : {}), ...(suffix ? { suffix } : {}) };
}
