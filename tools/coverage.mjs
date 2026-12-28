#!/usr/bin/env node
/**
 * Which lines of src/ does each layer of tests run, does the layer that owns
 * them run them, and does any test run what this branch changed?
 *
 * Usage:
 *   npm run coverage                every layer (about 3 minutes)
 *   npm run coverage -- --quick     without the browser tests, or the parts they own
 *   BASE=some-branch npm run coverage    compare with that, not origin/main
 *
 * Exits with status 1 if a test fails, or if no test runs a changed line.
 * The full list of lines goes to coverage/trophy/report.txt.
 */
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseAstAsync } from 'vite';

process.chdir(resolve(import.meta.dirname, '..'));

const OUT = 'coverage/trophy';
const RAW = `${OUT}/raw`;
const BASE = process.env.BASE ?? 'origin/main';
const QUICK = process.argv.includes('--quick');
const LAYERS = QUICK ? ['flight', 'ui'] : ['flight', 'ui', 'e2e'];

/** Which layer owns each part (.claude/skills/test-planning). The first match counts. */
const OWNERS = [
  ['src/content/copy.ts', 'ui'], // the interface's words
  ['src/content/', 'flight'],
  ['src/sim/', 'flight'],
  ['src/app/', 'flight'],
  ['src/ui/', 'ui'],
  ['src/extras/', 'ui'],
  ['src/scene/', 'e2e'],
  ['src/main.ts', 'e2e'],
];
/** For developers, and not part of the site (gallery.html). */
const NOT_THE_SITE = 'src/scene/dev/';

/** @typedef {Map<string, Map<number, boolean>>} Lines  per file, each line that can run, and whether it ran */

/* ------------------------------------------------------------------ */
/* Run the tests                                                       */
/* ------------------------------------------------------------------ */

/** Run a command to its end, and stop everything if it fails. */
function run(command, args, env = {}) {
  return new Promise((done, fail) => {
    const child = spawn('npx', [command, ...args], {
      stdio: 'inherit',
      env: { ...process.env, ...env },
    });
    child.on('error', fail);
    child.on('close', (code) => {
      if (code === 0) done();
      else fail(new Error(`${command} ${args.join(' ')} failed, so there is no report.`));
    });
  });
}

function runVitest(project) {
  return run('vitest', [
    'run',
    `--project=${project}`,
    '--coverage',
    '--coverage.reporter=lcovonly',
    `--coverage.reportsDirectory=${OUT}/${project}`,
  ]);
}

/* ------------------------------------------------------------------ */
/* Read what they ran                                                  */
/* ------------------------------------------------------------------ */

/** @returns {Lines} */
function readVitest(project) {
  const files = new Map();
  let lines = new Map();
  for (const row of readFileSync(`${OUT}/${project}/lcov.info`, 'utf8').split('\n')) {
    if (row.startsWith('SF:')) {
      lines = new Map();
      files.set(row.slice(3).replaceAll('\\', '/'), lines);
    } else if (row.startsWith('DA:')) {
      const [line, count] = row.slice(3).split(',').map(Number);
      lines.set(line, count > 0);
    }
  }
  return files;
}

/** The converter Vitest itself uses, so that a line means the same in every layer. */
async function loadConverter() {
  const vitestCoverage = createRequire(import.meta.url).resolve('@vitest/coverage-v8');
  const find = createRequire(vitestCoverage).resolve;
  const [converter, merger] = await Promise.all(
    ['ast-v8-to-istanbul', '@bcoe/v8-coverage'].map(
      (name) => import(pathToFileURL(find(name)).href),
    ),
  );
  return { convert: converter.default, merge: merger.mergeProcessCovs };
}

/** What the browser tests ran, from the files tests/fixtures/coverage.ts wrote. */
async function readBrowser() {
  const { convert, merge } = await loadConverter();
  const tests = readdirSync(RAW).filter((name) => name.endsWith('.json'));
  const { result } = merge(tests.map((name) => JSON.parse(readFileSync(`${RAW}/${name}`, 'utf8'))));
  /** @type {Lines} */
  const files = new Map();
  for (const { url, functions } of result) {
    const [file, codeFile] = url.split('|');
    const code = readFileSync(`${RAW}/${codeFile}`, 'utf8');
    const map = /\/\/# sourceMappingURL=data:application\/json;base64,([\w+/=]+)\s*$/.exec(code);
    if (!map) throw new Error(`The dev server sent ${file} without a source map.`);
    const sourceMap = JSON.parse(Buffer.from(map[1], 'base64').toString());
    if (sourceMap.sourcesContent?.[0] !== readFileSync(file, 'utf8')) {
      throw new Error(
        `The browser tests ran another version of ${file}. Was it edited during the run, or is a dev server for another copy of the site open?`,
      );
    }
    const address = pathToFileURL(resolve(file)).href;
    sourceMap.sources = [address];
    const converted = await convert({
      code,
      sourceMap,
      ast: await parseAstAsync(code),
      coverage: { url: address, functions },
    });
    const lines = files.get(file) ?? new Map();
    files.set(file, lines);
    for (const { statementMap, s } of Object.values(converted)) {
      for (const [id, { start }] of Object.entries(statementMap)) {
        lines.set(start.line, lines.get(start.line) || s[id] > 0);
      }
    }
  }
  return files;
}

/* ------------------------------------------------------------------ */
/* What this branch changed                                            */
/* ------------------------------------------------------------------ */

function git(...args) {
  return execFileSync('git', ['-c', 'core.quotePath=false', ...args], { encoding: 'utf8' });
}

