// SOCRIAUX'S DESIGN INTELLIGENCE — the knowledge library, contextual retrieval, typography candidates, the measured
// form of a sheet, continuous questioning, the generative discovery primitives and what they hand the designer.
//
// What matters is what each promises: knowledge is validated (no templates, no universal rules, provenance kept, a
// precedent's rights evidenced at its source, an analysis labelled as interpretation); retrieval is relevant, varied,
// bounded, skips property changes and varies from what was used before; a face is offered for its letters, never a
// face that failed to render, never one without the script the words need; familiar faces are weighed down, not
// banned, and a required face always comes first; a module the creative director writes is drawn only from data
// that holds up (a reference only if the library offered it); what a person picks becomes exact requirements.

import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync } from 'node:fs';

const here = dirname(fileURLToPath(import.meta.url));
const T = await import(pathToFileURL(join(here, '.tmp', 'design-under-test.mjs')).href);

let pass = 0;
let fail = 0;
const ok = (n, c, x = '') => (c ? pass++ : (fail++, console.log('FAIL', n, String(x).slice(0, 600))));

console.log('\n=== the schema refuses what is not knowledge ===');
{
  const S = T.kschema;
  const good = {
    id: 'comp.test-principle', type: 'heuristic', domain: 'composition', title: 'A test principle',
    principle: 'Visual weight gathers where size, value and isolation coincide; a composition is balanced when those weights answer one another across the sheet, not when the sheet is measured equal on both sides.',
    why: 'It explains why an asymmetric sheet can rest while a symmetric one can feel inert.',
    useful_when: ['the sheet holds one dominant element and several minor ones'], inappropriate_when: ['a form must be scanned in a fixed order'],
    examples: ['A poster whose large dark title at the foot is answered by a small bright date high on the opposite edge.'],
    media: { poster: 'At distance the heavy mass is read first; the answer must be small but sharp.' }, failure_modes: ['every element made equally heavy'], exceptions: [], related: [],
    tags: ['balance', 'weight', 'unbalanced'], provenance: { kind: 'practice', by: 'test' }, confidence: 'high', version: 1,
  };
  ok('a well-formed heuristic passes', S.recordProblems(good).length === 0, S.recordProblems(good));
  ok('a heuristic without limits is refused', S.recordProblems({ ...good, inappropriate_when: [] }).some((p) => /inappropriate_when/.test(p)));
  ok('a universal rule is refused', S.recordProblems({ ...good, useful_when: ['you must always use a grid here'] }).some((p) => /universal/.test(p)));
  ok('a placeholder template is refused', S.recordProblems({ ...good, examples: ['Put [headline] at the top and [logo] at the foot'] }).some((p) => /template/.test(p)));
  const prec = {
    id: 'prec.met.1', type: 'precedent', status: 'active', added: '2026-11-29', version: 1, category: ['poster'], region: 'europe', period: { from: 1896 }, tags: [],
    source: { institution: 'The Metropolitan Museum of Art', api: 'collectionapi.metmuseum.org', record_id: '1', url: 'https://www.metmuseum.org/art/collection/search/1', title: 'A poster' },
    rights: { status: 'cc0', statement: 'Public domain', evidence: 'isPublicDomain: true', checked: '2026-11-29' },
    analysis: { by: 'model', at: '2026-11-29', observed: { composition: 'a', typography: 'b', colour: 'c', graphic_language: 'd', materiality: 'e' }, focal: 'f', lessons: ['a lesson'], inappropriate_for: ['a context'], complexity: 'dense', verified: false },
  };
  ok('a precedent with its rights evidenced passes', S.recordProblems(prec).length === 0, S.recordProblems(prec));
  ok('a precedent whose analysis claims to be verified is refused', S.recordProblems({ ...prec, analysis: { ...prec.analysis, verified: true } }).some((p) => /interpretation/.test(p)));
  ok('a precedent without evidence of its rights is refused', S.recordProblems({ ...prec, rights: { ...prec.rights, evidence: '' } }).some((p) => /rights/.test(p)));
  ok('an attribution licence needs its attribution', S.recordProblems({ ...prec, rights: { ...prec.rights, status: 'cc-by' } }).some((p) => /attribution/.test(p)));
  ok('an analysis that claims the maker’s intent is refused', S.recordProblems({ ...prec, analysis: { ...prec.analysis, lessons: ['The designer intended a calm feeling'] } }).some((p) => /intent/.test(p)));
  ok('duplicate ids and broken links are found', S.setProblems([good, good, { ...good, id: 'comp.other', related: ['comp.missing'] }]).some((p) => /duplicate/.test(p)) && S.setProblems([{ ...good, id: 'comp.other', related: ['comp.missing'] }]).some((p) => /does not exist/.test(p)));
}

