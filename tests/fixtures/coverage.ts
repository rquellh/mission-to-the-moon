import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import type { Page } from '@playwright/test';

/** Set by `npm run coverage`: the folder that collects what each browser test ran. */
const folder = process.env.COVERAGE_RAW;

/** The site's own files, as the dev server serves them. */
const SITE_FILE = /^https?:\/\/[^/]+\/(src\/[^?]+\.ts)(?:\?|$)/;

/**
 * Start noting which code the page runs, when `npm run coverage` asks for it.
 * Returns what to call when the test is over; tools/coverage.mjs reads the
 * files that writes.
 */
export async function watchCoverage(page: Page): Promise<() => Promise<void>> {
  if (!folder) return async () => {};
  await page.coverage.startJSCoverage({ resetOnNavigation: false });

  return async () => {
    const entries = await page.coverage.stopJSCoverage();
    mkdirSync(folder, { recursive: true });
    const result = entries.flatMap(({ url, source, functions }) => {
      const file = SITE_FILE.exec(url)?.[1];
      if (!file || !source) return [];
      // Every test loads the same files, so each is kept once.
      const code = `${file.replaceAll('/', '~')}~${source.length}.js`;
      if (!existsSync(`${folder}/${code}`)) writeFileSync(`${folder}/${code}`, source);
      return [{ scriptId: '0', url: `${file}|${code}`, functions }];
    });
    writeFileSync(`${folder}/${crypto.randomUUID()}.json`, JSON.stringify({ result }));
  };
}
