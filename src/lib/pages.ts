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
import { missingTitle, pageNameProblem, switchMessage } from './validate';

export interface PageMeta { title: string; label?: string; menu?: string; order?: number; for?: string[]; livestream?: boolean }
export interface ContentPage { slug: string; meta: PageMeta; Content: AstroComponentFactory }

const files = import.meta.glob<{ frontmatter: PageMeta; Content: AstroComponentFactory }>('../../content/pages/*.md', { eager: true });

export const pages: ContentPage[] = Object.entries(files)
  .map(([path, mod]) => {
    const meta = { ...mod.frontmatter };
    // "for: party" written without brackets means the same as "for: [party]".
    if (typeof meta.for === 'string') meta.for = [meta.for];
    // A for: line with nothing after it shows the page to nobody but the hosts, never to everyone. The build stops on it too.
    else if ('for' in meta && !Array.isArray(meta.for)) meta.for = [];
    return { slug: path.split('/').pop()!.replace(/\.md$/, ''), meta, Content: mod.Content };
  })
  .filter((p) => {
    // The build stops on these first (scripts/check-config.mjs). This catches a build that skipped that check.
    const named = pageNameProblem(p.slug);
    if (named) throw new Error(named);
    if (!p.meta?.title) throw new Error(missingTitle(p.slug));
    // livestream: 'false' or livestream: no reads as words, which count as on and would add the link.
    const live: unknown = p.meta.livestream;
    if (live != null && typeof live !== 'boolean') throw new Error(switchMessage(`content/pages/${p.slug}.md:`, 'livestream:', typeof live === 'string' ? `'${live}'` : String(live)));
    return true;
  })
  .sort((a, b) => (a.meta.order ?? 50) - (b.meta.order ?? 50) || a.slug.localeCompare(b.slug));

/** Can a visitor who sees these events see this page? */
export const pageVisible = (p: ContentPage, eventSlugs: string[], admin = false) =>
  admin || p.meta.for === undefined || p.meta.for.some((s) => eventSlugs.includes(s));

/**
 * Finds a photo in content/photos by the name a page links to. A link may use another case, like beach.jpg
 * for Beach.JPG, but only when one photo fits. Two photos whose names differ only in case each open by their
 * exact name, so neither one hides the other.
 */
export function photoFinder(names: string[]): (asked: string) => string | undefined {
  const exact = new Set(names);
  const byLower = new Map<string, string | null>();
  for (const name of names) byLower.set(name.toLowerCase(), byLower.has(name.toLowerCase()) ? null : name);
  return (asked) => (exact.has(asked) ? asked : byLower.get(asked.toLowerCase()) ?? undefined);
}
