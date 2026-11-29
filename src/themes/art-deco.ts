import type { Theme } from './index';

const navy = '#072E4D', tan = '#C8B396', cream = '#F9F8F3', deepNavy = '#041F36', darkTan = '#6E5638', mist = '#C4CDD2';

const dark = { background: navy, text: mist, title: tan, label: tan, ornament: tan, edge: tan, focus: tan, button: tan, buttonText: deepNavy, accent: tan };

const theme: Theme = {
  name: 'Art deco',
  description: 'Navy, warm tan and cream, with fine deco corners. Formal and timeless.',
  grounds: {
    light: { background: cream, text: navy, title: navy, label: navy, ornament: tan, edge: darkTan, focus: navy, button: navy, buttonText: cream, accent: navy },
    dark,
    deep: { ...dark, background: deepNavy },
  },
  fonts: {
    display: "'Cormorant Garamond Variable', Georgia, serif",
    text: "'Lexend Variable', system-ui, sans-serif",
    displayWeight: 450, textWeight: 400, strongWeight: 500,
  },
  ornament: 'deco',
  radius: '2px',
  themeColor: navy,
};
export default theme;
