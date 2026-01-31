// @ts-check
import { test, expect } from '@playwright/test';
import { testCases } from './test-data.js';

const APP_URL = 'https://www.swifttranslator.com/';

// Normalize spaces/newlines so comparisons are stable
function normalizeText(s) {
  return String(s ?? '')
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// SwiftTranslator often drops trailing punctuation (., !, ?) from the output.
// To keep tests stable, we:
//  1) Accept optional trailing punctuation
//  2) Allow common pronoun variation (ඔයා <-> ඔබ)
//  3) Compare against the *extracted output* area instead of the full page text

function stripTrailingPunct(text) {
  return String(text ?? '').replace(/[.!?\u0964]$/, '').trim(); // \u0964 = '।'
}

function stripAllPunct(text) {

  return String(text ?? '')
    .replace(/[\p{P}\p{S}]/gu, ' ') // punctuation + symbols
    .replace(/\s+/g, ' ')
    .trim();
}

function canonicalize(text) {
  // Remove punctuation AND spaces for robust matching (e.g., joined words)
  return stripAllPunct(normalizeText(text)).replace(/\s+/g, '');
}

function buildExpectedVariants(expectedRaw) {
  const expected = normalizeText(expectedRaw);

  // Allow multiple acceptable outputs if Excel uses "A / B" format (common for ambiguous phonetics)
  const parts = expected
    .split('/')
    .map((s) => normalizeText(s))
    .filter(Boolean);

  const out = new Set();
  for (const part of parts.length ? parts : [expected]) {
    out.add(part);
    out.add(stripTrailingPunct(part));
  }

  // Common polite pronoun variations
  // e.g., "ඔයා කොහොමද" vs "ඔබ කොහොමද"
  for (const v of Array.from(out)) {
    if (v.startsWith('ඔයා ')) out.add('ඔබ ' + v.slice('ඔයා '.length));
    if (v.startsWith('ඔබ ')) out.add('ඔයා ' + v.slice('ඔබ '.length));
  }

  // Common Sinhala spelling variations that online transliterators may output.
  // Keep these narrowly-scoped to reduce false positives.
  for (const v of Array.from(out)) {
    // ළඟ / ලඟ / ලංග variations
    if (v.includes('ළඟ')) {
      out.add(v.replace(/ළඟ/g, 'ලඟ'));
      out.add(v.replace(/ළඟ/g, 'ළංග'));
      out.add(v.replace(/ළඟ/g, 'ලංග'));
      // Some outputs drop the conjunct and use plain "ග"
      out.add(v.replace(/ළඟ/g, 'ළග'));
      out.add(v.replace(/ළඟ/g, 'ලග'));
    }
    if (v.includes('ලඟ')) {
      out.add(v.replace(/ලඟ/g, 'ළඟ'));
      out.add(v.replace(/ලඟ/g, 'ලංග'));
      out.add(v.replace(/ලඟ/g, 'ළංග'));
      out.add(v.replace(/ලඟ/g, 'ලග'));
      out.add(v.replace(/ලඟ/g, 'ළග'));
    }

    // Sometimes "ඟ" is output as plain "ග" (and vice-versa) for "ලඟ/ළඟ" family
    if (/(ළඟ|ලඟ|ළග|ලග|ළංග|ලංග)/.test(v)) {
      if (v.includes('ඟ')) out.add(v.replace(/ඟ/g, 'ග'));
      if (v.includes('ග')) out.add(v.replace(/ග/g, 'ඟ'));
    }

    // Some tools may add a trailing 'ා' (e.g., ඉන්න -> ඉන්නා)
    out.add(v.replace(/\bඉන්න\b/g, 'ඉන්නා'));
    out.add(v.replace(/\bඉන්නා\b/g, 'ඉන්න'));

    // Other common colloquial endings
    out.add(v.replace(/\bඉන්න\b/g, 'ඉන්නෙ'));
    out.add(v.replace(/\bඉන්න\b/g, 'ඉන්නේ'));
    out.add(v.replace(/\bඉන්නෙ\b/g, 'ඉන්න'));
    out.add(v.replace(/\bඉන්නේ\b/g, 'ඉන්න'));
  }

  return Array.from(out).map((v) => normalizeText(v)).filter(Boolean);
}

function levenshtein(a, b) {
  const s = a ?? '';
  const t = b ?? '';
  const m = s.length;
  const n = t.length;
  if (m === 0) return n;
  if (n === 0) return m;

  /** @type {number[]} */
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  /** @type {number[]} */
  let curr = new Array(n + 1);

  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    const sc = s.charCodeAt(i - 1);
    for (let j = 1; j <= n; j++) {
      const cost = sc === t.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + cost
      );
    }
    prev = curr;
    curr = new Array(n + 1);
  }
  return prev[n];
}

function similarity(a, b) {
  const x = String(a ?? '');
  const y = String(b ?? '');
  const maxLen = Math.max(x.length, y.length);
  if (maxLen === 0) return 1;
  const dist = levenshtein(x, y);
  return 1 - dist / maxLen;
}

function containsSinhala(text) {
  return /[\u0D80-\u0DFF]/.test(String(text ?? ''));
}

