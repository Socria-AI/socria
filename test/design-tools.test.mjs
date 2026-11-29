// SOCRIAUX'S WORKSPACE TOOLS — branching, preflight, formats at once, procedural graphics, element snippets and remix,
// collections, creative memory and references — held down as code, with a real HTML parser (jsdom).
//
// What matters is what each promises the person: a branch never changes its original until adopted, and an approved
// original is never overwritten; preflight says what is really there; a format that is only the source scaled is
// found, and one composed for its shape is not; a generated pattern is the person's colours, kept editable; an element
// lifted out keeps its look and lands without touching its new artboard; a collection item is exactly what was kept;
// memory keeps the person's words verbatim and tells the designer refusals first, under "this brief comes first";
// a reference is measured in code, and a design too close to it in structure is found.

import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { JSDOM } from 'jsdom';

const here = dirname(fileURLToPath(import.meta.url));
const T = await import(pathToFileURL(join(here, '.tmp', 'design-under-test.mjs')).href);
const parse = (html) => new JSDOM(html).window.document;

let pass = 0;
let fail = 0;
const ok = (n, c, x = '') => (c ? pass++ : (fail++, console.log('FAIL', n, String(x).slice(0, 500))));
const J = JSON.stringify;

const board = (o = {}) => ({ id: 'ab1', name: 'Poster', format: 'ig-portrait', width: 1080, height: 1350, medium: 'screen', x: 0, y: 0, html: '<style>.h{font:800 96px/1 Literata;color:var(--ink)}</style><div data-sx="e1" class="root"><h1 data-sx="e2" class="h">Cross the water</h1><p data-sx="e3">Ferries every hour</p></div>', ...o });
const docOf = (...artboards) => ({ artboards, tokens: ':root{--ink:#1b2a3a;--paper:#f2ede4;--accent:#d94f30}' });

console.log('\n=== branching ===');
{
  const B = T.branches;
  const d = docOf(board());
  const r = B.branchArtboard(d, 'ab1', { now: 5 });
  ok('a branch is a new artboard beside its original, marked as a branch of it', r && r.doc.artboards.length === 2 && r.branch.branch.of === 'ab1' && r.branch.id !== 'ab1' && r.branch.x > 0);
  ok('the original is untouched', J(r.doc.artboards[0]) === J(d.artboards[0]));
  ok('a branch of a branch is a branch of that branch: adopting it brings it there', B.branchArtboard(r.doc, r.branch.id).branch.branch.of === r.branch.id);
  const changed = { ...r.doc, artboards: r.doc.artboards.map((a) => (a.id === r.branch.id ? { ...a, html: a.html.replace('Cross the water', 'Over the water') } : a)) };
  const ad = B.adoptBranch(changed, r.branch.id);
  ok('adopting: the original takes the branch’s design, keeps its own id and place, the branch goes', ad.ok && ad.doc.artboards.length === 1 && ad.doc.artboards[0].id === 'ab1' && ad.doc.artboards[0].html.includes('Over the water') && ad.doc.artboards[0].x === 0, J(ad));
  const approved = { ...changed, artboards: changed.artboards.map((a) => (a.id === 'ab1' ? { ...a, state: 'approved', locked: true } : a)) };
  const no = B.adoptBranch(approved, r.branch.id);
  ok('an approved original is never overwritten by a branch', !no.ok && /approved|locked/i.test(no.error), J(no));
  ok('discarding: the branch goes, the original is as it was', J(B.discardBranch(changed, r.branch.id).artboards) === J(d.artboards));
  ok('the branches of an artboard are found', B.branchesOf(r.doc, 'ab1').length === 1);
  const crowded = docOf(board(), board({ id: 'ab2', name: 'Story', x: 1200, y: 0, width: 1080, height: 1920 }), board({ id: 'ab3', name: 'Square', x: 2400, y: 400, width: 1080, height: 1080 }));
  const placed = B.branchArtboard(crowded, 'ab1').branch;
  const over = (p, q) => p.x < q.x + q.width && p.x + p.width > q.x && p.y < q.y + q.height && p.y + p.height > q.y;
  ok('a branch never lands on other work beside its original', !crowded.artboards.some((o) => over(placed, o)) && placed.y === 0 && placed.x > 2400, J({ x: placed.x, y: placed.y }));
}

