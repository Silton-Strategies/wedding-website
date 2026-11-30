// Checks that every theme's colors are easy to read, by the WCAG AA standard:
// 4.5 to 1 for reading text, 3 to 1 for field edges and focus rings. Titles are held to 4.5 too,
// because the title color also colors small text, like the current menu link and small headings.
// Ornaments are decoration, so they are not checked.
import { readdirSync } from 'node:fs';

const hex = (c) => {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (!m) throw new Error(`"${c}" isn't a hex color like #1F2A44. Write theme colors as hex.`);
  const h = m[1].length === 3 ? [...m[1]].map((x) => x + x).join('') : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
};
const lum = (c) => hex(c).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

const pairs = [
  ['text', 'background', 4.5], ['label', 'background', 4.5], ['title', 'background', 4.5],
  ['edge', 'background', 3], ['focus', 'background', 3], ['accent', 'background', 3],
  ['buttonText', 'button', 4.5], ['button', 'background', 3],
];
let failed = 0;
for (const file of readdirSync('src/themes').filter((f) => f.endsWith('.ts') && f !== 'index.ts')) {
  const theme = (await import(`../src/themes/${file}`)).default;
  for (const [ground, g] of Object.entries(theme.grounds)) {
    for (const [fg, bg, need] of pairs) {
      const r = ratio(g[fg], g[bg]);
      if (r < need) { failed++; console.log(`FAIL ${theme.name}, ${ground}: ${fg} ${g[fg]} on ${bg} ${g[bg]} is ${r.toFixed(2)} to 1, needs ${need}`); }
    }
  }
}
console.log(failed ? `\n${failed} color pair(s) are too faint to read easily. Darken or lighten them, then run this again.` : 'Every theme color pair passes WCAG AA.');
process.exit(failed ? 1 : 0);
