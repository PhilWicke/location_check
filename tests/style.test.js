import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

// WCAG relative luminance contrast between two hex colours.
const lum = hex => {
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const tokens = block => Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})\b/g)].map(m => [m[1], m[2].toLowerCase()]));
const block = start => { const i = css.indexOf(start); assert.ok(i >= 0, `${start} exists`); return css.slice(i, css.indexOf('}', i)); };

const light = tokens(block(':root {'));
const darkMedia = tokens(block(':root:not([data-theme="light"]) {'));
const darkForced = tokens(block(':root[data-theme="dark"] {'));
const dark = { ...light, ...darkForced };

test('dark tokens are the same for the system setting and the Dark switch', () => {
  assert.ok(Object.keys(darkForced).length >= 8);
  assert.deepEqual(darkMedia, darkForced);
  assert.match(css, /@media \(prefers-color-scheme: dark\) \{\s*:root:not\(\[data-theme="light"\]\) \{/);
});

test('status colours stay the validated colour-blind-safe set', () => {
  assert.equal(light.green, '#0a9f9a');
  assert.equal(light.amber, '#f0a500');
  assert.equal(light.red, '#e04e2c');
});

for (const [mode, t] of [['light', light], ['dark', dark]]) {
  test(`${mode}: text, bars and lamps keep their contrast`, () => {
    const need = [
      ['ink', 'page', 7], ['ink', 'field', 7], ['ink-2', 'page', 4.5], ['ink-2', 'field', 4.5], ['ink-2', 'band', 4.5],
      ['ink', 'band', 7], ['edge', 'page', 3],
      ['green', 'housing', 3], ['amber', 'housing', 3], ['red', 'housing', 3],
    ];
    for (const [a, b, min] of need) {
      assert.ok(t[a] && t[b], `--${a} and --${b} exist`);
      assert.ok(contrast(t[a], t[b]) >= min, `${mode}: --${a} on --${b} is ${contrast(t[a], t[b]).toFixed(2)}, needs ${min}`);
    }
  });
}

test('the font is Alegreya, self-hosted with relative paths', () => {
  const urls = [...css.matchAll(/url\("?([^")]+)"?\)/g)].map(m => m[1]).filter(u => u.endsWith('.woff2'));
  assert.deepEqual(urls, ['fonts/alegreya-latin-wght-normal.woff2', 'fonts/alegreya-latin-ext-wght-normal.woff2']);
  assert.match(html, /rel="preload" href="fonts\/alegreya-latin-wght-normal\.woff2"/);
  assert.ok(!/barlow/i.test(css + html), 'Barlow is gone from the page');
  assert.ok(!/fonts\.googleapis|file:\/\//.test(css + html));
});

test('no all-caps labels and no monospace', () => {
  assert.ok(!/text-transform:\s*uppercase/i.test(css));
  assert.ok(!/monospace/i.test(css));
});

test('the theme is applied by an inline script before the stylesheet, from "lc-theme"', () => {
  const script = html.indexOf('lc-theme'), sheet = html.indexOf('rel="stylesheet"');
  assert.ok(script > 0 && sheet > 0 && script < sheet);
  for (const v of ['auto', 'light', 'dark']) assert.match(html, new RegExp(`type="radio" name="theme"[^>]*value="${v}"`));
});

test('controls are at least 44 px tall', () => {
  for (const sel of ['.theme label', '.btn', '.sugg li', '.retry']) {
    const rule = css.slice(css.indexOf(`${sel} {`), css.indexOf('}', css.indexOf(`${sel} {`)));
    const h = Number(rule.match(/(?:min-)?height:\s*(\d+)px/)?.[1]);
    assert.ok(h >= 44, `${sel} is ${h}px`);
  }
});

// The work address guard is in tests/privacy.test.js (strings read from the gitignored work.local.txt).
test('the page shows no middle-dot strings', () => {
  assert.ok(!html.includes('·'));
});

test('the page is the address field and the results, nothing else', () => {
  assert.doesNotMatch(html, /How the times are measured|class="intro"|<h2>Sources|class="hint"/);
  const body = html.slice(html.indexOf('<body>')).replace(/<script[\s\S]*?<\/script>/g, '')
    .replace(/<[^>]+>/g, ' ').replace(/&copy;/g, '©').replace(/\s+/g, ' ').trim();
  assert.ok(body.split(' ').length <= 16, `${body.split(' ').length} words: ${body}`);
});

test('the address field is a combobox with a list of suggestions', () => {
  assert.match(html, /<input id="address"[^>]*role="combobox"/);
  assert.match(html, /<input id="address"[^>]*aria-controls="suggest"/);
  assert.match(html, /<ul id="suggest" role="listbox"/);
});
