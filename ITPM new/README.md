# SwiftTranslator Playwright Test Suite (Assignment 1)

This repository contains an automated UI test suite written with **Playwright Test** for the web application **SwiftTranslator (Singlish → Sinhala)**.

## Student details

> Replace these placeholders with your details.

- **Name:** __________________________
- **Registration No:** _______________
- **Group / Batch:** _________________

## System Under Test (SUT)

- Website: https://www.swifttranslator.com/
- Feature under test: **Singlish → Sinhala** translation

## Tech stack

- Node.js (LTS recommended)
- Playwright Test (`@playwright/test`)

## Project structure

```
ITPM new/
  tests/
    example.spec.js      # Runs test cases (positive + negative) from tests/test-data.js
    translator.spec.js   # Additional translator-focused tests (if present)
    test-data.js         # Test case data (IDs, inputs, expected outputs)
  playwright.config.js
  package.json
```

## Setup

### 1) Install dependencies

From the project root (the folder that contains `package.json`):

```bash
npm install
```

### 2) Install Playwright browsers

```bash
npx playwright install
```

> If you are on Windows and PowerShell blocks scripts, open PowerShell as Administrator and run:
>
> `Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser`

## Run the tests

### Run all tests (headless)

```bash
npx playwright test
```

or

```bash
npm test
```

### Run tests in a visible browser (headed)

```bash
npx playwright test --headed
```

### Run only Chromium

```bash
npx playwright test --project=chromium
```

### Run a single test file

```bash
npx playwright test tests/example.spec.js
```

### Run a single test by name (grep)

```bash
npx playwright test -g "Pos_Fun_0001"
```

## Test reports

After running tests, open the HTML report:

```bash
npx playwright show-report
```

Playwright also creates the `test-results/` folder with screenshots/traces when failures occur.

## Notes about assertions & website content

The SwiftTranslator site shows a lot of UI text (keyboard/touchpad labels, menus, etc.).  
To avoid false failures, the tests attempt to extract the output translation area and compare that value rather than comparing the entire page text.

If the website UI changes (IDs/classes/layout), you may need to update selectors inside the spec files.

## Updating test cases

Test cases are stored in:

- `tests/test-data.js`

Each test case has:

- `id` – e.g. `Pos_Fun_0001`
- `input` – the Singlish input you type
- `expected` – the Sinhala output you expect (or a rule for negatives)

Example format:

```js
export const testCases = [
  { id: "Pos_Fun_0001", input: "aayuboovan!", expected: "ආයුබෝවන්!" },
];
```

## How to submit (Assignment requirement)

- Submit the full Playwright project as a **ZIP** (including the updated README).
- Keep your Git repository link in a separate text file if your lecturer requires it.

---

If you need help updating selectors for a new SwiftTranslator UI, run a test in headed mode and use **Inspect** (Playwright Trace Viewer) to confirm the correct input/output fields.
