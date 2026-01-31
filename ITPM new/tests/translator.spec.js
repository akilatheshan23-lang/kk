import { test, expect } from '@playwright/test';
import { testCases } from './test-data.js';

/**
 * SwiftTranslator (Singlish -> Sinhala)
 * - Output updates automatically in real-time (no Convert button).
 * - We run all cases from test-data.js
 * - expect.soft() keeps executing remaining tests even if some fail (good for negative scenarios).
 */

const BASE_URL = 'https://www.swifttranslator.com/';

async function getInputAndOutputLocators(page) {
  // Try to find Singlish input by accessible name/label/placeholder
  const inputCandidates = [
    page.getByRole('textbox', { name: /singlish/i }),
    page.locator('textarea[placeholder*="Singlish" i]'),
    page.locator('input[placeholder*="Singlish" i]'),
    page.locator('textarea').first(),
    page.locator('input[type="text"]').first(),
  ];

  // Try to find Sinhala output by accessible name/label/placeholder or readonly textbox
  const outputCandidates = [
    page.getByRole('textbox', { name: /sinhala/i }),
    page.locator('textarea[placeholder*="Sinhala" i]'),
    page.locator('input[placeholder*="Sinhala" i]'),
    page.locator('textarea[readonly], textarea:disabled'),
    page.locator('textarea').nth(1), // fallback: second textarea
  ];

  const input = await firstVisibleLocator(inputCandidates);
  const output = await firstVisibleLocator(outputCandidates);

  return { input, output };
}

async function firstVisibleLocator(locators) {
  for (const loc of locators) {
    try {
      if (await loc.count()) {
        const first = loc.first();
        if (await first.isVisible({ timeout: 1500 }).catch(() => false)) return first;
      }
    } catch {
      // ignore and continue
    }
  }
  // If nothing found, throw a useful error
  throw new Error(
    'Could not find input/output fields. Open swifttranslator.com in browser, Inspect elements, and update selectors.'
  );
}

async function readText(locator) {
  // Works for textarea/input and also some contenteditable fields
  const tag = await locator.evaluate((el) => el.tagName.toLowerCase()).catch(() => '');
  if (tag === 'textarea' || tag === 'input') {
    return await locator.inputValue();
  }
  return (await locator.textContent()) ?? '';
}

async function waitForOutputChange(outputLocator, previousValue) {
  // Wait until output differs from previous (real-time conversion)
  await expect
    .poll(async () => await readText(outputLocator), {
      timeout: 8000,
      message: 'Output did not update in time (real-time conversion expected)',
    })
    .not.toBe(previousValue);
}

test.describe('SwiftTranslator - Singlish to Sinhala', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
  });

  for (const tc of testCases) {
    test(`${tc.id} - ${tc.name}`, async ({ page }) => {
      const { input, output } = await getInputAndOutputLocators(page);

      // Capture current output before typing
      const before = await readText(output);

      // Clear and type
      await input.click();
      await input.fill('');
      await input.fill(tc.input);

      // Wait for output to update (real-time behavior)
      await waitForOutputChange(output, before);

      const actual = (await readText(output)).trim();
      const expected = (tc.expected ?? '').trim();

      // If this is a UI-only scenario, allow custom check
      if (tc.type === 'UI') {
        // Example: real-time update just needs non-empty Sinhala output
        await expect.soft(actual.length, 'UI: output should not be empty').toBeGreaterThan(0);
        return;
      }

      // Functional checks:
      // - Positive: should match expected Sinhala
      // - Negative: expected is "correct" Sinhala, tool often won't match => will fail (that’s OK; report shows failures)
      await expect.soft(actual, `Mismatch for ${tc.id}`).toBe(expected);
    });
  }
});
