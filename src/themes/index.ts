/**
 * The looks a site can wear. event.config.ts picks one by name. To make your own, copy one of
 * these files, change the colors and fonts, and add it to the list below. Then run
 * `npm run check:contrast` to make sure every color pair is easy to read.
 */
import artDeco from './art-deco';
import classicGarden from './classic-garden';
import modernMinimal from './modern-minimal';
import boldCelebration from './bold-celebration';
import seaGlass from './sea-glass';

/** The color jobs on one background. Components only ever use these names. */
export interface Ground {
  background: string;
  /** Reading text. */
  text: string;
  /** Names and headings. */
  title: string;
  /** The small capital line above a heading. */
  label: string;
  /** Corners, rules and thin lines. Decorative only, so it may be soft. */
  ornament: string;
  /** Form field borders and link underlines. Needs to stand out from the background. */
  edge: string;
  /** The keyboard focus ring. */
  focus: string;
  button: string;
  buttonText: string;
  /** Checkboxes and radio buttons. */
  accent: string;
}

export interface Theme {
  name: string;
  description: string;
  /** light is the page, dark is the hero and bands, deep is the footer. */
  grounds: { light: Ground; dark: Ground; deep: Ground };
  fonts: { display: string; text: string; displayWeight: number; textWeight: number; strongWeight: number };
  /** deco draws art deco corners, arch draws a thin line with a rounded top, simple draws one thin inset line, none draws nothing. */
  ornament: 'deco' | 'arch' | 'simple' | 'none';
  radius: string;
  /** The browser bar color on phones. */
  themeColor: string;
}

export const themes: Record<string, Theme> = {
  'art-deco': artDeco,
  'classic-garden': classicGarden,
  'modern-minimal': modernMinimal,
  'bold-celebration': boldCelebration,
  'sea-glass': seaGlass,
};
