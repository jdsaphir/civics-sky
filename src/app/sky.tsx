import type { Question } from '../core/types';
import { mastery, type Totals } from '../core/progress';
import { starPath } from './icons';

/** Each section is a figure drawn with a few strokes in a 100 x 80 box; its questions are spread along the strokes. */
const FIGURES: { name: string; strokes: [number, number][][] }[] = [
  { name: 'The Quill', strokes: [[[22, 72], [36, 54], [44, 34], [60, 16], [80, 8], [76, 28], [62, 44], [44, 52], [36, 54]]] },
  { name: 'The Dome', strokes: [[[10, 72], [90, 72]], [[16, 72], [16, 52], [84, 52], [84, 72]], [[28, 52], [31, 36], [40, 25], [50, 21], [60, 25], [69, 36], [72, 52]], [[50, 21], [50, 7]], [[33, 72], [33, 52]], [[50, 72], [50, 52]], [[67, 72], [67, 52]]] },
  { name: 'The Torch', strokes: [[[50, 76], [42, 44], [58, 44], [50, 76]], [[36, 38], [64, 38]], [[44, 38], [38, 22], [52, 6], [62, 22], [56, 38]]] },
  { name: 'The Ship', strokes: [[[12, 56], [24, 72], [74, 72], [90, 54], [12, 56]], [[48, 56], [48, 8]], [[48, 10], [74, 44], [48, 46]], [[48, 18], [24, 46], [48, 46]]] },
  { name: 'The Lantern', strokes: [[[38, 22], [62, 22], [68, 62], [32, 62], [38, 22]], [[38, 22], [50, 6], [62, 22]], [[28, 72], [72, 72]]] },
  { name: 'The Rocket', strokes: [[[50, 5], [62, 24], [62, 56], [38, 56], [38, 24], [50, 5]], [[38, 42], [24, 62], [38, 56]], [[62, 42], [76, 62], [62, 56]], [[45, 64], [50, 76], [55, 64]]] },
  { name: 'The Flag', strokes: [[[26, 76], [26, 10], [76, 16], [66, 30], [76, 44], [26, 40]]] },
  { name: 'The Kite', strokes: [[[50, 6], [72, 30], [50, 62], [28, 30], [50, 6]]] },
];
export const figure = (i: number) => FIGURES[i % FIGURES.length];
function spread(strokes: [number, number][][], n: number): [number, number][] {
  const segs = strokes.flatMap(s => s.slice(1).map((b, i) => [s[i], b] as const)), len = segs.map(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1])), total = len.reduce((a, b) => a + b, 0);
  return Array.from({ length: n }, (_, k) => { let d = (k + .5) / n * total, i = 0; while (i < segs.length - 1 && d > len[i]) d -= len[i++]; const [a, b] = segs[i], t = Math.min(1, d / len[i]); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; });
}
export function Constellation({ index, questions, totals }: { index: number; questions: Question[]; totals: Totals }) {
  const f = figure(index), pts = spread(f.strokes, questions.length), dense = questions.length > 30;
  return <svg viewBox="0 0 100 80" class="constellation" aria-hidden="true">
    {f.strokes.map(s => <polyline points={s.map(p => p.join()).join(' ')} class="figure" />)}
    {pts.map(([x, y], i) => { const m = mastery(totals.q[questions[i].id]);
      return m === 'mastered' ? <path d={starPath(x, y, dense ? 3.4 : 4.6)} class="lit" /> : m === 'learning' ? <g><circle cx={x} cy={y} r={dense ? 1.7 : 2.2} class="half" /></g> : <circle cx={x} cy={y} r={dense ? .9 : 1.1} class="unlit" />; })}
  </svg>;
}
/** Fixed scatter of background stars and orbit lines. */
const DOTS = Array.from({ length: 34 }, (_, i) => [(i * 61.8) % 100, (i * 38.2 + (i % 5) * 7) % 100, i % 7 === 0 ? 1.6 : 1]);
export const Backdrop = () => <svg class="backdrop" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <g class="orbits"><ellipse cx="78" cy="8" rx="62" ry="40" /><ellipse cx="78" cy="8" rx="88" ry="62" /><ellipse cx="78" cy="8" rx="118" ry="88" /></g>
  {DOTS.map(([x, y, r]) => <circle cx={x} cy={y} r={r * .22} class="dot" />)}
</svg>;
/** Survival: a flight path with the best run marked on it. */
export function Flight({ run, best, total }: { run: number; best: number; total: number }) {
  const span = Math.min(total, Math.max(10, Math.ceil((Math.max(run, best) + 4) / 5) * 5)), X = (n: number) => 14 + n / span * 292, Y = (n: number) => 46 - Math.sin(n / span * Math.PI * .55) * 30;
  const path = Array.from({ length: 41 }, (_, i) => `${i ? 'L' : 'M'}${X(i / 40 * span).toFixed(1)} ${Y(i / 40 * span).toFixed(1)}`).join('');
  return <svg class="flight" viewBox="0 0 320 60" role="img" aria-label={`Run: ${run}. Best: ${best}.`}>
    <path d={path} class="track" /><path d={path} class="done" pathLength={span} stroke-dasharray={`${run} ${span}`} />
    {Array.from({ length: Math.floor(span / 5) + 1 }, (_, i) => i * 5).map(n => <circle cx={X(n)} cy={Y(n)} r="1.6" class="tick" />)}
    {best > 0 && <g transform={`translate(${X(best)} ${Y(best)})`} class="best"><path d="M0 0V-15M0-15h9l-2.500 3 2.500 3H0" /><text x="0" y="13" text-anchor="middle">{best}</text></g>}
    <g class="craft" style={{ transform: `translate(${X(run)}px, ${Y(run)}px)` }}><path d="M8 0-5-5-2.500 0-5 5Z" /></g>
  </svg>;
}
