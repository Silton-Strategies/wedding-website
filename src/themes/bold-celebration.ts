import type { Theme } from './index';

const cream = '#FFF8EF', plum = '#3B1747', coral = '#F29D7A', berry = '#9A3552', deepPlum = '#2A0F33', peach = '#FFC9A8', blush = '#F6E6EE';

const dark = { background: plum, text: blush, title: peach, label: peach, ornament: coral, edge: peach, focus: peach, button: peach, buttonText: deepPlum, accent: peach };

const theme: Theme = {
  name: 'Bold celebration',
  description: 'Deep plum, coral and cream with a lively rounded type. Fun and full of energy.',
  grounds: {
    light: { background: cream, text: plum, title: plum, label: berry, ornament: coral, edge: berry, focus: plum, button: plum, buttonText: cream, accent: berry },
    dark,
    deep: { ...dark, background: deepPlum },
  },
  fonts: {
    display: "'Bricolage Grotesque Variable', system-ui, sans-serif",
    text: "'Inter Variable', system-ui, sans-serif",
    displayWeight: 650, textWeight: 400, strongWeight: 600,
  },
  ornament: 'simple',
  radius: '14px',
  themeColor: plum,
};
export default theme;
