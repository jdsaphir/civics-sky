const Rec = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
export const canListen = !!Rec, canSpeak = 'speechSynthesis' in window;
/** True when this browser can recognise speech without sending it anywhere. */
export async function onDevice(): Promise<boolean> { try { return (await Rec?.available?.({ langs: ['en-US'], processLocally: true })) === 'available'; } catch { return false; } }

export function speak(text: string, done?: () => void) {
  if (!canSpeak) return done?.();
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text.replace(/U\.S\./g, 'U.S.').replace(/[“”]/g, ''));
  u.lang = 'en-US'; u.rate = .95; const v = speechSynthesis.getVoices().filter(v => v.lang.replace('_', '-') === 'en-US'); u.voice = v.find(x => x.localService && /natural|enhanced|premium/i.test(x.name)) ?? v.find(x => x.localService) ?? v[0] ?? null;
  if (done) { u.onend = done; u.onerror = done; } speechSynthesis.speak(u);
}
export const hush = () => { if (canSpeak) speechSynthesis.cancel(); };
export interface Listener { stop(): void }
export async function listen(on: { text(t: string): void; end(): void; error(m: string): void }): Promise<Listener | null> {
  if (!Rec) return null; hush();
  const r = new Rec(); r.lang = 'en-US'; r.interimResults = true; r.continuous = true; r.maxAlternatives = 1;
  if (await onDevice()) r.processLocally = true;
  // Some phones report every partial phrase as a new result: rebuild the whole text each time instead of appending.
  r.onresult = (e: any) => { const parts: string[] = []; for (const x of e.results) { const t = x[0].transcript.trim(); if (!t) continue; const last = parts.at(-1); if (last && t.toLowerCase().startsWith(last.toLowerCase())) parts[parts.length - 1] = t; else parts.push(t); } on.text(parts.join(' ')); };
  r.onerror = (e: any) => { const m: Record<string, string> = { 'not-allowed': 'The microphone is blocked for this app. You can allow it in your browser, or type your answer.', 'service-not-allowed': 'Voice recognition is not available here. You can type your answer.', network: 'Voice recognition needs the internet in this browser. You can type your answer.', 'audio-capture': 'No microphone was found. You can type your answer.' }; if (m[e.error]) on.error(m[e.error]); };
  r.onend = () => on.end();
  try { r.start(); } catch { on.end(); return null; }
  return { stop: () => { try { r.stop(); } catch { /* already stopped */ } } };
}
