import cloudflare from '@cloudflare/oxlint-config';
import { defineConfig } from 'oxlint';

// The rules come from Cloudflare's preset, and every rule it turns on is an
// error. The rules listed here are off because the code does not pass them yet.
// The number beside each is how many places it flagged when it was last
// counted. To turn one on, delete its line and fix what it finds.
export default defineConfig({
  extends: [cloudflare],
  // oxlint reads these two from this file only, so they are passed along by hand.
  env: cloudflare.env,
  ignorePatterns: cloudflare.ignorePatterns,
  rules: {
    // How the code is laid out. `oxlint --fix` can make most of these changes.
    curly: 'off', // 1,027: braces around every `if` body
    'typescript/array-type': 'off', // 632: `Array<T>` in place of `T[]`
    'import/consistent-type-specifier-style': 'off', // 151: `import type { A }` in place of `import { type A }`
    'unicorn/numeric-separators-style': 'off', // 142: `384_400` in place of `384400`
    'typescript/consistent-type-imports': 'off', // 8

    // How this project is built. Each of these asks for a different design.
    'typescript/no-non-null-assertion': 'off', // 302: `list[i]!`, which noUncheckedIndexedAccess asks for
    'typescript/no-unsafe-type-assertion': 'off', // 163
    'unicorn/consistent-function-scoping': 'off', // 62
    'typescript/unbound-method': 'off', // 35
    'no-console': 'off', // 34
    '@nkzw/no-instanceof': 'off', // 26
    // There is no React here; a function named `use...` is an ordinary function.
    'react/rules-of-hooks': 'off', // 1
    // `await main()` in src/main.ts would hang the site as it starts: the scene's
    // files import the entry file, which would then be waiting on them.
    'unicorn/prefer-top-level-await': 'off', // 6
    // Apollo 9's flight-path angle at one engine cutoff was 0.434 degrees. The
    // rule takes that measured value for the constant log10(e).
    'oxc/approx-constant': 'off', // 1

    // Small, and worth turning on one at a time.
    'typescript/no-unnecessary-type-assertion': 'off', // 32
    'unicorn/prefer-at': 'off', // 30
    'unicorn/prefer-single-call': 'off', // 17
  },
});
