import type { Theme } from './index';

const ivory = '#FAF7F0', forest = '#22372A', sage = '#A9BFA4', moss = '#4F6B4C', pine = '#2E4A36', deepPine = '#1F3326', wheat = '#E8D9B5', mint = '#DDE7DA';

const dark = { background: pine, text: mint, title: wheat, label: wheat, ornament: sage, edge: wheat, focus: wheat, button: wheat, buttonText: deepPine, accent: wheat };

const theme: Theme = {
  name: 'Classic garden',
  description: 'Ivory, sage and deep green with a soft serif. Warm, romantic and outdoorsy.',
  grounds: {
    light: { background: ivory, text: forest, title: forest, label: moss, ornament: sage, edge: moss, focus: forest, button: pine, buttonText: ivory, accent: pine },
    dark,
    deep: { ...dark, background: deepPine },
  },
  fonts: {
    display: "'Fraunces Variable', Georgia, serif",
    text: "'Source Sans 3 Variable', system-ui, sans-serif",
    displayWeight: 400, textWeight: 400, strongWeight: 600,
  },
  ornament: 'simple',
  radius: '4px',
  themeColor: pine,
};
export default theme;
