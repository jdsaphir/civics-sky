import type { CivicsData } from '../core/types';
import { validateData } from '../core/validate';
import { loadLanguage } from '../core/checker';
import wordsUrl from '../../data/words.txt?url';
import looks from '../../data/lookalikes.txt?raw';

const BOX = 'civics-data', URL_ = './data/civics.json', KEY = './data/latest.json';
const read = async (r: Response | undefined): Promise<CivicsData | null> => { try { if (!r?.ok) return null; const d = await r.json(); return validateData(d).length ? null : d; } catch { return null; } };

/** Newest good copy already on this device: the last download, or the one shipped with the app. */
export async function localData(): Promise<CivicsData> {
  const box = 'caches' in window ? await caches.open(BOX).catch(() => null) : null;
  const [kept, shipped] = await Promise.all([box?.match(KEY).then(read) ?? null, fetch(URL_).then(read).catch(() => null)]);
  const best = [kept, shipped].filter(Boolean).sort((a, b) => a!.version < b!.version ? 1 : -1)[0];
  if (!best) throw new Error('No question data on this device yet. Connect to the internet once and open the app again.');
  return best;
}
/** Asks the server for a newer file. Anything incomplete, older or broken is ignored; the current copy stays. */
export async function freshData(current: CivicsData): Promise<CivicsData | null> {
  try {
    const r = await fetch(`${URL_}?t=${Date.now()}`, { cache: 'no-store', signal: AbortSignal.timeout(20000) }), copy = r.clone(), d = await read(r);
    if (!d || d.version <= current.version) return null;
    if ('caches' in window) await (await caches.open(BOX)).put(KEY, new Response(await copy.text(), { headers: { 'content-type': 'application/json' } })).catch(() => {});
    return d;
  } catch { return null; }
}
export const language = async () => loadLanguage(await (await fetch(wordsUrl)).text(), looks);
