import { editDistance } from './tokens';

/** Rough sound of a word, so "judishal" and "judicial" come out close. */
export function sound(w: string): string {
  return w.replace(/^kn/, 'n').replace(/^wr/, 'r').replace(/^ps/, 's').replace(/chr/g, 'kr').replace(/ph/g, 'f').replace(/gh/g, '').replace(/[ct]i(?=[aou])/g, 'S').replace(/si(?=on)/g, 'S').replace(/sh/g, 'S').replace(/tch|ch/g, 'C')
    .replace(/ck/g, 'k').replace(/c(?=[eiy])/g, 's').replace(/[cq]/g, 'k').replace(/x/g, 'ks').replace(/z/g, 's').replace(/oo|ou|ew|ue/g, 'u').replace(/ee|ea|ie|ei|y/g, 'i').replace(/ai|ay/g, 'a')
    .replace(/(.)\1+/g, '$1').replace(/(?<=..)e$/, '').replace(/w(?=r|$)/g, '');
}
/** Words that sound the same out loud. Voice recognition mixes these up, and an officer could not tell them apart. */
const HOMOPHONES = ['capital capitol', 'vice vise', 'right write rite', 'rights writes', 'writer righter', 'vetoes vetos veto', 'sioux sue soo su', 'poll pole', 'bear bare', 'piece peace', 'their there', 'principle principal', 'creek creak', 'mott mot', 'jay jai', 'patriot patriate', 'tea tee', 'coins koins', 'mints mince', 'naval navel', 'soldier soldiers', 'navajo navaho', 'pueblo pweblo', 'cheyenne shyenne', 'marshall marshal martial', 'levees levies', 'steal steel', 'stationed stationd', 'taxes tacks', 'moon mune', 'born borne', 'sew so', 'seize seas', 'inuit innuit', 'teton teeton', 'council counsel', 'hopi hopy', 'judgment judgement', 'defense defence', 'abbott abbot', 'cruz cruise crews', 'casar caesar'].map(g => new Set(g.split(' ')));
export const homophone = (a: string, b: string) => HOMOPHONES.some(g => g.has(a) && g.has(b));

/** Same word with a regular ending: citizen/citizens, tax/taxes, fight/fighting. */
export function inflected(a: string, b: string): boolean {
  const [s, l] = a.length < b.length ? [a, b] : [b, a];
  if (s.length < 3) return false;
  if (l === s + 's' || l === s + 'es' || l === s + 'ed' || l === s + 'ing' || (s.endsWith('e') && (l === s + 'd' || l === s.slice(0, -1) + 'ing')) || (s.endsWith('y') && (l === s.slice(0, -1) + 'ies' || l === s.slice(0, -1) + 'ied'))) return true;
  return false;
}
const allowance = (n: number) => n <= 3 ? 0 : n <= 6 ? 1 : n <= 8 ? 2 : 3;
/** Distance if the misspelling is believable, otherwise Infinity. Half points mark a match by sound only. */
export function misspelling(t: string, w: string): number {
  if (t === w) return 0;
  const max = allowance(w.length);
  if (!max || t.length < 3 || Math.abs(t.length - w.length) > 3) return Infinity;
  const a = sound(t), b = sound(w), d = editDistance(t, w), p = editDistance(a, b);
  if (a[0] !== b[0] && !(d === 1 && w.length > 4)) return Infinity;
  const viaText = d <= max ? d : Infinity;
  const viaSound = p === 0 && b.length >= 3 ? Math.min(d, 1) + .5 : p <= allowance(b.length) && d <= max + 1 ? p + .75 : Infinity;
  return Math.min(viaText, viaSound);
}
