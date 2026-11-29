// Runs after the build and before any deploy. Plain files skip the sign-in check, so anyone on the
// internet could read them. This stops a deploy when something private would go out that way.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const problems = [];
const walk = (dir, fn) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, fn);
    else fn(p, name);
  }
};

// 1. Only fonts, styles, scripts and drawn ornaments may be plain files. A photo, PDF or page
// dropped into public/ belongs in content/ instead, where it sits behind the sign-in.
walk('dist/client', (p, name) => {
  if (/^(_headers|\.assetsignore)$/.test(name)) return;
  if (!/\.(woff2?|css|js|svg)$/i.test(name)) problems.push(`${p} would be public without a sign-in. Move it to content/photos/.`);
  // A drawing can carry a script, which would run on the site.
  if (/\.svg$/i.test(name) && /<script|on\w+\s*=|javascript:/i.test(readFileSync(p, 'utf8'))) problems.push(`${p} has a script inside. Remove it.`);
});

// 2. Plain files and the code should never hold a guest's email or phone number.
// The made-up demo guests use example.com and 555 numbers, which are reserved for examples.
const email = /[A-Z0-9._%+-]+@(?!example\.(com|org|net)\b)[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const phone = /(?<![\d.])\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}(?!\d)/g;
const scan = (p) => {
  const text = readFileSync(p, 'utf8');
  for (const m of text.match(email) ?? []) if (!/noreply|users\.noreply\.github/.test(m)) problems.push(`${p} has an email address: ${m}`);
  for (const m of text.match(phone) ?? []) if (!/555[ .-]01\d\d/.test(m)) problems.push(`${p} has what looks like a phone number: ${m}`);
};
for (const dir of ['content', 'src', 'public']) walk(dir, (p) => { if (/\.(md|astro|ts|js|mjs|csv|json|svg|txt)$/i.test(p)) scan(p); });
scan('event.config.ts');

// 3. Photos are sent inside the site itself, and a Cloudflare Worker on the free plan has a size limit.
let photoBytes = 0;
walk('content/photos', (p, name) => { if (!/README/i.test(name)) photoBytes += statSync(p).size; });
if (photoBytes > 1.5 * 1024 * 1024) problems.push(`The photos in content/photos add up to ${(photoBytes / 1048576).toFixed(1)} MB. Keep them under 1.5 MB in total (see guides/08-photos.md).`);

if (problems.length) {
  console.error(`Stopped before going live:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log('Private check passed: no stray files, contact details or oversized photos.');
