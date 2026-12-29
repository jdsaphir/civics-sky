const P: Record<string, string> = {
  home: 'M4 11.5 12 5l8 6.5M6.5 10v9h11v-9', book: 'M5 5.5h5.5A1.5 1.5 0 0 1 12 7v12.5A1.5 1.5 0 0 0 10.500 18H5zM19 5.500h-5.500A1.500 1.500 0 0 0 12 7v12.500A1.500 1.500 0 0 1 13.500 18H19z',
  chart: 'M4.500 19.500h15M7 16v-4M12 16V6M17 16V9.500', gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 9.200a2.200 2.200 0 1 0 0-4.400 2.200 2.200 0 0 0 0 4.400zM9 19.200a2.200 2.200 0 1 0 0-4.400 2.200 2.200 0 0 0 0 4.400z',
  close: 'M6 6l12 12M18 6 6 18', check: 'M5 12.500 10 17.500 19 7', cross: 'M7 7l10 10M17 7 7 17', mic: 'M12 14.500a3 3 0 0 0 3-3v-4a3 3 0 0 0-6 0v4a3 3 0 0 0 3 3zM6 11.500a6 6 0 0 0 12 0M12 17.500V21',
  speaker: 'M4.500 9.500v5H8l4.500 4v-13L8 9.500zM16 9a4.200 4.200 0 0 1 0 6M18.300 6.500a7.700 7.700 0 0 1 0 11', next: 'M5 12h14M13 6l6 6-6 6', back: 'M19 12H5M11 6l-6 6 6 6', stop: 'M7 7h10v10H7z',
  ship: 'M12 3.500c3 2.500 4 6 4 9l2.500 3.500-4 .500-1 2.500h-3l-1-2.500-4-.500L8 12.500c0-3 1-6.500 4-9zM12 11.200a1.300 1.300 0 1 0 0-2.600 1.300 1.300 0 0 0 0 2.600z', search: 'M10.500 16.500a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM15 15l5 5',
  flag: 'M6 20.500V4M6 5h11l-2.500 3.500L17 12H6', target: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', cards: 'M8 4.500h11v13M5 7.500h11v12H5z', info: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 11v5M12 8v.100', clock: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 7.500V12l3 2',
};
export const Icon = ({ n, size = 22 }: { n: keyof typeof P | string; size?: number }) => <svg class="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={P[n]} /></svg>;
/** Four-point star: a mastered question. */
export const starPath = (x: number, y: number, r: number) => `M${x} ${y - r}L${x + r * .28} ${y - r * .28}L${x + r} ${y}L${x + r * .28} ${y + r * .28}L${x} ${y + r}L${x - r * .28} ${y + r * .28}L${x - r} ${y}L${x - r * .28} ${y - r * .28}Z`;
