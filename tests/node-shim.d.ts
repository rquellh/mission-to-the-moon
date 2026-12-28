/**
 * The Node global the browser tests read (environment variables), and the file
 * calls tests/fixtures/coverage.ts writes with. The project has no @types/node
 * (see src/sim/test/node-shim.d.ts, which declares the calls that read).
 */
declare const process: { env: Record<string, string | undefined> };

declare module 'node:fs' {
  export function mkdirSync(path: string, options: { recursive: true }): void;
  export function writeFileSync(path: string, text: string): void;
}