/** The lines added or changed in src/ since the branch left BASE, committed or not. */
function changedLines() {
  const from = git('merge-base', BASE, 'HEAD').trim();
  const options = ['-U0', '--no-color', '--no-ext-diff', '--src-prefix=a/', '--dst-prefix=b/'];
  /** @type {Map<string, Set<number>>} */
  const changed = new Map();
  let lines = new Set();
  for (const row of git('diff', ...options, from, '--', 'src').split('\n')) {
    const hunk = /^@@ -\S+ \+(\d+)(?:,(\d+))? @@/.exec(row);
    if (row.startsWith('+++ b/')) {
      lines = new Set();
      changed.set(row.slice(6).trimEnd(), lines);
    } else if (hunk) {
      const count = Number(hunk[2] ?? 1);
      for (let i = 0; i < count; i++) lines.add(Number(hunk[1]) + i);
    }
  }
  // Git's diff leaves out files it has not been told about yet.
  for (const file of git('ls-files', '--others', '--exclude-standard', '--', 'src').split('\n')) {
    if (file.endsWith('.ts')) {
      const count = readFileSync(file, 'utf8').split('\n').length;
      changed.set(file, new Set(Array.from({ length: count }, (_, i) => i + 1)));
    }
  }
  return changed;
}

/* ------------------------------------------------------------------ */
/* The report                                                          */
/* ------------------------------------------------------------------ */

/** "3, 7-9": the lines, with neighbors in the list of lines that can run joined up. */
function ranges(lines, known) {
  const order = [...known].toSorted((a, b) => a - b);
  const place = new Map(order.map((line, i) => [line, i]));
  const groups = [];
  for (const line of lines.toSorted((a, b) => a - b)) {
    const group = groups.at(-1);
    if (group && place.get(line) === place.get(group[1]) + 1) group[1] = line;
    else groups.push([line, line]);
  }
  return groups.map(([from, to]) => (from === to ? `${from}` : `${from}-${to}`)).join(', ');
}

function percent(count, of) {
  // Rounded down, so that 100% means every line.
  return `${of ? Math.floor((100 * count) / of) : 100}%`.padStart(8);
}

function total(list, count) {
  return list.reduce((sum, item) => sum + count(item), 0);
}

/** Every file of the site, with the lines each layer runs. */
function compare(results) {
  const files = [];
  // Vitest lists every file, whether or not a test loads it.
  for (const [file, known] of results[0]) {
    const [part, owner] = OWNERS.find(([start]) => file.startsWith(start)) ?? ['(no owner)', '-'];
    if (file.startsWith(NOT_THE_SITE) || (QUICK && owner === 'e2e')) continue;
    const all = [...known.keys()];
    const ran = results.map((result) => all.filter((line) => result.get(file)?.get(line)));
    const anywhere = new Set(ran.flat());
    files.push({
      file,
      part,
      owner,
      all,
      ran: ran.map((lines) => lines.length),
      owned: ran[LAYERS.indexOf(owner)]?.length ?? 0,
      any: anywhere.size,
      missed: all.filter((line) => !anywhere.has(line)),
    });
  }
  return files;
}

function table(files) {
  const heads = [...LAYERS, 'owner', 'any'].map((name) => name.padStart(8)).join('');
  const rows = [`${'part'.padEnd(21)}${'owner'.padEnd(8)}${'lines'.padStart(6)}${heads}`];
  for (const part of [...OWNERS.map(([start]) => start), '(no owner)']) {
    const list = files.filter((file) => file.part === part);
    if (!list.length) continue;
    const lines = total(list, (file) => file.all.length);
    const counts = [
      ...LAYERS.map((_, i) => total(list, (file) => file.ran[i])),
      total(list, (file) => file.owned),
      total(list, (file) => file.any),
    ];
    rows.push(
      part.padEnd(21) +
        list[0].owner.padEnd(8) +
        String(lines).padStart(6) +
        counts.map((count) => percent(count, lines)).join(''),
    );
  }
  return rows;
}

const changed = changedLines(); // first, so that a wrong BASE stops here and not after the tests
rmSync(OUT, { recursive: true, force: true });
mkdirSync(RAW, { recursive: true });
await Promise.all([runVitest('flight'), runVitest('ui')]);
if (!QUICK) {
  await run('playwright', ['test', '-c', 'tests/playwright.e2e.config.ts', '--reporter=dot'], {
    COVERAGE_RAW: resolve(RAW),
    E2E_TARGET: 'dev', // the built site has no src/ files to count
  });
}

const results = [readVitest('flight'), readVitest('ui'), ...(QUICK ? [] : [await readBrowser()])];
rmSync(RAW, { recursive: true });
const files = compare(results);
const summary = [
  `How much of each part each layer runs${QUICK ? ' (without the browser tests)' : ''}`,
  '',
  ...table(files),
];
const gaps = files.filter(({ missed }) => missed.length);
writeFileSync(
  `${OUT}/report.txt`,
  [
    ...summary,
    '',
    'Lines no test runs',
    '',
    ...gaps
      .toSorted((a, b) => b.missed.length - a.missed.length)
      .map(
        ({ file, owner, all, missed }) =>
          `${file} (${owner}), ${missed.length} of ${all.length}: ${ranges(missed, all)}`,
      ),
    '',
  ].join('\n'),
);
console.log(`\n${summary.join('\n')}\n\nEvery line no test runs: ${OUT}/report.txt`);

const untested = gaps
  .map(({ file, owner, all, missed }) => {
    const lines = missed.filter((line) => changed.get(file)?.has(line));
    return lines.length ? `  ${file}:${ranges(lines, all)} (${owner})` : '';
  })
  .filter(Boolean);
if (untested.length) {
  console.log(`\nChanged since ${BASE}, and no test runs it:\n${untested.join('\n')}`);
  process.exitCode = 1;
} else {
  console.log(`\nNo changed line is left without a test that runs it (since ${BASE}).`);
}
