import cloudflare from '@cloudflare/oxlint-config';
import { defineConfig } from 'oxlint';

// Size limits: the most lines in a file, the most lines in a function, the most
// paths through a function (its complexity), the most parameters, and the
// deepest nesting. New code stays inside them.
const limits = { lines: 1000, functionLines: 150, complexity: 30, params: 6, depth: 5 };
type Size = typeof limits;

// The files that were past a limit when the limits were added (2026-11-28),
// each held at the size it was then. A number here goes down when its file is
// split up, and its line comes out once the file is inside the limit. It does
// not go up: new code goes in a new file or a new function.
const oversized = {
  '.claude/skills/animation-review/scripts/cast.mjs': {
    lines: 1331,
    functionLines: 415,
    complexity: 49,
  },
  '.claude/skills/animation-review/scripts/pace.mjs': { functionLines: 421, complexity: 43 },
  '.claude/skills/mission-authoring/scripts/audit.mjs': {
    lines: 1038,
    functionLines: 254,
    complexity: 39,
    params: 9,
  },
  'src/app/tour.test.ts': { lines: 2145, params: 7 },
  'src/content/missions/apollo-9/flight.ts': { params: 8 },
  'src/extras/docking/index.ts': { functionLines: 455 },
  'src/extras/docking/scene.ts': { functionLines: 171 },
  'src/extras/landing-sites/index.ts': { functionLines: 401 },
  'src/extras/landing/index.ts': { lines: 1091, functionLines: 504 },
  'src/extras/landing/scene.ts': { lines: 1107, functionLines: 433 },
  'src/extras/orbit/index.ts': { lines: 1595, functionLines: 388 },
  'src/extras/orbit/scene.ts': { lines: 1438, functionLines: 556 },
  'src/extras/patches/index.ts': { functionLines: 210 },
  'src/extras/rockets/index.ts': { functionLines: 388 },
  'src/scene/dev/gallery.ts': { functionLines: 181 },
  'src/scene/framing.ts': { params: 7 },
  'src/scene/kit.ts': { functionLines: 175, params: 8 },
  'src/scene/path-lines.ts': { functionLines: 315, complexity: 54, params: 7 },
  'src/scene/spacewalk.ts': { complexity: 59 },
  'src/scene/stage.ts': { lines: 6581, functionLines: 435, complexity: 88, params: 7 },
  'src/scene/vehicles.ts': { lines: 3946, functionLines: 180, complexity: 50, params: 8 },
  'src/sim/build-orbits.ts': { complexity: 32 },
  'src/sim/build.ts': { lines: 2180, functionLines: 1921, complexity: 42, params: 9 },
  'src/sim/segments.ts': { params: 11 },
  'src/ui/audio-player.ts': { functionLines: 181 },
  'src/ui/ending.ts': { functionLines: 299 },
  'src/ui/extra-sheet.ts': { functionLines: 180 },
  'src/ui/hub.ts': { functionLines: 237 },
  'src/ui/interface.ts': { functionLines: 406 },
  'src/ui/timeline.ts': { functionLines: 297 },
  'src/ui/up-next.ts': { functionLines: 172 },
} satisfies Record<string, Partial<Size>>;

const sizeRuleNames: Record<keyof Size, string> = {
  lines: 'max-lines',
  functionLines: 'max-lines-per-function',
  complexity: 'complexity',
  params: 'max-params',
  depth: 'max-depth',
};

/** One size rule's setting: an error past `max`. */
function atMost(max: number): ['error', { max: number }] {
  return ['error', { max }];
}

/** The lint rules that hold a file to the given sizes; a size left out keeps its limit. */
function sizeRules(size: Partial<Size>) {
  return Object.fromEntries(
    Object.entries(size).map(([name, max]) => [sizeRuleNames[name as keyof Size], atMost(max)]),
  );
}

// The rules come from Cloudflare's preset, and every rule it turns on is an
// error. The rules listed here are off because the code does not pass them yet.
// The number beside each is how many places it flagged when it was last
// counted. To turn one on, delete its line and fix what it finds.
export default defineConfig({
  extends: [cloudflare],
  // oxlint reads these two from this file only, so they are passed along by hand.
  env: cloudflare.env,
  ignorePatterns: cloudflare.ignorePatterns,
  overrides: [
    // A mission's story and flight plan are as long as the flight was eventful.
    { files: ['src/content/missions/**'], rules: sizeRules({ lines: 2000 }) },
    // In a test file one `describe` holds every test, so it is one long function.
    { files: ['**/*.test.ts', 'tests/**'], rules: { 'max-lines-per-function': 'off' } },
    ...Object.entries(oversized).map(([file, size]) => ({
      files: [file],
      rules: sizeRules(size),
    })),
  ],
  rules: {
    ...sizeRules(limits),
    // Two files that import each other, directly or through others.
    'import/no-cycle': 'error',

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