console.log('\n=== preflight ===');
{
  const P = T.preflight;
  const texts = [
    { id: 'e2', x: 100, y: 100, w: 600, h: 100, color: 'rgb(0,0,0)', size: 96, weight: 800, text: 'Cross the water' },
    { id: 'e3', x: 400, y: 150, w: 500, h: 80, color: 'rgb(0,0,0)', size: 9, weight: 400, text: 'Ferries every hour' },
    // a word inside its own heading is not an overlap
    { id: 'e7', x: 120, y: 110, w: 200, h: 80, color: 'rgb(0,0,0)', size: 96, weight: 800, text: 'Cross' },
  ];
  const a = board({ html: board().html.replace('</div>', '<img data-sx="e4" src="asset:img_gone"><img data-sx="e5" src="asset:img_here" alt="">' + '</div>') });
  const items = P.preflightArtboard({ a, measured: { facts: [], texts, images: [{ id: 'e6', nw: 0, nh: 0, w: 10, h: 10, fit: '', filter: '', opacity: 1, blend: '', tilt: false, clip: '' }] }, unserved: ['Imaginary Grotesk'], held: new Set(['img_here']), parse });
  const kinds = items.map((i) => `${i.kind}:${i.severity}`);
  ok('a face that cannot be served is an error', items.some((i) => i.kind === 'fonts' && i.severity === 'error' && /Imaginary Grotesk/.test(i.text)), J(kinds));
  ok('words drawn over each other are found', items.some((i) => i.kind === 'overlap' && /Cross the water/.test(i.text) && /Ferries/.test(i.text)));
  ok('…but not a word inside its own heading', !items.some((i) => i.kind === 'overlap' && /“Cross”/.test(i.text)));
  ok('words too small for where they are seen are found', items.some((i) => i.kind === 'accessibility' && i.element === 'e3' && /9 px/.test(i.text)));
  ok('a picture the project does not hold is found, on its element', items.some((i) => i.kind === 'pictures' && i.element === 'e4' && /img_gone/.test(i.text)));
  ok('a picture that did not load is found', items.some((i) => i.kind === 'pictures' && i.element === 'e6'));
  ok('a picture without alternative text is noted', items.some((i) => i.kind === 'accessibility' && /alternative text/.test(i.text)));
  ok('errors come first', items[0].severity === 'error' && items.findIndex((i) => i.severity === 'note') > items.findIndex((i) => i.severity === 'warning'));
  const clean = P.preflightArtboard({ a: board(), measured: { facts: [], texts: [texts[0]], images: [] }, unserved: [], held: new Set(), parse });
  ok('a clean artboard has nothing to say', clean.length === 0, J(clean));
  ok('the summary counts by severity', P.preflightSummary(items).errors >= 3 && !P.preflightSummary(items).clean && P.preflightSummary(clean).clean);
  const huge = P.preflightArtboard({ a: board({ width: 5000, height: 5000 }), measured: { facts: [], texts: [], images: [] }, unserved: [], held: new Set(), parse });
  ok('an artboard larger than an export draws is noted', huge.some((i) => i.kind === 'export'));
}

