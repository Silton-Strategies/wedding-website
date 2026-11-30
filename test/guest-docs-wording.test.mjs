// Guards for what the kit's docs tell a host or their assistant to do on guest-facing pages and settings.
// Each fails if a doc sends an assistant toward a step that breaks a page, misleads a host or loses their work.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { KIT_ONLY } from './support/sample-shape.mjs';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

test('guide 5 and AGENTS.md keep right-to-left marks off Hebrew words spelled in English letters', { skip: KIT_ONLY }, () => {
  const guide = read('guides/05-accessibility.md');
  // A right-to-left span moves "**Mazel tov:**" to ":Mazel tov" and reads English letters in a Hebrew voice.
  assert.match(guide, /`dir="rtl"` and the class `hebrew` are only for words written in that language's own letters/);
  assert.match(guide, /Hebrew words spelled in English letters, like mazel tov[^.]*stay as they are/);
  const prompt = /\*\*Paste this to your AI assistant:\*\*\s*```([\s\S]*?)```/.exec(guide.slice(guide.indexOf('Mark other languages')))?.[1] ?? '';
  assert.match(prompt.replace(/\s+/g, ' '), /Add dir="rtl" only to words written in the letters of a right-to-left language/);
  assert.match(prompt.replace(/\s+/g, ' '), /Leave Hebrew or Yiddish words spelled in English letters inside an English sentence, like mazel tov, Shabbat or challah, unmarked\. Do mark a whole phrase in Spanish, Tagalog or any other language, even when it's written in English letters/);
  assert.match(read('AGENTS.md'), /Hebrew words spelled in English letters, like mazel tov, Shabbat or challah, stay unmarked/);
});

test('AGENTS.md says the admin sign-in page doesn’t name the broken password rule, and the logs do', { skip: KIT_ONLY }, () => {
  const agents = read('AGENTS.md');
  assert.doesNotMatch(agents, /the admin sign-in page says which rule/);
  assert.match(agents, /The Worker's logs say which rule/);
});

test('the guides warn that their example guest passwords are refused', { skip: KIT_ONLY }, () => {
  assert.match(read('guides/01-setup.md'), /`blue kite orchard sunday`, but not those exact words, because the site refuses the guides' examples/);
  assert.match(read('guides/01-setup.md'), /or `GUEST_PASSWORD` is one of the kit's sample passwords: the value in `\.dev\.vars\.example`, or an example from the guides/);
  assert.match(read('guides/03-invitation-links.md'), /password `maple river lantern`\. Pick your own words, because the site refuses the guides' example passwords/);
});

test('AGENTS.md has an update list the owner’s own edits to kit files before anything is copied', { skip: KIT_ONLY }, () => {
  const agents = read('AGENTS.md');
  assert.match(agents, /find the kit commit their copy started from[\s\S]*compare their copy with the kit at that commit, and list every kit file the owner or an assistant changed/);
  assert.ok(agents.indexOf('compare their copy with the kit at that commit') < agents.indexOf('Copy them over on a separate branch'));
});

test('guide 6 says siblings without a parent aren’t asked who is answering', { skip: KIT_ONLY }, () => {
  assert.match(read('guides/06-rsvp-and-events.md'), /A household of children with no adult listed, like siblings invited without a parent, isn't asked/);
});

test('code an assistant reads never suggests a label that names another event', () => {
  // guides/07-pages.md names "the celebration continues" as a line that leaks an event a household wasn't invited to.
  assert.doesNotMatch(read('src/lib/config.ts'), /celebration continues/i);
});
