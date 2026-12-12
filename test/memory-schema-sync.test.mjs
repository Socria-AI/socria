// The Socria Memory migration (supabase/memory.sql) and the full schema (supabase/schema.sql) must not drift: an
// existing database takes memory.sql on its own, a new one takes schema.sql, and both must end up the same. And the
// columns the code reads and writes (lib/memory/classify.ts META_COLUMNS) must be the columns the migration adds —
// a column the code writes that the migration never added is a write that fails in production and nowhere else.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');

let pass = 0,
  fail = 0;
const ok = (n, c, x = '') => (c ? (pass++, console.log('  ok   ' + n)) : (fail++, console.log('  FAIL ' + n + '  ' + x)));

const memory = read('supabase/memory.sql').trim();
const schema = read('supabase/schema.sql');
const rls = read('supabase/rls.sql');
const classify = read('lib/memory/classify.ts');

ok('supabase/memory.sql appears in supabase/schema.sql verbatim', schema.includes(memory), 'copy memory.sql into schema.sql (the Socria Memory section) unchanged');

const block = /export const META_COLUMNS = \[([\s\S]*?)\] as const;/.exec(classify);
const columns = block ? [...block[1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]) : [];
ok('the memory columns the code uses are readable from lib/memory/classify.ts', columns.length >= 10, String(columns.length));
for (const c of columns) {
  ok(`mind_nodes.${c} is added by the migration`, new RegExp(`alter table mind_nodes add column if not exists ${c}\\b`).test(memory));
}

const tables = [...memory.matchAll(/create table if not exists ([a-z_]+)/g)].map((m) => m[1]);
ok('the migration creates the memory tables', ['memory_versions', 'memory_audit', 'memory_embeddings', 'memory_links'].every((t) => tables.includes(t)), tables.join(', '));
for (const t of tables) {
  ok(`${t} has row-level security enabled (supabase/rls.sql)`, new RegExp(`alter table (?:if exists )?(?:public\\.)?${t}\\s+enable row level security`, 'i').test(rls));
}

// every table the memory store reads or writes exists in the schema
const store = ['lib/memory/store.ts', 'lib/memory/embed.ts', 'lib/memory/service.ts', 'lib/memory/settings.ts', 'lib/mind/store.ts'].map(read).join('\n');
const used = [...new Set([...store.matchAll(/\.from\('([a-z_]+)'\)/g)].map((m) => m[1]))];
for (const t of used) ok(`${t}, used by the memory store, is created by schema.sql`, new RegExp(`create table if not exists ${t}\\b`).test(schema));

console.log(`\nmemory-schema-sync: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
