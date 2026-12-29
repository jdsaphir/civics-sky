import { saved } from './store';
let ctx: AudioContext | undefined;
function tone(notes: [number, number, number][], type: OscillatorType = 'sine', gain = .09) {
  if (!saved.settings.sound) return;
  try {
    ctx ??= new AudioContext(); if (ctx.state === 'suspended') void ctx.resume();
    for (const [f, at, len] of notes) { const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at; o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + .012); g.gain.exponentialRampToValueAtTime(.0001, t + len); o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + len + .02); }
  } catch { /* no audio device */ }
}
const buzz = (p: number | number[]) => { if (saved.settings.vibration) navigator.vibrate?.(p); };
/** Rises a little with each right answer in a row. */
export const right = (run: number) => { const k = 2 ** (Math.min(run, 12) / 12); tone([[523 * k, 0, .16], [784 * k, .07, .22]]); buzz(18); };
export const wrong = () => { tone([[220, 0, .22], [196, .09, .26]], 'triangle', .07); buzz([30, 50, 30]); };
export const record = () => { tone([[523, 0, .18], [659, .09, .18], [784, .18, .2], [1047, .27, .5]]); buzz([20, 40, 20, 40, 70]); };
export const again = () => { tone([[440, 0, .14]]); buzz(12); };
