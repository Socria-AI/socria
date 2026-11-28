// test/browser/ux-v0/socria/company.mjs — Socria as a company in SocriaUX, made only from what is in this repository.
//
// Every statement is one Socria has published, quoted, with the file it is in (MATERIALS.md). Every file is a real
// file of the repository. What the repository does not hold — Stratus, photographs of people, a vector logo,
// testimonials, numbers — is written down as missing. Nothing is added.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const fact = (kind, text, from, i) => ({ id: `f${i}`, kind, text, source: 'imported', from, confirmed: true, at: 1 });

export const FACTS = [
  ['mission', 'Socria exists to build artificial intelligence for one purpose: human enhancement.', 'components/site/Charter.tsx'],
  ['positioning', 'A thinking environment, not an answer machine.', 'components/site/Landing.tsx'],
  ['positioning', 'Socria is a Human-First AI that asks before it answers.', 'lib/seo.ts'],
  ['philosophy', 'Good AI leaves the person using it more capable, never more dependent.', 'components/site/Charter.tsx'],
  ['philosophy', 'The machines work for us. Not the other way around.', 'components/site/Charter.tsx'],
  ['philosophy', 'The thinking stays yours.', '.trailer/build.mjs'],
  ['audience', 'Students: “Study with an AI that makes you think.”', 'components/site/Landing.tsx'],
  ['audience', 'Not only students: essays and problem sets, but also proposals, decisions, research and letters.', 'components/site/Landing.tsx'],
  ['audience', 'SocriaUX: designers who want to get better, not just faster.', 'lib/og-cards.ts'],
  ['principle', 'Sentence case; headlines end with a full stop.', 'components/brand/socria-brand.css'],
  ['principle', 'Motion: nothing bounces.', 'components/brand/socria-brand.css'],
  ['principle', 'The ground is paper, never pure white.', 'components/brand/socria-brand.css'],
  ['avoid', 'A dashboard: “Socria is a thinking environment, not a dashboard.”', '.design-sync/conventions.md'],
];

export const PRODUCTS = [
  { id: 'p_socria', name: 'Socria', what: 'An AI thinking environment that strengthens your reasoning instead of doing it for you: a conversation that asks as well as answers, the Logic Map beside it, models it can compute and documents it reads. Views: Conversation, Files, Artifacts, Logic Map.', audience: 'students, and anyone with thinking to do', status: 'current' },
  { id: 'p_logos', name: 'Logos', what: 'Logos 5 is the one model Socria runs on, at socria.app/chat: it asks before it answers, keeps one objective per conversation, and cites only what it was given.', audience: '', status: 'current' },
  { id: 'p_one', name: 'Socria One', what: 'Socria, without a daily limit — same models, same map. $15 a month.', audience: '', status: 'current' },
  { id: 'p_ux', name: 'SocriaUX', what: 'A design workspace with a reasoning system beside it.', audience: 'designers who want to get better, not just faster', status: 'current' },
  { id: 'p_stratus', name: 'Stratus', what: '', audience: '', status: 'current' },
];

export const MISSING = [
  'Stratus: nothing about it has been supplied — no description, no screens, no mark',
  'Photographs of people, the team, events, campus or customers',
  'A vector (SVG) logo or a wordmark file: the wordmark is the name set in type',
  'Testimonials, user numbers, ratings or measured results',
  'A confirmed date for any event',
];

export const FILES = [
  { path: 'public/socria-logo.png', what: 'logo', approve: true, description: 'The Socria mark: six hand-drawn lines converging on a point above a square seen in perspective. Black on a clear ground.' },
  { path: 'public/logos-mark.png', what: 'mark', approve: true, product: 'p_logos', description: 'The Logos mark: a filled circle, a solid line to an open circle, a dashed line to a dashed circle. Moss.' },
  { path: 'public/socria-one-mark.png', what: 'mark', approve: true, product: 'p_one', description: 'The Socria One seal: an italic serif I inside two rings. Prussian blue.' },
  { path: 'docs/first-run-shots/logos-found.png', what: 'screenshot', approve: true, product: 'p_socria', description: 'A real screen of Socria: a conversation with the Logic Map open beside it (an earlier version of the product).' },
  { path: 'docs/first-run-shots/logos-map-only.png', what: 'screenshot', approve: true, product: 'p_socria', description: 'A real screen of Socria: the Logic Map on its own (an earlier version of the product).' },
  { path: 'docs/first-run-shots/chat-core-line.png', what: 'screenshot', approve: true, product: 'p_socria', description: 'A real screen of Socria: a conversation in progress (an earlier version of the product).' },
  { path: 'docs/first-run-shots/ob-premise-mobile.png', what: 'screenshot', approve: true, product: 'p_socria', description: 'A real screen of Socria on a phone: the first-run premise (an earlier version of the product).' },
];

/** The company record, with its library read from the real files by SocriaUX's own ingestion (D.importAsset). */
export async function socriaCompany(D, root, C) {
  const library = [];
  for (const f of FILES) {
    const bytes = new Uint8Array(readFileSync(join(root, f.path)));
    // (files too large to keep inline are kept as data here: the benchmark has no browser file store to put them in)
    const r = await D.importAsset({ name: f.path.split('/').pop(), bytes }, { now: 1, source: { kind: 'asset', ref: f.path, file: f.path }, store: async (b, mime) => `data:${mime};base64,${Buffer.from(b).toString('base64')}` });
    if (!r.asset) throw new Error(`${f.path}: ${r.error}`);
    // (what the person says a file is, it is — lib/ux-v0/company/schema.ts assetAs — and approving protects a logo)
    const as = C.assetAs(r.asset, f.what);
    const asset = f.approve ? C.assetAs(D.approveAsset(as, true), f.what) : as;
    library.push({ asset, what: f.what, description: f.description, tags: [], product: f.product ?? null, rights: 'Socria’s own', people: false, retired: false });
  }
  return {
    v: 1,
    id: 'co_socria_bench',
    name: 'Socria',
    facts: FACTS.map(([kind, text, from], i) => fact(kind, text, from, i)),
    products: PRODUCTS.map((p) => ({ ...p, systemId: null, confirmed: true, source: 'imported', from: 'test/browser/ux-v0/socria/MATERIALS.md' })),
    library,
    systemId: null,
    missing: MISSING,
    owner: null,
    createdAt: 1,
    updatedAt: 1,
  };
}

/** Socria's identity as it stands, read from its own stylesheets: the system the audit looks at. */
export function currentSystem(D, root) {
  const read = (p) => ({ name: p.split('/').pop(), text: readFileSync(join(root, p), 'utf8') });
  const app = D.importCss([read('app/globals.css')], { ref: 'app/globals.css', now: 1 });
  const site = D.importCss([read('components/site/site.css')], { ref: 'components/site/site.css', now: 1 });
  const brand = D.importCss([read('components/brand/socria-brand.css')], { ref: 'components/brand/socria-brand.css', now: 1 });
  return { app, site, brand };
}
