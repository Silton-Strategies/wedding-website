import type { Theme } from './index';

const white = '#FFFFFF', ink = '#141414', line = '#D9D9D9', gray = '#5C5C5C', charcoal = '#1C1C1C', black = '#0E0E0E', light = '#EDEDED';

const dark = { background: charcoal, text: light, title: white, label: '#BDBDBD', ornament: '#5A5A5A', edge: '#BDBDBD', focus: white, button: white, buttonText: ink, accent: white };

const theme: Theme = {
  name: 'Modern minimal',
  description: 'Black and white, one clean typeface, lots of space. Simple and confident.',
  grounds: {
    light: { background: white, text: ink, title: ink, label: gray, ornament: line, edge: gray, focus: ink, button: ink, buttonText: white, accent: ink },
    dark,
    deep: { ...dark, background: black },
  },
  fonts: {
    display: "'Inter Variable', system-ui, sans-serif",
    text: "'Inter Variable', system-ui, sans-serif",
    displayWeight: 600, textWeight: 400, strongWeight: 600,
  },
  ornament: 'none',
  radius: '8px',
  themeColor: charcoal,
};
export default theme;