console.log('\n=== the library as shipped ===');
{
  const c = T.kstore.libraryCounts();
  ok('the shipped library has no invalid record', c.problems === 0, JSON.stringify(T.kstore.knowledge().problems.slice(0, 5)));
  ok('it holds heuristics, history, comparisons, media profiles and precedents', c.heuristics >= 200 && c.history >= 40 && c.comparisons >= 25 && c.precedents >= 80 && c.media >= 14, JSON.stringify({ ...c, manifest: undefined }));
  ok('every face of the library has a reading of its letterforms', c.facesRead === c.faces, `${c.facesRead}/${c.faces}`);
  ok('every library face is known to the store', c.faces === T.fonts.GRAPHIC_FONTS.length, `${c.faces} vs ${T.fonts.GRAPHIC_FONTS.length}`);
  const audit = JSON.parse(readFileSync(join(here, '..', 'lib/ux-v0/knowledge/data/font-renders.json'), 'utf8'));
  ok('every face of the library was seen to render as itself', audit.failed.length === 0 && Object.keys(audit.faces).length === T.fonts.GRAPHIC_FONTS.length, audit.failed.join(', '));
  const prec = JSON.parse(readFileSync(join(here, '..', 'lib/ux-v0/knowledge/data/precedents.json'), 'utf8'));
  ok('every precedent states rights the collection gives, with evidence', prec.records.every((r) => ['public-domain', 'cc0', 'cc-by', 'cc-by-sa', 'no-known-restrictions'].includes(r.rights.status) && r.rights.evidence));
  ok('no precedent stores an image: links to the collection only', prec.records.every((r) => !r.image || /^https:\/\//.test(r.image.url)) && !JSON.stringify(prec).includes('data:image'));
}

console.log('\n=== retrieval: relevant, varied, bounded ===');
{
  const R = T.kretrieve;
  const p = R.retrieve({ words: 'make the headline smaller', artboards: 2, selected: true, exact: true, purpose: 'write' });
  ok('an exact change retrieves nothing', !p.heuristics.length && !p.precedents.length && !p.faces.length);
  const boxy = R.retrieve({ words: 'this looks too boxy and basic', artboards: 1, purpose: 'write' });
  ok('a criticism reaches knowledge about its causes', boxy.problem.scope === 'critique' && boxy.heuristics.some((h) => h.tags.some((t) => /boxy|basic|rectangle|grid|underdevelop/.test(t))), boxy.heuristics.map((h) => h.id).join(', '));
  const poster = R.retrieve({ words: 'A poster for a free jazz night in a basement club in Leeds, loud and late', purpose: 'write' });
  ok('a new design gets principles from more than one domain', new Set(poster.heuristics.map((h) => h.domain)).size >= 3, poster.heuristics.map((h) => h.domain).join(', '));
  ok('the medium is read from the words', poster.problem.media.includes('poster'));
  ok('budgets hold', poster.heuristics.length <= 7 && poster.precedents.length <= 3 && poster.faces.length <= 12);
  ok('history only when the request names it', !poster.history.length && R.retrieve({ words: 'a poster in the spirit of the Vienna Secession for a ceramics fair', purpose: 'write' }).problem.historical);
  const again = R.retrieve({ words: 'A poster for a free jazz night in a basement club in Leeds, loud and late', purpose: 'write', seen: { precedents: poster.precedents.map((x) => x.id), faces: poster.faces.map((f) => f.name), heuristics: [] } });
  const sameP = again.precedents.filter((x) => poster.precedents.some((y) => y.id === x.id)).length;
  const sameF = again.faces.filter((f) => poster.faces.slice(0, 6).some((g) => g.name === f.name)).length;
  ok('the same brief again, after it was used: different precedents and faces', (poster.precedents.length === 0 || sameP < poster.precedents.length) && sameF < 6, `${sameP} precedents, ${sameF} faces repeated`);
  const faces = poster.faces;
  const audit = JSON.parse(readFileSync(join(here, '..', 'lib/ux-v0/knowledge/data/font-renders.json'), 'utf8'));
  ok('no offered face failed to render', faces.every((f) => audit.faces[f.name]?.ok !== false));
  ok('faces span several traditions', new Set(faces.map((f) => f.tradition[0])).size >= 4, faces.map((f) => `${f.name}:${f.tradition[0]}`).join(', '));
  ok('the faces generated design reaches for by habit are not offered first', faces.slice(0, 5).every((f) => f.ubiquity !== 'ubiquitous'), faces.slice(0, 5).map((f) => `${f.name}:${f.ubiquity}`).join(', '));
  const arabic = R.retrieve({ words: 'a poster for a reading in a Beirut bookshop', content: 'قراءة شعرية', purpose: 'write' });
  ok('words in Arabic: only faces that cover Arabic', arabic.faces.length > 0 && arabic.faces.every((f) => f.scripts.includes('arabic')), arabic.faces.map((f) => f.name).join(', '));
  const kept = R.retrieve({ words: 'a new poster for the season', required: ['Bodoni Moda'], purpose: 'write' });
  ok('a required face comes first, marked required', kept.faces[0]?.name === 'Bodoni Moda' && kept.faces[0].required);
  const look = R.retrieve({ words: 'a richly detailed exhibition identity', purpose: 'look' });
  ok('a look is given what to judge by, not faces or precedents', !look.faces.length && !look.precedents.length && look.heuristics.length > 0);
}

console.log('\n=== what the designer is told ===');
{
  const K = T.kdesign.knowledgeFor({ words: 'A poster for a free jazz night in a basement club, loud and late', purpose: 'write' });
  const text = K.lines.join('\n');
  ok('the knowledge section says it is not a layout', /never a layout to copy/.test(text) && text.length < 9000, text.length);
  ok('precedents are taught as lessons, never to be reproduced', !K.told.precedents.length || /never reproduce/.test(text));
  ok('the browser is told only ids, titles and fingerprints', K.told.precedents.every((p) => Object.keys(p).every((k) => ['id', 'title', 'institution', 'url', 'dhash'].includes(k))));
  const J = T.kdesign.knowledgeFor({ words: 'an intricate exhibition poster, richly detailed', purpose: 'look' }, ['7 plain rectangles cover 70% of the sheet']);
  ok('a look is told the measured signs, to judge against the brief', J.judging.join(' ').includes('plain rectangles') && /deliberately simple design can be right/.test(J.judging.join(' ')));
}

console.log('\n=== the designer’s instructions no longer carry the causes of bias ===');
{
  const sys = T.prompts.designSystem();
  ok('no "pair at most two"', !/Pair at most two/i.test(sys));
  ok('no face used as an example', !/value="Anton"/.test(sys));
  ok('faces listed by name only (no standing description)', !/Inter — /.test(sys) && /Sans: .*\bInter\b/.test(sys));
  ok('typography is one instrument, not "the main instrument"', !/Typography is the main instrument/.test(sys));
  ok('quality words are not a style', /professional, premium, sophisticated, modern, clean or polished/.test(sys));
  ok('the look no longer simplifies on taste ("crowding", "timid scale")', !/crowding/.test(sys) && !/timid scale/.test(sys));
  ok('knowledge in the request is weighed, never copied', /never reproduce a precedent/i.test(sys));
}

console.log('\n=== the design request carries knowledge, except for exact changes ===');
{
  const Rq = T.request;
  const know = T.kdesign.knowledgeFor;
  const doc = { artboards: [], tokens: '' };
  const r = Rq.readDesignRequest({ mode: 'write', words: 'A poster for a lecture on bridges', doc, kind: 'poster', format: 'a3', memory: { brief: '', decisions: [], rejected: [] }, turns: [], comments: [] }, () => null, know);
  ok('a new design is told knowledge for it', r.ok && r.user.includes('## Knowledge for this request'), r.ok ? '' : r.error);
  ok('…and the route can tell the browser what it was told', r.ok && !!r.told);
  const a = { id: 'ab1', name: 'P', format: 'a3', width: 1123, height: 1587, medium: 'print', x: 0, y: 0, html: '<style>h1{font:700 80px Literata}</style><h1 data-sx="e1">Bridges</h1>' };
  const e = Rq.readDesignRequest({ mode: 'write', words: 'make the title smaller', doc: { artboards: [a], tokens: '' }, kind: 'poster', format: 'a3', memory: { brief: '', decisions: [], rejected: [] }, turns: [], comments: [], selection: { artboard: 'ab1', element: 'e1', label: 'the title' } }, () => null, know);
  ok('an exact change is not', e.ok && !e.user.includes('## Knowledge for this request'));
}

console.log('\n=== the form of a sheet, measured ===');
{
  const F = T.form;
  const boxy = F.normalizeForm({ blocks: 6, blockArea: 0.72, rotated: 0, svg: 0, patterns: 0, masks: 0, filters: 0, gradients: 0, blends: 0, layered: 0, overlapText: 0, small: 0, sizes: [96, 18], faces: [{ name: 'Literata', loaded: true }, { name: 'Nonesuch Grotesk', loaded: false }] });
  const signs = F.developmentSigns(boxy, 6);
  ok('a flat sheet of plain rectangles shows the signs', signs.some((s) => /plain rectangles/.test(s)) && signs.some((s) => /flat/.test(s)) && signs.some((s) => /type size/.test(s)), signs.join(' | '));
  const rich = F.normalizeForm({ blocks: 1, blockArea: 0.2, rotated: 2, svg: 24, paths: 12, patterns: 1, masks: 1, filters: 1, gradients: 0, blends: 1, layered: 4, overlapText: 1, small: 14, sizes: [120, 40, 16, 11], faces: [] });
  ok('a developed sheet shows none', F.developmentSigns(rich, 8).length === 0, F.developmentSigns(rich, 8));
  ok('a face that did not load is named', F.facesNotLoaded(boxy).join() === 'Nonesuch Grotesk');
  ok('a form said in one line', /form, measured: 6 plain rectangles/.test(F.formSaid(boxy)) && /NOT loaded/.test(F.formSaid(boxy)));
  ok('nothing from the frame, nothing said', F.normalizeForm(null) === null && F.developmentSigns(null).length === 0);
}

console.log('\n=== the discovery primitives hold to what can be drawn ===');
{
  const M = T.modules;
  ok('a slider needs two different poles', !!M.normalizeSlider({ low: 'quiet', high: 'loud', value: 140 }) && M.normalizeSlider({ low: 'quiet', high: 'loud', value: 140 }).value === 100 && M.normalizeSlider({ low: 'a', high: 'A' }) === null);
  const studies = M.normalizeStudies([
    { name: 'Edge weight', note: 'all weight on the left edge', boxes: [{ role: 'title', x: 0, y: 0, w: 30, h: 100, r: 0 }, { role: 'text', x: 40, y: 70, w: 50, h: 20, r: 0 }] },
    { name: 'Edge weight again', note: 'the same', boxes: [{ role: 'title', x: 0, y: 0, w: 31, h: 100, r: 0 }, { role: 'text', x: 40, y: 70, w: 50, h: 20, r: 0 }] },
    { name: 'Diagonal', note: 'a rising diagonal', boxes: [{ role: 'title', x: 10, y: 40, w: 80, h: 20, r: -30 }, { role: 'detail', x: 60, y: 85, w: 30, h: 5, r: 0 }] },
    { name: 'Broken', note: 'no boxes', boxes: [{ role: 'title', x: 'a' }] },
  ]);
  ok('near-copies of a study are removed; a broken one is dropped', studies.length === 2 && studies.map((s) => s.name).join() === 'Edge weight,Diagonal', studies.map((s) => s.name).join());
  ok('motifs and textures only of the kinds code can draw', M.normalizeMotifs([{ name: 'Rays', motif: 'rays', density: 0.5 }, { name: 'Magic', motif: 'sparkles' }]).length === 1 && M.normalizeTextures([{ name: 'Grain', kind: 'grain' }, { name: 'Holo', kind: 'hologram' }]).length === 1);
  const offered = new Map([['prec.met.1', { id: 'prec.met.1', title: 'A poster', institution: 'The Met', image: 'https://images.metmuseum.org/x.jpg', url: 'https://www.metmuseum.org/x', rights: 'CC0' }]]);
  const refs = M.normalizeRefCards([{ id: 'prec.met.1', shows: 'how the small type holds the big letters' }, { id: 'prec.fake.9', shows: 'invented' }], offered);
  ok('a reference only if the library offered it', refs.length === 1 && refs[0].id === 'prec.met.1' && refs[0].image.startsWith('https://'));
  const B = T.brief;
  const m = B.normalizeModule({ id: 'detail', topic: 'Detail', question: 'How much finer detail should it carry?', kind: 'slider', slider: { low: 'spare', high: 'richly detailed', value: 60 }, size: 's' });
  ok('a slider module survives with its size', m && m.kind === 'slider' && m.slider.high === 'richly detailed' && m.size === 's');
  ok('a primitive whose data fails falls back to words', B.normalizeModule({ id: 'x', topic: 'X', question: 'Which surface?', kind: 'textures', textures: [{ name: 'Holo', kind: 'hologram' }] }).kind === 'text');
}

console.log('\n=== decisions in discovery become exact requirements ===');
{
  const D = T.discover;
  let st = T.emptyStudio('graphic', 'A poster for a ferry company’s centenary');
  st = { ...st, space: { note: '', modules: [
    T.brief.normalizeModule({ id: 'type', topic: 'Lettering', question: 'How should the letters carry it?', kind: 'type', aid: { kind: 'type', sample: 'Ferries', options: [{ name: 'One face, worked hard', note: 'weights only', display: 'Libre Franklin', body: 'Libre Franklin', weight: 800, tracking: -0.02 }, { name: 'Clarendon and grotesque', note: 'two roles', display: 'Besley', body: 'Source Sans 3' }] } }),
    T.brief.normalizeModule({ id: 'sw', topic: 'Colour', question: 'Which colours belong?', kind: 'swatches', swatches: [{ hex: '#0b3d5c', name: 'harbour' }, { hex: '#e8b04a', name: 'brass' }] }),
    T.brief.normalizeModule({ id: 'detail', topic: 'Detail', question: 'How much detail?', kind: 'slider', slider: { low: 'spare', high: 'richly detailed', value: 50 } }),
  ], notes: [], ready: false, by: 'model', asked: 3, shown: ['type'], own: [], stale: false, change: '', making: false, rev: 1 } };
  st = D.pickOption(st, 'type', 0);
  st = D.adjustChosen(st, 'type', 'heavier, less delicate');
  st = D.approveSwatches(st, 'sw', [{ hex: '#0b3d5c', name: 'harbour' }]);
  st = D.setSlider(st, 'detail', 82);
  const brief = D.designBriefOf(st);
  ok('the brief says the approved faces are to be used exactly', /APPROVED, use exactly these faces: Libre Franklin at weight 800/.test(brief) && /heavier, less delicate/.test(brief), brief.slice(0, 600));
  ok('approved colours must appear', /#0b3d5c/.test(brief) && /must appear/.test(brief));
  ok('a slider setting is said in words', /82% of the way from “spare” to “richly detailed”/.test(brief));
  const pins = D.discoveryPins(st);
  ok('the design project starts with the faces and colours pinned', pins.faces.includes('Libre Franklin') && pins.require.includes('#0b3d5c'));
  const P = T.pins;
  const a = { html: '<style>.h{color:#222;font-family:"Libre Franklin"}</style><h1 class="h">Ferries</h1>' };
  ok('a design without an approved colour is told so', P.pinNotes(a, '', { require: ['#0b3d5c'] }).some((n) => /approved exactly/.test(n)));
  ok('…and with it, not', P.pinNotes({ html: '<style>.h{color:#0b3d5c}</style><h1 class="h">Ferries</h1>' }, '', { require: ['#0b3d5c'] }).length === 0);
  st = D.removeDecision(st, 'colours');
  ok('a decision can be taken back, reopening its question', !st.brief.chosen.colours && st.space.modules.find((m) => m.id === 'sw').status === 'open');
}

console.log('\n=== continuous questioning ===');
{
  const E = T.explore;
  ok('feelings are vague; instructions are not', E.isVague('this feels too boxy') && E.isVague('make it less basic') && E.isVague('the font looks like something AI always uses') && !E.isVague('make the title red') && !E.isVague('move the date to the top left'));
  const ctx = E.normalizeExploreContext({ mode: 'triage', artboard: { id: 'ab1', name: 'Poster', format: 'a3' }, words: 'too boxy', elements: [{ id: 'e2', label: 'Ferries' }], others: [{ id: 'ab2', label: 'Story' }] });
  ctx.knowledge = { notes: [], faces: [], refs: [{ id: 'prec.met.1', title: 'A poster', institution: 'The Met', image: 'https://images.metmuseum.org/x.jpg', url: 'https://www.metmuseum.org/x', rights: 'CC0', lesson: 'x' }] };
  const out = E.normalizeExplored({ act: 'ask', note: '', direction: 'Break the three equal boxes into one dominant field.', scope: 'project', remember: '', modules: [
    { id: 'boxy', topic: 'Structure', question: 'Is it the boxes, or how rigidly it is divided?', kind: 'choice', lead: true, size: 'm', options: ['The boxes themselves', 'The rigid division'], directions: ['Remove the visible box grid.', 'Keep the boxes but vary their sizes.'], placeholder: null, sample: null, low: null, high: null, value: null, palettes: null, swatches: null, faces: null, moods: null, refs: null, studies: null, motifs: null, textures: null, details: null, compare: null },
    { id: 'refs', topic: 'References', question: 'Any of these?', kind: 'references', lead: false, size: 'l', options: null, refs: [{ id: 'prec.fake.1', shows: 'invented' }], directions: null },
  ] }, ctx);
  ok('a question with its options’ directions survives', out.act === 'ask' && out.modules[0].directions.length === 2);
  ok('a reference the library did not offer is never shown (its question falls back to words)', !out.modules.some((m) => m.kind === 'references' || m.refs?.length), out.modules.map((m) => m.kind).join());
  const direct = E.normalizeExplored({ act: 'ask', note: '', direction: 'Do this.', scope: 'project', remember: '', modules: [] }, ctx);
  ok('asked with nothing to show: it becomes a direction', direct.act === 'direct' && direct.direction === 'Do this.');
  ok('an answer stands for its option’s direction', E.directionOf(out.modules[0], [1], 'but keep the date') === 'Keep the boxes but vary their sizes. In their words: “but keep the date”');
}

console.log('\n=== the same difference hash as the workspace ===');
{
  const ingest = await import(pathToFileURL(join(here, '..', 'scripts/knowledge/ingest.mjs')).href + '?test').catch(() => null);
  const w = 37;
  const h = 23;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    data[i * 4] = (i * 37) % 255;
    data[i * 4 + 1] = (i * 11) % 255;
    data[i * 4 + 2] = (i * 3) % 255;
    data[i * 4 + 3] = 255;
  }
  ok('ingestion hashes pictures exactly as the closeness check does', ingest && ingest.dHash(data, w, h) === T.references.dHash(data, w, h));
}

console.log('\n=== what recent work used ===');
{
  const S = T.seen;
  let s = S.emptySeen();
  s = S.addSeen(s, { faces: ['Besley', 'Libre Franklin'], precedents: ['prec.met.1'] });
  s = S.addSeen(s, { faces: ['besley', 'Cardo'] });
  ok('most recent first, without repeats (any case)', s.faces.join() === 'besley,Cardo,Libre Franklin', s.faces.join());
  ok('a damaged ledger is held to shape', S.normalizeSeen({ faces: [1, 'Cardo'], precedents: 'x' }).faces.join() === 'Cardo' && S.normalizeSeen(null).faces.length === 0);
}

console.log('\n=== the library is searched on the subject, never on SocriaUX’s own wording ===');
{
  const brief = 'In their words, as they first said it: “A launch poster for Kestrel Systems, who make flight-control software.”\nWhat it is: poster\nNo words were given for it: write short stand-in words that fit, keep facts (dates, places, prices, names of people) as obvious placeholders, and say which words are stand-ins.\nHow it should feel, in their words: serious\nA work they liked, from SocriaUX\'s library — “Circus poster” (Library of Congress): they like its colour (carry that quality over; never its composition, imagery or marks)';
  const s = T.discover.briefSubject(brief);
  ok('the brief’s subject is kept, its instructions to the designer are not', /Kestrel/.test(s) && /serious/.test(s) && /Circus poster/.test(s) && !/stand-in|placeholders|names of people|In their words|never its composition/.test(s), s);
  const p = T.kretrieve.readProblem({ words: 'Make the first design from the brief.', brief: s });
  ok('…so no query term comes from that wording', !['placehold', 'stand', 'peopl', 'pric'].some((t) => p.terms.includes(t)), p.terms.slice(0, 30).join(' '));
  const K = T.kretrieve.retrieve({ words: 'A launch poster for drone software engineers who do not want to look like another AI startup', purpose: 'write' });
  ok('what the person turns away from is not a reason to offer a face that answers it', K.problem.rejected.includes('startup') && !K.faces.some((f) => f.basis === 'brief' && /startup/i.test(f.voice.join(' '))), K.faces.map((f) => f.name).join(', '));
  const J = T.kretrieve.retrieve({ words: '東京の小さな書店のポスター、秋の古本市', purpose: 'write' });
  ok('Japanese words with kanji are offered Japanese faces (kanji are not taken for Chinese alone)', J.faces.length > 0 && J.faces.every((f) => f.scripts.includes('japanese')), J.faces.map((f) => f.name).join(', '));
  const N = T.kretrieve.retrieve({ words: 'Instagram post for a night of modular synth and techno in a disused tram depot', purpose: 'write' });
  const perWord = N.faces.filter((f) => f.basis === 'brief' && /techno/i.test([...f.tradition, ...f.voice].join(' ')));
  ok('a genre word gives at most three of its faces; the rest answer other words, set text, or are range', perWord.length <= 3, N.faces.map((f) => `${f.name}(${f.basis})`).join(', '));
}

console.log('\n=== faces for supporting words come from the brief, not from a fallback list ===');
{
  const briefs = [
    'A cover for the first issue of an independent quarterly about architecture and the city',
    'A museum exhibition poster about maps, empire and the people who made them',
    'A poster for a family-owned bank founded in 1871, announcing a new branch',
    'A campaign poster for an experimental fashion label, for a collection made from salt-crusted sailcloth',
    'A cover for an independent literary journal of short fiction and poetry',
    'A cover for a travel magazine built around photography; this issue is about the far north',
    'A cover for a scientific journal about the boundaries between ecosystems',
    'A public information poster on how to recognise heatstroke and what to do',
    'A poster for an independent film festival in a small coastal town in November',
    'A poster for the reopening of a contemporary museum about everyday objects',
    'A menu for a family restaurant in Oaxaca that grows its own maize',
    'A poster for a chamber music series in a converted church',
  ];
  const offered = new Map();
  const commonText = [];
  for (const words of briefs) {
    const K = T.kretrieve.retrieve({ words, purpose: 'write' });
    for (const f of K.faces.filter((x) => x.basis === 'text')) {
      offered.set(f.name, (offered.get(f.name) ?? 0) + 1);
      if (f.ubiquity === 'ubiquitous') commonText.push(f.name);
    }
  }
  const most = [...offered].sort((a, b) => b[1] - a[1]);
  ok('across twelve unlike briefs no face is offered for supporting words in more than four', (most[0]?.[1] ?? 0) <= 4, most.slice(0, 6).map(([n, c]) => `${n} ${c}`).join(', '));
  ok('…and the offers are many different faces, not a handful', offered.size >= 15, `${offered.size} distinct`);
  const textFaces = T.kstore.knowledge().faces.filter((d) => d.rec.reading?.roles.text && !d.rec.font.displayOnly && d.rec.renders !== false);
  const baseShare = textFaces.filter((d) => d.rec.reading.ubiquity === 'ubiquitous').length / textFaces.length;
  const slots = [...offered.values()].reduce((a, b) => a + b, 0);
  ok('faces common in generated design are offered for supporting words no more often than their share of the library (their weight holds in kinship too)', commonText.length / slots <= baseShare, `${commonText.length}/${slots} offered (${commonText.join(', ')}) vs ${(baseShare * 100).toFixed(1)}% of text faces`);
}

console.log('\n=== faces common in generated design are marked where the designer chooses ===');
{
  const ubiquitous = T.kstore.knowledge().faces.filter((d) => d.rec.reading?.ubiquity === 'ubiquitous').map((d) => d.rec.name).sort();
  const listed = [...T.commonFaces.COMMON_FACES].sort();
  ok('the generated list is exactly the faces the records call ubiquitous (regenerate with scripts/knowledge/build-index.mjs)', JSON.stringify(listed) === JSON.stringify(ubiquitous), `listed ${listed.join(', ')} | records ${ubiquitous.join(', ')}`);
  const sys = T.prompts.designSystem();
  const library = sys.slice(sys.indexOf('# Typefaces'));
  const marked = [...library.matchAll(/([A-Z][\w ]+?)(?: \[h\])? \[c\]/g)].map((m) => m[1].trim()).sort();
  ok('the library list marks each of them [c], and no other face', JSON.stringify(marked) === JSON.stringify(listed.filter((n) => T.fonts.GRAPHIC_FONTS.some((f) => f.name === n))), marked.join(', '));
  ok('…and says what the mark means: a decision, not a ban', /\[c\]: among the faces generated design reaches for most/.test(library) && /right when this brief calls for it/.test(library));
  const habit = T.kstore.knowledge().faces.filter((d) => /SocriaUX’s own designer reached for most often/.test(d.rec.reading?.cautions[0] ?? '')).map((d) => d.rec.name).sort();
  ok('the faces measured as the designer’s own habits carry that evidence as their first caution (the one the request shows)', habit.join() === 'Anton,Archivo,IBM Plex Mono', habit.join(', '));
}

console.log('\n=== a second design for the same brief is a second idea ===');
{
  const S = T.seen;
  const s1 = S.addSeen(S.emptySeen(), { faces: ['Archivo'], idea: 'A launch poster built on one line: Hold the line, over the flown path of a spraying pass. Then more.' });
  ok('the ledger keeps the idea as the designer said it (its first sentence)', s1.ideas.length === 1 && s1.ideas[0].startsWith('A launch poster built on one line') && !s1.ideas[0].includes('Then more'), s1.ideas);
  ok('…held to shape when read back', S.normalizeSeen(JSON.parse(JSON.stringify(s1))).ideas.length === 1 && S.normalizeSeen({ ideas: [42, 'x'.repeat(400)] }).ideas.length === 0);
  const K = T.kdesign.knowledgeFor({ words: 'A launch poster for drone software', purpose: 'write', seen: { faces: s1.faces, ideas: s1.ideas } });
  ok('the designer is told the recent ideas, to find another for the same brief', K.lines.some((l) => /Ideas in this person's recent work/.test(l) && l.includes('Hold the line')), K.lines.slice(-3));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
