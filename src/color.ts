/** Colours that pass a contrast target. */
const lum = (h: string) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
export const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
/** The closest shade of the same colour that passes. */
export function nudge(fg: string, bg: string, need: number): string | null {
  for (let k = 1; k <= 100; k++) for (const end of lum(bg) > 0.18 ? [0, 255] : [255, 0]) {
    const c = '#' + [1, 3, 5].map((i) => { const v = parseInt(fg.slice(i, i + 2), 16); return Math.round(v + ((end - v) * k) / 100).toString(16).padStart(2, '0'); }).join('');
    if (ratio(c, bg) >= need) return c;
  }
  return null;
}

const apart = (a: string, b: string) => [1, 3, 5].reduce((n, i) => n + Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)), 0);
/** Move whichever of the two colours has to move less. White text on a brand colour should stay white. */
export function recolor(fg: string, bg: string, need: number): string | undefined {
  const text = nudge(fg, bg, need), back = nudge(bg, fg, need);
  if (back && (!text || apart(back, bg) < apart(text, fg))) return `background-color: ${back}`;
  return text ? `color: ${text}` : undefined;
}
