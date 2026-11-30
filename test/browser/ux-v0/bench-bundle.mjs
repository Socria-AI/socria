// test/browser/ux-v0/bench-bundle.mjs — bundle a module under test for a benchmark, beside the benchmark's own output.
//
// The same build as test/helpers/build.mjs (the server-only and Next shims, React external), but written to
// test/.bench/bundles/ rather than test/.tmp: the suite's builder clears test/.tmp on every full run, and a benchmark
// rebuilding a bundle there while the suite reads it could hand a suite half a file.

import { build } from 'esbuild';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from './env.mjs';

const helpers = join(ROOT, 'test', 'helpers');

/** Bundle `entry` (relative to the repository) and import it. */
// (always inside the repository, whatever IBENCH_DIR says: a bundle resolves its external packages from where it sits)
export async function bundled(entry, dir = join(ROOT, 'test', '.bench', 'bundles')) {
  mkdirSync(dir, { recursive: true });
  const out = join(dir, `${entry.split('/').pop().replace(/\.tsx?$/, '')}.mjs`);
  await build({
    entryPoints: [join(ROOT, entry)],
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile: out,
    jsx: 'automatic',
    loader: { '.css': 'empty' },
    alias: {
      'server-only': join(helpers, 'server-only-shim.mjs'),
      'next/link': join(helpers, 'next-link-shim.mjs'),
      'next/image': join(helpers, 'next-image-shim.mjs'),
      'next/dynamic': join(helpers, 'next-dynamic-shim.mjs'),
    },
    external: ['undici', 'openai', 'unpdf', 'react', 'react/jsx-runtime', 'react-dom', 'jsdom', 'playwright'],
    logLevel: 'error',
  });
  return import(`${pathToFileURL(out).href}?t=${Date.now()}`);
}
