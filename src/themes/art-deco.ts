import type { Theme } from './index';

const onyx = '#1A1A1F', deepOnyx = '#0F0F13', gold = '#CFAE6B', ivory = '#FCF9F1', bronze = '#76571F', pearl = '#E7E1D3';

const dark = { background: onyx, text: pearl, title: gold, label: gold, ornament: gold, edge: gold, focus: gold, button: gold, buttonText: deepOnyx, accent: gold };

const theme: Theme = {
  name: 'Art deco',
  description: 'Onyx, champagne gold and ivory, with fine deco corners. Glamorous and formal.',
  grounds: {
    light: { background: ivory, text: onyx, title: onyx, label: bronze, ornament: gold, edge: bronze, focus: onyx, button: onyx, buttonText: ivory, accent: bronze },
    dark,
    deep: { ...dark, background: deepOnyx },
  },
  fonts: {
    display: "'Fraunces Variable', Georgia, serif",
    text: "'Inter Variable', system-ui, sans-serif",
    displayWeight: 350, textWeight: 400, strongWeight: 600,
  },
  ornament: 'deco',
  radius: '2px',
  themeColor: onyx,
};
export default theme;
