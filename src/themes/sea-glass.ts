import type { Theme } from './index';

const paper = '#F6F4EE', ink = '#123B3A', teal = '#174A47', reef = '#2F6B66', glass = '#9BC4BC', deepTeal = '#0E2A29', apricot = '#F2C9A0', foam = '#DCEBE6';

const dark = { background: teal, text: foam, title: apricot, label: apricot, ornament: '#7FB3A8', edge: apricot, focus: apricot, button: apricot, buttonText: deepTeal, accent: apricot };

const theme: Theme = {
  name: 'Sea glass',
  description: 'Deep teal, sea glass and warm apricot on soft paper, with a fine arch over each frame. Calm and warm.',
  grounds: {
    light: { background: paper, text: ink, title: ink, label: reef, ornament: glass, edge: reef, focus: ink, button: teal, buttonText: paper, accent: teal },
    dark,
    deep: { ...dark, background: deepTeal },
  },
  fonts: {
    // Frank Ruhl Libre is drawn for Hebrew and Latin together, so a Hebrew name sits well beside an English one.
    display: "'Frank Ruhl Libre', Georgia, serif",
    text: "'Source Sans 3 Variable', system-ui, sans-serif",
    displayWeight: 400, textWeight: 400, strongWeight: 600,
  },
  ornament: 'arch',
  radius: '4px',
  themeColor: teal,
};
export default theme;