console.log('\n=== formats at once: composed, or only scaled ===');
{
  const Bt = T.batch;
  const tb = (id, text, x, y, w, h) => ({ id, x, y, w, h, color: 'rgb(0,0,0)', size: 40, weight: 400, text });
  const src = { w: 1080, h: 1350, texts: [tb('a', 'Cross the water', 100, 100, 800, 120), tb('b', 'Ferries every hour', 100, 300, 600, 60), tb('c', 'Book now', 100, 1200, 300, 60)] };
  const k = 1920 / 1350;
  const scaledDst = { w: 1080 * (1920 / 1350) * 0.5625 * (1350 / 1080), h: 1920, texts: [] };
  // the same arrangement, as shares of a 1080×1920 artboard
  const s2 = { w: 1080, h: 1920, texts: src.texts.map((t) => ({ ...t, x: t.x, y: t.y * k, w: t.w, h: t.h * k })) };
  const r1 = Bt.scaledCopy(src, s2);
  ok('the source stretched into a story is only scaled', r1.scaled && r1.matched === 3, J(r1));
  const recomposed = { w: 1080, h: 1920, texts: [tb('a', 'Cross the water', 80, 1300, 920, 300), tb('b', 'Ferries every hour', 80, 160, 500, 50), tb('c', 'Book now', 640, 1700, 360, 80)] };
  ok('one composed for its shape is not', !Bt.scaledCopy(src, recomposed).scaled);
  ok('shapes within 15% of each other are never judged', !Bt.scaledCopy(src, { w: 1080, h: 1300, texts: src.texts }).scaled);
  // shrunk to fit a wide banner (letterboxed): every box × 0.4, centred — the same arrangement at a new size
  const fit = { w: 1600, h: 900, texts: src.texts.map((t) => ({ ...t, x: 584 + t.x * 0.4, y: 180 + t.y * 0.4, w: t.w * 0.4, h: t.h * 0.4 })) };
  ok('the source shrunk to fit a wide banner is only scaled', Bt.scaledCopy(src, fit).scaled, J(Bt.scaledCopy(src, fit)));
  // moved down a taller page, its type scaled with it
  const moved = { w: 1080, h: 1920, texts: src.texts.map((t) => ({ ...t, x: t.x, y: 300 + t.y * 1.2, w: t.w * 1.2, h: t.h * 1.2 })) };
  ok('the source moved down a taller page with its type scaled is only scaled', Bt.scaledCopy(src, moved).scaled, J(Bt.scaledCopy(src, moved)));
  ok('…and said in words that say why', /same places relative to each other/.test(Bt.scaledSaid('Banner', 'Poster', Bt.scaledCopy(src, fit)).text));
  ok('a set of formats leaves out the source’s own', !Bt.setFormats('social', 'ig-portrait').includes('ig-portrait'));
  ok('the request names each format, and asks for a composition per shape', /each/i.test(Bt.batchWords({ name: 'Poster' }, ['ig-story', 'x-post'])));
  void scaledDst;
}

console.log('\n=== procedural graphics ===');
{
  const G = T.procedural;
  ok('generators come from the shared pattern library', G.GENERATORS.length >= 10 && G.GENERATORS.some((g) => g.kind === 'dots'));
  const spec = G.normalizeGen({ kind: 'dots', params: { spacing: 99999 }, ground: '#f2ede4', inks: ['#1b2a3a', 'javascript:x', 'var(--accent)'], texture: 'grain', w: 400, h: 300 });
  ok('a spec held to shape: parameters in range, only real colours', spec && spec.inks.length === 2 && spec.inks[1] === 'var(--accent)' && spec.texture === 'grain', J(spec));
  ok('no colour, no pattern', G.normalizeGen({ kind: 'dots', inks: [], w: 10, h: 10 }) === null);
  ok('an unknown generator is refused', G.normalizeGen({ kind: 'nope', inks: ['#000000'], w: 10, h: 10 }) === null);
  const svg = G.generatedSvg(spec, 'u1');
  ok('drawn as SVG in its colours, with its texture', /^<svg/.test(svg) && svg.includes('#1b2a3a') && /feTurbulence/.test(svg));
  ok('its colours are the design’s own', G.coloursOf(docOf().tokens).some((c) => c.value === '#d94f30'));
  const placed = G.placeGenerated(board().html, spec, { x: 0, y: 0, w: 1080, h: 1350 }, 'back', parse);
  ok('placed behind the work, the recipe kept on the element', placed && placed.html.includes('data-gen=') && G.genOf(placed.html, placed.id, parse)?.kind === 'dots', placed?.html.slice(0, 300));
  const again = G.redrawGenerated(placed.html, placed.id, { ...spec, kind: 'stripes' }, parse);
  ok('…and redrawn from its recipe, in place', again && G.genOf(again, placed.id, parse)?.kind === 'stripes');
  const top = parse(`<body>${placed.html}</body>`).body;
  ok('…placed behind the work, first inside the wrapper that holds it — never inside a heading', top.querySelector('.root > .sx-gen:first-child') && !top.querySelector('h1 .sx-gen, p .sx-gen'), placed.html.slice(0, 300));
  const flat = G.placeGenerated('<style>.big{position:absolute}</style><h1 data-sx="e1" class="big">Cross</h1><p data-sx="e2">Hourly</p>', spec, { x: 0, y: 0, w: 1080, h: 1350 }, 'back', parse);
  const fb = parse(`<body>${flat.html}</body>`).body;
  ok('…and, with no wrapper, at the artboard’s top level, first after its styles', fb.children[1]?.classList.contains('sx-gen') && !fb.querySelector('h1 .sx-gen'), flat.html.slice(0, 300));
  const wrapped = '<style>.page{position:absolute;inset:0;background:#123}</style><div data-sx="e1" class="page"><h1 data-sx="e2">Hi</h1><p data-sx="e3">There</p></div>';
  const inWrap = G.placeGenerated(wrapped, spec, { x: 0, y: 0, w: 1080, h: 1350 }, 'back', parse);
  const w2 = parse(`<body>${inWrap.html}</body>`).body;
  ok('…inside the one wrapper that holds the work (its ground), which becomes a stacking context, its position untouched', w2.querySelector('.page > .sx-gen:first-child') && /isolation:isolate/.test(w2.querySelector('.page').getAttribute('style')) && !/position/.test(w2.querySelector('.page').getAttribute('style')), inWrap.html.slice(0, 300));
  ok('its count is bounded', G.genStats(spec).count > 0);
}

