/**
 * Turns the chosen theme into CSS variables. Base.astro puts them in every page.
 * Sizes are in em, so one setting on a parent scales everything inside it.
 */
import { site } from './lib/config';
import { themes, type Theme } from './themes';

export const theme: Theme = themes[site.theme] ?? (() => {
  throw new Error(`event.config.ts: there is no theme called "${site.theme}". Pick one of: ${Object.keys(themes).join(', ')}.`);
})();

/** Eight type roles. */
const roles = [
  { id: 'name', size: 3.2, leading: 1.05, tracking: -0.03 },
  { id: 'title', size: 2.4, leading: 1.1, tracking: -0.025 },
  { id: 'heading', size: 1.6, leading: 1.2, tracking: -0.015 },
  { id: 'label', size: 0.95, leading: 1.4, tracking: 0.08 },
  { id: 'intro', size: 1.15, leading: 1.5, tracking: 0.01 },
  { id: 'text', size: 1, leading: 1.55, tracking: 0.01 },
  { id: 'date', size: 1.05, leading: 1.45, tracking: 0.01 },
  // Small print on guest pages never goes below about 15px on screens.
  { id: 'note', size: 0.9, leading: 1.5, tracking: 0.01 },
];
const space = { 1: 0.25, 2: 0.5, 3: 1, 4: 1.5, 5: 2.5, 6: 4 };

const kebab = (s: string) => s.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);

export function cssVariables(): string {
  const f = theme.fonts;
  const v = [
    `--font-display:${f.display};--font-text:${f.text};--font-hebrew:'Frank Ruhl Libre','Times New Roman',serif;`,
    `--display-weight:${f.displayWeight};--text-weight:${f.textWeight};--text-strong:${f.strongWeight};--date-weight:${f.strongWeight};`,
    `--base-web:1.0625rem;--line:1.25px;--rule-thickness:2px;--radius:${theme.radius};`,
    ...roles.map((r) => `--${r.id}-size:${r.size}em;--${r.id}-leading:${r.leading};--${r.id}-tracking:${r.tracking}em;`),
    ...Object.entries(space).map(([k, n]) => `--space-${k}:${n}em;`),
  ];
  const grounds = Object.entries(theme.grounds).map(
    ([name, g]) => `.theme-${name}{${Object.entries(g).map(([k, c]) => `--${kebab(k)}:${c};`).join('')}}`,
  );
  return `:root{${v.join('')}}${grounds.join('')}`;
}
