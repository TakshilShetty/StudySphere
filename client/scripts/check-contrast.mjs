/*
 * Reads the design tokens straight out of src/index.css and checks every
 * foreground/background pair the app actually renders against WCAG AA.
 *
 * This exists because a hand-picked palette passed review by eye and still
 * shipped white-on-light-coral at under 2:1. Eyes are not a contrast meter;
 * this is. Run it after any change to the palette:  npm run check:contrast
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const css = readFileSync(join(here, '..', 'src', 'index.css'), 'utf8');

/** Pulls the `--name: r g b;` declarations out of one block of the stylesheet. */
function tokensIn(blockStart) {
  const from = css.indexOf(blockStart);
  if (from === -1) throw new Error(`block not found: ${blockStart}`);
  const body = css.slice(from, css.indexOf('color-scheme', from));
  const out = {};
  for (const [, name, triplet] of body.matchAll(/--([a-z-]+):\s*(\d+\s+\d+\s+\d+)\s*;/g)) {
    out[name] = triplet.trim().split(/\s+/).map(Number);
  }
  return out;
}

const channel = (c) => {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const luminance = ([r, g, b]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);

function ratio(fg, bg) {
  const a = luminance(fg), b = luminance(bg);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/* [foreground token, background token, minimum, what it is] */
const PAIRS = [
  ['ink', 'surface', 4.5, 'body text on a card'],
  ['ink', 'surface-sunken', 4.5, 'body text on the page'],
  ['ink', 'surface-raised', 4.5, 'body text on a raised surface'],
  ['ink-muted', 'surface', 4.5, 'secondary text on a card'],
  ['ink-muted', 'surface-sunken', 4.5, 'secondary text on the page'],
  ['ink-faint', 'surface', 3.0, 'placeholder text'],
  ['accent', 'surface', 4.5, 'a link on a card'],
  ['accent', 'surface-sunken', 4.5, 'a link on the page'],
  ['accent', 'accent-soft', 4.5, 'accent badge text'],
  ['accent-contrast', 'accent', 4.5, 'the label on a primary button'],
  ['verified', 'surface', 4.5, 'verified text on a card'],
  ['verified', 'verified-soft', 4.5, 'the verified badge'],
  ['verified-contrast', 'verified', 4.5, 'the label on a verified button'],
  ['partial-contrast', 'partial', 4.5, 'a unit number on a mustard square'],
  ['warn', 'surface', 4.5, 'warning text on a card'],
  ['warn', 'warn-soft', 4.5, 'the warning badge'],
  ['danger', 'surface', 4.5, 'error text on a card'],
  ['danger', 'danger-soft', 4.5, 'the danger badge and outlined button'],
  ['danger-contrast', 'danger', 4.5, 'the label on a solid danger surface'],
  ['line-strong', 'surface', 3.0, 'a card outline'],
  ['line-strong', 'surface-sunken', 3.0, 'a card outline against the page'],
];

let failed = 0;
for (const [label, block] of [['light', ':root {'], ['dark', '.dark {']]) {
  const t = tokensIn(block);
  console.log(`\n${label}`);
  for (const [fg, bg, min, what] of PAIRS) {
    if (!t[fg] || !t[bg]) { console.log(`  ?  --${fg} / --${bg}  (token missing)`); failed++; continue; }
    const r = ratio(t[fg], t[bg]);
    const ok = r >= min;
    if (!ok) failed++;
    console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${r.toFixed(2).padStart(6)}:1  (min ${min})  ${what}`);
  }
}

console.log(failed === 0
  ? '\nAll pairs meet WCAG AA.\n'
  : `\n${failed} pair(s) below the minimum.\n`);
process.exit(failed === 0 ? 0 : 1);