console.log('\n=== element snippets and remix ===');
{
  const S = T.snippets;
  const sn = S.extractElement(board().html, 'e2', docOf().tokens, parse, { w: 600, h: 100 });
  ok('lifted out with the rules that reach it and the variables they use', sn && /class="h"/.test(sn.html) && /\.h\{/.test(sn.css.replace(/\s/g, '')) && sn.vars['--ink'] === '#1b2a3a' && sn.w === 600, J(sn));
  ok('without its old ids', sn && !/data-sx/.test(sn.html));
  ok('a rule that reaches nothing in it stays behind', S.extractElement('<style>.x{color:red}.h{color:blue}</style><div data-sx="e1"><b data-sx="e2" class="h">Hi</b></div>', 'e2', '', parse).css.indexOf('.x') === -1);
  const target = '<style>.h{color:green}</style><div data-sx="e1" class="root"><span data-sx="e2" class="h">Other</span></div>';
  const p = S.placeSnippet(target, sn, { x: 40, y: 60 }, parse);
  ok('placed in a scope of its own: its rules prefixed, the target’s untouched', p && /\.sx-s[\w]+ \.h/.test(p.html) && p.html.includes('.h{color:green}'), p?.html);
  ok('where it sat on its own artboard is cleared: the wrapper places it', p && /left:40px;top:60px/.test(p.html) && /left:0;top:0;right:auto;bottom:auto;margin:0/.test(p.html));
  ok('its variables travel with it', p && p.html.includes('--ink:#1b2a3a'));
  const loose = S.placeSnippet('<style>.big{position:absolute}</style><h2 data-sx="e1" class="big">Every hour</h2><p data-sx="e2">Book</p>', sn, { x: 10, y: 10 }, parse);
  const lb = parse(`<body>${loose.html}</body>`).body;
  ok('placed beside the work at the artboard’s top level, never inside its first heading', lb.querySelector(':scope > .sx-snip') && !lb.querySelector('h2 .sx-snip') && lb.querySelector('h2').textContent === 'Every hour', loose.html.slice(0, 400));
  const m = S.snippetMaterial(sn, '“Poster”');
  ok('as material for the designer: its markup, its rules and its values, said where it came from', /From “Poster”/.test(m) && /<style>/.test(m) && /--ink: #1b2a3a/.test(m));
  ok('CSS split into rules with @media kept whole', S.cssRules('a{b:c}@media (min-width:1px){.x{y:z}.w{v:u}}d{e:f}').length === 3);
}

console.log('\n=== collections ===');
{
  const C = T.collections;
  const t = C.typeFrom({ 'font-family': '"Literata", serif', 'font-size': '96px', 'font-weight': '800', 'line-height': '96px', 'letter-spacing': '-1.92px', 'text-transform': 'none', 'font-style': 'normal' });
  ok('a type treatment from what the canvas measured', t && t.family.includes('Literata') && t.size === '96px' && t.weight === '800');
  ok('…applied as exactly those CSS values', C.typeCss(t)['font-size'] === '96px' && C.typeCss(t)['letter-spacing'] === '-1.92px');
  ok('a value that is not CSS is never applied', !('font-family' in C.typeCss({ ...t, family: 'x;background:url(evil)}' })));
  ok('…and said briefly', /^Literata 96px/.test(C.typeSaid(t)));
  const pal = C.paletteFrom(docOf().tokens);
  ok('a palette from the shared styles, in order, with its names', pal.length === 3 && pal[0].name === 'ink' && pal[2].value === '#d94f30');
  const merged = C.paletteIntoTokens(docOf().tokens, { name: 'Harbour Night', palette: pal });
  ok('added to shared styles under names of its own, never over a colour already there', merged.includes('--harbour-night-1: #1b2a3a') && merged.includes('--ink:#1b2a3a'));
  const item = C.normalizeItem({ id: 'k1', kind: 'type', name: 'Ledger head', at: 1, from: 'Poster, in Ferry', type: t });
  ok('an item held to shape', item && item.type.size === '96px');
  ok('a damaged item is dropped', C.normalizeItem({ id: 'k2', kind: 'type', name: 'x', type: { size: '' } }) === null && C.normalizeItem({ id: '../x', kind: 'palette', palette: [] }) === null);
  const mat = C.itemMaterial(item);
  ok('given to the designer as the person’s own choice, exactly', /chosen by them for this work/.test(mat) && /font-size: 96px/.test(mat) && /Ledger head/.test(mat));
}

console.log('\n=== creative memory ===');
{
  const M = T.memory;
  let r = M.learn([], 'avoided', 'stock-photo smiles', 'Ferry', 10);
  r = M.learn(r.entries, 'avoided', 'Stock photo smiles!', 'Bakery', 20);
  ok('the same refusal learnt again is counted, not repeated', r.entries.length === 1 && r.entries[0].seen === 2 && r.entries[0].from === 'Bakery');
  r = M.learn(r.entries, 'said', 'I love how raw this feels', 'Ferry', 30);
  r = M.learn(r.entries, 'approved', 'Approved “Poster” in Ferry set in Literata', 'Ferry', 40);
  const told = M.memoryLines(r.entries);
  ok('refusals first, then their words verbatim, then approvals as what they were for', /^turned down before \(2 times\): stock-photo smiles/.test(told[0]) && told.some((l) => /“I love how raw this feels”/.test(l)) && /not a pattern to repeat/.test(told[told.length - 1]), J(told));
  const muted = r.entries.map((e) => (e.kind === 'said' ? { ...e, muted: true } : e));
  ok('a muted entry is not told', !M.memoryLines(muted).some((l) => /raw/.test(l)));
  const other = M.learn([], 'avoided', 'gradients', 'X', 1, 'co_other1234').entries;
  ok('an entry for another company is not told', M.memoryLines(other, { company: 'co_mine12345' }).length === 0 && M.memoryLines(other, { company: 'co_other1234' }).length === 1);
  const words = 'Make the headline smaller. It feels too corporate. I never want gradients in my work! Thanks.';
  const t = M.tasteSaid(words);
  ok('taste in their own words is kept verbatim; an instruction is not taste', t.includes('It feels too corporate.') && t.includes('I never want gradients in my work!') && !t.some((x) => /headline smaller/.test(x)), J(t));
  ok('a damaged entry is dropped', M.normalizeEntry({ id: 'm1', kind: 'nope', text: 'x' }) === null && M.normalizeEntry({ id: 'm1', kind: 'said', text: 'kept words' })?.text === 'kept words');
  const P = T.prompts;
  const user = P.writeUser({ words: 'A poster', taste: told, references: ['asset:img1 (dock.jpg): they like its light'], material: ['From “Poster”:\n<h1 class="h">Cross</h1>'], selection: null, answering: null, kind: 'poster', format: 'ig-portrait', memory: { brief: '', decisions: [], rejected: [] }, system: null, assets: [], comments: [], turns: [], tokens: '', artboards: [], focus: [], words_of: {}, measured: {} });
  ok('the designer is told memory as tendencies under “this brief comes first”', /tendencies, never rules: this brief comes first/.test(user) && user.includes('stock-photo smiles'));
  ok('…references as qualities to translate, never copy', /never copy a reference/.test(user) && user.includes('they like its light'));
  ok('…and the material chosen, exactly, as theirs and never a template', /Material they chose for this request/.test(user) && /never as a template/.test(user) && user.includes('<h1 class="h">Cross</h1>'));
  const rq = T.request.readDesignRequest({ mode: 'write', words: 'Remix these', doc: { artboards: [], tokens: '' }, kind: 'poster', format: 'ig-portrait', memory: { brief: '', decisions: [], rejected: [] }, turns: [], comments: [], assets: [], material: ['x'.repeat(9000), 'second'], kind_of: 'remix' }, () => null);
  ok('the route reads material, each held to its length', rq.ok && rq.user.includes('second') && !rq.user.includes('x'.repeat(7001)), rq.ok ? '' : J(rq));
  ok('…and a remix is routed to the deep tier', rq.ok && rq.tier === 'deep', rq.ok ? rq.tier : '');
}

console.log('\n=== references ===');
{
  const Rf = T.references;
  const W = 64;
  const H = 48;
  const pic = (fn) => {
    const d = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const [r, g, b] = fn(x, y);
      const i = (y * W + x) * 4;
      d[i] = r;
      d[i + 1] = g;
      d[i + 2] = b;
      d[i + 3] = 255;
    }
    return d;
  };
  // a dark sky over a light shore, with a bright band of reflections that fades to the right
  const night = pic((x, y) => (y < 30 ? (Math.floor(x / 8) % 2 ? [16, 24, 40] : [60, 70, 96]) : x < 32 ? [240, 230, 210] : [217, 79, 48]));
  const m = Rf.measurePixels(night, W, H);
  ok('measured in code: its colours by share, the largest first', m.palette[0].share >= m.palette[m.palette.length - 1].share && m.palette.some((p) => p.hex === '#d94f30') && m.palette.some((p) => p.hex === '#f0e6d2'), J(m.palette));
  ok('…its key, contrast and saturation', ['dark', 'mid'].includes(m.key) && m.contrast > 0.5 && m.saturation > 0.05, J(m));
  ok('…and its structure as a 64-bit hash', /^[0-9a-f]{16}$/.test(m.hash));
  const same = Rf.dHash(night, W, H);
  // the same arrangement in another palette
  const brighter = Rf.dHash(pic((x, y) => (y < 30 ? (Math.floor(x / 8) % 2 ? [70, 20, 90] : [140, 90, 170]) : x < 32 ? [250, 245, 200] : [30, 120, 90])), W, H);
  // another arrangement: a light ground getting darker to the left, a band of stripes low down
  const other = Rf.dHash(pic((x, y) => (y > 34 ? (Math.floor(x / 5) % 2 ? [250, 250, 250] : [20, 20, 20]) : [Math.round((x / W) * 255), Math.round((x / W) * 255), Math.round((x / W) * 255)])), W, H);
  ok('the same structure in other colours is still too close', Rf.tooClose(brighter, same), `${Rf.hamming(brighter, same)}`);
  ok('a different structure is not', !Rf.tooClose(other, same), `${Rf.hamming(other, same)}`);
  ok('a flat field is never “close”', !Rf.tooClose('0000000000000000', '0000000000000000'));
  const lines = Rf.referenceLines([{ asset: 'img1', likes: ['light', 'colour'], words: 'the late sun on the water', avoid: 'the boat itself', measured: m }], { img1: 'dock.jpg' });
  ok('told to the designer: what they like, in their words, what they do not want, what was measured', lines.length === 1 && /they like its light, colour/.test(lines[0]) && /“the late sun on the water”/.test(lines[0]) && /not wanted from it: “the boat itself”/.test(lines[0]) && /dark in key/.test(lines[0]), lines[0]);
  ok('a reference with nothing said about it is not told', Rf.referenceLines([{ asset: 'img2', likes: [], words: ' ', avoid: '' }], {}).length === 0);
  ok('notes held to shape', Rf.normalizeNotes([{ asset: 'img1', likes: ['light', 'bogus'], words: 'x', avoid: '', measured: { ...m, hash: 'not-a-hash' } }, { asset: '../bad' }]).length === 1 && Rf.normalizeNotes([{ asset: 'img1', likes: ['light', 'bogus'] }])[0].likes.join() === 'light');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