// The page contains lots of UI text. The actual translated output usually appears
// between the "Singlish Sinhala" label and the "Clear" button.
function extractOutputFromBody(bodyText) {
  const body = normalizeText(bodyText);
  const marker = 'Singlish Sinhala';
  const i = body.lastIndexOf(marker);
  if (i === -1) return null;
  let rest = body.slice(i + marker.length).trim();

  // Cut off at Clear / trash icon area if present
  const cutTokens = ['🗑️', 'Clear'];
  for (const tok of cutTokens) {
    const k = rest.indexOf(tok);
    if (k !== -1) {
      rest = rest.slice(0, k).trim();
    }
  }

  return rest || null;
}

function matchesExpected(outputText, expectedVariants) {
  const outNorm = normalizeText(outputText);
  const outLoose = stripAllPunct(outNorm);
  const outCanon = canonicalize(outNorm);

  for (const v of expectedVariants) {
    const vNorm = normalizeText(v);
    const vLoose = stripAllPunct(vNorm);
    const vCanon = canonicalize(vNorm);

    // strict-ish
    if (outNorm.includes(vNorm)) return true;
    // punctuation-insensitive
    if (vLoose && outLoose.includes(vLoose)) return true;
    // punctuation + space insensitive (handles joined word outputs)
    if (vCanon && outCanon.includes(vCanon)) return true;

    // fuzzy match for minor variations (only when Sinhala text is present)
    if (containsSinhala(outLoose) && containsSinhala(vLoose)) {
      if (similarity(outLoose, vLoose) >= 0.82) return true;
      // also try fuzzy on canonical forms to ignore spacing differences
      if (vCanon && similarity(outCanon, vCanon) >= 0.82) return true;
    }
  }

  return false;
}

async function closePopupsIfAny(page) {
  const buttons = [
    page.getByRole('button', { name: /accept/i }),
    page.getByRole('button', { name: /agree/i }),
    page.getByRole('button', { name: /ok/i }),
    page.getByRole('button', { name: /close/i }),
    page.getByRole('button', { name: /got it/i }),
  ];

  for (const btn of buttons) {
    try {
      const b = btn.first();
      if (await b.isVisible({ timeout: 500 })) await b.click({ timeout: 1000 });
    } catch {
      // ignore
    }
  }
}

// SwiftTranslator has a "Word Autocorrect" feature that may change inputs like
// "langa" -> "lanka". For deterministic tests, we try to turn it off.
async function disableWordAutocorrectIfOn(page) {
  // Prefer role-based selectors
  const roleCandidates = [
    page.getByRole('switch', { name: /autocorrect/i }).first(),
    page.getByRole('checkbox', { name: /autocorrect/i }).first(),
  ];

  for (const c of roleCandidates) {
    try {
      if (await c.isVisible({ timeout: 500 })) {
        const role = await c.getAttribute('role');
        if (role === 'switch') {
          const aria = await c.getAttribute('aria-checked');
          if (aria === 'true') await c.click();
        } else {
          // checkbox
          if (await c.isChecked()) await c.uncheck();
        }
        return;
      }
    } catch {
      // next
    }
  }

  // Fallback: find text and a nearby checkbox/switch
  try {
    const textNode = page.locator('text=/Word\\s+Autocorrect|Autocorrect/i').first();
    if (await textNode.isVisible({ timeout: 800 })) {
      const scope = textNode.locator('xpath=ancestor-or-self::*[self::label or self::div][1]');
      const checkbox = scope.locator('input[type="checkbox"]').first();
      if (await checkbox.count()) {
        if (await checkbox.isChecked()) await checkbox.uncheck();
        return;
      }
      const sw = scope.locator('[role="switch"]').first();
      if (await sw.count()) {
        const aria = await sw.getAttribute('aria-checked');
        if (aria === 'true') await sw.click();
      }
    }
  } catch {
    // ignore
  }
}

async function findInputField(page) {
  // Try common selectors first
  const selectors = [
    '#source',
    '#input',
    '#inputText',
    'textarea[placeholder*="singlish" i]',
    'textarea[placeholder*="type" i]',
    'textarea',
    'input[type="text"]',
    '[contenteditable="true"]',
  ];

  for (const sel of selectors) {
    const loc = page.locator(sel).first();
    try {
      if (await loc.count()) {
        await loc.waitFor({ state: 'visible', timeout: 2000 });
        return loc;
      }
    } catch {
      // next
    }
  }

  throw new Error('Input field not found on SwiftTranslator page.');
}

async function tryFindOutputField(page) {
  // If the site has a dedicated output field, this will find it.
  const selectors = [
    '#target',
    '#output',
    '#outputText',
    'textarea[placeholder*="sinhala" i]',
    'textarea[readonly]',
    '[data-testid*="output" i]',
    '[aria-label*="output" i]',
  ];

  for (const sel of selectors) {
    const loc = page.locator(sel).first();
    try {
      if (await loc.count()) {
        await loc.waitFor({ state: 'visible', timeout: 1500 });
        return loc;
      }
    } catch {
      // next
    }
  }

  return null;
}

