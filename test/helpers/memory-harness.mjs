// The Socria Memory routes and modules bundled for a test, the way Next.js runs them: in one server process, against
// the in-memory database (test/helpers/fake-supabase.mjs) and the fake Clerk session (test/helpers/fake-clerk.mjs).
//
// One bundle per test, so state a route keeps in its module (the context cache) is shared by every route in it, as it
// is in production. Used by test/memory-service-e2e.test.mjs and test/memory-benchmark.test.mjs.

import { build } from 'esbuild';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve as res } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const FAKE_DB = join(here, 'fake-supabase.mjs');
const FAKE_CLERK = join(here, 'fake-clerk.mjs');
const FAKE_STRIPE = join(here, 'fake-stripe.mjs');

const swap = {
  name: 'swap',
  setup(b) {
    b.onResolve({ filter: /(^|\/)supabase$/ }, (a) => {
      const p = a.path.startsWith('@/') ? join(root, a.path.slice(2)) : res(a.resolveDir, a.path);
      if (p === join(root, 'lib', 'supabase')) return { path: pathToFileURL(FAKE_DB).href, external: true };
      return undefined;
    });
    b.onResolve({ filter: /^@clerk\/nextjs\/server$/ }, () => ({ path: pathToFileURL(FAKE_CLERK).href, external: true }));
    b.onResolve({ filter: /^stripe$/ }, () => ({ path: pathToFileURL(FAKE_STRIPE).href, external: true }));
    b.onResolve({ filter: /^server-only$/ }, () => ({ path: join(here, 'server-only-shim.mjs') }));
    b.onResolve({ filter: /^next\/(server|headers)$/ }, (a) => ({ path: `${a.path}.js`, external: true }));
  },
};

/**
 * Bundle `entries` ({ name: 'repo/relative/path.ts' }) into test/.tmp/<dir>/memory.mjs and load it.
 * Returns the modules, the fake database, and helpers to act as someone and call a route handler.
 */
export async function memoryHarness(dir, entries) {
  const out = join(here, '..', '.tmp', dir);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  writeFileSync(
    join(out, 'entry.ts'),
    Object.entries(entries)
      .map(([n, f]) => `export * as ${n} from ${JSON.stringify(join(root, f))};`)
      .join('\n')
  );
  await build({
    entryPoints: [join(out, 'entry.ts')],
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile: join(out, 'memory.mjs'),
    tsconfig: join(root, 'tsconfig.json'),
    plugins: [swap],
    packages: 'external',
    logLevel: 'error',
  });

  // the store logs every failure a test provokes on purpose; keep the output to the test's own lines
  const quiet = (orig) => (...a) => {
    const first = typeof a[0] === 'string' ? a[0] : '';
    if (first.startsWith('[') || first.startsWith('account delete')) return;
    orig(...a);
  };
  console.error = quiet(console.error.bind(console));
  console.warn = quiet(console.warn.bind(console));
  process.env.RATE_LIMIT_DISABLED = '1';

  const { db } = await import(pathToFileURL(FAKE_DB).href);
  const { NextRequest } = await import('next/server.js');
  const M = await import(pathToFileURL(join(out, 'memory.mjs')).href);

  /** Act as this person, in this organisation with this role (or none), as Clerk's session would say. */
  const as = (uid, orgId = null, orgRole = null) => {
    globalThis.__uid = uid;
    globalThis.__orgId = orgId;
    globalThis.__orgRole = orgRole;
  };
  const request = (method, path, body, headers = {}) =>
    new NextRequest(new URL(path, 'http://localhost'), {
      method,
      headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers },
      ...(body !== undefined ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
    });
  /** Call a route handler as Next.js would; the response's status, parsed JSON (or null), text and headers. */
  async function call(handler, method, path, body, params, headers) {
    const r = await handler(request(method, path, body, headers), params ? { params } : undefined);
    const text = await r.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {}
    return { status: r.status, json, text, headers: r.headers };
  }
  return { M, db, as, call };
}
