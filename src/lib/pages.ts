/**
 * The extra pages, written as Markdown files in content/pages. Add a file and it becomes a page,
 * with a link in the menu. Delete a file and the page is gone. The settings at the top of each file:
 *
 *   title:   the page's heading
 *   label:   a small line above the heading (optional)
 *   menu:    the short word in the menu, like "Travel" (leave out to keep the page off the menu)
 *   order:   where it sits in the menu, low numbers first
 *   for:     a list of event slugs. Only guests invited to one of them see the page. Leave out for everyone.
 *   livestream: true adds the livestream link at the end of the page
 */
import type { AstroComponentFactory } from 'astro/runtime/server/index.js';
import { SLUG } from './config';

// These addresses are already pages of the site, so a Markdown page can't take them.
const RESERVED = ['rsvp', 'admin', 'sign-in', 'sign-out', 'invitation', 'lost-link', 'photos', 'calendar', '404', '500', 'index'];

export interface PageMeta { title: string; label?: string; menu?: string; order?: number; for?: string[]; livestream?: boolean }
export interface ContentPage { slug: string; meta: PageMeta; Content: AstroComponentFactory }

const files = import.meta.glob<{ frontmatter: PageMeta; Content: AstroComponentFactory }>('../../content/pages/*.md', { eager: true });

export const pages: ContentPage[] = Object.entries(files)
  .map(([path, mod]) => {
    const meta = { ...mod.frontmatter };
    // "for: party" written without brackets means the same as "for: [party]".
    if (typeof meta.for === 'string') meta.for = [meta.for];
    return { slug: path.split('/').pop()!.replace(/\.md$/, ''), meta, Content: mod.Content };
  })
  .filter((p) => {
    if (!SLUG.test(p.slug)) throw new Error(`content/pages/${p.slug}.md: page file names may only use lowercase letters, numbers and hyphens.`);
    if (RESERVED.includes(p.slug)) throw new Error(`content/pages/${p.slug}.md: "${p.slug}" is already a page of the site. Rename the file.`);
    if (!p.meta?.title) throw new Error(`content/pages/${p.slug}.md needs a title: line at the top.`);
    return true;
  })
  .sort((a, b) => (a.meta.order ?? 50) - (b.meta.order ?? 50) || a.slug.localeCompare(b.slug));

/** Can a visitor who sees these events see this page? */
export const pageVisible = (p: ContentPage, eventSlugs: string[], admin = false) =>
  admin || !p.meta.for?.length || p.meta.for.some((s) => eventSlugs.includes(s));
