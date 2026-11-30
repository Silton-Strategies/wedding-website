// A monogram or save-the-date exported from Figma or Illustrator keeps the names its designer gave each
// layer, and anyone can open the files in public/ without signing in. These fail if layer names, a label for
// screen readers, a note in the drawing's styles or a DTD entity could carry a couple's names or an address
// past the privacy check, or if the names drawing apps make up themselves were refused.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync, execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/check-private.mjs', import.meta.url));

function run(files) {
  const dir = mkdtempSync(join(tmpdir(), 'check-private-drawing-'));
  try {
    for (const [f, text] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, f)), { recursive: true });
      writeFileSync(join(dir, f), text);
    }
    execFileSync('git', ['init', '-q', dir]);
    execFileSync('git', ['-C', dir, 'add', '-f', '.']);
    const r = spawnSync(process.execPath, [script], { cwd: dir, encoding: 'utf8' });
    return { code: r.status, out: r.stdout + r.stderr };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const site = { 'event.config.ts': 'export default {};\n' };
const svg = (inside, attrs = '', before = '') => `${before}<svg xmlns="http://www.w3.org/2000/svg"${attrs}><path d="M0 0h9v9z"/>${inside}</svg>\n`;

test('layer names, labels, style notes and entities in a drawing in public/ stop the check', () => {
  const cases = {
    'holds notes that your drawing app saved in it': [
      svg('<g id="Avery_and_Sam"><path d="M1 1h2"/></g>'),
      svg('<g id="Layer_1" data-name="Avery and Sam"><path d="M1 1h2"/></g>'),
      svg('<g id="14 Laurel Lane"><path d="M1 1h2"/></g>'),
      svg('<style>/* Avery and Sam monogram */ .a{fill:#000}</style>'),
      svg('', '', '<?xml version="1.0"?>\n<!DOCTYPE svg [ <!ENTITY who "Avery and Sam"> ]>\n'),
    ],
    'has words written in it as text': [svg('', ' role="img" aria-label="Avery and Sam, May 15"')],
  };
  for (const [why, drawings] of Object.entries(cases)) {
    for (const drawing of drawings) {
      const r = run({ ...site, 'public/monogram.svg': drawing });
      assert.equal(r.code, 1, drawing);
      assert.ok(r.out.includes(`public/monogram.svg ${why}`), `${drawing}\n${r.out}`);
      assert.doesNotMatch(r.out, /Avery and Sam|Avery_and_Sam|Laurel/);
    }
  }
});

test('the names drawing apps make up for their parts, and plain styles, pass', () => {
  const fine = [
    svg('<defs><clipPath id="clip0_12_34"><rect width="9" height="9"/></clipPath><linearGradient id="paint0_linear_1_2"><stop offset="0"/></linearGradient></defs>'),
    svg('<g id="Layer_1" data-name="Layer 1"><path id="path846" d="M1 1h2"/></g>'),
    svg('<g id="SVGRepo_bgCarrier" stroke-width="0"/><g id="SVGRepo_iconCarrier"><path d="M1 1h2"/></g>'),
    svg('<style>.a{fill:#1f2a44}</style><g id="g5" class="a"><path d="M1 1h2"/></g>'),
    svg('', '', '<?xml version="1.0"?>\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">\n'),
  ];
  for (const drawing of fine) {
    const r = run({ ...site, 'public/ornament.svg': drawing });
    assert.equal(r.code, 0, `${drawing}\n${r.out}`);
  }
});