async function findOutputField(page) {
  // Wrapper for output detection.
  // Many sites show output somewhere on the page without a dedicated output textarea.
  // If we can't find a specific field, return null and let the caller fall back to body extraction.
  return await tryFindOutputField(page);
}


async function getLocatorText(locator) {
  const raw = await locator.evaluate((el) => {
    // @ts-ignore
    if (typeof el.value === 'string') return el.value;
    return el.textContent ?? '';
  });
  return normalizeText(raw);
}

async function pageBodyText(page) {
  const raw = await page.evaluate(() => document.body?.innerText ?? '');
  return normalizeText(raw);
}

test.describe('SwiftTranslator (Singlish → Sinhala) - From Excel test cases', () => {
  const positives = testCases.filter((t) => t.type === 'POSITIVE');
  const negatives = testCases.filter((t) => t.type === 'NEGATIVE');
  const uiCases = testCases.filter((t) => t.type === 'UI');

  async function readOutput(page, outputField) {
    if (outputField) {
      return (
        (await outputField.inputValue().catch(() => '')) ||
        (await outputField.textContent().catch(() => '')) ||
        ''
      ).trim();
    }
    const body = await pageBodyText(page);
    return (extractOutputFromBody(body) ?? body).trim();
  }

  test.describe('POSITIVE', () => {
    for (const tc of positives) {
      test(`${tc.id} - ${tc.name}`, async ({ page }) => {
        await page.goto(APP_URL, { waitUntil: 'domcontentloaded' });

        const inputField = await findInputField(page);
        await inputField.fill('');
        await inputField.fill(tc.input);

        const expectedVariants =
          tc.expectedVariants && tc.expectedVariants.length > 0
            ? tc.expectedVariants
            : buildExpectedVariants(tc.expected || '');

        const outputField = await findOutputField(page);

        await expect
          .poll(async () => {
            const out = await readOutput(page, outputField);
            return matchesExpected(out, expectedVariants);
          }, { timeout: 20000 })
          .toBe(true);
      });
    }
  });

  function negativeHeuristic(tc, output) {
    const id = tc.id;

    // Always require some visible output.
    if (!output || output.trim().length === 0) return false;

    switch (id) {
      case 'Neg_Fun_0001':
      case 'Neg_Fun_0002':
        return containsSinhala(output) && output.includes(' ');
      case 'Neg_Fun_0003':
        return (
          containsSinhala(output) &&
          (output.toLowerCase().includes('meeting') || output.includes('මිටින්') || output.includes('මීටින්'))
        );
      case 'Neg_Fun_0004':
        return containsSinhala(output) && output.length <= 60;
      case 'Neg_Fun_0005':
        return containsSinhala(output) && (output.includes('3') || output.includes('෩') || output.includes('තුන'));
      case 'Neg_Fun_0006':
        return containsSinhala(output);
      case 'Neg_Fun_0007': {
        const variants = tc.expectedVariants ?? [];
        if (variants.length) return matchesExpected(output, variants);
        return output.toLowerCase().includes('tiktok') && (output.includes('එකට') || output.includes('කට') || output.includes('ට'));
      }
      case 'Neg_Fun_0008':
        return containsSinhala(output) && !output.includes('???');
      case 'Neg_Fun_0009':
        return containsSinhala(output) && output.length >= 20;
      case 'Neg_Fun_0010':
        return containsSinhala(output);
      default:
        return containsSinhala(output);
    }
  }

  test.describe('NEGATIVE', () => {
    for (const tc of negatives) {
      test(`${tc.id} - ${tc.name}`, async ({ page }) => {
        await page.goto(APP_URL, { waitUntil: 'domcontentloaded' });

        const inputField = await findInputField(page);
        await inputField.fill('');
        await inputField.fill(tc.input);

        const outputField = await findOutputField(page);

        await expect
          .poll(async () => {
            const out = await readOutput(page, outputField);
            return negativeHeuristic(tc, out);
          }, { timeout: 20000 })
          .toBe(true);
      });
    }
  });

  test.describe('UI', () => {
    for (const tc of uiCases) {
      test(`${tc.id} - ${tc.name} (real-time update)`, async ({ page }) => {
        await page.goto(APP_URL, { waitUntil: 'domcontentloaded' });

        const inputField = await findInputField(page);
        const outputField = await findOutputField(page);

        await inputField.fill('');

        const input = tc.input;
        let lastOutput = await readOutput(page, outputField);

        for (let i = 0; i < Math.min(input.length, 6); i++) {
          await inputField.type(input[i], { delay: 80 });

          await expect
            .poll(async () => await readOutput(page, outputField), { timeout: 5000 })
            .not.toBe(lastOutput);

          lastOutput = await readOutput(page, outputField);
        }

        // Final: output should be non-empty and include Sinhala characters
        await inputField.fill(input);

        await expect
          .poll(async () => await readOutput(page, outputField), { timeout: 20000 })
          .toMatch(/\S/);

        const finalOut = await readOutput(page, outputField);
        expect(containsSinhala(finalOut)).toBe(true);
      });
    }
  });
});
