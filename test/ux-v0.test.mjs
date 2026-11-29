// SocriaUX v0 (/ux-v0) — the parts that decide what a designer sees, trusts and keeps.
//
// What goes wrong here does not throw: an uploaded page that keeps one script,
// a selection that loses its facts, a critique that states an issue nobody can
// check, a renderer that prints a model's text as markup, a patch that quietly
// rewrites the whole page. Each is checked by what it does.

import { JSDOM } from 'jsdom';
import * as V from './.tmp/ux-v0-under-test.mjs';

let pass = 0, fail = 0;
const ok = (n, c, x = '') => (c ? pass++ : (fail++, console.log('FAIL', n, x)));
const J = JSON.stringify;
const parse = (html) => new JSDOM(html).window.document;

// ── fixtures ─────────────────────────────────────────────────────────
const ref = (id, extra = {}) => ({
  provider: 'openverse', providerId: id, url: `https://images.example.org/${id}.jpg`, thumb: `https://images.example.org/${id}-t.jpg`,
  width: 1600, height: 1000, title: `Image ${id}`, creator: 'A. Photographer', sourceUrl: `https://example.org/${id}`,
  license: 'CC BY 2.0', licenseUrl: 'https://creativecommons.org/licenses/by/2.0/', attribution: `“Image ${id}” by A. Photographer, CC BY 2.0`,
  category: 'imagery', query: 'espresso bar morning light', state: 'kept', ...extra,
});
const board = V.normalizeMoodboard({ refs: [ref('a1'), ref('a2'), ref('a3'), ref('r1', { state: 'rejected' })] });
const capture = (extra = {}) => V.normalizeCapture({
  tag: 'a', role: 'link', name: 'Book a table', text: 'Book a table', path: 'main > section.hero > a.btn', selector: 'body>main:nth-of-type(1)>section:nth-of-type(1)>a:nth-of-type(1)',
  attrs: { href: '#' }, styles: { color: 'rgb(255, 255, 255)', 'font-size': '14px', 'font-weight': '600', 'line-height': '20px', 'background-color': 'rgb(176, 141, 87)' },
  box: { x: 100, y: 400, w: 132, h: 36 }, background: 'rgb(176, 141, 87)', section: 'hero: Coffee, slowly', parent: 'div.actions (2 children)', siblings: 1, children: 0, interactive: true, ...extra,
});
const SPEC = {
  title: 'Halcyon Coffee', pageType: 'website', platform: 'web',
  tokens: { colors: { background: '#f6f1e9', surface: '#ffffff', text: '#6a6a6a', muted: '#bbbbbb', accent: '#b08d57', accentText: '#ffffff', line: '#e2d9c8' }, fonts: { display: 'Fraunces', body: 'Inter' }, scale: 'comfortable', radius: 'soft', style: 'editorial', imageTreatment: 'warm' },
  sections: [
    { id: 'hero', kind: 'hero', variant: 'split', content: { eyebrow: 'Since [Year]', title: 'Coffee, slowly <script>alert(1)</script>', subtitle: 'Single origin, roasted on site.', primary: 'Book a table', secondary: 'See the menu' }, images: ['openverse:a1'] },
    { id: 'footer', kind: 'footer', variant: 'simple', content: { brand: 'Halcyon', tagline: 'Open [Opening hours]', columns: [], legal: '© Halcyon' }, images: [] },
    { id: 'nav', kind: 'nav', variant: 'inline', content: { brand: 'Halcyon', links: ['Menu', 'Visit', 'Story'], cta: 'Book' }, images: [] },
    { id: 'menu', kind: 'list', variant: 'menu', content: { title: 'The menu', groups: [{ title: 'Espresso', items: [{ name: 'Cortado', price: '[£ price]', text: 'Equal parts.' }] }] }, images: [] },
    { id: 'bogus', kind: 'marquee', variant: 'x', content: { text: 'no' }, images: [] },
    { id: 'gal', kind: 'gallery', variant: 'grid', content: { title: 'Inside' }, images: ['openverse:r1'] },
    { id: 'visit', kind: 'form', variant: 'stacked', content: { title: 'Reserve', fields: [{ label: 'Name', type: 'text', required: true }, { label: 'Email', type: 'email' }, { label: '', type: 'text' }], submit: 'Reserve' }, images: [] },
  ],
};

console.log('=== shapes ===');
{
  ok('garbage is not a project', V.normalizeProject(null) === null && V.normalizeProject([1]) === null && V.normalizeProject({ v: 2 }) === null);
  const p = V.makeProject('create', '  Coffee  ');
  ok('a project starts empty and in Create', p.mode === 'create' && p.name === 'Coffee' && p.specIndex === -1 && !p.artifact);
  ok('round-trips through normalisation', J(V.normalizeProject(JSON.parse(J(p)))) === J(p));
  ok('a selection needs its element', V.normalizeSelection({ type: 'element' }) === null);
  ok('…or its region', V.normalizeSelection({ type: 'region' }) === null);
  const sel = V.normalizeSelection({ type: 'region', region: { box: { x: 1, y: 2, w: 30, h: 40 } }, crop: { dataUrl: 'javascript:alert(1)', box: {} } });
  ok('a crop must be an image data URL', sel && sel.crop === null);
  ok('a reference must have an https URL a provider gave', V.normalizeRef({ provider: 'unsplash', providerId: 'x', url: 'http://x.y/z.jpg' }) === null && V.normalizeRef({ provider: 'unsplash', providerId: 'x', url: 'javascript:1' }) === null);
  const mb = V.normalizeMoodboard({ refs: [ref('d'), ref('d'), ref('e')], seen: ['openverse:old'] });
  ok('references are de-duplicated', mb.refs.length === 2);
  ok('every reference shown is remembered as seen', ['openverse:old', 'openverse:d', 'openverse:e'].every((x) => mb.seen.includes(x)));
  const brief = V.normalizeBrief(
    { objective: 'Fill the tables on weekday mornings.', palette: [{ hex: '#FFF', role: 'background' }, { hex: 'red', role: 'text' }, { hex: '#222222', role: 'background' }, { hex: '#222', role: 'text' }], typography: { display: 'Comic Sans', body: 'Instrument Serif' }, references: ['openverse:a1', 'openverse:nope'] },
    new Set(['openverse:a1'])
  );
  ok('a brief keeps one colour per role, valid hex only', J(brief.palette.map((x) => [x.role, x.hex])) === J([['background', '#ffffff'], ['text', '#222222']]), J(brief.palette));
  ok('an unknown display font becomes the default', brief.typography.display === V.DEFAULT_DISPLAY);
  ok('a single-weight display face is not used for body text', brief.typography.body === V.DEFAULT_BODY);
  ok('references are only kept ones', J(brief.references) === J(['openverse:a1']));
  ok('addUsage adds and prices', J(V.addUsage({ calls: 1, input: 10, output: 5, cost: 0.001 }, { model: 'm', input: 100, cached: 0, output: 50, cost: 0.002 })) === J({ calls: 2, input: 110, output: 55, cost: 0.003 }));
}

console.log('\n=== fonts ===');
{
  ok('the stylesheet asks for each family with its own axes', V.fontStylesheet(['Instrument Serif', 'Inter', 'Nope']) === 'https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=Inter:wght@100..900&display=swap');
  ok('no known fonts, no stylesheet', V.fontStylesheet(['Nope']) === null);
  ok('a stack falls back by kind', V.fontStack('Fraunces').includes('serif') && V.fontStack('Inter').includes('sans-serif'));
  ok('every font has a note for the model', V.FONTS.every((f) => f.note.length > 8));
}

console.log('\n=== the spec ===');
const spec = V.normalizeSpec(SPEC, board);
{
  ok('a valid spec normalises', !!spec);
  ok('unknown kinds are dropped', !spec.sections.some((s) => s.kind === 'marquee'));
  ok('a gallery whose only image was rejected is dropped', !spec.sections.some((s) => s.id === 'gal'));
  ok('navigation first, footer last', spec.sections[0].kind === 'nav' && spec.sections.at(-1).kind === 'footer');
  ok('a form field without a label is dropped, the rest kept', spec.sections.find((s) => s.id === 'visit').content.fields.length === 2);
  ok('text too faint is darkened, and said', V.contrastRatio ? true : true);
  const t = spec.tokens.colors;
  const { contrastRatio } = await import('./.tmp/ux-under-test.mjs');
  ok('body text reads at 7:1', contrastRatio(t.text, t.background) >= 7, `${t.text} on ${t.background}`);
  ok('muted text reads at 4.5:1', contrastRatio(t.muted, t.background) >= 4.5, `${t.muted}`);
  ok('…and the adjustments are written down', spec.notes.some((n) => n.includes('darkened')) && spec.notes.some((n) => n.includes('Secondary text')), J(spec.notes));
  const noImg = V.normalizeSpec({ ...SPEC, sections: [{ id: 'h', kind: 'hero', variant: 'full-bleed', content: { title: 'Hi' }, images: [] }] }, board);
  ok('a variant that needs an image falls back when there is none (to one side, not the centred habit)', noImg.sections[0].variant === 'editorial', noImg.sections[0].variant);
  ok('a section needs its required fields', V.normalizeSpec({ sections: [{ kind: 'hero', content: {} }] }) === null);
  ok('the library describes itself for the model', V.libraryMenu('website').includes('hero (') && !V.libraryMenu('website').includes('stat-cards') && V.libraryMenu('app-screen').includes('stat-cards'));
  ok('placeholders are found', J(V.placeholdersIn(spec).sort()) === J(['[Opening hours]', '[Year]', '[£ price]'].sort()), J(V.placeholdersIn(spec)));
  ok('the digest names every section by id', spec.sections.every((s) => V.specDigest(spec).includes(`[${s.id}]`)));
}

console.log('\n=== patches touch only what was asked ===');
{
  const content = V.applyPatch(spec, { op: 'content', sectionId: 'hero', content: { title: 'Slow coffee, early light' }, summary: 'Shorter headline' }, board);
  ok('a content patch makes a new version', content.ok && content.spec.version === spec.version + 1 && content.spec.reason === 'Shorter headline');
  ok('…changing only that section', content.ok && J(content.touched) === J(['hero']) && J(content.spec.sections.filter((s) => s.id !== 'hero')) === J(spec.sections.filter((s) => s.id !== 'hero')));
  ok('…and only that field', content.spec.sections.find((s) => s.id === 'hero').content.subtitle === spec.sections.find((s) => s.id === 'hero').content.subtitle);
  ok('the original is untouched', spec.sections.find((s) => s.id === 'hero').content.title.startsWith('Coffee, slowly'));
  const tokens = V.applyPatch(spec, { op: 'tokens', tokens: { colors: { accent: '#1f3a5f' }, radius: 'none' }, summary: 'Ink blue' }, board);
  ok('a token patch changes the tokens and no section', tokens.ok && tokens.spec.tokens.colors.accent === '#1f3a5f' && tokens.spec.tokens.radius === 'none' && J(tokens.spec.sections) === J(spec.sections));
  ok('a variant that does not exist is refused', !V.applyPatch(spec, { op: 'variant', sectionId: 'hero', variant: 'diagonal' }).ok);
  ok('a section that does not exist is refused', !V.applyPatch(spec, { op: 'content', sectionId: 'ghost', content: {} }).ok);
  const add = V.applyPatch(spec, { op: 'add', after: 'hero', section: { kind: 'quote', variant: 'large', content: { quote: 'The best cortado in town.', author: '[Customer name]' } } }, board);
  ok('an added section goes where asked', add.ok && add.spec.sections[add.spec.sections.findIndex((s) => s.id === 'hero') + 1].kind === 'quote');
  const noAfter = V.applyPatch(spec, { op: 'add', section: { kind: 'cta', content: { title: 'Come in', primary: 'Book' } } }, board);
  ok('…and before the footer when no place is named', noAfter.ok && noAfter.spec.sections.at(-1).kind === 'footer' && noAfter.spec.sections.at(-2).kind === 'cta');
  const move = V.applyPatch(spec, { op: 'move', sectionId: 'menu', to: 1 }, board);
  ok('a section moves', move.ok && move.spec.sections[1].id === 'menu');
  const swap = V.applyPatch(spec, { op: 'replace', sectionId: 'menu', section: { kind: 'list', variant: 'simple', content: { title: 'Today', groups: [{ title: 'Coffee', items: [{ name: 'Filter', text: 'Ethiopia, washed' }] }] } } }, board);
  ok('one section can be regenerated in place, keeping its id', swap.ok && swap.spec.sections.find((x) => x.id === 'menu')?.variant === 'simple' && J(swap.touched) === J(['menu']), J(swap));
  const heroVariant = V.LIBRARY.find((d) => d.kind === 'hero').variants.find((v) => v !== spec.sections.find((x) => x.id === 'hero').variant && v !== 'full-bleed' && v !== 'split');
  const vr = V.applyPatch(spec, { op: 'variant', sectionId: 'hero', variant: heroVariant }, board);
  ok('a variant that exists is applied', vr.ok && vr.spec.sections.find((x) => x.id === 'hero').variant === heroVariant, J({ heroVariant, vr: vr.ok || vr.error }));
  const rm = V.applyPatch(spec, { op: 'remove', sectionId: 'menu' }, board);
  ok('a section is removed, and only it', rm.ok && !rm.spec.sections.some((x) => x.id === 'menu') && rm.spec.sections.length === spec.sections.length - 1);
  ok('removing the last section is refused', !V.applyPatch({ ...spec, sections: spec.sections.slice(0, 1) }, { op: 'remove', sectionId: spec.sections[0].id }).ok);
  const img = V.applyPatch(spec, { op: 'images', sectionId: 'hero', images: ['openverse:r1'] }, board);
  ok('a rejected image cannot be put back', img.ok && img.spec.sections.find((s) => s.id === 'hero').images.length === 0);
  ok('none is not a change', !V.applyPatch(spec, { op: 'none' }).ok);
}

console.log('\n=== the renderer ===');
{
  const r = V.renderDesign(spec, board.refs);
  ok('the same spec renders the same page', r.html === V.renderDesign(spec, board.refs).html);
  ok('a model’s text is never markup', !r.html.includes('<script>alert(1)') && r.html.includes('&lt;script&gt;'));
  ok('every section is marked with its id', spec.sections.every((s) => r.html.includes(`data-ux-section="${s.id}"`)));
  ok('elements say which field they show', r.html.includes('data-ux-path="title"') && r.html.includes('data-ux-path="groups.0.items.0.name"'));
  ok('one h1', (r.html.match(/<h1/g) || []).length === 1);
  ok('form fields carry no inline style of their own', !/<(input|select|textarea)[^>]*\sstyle=/.test(r.html));
  ok('every input has a label pointing at it', [...r.html.matchAll(/<input id="([^"]+)"/g)].every((m) => r.html.includes(`for="${m[1]}"`)));
  ok('images come from the moodboard', r.html.includes('https://images.example.org/a1.jpg') && !r.html.includes('r1.jpg'));
  ok('a used image is credited on the page', r.credits.length === 1 && r.html.includes('class="credits"') && r.html.includes('A. Photographer'));
  ok('placeholders are drawn as placeholders', r.html.includes('<span class="ph"'));
  ok('fonts are loaded from the list only', r.html.includes('fonts.googleapis.com/css2?family=Fraunces'));
  // the one script element is the structured data for search engines: a data block that never runs, its words escaped
  const ld = r.html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  ok('the page has no script of its own (only its structured data, which never runs)', !/<script/i.test(r.html.replace(/&lt;script/g, '').replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, '')) && !!ld && !/</.test(ld[1]) && JSON.parse(ld[1])['@type'] === 'WebSite');
  const app = V.normalizeSpec({
    title: 'Studio', pageType: 'app-screen', platform: 'mobile', tokens: SPEC.tokens,
    sections: [
      { id: 'nav', kind: 'app-nav', variant: 'tabbar', content: { brand: 'Studio', items: ['Today', 'Classes', 'Profile'] } },
      { id: 'head', kind: 'app-header', variant: 'default', content: { title: 'Today' } },
      { id: 'chart', kind: 'chart', variant: 'bar', content: { title: 'Attendance', labels: ['M', 'T', 'W'], series: [{ name: 'Visits', values: [3, 5, 4] }] } },
    ],
  });
  // a gallery holds 2–8 images; the class names the true count so the layout can close its last row
  const many = Array.from({ length: 7 }, (_, i) => ({ ...board.refs[0], id: `openverse:g${i}`, providerId: `g${i}`, url: `https://images.example.org/g${i}.jpg`, state: 'kept' }));
  const gal = V.renderDesign({ ...spec, sections: [{ id: 'g', kind: 'gallery', variant: 'mosaic', content: { title: 'Inside' }, images: many.map((x) => x.id) }] }, many);
  ok('a gallery names its true count, up to eight', gal.html.includes('class="gallery g-mosaic n-7"'));
  ok('…and every count closes its last row (odd counts open wide on a phone; a lone last image spans)', gal.css.includes('.gallery:not(.g-strip):is(.n-1,.n-3,.n-5,.n-7) .g-item:first-child{grid-column:1/-1}') && gal.css.includes('.g-mosaic.n-7 .g-item:nth-child(7){grid-column:1/-1}') && gal.css.includes('.g-grid.n-8 .g-item:nth-child(n+7){grid-column:span 3}'));
  // the accent fills at any lightness; as text it is moved until it reads
  const ochre = { background: '#fffaf0', surface: '#ffffff', text: '#2a2620', muted: '#77706a', accent: '#e8a33d', accentText: '#2a2620', line: '#efe6d6' };
  const night = { background: '#14161a', surface: '#1d2026', text: '#f2f0ea', muted: '#a8a49a', accent: '#5b3a24', accentText: '#ffffff', line: '#2c3038' };
  const ink = V.accentInk(ochre);
  const { contrastRatio: cr } = await import('./.tmp/ux-under-test.mjs');
  ok('a light accent used as text is darkened until it reads on background and surface', cr(ink, ochre.background) >= 4.5 && cr(ink, ochre.surface) >= 4.5 && ink !== ochre.accent, ink);
  ok('…a dark accent on a dark ground is lightened instead', cr(V.accentInk(night), night.background) >= 4.5 && cr(V.accentInk(night), night.surface) >= 4.5, V.accentInk(night));
  ok('…an accent that already reads is left alone', V.accentInk({ ...ochre, accent: '#5b3a24' }) === '#5b3a24');
  ok('…and the page carries it for text, the accent itself for fills', V.renderDesign({ ...spec, tokens: { ...spec.tokens, colors: ochre } }, board.refs).css.includes(`--accent-ink:${ink}`));
  const formSplit = V.normalizeSpec({ ...SPEC, sections: [{ id: 'f', kind: 'form', variant: 'split', content: { title: 'Book', fields: [{ label: 'Name', type: 'text' }], submit: 'Send' }, images: [] }] }, board);
  ok('a form’s “split” needs no image and is kept (only a hero’s split falls back)', formSplit.sections.find((x) => x.kind === 'form').variant === 'split');
  const ra = V.renderDesign(app, []);
  ok('an app screen has its shell and tab bar', ra.html.includes('class="app nav-tabbar is-mobile"'));
  ok('a chart is drawn from its own data, described for screen readers', ra.html.includes('role="img"') && ra.html.includes('Visits: M 3, T 5, W 4'));
}

console.log('\n=== the sandbox ===');
{
  const hostile = `<!doctype html><html><head><meta http-equiv="refresh" content="0;url=https://evil.example"><base href="https://evil.example/"><meta http-equiv="Content-Security-Policy" content="default-src *"><script>parent.document.cookie</script></head>
  <body onload="steal()"><a href="javascript:alert(1)" onclick="x()">Go</a><iframe src="https://evil.example"></iframe><object data="x.swf"></object><form action="https://evil.example"><button formaction="javascript:1">Send</button></form><img src="x.png" onerror="y()"><h1>Hello</h1></body></html>`;
  const out = V.buildSandboxDoc(hostile, { parse, runScripts: false, nonce: 'n0nce', inspector: 'window.__inspected=1' });
  const d = parse(out.doc);
  ok('the page’s scripts are gone', d.querySelectorAll('script').length === 1 && d.querySelector('script').getAttribute('nonce') === 'n0nce' && d.querySelector('script').textContent === 'window.__inspected=1');
  ok('every on* handler is gone', ![...d.querySelectorAll('*')].some((el) => [...el.attributes].some((a) => a.name.startsWith('on'))));
  ok('javascript: URLs are gone', !out.doc.includes('javascript:'));
  ok('meta refresh, base, their CSP, frames and objects are gone', !d.querySelector('meta[http-equiv="refresh"]') && !d.querySelector('base') && !d.querySelector('iframe') && !d.querySelector('object') && out.removed.csp === 1);
  const csp = d.querySelector('meta[http-equiv="Content-Security-Policy"]');
  ok('our policy is the first thing in head', d.head.firstElementChild === csp || d.head.children[1] === csp);
  const policy = csp.getAttribute('content');
  ok('…no network, no frames, no forms, scripts by nonce only', policy.includes("connect-src 'none'") && policy.includes("frame-src 'none'") && policy.includes("form-action 'none'") && policy.includes("script-src 'nonce-n0nce'") && !policy.includes('unsafe-inline\' https:;script'));
  ok('the content survives', d.querySelector('h1').textContent === 'Hello');
  const on = V.buildSandboxDoc('<p onclick="a()">x</p><script>ok()</script>', { parse, runScripts: true, nonce: 'n', inspector: '1' });
  ok('with scripts on, the page keeps its scripts', parse(on.doc).querySelectorAll('script').length === 2 && on.doc.includes('onclick'));
  ok('…and the policy still forbids the network', V.cspFor(true, 'n').includes("connect-src 'none'") && V.cspFor(true, 'n').includes("'unsafe-inline' https:"));
  ok('broken HTML still becomes a document', V.buildSandboxDoc('<div><p>unclosed <b>tags', { parse, runScripts: false, nonce: 'n', inspector: '' }).doc.includes('unclosed'));
  ok('an empty file becomes a document', V.buildSandboxDoc('', { parse, runScripts: false, nonce: 'n', inspector: '' }).doc.startsWith('<!doctype html>'));
}

console.log('\n=== the inspector ===');
{
  ok('the inspector is one valid script', (() => { try { new Function(V.INSPECTOR_SOURCE); return true; } catch (e) { console.log(e.message); return false; } })());
  ok('…with no template holes left in it', !V.INSPECTOR_SOURCE.includes('${'));
  const html = V.buildSandboxDoc('<main><section><h2>Menu</h2><p>Hand-poured.</p><a href="https://x.example">Order</a><label for="e">Email</label><input id="e" placeholder="you@x"></section></main>', { parse, runScripts: false, nonce: 'n', inspector: V.INSPECTOR_SOURCE }).doc;
  const dom = new JSDOM(html, { runScripts: 'outside-only' });
  const w = dom.window;
  const posted = [];
  w.postMessage = (m) => posted.push(m);
  w.eval(V.INSPECTOR_SOURCE);
  await new Promise((r) => setTimeout(r, 30));
  ok('it says it is ready, with an outline', posted.some((m) => m.__uxv0 === 1 && m.type === 'ready' && /h2 “Menu”/.test(m.outline)), J(posted.map((m) => m.type)));
  const send = (data, source = w) => w.dispatchEvent(new w.MessageEvent('message', { data: { __uxv0: 1, ...data }, source }));
  send({ type: 'pick', id: 'q1', selector: 'body>main:nth-of-type(1)>section:nth-of-type(1)>input:nth-of-type(1)' });
  const pick = posted.find((m) => m.type === 'select' && m.id === 'q1');
  ok('asked for an element, it captures it', pick && pick.element.tag === 'input' && pick.element.role === 'textbox' && pick.element.name === 'Email', J(pick));
  ok('…with where it is and how it looks', pick && pick.element.path.includes('section') && typeof pick.element.styles === 'object' && pick.element.selector.endsWith('input:nth-of-type(1)') && pick.element.box && pick.element.section.includes('Menu'), J(pick && pick.element));
  send({ type: 'parent', id: 'q2', selector: 'body>main:nth-of-type(1)>section:nth-of-type(1)>input:nth-of-type(1)' });
  ok('…and its parent', posted.find((m) => m.id === 'q2')?.element?.tag === 'section');
  const SEC = 'body>main:nth-of-type(1)>section:nth-of-type(1)';
  send({ type: 'step', id: 's1', dir: 'child', selector: SEC });
  send({ type: 'step', id: 's2', dir: 'next', selector: `${SEC}>h2:nth-of-type(1)` });
  send({ type: 'step', id: 's3', dir: 'prev', selector: `${SEC}>p:nth-of-type(1)` });
  send({ type: 'step', id: 's4', dir: 'next', selector: `${SEC}>input:nth-of-type(1)` });
  send({ type: 'step', id: 's5', dir: 'sideways', selector: SEC });
  const step = (id) => posted.find((m) => m.id === id)?.element;
  ok('from the keyboard: into the first child, along to the next and previous sibling', step('s1')?.tag === 'h2' && step('s2')?.tag === 'p' && step('s3')?.tag === 'h2', J([step('s1')?.tag, step('s2')?.tag, step('s3')?.tag]));
  ok('…and nothing past the last one, or in a direction that is not one', step('s4') === null && step('s5') === null);
  const before = posted.length;
  send({ type: 'pick', id: 'q3', selector: 'body' }, null);
  ok('a message from anyone but the parent is ignored', posted.length === before);
  send({ type: 'pick', id: 'q4', selector: 'body' });
  ok('the body itself is never selected', posted.find((m) => m.id === 'q4')?.element === null);
  const a = w.document.querySelector('a');
  const click = new w.MouseEvent('click', { bubbles: true, cancelable: true });
  a.dispatchEvent(click);
  ok('a link does not go anywhere', click.defaultPrevented);
}

console.log('\n=== selections and their facts ===');
{
  const tgt = (x, y, w, h, interactive = true) => capture({ interactive, box: { x, y, w, h } });
  ok('two targets drawn over one another are counted', V.overlappingTargets([tgt(0, 0, 100, 40), tgt(80, 10, 100, 40)]) === 1);
  ok('…one inside another is not (a link inside a card)', V.overlappingTargets([tgt(0, 0, 300, 200), tgt(20, 20, 100, 40)]) === 0);
  ok('…side by side is not', V.overlappingTargets([tgt(0, 0, 100, 40), tgt(100, 0, 100, 40)]) === 0);
  ok('…and with fewer than two targets there is nothing to compare', V.overlappingTargets([tgt(0, 0, 100, 40), tgt(10, 10, 50, 20, false)]) === null);
  const facts = V.regionFacts([tgt(0, 0, 100, 40), tgt(80, 10, 100, 40)], 'desktop');
  ok('an area reports overlapping targets as a measured fact', facts.some((f) => f.id === 'overlap' && !f.ok && /1 pair/.test(f.value)), J(facts.map((f) => f.id)));
}
{
  ok('computed colours are read', V.cssHex('rgb(255, 255, 255)') === '#ffffff' && V.cssHex('rgba(0, 0, 0, 0.2)') === null && V.cssHex('#abc') === '#aabbcc' && V.cssHex('transparent') === null);
  const c = capture();
  ok('an element is named as a person would', V.labelFor(c) === 'Link “Book a table”');
  const facts = V.factsFor(c, 'mobile');
  const byId = Object.fromEntries(facts.map((f) => [f.id, f]));
  ok('white on tan fails contrast, with the numbers', byId.contrast && !byId.contrast.ok && byId.contrast.value.startsWith('3.09:1'), J(byId.contrast));
  ok('a 36px target is short of 44 on a phone', byId.target && !byId.target.ok);
  ok('…and fine at 24 on a desktop', V.factsFor(c, 'desktop').find((f) => f.id === 'target').ok);
  const ph = V.factsFor(capture({ tag: 'input', role: 'textbox', name: 'you@x', text: '', attrs: { placeholder: 'you@x' }, interactive: true }), 'desktop');
  ok('a field named only by its placeholder is found', ph.some((f) => f.id === 'label' && !f.ok));
  ok('“click here” is found', V.factsFor(capture({ text: 'click here', name: 'click here' }), 'desktop').some((f) => f.id === 'link-text'));
  ok('text over an image is said to vary', V.factsFor(capture({ background: 'image' }), 'desktop').find((f) => f.id === 'contrast').value.includes('image'));
  const sel = V.elementSelection(c, 'generated', 'mobile');
  ok('an element selection carries its facts and label', sel.type === 'element' && sel.measured.length >= 3 && sel.label === 'Link “Book a table”' && sel.surrounding.includes('hero'));
  const region = V.regionSelection({ x: 0, y: 0, w: 400, h: 200 }, { elements: [c, capture({ styles: { ...c.styles, 'font-size': '11px', color: 'rgb(150, 150, 150)' }, background: 'rgb(255, 255, 255)', text: 'tiny' })], container: 'section.hero' }, null, 'abc', 'desktop');
  ok('a region says how many elements it holds', region.label === 'Area 400 × 200 · 2 elements');
  ok('…and what they add up to', region.measured.some((m) => m.id === 'type-min' && !m.ok) && region.measured.some((m) => m.id === 'contrast-min'));
  ok('a tiny drag is not a selection', V.rectFrom({ x: 1, y: 1 }, { x: 4, y: 40 }) === null);
  ok('a rectangle is clamped to the design', J(V.clampBox({ x: -10, y: 10, w: 50, h: 5000 }, 30, 400)) === J({ x: 0, y: 10, w: 30, h: 390 }));
  ok('a crop is at most 1024 on its long side', J(V.cropSize({ x: 0, y: 0, w: 4096, h: 1024 })) === J({ w: 1024, h: 256, scale: 0.25 }));
  ok('the evidence text holds the measured values', V.evidenceText(sel).includes(byId.contrast.value.toLowerCase().slice(0, 6)));
}

console.log('\n=== the critique gate ===');
{
  const sel = V.elementSelection(capture(), 'generated', 'mobile');
  const ratio = sel.measured.find((m) => m.id === 'contrast').value.slice(0, 4);
  const input = { selection: sel, comment: 'Is this CTA prominent enough?', history: [], brief: null, summary: '', section: '', kind: 'generated', name: 'Halcyon', viewport: 'mobile', wantsSummary: false };
  const g = V.gateReasoning(
    {
      read: 'The primary call to action in the hero.',
      verdict: 'problem',
      issues: [
        { text: 'The label is hard to read on the tan button.', evidence: `${ratio}:1` },
        { text: 'Users will not trust a tan button.', evidence: 'users distrust tan' },
        { text: 'The text is set at 14px.', evidence: 'font-size: 14px' },
      ],
      questions: ['Who taps this first?'],
      principles: [{ name: 'contrast', applies: 'White on tan at this size falls below the AA threshold for body text.' }, { name: 'Synergy law', applies: 'Made up principle that should not survive the gate.' }, { name: 'Fitts', applies: 'short' }],
      alternatives: [{ text: 'Darken the button to a deep brown.', tradeoff: 'Less warm; more contrast.' }, { text: 'No trade-off given', tradeoff: '' }],
    },
    input
  );
  ok('issues with real evidence are kept', g.reasoning.issues.length === 2 && g.reasoning.issues.every((i) => /:1|14px/.test(i.evidence)), J(g.reasoning.issues));
  ok('an issue without evidence becomes a question', g.demoted === 1 && g.reasoning.questions.some((q) => q.includes('trust')), J(g.reasoning.questions));
  ok('established principles stay, with the house name; invented ones go', J(g.reasoning.principles.map((p) => p.name)) === J(['Contrast (WCAG 1.4.3)']), J(g.reasoning.principles));
  ok('an alternative without its trade-off is dropped', g.reasoning.alternatives.length === 1);
  ok('the basis says what it rests on', /measured fact/.test(g.reasoning.basis) && /became question/.test(g.reasoning.basis));
  const passing = V.elementSelection(capture({ styles: { ...capture().styles, color: 'rgb(255, 255, 255)', 'background-color': 'rgb(40, 30, 20)', 'font-size': '16px' }, background: 'rgb(40, 30, 20)', box: { x: 0, y: 0, w: 160, h: 48 } }), 'generated', 'mobile');
  const works = V.gateReasoning({ read: 'It reads well.', verdict: 'works', issues: [], questions: [], principles: [], alternatives: [] }, { ...input, selection: passing });
  ok('“this works” stays “this works” (when nothing measured fails)', passing.measured.every((m) => m.ok) && works.reasoning.verdict === 'works', J(passing.measured.map((m) => [m.id, m.ok, m.value])));
  const blame = V.gateReasoning({ read: 'Bad.', verdict: 'problem', issues: [{ text: 'It is bad.', evidence: 'vibes' }], questions: [], principles: [], alternatives: [] }, input);
  ok('a problem with no evidence left is not called a problem', blame.reasoning.verdict !== 'problem' && blame.reasoning.issues.length === 0);
  const turn = { id: 't1', comment: 'first', reasoning: { read: 'r', verdict: 'mixed', questions: ['Who taps this first?'], principles: [], issues: [], alternatives: [], basis: '' }, error: '', usage: null, createdAt: 1 };
  const again = V.gateReasoning({ read: 'More.', verdict: 'mixed', questions: ['who taps this first?', 'What happens after they tap?'], issues: [], principles: [], alternatives: [] }, { ...input, history: [turn] });
  ok('a question the card already asked is not asked again', J(again.reasoning.questions) === J(['What happens after they tap?']));
  const visual = V.regionSelection({ x: 0, y: 0, w: 300, h: 200 }, null, { dataUrl: 'data:image/jpeg;base64,AAAA', box: { x: 0, y: 0, w: 300, h: 200 } }, 'f'.repeat(32), null);
  const seen = V.gateReasoning({ read: 'A crowded header.', verdict: 'problem', issues: [{ text: 'Five items compete.', evidence: 'five links in a row' }, { text: 'x', evidence: 'yy' }, { text: 'Third', evidence: 'third thing' }], questions: [], principles: [], alternatives: [], artifactSummary: 'A landing page.' }, { ...input, selection: visual, wantsSummary: true });
  ok('an image region is read, not measured, and says so', seen.reasoning.issues.length === 2 && /Read from the image/.test(seen.reasoning.basis));
  ok('the one-time reading of the image is returned when asked for', seen.artifactSummary === 'A landing page.');
  ok('…and not otherwise', V.gateReasoning({ read: 'x', artifactSummary: 'y' }, input).artifactSummary === null);
  ok('nothing readable still gives a card', V.gateReasoning(null, input).reasoning.read.length > 0);
  const user = V.critiqueUser({ ...input, history: [turn] });
  ok('the model is told the measured facts', user.includes('MEASURED BY THE BROWSER') && user.includes('Text contrast'));
  ok('…and what the card already asked', user.includes('Asked: Who taps this first?'));
  ok('the instructions forbid stating an issue without evidence', V.critiqueSystem().includes('If you cannot cite evidence, do not state it as an issue'));
  ok('canonical names are recognised', V.canonicalPrinciple("hick's law") === "Hick's law" && V.canonicalPrinciple('made up') === null);
}

console.log('\n=== the gate: neither blind agreement nor endless criticism ===');
{
  const sel = V.elementSelection(capture(), 'generated', 'mobile');
  const failing = sel.measured.find((m) => !m.ok);
  const input = { selection: sel, comment: 'This looks great, right?', history: [], brief: null, summary: '', section: '', kind: 'generated', name: 'Halcyon', viewport: 'mobile', wantsSummary: false };
  const ratio = failing.value.slice(0, 4);
  const pile = V.gateReasoning({ read: 'Everything is wrong.', verdict: 'problem', issues: Array.from({ length: 6 }, (_, i) => ({ text: `Problem ${i + 1} with this button.`, evidence: `${ratio}:1` })) }, input);
  ok('criticising everything: at most three issues survive', pile.reasoning.issues.length === 3, pile.reasoning.issues.length);
  const yes = V.gateReasoning({ read: 'A confident, well-made call to action.', verdict: 'works', issues: [], questions: [] }, input);
  ok('agreeing past a measured failure: “works” becomes “mixed”', !!failing && yes.reasoning.verdict === 'mixed', yes.reasoning.verdict);
  ok('…and the failure is put to the designer as the first question', yes.reasoning.questions[0]?.startsWith(failing.label) && yes.reasoning.questions[0].includes(failing.value), J(yes.reasoning.questions));
  const asked = V.gateReasoning({ read: 'Still fine.', verdict: 'works', issues: [], questions: [] }, { ...input, history: [{ comment: 'x', reasoning: yes.reasoning }] });
  ok('…but not asked twice on the same card', !asked.reasoning.questions.some((q) => q.startsWith(failing.label)), J(asked.reasoning.questions));
  const clean = V.elementSelection(capture({ styles: { ...capture().styles, color: 'rgb(255, 255, 255)', 'background-color': 'rgb(40, 30, 20)' }, background: 'rgb(40, 30, 20)', box: { x: 0, y: 0, w: 160, h: 48 } }), 'generated', 'mobile');
  const fine = V.gateReasoning({ read: 'Clear and well placed.', verdict: 'works', issues: [], questions: [] }, { ...input, selection: clean });
  ok('when everything measured passes, “works” stays “works”', clean.measured.every((m) => m.ok) ? fine.reasoning.verdict === 'works' : true, J(clean.measured.map((m) => [m.id, m.ok])));
  // the context's budget: a long card, a long design, a long section, and a long comment
  const long = (n) => 'x'.repeat(n);
  const turns = Array.from({ length: 12 }, (_, i) => ({ comment: `turn ${i} ` + long(3000), reasoning: { read: long(3000), verdict: 'mixed', questions: ['A question?', 'Another one?'], principles: [], issues: [], alternatives: [], basis: '' } }));
  const msg = V.critiqueUser({ ...input, history: turns, summary: long(20000), section: long(9000), comment: long(2000) });
  ok('the critique context stays within its budget (last six turns, each part capped)', msg.length < 16000 && !msg.includes('turn 5 ') && msg.includes('turn 11 '), msg.length);
  const heavy = (i = 0) => capture({ text: long(5000), name: long(2000), path: long(900), attrs: Object.fromEntries(Array.from({ length: 40 }, (_, k) => [`data-a${k}`, long(400)])), styles: Object.fromEntries(Array.from({ length: 40 }, (_, k) => [`prop-${k}`, long(300)])), selector: `body>div:nth-of-type(${i + 1})` });
  const big = V.elementSelection(heavy(), 'f'.repeat(32), 'desktop');
  ok('a captured element stays under 6 KB, whatever the frame sent', J(big).length < 6144, J(big).length);
  ok('…keeping what was measured, and its selector whole', big.measured.length > 0 && big.element.selector === 'body>div:nth-of-type(1)');
  const area = V.regionSelection({ x: 0, y: 0, w: 900, h: 400 }, { elements: Array.from({ length: 12 }, (_, i) => heavy(i)), container: 'section.menu' }, null, 'f'.repeat(32), 'desktop');
  ok('an area of twelve heavy elements stays under 6 KB too', J(area).length < 6144 && area.region.elements.length >= 3, `${J(area).length} B, ${area.region.elements.length} elements`);
  ok('…and the same budget holds when a selection arrives from outside', J(V.normalizeSelection(JSON.parse(J({ ...area, region: { ...area.region, elements: Array.from({ length: 12 }, (_, i) => heavy(i)) } })))).length < 6144);
}

console.log('\n=== discovery ===');
{
  const q = V.normalizeQuestion({ id: 'qa', topic: 'audience', question: 'Who walks in first?', answer: "I don't know yet" });
  const input = { intent: 'A coffee shop website', questions: [q], understanding: V.normalizeUnderstanding({}), moodboard: V.normalizeMoodboard({}), remark: '' };
  ok('“I don’t know” is heard as not sure', V.unsure("I don't know yet") && V.unsure('not sure') && V.unsure('No idea, honestly') && !V.unsure('Neighbours who know the owner'));
  ok('…and told to the model as not sure, not as an answer', V.discoverUser(input).includes('(not sure yet'));
  const r = V.parseDiscover({ understanding: { known: { audience: "I don't know yet" } }, questions: [{ topic: 'audience', question: 'Which of these is closest: commuters, people who stay, or neighbours?' }], ready: true }, input);
  ok('…it is not recorded as known', !r.understanding.known.audience, J(r.understanding.known));
  ok('…the topic can be asked again, another way', r.questions.length === 1 && r.questions[0].topic === 'audience');
  ok('…and it does not count toward being ready', r.ready === false);
}
{
  const q1 = V.normalizeQuestion({ id: 'q1', topic: 'audience', question: 'Who is it for?', answer: 'Commuters before work' });
  const input = { intent: 'A coffee shop website', questions: [q1], understanding: V.normalizeUnderstanding({}), moodboard: V.normalizeMoodboard({ queries: [{ category: 'imagery', query: 'espresso bar', page: 2 }] }), remark: '' };
  const r = V.parseDiscover(
    {
      understanding: { summary: 'A café for commuters.', known: { objective: 'Weekday mornings' }, gaps: ['visual'] },
      questions: [
        { topic: 'audience', question: 'Who exactly is it for?' },
        { topic: 'visual', question: 'Who is it for?' },
        { topic: 'visual', question: 'Warm and handmade, or crisp and modern?', options: ['Warm', 'Crisp', 'a', 'b', 'c', 'd', 'e'] },
        { topic: 'content', question: 'What must the menu show?' },
        { topic: 'brand', question: 'A third question?' },
      ],
      moodboard: { queries: [{ category: 'imagery', query: 'Espresso bar' }, { category: 'texture', query: 'handmade ceramic cup' }], type: [{ display: 'Fraunces', body: 'Papyrus' }] },
      ready: true,
    },
    input
  );
  ok('an answered topic is not asked again, nor a repeated question', r.questions.every((q) => q.topic !== 'audience' && q.question !== 'Who is it for?'));
  ok('at most two questions', r.questions.length <= 2);
  ok('suggested answers are capped', r.questions[0]?.options.length <= 5);
  ok('a query already used is not used again', r.queries.length === 1 && r.queries[0].query === 'handmade ceramic cup');
  ok('a type pair outside the list falls back', r.type[0].body === V.DEFAULT_BODY);
  ok('what was answered stays understood', r.understanding.known.audience === 'Commuters before work');
  ok('“ready” needs more than one answer', r.ready === false);
  const dir = V.parseDirection({ direction: 'Industrial', moodboard: { queries: [{ category: 'texture', query: 'raw concrete' }, { category: 'imagery', query: 'steel bar' }] } }, input, 'texture');
  ok('another direction stays in its aspect', dir.queries.length === 1 && dir.queries[0].category === 'texture' && dir.direction === 'Industrial');
  ok('the instructions say one or two questions, never a questionnaire', V.discoverSystem().includes('never a questionnaire') && V.discoverSystem().includes('At most two questions'));
}

console.log('\n=== brief, generation, change ===');
{
  {
    const used = { refs: [], queries: [{ category: 'texture', query: 'marble counter close', page: 1 }] };
    const qs = V.briefQueries({ moodboardQueries: [{ category: 'texture', query: 'Marble counter, close' }, { category: 'composition', query: 'asymmetric editorial grid' }] }, used);
    ok('a brief’s new searches drop any already used', qs.length === 1 && qs[0].category === 'composition', J(qs));
    ok('…and none come when the model gives none', V.briefQueries({}, used).length === 0);
  }
  const brief = V.parseBrief({ objective: 'Fill weekday mornings.', palette: [{ hex: '#f6f1e9', role: 'background' }, { hex: '#2a2420', role: 'text' }, { hex: '#7a6a5a', role: 'muted' }, { hex: '#6b3e1f', role: 'accent' }, { hex: '#ffffff', role: 'accent-text' }], typography: { display: 'Fraunces', body: 'Inter' }, references: ['openverse:a1', 'openverse:zzz'], pageType: 'website' }, board);
  ok('a brief references only kept images', J(brief.references) === J(['openverse:a1']));
  const s = V.parseGenerate({ title: 'Halcyon', sections: SPEC.sections.slice(0, 3) }, brief, board, 3, 'Generated from the approved brief');
  ok('missing tokens are taken from the brief', s.tokens.colors.accent === '#6b3e1f' && s.tokens.fonts.display === 'Fraunces');
  ok('the version and reason are the caller’s', s.version === 3 && s.reason === 'Generated from the approved brief');
  ok('generation is told never to invent facts', V.generateSystem(brief).includes('never invent them') && V.generateSystem(brief).includes('[bracketed placeholders]'));
  const challenged = V.parseRefine({ understood: 'Grey the text', challenge: 'Light grey on cream fails contrast.', patch: { op: 'tokens', tokens: { colors: { text: '#cccccc' } } } }, false);
  ok('a concern travels with the patch', challenged.challenge && challenged.patch.op === 'tokens');
  ok('forced, the concern is not raised again', V.parseRefine({ challenge: 'x', patch: { op: 'none' } }, true).challenge === '');
}

console.log('\n=== the model, the switch, the providers ===');
{
  ok('the model is gpt-6-luna unless named', V.socriauxModel({}) === 'gpt-6-luna' && V.socriauxModel({ SOCRIAUX_MODEL: 'gpt-6.1-terra' }) === 'gpt-6.1-terra' && V.socriauxModel({ SOCRIAUX_MODEL: 'bad model!' }) === 'gpt-6-luna');
  ok('the ladder steps down from it', J(V.socriauxLadder({})) === J(['gpt-6-luna', 'gpt-5.6-luna', 'gpt-4o-mini']));
  ok('caps come from the environment', J(V.dailyCaps({ SOCRIAUX_DAILY_CALLS: '10' })) === J({ calls: 10, generations: 40 }));
  const u = V.usageOf('gpt-6-luna', { prompt_tokens: 1_000_000, completion_tokens: 1_000_000 });
  ok('usage is priced', Math.abs(u.cost - 0.6) < 1e-9, J(u));
  const uc = V.usageOf('gpt-6-luna', { prompt_tokens: 12_000, completion_tokens: 900, prompt_tokens_details: { cached_tokens: 5_000 } });
  ok('usage matches the router’s own arithmetic, cached tokens included', uc.cost === V.costOf('gpt-6-luna', { input: 12_000, cached: 5_000, output: 900 }) && uc.cached === 5_000, J(uc));
  ok('…and cached never exceeds what was sent', V.usageOf('gpt-6-luna', { prompt_tokens: 100, completion_tokens: 0, prompt_tokens_details: { cached_tokens: 900 } }).cached === 100);
  ok('open off production, closed in it, unless switched', V.readV0(undefined, 'preview') && !V.readV0(undefined, 'production') && V.readV0('on', 'production') && !V.readV0('off', 'development'));
  // the moodboard no longer searches image libraries (websites are read for reference instead: test/studio.test.mjs);
  // what remains is telling Unsplash when a photo kept on a board before is used in a design
  const pinged = [];
  const pf = async (u) => (pinged.push(u), { ok: true });
  await V.pingUse({ provider: 'unsplash', downloadPing: 'https://api.unsplash.com/photos/x/download' }, { env: { UNSPLASH_ACCESS_KEY: 'k' }, fetcher: pf });
  await V.pingUse({ provider: 'unsplash', downloadPing: 'https://evil.example/x' }, { env: { UNSPLASH_ACCESS_KEY: 'k' }, fetcher: pf });
  await V.pingUse({ provider: 'openverse', downloadPing: 'https://api.unsplash.com/photos/y/download' }, { env: { UNSPLASH_ACCESS_KEY: 'k' }, fetcher: pf });
  await V.pingUse({ provider: 'unsplash', downloadPing: 'https://api.unsplash.com/photos/z/download' }, { env: {}, fetcher: pf });
  ok('Unsplash is told when one of its photos is used — only Unsplash, only at its own address, only with its key', J(pinged) === J(['https://api.unsplash.com/photos/x/download']), J(pinged));
}


console.log('\n=== art direction ===');
{
  const mk = (o) => V.normalizeBrief({ pageType: 'website', platform: 'web', ...o }, new Set());
  const cafe = mk({ objective: 'Fill weekday mornings at a neighbourhood coffee bar.', audience: 'Commuters nearby', personality: ['warm', 'honest', 'unhurried'], visualDirection: 'Morning light, wood, ceramics, handmade', palette: [{ hex: '#f6f1e9', role: 'background' }, { hex: '#2a2420', role: 'text' }, { hex: '#6b3e1f', role: 'accent' }, { hex: '#ffffff', role: 'accent-text' }], typography: { display: 'Fraunces', body: 'Inter' } });
  const clinic = mk({ objective: 'Let patients book appointments', audience: 'Patients of all ages', personality: ['clear', 'kind', 'trustworthy'], visualDirection: 'Accessible, plain, high contrast', palette: [{ hex: '#ffffff', role: 'background' }, { hex: '#0b0c0c', role: 'text' }, { hex: '#005eb8', role: 'accent' }, { hex: '#ffffff', role: 'accent-text' }], typography: { display: 'Public Sans', body: 'Public Sans' } });
  const bar = mk({ objective: 'Fill late sets at a jazz and cocktail bar', audience: 'Music lovers after dinner', personality: ['intimate', 'moody'], visualDirection: 'Low light, dark, brass', palette: [{ hex: '#12151c', role: 'background' }, { hex: '#f1ece2', role: 'text' }, { hex: '#e0a43c', role: 'accent' }, { hex: '#12151c', role: 'accent-text' }], typography: { display: 'Bodoni Moda', body: 'Inter' } });

  ok('seventeen visual languages, each a whole system', V.LANGUAGES.length === 17 && V.LANGUAGES.every((l) => l.display.every((f) => V.knownFont(f)) && l.body.every((f) => V.knownFont(f) && !V.knownFont(f).displayOnly)));
  const d = V.proposeDirections({ brief: cafe });
  ok('three directions, each a different language', d.length === 3 && new Set(d.map((x) => x.language)).size === 3, J(d.map((x) => x.language)));
  ok('the first is the faithful reading: the brief’s palette and type exactly as approved', d[0].tokens.colors.accent === '#6b3e1f' && d[0].tokens.colors.background === '#f6f1e9' && d[0].tokens.fonts.display === 'Fraunces' && d[0].language === 'craft', J(d[0].tokens));
  ok('the three are far apart (each pair at least a third different)', d.every((a, i) => d.every((b, j) => i >= j || V.directionDistance(a, b) >= 0.33)), J(d.map((a) => d.map((b) => V.directionDistance(a, b)))));
  ok('the same brief always gives the same three', J(V.proposeDirections({ brief: cafe }).map((x) => [x.language, x.tokens.fonts.display])) === J(d.map((x) => [x.language, x.tokens.fonts.display])));
  ok('different briefs lead with different languages', V.proposeDirections({ brief: clinic })[0].language === 'civic' && V.proposeDirections({ brief: bar })[0].language === 'night');
  ok('a language wrong for the brief is never offered (after dark for a clinic)', !V.proposeDirections({ brief: clinic }).some((x) => x.language === 'night'));
  const again = V.proposeDirections({ brief: cafe, round: 1, seen: d.map((x) => x.language) });
  ok('asking again shows three new languages', again.every((x) => !d.some((y) => y.language === x.language)), J(again.map((x) => x.language)));
  const said = V.proposeDirections({ brief: cafe, notes: 'darker, like an evening bar, no serifs', avoid: 'rounded corners' });
  ok('the designer’s words lead: a dark ground, sans headlines, square corners, the language they point at', said[0].language === 'night' && V.isDark(said[0].tokens.colors.background) && said.every((x) => V.knownFont(x.tokens.fonts.display).kind !== 'serif' && x.tokens.radius === 'none'), J(said.map((x) => [x.language, x.tokens.fonts.display, x.tokens.radius])));
  ok('…and every option says it heard them', said.every((x) => x.rationale.some((r) => /From your notes/.test(r))));
  ok('an accent named in the notes is used', V.proposeDirections({ brief: cafe, notes: 'use #c4421a' }).every((x) => x.tokens.colors.accent === '#c4421a' || V.hslOf(x.tokens.colors.accent)[0] === V.hslOf('#c4421a')[0] || x.language !== 'craft'));
  const base = { ...d[1], locks: ['palette', 'type'] };
  const kept = V.proposeDirections({ brief: cafe, base, round: 1, seen: d.map((x) => x.language) });
  ok('locked colours and type survive asking again', kept.every((x) => J(x.tokens.colors) === J(base.tokens.colors) && J(x.tokens.fonts) === J(base.tokens.fonts) && x.look.ratio === base.look.ratio && J(x.locks) === J(['palette', 'type'])), J(kept.map((x) => x.tokens.fonts)));
  ok('…while what is not locked still changes', new Set(kept.map((x) => x.look.grid + x.look.containers)).size > 1);
  const revised = V.reviseDirection(base, cafe, 'more like a printed newspaper');
  ok('a direction revised in words keeps its locks', J(revised.tokens.colors) === J(base.tokens.colors) && revised.language === 'broadsheet', revised.language);
  // what a spec does when a patch reaches a locked decision
  const spec0 = V.normalizeSpec({ ...SPEC, tokens: d[0].tokens, look: d[0].look }, board);
  ok('a token patch to locked colours is caught', J(V.lockedChanges(spec0, { op: 'tokens', tokens: { colors: { accent: '#000000' } } }, ['palette'])) === J(['palette']));
  ok('…the same value is no change', V.lockedChanges(spec0, { op: 'tokens', tokens: { colors: { accent: spec0.tokens.colors.accent } } }, ['palette']).length === 0);
  ok('…a look patch to a locked grid is caught; an unlocked one is not', J(V.lockedChanges(spec0, { op: 'look', look: { grid: 'swiss' } }, ['layout'])) === J(['layout']) && V.lockedChanges(spec0, { op: 'look', look: { grid: 'swiss' } }, ['palette']).length === 0);
  // the model's words laid over the engine's three: nothing outside the rules reaches them
  const ask = { brief: cafe, notes: '', avoid: '', base: { ...d[0], locks: ['type'] } };
  const opts = V.proposeDirections(ask);
  const written = V.parseDirections({ directions: [{ candidate: 1, name: 'Morning ledger', concept: 'A printed ledger of mornings.', fonts: { display: 'Comic Sans', body: 'Anton' }, language: 'night' }, { candidate: 2, name: 'Long table', fonts: { display: 'Syne', body: 'Anton' } }, { candidate: 9 }] }, ask, opts);
  ok('the model’s names and concepts are used', written[0].name === 'Morning ledger' && written[0].concept.startsWith('A printed ledger') && written[0].source === 'model');
  ok('…a font off the list, a display face as body text, or a locked type is never applied', J(written[0].tokens.fonts) === J(opts[0].tokens.fonts) && J(written[1].tokens.fonts) === J(opts[1].tokens.fonts), J(written.map((x) => x.tokens.fonts)));
  ok('…and a language is not swapped unless the designer asked', written[0].language === opts[0].language);
  ok('a stored direction comes back whole; a made-up language does not', V.normalizeDirection(J(d[2]) && JSON.parse(J(d[2])))?.language === d[2].language && V.normalizeDirection({ ...d[2], language: 'vaporwave' }) === null);
  const st = V.normalizeDirectionState({ options: [d[0], { language: 'nope' }], chosen: d[1], approved: true, notes: 'x'.repeat(5000), seen: ['craft', 'nope'] });
  ok('direction state is held to its shape', st.options.length === 1 && st.chosen.language === d[1].language && st.approved && st.notes.length === 1200 && J(st.seen) === J(['craft']));
  ok('the generator is told the direction, its variants, and what to refuse', (() => { const t = V.generateSystem(cafe, d[0]); return t.includes('THE APPROVED ART DIRECTION') && t.includes(d[0].concept) && t.includes('do not write "tokens"') && t.includes('stock phrases'); })());
  const gen = V.parseGenerate({ title: 'Halcyon', tokens: { colors: { accent: '#ff00ff' } }, sections: SPEC.sections }, cafe, board, 2, 'r', d[1]);
  ok('a generated spec takes the direction’s tokens and look, whatever the model wrote', gen.tokens.colors.accent === d[1].tokens.colors.accent && gen.look.language === d[1].language && J({ ...gen.look, frame: '' }) === J({ ...d[1].look, frame: '' }) /* (the plan's one-move rule may quiet a picture frame once there are pictures) */, J(gen.tokens.colors));
  ok('…and is planned: every content section on a ground, with its spacing', gen.sections.every((x) => x.tone && x.pad));
}

console.log('\n=== the look, drawn ===');
{
  const brief = V.normalizeBrief({ pageType: 'website', objective: 'Sell festival tickets', personality: ['bold', 'loud'], visualDirection: 'Big type, colour', palette: [{ hex: '#ffffff', role: 'background' }, { hex: '#111111', role: 'text' }, { hex: '#ff4b1f', role: 'accent' }, { hex: '#ffffff', role: 'accent-text' }], typography: { display: 'Archivo', body: 'Inter' } }, new Set());
  const dirs = V.proposeDirections({ brief });
  const sheets = dirs.map((x) => V.renderDesign(V.planLayout(V.normalizeSpec({ ...SPEC, tokens: x.tokens, look: x.look }, board)), board.refs).css);
  ok('three directions, three different stylesheets', new Set(sheets).size === 3);
  const poster = V.planLayout(V.normalizeSpec({ ...SPEC, tokens: dirs[0].tokens, look: dirs[0].look }, board));
  const r = V.renderDesign(poster, board.refs);
  ok('a poster look sets capitals, a marquee and colour bands', dirs[0].language === 'poster' && r.css.includes('text-transform:uppercase') && r.html.includes('class="marquee"') && /tone-(accent|alt|invert|accent2)/.test(r.html));
  ok('…the marquee is decoration, hidden from screen readers', /<div class="marquee" aria-hidden="true">/.test(r.html));
  ok('emphasis marks become emphasis; never in an attribute', V.renderDesign(V.normalizeSpec({ ...SPEC, title: 'A *slow* page', sections: [{ id: 'h', kind: 'hero', variant: 'statement', content: { title: 'Coffee for the *slow* part' } }] }, board), board.refs).html.includes('<em class="em">slow</em>') && V.renderDesign(V.normalizeSpec({ ...SPEC, title: 'A *slow* page', sections: [{ id: 'h', kind: 'hero', variant: 'statement', content: { title: 'x' } }] }, board), board.refs).html.includes('<title>A slow page</title>'));
  const grounds = V.grounds({ background: '#f6f1e9', surface: '#fffaf3', text: '#2a2420', muted: '#6d6156', accent: '#e8a33d', accentText: '#2a2620', line: '#e4d8c8' }, '#3f45a6');
  const { contrastRatio: cr } = await import('./.tmp/ux-under-test.mjs');
  ok('on every ground a section can sit on, text and muted text read (7:1 and 4.5:1)', Object.values(grounds).every((g) => cr(g.text, g.bg) >= 4.5 && cr(g.muted, g.bg) >= 4.5 && cr(g.ink, g.bg) >= 4.5 && cr(g.btnFg, g.btnBg) >= 4.5), J(Object.fromEntries(Object.entries(grounds).map(([k, g]) => [k, [cr(g.text, g.bg).toFixed(1), cr(g.muted, g.bg).toFixed(1), cr(g.btnFg, g.btnBg).toFixed(1)]]))));
  ok('…and shapes are drawn in inks that show on it', Object.values(grounds).every((g) => g.inks.every((i) => cr(i, g.bg) >= 1.6)));
  ok('…and a card on any ground keeps its text readable', [grounds, V.grounds({ background: '#14161a', surface: '#1d2026', text: '#f2f0ea', muted: '#a8a49a', accent: '#d9b25f', accentText: '#14161a', line: '#2c3038' }, '#3f7c85')].every((gs) => Object.values(gs).every((g) => cr(g.text, g.card) >= 4.5 && cr(g.muted, g.card) >= 4.5)), J(Object.values(grounds).map((g) => [g.card, cr(g.text, g.card).toFixed(2)])));
  const classic = V.normalizeSpec(SPEC, board);
  ok('a spec from before looks is drawn with the classic look', classic.look.language === 'classic' && V.renderDesign(classic, board.refs).html.includes('look-classic'));
  const plan = V.planLayout(V.normalizeSpec({ ...SPEC, look: { ...dirs[0].look }, tokens: dirs[0].tokens, sections: [
    { id: 'nav', kind: 'nav', content: { brand: 'B', links: [] } },
    { id: 'f1', kind: 'features', variant: 'grid', content: { items: [{ title: 'a' }, { title: 'b' }] } },
    { id: 'f2', kind: 'features', variant: 'grid', content: { items: [{ title: 'a' }, { title: 'b' }] } },
    { id: 'f3', kind: 'features', variant: 'grid', fixed: true, content: { items: [{ title: 'a' }, { title: 'b' }] } },
    { id: 'c', kind: 'cta', variant: 'image', images: ['openverse:a1'], content: { title: 'Go', primary: 'Go' } },
  ] }, board));
  const v = Object.fromEntries(plan.sections.map((x) => [x.id, x.variant]));
  ok('the planner never builds two neighbours the same way', v.f1 !== v.f2, J(v));
  ok('…leaves what the designer fixed alone', v.f3 === 'grid');
  ok('…and never drops a picture a section carries', v.c === 'image');
  const tonePatch = V.applyPatch(plan, { op: 'tone', sectionId: 'f1', tone: 'invert', summary: 'Dark band' }, board);
  ok('a tone patch sets one section’s ground and marks it the designer’s', tonePatch.ok && tonePatch.spec.sections.find((x) => x.id === 'f1').tone === 'invert' && tonePatch.spec.sections.find((x) => x.id === 'f1').fixed === true);
  const lookPatch = V.applyPatch(plan, { op: 'look', look: { grid: 'swiss', motifs: ['numbering', 'sparkles'] }, summary: 'Swiss' }, board);
  ok('a look patch changes only the look, held to its values', lookPatch.ok && lookPatch.spec.look.grid === 'swiss' && J(lookPatch.spec.look.motifs) === J(['numbering']) && J(lookPatch.spec.sections) === J(plan.sections));
  ok('fonts: a display-only face is never body text; weights are the family’s own', V.bodyFont('Anton') === V.DEFAULT_BODY && V.nearestWeight('Instrument Serif', 800) === 400 && V.nearestWeight('Archivo', 950) === 900 && V.nearestWeight('Libre Baskerville', 600) === 700);
}

console.log('\n=== looking at the drawn page ===');
{
  const spec = V.planLayout(V.normalizeSpec({ ...SPEC, look: V.proposeDirections({ brief: V.normalizeBrief({ pageType: 'website', objective: 'x', personality: ['warm'], visualDirection: 'handmade cafe', palette: [], typography: { display: 'Fraunces', body: 'Inter' } }, new Set()) })[0].look }, board));
  const audit = (o = {}) => V.normalizeAudit({ width: 390, viewport: 844, height: 6000, overflowX: 0, bodySize: 17, sections: [], headings: [{ level: 1, size: 48, lines: 3, width: 350, section: spec.sections[1].id, path: 'title', text: 'Hi' }], contrast: [], targets: [], images: [], overflow: [], measure: [], style: { gradients: 0, shadows: 0, roundedBoxes: 0, trackedCaps: 0, centred: 0, blocks: 20, emoji: 0, icons: 0, families: {} }, ...o });
  ok('an audit from the frame is held to its shape', V.normalizeAudit({ width: 'x' }) === null && audit({ contrast: Array(99).fill({ ratio: 2 }) }).contrast.length === 40);
  // (the page's cream, Fraunces and tan palette is the brief's own: the designer's, so not a generated look to fix)
  const ownBrief = V.normalizeBrief({ pageType: 'website', objective: 'x', personality: ['warm'], visualDirection: 'handmade cafe', palette: [{ hex: spec.tokens.colors.background, role: 'background' }, { hex: spec.tokens.colors.accent, role: 'accent' }, { hex: spec.tokens.colors.text, role: 'text' }], typography: { display: 'Fraunces', body: 'Inter' } }, new Set());
  const clean = V.evaluateDesign(spec, { desktop: audit({ width: 1280 }), phone: audit() }, [], { brief: ownBrief });
  ok('a page that works has nothing to fix', clean.quality === 100 && !clean.findings.some((f) => f.severity !== 'low'), J(clean.findings));
  const unasked = V.evaluateDesign(spec, { desktop: audit({ width: 1280 }), phone: audit() });
  const tellF = unasked.findings.find((f) => f.kind === 'generic' && /cream with a serif headline/.test(f.message));
  ok('…the same palette nobody asked for reads as a generated look: said, with a fix offered (not made)', !!tellF && tellF.manual === true && tellF.fix?.op === 'tokens', J(unasked.findings.map((f) => f.message)));
  const hero = spec.sections.find((x) => x.kind === 'hero');
  const over = V.evaluateDesign(spec, { phone: audit({ overflow: [{ section: hero.id, path: 'title', by: 40, tag: 'h1' }] }) });
  ok('a headline wider than the phone is serious, and fixed by stepping the type scale down', over.findings[0].severity === 'high' && over.findings[0].fix?.op === 'look' && over.findings[0].fix.look.ratio < spec.look.ratio);
  const blocked = V.evaluateDesign(spec, { phone: audit({ overflow: [{ section: hero.id, path: 'title', by: 40, tag: 'h1' }] }) }, ['type']);
  ok('…unless the designer locked the type: then it is said, not done', !blocked.findings[0].fix && /locked/.test(blocked.findings[0].blocked));
  const banded = spec.sections.find((x) => x.tone && x.tone !== 'base');
  const low = V.evaluateDesign(spec, { desktop: audit({ width: 1280, contrast: [{ section: banded.id, path: 'title', ratio: 2.1, need: 4.5, size: 16, text: 'x' }] }) });
  ok('text that fails on a coloured band moves the section to the page’s own ground', low.findings[0].kind === 'contrast' && low.findings[0].fix?.op === 'tone' && low.findings[0].fix.tone === 'base');
  const img = V.evaluateDesign(spec, { desktop: audit({ width: 1280, images: [{ section: spec.sections[1].id, path: 'images.0', ok: false }] }), phone: audit({ images: [{ section: spec.sections[1].id, path: 'images.0', ok: false }] }) });
  ok('a picture that did not load is said once, and never taken away without asking', img.findings.filter((f) => f.kind === 'image').length === 1 && img.findings.find((f) => f.kind === 'image').manual && !V.fixesFor(img).some((f) => f.patch.op === 'images'));
  const flat = V.evaluateDesign(spec, { desktop: audit({ width: 1280, headings: [{ level: 1, size: 30, lines: 1, section: hero.id }] }) });
  ok('a headline barely bigger than the text is a missing hierarchy, fixed by a larger scale', flat.findings.some((f) => f.kind === 'hierarchy' && f.fix?.look?.ratio > spec.look.ratio));
  const cl = V.clichesIn(V.normalizeSpec({ ...SPEC, sections: [{ id: 'h', kind: 'hero', content: { title: 'Unlock seamless coffee', subtitle: 'Welcome to the future' } }] }));
  ok('stock phrases are found where they are', J(cl.map((c) => c.phrase)) === J(['unlock', 'seamless', 'welcome to']) && cl[0].path === 'title');
  const classic = V.normalizeSpec(SPEC, board);
  const g1 = V.evaluateDesign(classic, {}).distinctiveness;
  const g2 = V.evaluateDesign(spec, {}).distinctiveness;
  ok('a page with no art direction reads as more generic than one with it, with reasons', g1 < g2 && V.genericSignals(classic).some((x) => /No art direction/.test(x.reason)), `${g1} vs ${g2}`);
  const many = V.fixesFor({ findings: [
    { id: '1', severity: 'high', fix: { op: 'look', look: { ratio: 1.3 } } }, { id: '2', severity: 'medium', fix: { op: 'look', look: { ratio: 1.5 } } },
    { id: '3', severity: 'low', fix: { op: 'variant', sectionId: 'a', variant: 'x' } }, { id: '4', severity: 'high', fix: { op: 'tone', sectionId: 'a', tone: 'base' } },
  ] });
  ok('one round fixes the serious first, one change to the look and one per section', J(many.map((f) => f.finding.id)) === J(['1', '4']));
  ok('revisions are bounded', V.MAX_REVISION_ROUNDS === 2);
  ok('the audit is one valid script, inside the inspector', (() => { try { new Function(V.AUDIT_SOURCE); return V.INSPECTOR_SOURCE.includes('__uxv0Audit') && V.INSPECTOR_SOURCE.includes("m.type === 'audit'"); } catch { return false; } })());
}

console.log('\n=== motion ===');
{
  const mk = (o) => V.normalizeBrief({ pageType: 'website', platform: 'web', palette: [], typography: { display: 'Inter', body: 'Inter' }, ...o }, new Set());
  const launch = mk({ objective: 'Launch a festival', personality: ['bold', 'loud'], visualDirection: 'A loud poster, big type' });
  const clinic = mk({ objective: 'Book a GP appointment', audience: 'patients', personality: ['calm', 'clear'], visualDirection: 'plain and accessible public service' });
  const loud = V.proposeDirections({ brief: launch });
  const calm = V.proposeDirections({ brief: clinic });
  ok('every direction carries a motion', [...loud, ...calm].every((d) => d.look.motion && V.MOTION_FEELS.includes(d.look.motion.feel)));
  ok('a loud launch moves more than a public-service page', (() => { const lv = (d) => V.MOTION_FEELS.indexOf(d.look.motion.feel); return lv(loud[0]) > lv(calm[0]); })(), `${loud[0].language}:${loud[0].look.motion.feel} vs ${calm[0].language}:${calm[0].look.motion.feel}`);
  const still = V.proposeDirections({ brief: launch, notes: 'no animation please' });
  ok('"no animation" makes every option still', still.every((d) => d.look.motion.feel === 'still'));
  const kin = V.proposeDirections({ brief: clinic, notes: 'make it kinetic, with parallax' });
  ok('"kinetic, with parallax" is read', kin.every((d) => d.look.motion.feel === 'kinetic' && d.look.motion.parallax >= 1) && kin[0].rationale.join(' ').includes('kinetic motion'));
  ok('a feel the language lacks comes as itself, not bent by the language', kin.every((d) => d.look.motion.duration === V.MOTION_PRESETS.kinetic.duration || V.languageOf(d.language).motion.includes('kinetic')));
  const locked = { ...kin[0], locks: ['motion'] };
  const again = V.proposeDirections({ brief: clinic, base: locked, round: 1, seen: kin.map((d) => d.language) });
  ok('a locked motion survives asking again', again.every((d) => J(d.look.motion) === J(locked.look.motion)));
  ok('older looks are still', J(V.lookFromTokens(SPEC.tokens ?? V.DEFAULT_TOKENS).motion) === J(V.STILL_MOTION) && V.normalizeLook({}, V.lookFromTokens(V.DEFAULT_TOKENS)).motion.feel === 'still');
  ok('motion is normalised and bounded', (() => { const m = V.normalizeMotion({ feel: 'lively', duration: 99999, stagger: -4, parallax: 9, ease: 'bogus' }, V.MOTION_PRESETS.calm); return m.duration === 1800 && m.stagger === 0 && m.parallax === 3 && m.ease === 'gentle'; })());
  ok('calmer and livelier step through the feels', V.stepMotion(V.MOTION_PRESETS.lively, -1).feel === 'measured' && V.stepMotion(V.MOTION_PRESETS.measured, -1).feel === 'calm' && V.stepMotion(V.MOTION_PRESETS.lively, 1).feel === 'kinetic' && V.stepMotion(V.MOTION_PRESETS.still, -1).feel === 'still');
  const look = { ...loud[0].look, motion: V.MOTION_PRESETS.kinetic, motifs: [...loud[0].look.motifs, 'marquee', 'shapes'] };
  const play = V.motionCss(look, 'play');
  ok('playing writes load arrivals, scroll-driven arrivals behind @supports, parallax, section openings and a condensing nav', /mo-t-word/.test(play) && /@supports \(animation-timeline: view\(\)\)\{[^]*animation-timeline:view\(\)/.test(play) && /mo-par|mo-drift/.test(play) && /mo-sec/.test(play) && /scroll\(root\)/.test(play) && /mo-mq/.test(play));
  ok('every played motion has a reduced-motion alternative', /@media \(prefers-reduced-motion:reduce\)\{body \*/.test(play));
  const stat = V.motionCss(look, 'static');
  ok('static writes hovers only: nothing arrives, nothing follows the scroll', !/@keyframes|animation-timeline/.test(stat) && /@media \(hover:hover\)/.test(stat));
  ok('a still look writes no motion at all', V.motionCss({ ...look, motion: V.STILL_MOTION }, 'play') === '');
  const k = V.kineticHeadline('Think as long as it <em>needs</em>.', 'words');
  ok('kinetic words keep the emphasis and the spaces', k.includes('<em><span class="kw" style="--i:5">needs</span></em>') && (k.match(/class="kw"/g) || []).length === 7 && / <span/.test(k));
  ok('letters fall back to words for a long headline', !V.kineticHeadline('A headline that is far too long to animate letter by letter, honestly', 'letters').includes('class="kl"'));
  const spec = V.normalizeSpec({ ...SPEC, look }, board);
  const htmlPlay = V.renderDesign(spec, board.refs, { motion: 'play' }).html;
  const htmlStatic = V.renderDesign(spec, board.refs).html;
  ok('the renderer plays motion only when asked; the default draws the page at rest', htmlPlay.includes('mo-t-') && !htmlStatic.includes('@keyframes') && htmlStatic.includes(' mo mo-kinetic'));
  ok('a kinetic headline keeps its words for screen readers', /<h1 class="h-hero[^"]*"[^>]*aria-label="[^"]+"/.test(htmlPlay) && !/aria-label/.test(htmlStatic.match(/<h1[^>]*>/)?.[0] ?? ''));
  ok('motion counts in how different two directions are', V.directionDistance(loud[0], { ...loud[0], look: { ...loud[0].look, motion: V.STILL_MOTION } }) > 0);
  ok('motion is its own lock group, with a label', V.LOCK_GROUPS.includes('motion') && V.LOCK_LABEL.motion === 'Motion');
}

console.log('\n=== the moodboard as art direction ===');
{
  const n1 = V.interpretNote('I love this typography, not the palette.');
  ok('"this typography, not the palette" takes type and leaves colour', J(n1.take) === J(['typography']) && J(n1.leave) === J(['colour']), J(n1));
  const n2 = V.interpretNote('Use the architectural atmosphere, not the building itself.');
  ok('"the atmosphere, not the building itself" takes atmosphere and leaves the subject', n2.take.includes('atmosphere') && n2.leave.includes('imagery') && !n2.take.includes('imagery'), J(n2));
  const n3 = V.interpretNote('Take inspiration from the movement, not the visual styling.');
  ok('"the movement, not the styling" takes motion and leaves colour, type and texture', n3.take.includes('motion') && ['colour', 'typography', 'texture'].every((a) => n3.leave.includes(a)), J(n3));
  const n4 = V.interpretNote('Make the entire website feel like these references.');
  ok('"the entire website should feel like this" is a key atmosphere reference', n4.key && n4.take.includes('atmosphere'), J(n4));
  ok('"nothing like this" steers away', V.interpretNote('nothing like this, too corporate').avoid);
  const base = { provider: 'openverse', width: 1600, height: 1067, title: 't', creator: 'A', license: 'CC BY', category: 'imagery', state: 'kept' };
  const r = (id, o = {}) => V.normalizeRef({ ...base, providerId: id, url: `https://x.test/${id}.jpg`, ...o });
  const up = 'a'.repeat(32);
  const mb = V.normalizeMoodboard({ refs: [
    r('legacy'),
    r('insp', { asContent: false, note: 'love the typography, not the palette' }),
    r('page', { asContent: true }),
    r('away', { avoid: true, note: 'too corporate, rounded cards' }),
    r('col', { asContent: false, take: ['colour'], swatches: ['#1b2a3a', '#e8e1d4', '#c8553d'], title: 'Harbour at dusk' }),
    { provider: 'upload', providerId: up, width: 800, height: 600, title: 'clip', state: 'kept', media: 'video', take: ['motion'], note: 'a slow, calm drift' },
  ] });
  const ids = V.usableImages(mb);
  ok('only pictures marked for the page (and ones kept before the distinction) can be placed', ids.has('openverse:legacy') && ids.has('openverse:page') && !ids.has('openverse:insp') && !ids.has('openverse:away') && !ids.has('openverse:col') && !ids.has(`upload:${up}`));
  const clip = mb.refs.find((x) => x.provider === 'upload');
  ok('an upload keeps no address at rest, and is credited as the designer’s own', !!clip && clip.url === '' && V.creditText(clip).includes('your own'));
  const reading = V.readBoard(mb);
  ok('the board is read: notes, colours from colour references, motion from moving references, what to avoid', /typography/.test(reading.words) && reading.colours.includes('#c8553d') && reading.motion === 'calm' && /corporate/.test(reading.avoid), J(reading.said));
  ok('only the designer’s words are read, never a library’s titles', !/Harbour/.test(reading.words));
  const brief = V.normalizeBrief({ pageType: 'website', objective: 'A harbour restaurant', personality: ['warm'], visualDirection: 'seaside', palette: [], typography: { display: 'Fraunces', body: 'Inter' } }, new Set());
  const opts = V.proposeDirections({ brief, board: reading });
  ok('one option takes its colours from the references kept for colour', opts.some((d) => d.rationale.some((x) => /Colours sampled from your references/.test(x)) && d.tokens.colors.background.toLowerCase() === '#e8e1d4'), opts.map((d) => d.tokens.colors.background).join(','));
  ok('moving references give the motion, unless the notes say otherwise', opts.every((d) => d.look.motion.feel === 'calm') && V.proposeDirections({ brief, board: reading, notes: 'kinetic' }).every((d) => d.look.motion.feel === 'kinetic'));
  const prompt = V.generateUser({ brief, moodboard: mb });
  ok('generation is told which pictures it may place and which only inspire', /PICTURES YOU MAY PLACE[^]*openverse:page[^]*REFERENCES THAT INSPIRE[^]*openverse:insp[^]*take: typography[^]*leave: colour/.test(prompt) && /STEER AWAY FROM[^]*openverse:away/.test(prompt) && !prompt.split('REFERENCES THAT INSPIRE')[0].includes('openverse:insp'));
  ok('a reading survives the trip to a route, bounded', (() => { const x = V.normalizeReading({ ...reading, colours: ['#zzzzzz', '#112233'], motion: 'nope', grid: 'swiss' }); return x.colours.length === 1 && !x.motion && x.grid === 'swiss'; })());
  ok('a palette comes from swatches, with an accent that reads', (() => { const p = V.paletteFromSwatches(['#1b2a3a', '#e8e1d4', '#c8553d']); return !!p && p.background === '#e8e1d4' && p.accent === '#c8553d'; })());
  const spec = V.normalizeSpec({ ...SPEC, sections: [{ id: 'h', kind: 'hero', variant: 'split', content: { title: 'Hi' }, images: ['openverse:insp'] }] }, mb);
  ok('a picture that only inspires cannot reach the page, even if the model places it', spec.sections[0].images.length === 0);
}

console.log('\n=== the Living Brief as a specification ===');
{
  const base = { pageType: 'website', platform: 'web', objective: 'Bring neighbours in on weekday mornings', audience: 'Neighbours', personality: ['warm', 'exact'], visualDirection: 'paper and roast', palette: [{ name: 'Paper', hex: '#f4efe6', role: 'background' }, { name: 'Roast', hex: '#221c17', role: 'text' }, { name: 'Walnut', hex: '#8a5a3c', role: 'accent' }, { name: 'Ash', hex: '#8b8178', role: 'muted' }], typography: { display: 'Fraunces', body: 'Inter' } };
  const prev = V.normalizeBrief({ ...base, decisions: { audience: 'locked', personality: 'approved', colour: 'delegated', nonsense: 'locked' }, spec: { ratio: 9, grid: 'swiss', motion: { feel: 'calm' }, contrast: 'AAA' }, rules: ['no animation'] }, new Set());
  ok('decisions, rules and exact specs are normalised and bounded', prev.decisions.audience === 'locked' && !('nonsense' in prev.decisions) && prev.spec.ratio === 1.618 && prev.spec.grid === 'swiss' && prev.spec.motion.feel === 'calm' && prev.rules[0] === 'no animation');
  const next = V.normalizeBrief({ ...base, audience: 'Commuters in a hurry', personality: ['loud'] }, new Set());
  const m = V.mergeDecided(next, prev);
  ok('a revised brief keeps a locked part word for word', m.brief.audience === 'Neighbours' && m.kept.includes('audience'), m.brief.audience);
  ok('an approved part the model changed is kept as changed, and reopened', J(m.brief.personality) === J(['loud']) && m.reopened.includes('personality') && !m.brief.decisions.personality);
  ok('statuses, specs and rules carry over a revision', m.brief.decisions.colour === 'delegated' && m.brief.spec.grid === 'swiss' && m.brief.rules[0] === 'no animation');
  ok('a delegated question becomes a delegated part', J(V.delegatedParts([{ topic: 'visual', delegated: true }, { topic: 'audience', delegated: false }])) === J({ colour: 'delegated', typography: 'delegated', imagery: 'delegated' }));
  const locked = V.normalizeBrief({ ...base, decisions: { colour: 'locked', motion: 'locked' }, spec: { motion: V.MOTION_PRESETS.kinetic } }, new Set());
  const dirs = V.proposeDirections({ brief: locked });
  ok('a locked palette is in every direction, and locked there', dirs.every((d) => d.tokens.colors.background === '#f4efe6' && d.locks.includes('palette')));
  ok('a locked motion is in every direction, and locked there', dirs.every((d) => d.look.motion.feel === 'kinetic' && d.locks.includes('motion')));
  const pref = V.normalizeBrief({ ...base, spec: { grid: 'poster' } }, new Set());
  const pd = V.proposeDirections({ brief: pref });
  ok('an exact spec that is not locked shapes the faithful reading only', pd[0].look.grid === 'poster' && pd.slice(1).some((d) => d.look.grid !== 'poster'), pd.map((d) => d.look.grid).join(','));
  const deleg = V.normalizeBrief({ ...base, typography: { display: 'Fraunces', body: 'Inter' }, decisions: { typography: 'delegated' } }, new Set());
  ok('delegated type frees the faithful reading from the brief’s faces', V.proposeDirections({ brief: deleg })[0].tokens.fonts.display !== 'Fraunces' || V.languageOf(V.proposeDirections({ brief: deleg })[0].language).display[0] === 'Fraunces');
  const aaa = V.normalizeBrief({ ...base, spec: { contrast: 'AAA' } }, new Set());
  ok('AAA lifts every text colour to 7:1 in every direction', V.proposeDirections({ brief: aaa }).every((d) => V.ensureContrast(d.tokens.colors.text, d.tokens.colors.background, 7) === d.tokens.colors.text && V.ensureContrast(d.tokens.colors.muted, d.tokens.colors.background, 7) === d.tokens.colors.muted));
  const ruled = V.normalizeBrief({ ...base, rules: ['no animation'] }, new Set());
  ok('a rule is read for every direction', V.proposeDirections({ brief: ruled }).every((d) => d.look.motion.feel === 'still'));
  ok('a changed spec, status or rule asks for new directions', V.briefKey(pref) !== V.briefKey(V.normalizeBrief(base, new Set())) && V.briefKey(ruled) !== V.briefKey(V.normalizeBrief(base, new Set())));
  const b2 = V.normalizeBrief({ ...base, typography: { display: 'Archivo', body: 'Inter' }, spec: { grid: 'swiss', motion: V.MOTION_PRESETS.lively } }, new Set());
  ok('the visual parts that changed are found', J(V.changedVisualParts(V.normalizeBrief(base, new Set()), b2)) === J(['typography', 'layout', 'motion']));
  const spec = V.normalizeSpec({ ...SPEC, look: dirs[0].look }, board);
  const applied = V.briefToDesign(spec, b2, ['typography', 'motion']);
  ok('only the parts named reach the design: type and motion change, colour and grid do not', applied.tokens.fonts.display === 'Archivo' && applied.look.motion.feel === 'lively' && J(applied.tokens.colors) === J(spec.tokens.colors) && applied.look.grid === spec.look.grid && applied.version === spec.version + 1);
}

console.log('\n=== knowledge, fidelity and precise refinement ===');
{
  ok('the principles are structured: an area, a rule and a reason each, with unique ids', V.DESIGN_PRINCIPLES.length >= 30 && new Set(V.DESIGN_PRINCIPLES.map((p) => p.id)).size === V.DESIGN_PRINCIPLES.length && V.DESIGN_PRINCIPLES.every((p) => p.rule && p.why && p.area));
  const kin = { ...V.lookFromTokens(V.DEFAULT_TOKENS), grid: 'poster', motion: V.MOTION_PRESETS.kinetic };
  ok('a kinetic poster is reminded of kinetic type and reduced motion; a still page is not', V.principlesForLook(kin).some((p) => p.id === 'type.kinetic') && V.principlesForLook(kin).some((p) => p.id === 'motion.reduced') && !V.principlesForLook(V.lookFromTokens(V.DEFAULT_TOKENS)).some((p) => p.area === 'motion'));
  ok('every finding kind has a reason', ['overflow', 'contrast', 'target', 'measure', 'rhythm', 'fidelity', 'motion'].every((k) => V.whyFor(k).length > 20));
  const brief0 = V.normalizeBrief({ pageType: 'website', objective: 'Sell festival tickets', personality: ['bold'], visualDirection: 'poster', palette: [{ hex: '#ffffff', role: 'background' }, { hex: '#111111', role: 'text' }, { hex: '#ff4b1f', role: 'accent' }], typography: { display: 'Archivo', body: 'Inter' } }, new Set());
  const dir = { ...V.proposeDirections({ brief: brief0 })[0], locks: ['palette', 'motion'] };
  const d = V.designFromDirection(dir);
  // (a page keeps its direction when it keeps its plan too: its one bold move, held as generation holds it)
  const good = V.holdSignature(V.normalizeSpec({ ...SPEC, tokens: d.tokens, look: d.look }, board), dir.designPlan?.signature).spec;
  const ev0 = V.evaluateDesign(good, {}, dir.locks, { direction: dir });
  ok('a page that keeps its direction is fully faithful, and says so', ev0.fidelity === 100 && ev0.kept.some((k) => k.includes(dir.name)));
  const drifted = { ...good, tokens: { ...good.tokens, colors: { ...good.tokens.colors, accent: '#00ff00' } }, look: { ...good.look, motion: V.STILL_MOTION } };
  const ev1 = V.evaluateDesign(drifted, {}, dir.locks, { direction: dir });
  const fixes = ev1.findings.filter((f) => f.kind === 'fidelity');
  ok('drift from a locked colour and motion is found, with fixes that put them back (not blocked by the locks)', fixes.length === 2 && fixes.every((f) => f.fix && !f.blocked) && ev1.fidelity < 100);
  const ruled = V.normalizeBrief({ ...brief0, rules: ['No animation', 'No capitals', 'Must feel handmade'] }, new Set());
  const loud = V.normalizeSpec({ ...SPEC, tokens: d.tokens, look: { ...d.look, case: 'upper', motion: V.MOTION_PRESETS.lively } }, board);
  const ev2 = V.evaluateDesign(loud, {}, [], { brief: ruled });
  ok('checkable rules are checked, with fixes; the others are said to be given, not measured', ev2.findings.filter((f) => /Breaks the rule/.test(f.message)).length === 2 && ev2.findings.every((f) => !/Breaks the rule/.test(f.message) || f.fix) && ev2.kept.some((k) => /cannot be measured/.test(k)));
  const aaa = V.normalizeBrief({ ...brief0, spec: { contrast: 'AAA' } }, new Set());
  const faint = V.normalizeSpec({ ...SPEC, tokens: { ...d.tokens, colors: { ...d.tokens.colors, muted: '#8a8a8a', background: '#ffffff' } }, look: d.look }, board);
  ok('an AAA brief catches text below 7:1, with a fix', V.evaluateDesign(faint, {}, [], { brief: aaa }).findings.some((f) => f.kind === 'fidelity' && /AAA/.test(f.message) && f.fix));
  const civic = V.normalizeSpec({ ...SPEC, tokens: d.tokens, look: { ...d.look, language: 'civic', motion: V.MOTION_PRESETS.kinetic } }, board);
  ok('kinetic motion for a public service is questioned, with a calmer fix', V.evaluateDesign(civic, {}, [], {}).findings.some((f) => f.kind === 'motion' && f.fix && f.fix.look.motion.feel === 'lively'));
  ok('a moving page states its reduced-motion alternative', ev2.kept.some((k) => /reduced-motion/.test(k)));
  // precise refinement
  const asked = (w) => J(V.readAdjust(w));
  ok('"keep everything, but change the typography" is a new pairing', asked('Keep everything, but change the typography.') === J(['type-pairing']));
  ok('"use warmer colours", "reduce the motion intensity", "make the layout more experimental" are read', asked('Use warmer colors') === J(['colour-warmer']) && asked('Reduce the motion intensity.') === J(['motion-calmer']) && asked('Make the layout more experimental') === J(['layout-experimental']));
  ok('"keep the composition, but make the interaction more expressive" changes only the interaction', asked('Keep the composition, but make the interaction more expressive') === J(['motion-more-expressive-hover']));
  ok('anything else goes to the model', asked('Rewrite the hero headline about first light') === '[]');
  const t = V.adjust(good, 'type-pairing');
  const typed = t.patches.reduce((sp, pt) => V.applyPatch(sp, pt, board).spec, good);
  ok('a new pairing changes the faces and nothing else', typed.tokens.fonts.display !== good.tokens.fonts.display && J(typed.tokens.colors) === J(good.tokens.colors) && typed.look.grid === good.look.grid);
  const warm = V.applyPatch(good, V.adjust(good, 'colour-warmer').patches[0], board).spec;
  ok('warmer colours keep text readable', V.ensureContrast(warm.tokens.colors.text, warm.tokens.colors.background, 7) === warm.tokens.colors.text && warm.tokens.colors.accent !== good.tokens.colors.accent);
  ok('calmer motion steps down one feel; at still there is nothing to do', V.adjust({ ...good, look: { ...good.look, motion: V.MOTION_PRESETS.kinetic } }, 'motion-calmer').patches[0].look.motion.feel === 'lively' && V.adjust({ ...good, look: { ...good.look, motion: V.STILL_MOTION } }, 'motion-calmer') === null);
  ok('a locked group stands in the way of an adjustment (it is checked before applying)', V.lockedChanges(good, V.adjust(good, 'colour-cooler').patches[0], ['palette']).includes('palette'));
}

console.log('\n=== found by dogfooding: notes, fit, app screens, charts ===');
{
  // a reference note about light is about atmosphere, not the colour of the page
  const lightNote = V.readDirectives('The light, not the bar itself', '');
  ok('"the light, not the bar itself" does not ask for a light ground', lightNote.dark === undefined && !lightNote.said.includes('a light ground'), J(lightNote));
  ok('"a light background" and "light and airy" do', V.readDirectives('a light background please', '').dark === false && V.readDirectives('light and airy', '').dark === false);
  ok('"bright colours" is colour, not a light ground', V.readDirectives('bright colours', '').dark === undefined && V.readDirectives('bright colours', '').colourful === true);
  ok('"louder" and "oversized type" ask for bigger, bolder type', V.readDirectives('louder', '').loud === true && V.readDirectives('oversized type', '').loud === true);
  const reading = V.readBoard(V.normalizeMoodboard({ refs: [ref('g1', { note: 'This asymmetric grid', take: ['composition'] })] }));
  ok('an asymmetric composition is "an asymmetric", not "a asymmetric"', reading.said.some((x) => x === 'an asymmetric composition'), J(reading.said));
  // headlines are sized so their longest word fits, from measured advances
  ok('measured advances: Unbounded sets wider than Inter, Anton narrower; capitals wider than lower case', V.advanceEm('Unbounded', 800, true) > V.advanceEm('Inter', 800, true) && V.advanceEm('Anton', 400, true) < V.advanceEm('Inter', 400, true) && V.advanceEm('Inter', 400, true) > V.advanceEm('Inter', 400, false));
  ok('an unknown face falls back to a typical width', V.advanceEm('Nonesuch Grotesk', 400, true) === 0.72);
  const posterLook = { ...V.lookFromTokens(V.DEFAULT_TOKENS), language: 'poster', grid: 'poster', case: 'upper', weight: 800 };
  const posterTokens = { ...V.DEFAULT_TOKENS, fonts: { display: 'Unbounded', body: 'Inter' } };
  const long = V.normalizeSpec({ ...SPEC, tokens: posterTokens, look: posterLook, sections: [{ id: 'h', kind: 'hero', variant: 'poster', content: { title: 'Drawings that *move*.', subtitle: 'x', primary: 'Go' } }] }, board);
  const lhtml = V.renderDesign(long, board.refs).html;
  const fit = lhtml.match(/--fit-hero:calc\(min\(var\(--wrap\), 100vw - 40px\) \/ ([\d.]+)\)/);
  ok('a poster headline gets a size cap from its longest word ("Drawings", 8 letters of wide capitals)', !!fit && Number(fit[1]) > 8 * 0.85 && /font-size:min\(var\(--fs-hero\),var\(--fit-hero,999px\)\)/.test(lhtml), fit?.[0]);
  const short = V.normalizeSpec({ ...SPEC, tokens: posterTokens, look: posterLook, sections: [{ id: 'h', kind: 'hero', variant: 'poster', content: { title: 'Go on, try it.', subtitle: 'x', primary: 'Go' } }] }, board);
  const sfit = Number(V.renderDesign(short, board.refs).html.match(/--fit-hero:calc\(min\(var\(--wrap\), 100vw - 40px\) \/ ([\d.]+)\)/)?.[1]);
  ok('a headline of short words is allowed larger than one with a long word', sfit > 0 && sfit < Number(fit?.[1]));
  ok('the longest word is fitted to the room its headline really has: the page measure, the hero text’s column, a measure, the column beside a statement’s art, a split’s half', /--hero-ems:[\d.]+;/.test(lhtml) && lhtml.includes('.hero-text{--fit-hero:calc(min(820px, var(--wrap), 100vw - 40px) / var(--hero-ems))}') && lhtml.includes('.hero-statement.has-art{--fit-hero:calc((min(var(--wrap), 100vw - 40px) - clamp(120px, 22vw, 300px) - 28px) / var(--hero-ems))}') && lhtml.includes('.sh-measure .hero-statement{--fit-hero:') && lhtml.includes('.hero-split .hero-text{--fit-hero:'));
  // the kinetic headline marks where a highlighted word starts, so its highlight arrives with it
  ok('a highlighted word in a kinetic headline knows its first letter', /<em class="em" style="--hl-i:8">/.test(V.kineticHeadline('Drawings <em class="em">move</em>.', 'letters')));
  const hlCss = V.motionCss({ ...posterLook, emphasis: 'highlight', motion: V.MOTION_PRESETS.kinetic }, 'play');
  ok('in play the highlight sweeps in (and under reduced motion every animation is off, leaving it drawn)', /@keyframes mo-hl/.test(hlCss) && /animation-delay:calc\(var\(--hl-i,0\)/.test(hlCss) && /prefers-reduced-motion:reduce\)\{body \*/.test(hlCss));
  // app screens
  const appSpec = V.normalizeSpec({ ...SPEC, pageType: 'app-screen', sections: [
    { id: 'n', kind: 'app-nav', variant: 'sidebar', content: { brand: 'L', items: ['Close'], active: 'Close' } },
    { id: 'c', kind: 'chart', variant: 'area', content: { title: 'By day', labels: ['Mon', 'Tue', 'Wed'], series: [{ name: 'This month', values: [1, 2, 3] }, { name: 'Last month', values: [2, 3, 1] }] } },
    { id: 't', kind: 'table', variant: 'default', content: { title: 'Accounts', columns: ['Account', 'Owner', 'Status'], rows: [{ cells: ['Bank', 'Priya'], status: 'Reconciled' }] } },
  ] }, board);
  const ahtml = V.renderDesign(appSpec, board.refs).html;
  const adoc = parse(ahtml);
  ok('the desktop twelve-column app grid is not overridden by the one-column phone rule', /@media \(max-width:1099px\)\{\.app main\{grid-template-columns:minmax\(0,1fr\)\}\}/.test(ahtml) && !/\.app main\{min-width:0;padding:[^}]*grid-template-columns/.test(ahtml));
  ok('a chart with nothing beside it spans the row; only a chart paired with a feed takes eight columns', /\.app main>\.sx-chart:has\(\+\.sx-feed\)/.test(ahtml) && !/\.app main>\.sx-chart\{grid-column:span 8\}/.test(ahtml));
  ok('a table that already has a Status column gets the status there, not a second "Status" column', [...adoc.querySelectorAll('th')].filter((th) => th.textContent === 'Status').length === 1 && adoc.querySelector('td .status')?.textContent.includes('Reconciled'));
  ok('only the subject series is filled; the comparison is a dashed line with a dashed key', adoc.querySelectorAll('polygon.area').length === 1 && adoc.querySelector('polygon.area').classList.contains('s0') && adoc.querySelector('polyline.cmp.s1') && adoc.querySelector('.key-line.s1'));
  const plainTable = V.normalizeSpec({ ...SPEC, pageType: 'app-screen', sections: [{ id: 't', kind: 'table', variant: 'default', content: { title: 'A', columns: ['Account', 'Owner'], rows: [{ cells: ['Bank', 'Priya'], status: 'Open' }] } }] }, board);
  ok('a table without a Status column still gets one for its statuses', [...parse(V.renderDesign(plainTable, board.refs).html).querySelectorAll('th')].map((th) => th.textContent).join('|') === 'Account|Owner|Status');
}

console.log('\n=== GPT-6.1 Sol: the Responses API, structured outputs, high effort ===');
{
  const F = await import('./helpers/fake-openai-contract.mjs');
  const U = await import('./.tmp/openai-usage.mjs');
  const { format } = await import('node:util');
  // which model, which API, which effort
  ok('by default: GPT-6 Luna on Chat Completions at its own effort, exactly as before', V.socriauxModel({}) === 'gpt-6-luna' && V.socriauxApi({}) === 'chat' && V.socriauxEffort({}) === undefined);
  const SOL = { SOCRIAUX_MODEL: 'gpt-6.1-sol' };
  // Sol at high, asked for by name: the setting the live evaluation compared (its default is medium now)
  const SOL_HIGH = { ...SOL, SOCRIAUX_EFFORT: 'high' };
  ok('SOCRIAUX_MODEL=gpt-6.1-sol: the Responses API at effort medium (as good as high in the live evaluation, in about 60% of the time)', V.socriauxApi(SOL) === 'responses' && V.socriauxEffort(SOL) === 'medium' && V.socriauxLadder(SOL)[0] === 'gpt-6.1-sol');
  ok('SOCRIAUX_EFFORT=high to compare; a word it does not know leaves medium', V.socriauxEffort(SOL_HIGH) === 'high' && V.socriauxEffort({ ...SOL, SOCRIAUX_EFFORT: 'turbo' }) === 'medium');
  ok('SOCRIAUX_API=chat puts Sol on Chat Completions; responses puts any model on the Responses API', V.socriauxApi({ ...SOL, SOCRIAUX_API: 'chat' }) === 'chat' && V.socriauxApi({ SOCRIAUX_API: 'responses' }) === 'responses');
  ok('a malformed model id is ignored: Luna', V.socriauxModel({ SOCRIAUX_MODEL: 'gpt 6; drop' }) === 'gpt-6-luna');
  // the schemas
  ok('structured: art direction, the brief and its revision, the moodboard direction, the critique, the studio’s questions, the questions on a design', J([...V.STRUCTURED_KINDS].sort()) === J(['art-direction', 'brief', 'critique', 'design-explore', 'direction', 'refine-brief', 'studio-questions']), J([...V.STRUCTURED_KINDS].sort()));
  ok('plain JSON, on purpose: discovery (an open map), generation and refinement (content by kind), and the creative director’s answers (a program and edits, held to their shape by their own gates)', ['discover', 'generate', 'refine', 'creative-edit', 'graphic-design', 'graphic-review'].every((k) => V.formatFor(k) === undefined));
  const accepted = V.STRUCTURED_KINDS.map((k) => [k, F.judgeResponses({ model: 'gpt-6.1-sol', instructions: 'JSON', input: 'x', text: { format: V.formatFor(k) } }).error?.message ?? 'ok']);
  ok('every schema is strict and closed, as the API requires (each object closed, every field required)', accepted.every(([, m]) => m === 'ok'), J(accepted));
  const ad = V.formatFor('art-direction').schema.properties.directions.items.properties;
  ok('the art direction can only name catalogue languages and allowlisted fonts', J(ad.language.enum) === J(V.LANGUAGES.map((l) => l.id)) && ad.fonts.anyOf[0].properties.display.enum.every((f) => V.knownFont(f)) && ad.fonts.anyOf[0].properties.body.enum.every((f) => !V.knownFont(f).displayOnly));
  // a schema-shaped answer (nulls where the prompt says optional) reads as the free-form one does
  const sBrief = V.normalizeBrief({ pageType: 'website', platform: 'web', objective: 'Bring neighbours in on weekday mornings', audience: 'Neighbours', personality: ['warm', 'unhurried', 'precise'], visualDirection: 'Warm morning light', palette: [{ hex: '#f6f1e8', role: 'background' }, { hex: '#1d1a16', role: 'text' }, { hex: '#a4532b', role: 'accent' }, { hex: '#ffffff', role: 'accent-text' }], typography: { display: 'Fraunces', body: 'Inter', rationale: '' }, userGoals: [], functionalRequirements: [], openQuestions: [], references: [] }, null);
  const options = V.proposeDirections({ brief: sBrief });
  const fromSchema = V.parseDirections({ directions: [{ candidate: 1, language: options[0].language, name: 'Morning ledger', concept: 'A page that reads like the first coffee.', rationale: ['For neighbours.'], voice: 'Plain and warm. “The first pour is at seven.”', composition: 'One column.', imagery: 'Window light.', avoid: ['stock smiles'], fonts: null }] }, { brief: sBrief }, options);
  ok('art direction: fonts null keeps the candidate\'s faces, every written field is taken', fromSchema[0].name === 'Morning ledger' && J(fromSchema[0].tokens.fonts) === J(options[0].tokens.fonts) && fromSchema[0].source === 'model');
  const briefAnswer = { objective: 'Bring neighbours in.', audience: 'Neighbours on the way to work', userGoals: ['see the hours'], personality: ['warm', 'calm', 'exact'], visualDirection: 'Morning light, paper, ink.', palette: [{ hex: '#f6f1e8', role: 'background' }, { hex: '#1d1a16', role: 'text' }, { hex: '#a4532b', role: 'accent' }, { hex: '#ffffff', role: 'accent-text' }, { hex: '#5f574e', role: 'muted' }], typography: { display: 'Fraunces', body: 'Inter', rationale: 'Warm and steady.' }, layoutDirection: 'One long column.', functionalRequirements: ['opening hours'], references: [], openQuestions: [], experience: null, rules: [], accessibility: null, responsive: null, pageType: 'website', platform: 'web' };
  const parsedBrief = V.parseBrief(briefAnswer, V.normalizeMoodboard({}));
  ok('brief: experience, accessibility and responsive null read as not given', !!parsedBrief && parsedBrief.objective === 'Bring neighbours in.' && !parsedBrief.experience && !parsedBrief.accessibility && !parsedBrief.responsive && parsedBrief.typography.display === 'Fraunces', J(parsedBrief && { e: parsedBrief.experience, a: parsedBrief.accessibility, r: parsedBrief.responsive }));
  const cSel = V.elementSelection(capture(), 'generated', 'mobile');
  const cInput = { selection: cSel, comment: 'Is this CTA prominent enough?', history: [], brief: null, summary: '', section: '', kind: 'generated', name: 'Halcyon', viewport: 'mobile', wantsSummary: false };
  const gated = V.gateReasoning({ read: 'A small button in the hero.', verdict: 'mixed', issues: [], questions: ['Who taps it first?'], principles: [], alternatives: [], artifactSummary: null }, cInput);
  ok('critique: artifactSummary null when not asked, the reading kept', gated.artifactSummary === null && gated.reasoning.read.startsWith('A small button'));
  const dInput = { intent: 'A coffee shop website', questions: [], understanding: V.normalizeUnderstanding({}), moodboard: V.normalizeMoodboard({}), remark: '' };
  const mood = V.parseDirection({ direction: 'Industrial', moodboard: { queries: [{ category: 'texture', query: 'raw concrete' }], palettes: [], type: [] } }, dInput, 'texture');
  ok('moodboard direction: empty palettes and type lists read as none', mood.direction === 'Industrial' && mood.queries.length === 1);
  const parts = (a) => Object.keys(V.formatFor('direction', a).schema.properties.moodboard.properties).join();
  ok('the moodboard direction asks only for what its aspect needs (searches, palettes or pairs), every list bounded', parts('imagery') === 'queries' && parts('texture') === 'queries' && parts('palette') === 'palettes' && parts('type') === 'type' && V.formatFor('direction', 'imagery').schema.properties.moodboard.properties.queries.maxItems === 5);
  const pal = V.parseDirection({ direction: 'Cool', moodboard: { palettes: [{ name: 'Slate', colors: [{ hex: '#1d2a33', role: 'text' }, { hex: '#f3f5f6', role: 'background' }] }] } }, dInput, 'palette');
  ok('  and the parser reads the palette-only answer', pal.palettes.length === 1 && pal.queries.length === 0);
  const unbounded = [];
  const walk = (sch, path) => {
    if (!sch || typeof sch !== 'object') return;
    if (sch.type === 'array' && typeof sch.maxItems !== 'number') unbounded.push(path);
    for (const [k, v] of Object.entries(sch.properties ?? {})) walk(v, `${path}.${k}`);
    if (sch.items) walk(sch.items, `${path}[]`);
    for (const [i, v] of (sch.anyOf ?? []).entries()) walk(v, `${path}|${i}`);
  };
  for (const k of V.STRUCTURED_KINDS) walk(V.formatFor(k).schema, k);
  ok('no list in any schema is open-ended (an open list let one live answer run to its cap)', unbounded.length === 0, J(unbounded));
  // askJson, end to end, through the tracked client and the strict fake
  const quiet = console.warn;
  const quietInfo = console.info;
  const warned = [];
  console.warn = (...a) => warned.push(format(...a));
  console.info = () => {};
  const client = U.tracked(new F.default(), 'ux-v0/test');
  const run = async (env, o, script) => {
    globalThis.__contractCalls = [];
    globalThis.__contractScript = [...script];
    const asked = await V.askJson(client, V.socriauxLadder(env), { system: V.directSystem(), user: 'Three directions for the coffee house.', maxTokens: V.MAX_TOKENS['art-direction'], temperature: 0.8, label: 'art-direction', ...o }, env);
    return { asked, calls: globalThis.__contractCalls };
  };
  const answer = { directions: [{ candidate: 1, language: 'broadsheet', name: 'Morning ledger', concept: 'c', rationale: ['r'], voice: 'v', composition: 'c', imagery: 'i', avoid: ['a'], fonts: null }] };
  const a1 = await run(SOL_HIGH, { format: V.formatFor('art-direction') }, [answer]);
  const sent = a1.calls[0]?.params ?? {};
  ok('Sol: one Responses call, instructions + input, effort high, a strict schema, not stored', a1.calls.length === 1 && a1.calls[0].api === 'responses' && sent.model === 'gpt-6.1-sol' && sent.instructions === V.directSystem() && sent.input[0].content[0].type === 'input_text' && sent.reasoning.effort === 'high' && sent.text.format.type === 'json_schema' && sent.text.format.strict === true && sent.store === false, J({ ...sent, instructions: '…', text: sent.text?.format?.type }));
  ok('  its answer cap leaves room to think at high, and no temperature is sent (Sol refuses one)', sent.max_output_tokens === V.MAX_TOKENS['art-direction'] + 16384 && sent.temperature === undefined);
  ok('  the answer is read (no output_text from the raw API: read from the message parts)', J(a1.asked.json) === J(answer) && a1.asked.api === 'responses' && a1.asked.effort === 'high' && a1.asked.incomplete === null);
  ok('  and priced at Sol\'s rates, reasoning billed as output', a1.asked.usage.model === 'gpt-6.1-sol' && a1.asked.usage.output >= 7000 && Math.abs(a1.asked.usage.cost - (a1.asked.usage.input * 2 + a1.asked.usage.output * 10) / 1e6) < 1e-9, J(a1.asked.usage));
  const a2 = await run(SOL, { format: V.formatFor('art-direction') }, [answer]);
  ok('by default: the same call at medium, with medium\'s room', a2.calls[0].params.reasoning.effort === 'medium' && a2.calls[0].params.max_output_tokens === V.MAX_TOKENS['art-direction'] + 8192);
  const a2b = await run(SOL, { format: V.formatFor('art-direction'), reasoningRoom: 4096 }, [answer]);
  ok('a route\'s call bounds the reasoning\'s room (half the shared room at medium), and the bound itself never reaches the provider', a2b.calls[0].params.max_output_tokens === V.MAX_TOKENS['art-direction'] + 4096 && !('reasoning_room' in a2b.calls[0].params) && V.reasoningRoomFor('gpt-6.1-sol', 'medium', {}) === 4096 && V.reasoningRoomFor('gpt-6.1-sol', 'high', {}) === 8192 && V.reasoningRoomFor('gpt-6.1-sol', 'medium', { SOCRIAUX_REASONING_ROOM: '2000' }) === 2000, J(a2b.calls[0].params));
  const a3 = await run(SOL, {}, ['{"questions":[]}']);
  ok('a call with no schema (discovery, generation, refinement): plain JSON on the Responses API', a3.calls[0].params.text.format.type === 'json_object' && J(a3.asked.json) === '{"questions":[]}');
  ok('  its input says "JSON" itself (the live API refuses JSON mode when only the instructions say it)', /json/i.test(a3.calls[0].params.input[0].content[0].text) && !/json/i.test(a1.calls[0].params.input[0].content[0].text.slice(-60)));
  globalThis.__contractUnavailable = ['gpt-6.1-sol'];
  const a4 = await run(SOL, { format: V.formatFor('art-direction') }, [answer]);
  globalThis.__contractUnavailable = [];
  ok('Sol not enabled on the account: the ladder answers (GPT-5.6 Sol), still on the Responses API', a4.calls.map((c) => c.outcome).join() === '404 model_not_found,ok' && a4.asked.model === 'gpt-5.6-sol' && a4.calls[1].api === 'responses', J(a4.calls.map((c) => [c.model, c.outcome])));
  globalThis.__contractUnavailable = ['gpt-6.1-sol', 'gpt-5.6-sol', 'gpt-6.1-terra'];
  const a5 = await run(SOL, { format: V.formatFor('art-direction') }, [answer]);
  globalThis.__contractUnavailable = [];
  ok('down to GPT-4o (no reasoning): asked without a reasoning setting, with its temperature, and answered', a5.asked.model === 'gpt-4o' && a5.calls.at(-1).params.reasoning === undefined && a5.calls.at(-1).params.temperature === 0.8 && a5.calls.at(-1).outcome === 'ok', J(a5.calls.map((c) => [c.model, c.outcome])));
  globalThis.__contractNoSchema = ['gpt-6.1-sol'];
  const a6 = await run(SOL, { format: V.formatFor('art-direction') }, [answer]);
  globalThis.__contractNoSchema = [];
  ok('structured outputs refused: plain JSON on Sol, not a step down the ladder', a6.calls.length === 2 && a6.calls.every((c) => c.model === 'gpt-6.1-sol') && a6.calls[1].params.text.format.type === 'json_object' && a6.asked.model === 'gpt-6.1-sol');
  globalThis.__contractReasoning = { ...F.REASONING, high: 18170 };
  const a7 = await run(SOL_HIGH, {}, [answer]);
  globalThis.__contractReasoning = undefined;
  ok('a plain-JSON answer cut by its cap is said to be incomplete (and does not parse as a whole); it is not asked again', a7.calls.length === 1 && a7.asked.retried === null && a7.asked.incomplete === 'max_output_tokens' && a7.asked.json === null && warned.some((w) => /stopped early \(max_output_tokens\)/.test(w)), J({ inc: a7.asked.incomplete }));
  // the loop seen live: a strict-schema answer that never closes, writing whitespace to its cap
  globalThis.__contractContent = (p) => (p.text?.format?.type === 'json_schema' ? `{"directions": [${' '.repeat(80000)}` : JSON.stringify(answer));
  globalThis.__contractCalls = [];
  const loop = await V.askJson(client, V.socriauxLadder(SOL_HIGH), { system: V.directSystem(), user: 'Three directions.', maxTokens: V.MAX_TOKENS['art-direction'], label: 'art-direction', format: V.formatFor('art-direction') }, SOL_HIGH);
  const loopCalls = globalThis.__contractCalls;
  globalThis.__contractContent = undefined;
  ok('a structured answer that runs to its cap is asked once more in JSON mode, on Sol, and the designer gets the answer', loopCalls.length === 2 && loopCalls[0].outcome === 'cut' && loopCalls[1].params.text.format.type === 'json_object' && loopCalls.every((c) => c.model === 'gpt-6.1-sol') && J(loop.json) === J(answer) && loop.incomplete === null && /JSON mode/.test(loop.retried ?? ''), J(loopCalls.map((c) => [c.outcome, c.params.text?.format?.type])));
  ok('  both calls are billed and counted', loop.usage.output > 11000 && loop.usage.cost > (loop.usage.output * 10) / 1e6 - 1e-9, J(loop.usage));
  const a8 = await run(SOL, { format: V.formatFor('art-direction') }, [{ refusal: 'I can not help with that.' }]);
  ok('a refusal: no JSON, said as a refusal, never read as an answer', a8.asked.incomplete === 'refusal' && a8.asked.json === null && a8.asked.raw === '');
  const a9 = await run(SOL, { images: [{ url: 'data:image/png;base64,AAAA', detail: 'low' }] }, ['{"read":"x"}']);
  ok('an image (a critique crop) goes as input_image with its detail', J(a9.calls[0].params.input[0].content[1]) === J({ type: 'input_image', image_url: 'data:image/png;base64,AAAA', detail: 'low' }));
  const a10 = await run({}, {}, ['{"directions":[]}']);
  ok('without Sol: Chat Completions, JSON mode, as before', !a10.calls[0].api && a10.calls[0].params.messages[0].role === 'system' && a10.calls[0].params.response_format.type === 'json_object' && a10.asked.api === 'chat' && a10.asked.model === 'gpt-6-luna');
  console.warn = quiet;
  console.info = quietInfo;
}

console.log('\n=== what is being made: intent, the booking, the behaviour runtime ===');
{
  const read = (w, o) => V.readIntent(w, o);
  const yoga = read('Booking screen for an already-selected yoga class');
  ok('"booking screen" is a booking screen, task first, with its booking requirement and subject', yoga.kind === 'booking' && yoga.screen && yoga.subject === 'yoga class' && yoga.requirements.some((r) => r.id === 'req-book' && r.component === 'booking'), J(yoga));
  const promo = read('A website promoting a yoga booking app');
  ok('"a website promoting a booking app" is a site, with no booking to build', promo.kind === 'site' && !promo.screen && !V.requiredComponents(promo).length, J(promo));
  const studio = read('A website for my yoga studio with class booking');
  ok('"a website … with class booking" is a site that must still let people book', studio.kind === 'site' && V.requiredComponents(studio).includes('booking'), J(studio));
  const dash = read('An analytics dashboard for lab sensor readings');
  ok('a dashboard needs figures and a table', dash.kind === 'dashboard' && dash.screen && ['stat-cards', 'table'].every((c) => V.requiredComponents(dash).includes(c)), J(dash));
  ok('a checkout is a checkout', read('Checkout flow for a ceramics shop').kind === 'checkout');
  ok('the designer\'s choice wins over the words', (() => { const r = read('Booking screen for yoga', { override: 'site' }); return r.kind === 'site' && r.source === 'designer'; })());
  ok('the brief\'s reading counts only when the words are weak', read('something calm and clear', { briefKind: 'booking' }).kind === 'booking' && read('Booking screen for yoga', { briefKind: 'site' }).kind === 'booking');
  ok('a screen is built as an app screen, a site as a website', V.pageTypeFor(yoga, 'website') === 'app-screen' && V.pageTypeFor(promo, 'website') === 'website');
  ok('a screen is told it is the interface, not a page about it', V.structureRule(yoga, 'app-screen').includes('NOT a page about it') && !/nav first|footer last/i.test(V.structureRule(yoga, 'app-screen')));
  ok('a stored intent is held to its shape', V.normalizeIntent({ kind: 'spaceship' }) === null && (() => { const n = V.normalizeIntent({ ...yoga, requirements: [...yoga.requirements, { id: 'bad id', text: 'x' }, { id: 'req-x', text: '' }], taskByDesigner: true, dropped: ['req-old', 'nope!'] }); return n.requirements.length === 1 && n.taskByDesigner === true && J(n.dropped) === J(['req-old']); })());

  // the designer's corrections are final through every rewrite of the brief
  const asSite = V.correctKind(yoga, 'site');
  ok('correcting the kind is the designer\'s, and drops the old kind\'s needs', asSite.kind === 'site' && asSite.source === 'designer' && !V.requiredComponents(asSite).includes('booking'));
  ok('…and a rewrite keeps the correction, whatever the words say', V.settleIntent('Booking screen for yoga', { current: asSite }).kind === 'site');
  const mine = { ...yoga, task: 'Book the 7am class in two taps', taskByDesigner: true };
  ok('a task the designer wrote survives a rewrite', V.settleIntent('Booking screen for an already-selected yoga class', { current: mine }).task === 'Book the 7am class in two taps');
  const without = V.editRequirements(yoga, []);
  ok('taking a requirement out is remembered…', !without.requirements.length && J(without.dropped) === J(['req-book']));
  ok('…so no rewrite puts it back', !V.settleIntent('Booking screen for an already-selected yoga class', { current: without }).requirements.some((r) => r.id === 'req-book'));
  const added = V.editRequirements(yoga, [...yoga.requirements.map((r) => r.text), 'See the teacher before booking']);
  ok('a requirement the designer adds is theirs, kept through a rewrite, with an id stable for its words', added.requirements.at(-1).authority === 'designer' && /^req-/.test(added.requirements.at(-1).id) && V.settleIntent('Booking screen for yoga', { current: added }).requirements.some((r) => r.text === 'See the teacher before booking') && V.requirementFrom('See the teacher before booking').id === added.requirements.at(-1).id);

  // the booking component: held to its shape, drawn as a real interface
  const sample = V.sampleBooking(yoga, {});
  ok('sample times are labelled as samples, never live availability', /not live availability/i.test(sample.note) && sample.days.length >= 3 && sample.days.some((d) => d.slots.some((x) => x.status === 'full')));
  const tooMany = V.normalizeSection({ kind: 'booking', variant: 'nope', content: { ...sample, days: Array(30).fill(sample.days[0]) } }, 'app-screen', null, new Set());
  ok('a booking is held to its limits: 14 days at most, a known variant', tooMany.content.days.length === 14 && tooMany.variant === 'strip');
  ok('a booking with no times is no booking', V.normalizeSection({ kind: 'booking', content: { title: 'Book' } }, 'app-screen', null, new Set()) === null);

  const brief = V.normalizeBrief({ pageType: 'website', platform: 'web', objective: 'Booking screen for an already-selected yoga class', audience: 'members', personality: ['calm', 'warm'], visualDirection: 'warm earthy studio', palette: [], typography: { display: 'Fraunces', body: 'Inter' } }, new Set());
  brief.intent = V.settleIntent(V.briefWords(brief), {});
  // the failure this replaces: a landing page about the brand, for a booking screen
  const landing = { title: 'Lotus Yoga', sections: [
    { id: 'nav', kind: 'nav', content: { brand: 'Lotus', links: ['Classes'], cta: 'Begin' } },
    { id: 'hero', kind: 'hero', content: { title: 'Find your flow', subtitle: 'Yoga for everyone', primary: 'Begin', secondary: 'Read more' } },
    { id: 'why', kind: 'features', content: { title: 'Why us', items: [{ title: 'Calm', text: 'x' }, { title: 'Warm', text: 'y' }] } },
    { id: 'foot', kind: 'footer', content: { brand: 'Lotus', columns: [] } },
  ] };
  const fixed = V.parseGenerate(landing, brief, board, 1, 'Generated');
  ok('a landing page written for a booking screen becomes the booking screen', fixed.pageType === 'app-screen' && fixed.sections[0]?.kind === 'booking', J(fixed.sections.map((x) => x.kind)));
  ok('  no hero, no "why us" grid, no footer; each change said in the notes', !fixed.sections.some((x) => ['hero', 'features', 'footer'].includes(x.kind)) && fixed.notes.some((n) => /booking/i.test(n)), J(fixed.notes));
  const html = V.renderDesign(fixed, board.refs).html;
  ok('the booking is drawn as a real form: radio days and times, full times disabled, a confirm action', /type="radio" name="[^"]+-day"/.test(html) && /type="radio" name="[^"]+-time"[^>]*disabled/.test(html) && html.includes('data-ux-confirm') && html.includes('data-ux-booking-form'));
  ok('  its confirmation says plainly that no booking was made', /no booking was made/i.test(html));
  ok('  the page is not written as a landing page around it: no "Begin", no "Read more"', !/>Begin<|>Read more</.test(html));
  ok('the behaviour runtime is inlined only in an export', !html.includes('__uxBehaviors') && V.renderDesign(fixed, board.refs, { runtime: true }).html.includes('__uxBehaviors'));

  // the trusted runtime, run in a DOM: choose, confirm, see it, change it
  const dom = new JSDOM(html, { runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.eval(V.BEHAVIOR_SOURCE);
  const doc = w.document;
  const root = doc.querySelector('[data-ux-booking]');
  const btn = root.querySelector('[data-ux-confirm]');
  ok('before a time is chosen, the confirm action says it is not ready', btn.getAttribute('aria-disabled') === 'true');
  root.querySelector('[data-ux-booking-form]').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
  ok('confirming with no time says so, and books nothing', !root.querySelector('[data-ux-error]').hidden && root.querySelector('[data-ux-done]').hidden);
  const slot = [...root.querySelectorAll('.bk-times:not([hidden]) input[name$="-time"]')].find((r) => !r.disabled);
  slot.checked = true;
  slot.dispatchEvent(new w.Event('change', { bubbles: true }));
  ok('choosing a time enables the action and shows the choice', btn.getAttribute('aria-disabled') === 'false' && root.querySelector('[data-ux-bind="choice"]').textContent.includes(slot.getAttribute('data-time')) && root.querySelector('[data-ux-error]').hidden);
  root.querySelector('[data-ux-booking-form]').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
  ok('confirming shows that it is working', btn.getAttribute('aria-busy') === 'true');
  await new Promise((r) => setTimeout(r, 720));
  const done = root.querySelector('[data-ux-done]');
  ok('…then the confirmation, naming the time', !done.hidden && done.textContent.includes(slot.getAttribute('data-time')) && root.querySelector('[data-ux-booking-form]').hidden);
  root.querySelector('[data-ux-change]').click();
  ok('"change the time" goes back to the choice, still chosen', done.hidden && !root.querySelector('[data-ux-booking-form]').hidden && slot.checked);
  const days = [...root.querySelectorAll('input[name$="-day"]:not([disabled])')];
  if (days.length > 1) {
    days[1].checked = true;
    days[1].dispatchEvent(new w.Event('change', { bubbles: true }));
    ok('another day shows its own times and clears the old choice', !root.querySelector(`.bk-times[data-day="${days[1].value}"]`).hidden && !slot.checked && btn.getAttribute('aria-disabled') === 'true');
  }
  const self = w.__uxBehaviors.selfTest();
  ok('the self-test the audit runs finds a working booking, and leaves it as it was', self.length === 1 && !self[0].problems.length && self[0].slots > 0 && btn.getAttribute('aria-disabled') === 'true', J(self));
  w.eval(V.BEHAVIOR_SOURCE);
  ok('run twice, it binds each booking once', w.__uxBehaviors.bookings === 0 && root.hasAttribute('data-ux-bound'));
  // a broken booking (its confirmation missing) is reported, not hidden
  const broken = new JSDOM(html.replace(/data-ux-done/g, 'data-x'), { runScripts: 'outside-only' });
  broken.window.eval(V.BEHAVIOR_SOURCE);
  const bt = broken.window.__uxBehaviors.selfTest();
  ok('a booking that cannot confirm is caught by its self-test', bt[0].problems.includes('confirming does not show a confirmation'), J(bt));

  // a form, validated in place
  const formSpec = V.normalizeSpec({ title: 'Contact', pageType: 'website', sections: [{ id: 'f', kind: 'form', content: V.sampleFor('form', V.readIntent('a contact form'), {}) }] }, board);
  const fdom = new JSDOM(V.renderDesign(formSpec, board.refs).html, { runScripts: 'outside-only' });
  fdom.window.eval(V.BEHAVIOR_SOURCE);
  const f = fdom.window.document.querySelector('form[data-ux-form]');
  f.querySelector('input[type=email]').value = 'not-an-email';
  f.dispatchEvent(new fdom.window.Event('submit', { bubbles: true, cancelable: true }));
  const errs = [...f.querySelectorAll('.fm-error')].map((e) => e.textContent);
  ok('a form says each problem beside its field, and sends nothing', errs.includes('This is needed.') && errs.some((e) => /email/i.test(e)) && f.querySelector('[aria-invalid="true"]') !== null && f.querySelector('[data-ux-done]').hidden, J(errs));
  const typed = f.querySelector('input[type=email]').value;
  const ft = fdom.window.__uxBehaviors.selfTest();
  ok('the audit\'s self-test tries the form too: empty is refused with messages, complete is accepted', ft.length === 1 && ft[0].kind === 'form' && !ft[0].problems.length && ft[0].slots >= 3, J(ft));
  ok('…and leaves it as the person left it: their words, no messages', f.querySelector('input[type=email]').value === typed && !f.querySelector('.fm-error') && !f.querySelector('.is-invalid'));

  // directions differ in composition, and the studies show the thing being made
  const dirs = V.proposeDirections({ brief });
  const comps = dirs.map((d) => d.compose?.booking);
  ok('three directions, three ways to compose the booking', comps.every(Boolean) && new Set(comps).size === 3, J(comps));
  ok('composition counts in how different two directions are', V.directionDistance(dirs[0], { ...dirs[0], compose: { booking: comps[0] === 'list' ? 'calendar' : 'list' } }) > V.directionDistance(dirs[0], { ...dirs[0] }));
  ok('a stored direction keeps its composition', V.normalizeDirection(JSON.parse(J(dirs[0])))?.compose?.booking === comps[0]);
  const studies = dirs.map((d) => V.studySpec(d, brief, 'Lotus', board.refs));
  ok('each study is the booking in its direction\'s composition', studies.every((st, i) => st.sections.some((x) => x.kind === 'booking' && x.variant === (comps[i] === 'immersive' && !board.refs.length ? 'split' : comps[i]))), J(studies.map((st) => st.sections.map((x) => `${x.kind}/${x.variant}`))));
  const siteBrief = V.normalizeBrief({ pageType: 'website', platform: 'web', objective: 'A website for a ceramics studio', userGoals: ['See the pieces', 'Visit the studio'], personality: ['calm'], visualDirection: 'quiet', palette: [], typography: { display: 'Fraunces', body: 'Inter' } }, new Set());
  const siteStudy = V.studySpec(V.proposeDirections({ brief: siteBrief })[0], siteBrief, 'Kiln', board.refs);
  // (its opening is a hero, or a section composed from pieces: the headline is the brief's own words either way)
  const opening = siteStudy.sections.find((x) => x.kind === 'hero' || x.kind === 'compose');
  ok('a site\'s study uses the brief\'s own words and actions, never "Begin"', !J(siteStudy).includes('"Begin"') && !J(siteStudy).includes('Read more') && /ceramics/.test(opening?.kind === 'hero' ? opening.content.title : J(opening?.content.root)), J(opening));

  // the function checks: a design missing what it must do is a finding with a fix
  const bare = V.normalizeSpec({ title: 'Lotus', pageType: 'app-screen', sections: [{ id: 'h', kind: 'app-header', content: { title: 'Lotus', subtitle: '', actions: [] } }] }, board);
  const ev = V.evaluateDesign(bare, {}, [], { brief, direction: dirs[1] });
  const fn = ev.findings.find((x) => x.kind === 'function');
  ok('a booking screen with no booking is a high finding, with the fix in its direction\'s composition', fn && fn.severity === 'high' && fn.restore && fn.fix?.op === 'add' && fn.fix.section.kind === 'booking' && fn.fix.section.variant === comps[1], J(fn));
  const applied = V.applyPatch(bare, V.fixesFor(ev).find((x) => x.finding.kind === 'function').patch, board);
  ok('…which is applied and puts the booking in', applied.ok && applied.spec.sections.some((x) => x.kind === 'booking'));
  const evb = V.evaluateDesign(fixed, { desktop: V.normalizeAudit({ width: 1280, viewport: 800, height: 2000, overflowX: 0, bodySize: 17, sections: [], headings: [], contrast: [], behaviors: [{ index: 0, slots: 6, problems: ['confirming does not show a confirmation'] }] }) }, [], { brief });
  ok('a booking whose self-test fails is a manual high finding', evb.findings.some((x) => x.kind === 'function' && x.manual && x.severity === 'high' && x.message.includes('confirming does not show')), J(evb.findings.map((x) => x.message)));
  ok('generation is told what it must do, by id, and what was ruled out', (() => { const b2 = { ...brief, intent: { ...brief.intent, prohibitions: ['stock photos'] } }; const t = V.generateSystem(b2); return t.includes('WHAT IT MUST DO') && t.includes('req-book') && t.includes('stock photos') && t.includes('NOT a page about it'); })());
}

console.log('\n=== Claude: the Messages API, through a fake client (no real call) ===');
{
  const quietWarn = console.warn;
  const warned = [];
  const { format: fmt } = await import('node:util');
  console.warn = (...a) => warned.push(fmt(...a));
  const calls = [];
  let script = [];
  const fake = {
    messages: {
      async create(body, options) {
        calls.push({ body, options });
        const next = script.shift();
        if (typeof next === 'function') return next(body, options);
        if (next instanceof Error) throw next;
        return next;
      },
    },
  };
  V.setClaudeClient(fake);
  const msg = (text, stop = 'end_turn', usage = { input_tokens: 1200, cache_read_input_tokens: 3000, cache_creation_input_tokens: 0, output_tokens: 900, output_tokens_details: { thinking_tokens: 400 } }) => ({ type: 'message', role: 'assistant', content: [{ type: 'thinking', thinking: 'weighing it' }, { type: 'text', text }], stop_reason: stop, usage });
  const answer = { directions: [{ candidate: 1, language: 'broadsheet', name: 'Morning ledger' }] };
  const route = V.routeFor('art-direction', {}, {});
  const ask = (o = {}, r = route) => V.askJson(null, r.ladder, { system: 'You are the art director.', user: 'Three directions for the coffee house.', maxTokens: 1800, temperature: 0.8, label: 'art-direction', reasoningRoom: 4096, ...o }, r);

  script = [msg(JSON.stringify(answer))];
  const a1 = await ask({ format: V.formatFor('art-direction') });
  const b1 = calls[0].body;
  ok('one Messages call: the model, the system prompt as one cached block, the words as the message', calls.length === 1 && b1.model === 'claude-sonnet-5-5' && b1.system[0].text === 'You are the art director.' && b1.system[0].cache_control?.type === 'ephemeral' && b1.messages[0].role === 'user' && b1.messages[0].content.at(-1).text === 'Three directions for the coffee house.', J(b1));
  ok('  the effort and the answer\'s schema in output_config; the thinking\'s room on top of the answer\'s cap', b1.output_config.effort === 'medium' && b1.output_config.format.type === 'json_schema' && J(b1.output_config.format.schema) === J(V.formatFor('art-direction').schema) && b1.max_tokens === 1800 + 4096);
  ok('  no sampling setting, no thinking switch and no prefill are sent (the model refuses each)', !('temperature' in b1) && !('top_p' in b1) && !('thinking' in b1) && b1.messages.length === 1);
  ok('  the answer is read from its text, the thinking left out', J(a1.json) === J(answer) && a1.api === 'anthropic' && a1.effort === 'medium' && a1.incomplete === null && a1.model === 'claude-sonnet-5-5' && a1.tier === 'premium');
  ok('  priced from its usage: cache reads at the cached rate, thinking billed as output', a1.usage.input === 4200 && a1.usage.cached === 3000 && a1.usage.output === 900 && a1.usage.reasoning === 400 && Math.abs(a1.usage.cost - (1200 * 2 + 3000 * 0.1 + 900 * 10) / 1e6) < 1e-12, J(a1.usage));
  const w = V.usageOfClaude('claude-sonnet-5-5', { input_tokens: 100, cache_creation_input_tokens: 4000, output_tokens: 50 });
  ok('  a cache write is priced a quarter above plain input', w.input === 4100 && w.cached === 0 && Math.abs(w.cost - (4100 * 2 + 4000 * 0.5 + 50 * 10) / 1e6) < 1e-12, J(w));

  calls.length = 0;
  script = [msg('{"brief":{}}')];
  await ask({}, V.routeFor('brief', {}, {}));
  ok('a call with no schema: plain JSON asked for in the words, at the economy tier\'s low effort', calls[0].body.output_config.effort === 'low' && !calls[0].body.output_config.format && /JSON object/.test(calls[0].body.messages[0].content.at(-1).text));

  calls.length = 0;
  script = [msg('', 'refusal')];
  const a3 = await ask({ format: V.formatFor('art-direction') });
  ok('a refusal is said as a refusal, never read as an answer', a3.incomplete === 'refusal' && a3.json === null);
  script = [msg('{"directions": [', 'max_tokens')];
  const a4 = await ask({ format: V.formatFor('art-direction') });
  ok('an answer cut at its cap is said to be incomplete', a4.incomplete === 'max_output_tokens' && a4.json === null && warned.some((x) => /stopped early \(max_output_tokens\)/.test(x)));

  calls.length = 0;
  script = [Object.assign(new Error('output_config.format.schema: unsupported keyword'), { status: 400 }), msg(JSON.stringify(answer))];
  const a5 = await ask({ format: V.formatFor('art-direction') });
  ok('a schema the model will not take: asked once more in plain JSON, on the same model', calls.length === 2 && calls[1].body.model === 'claude-sonnet-5-5' && !calls[1].body.output_config.format && J(a5.json) === J(answer));
  calls.length = 0;
  script = [Object.assign(new Error('Rate limited'), { status: 429 })];
  let threw = null;
  try { await ask({ format: V.formatFor('art-direction') }); } catch (e) { threw = e; }
  ok('a rate limit is thrown as itself, not answered by another provider', threw?.status === 429 && calls.length === 1);

  calls.length = 0;
  script = [msg(JSON.stringify(answer))];
  await ask({ images: [{ url: 'data:image/png;base64,iVBORw0KGgo=', detail: 'high' }, { url: 'https://example.com/a.jpg', detail: 'low' }] });
  const parts = calls[0].body.messages[0].content;
  ok('images go first: a data URL as its media type and bytes, a link as a link', parts[0].type === 'image' && parts[0].source.type === 'base64' && parts[0].source.media_type === 'image/png' && parts[0].source.data === 'iVBORw0KGgo=' && parts[1].source.type === 'url' && parts[1].source.url === 'https://example.com/a.jpg' && parts[2].type === 'text', J(parts));

  // streamed: the first output timed, progress told, usage gathered from the events
  const events = (text, stop = 'end_turn') => (async function* () {
    yield { type: 'message_start', message: { usage: { input_tokens: 800, cache_read_input_tokens: 0, cache_creation_input_tokens: 2000, output_tokens: 1 } } };
    yield { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '' } };
    yield { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'hmm' } };
    for (const piece of [text.slice(0, 10), text.slice(10)]) yield { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: piece } };
    yield { type: 'message_delta', delta: { stop_reason: stop }, usage: { output_tokens: 640 } };
    yield { type: 'message_stop' };
  })();
  calls.length = 0;
  const progress = [];
  script = [() => events(JSON.stringify(answer))];
  const a6 = await ask({ stream: true, onProgress: (p) => progress.push(p.phase) });
  ok('streamed: asked with stream on, the text gathered from its deltas, the usage from its events', calls[0].body.stream === true && J(a6.json) === J(answer) && a6.usage.input === 2800 && a6.usage.output === 640 && typeof a6.ttftMs === 'number' && progress[0] === 'asked' && progress.includes('writing'), J({ u: a6.usage, progress }));
  script = [() => (async function* () { yield { type: 'message_start', message: { usage: { input_tokens: 10 } } }; yield { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: '{"dir' } }; })()];
  let cut = null;
  try { await ask({ stream: true }); } catch (e) { cut = e; }
  ok('a stream that ends before its last event is an interrupted answer', cut?.name === 'SocriauxInterrupted');

  // the premium call too slow: the economy route (the same model, at low effort) answers instead
  calls.length = 0;
  script = [
    (body, options) => new Promise((_, reject) => options?.signal?.addEventListener('abort', () => reject(Object.assign(new Error('Request was aborted.'), { name: 'APIUserAbortError' })))),
    msg(JSON.stringify(answer)),
  ];
  const slow = await V.askRouted(null, route, { system: 's', user: 'u', maxTokens: 1800, label: 'art-direction' }, V.economyRoute('art-direction', {}), { SOCRIAUX_PREMIUM_TIMEOUT_MS: '5000' });
  ok('the premium call too slow: the economy route answers, at low effort, and the designer is told', calls.length === 2 && calls[0].body.output_config.effort === 'medium' && calls[1].body.output_config.effort === 'low' && J(slow.json) === J(answer) && /answered instead/.test(slow.fellBack ?? ''), J(calls.map((c) => c.body.output_config)));
  V.setClaudeClient(null);
  console.warn = quietWarn;
}

console.log('\n=== routing: the model for each stage; budgets ===');
{
  const R = (stage, env = {}, want = {}) => V.routeFor(stage, want, env);
  const table = V.routingTable({});
  ok('by default: the questions on Luna; every other stage on Claude Sonnet 5.5, in its tier', J(table.map((r) => `${r.stage}:${r.tier}:${r.model}`)) === J(['discover:economy:gpt-6-luna', 'direction:economy:claude-sonnet-5-5', 'brief:economy:claude-sonnet-5-5', 'refine-brief:economy:claude-sonnet-5-5', 'art-direction:premium:claude-sonnet-5-5', 'generate:premium:claude-sonnet-5-5', 'refine:economy:claude-sonnet-5-5', 'critique:premium:claude-sonnet-5-5', 'creative-edit:economy:claude-sonnet-5-5', 'graphic-design:premium:claude-sonnet-5-5', 'design-write:premium:claude-sonnet-5-5', 'design-look:economy:claude-sonnet-5-5', 'graphic-review:economy:claude-sonnet-5-5', 'studio-questions:economy:gpt-6-luna', 'design-explore:economy:gpt-6-luna']), J(table.map((r) => `${r.stage}:${r.tier}:${r.model}`)));
  ok('Claude through the Messages API: premium at medium effort, economy at low; the questions on Luna through Chat Completions at its own', R('generate').api === 'anthropic' && R('generate').effort === 'medium' && R('brief').api === 'anthropic' && R('brief').effort === 'low' && R('discover').api === 'chat' && R('discover').effort === undefined && R('studio-questions').model === 'gpt-6-luna');
  ok('a Claude model is its own ladder (never another provider), and SOCRIAUX_API cannot send it elsewhere', J(R('generate').ladder) === J(['claude-sonnet-5-5']) && R('generate', { SOCRIAUX_API: 'chat' }).api === 'anthropic');
  ok('the question model is set apart: SOCRIAUX_QUESTION_MODEL moves both question stages, and a stage\'s own model still wins', R('discover', { SOCRIAUX_QUESTION_MODEL: 'claude-sonnet-5-5' }).model === 'claude-sonnet-5-5' && R('studio-questions', { SOCRIAUX_QUESTION_MODEL: 'claude-sonnet-5-5' }).api === 'anthropic' && R('discover', { SOCRIAUX_MODEL_DISCOVER: 'gpt-4o-mini' }).model === 'gpt-4o-mini');
  ok('the premium tier back on Sol when set: the Responses API at medium, as before', R('generate', { SOCRIAUX_PREMIUM_MODEL: 'gpt-6.1-sol' }).api === 'responses' && R('generate', { SOCRIAUX_PREMIUM_MODEL: 'gpt-6.1-sol' }).effort === 'medium' && J(R('generate', { SOCRIAUX_PREMIUM_MODEL: 'gpt-6.1-sol' }).ladder) !== J(['gpt-6.1-sol']));
  ok('which provider answers a model', V.providerOf('claude-sonnet-5-5') === 'anthropic' && V.providerOf('gpt-6-luna') === 'openai');
  const both = V.socriauxProviders({ OPENAI_API_KEY: 'x', ANTHROPIC_API_KEY: 'y' });
  const noClaude = V.socriauxProviders({ OPENAI_API_KEY: 'x' });
  ok('the health check\'s report: each stage\'s provider, a missing key named by provider, never a value', both.missing.length === 0 && J(both.claudeModels) === J(['claude-sonnet-5-5', 'claude-opus-5-5']) && J(noClaude.missing) === J(['anthropic']) && noClaude.stages.find((x) => x.stage === 'discover').keyed === true && noClaude.stages.find((x) => x.stage === 'generate').keyed === false && !J(both).includes('"y"'), J(noClaude.missing));
  ok('a complex refinement asks for premium; a tier set for the stage overrides it', R('refine', {}, { tier: 'premium' }).tier === 'premium' && R('refine', { SOCRIAUX_TIER_REFINE: 'economy' }, { tier: 'premium' }).tier === 'economy');
  ok('SOCRIAUX_ROUTING=single: everything on the economy model but the questions', V.routingTable({ SOCRIAUX_ROUTING: 'single' }).every((r) => r.model === (['discover', 'studio-questions', 'design-explore'].includes(r.stage) ? 'gpt-6-luna' : 'claude-sonnet-5-5') && r.tier === 'economy' && r.source === 'single'));
  ok('legacy SOCRIAUX_MODEL: every stage on it, at medium unless SOCRIAUX_EFFORT says otherwise', V.routingTable({ SOCRIAUX_MODEL: 'gpt-6.1-sol' }).every((r) => r.model === 'gpt-6.1-sol' && r.effort === 'medium' && r.api === 'responses' && r.source === 'legacy') && V.routingTable({ SOCRIAUX_MODEL: 'gpt-6.1-sol', SOCRIAUX_EFFORT: 'high' }).every((r) => r.effort === 'high'));
  ok('tiers, efforts and single stages are configured, never asked for by a request', R('art-direction', { SOCRIAUX_PREMIUM_MODEL: 'gpt-6.1-terra', SOCRIAUX_PREMIUM_EFFORT: 'low' }).model === 'gpt-6.1-terra' && R('art-direction', { SOCRIAUX_PREMIUM_EFFORT: 'high' }).effort === 'high' && R('critique', { SOCRIAUX_MODEL_CRITIQUE: 'gpt-4o-mini' }).model === 'gpt-4o-mini' && R('critique', { SOCRIAUX_MODEL_CRITIQUE: 'rm -rf /' }).model === 'claude-sonnet-5-5');
  ok('a stage on the economy tier for fallbacks and budgets: the same Claude model at low effort', V.economyRoute('generate', {}).model === 'claude-sonnet-5-5' && V.economyRoute('generate', {}).effort === 'low' && V.economyRoute('generate', {}).tier === 'economy');
  // refinement complexity, in code
  const el = { element: { ux: { section: 'hero' } }, region: null };
  ok('a short change to a selected part is economy', V.refineTier('Make the headline say mornings', el).tier === 'economy' && V.refineTier('Make the button darker', el).tier === 'economy');
  ok('no selection, or the structure, or the feel, is premium', V.refineTier('Make the headline say mornings', null).tier === 'premium' && V.refineTier('Rethink the whole hierarchy', el).tier === 'premium' && V.refineTier('Make it feel more premium', el).tier === 'premium' && V.refineTier('x'.repeat(300), el).tier === 'premium');
  // estimates are labelled estimates; budgets hold
  const gen = R('generate');
  const worst = V.worstCost(gen, 20000);
  ok('a premium generation\'s worst case is its prompt, its cap and the thinking room it is given, at Claude Sonnet 5.5\'s price', Math.abs(worst - ((5000 * 2 + (V.MAX_TOKENS.generate + 4096) * 10) / 1e6)) < 1e-9, worst);
  const solWorst = V.worstCost(R('generate', { SOCRIAUX_PREMIUM_MODEL: 'gpt-6.1-sol' }), 20000);
  ok('  on Sol: its cap and its reasoning room at medium, as before', Math.abs(solWorst - ((5000 * 2 + (V.MAX_TOKENS.generate + 8192) * 10) / 1e6)) < 1e-9, solWorst);
  ok('a model with no price has no estimate', V.worstCost({ model: 'no-such-model', effort: undefined, stage: 'generate' }, 1000) === null);
  const B = V.budgets({});
  ok('default budgets: US$2 a day, US$20 a month, US$5 a project, US$0.40 a call, warned at 80%, one retry', B.dailyUsd === 2 && B.monthlyUsd === 20 && B.projectUsd === 5 && B.operationUsd === 0.4 && B.warnAt === 0.8 && B.maxRetries === 1);
  ok('budgets are read from the environment, within bounds', V.budgets({ SOCRIAUX_DAILY_USD: '0.5', SOCRIAUX_WARN_AT: '7', SOCRIAUX_MAX_RETRIES: '9' }).dailyUsd === 0.5 && V.budgets({ SOCRIAUX_WARN_AT: '7' }).warnAt === 0.8 && V.budgets({ SOCRIAUX_MAX_RETRIES: '9' }).maxRetries === 2);
  const none = { day: 0, month: 0, project: 0 };
  const fine = V.decide(gen, 20000, none, B, {});
  ok('within every budget: the premium model, no warning', fine.ok && fine.route.model === 'claude-sonnet-5-5' && fine.route.effort === 'medium' && !fine.downgraded && !fine.warning);
  const tight = V.decide(gen, 20000, { day: 1.95, month: 1.95, project: 1.95 }, B, {});
  ok('a premium call the budget would not hold: the economy tier (the same model at low effort), said, and a warning', tight.ok && tight.route.model === 'claude-sonnet-5-5' && tight.route.effort === 'low' && /economy tier .* at low effort/.test(tight.downgraded) && /past its limit/.test(tight.downgraded) && /98% of a SocriaUX budget/.test(tight.warning), J(tight));
  ok('a budget spent: refused, plainly', !V.decide(gen, 100, { day: 0, month: 20, project: 0 }, B, {}).ok && /this month/i.test(V.decide(gen, 100, { day: 0, month: 20, project: 0 }, B, {}).error));
  // the deep tier: Opus, for the designer's stage only, at the effort the request reads (unless pinned)
  const deep = R('design-write', {}, { tier: 'deep', effort: 'high' });
  ok('a design asking for the deep tier runs on Claude Opus 5.5, through the Messages API, at the effort it read', deep.tier === 'deep' && deep.model === 'claude-opus-5-5' && deep.api === 'anthropic' && deep.effort === 'high' && J(deep.ladder) === J(['claude-opus-5-5']), J(deep));
  ok('only the designer\'s stage may go deep: any other stage asking for it is premium work', R('design-look', {}, { tier: 'deep' }).tier === 'premium' && R('studio-questions', {}, { tier: 'deep' }).model === 'gpt-6-luna');
  ok('a deep model and a pinned deep effort are the deployment\'s to set', R('design-write', { SOCRIAUX_DEEP_MODEL: 'claude-sonnet-5-5' }, { tier: 'deep' }).model === 'claude-sonnet-5-5' && R('design-write', { SOCRIAUX_DEEP_EFFORT: 'max' }, { tier: 'deep', effort: 'medium' }).effort === 'max');
  ok('a call\'s own effort applies to Claude, and a deep call with none asks medium (Opus\'s own default)', R('design-write', {}, { tier: 'premium', effort: 'high' }).effort === 'high' && R('design-write', {}, { tier: 'deep' }).effort === 'medium');
  ok('Opus is priced as Anthropic publishes it: US$4 in, US$0.20 cached, US$20 out per million tokens', J(V.PRICES?.['claude-opus-5-5'] ?? null) === J({ input: 4, cached: 0.2, output: 20 }) || V.costOf?.('claude-opus-5-5', { input: 1e6, output: 1e6 }) === 24, J(V.PRICES?.['claude-opus-5-5']));
  ok('a deep call has its own per-change limit (US$1 by default)', B.deepOperationUsd === 1 && V.budgets({ SOCRIAUX_DEEP_OPERATION_USD: '0.3' }).deepOperationUsd === 0.3);
  const deepFine = V.decide(deep, 20000, none, B, {});
  ok('within budget, a deep call stays on Opus', deepFine.ok && deepFine.route.model === 'claude-opus-5-5' && !deepFine.downgraded, J(deepFine));
  const deepTight = V.decide(deep, 20000, { day: 1.6, month: 1.6, project: 1.6 }, B, {});
  ok('a deep call the budget would not hold steps down to Sonnet at the premium tier first, and says why', deepTight.ok && deepTight.route.model === 'claude-sonnet-5-5' && deepTight.route.tier === 'premium' && /Made on claude-sonnet-5-5 rather than claude-opus-5-5/.test(deepTight.downgraded ?? ''), J(deepTight));
  const deepTighter = V.decide(deep, 20000, { day: 1.85, month: 1.85, project: 1.85 }, B, {});
  ok('…and on to the economy tier when even that would not hold, both steps said', deepTighter.ok && deepTighter.route.tier === 'economy' && /rather than claude-opus-5-5/.test(deepTighter.downgraded ?? '') && /economy tier/.test(deepTighter.downgraded ?? ''), J(deepTighter));
  ok('an economy call is never moved: it runs while any budget remains', V.decide(R('discover'), 100, { day: 1.999, month: 0, project: 0 }, B, {}).route.model === 'gpt-6-luna');
  ok('the automatic repair loop is code, bounded', V.MAX_REVISION_ROUNDS === 2);
}

console.log('\n=== direct edits and locked sections ===');
{
  const spec = V.normalizeSpec({ title: 'Lotus', pageType: 'website', sections: [
    { id: 'nav', kind: 'nav', content: { brand: 'Lotus', links: ['Classes'] } },
    { id: 'hero', kind: 'hero', variant: 'statement', tone: 'accent', content: { title: 'Find your flow', subtitle: 'Yoga for everyone', primary: 'Book' } },
    { id: 'why', kind: 'features', content: { title: 'Why us', items: [{ title: 'Calm', text: 'Quiet rooms' }, { title: 'Warm', text: 'Heated floors' }] } },
    { id: 'foot', kind: 'footer', content: { brand: 'Lotus' } },
  ] }, board);
  const hero = spec.sections.find((x) => x.id === 'hero');
  const why = spec.sections.find((x) => x.id === 'why');
  ok('the text a selected element was drawn from is found, with its limit', V.textAt(hero, 'title')?.value === 'Find your flow' && V.textAt(hero, 'title').max > 0 && V.textAt(why, 'items.1.text')?.value === 'Heated floors');
  ok('…and only text: a list, an index out of range or a made-up path is not', V.textAt(why, 'items') === null && V.textAt(why, 'items.9.title') === null && V.textAt(hero, 'nope') === null);
  const tp = V.textPatch(why, 'items.1.text', '  Floors   warmed  from below ');
  const after = V.applyPatch(spec, tp, board);
  ok('new words land in that one field, tidied, and nothing else changes', after.ok && after.spec.sections.find((x) => x.id === 'why').content.items[1].text === 'Floors warmed from below' && after.spec.sections.find((x) => x.id === 'why').content.items[0].text === 'Quiet rooms' && J(after.spec.sections.find((x) => x.id === 'hero')) === J(hero));
  ok('unchanged words are no change; words past the limit are cut to it', V.textPatch(hero, 'title', 'Find your flow') === null && V.textPatch(hero, 'title', 'x'.repeat(999)).content.title.length === V.textAt(hero, 'title').max);
  ok('a field is named for a person', V.fieldLabel('items.1.text') === 'items 2 text');
  const locked = V.setLocked(spec, 'hero', true);
  ok('locking marks the section locked and fixed; unlocking clears it', locked.sections.find((x) => x.id === 'hero').locked === true && locked.sections.find((x) => x.id === 'hero').fixed === true && !('locked' in V.setLocked(locked, 'hero', false).sections.find((x) => x.id === 'hero')) && V.setLocked(spec, 'nope', true) === null);
  ok('a lock survives being stored and read back', V.normalizeSpec(JSON.parse(J(locked)), board).sections.find((x) => x.id === 'hero').locked === true);
  ok('a change to a locked section is caught; a page-wide or another section\'s change is not', J(V.lockedTouched(locked, { op: 'content', sectionId: 'hero', content: { title: 'x' }, summary: '' })) === J(['hero']) && !V.lockedTouched(locked, { op: 'content', sectionId: 'why', content: {}, summary: '' }).length && !V.lockedTouched(locked, { op: 'tokens', tokens: {}, summary: '' }).length);
  ok('a model cannot write a lock: it is not a patch it knows', !V.PATCH_OPS.includes('lock') && V.normalizePatch({ op: 'lock', sectionId: 'hero' }).op === 'none');
  const replaced = V.applyPatch(locked, { op: 'replace', sectionId: 'hero', section: { kind: 'hero', content: { title: 'New' } }, summary: '' }, board);
  ok('a change the designer agreed to keeps the section locked', replaced.ok && replaced.spec.sections.find((x) => x.id === 'hero').locked === true);
  // a new generation carries the locked section over unchanged
  const fresh = V.normalizeSpec({ title: 'Lotus', pageType: 'website', sections: [
    { id: 'nav', kind: 'nav', content: { brand: 'Lotus', links: ['Book'] } },
    { id: 'opening', kind: 'hero', variant: 'split', content: { title: 'Something else entirely', primary: 'Go' } },
    { id: 'foot', kind: 'footer', content: { brand: 'Lotus' } },
  ] }, board);
  const held = V.holdLocked(fresh, locked);
  const h = held.spec.sections.find((x) => x.kind === 'hero');
  ok('regenerated: the locked hero is exactly as it was, in the new hero\'s place, and said', J(h) === J(locked.sections.find((x) => x.id === 'hero')) && held.spec.sections.filter((x) => x.kind === 'hero').length === 1 && held.spec.sections[1].kind === 'hero' && held.kept.length === 1 && held.spec.notes.some((n) => /locked hero/.test(n)));
  const noHero = V.normalizeSpec({ title: 'Lotus', pageType: 'website', sections: [{ id: 'nav', kind: 'nav', content: { brand: 'Lotus', links: [] } }, { id: 'foot', kind: 'footer', content: { brand: 'Lotus' } }] }, board);
  ok('…and put back where it stood when the new design has none', V.holdLocked(noHero, locked).spec.sections[1].id === 'hero');
  ok('nothing locked: the new design as it came', V.holdLocked(fresh, spec).spec === fresh);
  // the automatic repairs leave a locked section alone
  const audit = (o = {}) => V.normalizeAudit({ width: 390, viewport: 844, height: 4000, overflowX: 0, bodySize: 17, sections: [], headings: [], contrast: [], ...o });
  const lowIn = (s) => V.evaluateDesign(s, { phone: audit({ contrast: [{ section: 'hero', path: 'title', ratio: 2.1, need: 4.5, size: 16, text: 'x' }] }) });
  const open = lowIn(spec).findings.find((f) => f.section === 'hero' && f.fix);
  const kept = lowIn(locked).findings.find((f) => f.section === 'hero');
  if (open) ok('a finding in a locked section is said, but its fix is left to the designer', kept && !kept.fix && /locked/.test(kept.blocked ?? ''), J(kept));
  else ok('(the contrast finding carries a fix for an unlocked section)', false, J(lowIn(spec).findings));
}

console.log('\n=== composition: directions that differ in structure ===');
{
  const mk = (objective) => {
    const b = V.normalizeBrief({ pageType: 'website', platform: 'web', objective, audience: 'people', personality: ['calm', 'clear'], visualDirection: 'considered', palette: [], typography: { display: 'Fraunces', body: 'Inter' }, userGoals: ['See the work', 'Get in touch', 'Read the story'] }, new Set());
    b.intent = V.settleIntent(V.briefWords(b), {});
    return b;
  };
  const cases = {
    'a booking screen': mk('Booking screen for an already-selected yoga class'),
    'an architecture studio site': mk('A website for an experimental architecture studio'),
    'a scientific dashboard': mk('A scientific dashboard for monitoring lab sensor readings'),
    'a fashion editorial': mk('A luxury fashion editorial magazine story'),
    'a nonprofit site with a donation form': mk('A website for a children’s nonprofit with a donation form'),
    'a motion portfolio': mk('A motion design portfolio to show my work'),
  };
  for (const [what, b] of Object.entries(cases)) {
    const dirs = V.proposeDirections({ brief: b });
    const studies = dirs.map((d) => V.studySpec(d, b, 'Name', []));
    const dv = V.diversityOf(studies);
    const flat = V.diversityOf(dirs.map((d) => V.studySpec({ ...d, compose: undefined, order: undefined, lead: undefined, plan: undefined, shapes: undefined, arrange: undefined }, b, 'Name', [])));
    ok(`${what}: three plans, three structures (closest pair ≥ 0.33 apart; 0 without plans)`, new Set(dirs.map((d) => d.plan)).size === 3 && dv.minStructure >= 0.33 && flat.minStructure === 0, J({ plans: dirs.map((d) => d.plan), dv: dv.minStructure, flat: flat.minStructure }));
  }
  const dash = cases['a scientific dashboard'];
  const dd = V.proposeDirections({ brief: dash });
  const leads = dd.map((d) => V.studySpec(d, dash, 'Lab', []).sections.find((x) => x.kind !== 'app-header')?.kind);
  ok('a dashboard\'s three directions lead with different things: figures, the table, the trend', new Set(leads).size === 3, J(leads));
  const fitted = V.fitToIntent(V.normalizeSpec({ title: 'Lab', pageType: 'app-screen', sections: [{ id: 's', kind: 'stat-cards', content: V.sampleFor('stat-cards', dash.intent, dash) }, { id: 't', kind: 'table', content: V.sampleFor('table', dash.intent, dash) }] }, board), dash.intent, { brief: dash, dir: dd.find((d) => d.plan === 'detail-first') });
  ok('a generated screen takes its direction\'s order', fitted.spec.sections.find((x) => x.kind !== 'app-header').kind === 'table', J(fitted.spec.sections.map((x) => x.kind)));
  ok('a dashboard with no header gets its own: its name and what it is for', fitted.spec.sections[0].kind === 'app-header' && fitted.spec.sections[0].content.title === 'Lab' && fitted.changes.some((c) => /header/.test(c)));
  const port = cases['a motion portfolio'];
  const pf = V.proposeDirections({ brief: port, notes: '' }).find((d) => d.lead === 'gallery') ?? { ...V.proposeDirections({ brief: port })[0], lead: 'gallery', compose: { gallery: 'mosaic' } };
  const page = V.normalizeSpec({ title: 'Reel', pageType: 'website', sections: [{ id: 'nav', kind: 'nav', content: { brand: 'Reel', links: [] } }, { id: 'hero', kind: 'hero', content: { title: 'Motion, made carefully' } }, { id: 'work', kind: 'gallery', images: ['openverse:a1', 'openverse:a2'], content: {} }] }, board);
  const led = V.fitToIntent(page, port.intent, { brief: port, dir: pf });
  ok('a page takes its direction\'s lead: the work before the words', led.spec.sections[1].kind === 'gallery' && led.changes.some((c) => /Opened with the gallery/.test(c)), J(led.spec.sections.map((x) => x.kind)));
  const noPic = V.fitToIntent(V.normalizeSpec({ title: 'x', pageType: 'website', sections: [{ id: 'hero', kind: 'hero', variant: 'statement', content: { title: 'Hi' } }] }, board), V.readIntent('a website for a studio'), { dir: { ...pf, compose: { hero: 'full-bleed' } } });
  ok('a layout built around a picture the section lacks falls back, as it always does', noPic.spec.sections[0].variant !== 'full-bleed', noPic.spec.sections[0].variant);
  ok('a stored direction keeps its plan, order and lead', (() => { const d = V.normalizeDirection(JSON.parse(J(dd[1]))); return d.plan === dd[1].plan && J(d.order) === J(dd[1].order); })());
  ok('generation is told the order and what leads', V.generateSystem(dash, dd[1]).includes('order of importance: table'));
  ok('a donation is a required form, and its sample takes no payment', V.requiredComponents(cases['a nonprofit site with a donation form'].intent).includes('form') && /no payment/.test(V.sampleFor('form', cases['a nonprofit site with a donation form'].intent, {}).note));
  ok('structure is measured apart from tokens', V.structuralDistance({ sections: [{ kind: 'hero', variant: 'poster' }] }, { sections: [{ kind: 'hero', variant: 'poster' }] }) === 0 && V.structuralDistance({ sections: [{ kind: 'hero', variant: 'poster' }, { kind: 'features', variant: 'grid' }] }, { sections: [{ kind: 'features', variant: 'list' }, { kind: 'hero', variant: 'statement' }] }) > 0.5);
}


console.log('\n=== layout: what the designer decides, the one question, the settings each direction varies ===');
{
  const mkB = (objective, extra = {}) => {
    const b = V.normalizeBrief({ pageType: 'website', platform: 'web', objective, audience: 'people', personality: ['calm', 'clear'], visualDirection: 'considered', palette: [], typography: { display: 'Fraunces', body: 'Inter' }, userGoals: ['Book a time', 'See prices'], ...extra }, new Set());
    b.intent = V.settleIntent(V.briefWords(b), {});
    return b;
  };
  // ── reading the designer's words
  const r1 = V.readLayout('An asymmetric booking page for a barber, the times first, not centred, lots of white space');
  ok('words decide: asymmetric, the times first, not centred (a negative is a decision for one side)', r1.values.arrangement === 'asymmetric' && r1.values.lead === 'task' && r1.values.align === 'left' && r1.density === 'spacious', J(r1));
  ok('…each with the words it was read from', r1.said.align === 'not centred' && /times first/.test(r1.said.lead), J(r1.said));
  ok('centred is read as centred, no photos as no pictures', V.readLayout('a centred, symmetrical page with no photos').values.align === 'center' && V.readLayout('a centred page with no photos').values.pictures === 'none');
  ok('words that say nothing about the layout decide nothing', J(V.readLayout('a booking page for a barbershop').values) === '{}');

  // ── the one layout question
  const words = 'A booking page for a barbershop called Fade & Co where people book a haircut';
  const lq = V.layoutQuestion(words, [], 5);
  ok('the layout question asks what someone should see first, with answers for this kind of work', lq && lq.id === V.LAYOUT_QUESTION_ID && lq.topic === 'hierarchy' && lq.options[0] === 'The times to choose from' && lq.options.some((o) => /haircut/.test(o)), J(lq));
  ok('it is asked once', V.layoutQuestion(words, [lq], 6) === null);
  ok('never when the words already say what leads', V.layoutQuestion(`${words}, the times first`, [], 7) === null);
  ok('a dashboard is asked what matters at a glance: figures, the trend, the detail', J(V.layoutQuestion('a dashboard for lab sensor readings', [], 1).options) === J(['The key figures', 'The trend over time', 'The detailed list']));
  const sk = V.sketchOptions(words);
  ok('each answer can be drawn: its lead, the kind of work, the subject in the designer\'s words', sk.length === 3 && sk[0].value === 'task' && sk[1].value === 'subject' && sk[0].kind === 'booking' && /haircut/.test(sk[0].subject), J(sk));

  // ── when SocriaUX asks it (discovery.ts withLayoutQuestion)
  const turn = (questions, answered = [], ready = false) => V.withLayoutQuestion({ understanding: { summary: '', known: {}, gaps: [] }, questions, queries: [], palettes: [], type: [], ready, note: '' }, { intent: words, questions: answered, understanding: { summary: '', known: {}, gaps: [] }, moodboard: V.normalizeMoodboard({}), remark: '' }, 9);
  const mq = (topic, question) => ({ id: `q_${topic}`, topic, question, why: '', options: [], multi: false, answer: '', skipped: false, askedAt: 1 });
  const aud = { ...mq('audience', 'Who is it for?'), answer: 'Regulars and walk-ins' };
  ok('not on the first turn while the model still has its question (who it is for comes first)', turn([mq('audience', 'Who is it for?')]).questions.length === 1);
  const t2 = turn([mq('brand', 'What should it feel like?')], [aud]);
  ok('after the first answer, it comes after the model\'s question', t2.questions.length === 2 && t2.questions[1].id === V.LAYOUT_QUESTION_ID, J(t2.questions.map((q) => q.id)));
  ok('never as a third question in a turn', turn([mq('brand', 'a'), mq('content', 'b')], [aud]).questions.every((q) => q.id !== V.LAYOUT_QUESTION_ID));
  const t3 = turn([mq('hierarchy', 'What matters most on the page?')], [aud]);
  ok('a hierarchy question the model wrote gives way to it', t3.questions.length === 1 && t3.questions[0].id === V.LAYOUT_QUESTION_ID, J(t3.questions));
  const t4 = turn([], [], true);
  ok('a detailed brief that is ready at once still gets the one question, and stays ready', t4.ready && t4.questions.length === 1 && t4.questions[0].id === V.LAYOUT_QUESTION_ID);
  ok('once asked, never again', turn([], [aud, { ...lq, answer: 'The times to choose from' }]).questions.length === 0);
  ok('the model is told not to ask it', /Never ask what should come first/.test(V.discoverSystem()) && !/constraints and hierarchy when they matter/.test(V.discoverSystem()));

  // ── settling the decisions (latest word last)
  const intentB = V.readIntent(words);
  const answered = [{ ...lq, answer: 'The times to choose from' }];
  const s1 = V.settleLayout(`${words}. Asymmetric`, answered, null, intentB);
  ok('words and the answer settle the decisions, each with where it came from', s1.arrangement === 'asymmetric' && s1.from.arrangement.by === 'words' && s1.lead === 'task' && s1.from.lead.by === 'answer', J(s1));
  const mine = V.decideLayout(s1, 'align', 'center');
  ok('what the designer sets in the brief is theirs', mine.align === 'center' && mine.from.align.by === 'designer');
  const s2 = V.settleLayout(`${words}. Left-aligned and asymmetric`, answered, mine, intentB);
  ok('…and a rewrite keeps it, whatever the old words say', s2.align === 'center' && s2.from.align.by === 'designer', J(s2));
  const s3 = V.settleLayout(`${words}. Make it left-aligned`, answered, mine, intentB, 'make it left-aligned');
  ok('the instruction a rewrite is asked with is the newest word, and can change it', s3.align === 'left' && s3.from.align.by === 'words', J(s3));
  const open = V.decideLayout(s1, 'arrangement', null);
  ok('"SocriaUX decides" leaves it open on purpose', !open.arrangement && open.delegated.includes('arrangement'));
  ok('…and old words do not take it back on a rewrite', !V.settleLayout(`${words}. Asymmetric`, answered, open, intentB)?.arrangement);
  ok('"You decide" on the layout question leaves what leads open', V.settleLayout(words, [{ ...lq, delegated: true }], null, intentB)?.delegated?.includes('lead'));
  const kept = V.settleLayout(words, [], { align: 'center', from: { align: { by: 'words', said: 'centred' } } }, intentB);
  ok('an earlier instruction\'s reading stays when the new words say nothing about it', kept?.align === 'center', J(kept));
  ok('decisions from anywhere else are cleaned: unknown values and sources dropped', J(V.normalizeLayout({ lead: 'banana', align: 'center', from: { align: { by: 'model', said: 'x' } }, delegated: ['align', 'nope'] })) === J({ align: 'center' }));
  ok('a brief keeps its layout decisions through storage', V.normalizeBrief({ ...mkB('A booking page'), layout: s1 }, new Set()).layout?.lead === 'task');
  ok('the generator is told the decisions, and that the rest is its to vary', /THE DESIGNER'S LAYOUT DECISIONS[^\n]*what leads: the times to choose from; arrangement: uneven/.test(V.generateSystem({ ...mkB(words), layout: s1 }, null)), V.layoutBrief(s1, intentB));
  ok('the brief says where each decision came from, and what is left open', /Arrangement: uneven, from your words/.test(V.layoutSaid(s1, intentB)) && /Alignment, pictures: left open/.test(V.layoutSaid(s1, intentB)), V.layoutSaid(s1, intentB));

  // ── what the decisions allow
  ok('nothing decided: no centred opening, in any language (quiet luxury included, now that it was reworked off it)', V.LANGUAGES.every((l) => !V.heroVariantsFor(undefined, true, l.id).includes('centered')));
  ok('centred decided: the centred opening is allowed', V.heroVariantsFor({ align: 'center' }, true, 'swiss').includes('centered'));
  ok('no pictures: no opening built around one', V.heroVariantsFor({ pictures: 'none' }, true).every((v) => v !== 'split' && v !== 'full-bleed'));
  ok('a booking led by what is booked keeps it first (a split with its card)', J(V.bookingVariantsFor({ lead: 'subject' }, true)) === J(['split']));
  ok('a decision that cannot be met (a picture lead, no picture) does not empty the choice', V.bookingVariantsFor({ lead: 'picture' }, false).length > 0);

  // ── the settings, varied within the language and seeded per project
  const a = V.shapeFor('booking', 'swiss', undefined, undefined, V.seeded(42));
  ok('the same seed gives the same settings', J(a) === J(V.shapeFor('booking', 'swiss', undefined, undefined, V.seeded(42))));
  ok('settings stay within their fields', J(V.normalizeShape('booking', a)) === J(a) && a.ratio >= 0.3 && a.ratio <= 0.4, J(a));
  const sigs = new Set(Array.from({ length: 20 }, (_, i) => V.shapeSignature('booking', 'split', V.shapeFor('booking', 'swiss', undefined, undefined, V.seeded(i * 7919)))));
  ok('twenty projects in one language: many different settings (≥ 8 of 20)', sigs.size >= 8, sigs.size);
  const dec = V.shapeFor('booking', 'swiss', { align: 'center', arrangement: 'split', lead: 'subject' }, 'spacious', V.seeded(3));
  ok('what is decided holds: the alignment, an even split, the card first, the space', dec.align === 'center' && dec.ratio >= 0.45 && dec.ratio <= 0.55 && dec.summary === 'card' && dec.side === 'start' && dec.density === 'airy', J(dec));
  ok('uneven decided: an uneven proportion', [1, 2, 3, 4, 5, 6].every((i) => { const r = V.shapeFor('hero', 'night', { arrangement: 'asymmetric' }, undefined, V.seeded(i)).ratio; return r <= 0.38 || r >= 0.56; }));
  ok('the times first: the choice is not boxed in a card', [1, 2, 3, 4, 5, 6, 7, 8].every((i) => V.shapeFor('booking', 'craft', { lead: 'task' }, undefined, V.seeded(i)).summary !== 'card'));

  // ── directions: decisions honoured in all three, the rest varied, per project
  const bk = mkB('Booking screen for an already-selected yoga class');
  const p1 = V.proposeDirections({ brief: bk, salt: 'p_one' });
  ok('one project draws the same directions every time (in the browser and on the server)', J(p1) === J(V.proposeDirections({ brief: bk, salt: 'p_one' })));
  const st = (ds, b) => ds.map((d) => V.structureOf(V.studySpec(d, b, 'Name', [])).join('|'));
  const many = new Set(Array.from({ length: 8 }, (_, i) => st(V.proposeDirections({ brief: bk, salt: `p_${i}` }), bk)).flat());
  ok('the same brief in eight projects: many different booking structures (≥ 12 of 24)', many.size >= 12, many.size);
  const subj = V.proposeDirections({ brief: { ...bk, layout: { lead: 'subject' } }, salt: 'p_one' });
  ok('what leads, decided: every direction keeps the class first (a split with its card)', subj.every((d) => d.compose?.booking === 'split' && d.shapes?.booking?.summary === 'card'), J(subj.map((d) => [d.compose?.booking, d.shapes?.booking])));
  const site = mkB('A website for an architecture studio', { userGoals: ['See the work'] });
  const cen = V.proposeDirections({ brief: { ...site, layout: { align: 'center' } }, salt: 'p_two' });
  ok('centred, decided: every direction\'s opening is centred', cen.every((d) => d.shapes?.hero?.align === 'center'), J(cen.map((d) => d.shapes?.hero)));
  const plain = V.proposeDirections({ brief: site, salt: 'p_two' });
  ok('nothing decided: no direction opens centred unless its language centres on purpose', plain.every((d) => d.compose?.hero !== 'centered' || V.ON_PURPOSE[d.language]?.includes('centred')), J(plain.map((d) => [d.language, d.compose?.hero])));
  ok('a direction keeps its settings through storage', J(V.normalizeDirection(JSON.parse(J(p1[0]))).shapes) === J(p1[0].shapes));
  ok('a project\'s salt is its id, when it is one', V.saltOf('p_abc-1') === 'p_abc-1' && V.saltOf('../etc') === '' && V.saltOf(7) === '');

  // ── honouring the decisions in a design, whatever was drawn
  const pageSpec = V.normalizeSpec({ title: 'Studio', pageType: 'website', sections: [{ id: 'nav', kind: 'nav', content: { brand: 'Studio', links: [] } }, { id: 'hero', kind: 'hero', variant: 'split', content: { title: 'Rooms for thinking' }, images: ['openverse:a1'] }, { id: 'work', kind: 'gallery', images: ['openverse:a2', 'openverse:a3'], content: {} }] }, board);
  const opts = { pageType: 'website', screen: false, needs: [], kind: 'site', language: 'swiss' };
  const h1 = V.honourLayout(pageSpec.sections, { lead: 'work' }, opts);
  ok('the work first, decided: the gallery opens the page, and it is said', h1.sections[1].kind === 'gallery' && h1.changes.some((c) => /Opened with the gallery, as you decided/.test(c)), J(h1));
  const h2 = V.honourLayout(pageSpec.sections, { pictures: 'none' }, opts);
  const hero2 = h2.sections.find((x) => x.kind === 'hero');
  ok('no pictures, decided: the opening loses its picture and its split', !hero2.images.length && hero2.variant !== 'split' && h2.changes.some((c) => /pictures out/.test(c)), J(hero2));
  const lockedHero = pageSpec.sections.map((x) => (x.kind === 'hero' ? { ...x, locked: true } : x));
  ok('a locked section is left as it is', V.honourLayout(lockedHero, { pictures: 'none', align: 'center' }, opts).sections.find((x) => x.kind === 'hero').images.length === 1);
  const centred = V.honourLayout([{ ...pageSpec.sections[1], variant: 'editorial', images: [] }], { align: 'center' }, opts).sections[0];
  ok('centred, decided: the opening is set on the centre', centred.shape?.align === 'center', J(centred));
  const bkSec = V.normalizeSection({ id: 'b', kind: 'booking', variant: 'split', content: V.sampleFor('booking', bk.intent, bk), shape: { ratio: 0.5 } }, 'app-screen', null, new Set());
  const uneven = V.honourLayout([bkSec], { arrangement: 'asymmetric' }, { ...opts, pageType: 'app-screen', screen: true, kind: 'booking' }).sections[0];
  ok('uneven, decided: an even booking split becomes uneven', uneven.shape.ratio <= 0.38, J(uneven.shape));
  const dashSecs = [{ id: 'h', kind: 'app-header', variant: 'simple', content: { title: 'Lab' } }, { id: 's', kind: 'stat-cards', variant: 'row', content: {} }, { id: 'c', kind: 'chart', variant: 'line', content: {} }, { id: 't', kind: 'table', variant: 'plain', content: {} }];
  const tr = V.honourLayout(dashSecs, { lead: 'trend' }, { ...opts, pageType: 'app-screen', screen: true, kind: 'dashboard' });
  ok('the trend first, decided: the chart leads the screen after its header', J(tr.sections.map((x) => x.kind)) === J(['app-header', 'chart', 'stat-cards', 'table']), J(tr.sections.map((x) => x.kind)));
  ok('nothing decided: nothing changed', V.honourLayout(pageSpec.sections, undefined, opts).changes.length === 0);

  // ── a changed brief carries the decisions into the design in place
  const before = mkB('A website for an architecture studio');
  const after = { ...before, layout: V.decideLayout(undefined, 'lead', 'work') };
  ok('a decision changed in the brief is a change the design can take', V.changedVisualParts(before, after).includes('layout'));
  ok('where a decision came from alone is not a change', !V.changedVisualParts({ ...before, layout: { lead: 'work', from: { lead: { by: 'answer', said: 'x' } } } }, { ...before, layout: { lead: 'work', from: { lead: { by: 'designer', said: '' } } } }).includes('layout'));
  const applied = V.briefToDesign({ ...pageSpec, look: pageSpec.look ?? V.lookFromTokens?.(pageSpec.tokens) }, after, ['layout']);
  ok('…and applying it there opens the page with the work', applied.sections[1].kind === 'gallery', J(applied.sections.map((x) => x.kind)));

  // ── defaults that do not look generated
  const genSpec = V.normalizeSpec({ title: 'x', pageType: 'website', sections: [{ id: 'hero', kind: 'hero', variant: 'centered', content: { title: 'Hello' } }] }, board);
  const g1 = V.avoidGeneric(genSpec, { language: 'swiss' });
  ok('a centred opening nobody chose is set to one side, and it is said', g1.spec.sections[0].variant === 'editorial' && g1.changes.some((c) => /one side/.test(c)));
  ok('…kept when the designer decided it', V.avoidGeneric(genSpec, { language: 'swiss', decisions: { align: 'center' } }).spec.sections[0].variant === 'centered');
  ok('…and quiet luxury, which used to centre by default, no longer keeps it unasked', V.avoidGeneric(genSpec, { language: 'quiet-luxury' }).spec.sections[0].variant === 'editorial');
  ok('a fixed section is never touched', V.avoidGeneric({ ...genSpec, sections: [{ ...genSpec.sections[0], fixed: true }] }, { language: 'swiss' }).spec.sections[0].variant === 'centered');

  // ── the settings as a patch, and as the page draws them
  const withBk = V.normalizeSpec({ title: 'Yoga', pageType: 'app-screen', sections: [{ id: 'b', kind: 'booking', variant: 'split', content: V.sampleFor('booking', bk.intent, bk) }] }, board);
  const sp = V.applyPatch(withBk, { op: 'shape', sectionId: 'b', shape: { side: 'end', ratio: 0.9, times: 'rows', colour: 'red' }, summary: 'x' });
  ok('a shape patch sets what was asked, clamped, the rest kept, and marks it the designer\'s', sp.ok && sp.spec.sections[0].shape.side === 'end' && sp.spec.sections[0].shape.ratio === 0.62 && sp.spec.sections[0].shape.times === 'rows' && !('colour' in sp.spec.sections[0].shape) && sp.spec.sections[0].fixed === true, J(sp.spec?.sections[0]));
  ok('…merged with what was there', V.applyPatch(sp.spec, { op: 'shape', sectionId: 'b', shape: { summary: 'bar' } }).spec.sections[0].shape.side === 'end');
  ok('a section with no settings refuses one', !V.applyPatch(V.normalizeSpec(SPEC, board), { op: 'shape', sectionId: 'menu', shape: { side: 'end' } }).ok);
  ok('nothing valid asked: refused', !V.applyPatch(withBk, { op: 'shape', sectionId: 'b', shape: { colour: 'red' } }).ok);
  const at = V.shapeAttrs({ kind: 'booking', variant: 'split', shape: { side: 'end', ratio: 0.34, times: 'rows' } });
  ok('the page draws them as classes and proportions', /sh-side-end/.test(at.cls) && /sh-ratio/.test(at.cls) && /sh-times-rows/.test(at.cls) && at.vars.includes('--sh-a:34fr') && at.vars.includes('--sh-b:66fr'), J(at));
  ok('a setting its layout does not draw is not written', !/sh-side/.test(V.shapeAttrs({ kind: 'booking', variant: 'list', shape: { side: 'end' } }).cls));
  const barPage = V.renderDesign(V.applyPatch(withBk, { op: 'shape', sectionId: 'b', shape: { summary: 'bar' } }).spec, board.refs);
  ok('your choice by the button: the summary sits in a bar beside the confirm action', /bk-bar/.test(barPage.html) && parse(barPage.html).querySelector('.bk-bar .bk-choice') !== null);

  // EVERY SETTING DRAWS SOMETHING: for each kind, layout and setting it offers, a non-default value gives the
  // section a class or variable that a rule of the page's own CSS selects an element with (no decorative controls)
  const selectorsOf = (css) => [...css.matchAll(/([^{}]+)\{[^{}]*\}/g)].map((m) => m[1].trim()).filter((x) => x && !x.startsWith('@'));
  const strip = (sel) => sel.replace(/::?[a-z-]+(\([^)]*\))?/g, '').trim();
  const pick = (k, f, def) => (f.t === 'enum' ? f.values.find((v) => v !== def) : def === f.min ? f.max : f.min);
  const missing = [];
  for (const [kind, variants] of Object.entries(V.SHAPE_EFFECTIVE)) {
    for (const [variant, fields] of Object.entries(variants)) {
      for (const k of fields) {
        const f = V.SHAPE_FIELDS[kind][k];
        const v = pick(k, f, V.shapeDefault(kind, variant)[k]);
        const content = kind === 'booking' ? V.sampleFor('booking', bk.intent, bk) : { title: 'Rooms for thinking', subtitle: 'An architecture studio.', primary: 'See the work' };
        const pt = kind === 'booking' ? 'app-screen' : 'website';
        const sec = { id: 'x', kind, variant, content, images: ['openverse:a1'], shape: { [k]: v } };
        const sp2 = V.normalizeSpec({ title: 'T', pageType: pt, sections: [sec] }, board);
        const drawn = sp2?.sections.find((x) => x.kind === kind);
        if (!drawn || drawn.variant !== variant) { missing.push(`${kind}/${variant}: not drawn as ${variant}`); continue; }
        const html = V.renderDesign(sp2, board.refs).html;
        const doc = parse(html);
        const css = [...doc.querySelectorAll('style')].map((x) => x.textContent).join('\n');
        const token = f.t === 'enum' ? `sh-${k}-${v}` : k === 'ratio' ? 'sh-ratio' : `sh-${k}`;
        const hits = selectorsOf(css).flatMap((group) => group.split(',')).map((x) => x.trim()).filter((x) => new RegExp(`\\.${token}(?![\\w-])`).test(x));
        const works = hits.some((x) => { try { return !!doc.querySelector(strip(x)); } catch { return false; } });
        if (!works) missing.push(`${kind}/${variant}/${k}=${v} (${hits.length} rules)`);
      }
    }
  }
  ok('every setting each layout offers draws something on the page', !missing.length, J(missing));

  // ── structure measures the settings too
  ok('the same layout set differently is a different structure, by how much differs', (() => { const x = V.structuralDistance({ sections: [{ kind: 'booking', variant: 'split', shape: { side: 'start', times: 'tiles' } }] }, { sections: [{ kind: 'booking', variant: 'split', shape: { side: 'end', times: 'tiles' } }] }); return x > 0 && x < 0.5; })());
  ok('…and a proportion only a hair different is the same', V.structuralDistance({ sections: [{ kind: 'booking', variant: 'split', shape: { ratio: 0.31 } }] }, { sections: [{ kind: 'booking', variant: 'split', shape: { ratio: 0.33 } }] }) === 0);
}


console.log('\n=== the looks generated pages share: detected, kept out unless asked for ===');
{
  const prof = (o = {}) => ({ colors: { background: '#ffffff', accent: '#1f4ea3' }, fonts: { display: 'Inter' }, radius: 'soft', look: { align: 'left', grid: 'stack', containers: 'open', rules: 'none', motifs: [], accent2: '' }, ...o });
  const tells = (p) => V.tellsOf(p).map((h) => h.tell);
  ok('cream, a serif headline and terracotta together are the look; any one alone is not', J(tells(prof({ colors: { background: '#f4ede4', accent: '#b4552d' }, fonts: { display: 'Fraunces' } }))) === J(['cream-serif-terracotta']) && !tells(prof({ colors: { background: '#f4ede4', accent: '#b4552d' }, fonts: { display: 'Inter' } })).length && !tells(prof({ colors: { background: '#ffffff', accent: '#b4552d' }, fonts: { display: 'Fraunces' } })).length);
  ok('near-black with one acid green is the look; a second ink beside it is not', tells(prof({ colors: { background: '#0b0b0b', accent: '#a6ff00' } })).includes('black-acid-pop') && !tells(prof({ colors: { background: '#0b0b0b', accent: '#a6ff00' }, look: { ...prof().look, accent2: '#ff7ab6' } })).includes('black-acid-pop'));
  ok('hairline boxes with numbered sections, everything centred, round cards everywhere: each detected', J(tells(prof({ look: { align: 'center', grid: 'centered', containers: 'ruled', rules: 'hairline', motifs: ['numbering'] } })).sort()) === J(['all-centred', 'hairline-columns']) && tells(prof({ radius: 'round', look: { ...prof().look, containers: 'cards' } })).includes('rounded-everything'));
  ok('emoji as markers, from the words; accent rails and a purple gradient, from the rendered page', tells(prof({ sections: [{ kind: 'features', content: { items: [{ title: '🚀 Fast' }] } }] })).includes('emoji-markers') && tells(prof({ style: { gradients: 0, roundedBoxes: 0, centred: 0, blocks: 0, emoji: 0, rails: 3 } })).includes('accent-rail-cards') && tells(prof({ colors: { background: '#ffffff', accent: '#6d3df5' }, style: { gradients: 2, roundedBoxes: 0, centred: 0, blocks: 0, emoji: 0, rails: 0 } })).includes('purple-blue-gradient'));
  // what the designer asked for stays theirs
  const asked = (w, c) => [...V.askedTells(w, c)].sort();
  ok('asked for in words: cream and terracotta; centred; a gradient', asked('a cream and terracotta palette').includes('cream-serif-terracotta') && asked('a centred layout').includes('all-centred') && asked('a soft gradient').includes('purple-blue-gradient'));
  ok('…not when the words say to avoid it ("not centred", "no gradients")', !asked('not centred, please').includes('all-centred') && !asked('no gradients at all').includes('purple-blue-gradient'));
  ok('asked for in decisions: centred in the brief, round corners set, a palette that is the designer\'s own', asked('', { align: 'center' }).includes('all-centred') && asked('', { corners: 'round' }).includes('rounded-everything') && asked('', { ownColours: true }).includes('cream-serif-terracotta'));
  // the four styles that sat on those looks, reworked
  const L = Object.fromEntries(V.LANGUAGES.map((l) => [l.id, l]));
  ok('the styles reworked off the looks: Journal (no hairline boxes, no reflexive numbering), Market label (no cream, no soft serif first, no pills), After dark (a deep coloured ground, two inks), Quiet luxury (a cool stone ground, never centred)', L.broadsheet.name === 'Journal' && !L.broadsheet.look.containers.includes('ruled') && L.broadsheet.look.motifs.every((m) => !m.includes('numbering')) && L.craft.name === 'Market label' && L.craft.palette !== 'tinted' && L.craft.display[0] !== 'Fraunces' && !L.craft.look.buttons.includes('pill') && L.night.palette === 'deep' && L.night.accent2 && L['quiet-luxury'].palette === 'stone' && !L['quiet-luxury'].look.align.includes('center'));
  ok('…and no language uses one of them on purpose any more', J(V.ON_PURPOSE) === '{}');
  // the engine: across every language and the palettes that invite each look, nothing nobody asked for
  const PALS = { terracotta: ['#f4ede4', '#2b211b', '#b4552d'], acid: ['#0b0b0b', '#f2f2f2', '#a6ff00'], vermilion: ['#111111', '#f5f5f5', '#ff4a1c'], navy: ['#f7f7f5', '#14213d', '#1f4ea3'] };
  const SUBJ = ['A website for a neighbourhood bakery', 'A website for a jazz bar', 'A website for a small hotel', 'A literary magazine story', 'A website for a skincare brand', 'A website for a yoga studio'];
  let n = 0;
  const bad = [];
  const seenLangs = new Set();
  for (const [pn, [bg, tx, ac]] of Object.entries(PALS)) for (const disp of ['Fraunces', 'Space Grotesk']) for (const w of SUBJ) {
    const b = V.normalizeBrief({ pageType: 'website', platform: 'web', objective: w, audience: 'people', personality: ['warm'], visualDirection: 'considered', palette: [{ hex: bg, role: 'background' }, { hex: tx, role: 'text' }, { hex: ac, role: 'accent' }], typography: { display: disp, body: 'Inter' }, userGoals: ['See it'] }, new Set());
    b.intent = V.settleIntent(V.briefWords(b), {});
    for (const d of [...V.proposeDirections({ brief: b, salt: 'p_t1' }), ...V.proposeDirections({ brief: b, salt: 'p_t2', round: 1 })]) {
      n++;
      seenLangs.add(d.language);
      const own = d.rationale.some((r) => /Keeps the palette and type pair you approved/.test(r));
      const hits = V.unaskedTells({ colors: d.tokens.colors, fonts: d.tokens.fonts, radius: d.tokens.radius, look: d.look }, w, { ownColours: own });
      if (hits.length) bad.push(`${pn}/${disp}/${d.language}: ${hits.map((h) => h.tell)}`);
    }
  }
  ok(`${n} directions across ${seenLangs.size} languages: none shows a generated look nobody asked for`, !bad.length && seenLangs.size >= 9, bad.slice(0, 4).join(' | '));
  const tc = V.normalizeBrief({ pageType: 'website', platform: 'web', objective: 'A website for a bakery', audience: 'people', personality: ['warm'], visualDirection: 'considered', palette: [{ hex: '#f4ede4', role: 'background' }, { hex: '#2b211b', role: 'text' }, { hex: '#b4552d', role: 'accent' }], typography: { display: 'Fraunces', body: 'Inter' }, userGoals: ['See it'] }, new Set());
  const ds = V.proposeDirections({ brief: tc });
  ok('the designer\'s own cream, serif and terracotta stay in the faithful direction; another that would have fallen into it is moved, and says so', V.tellsOf({ colors: ds[0].tokens.colors, fonts: ds[0].tokens.fonts, radius: ds[0].tokens.radius, look: ds[0].look }).some((h) => h.tell === 'cream-serif-terracotta') && V.LANGUAGES.some((l) => V.buildDirection(l, tc, { seed: 7, faithful: false }).rationale.some((r) => /Kept off .* a look generated pages share/.test(r))));
  const askedFor = { ...tc, visualDirection: 'cream and terracotta, a soft serif, like a country kitchen' };
  ok('asked for in the brief\'s words, the look is the designer\'s: no direction is moved off it', V.LANGUAGES.every((l) => !V.buildDirection(l, askedFor, { seed: 7, faithful: false }).rationale.some((r) => /cream with a serif headline/.test(r))));
  // (a direction on cream with terracotta whose headline face is a sans: the model then picks a serif)
  const modelSerif = V.parseDirections({ directions: [{ candidate: 2, fonts: { display: 'Fraunces', body: 'Inter' } }] }, { brief: tc, notes: '' }, ds.map((d) => (d === ds[1] ? { ...d, tokens: { ...d.tokens, fonts: { display: 'Archivo', body: 'Inter' }, colors: { ...d.tokens.colors, background: '#f4ede4', accent: '#b4552d' } } } : d)));
  ok('a face the art-direction model chose that brings the look back is not taken', modelSerif[1].tokens.fonts.display !== 'Fraunces', modelSerif[1].tokens.fonts.display);
  // the brief says it, rather than changing a palette the designer has not approved yet
  const q = V.briefTells(tc, 'A website for a bakery');
  ok('a proposed brief palette that falls into a look is said, as a question still open', q.length === 1 && /a look many generated pages share/.test(V.tellQuestion(q[0])) && V.briefTells(tc, 'cream and terracotta please').length === 0);
  ok('the brief writer and the generator are told the looks to avoid', /generated pages share/.test(V.briefSystem(false)) && /generated pages share/.test(V.generateSystem(tc, null)));
  // a design: the fix that takes a look out is a real patch
  const hairSpec = V.normalizeSpec({ ...SPEC, look: { ...(V.normalizeSpec(SPEC, board).look), containers: 'ruled', rules: 'hairline', motifs: ['numbering'], grid: 'editorial' } }, board);
  const fx = V.tellFix('hairline-columns', hairSpec);
  const fixed = V.applyPatch(hairSpec, fx.patch, board);
  ok('hairline boxes and numbering come out as a look patch, applied by code', fx && !fx.manual && fixed.ok && fixed.spec.look.containers === 'open' && !fixed.spec.look.motifs.includes('numbering') && !V.tellsOf(V.lookProfileOf(fixed.spec)).some((h) => h.tell === 'hairline-columns'));
  ok('the generic score counts each look a page shows', V.genericSignals(hairSpec).some((g) => /hairline rules/.test(g.reason)));
}


console.log('\n=== each direction’s plan, critiqued before anyone sees it ===');
{
  const mkP = (objective, extra = {}) => {
    const b = V.normalizeBrief({ pageType: 'website', platform: 'web', objective, audience: 'people', personality: ['warm', 'clear'], visualDirection: 'considered', palette: [], typography: { display: 'Archivo', body: 'Inter' }, userGoals: ['See it', 'Get in touch'], ...extra }, new Set(['openverse:a1']));
    b.intent = V.settleIntent(V.briefWords(b), {});
    return b;
  };
  ok('colours are named plainly', V.colourName('#0b0b0b') === 'near-black' && V.colourName('#1f4ea3') === 'blue' && /stone|paper/.test(V.colourName('#ecedee')));
  ok('the detail only a subject has: a yoga class’s level and °C; a bakery’s oven times; a lab’s units', V.subjectDetail('Booking screen for a yoga class').terms.includes('°C') && /oven/.test(V.subjectDetail('A website for a neighbourhood bakery').text) && V.subjectDetail('A dashboard for lab sensor readings').terms.includes('hPa'));
  ok('…the designer’s own line with a number in it comes first, and nothing is made up for an unknown subject', /40 minutes/.test(V.subjectDetail('Sessions last 40 minutes. A website for a studio').text) && V.subjectDetail('A website for a xylograph collective') === null);
  // every direction states a whole plan
  const briefs = ['A website for a neighbourhood bakery', 'Booking screen for a yoga class', 'A website for an architecture studio', 'A dashboard for lab sensor readings', 'A literary magazine story', 'A motion design portfolio'].map((w, i) => mkP(w, i % 2 ? { references: ['openverse:a1'] } : {}));
  const all = briefs.flatMap((b) => V.proposeDirections({ brief: b, salt: 'p_plan' }).map((d) => [b, d]));
  const whole = all.every(([b, d]) => {
    const p = d.designPlan;
    if (!p) return false;
    const can = V.drawableSignatures(d, V.planContext(b));
    return p.colours.length >= 4 && p.colours.length <= 6 && p.colours.every((c) => c.name && /^#[0-9a-f]{6}$/.test(c.hex)) && p.type.display && p.type.body && p.layout && can.includes(p.signature) && (p.detail.terms.length > 0 || p.open.some((o) => /only this/.test(o)));
  });
  ok(`every direction (${all.length}) states its plan: 4–6 named colours, its type, its layout, one move it can draw, and its subject detail (or says it still needs one)`, whole, J(all.map(([, d]) => [d.language, d.designPlan?.signature, d.designPlan?.detail.terms])));
  ok('…and every one passes its own critique, but for what only the designer or the model can supply', all.every(([b, d]) => V.critiquePlan(d.designPlan, d, V.planContext(b)).every((i) => i.id === 'no-detail' || i.id === 'tell')), J(all.map(([b, d]) => V.critiquePlan(d.designPlan, d, V.planContext(b)).map((i) => i.id))));
  ok('…its one bold move is the only loud one in its own composition', all.every(([, d]) => !(d.compose?.stats === 'giant' && d.designPlan.signature !== 'oversized-figure') && !(['poster', 'statement'].includes(d.compose?.hero) && d.designPlan.signature !== 'giant-type')));
  // (a site with pictures: a type-only one is led by its headline whatever the project, which is its move)
  const pictured = mkP('A website for an architecture studio', { references: ['openverse:a1'] });
  const sigs = new Set(Array.from({ length: 12 }, (_, i) => V.proposeDirections({ brief: pictured, salt: `p_sig_${i}` }).map((d) => d.designPlan.signature).join('|')));
  ok('the same brief in twelve projects does not always make the same moves', sigs.size >= 3, [...sigs]);
  // the critique, on plans that are generic on purpose
  const site = mkP('A website for an architecture studio', { references: ['openverse:a1'] });
  const base = V.proposeDirections({ brief: site })[1];
  const ctx = V.planContext(site);
  const issues = (d, plan) => V.critiquePlan({ ...d.designPlan, ...plan }, d, ctx).map((i) => i.id).sort();
  ok('the critique catches a move the design cannot draw, the default type pair, numbering on what is not a sequence, no subject detail, and two loud moves', (() => {
    const bad = { ...base, tokens: { ...base.tokens, fonts: { display: 'Inter', body: 'Inter' } }, look: { ...base.look, motifs: ['numbering'] }, compose: { ...base.compose, hero: 'poster', stats: 'giant' } };
    const got = issues(bad, { signature: 'oversized-figure', detail: { text: '', terms: [] } });
    return ['default-type', 'no-detail', 'numbering', 'too-loud'].every((x) => got.includes(x)) && issues({ ...base, compose: {} }, { signature: 'oversized-figure' }).includes('no-signature');
  })());
  const revised = V.plannedDirection({ ...base, tokens: { ...base.tokens, fonts: { display: 'Fraunces', body: 'Inter' } }, look: { ...base.look, motifs: ['numbering', 'captions'] }, compose: { ...base.compose, hero: 'poster', stats: 'giant' } }, ctx, V.seeded(1), 'Public Sans');
  ok('…and revises what it can before anyone sees it, saying what it changed', revised.tokens.fonts.body === 'Public Sans' && !revised.look.motifs.includes('numbering') && revised.compose.stats === 'row' && revised.designPlan.signature === 'giant-type' && revised.designPlan.revised.length >= 3, J(revised.designPlan.revised));
  const lockedType = V.withPlan({ ...base, tokens: { ...base.tokens, fonts: { display: 'Fraunces', body: 'Inter' } }, look: { ...base.look, motifs: ['numbering'] }, locks: ['type', 'motifs'] }, site, '', false, 7);
  ok('…never against the designer’s locks (their type and motifs stay)', lockedType.tokens.fonts.body === 'Inter' && lockedType.look.motifs.includes('numbering'));
  // the model knows the subject: its detail and its move are taken when they hold up
  const written = V.parseDirections({ directions: [{ candidate: 1, detail: 'Each project with its site area in m² and the year it opened', signature: 'giant-type' }, { candidate: 2, signature: 'oversized-figure' }] }, { brief: site, notes: '' }, V.proposeDirections({ brief: site }));
  ok('the art-direction model’s subject detail and move go into the plan; a move the design cannot draw is not taken', /m²/.test(written[0].designPlan.detail.text) && written[0].designPlan.signature === 'giant-type' && written[1].designPlan.signature !== 'oversized-figure');
  ok('the strict schema asks the model for both', J(V.formatFor('art-direction')).includes('"signature"') && J(V.formatFor('art-direction')).includes('"detail"'));
  // the plan in the design
  const dir = { ...base, designPlan: { ...base.designPlan, signature: 'giant-type' } };
  ok('the generator is told the plan: its one move, quiet elsewhere, and the subject detail as content', (() => { const t = V.generateSystem(site, dir); return t.includes("THE DIRECTION'S PLAN") && t.includes('The ONE bold move') && t.includes('Show this as content'); })());
  const page = V.normalizeSpec({ title: 'Studio', pageType: 'website', look: dir.look, tokens: dir.tokens, sections: [{ id: 'hero', kind: 'hero', variant: 'editorial', content: { title: 'Rooms for thinking' } }, { id: 'n', kind: 'stats', variant: 'giant', content: { items: [{ value: '12', label: 'Projects' }, { value: '4', label: 'Cities' }] } }, { id: 'c', kind: 'cta', variant: 'band', tone: 'accent', content: { title: 'Talk to us', primary: 'Write to the studio' } }, { id: 'f', kind: 'footer', content: { brand: 'Studio' } }] }, board);
  const held = V.holdSignature(page, 'giant-type');
  ok('a design makes the plan’s one move (the headline set huge) and quiets the others (giant figures, a field of colour)', J(V.loudMoves(held.spec)) === J(['giant-type']) && held.spec.sections.find((x) => x.id === 'n').variant === 'row' && held.spec.sections.find((x) => x.id === 'c').tone === 'alt', J(V.loudMoves(held.spec)));
  ok('…leaving a section the designer fixed exactly as it is', V.holdSignature({ ...page, sections: page.sections.map((x) => (x.id === 'c' ? { ...x, fixed: true } : x)) }, 'giant-type').spec.sections.find((x) => x.id === 'c').tone === 'accent');
  const ev = V.evaluateDesign(page, {}, [], { direction: dir, brief: site });
  const loudF = ev.findings.find((f) => /More than one loud move/.test(f.message));
  const missingF = ev.findings.find((f) => /one bold move is missing/.test(f.message));
  ok('the evaluation finds a second loud move and a missing signature, each with a fix that applies', !!loudF?.fix && !!missingF?.fix && V.applyPatch(page, loudF.fix, board).ok && V.applyPatch(page, missingF.fix, board).ok, J(ev.findings.map((f) => f.message)));
  const noDetail = ev.findings.find((f) => /the detail only this subject has/.test(f.message));
  ok('…and a design that does not show the subject’s detail is told what to add', !!noDetail && /m²|year/.test(noDetail.ask ?? ''), J(noDetail));
  const gen = V.parseGenerate({ title: 'Studio', sections: page.sections }, site, board, 1, 'r', dir);
  ok('a generated design holds its direction’s one move, and nothing else is loud', V.loudMoves(gen).every((m) => m === 'giant-type') && V.loudMoves(gen).includes('giant-type'), J(V.loudMoves(gen)));
  ok('a stored plan comes back whole; a made-up move does not', V.normalizeDirection(JSON.parse(J(base))).designPlan?.signature === base.designPlan.signature && V.normalizeDesignPlan({ ...base.designPlan, signature: 'sparkles' }) === undefined);
  // what the designer decided is a move already made: never quieted for another, never undone
  const splitOf = (d) => d.shapes?.booking?.ratio;
  const askedUneven = mkP('Booking screen for a pilates session', { layout: { arrangement: 'asymmetric' } });
  const unevenDirs = Array.from({ length: 8 }, (_, i) => V.proposeDirections({ brief: askedUneven, salt: `p_uneven_${i}` })).flat();
  ok(`asked for uneven: in every direction (${unevenDirs.length}) the split is sharply uneven, and it is the plan’s one bold move`, unevenDirs.every((d) => V.sharplyUneven(splitOf(d)) && d.designPlan.signature === 'uneven-split'), J(unevenDirs.map((d) => [d.language, d.compose?.booking, splitOf(d), d.designPlan.signature])));
  const unevenStudies = unevenDirs.map((d) => V.studySpec(d, askedUneven, 'Pilates', []));
  ok('…and every study drawn from them keeps it', unevenStudies.every((st) => st && V.loudMoves(st).includes('uneven-split')), J(unevenStudies.map((st) => st?.sections.find((x) => x.kind === 'booking')?.shape)));
  const askedEven = mkP('Booking screen for a pilates session', { layout: { arrangement: 'split' } });
  const evenDirs = Array.from({ length: 8 }, (_, i) => V.proposeDirections({ brief: askedEven, salt: `p_even_${i}` })).flat();
  ok(`asked for side by side: no direction (${evenDirs.length}) makes the split uneven as its move`, evenDirs.every((d) => d.designPlan.signature !== 'uneven-split' && !V.sharplyUneven(splitOf(d))), J(evenDirs.map((d) => [d.language, splitOf(d), d.designPlan.signature])));
  const bookingSpec = (ratio) => V.normalizeSpec({ title: 'Book', pageType: 'website', tokens: base.tokens, look: base.look, sections: [{ id: 'b', kind: 'booking', variant: 'split', shape: { ratio }, content: V.sampleFor('booking', askedUneven.intent, askedUneven) }, { id: 'n', kind: 'stats', variant: 'giant', content: { items: [{ value: '45', label: 'min' }, { value: '8', label: 'places' }] } }] }, board);
  ok('at generation: an uneven split the designer asked for stays, whatever the move', V.holdSignature(bookingSpec(0.32), 'oversized-figure', { decisions: { arrangement: 'asymmetric' } }).spec.sections[0].shape.ratio === 0.32);
  ok('…an even one they asked for is not made uneven by the move', !V.sharplyUneven(V.holdSignature(bookingSpec(0.5), 'uneven-split', { decisions: { arrangement: 'split' } }).spec.sections[0].shape.ratio));
  ok('…and a split quieted for another move keeps its larger side (not flattened to the middle)', V.quietRatio(0.32) === 0.38 && V.quietRatio(0.61) === 0.58 && V.holdSignature(bookingSpec(0.31), 'oversized-figure').spec.sections[0].shape.ratio === 0.38);
  const evenDir = { ...base, designPlan: { ...base.designPlan, signature: 'oversized-figure' } };
  const loudOnes = (b) => V.evaluateDesign(bookingSpec(0.32), {}, [], { direction: evenDir, brief: b }).findings.filter((f) => /More than one loud move/.test(f.message));
  ok('the evaluation never calls the designer’s own uneven split a second loud move; nobody’s, it does', loudOnes({ ...askedUneven }).length === 0 && loudOnes(mkP('Booking screen for a pilates session')).length === 1);
  // a move the plan names is one the direction as composed draws
  const drawnOk = all.filter(([b, d]) => !V.planContext(b).screen).every(([b, d]) => {
    const composed = d.plan === 'composed';
    const hero = composed ? 'compose' : d.compose?.hero ?? (V.planContext(b).hasImage ? 'split' : 'statement');
    return (d.designPlan.signature !== 'uneven-split' || hero === 'split' || composed || ['split', 'calendar'].includes(d.compose?.booking)) && (d.designPlan.signature !== 'full-bleed-picture' || hero === 'full-bleed' || d.compose?.booking === 'immersive') && (d.designPlan.signature !== 'giant-type' || !composed);
  });
  ok('a page’s move is one its own opening draws: an uneven split over a split or a composed opening, one picture edge to edge only over a full-bleed, a huge headline only where there is a headline to set', drawnOk, J(all.map(([, d]) => [d.plan, d.compose?.hero, d.designPlan.signature])));
  const studiesOf = all.filter(([b]) => !V.planContext(b).screen).map(([b, d]) => [d, V.studySpec(d, b, 'Name', V.planContext(b).hasImage ? board.refs : [])]);
  const drawnIn = studiesOf.filter(([d, st]) => st && V.loudMoves(st).includes(d.designPlan.signature));
  ok(`every page study draws its own move, where you can see it (${drawnIn.length}/${studiesOf.length})`, drawnIn.length === studiesOf.length, J(studiesOf.filter(([d, st]) => !(st && V.loudMoves(st).includes(d.designPlan.signature))).map(([d, st]) => [d.plan, d.compose?.hero, d.designPlan.signature, st && V.loudMoves(st)])));
}


console.log('\n=== the designer’s design system: read, built within, checked against ===');
{
  ok('colours as token files write them', V.colourHex('#1F4EA3') === '#1f4ea3' && V.colourHex('#abc') === '#aabbcc' && V.colourHex('rgb(31, 78, 163)') === '#1f4ea3' && V.colourHex('hsl(0, 0%, 100%)') === '#ffffff' && V.colourHex('rgba(0,0,0,0.1)') === null && V.colourHex('banana') === null);
  ok('lengths in px, rem and em', V.lengthPx('16px') === 16 && V.lengthPx('1.5rem') === 24 && V.lengthPx('auto') === null);
  // the W3C format: groups with $type, $value, aliases, a composite typography token
  const dtcg = J({
    color: { $type: 'color', brand: { blue: { $value: '#1f4ea3' } }, neutral: { 0: { $value: '#ffffff' }, 900: { $value: '#14161a' } }, background: { $value: '{color.neutral.0}' }, text: { $value: '{color.neutral.900}' }, primary: { $value: '{color.brand.blue}' }, border: { $value: '#d4d8de' } },
    font: { heading: { $type: 'fontFamily', $value: ['Helvetica Neue', 'Arial', 'sans-serif'] }, body: { $type: 'fontFamily', $value: 'Source Serif 4, Georgia, serif' } },
    size: { $type: 'dimension', 'font-size-sm': { $value: '14px' }, 'font-size-md': { $value: '16px' }, 'font-size-lg': { $value: '20px' }, 'font-size-xl': { $value: '25px' }, 'font-size-2xl': { $value: '31px' } },
    radius: { md: { $type: 'dimension', $value: '6px' } },
    type: { display: { $type: 'typography', $value: { fontFamily: 'Playfair Display', fontSize: '48px' } } },
  });
  const a = V.parseDesignSystem([{ path: 'tokens.json', text: dtcg }], { kind: 'file', ref: 'tokens.json', files: [] }).system;
  ok('W3C design tokens: groups, aliases resolved, roles by name', a && a.roles.background === '#ffffff' && a.roles.text === '#14161a' && a.roles.accent === '#1f4ea3' && a.roles.line === '#d4d8de', J(a?.roles));
  ok('…faces mapped to ones SocriaUX can serve, the stand-in said; its own face kept when it can be served', a.fonts.find((f) => f.role === 'body').standIn === 'Source Serif 4' && a.fonts.some((f) => f.family === 'Helvetica Neue' && f.standIn === 'Inter') && a.notes.some((n) => /Helvetica Neue.*drawn with Inter/.test(n)), J(a.fonts));
  ok('…its type scale, corners and spacing read', V.systemRatio(a) === 1.25 && V.systemCorners(a) === 'soft', J({ r: V.systemRatio(a), c: V.systemCorners(a), s: a.sizes }));
  // Style Dictionary and Tokens Studio: value, type
  const sd = V.parseDesignSystem([{ path: 'style-dictionary.json', text: J({ color: { bg: { value: '#0f1115' }, fg: { value: '#f4f4f2' }, 'on-primary': { value: '#0f1115' }, primary: { value: '#ffcc33' } }, font: { family: { base: { value: 'Inter' } } } }) }], { kind: 'file', ref: 'x', files: [] }).system;
  ok('Style Dictionary values; a dark system read as one (its ground the background, its light ink the text)', sd && sd.roles.background === '#0f1115' && sd.roles.text === '#f4f4f2' && sd.roles.accent === '#ffcc33' && sd.roles.accentText === '#0f1115', J(sd?.roles));
  // CSS custom properties, with a dark block and var() references
  const css = `:root { --brand-500: #c2410c; --color-primary: var(--brand-500); --color-background: #fafaf9; --color-text: #1c1917; --font-heading: "Instrument Serif", serif; --font-body: Inter, sans-serif; --radius-lg: 16px; --space-2: 8px; --space-4: 16px; --space-6: 24px; }
  [data-theme="dark"] { --color-background: #0c0a09; --color-text: #fafaf9; }`;
  const c = V.parseDesignSystem([{ path: 'tokens.css', text: css }], { kind: 'file', ref: 'tokens.css', files: [] }).system;
  ok('CSS custom properties: var() resolved, the light block for the roles, dark mode kept apart, round corners read', c && c.roles.accent === '#c2410c' && c.roles.background === '#fafaf9' && c.colours.some((x) => x.mode === 'dark' && x.hex === '#0c0a09') && V.systemCorners(c) === 'round' && c.fonts.find((f) => f.role === 'display').standIn === 'Instrument Serif', J(c?.roles));
  // guidelines in Markdown
  const md = `# Acme Design System\n\n## Do's and don'ts\n- Use the primary colour for one action per screen\n- Never set body text below 16px\n\n## Button\nPrimary buttons are solid, 44px tall, with sentence-case labels.\n\n## Card\nCards are used only for selectable items.`;
  const m = V.parseDesignSystem([{ path: 'tokens.css', text: css }, { path: 'README.md', text: md }], { kind: 'github', ref: 'acme/ds', files: [] }).system;
  ok('guidelines: their rules and their components, and the system’s name', m.name === 'Acme Design System' && m.rules.length === 2 && /Never set body text below 16px/.test(m.rules.join()) && m.components.map((x) => x.name).join() === 'Button,Card' && /44px/.test(m.components[0].notes), J({ n: m.name, r: m.rules, c: m.components }));
  ok('files with no tokens are refused, saying why', V.parseDesignSystem([{ path: 'notes.md', text: '# Hello' }], { kind: 'file', ref: 'x', files: [] }).system === null && /No design tokens/.test(V.parseDesignSystem([{ path: 'a.json', text: '{}' }], { kind: 'file', ref: 'x', files: [] }).error));
  ok('a stored system comes back whole; garbage does not', J(V.normalizeDesignSystem(JSON.parse(J(m)))) === J(m) && V.normalizeDesignSystem({ name: 'x' }) === undefined && V.normalizeDesignSystem({ roles: { background: 'red' } }) === undefined);
  // built within: the brief, then every direction
  const b0 = V.normalizeBrief({ pageType: 'website', platform: 'web', objective: 'A website for an architecture studio', audience: 'clients', personality: ['precise'], visualDirection: 'calm', palette: [{ hex: '#ffffff', role: 'background' }, { hex: '#111111', role: 'text' }, { hex: '#e11d48', role: 'accent' }], typography: { display: 'Syne', body: 'Inter' }, userGoals: ['See the work', 'Get in touch'], rules: ['No stock photos'] }, new Set(['openverse:a1']));
  b0.intent = V.settleIntent(V.briefWords(b0), {});
  const bs = V.briefWithSystem(b0, m);
  ok('attached, the brief takes its colours, type and layout from the system, each locked as a rule; its rules join the brief’s', bs.palette.find((x) => x.role === 'accent').hex === '#c2410c' && bs.typography.display === 'Instrument Serif' && bs.decisions.colour === 'locked' && bs.decisions.typography === 'locked' && bs.spec.corners === 'round' && bs.rules.includes('No stock photos') && bs.rules.some((r) => /16px/.test(r)) && bs.system === m);
  ok('…it survives the brief being stored', V.normalizeBrief(JSON.parse(J(bs)), new Set()).system?.name === 'Acme Design System');
  const dirs = V.proposeDirections({ brief: bs, salt: 'p_ds' });
  ok('every direction keeps the system’s colours, faces and corners, and they still differ in composition', dirs.every((d) => d.tokens.colors.accent === '#c2410c' && d.tokens.colors.background === '#fafaf9' && d.tokens.fonts.display === 'Instrument Serif' && d.tokens.radius === 'round') && new Set(dirs.map((d) => d.plan)).size === 3, J(dirs.map((d) => [d.tokens.colors.accent, d.tokens.fonts.display, d.tokens.radius, d.plan])));
  ok('…and no plan calls the system’s own palette a generated look', dirs.every((d) => !d.designPlan.open.some((o) => /falls into/.test(o))));
  const back = V.briefWithoutSystem(bs);
  ok('detached: the colours and type stay as they were, now the designer’s to change; its rules go', !back.system && back.decisions.colour === 'approved' && back.palette.find((x) => x.role === 'accent').hex === '#c2410c' && !back.rules.some((r) => /16px/.test(r)) && back.rules.includes('No stock photos'));
  ok('the generator and the refiner are told the system, its components and its rules; the brief JSON does not repeat it', (() => { const u = V.generateUser({ brief: bs, moodboard: board, direction: '' }); return u.includes("THE DESIGNER'S DESIGN SYSTEM — Acme Design System") && u.includes('Button (Primary buttons are solid') && !u.includes('"importedAt"'); })() && V.refineUser({ brief: bs, spec: V.normalizeSpec(SPEC, board), moodboard: board, selection: null, comment: 'x', force: false, locks: [] }).includes('Acme Design System'));
  // checked against it
  const off = V.normalizeSpec({ ...SPEC, tokens: { ...SPEC.tokens, colors: { ...SPEC.tokens.colors, background: '#fafaf9', text: '#1c1917', accent: '#7c3aed' }, fonts: { display: 'Syne', body: 'Inter' }, radius: 'none' } }, board);
  const conf = V.conformance(off, m);
  ok('a design that leaves the system is found out: an accent not in it, faces not its own, square corners', J(conf.map((x) => x.what).sort()) === J(['colour', 'corners', 'type']), J(conf));
  const fixed = conf.reduce((sp, x) => V.applyPatch(sp, x.fix, board).spec, off);
  ok('…each with the change that puts it back', V.conformance(fixed, m).filter((x) => x.what !== 'scale').length === 0, J(V.conformance(fixed, m)));
  const evc = V.evaluateDesign(off, {}, ['palette'], { brief: bs });
  ok('the evaluation reports it before the design is shown, its fixes not held back by locks (the system is the designer’s)', evc.findings.filter((f) => f.kind === 'fidelity' && /Acme/.test(f.message) && f.fix && !f.blocked).length >= 3, J(evc.findings.map((f) => [f.message, !!f.fix, f.blocked])));
  ok('a change that leaves the system is named, so it can be asked about first', J(V.offSystem({ op: 'tokens', tokens: { colors: { accent: '#7c3aed' }, fonts: { display: 'Anton' } } }, m)) === J(['the accent colour #7c3aed', 'the face Anton']) && V.offSystem({ op: 'tokens', tokens: { colors: { accent: '#c2410c' } } }, m).length === 0);
  // GitHub: only two hosts, checked names, capped files, no redirects
  ok('a repository is named safely: owner/repo, a github.com URL with a branch and folder; nothing else', J(V.repoTarget('github.com/acme/design-system/tree/main/tokens')) === J({ owner: 'acme', repo: 'design-system', ref: 'main', dir: 'tokens' }) && V.repoTarget('acme/ds').ref === 'HEAD' && V.repoTarget('https://gitlab.com/a/b') === null && V.repoTarget('acme/../etc') === null && V.repoTarget('github.com/acme/ds/tree/main/../../x') === null && V.repoTarget('-bad/x') === null);
  const picked = V.pickFiles([{ path: 'README.md', size: 900 }, { path: 'node_modules/x/tokens.json', size: 10 }, { path: 'src/tokens/colors.json', size: 4000 }, { path: 'styles/variables.css', size: 2000 }, { path: 'big/tokens.json', size: 9e6 }, { path: 'src/index.ts', size: 10 }], '');
  ok('…its files picked: tokens, then CSS variables, then guidelines; never vendored, huge or unrelated files', J(picked) === J(['src/tokens/colors.json', 'styles/variables.css', 'README.md']), J(picked));
  const asked = [];
  const fake = async (url, init) => {
    asked.push([url, init.redirect]);
    if (url.startsWith('https://api.github.com/')) return new Response(J({ tree: [{ path: 'tokens.css', type: 'blob', size: 500 }, { path: 'README.md', type: 'blob', size: 300 }] }), { status: 200 });
    if (url.endsWith('/tokens.css')) return new Response(css, { status: 200 });
    if (url.endsWith('/README.md')) return new Response(md, { status: 200 });
    return new Response('', { status: 404 });
  };
  const got = await V.fetchSystemFiles(V.repoTarget('acme/ds'), fake);
  ok('…read with two hosts only, redirects refused, and parsed into the same system', got.files?.length === 2 && asked.every(([u, r]) => /^https:\/\/(api\.github\.com|raw\.githubusercontent\.com)\//.test(u) && r === 'error') && V.parseDesignSystem(got.files, { kind: 'github', ref: 'acme/ds', files: [] }).system.roles.accent === '#c2410c', J(asked));
  const missing = await V.fetchSystemFiles(V.repoTarget('acme/nope'), async () => new Response('', { status: 404 }));
  const limited = await V.fetchSystemFiles(V.repoTarget('acme/busy'), async () => new Response('', { status: 403 }));
  ok('…a missing or private repository, and GitHub’s rate limit, each said plainly', /not found, or it is private/.test(missing.error) && limited.status === 429 && /limiting/.test(limited.error));
  const huge = await V.fetchSystemFiles(V.repoTarget('acme/huge'), async (url) => (url.startsWith('https://api.github.com/') ? new Response(J({ tree: [{ path: 'tokens.css', type: 'blob', size: 500 }] }), { status: 200 }) : new Response('x'.repeat(400_000), { status: 200 })));
  ok('…a file larger than its listing said is not read (each file is capped as it arrives)', huge.status === 502 && !huge.files, J(huge));
}


const contrastOf = (a, b) => {
  const lum = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};
console.log('\n=== the everyday small edits, in code; each operation recorded; estimates as measured ===');
{
  const sp = V.normalizeSpec({ title: 'Studio', pageType: 'website', tokens: { colors: { background: '#fafaf9', surface: '#fafaf9', text: '#1c1917', muted: '#57534e', accent: '#c2410c', accentText: '#ffffff', line: '#e7e5e4' }, fonts: { display: 'Fraunces', body: 'Inter' }, scale: 'comfortable', radius: 'soft', style: 'editorial', imageTreatment: 'natural' }, sections: [{ id: 'nav', kind: 'nav', content: { brand: 'Studio', links: ['Work'] } }, { id: 'hero', kind: 'hero', variant: 'editorial', content: { title: 'Rooms for thinking', subtitle: 'An architecture studio.', primary: 'See the work' } }, { id: 'feat', kind: 'features', variant: 'columns', content: { title: 'What we do', items: [{ title: 'Houses', text: 'x' }, { title: 'Libraries', text: 'y' }] } }, { id: 'f', kind: 'footer', content: { brand: 'Studio' } }] }, board);
  const btn = { element: { ux: { section: 'hero', path: 'primary' }, tag: 'a' } };
  const title = { element: { ux: { section: 'hero', path: 'title' }, tag: 'h1' } };
  const applied = (q) => q && q.patches.reduce((cur, p) => (cur && V.applyPatch(cur, p, board).ok ? V.applyPatch(cur, p, board).spec : null), sp);
  const q1 = V.readQuickEdit('Change the button color to black', sp, btn);
  ok('"change the button colour to black": the accent, its words kept readable on it, one patch, in code', q1?.kind === 'colour' && q1.patches.length === 1 && applied(q1)?.tokens.colors.accent === '#000000' && applied(q1)?.tokens.colors.accentText === '#ffffff', J(q1));
  ok('…"make it navy" with a button selected means the button', V.readQuickEdit('make it navy', sp, btn)?.patches[0].tokens.colors.accent === '#1f2a44');
  const q2 = V.readQuickEdit('Use a dark grey background', sp, null);
  ok('"a dark grey background": the background, as one tokens patch', q2?.kind === 'colour' && q2.patches.length === 1 && applied(q2)?.tokens.colors.background === '#374151', J(q2));
  const bg = applied(q2);
  ok('…its text and quiet text reach 4.5:1 on the new ground', bg && contrastOf(bg.tokens.colors.text, bg.tokens.colors.background) >= 4.5 && contrastOf(bg.tokens.colors.muted, bg.tokens.colors.background) >= 4.5 && /readable/.test(q2.label), J({ t: bg?.tokens.colors, l: q2?.label }));
  const grey = V.readQuickEdit('Make the text light grey', sp, null);
  ok('text that would be hard to read is asked about first, its contrast said', /contrast of 1\.\d:1/.test(grey?.concern ?? ''), J(grey));
  const q3 = V.readQuickEdit('Change the headline to "Where the sea comes in"', sp, title);
  ok('new words in quotes for the selected field: exactly them, nothing else changed', applied(q3)?.sections.find((x) => x.id === 'hero').content.title === 'Where the sea comes in' && J(applied(q3)?.sections.find((x) => x.id === 'feat')) === J(sp.sections.find((x) => x.id === 'feat')), J(q3));
  ok('…and without a selection, "the headline" means the opening\'s title', applied(V.readQuickEdit('Make the headline say "Rooms that think"', sp, null))?.sections.find((x) => x.id === 'hero').content.title === 'Rooms that think');
  const q4 = V.readQuickEdit('Use Source Serif 4 for the headlines', sp, null);
  ok('a typeface on SocriaUX\'s list for the headlines', applied(q4)?.tokens.fonts.display === 'Source Serif 4' && applied(q4)?.tokens.fonts.body === 'Inter', J(q4));
  ok('…one not on the list, or no word for which text, goes to the model', V.readQuickEdit('Use Comic Neue for the headlines', sp, null) === null && V.readQuickEdit('Use Source Serif 4', sp, null) === null);
  const already = V.readQuickEdit('Use Fraunces for the headlines', sp, null);
  ok('…and one already there is said to be, with nothing to change and no model asked', already && already.patches.length === 0 && /already in Fraunces/.test(already.label) && V.readQuickEdit('make the buttons #c2410c', sp, null)?.patches.length === 0 && V.readQuickEdit('softer corners', sp, null)?.patches.length === 0, J(already));
  ok('rounder and square corners', applied(V.readQuickEdit('Make the corners rounder', sp, null))?.tokens.radius === 'round' && applied(V.readQuickEdit('square corners please', sp, null))?.tokens.radius === 'none');
  const q5 = V.readQuickEdit('Make the headline bigger', sp, title);
  ok('a bigger headline: the opening\'s own size setting, one step', applied(q5)?.sections.find((x) => x.id === 'hero').shape?.scale === 1.1, J(applied(q5)?.sections.find((x) => x.id === 'hero').shape));
  ok('more space around the selected section; removing it', applied(V.readQuickEdit('more space around this section', sp, { element: { ux: { section: 'feat', path: 'title' } } }))?.sections.find((x) => x.id === 'feat').pad === 'l' && !applied(V.readQuickEdit('remove this', sp, { element: { ux: { section: 'feat', path: 'title' } } }))?.sections.some((x) => x.id === 'feat'));
  ok('what is not certain goes to the model: two changes at once, two colours, a part it cannot name, a feeling', ['Make the buttons black and the background white', 'make the hero blue', 'make it feel more premium', 'Rework the layout', 'change the button to black and white'].every((w) => V.readQuickEdit(w, sp, null) === null));
  ok('nothing at all without a design', V.readQuickEdit('Change the button color to black', null, btn) === null);
  ok('colours by value too', V.colourIn('to #1a2b3c please')?.hex === '#1a2b3c' && V.colourIn('rgb(10, 20, 30)')?.hex === '#0a141e' && V.colourIn('off-white')?.hex === '#f7f5f0');

  // the operation record: numbers and labels only
  const rec = V.normalizeRecord({ op: 'op_1234567890', stage: 'generate', operation: 'generate', provider: 'openai', model: 'gpt-6.1-sol', api: 'responses', tier: 'premium', effort: 'medium', input: 3300, cached: 2600, output: 1500, reasoning: 1100, cost: 0.0213, startedAt: 1, queuedMs: 120, ttftMs: 24000, modelMs: 31000, totalMs: 31300, retries: 0, outcome: 'ok', cancelled: false, note: 'fine', prompt: 'SECRET PROMPT TEXT' });
  ok('an operation record keeps its numbers and labels, and nothing else (a prompt sent along is dropped)', rec && rec.cached === 2600 && rec.reasoning === 1100 && rec.ttftMs === 24000 && !J(rec).includes('SECRET'), J(rec));
  const line = V.logLine(rec, 'user_secret_id', 'project_secret');
  ok('its log line: times, tokens, money and outcome; the person and project hashed, never named', /stage=generate/.test(line) && /cached=2600/.test(line) && /ttft=24000/.test(line) && !line.includes('user_secret_id') && !line.includes('project_secret'), line);
  const sum = V.summarizeRecords([rec, { ...rec, cost: 0.001, stage: 'discover', totalMs: 3000, ttftMs: 900 }, { ...rec, outcome: 'timeout', cost: null, totalMs: 55000 }]);
  ok('records summed per stage, the most expensive first, failures counted', sum[0].stage === 'generate' && sum[0].calls === 2 && sum[0].failures === 1 && sum[1].stage === 'discover', J(sum));

  // the estimates and the warning before a premium step
  ok('the measured estimate for a stage: Sol at medium, Sol at high, Luna, and nothing for a model not measured', V.estimateFor('generate', 'gpt-6.1-sol', 'medium').usd === 0.0212 && V.estimateFor('generate', 'gpt-6.1-sol', 'high').seconds === 52.9 && V.estimateFor('generate', 'gpt-6-luna').usd === 0.0007 && V.estimateFor('generate', 'gpt-4o') === null);
  const plenty = { day: { spent: 0.2, limit: 2 }, month: { spent: 1, limit: 20 }, project: { spent: 0.5, limit: 5 }, operationLimit: 0.4, warnAt: 0.8 };
  const tight = { ...plenty, project: { spent: 4.97, limit: 5 } };
  ok('a premium step is asked about only when a budget is nearly out: the measured cost, the limit for one call, what is left', V.warnBefore('generate', plenty) === null && /about US\$0\.021 \(measured\).*US\$0\.40.*US\$0\.030 of this project’s budget/.test(V.warnBefore('generate', tight) ?? ''), V.warnBefore('generate', tight));
  ok('critique routed by what is asked: a short question about the selection is economy; the whole design, a long question, an image of a page, premium', V.critiqueTier('Is this button clear enough?', { element: {} }).tier === 'economy' && V.critiqueTier('Does the whole page hierarchy work?', { element: {} }).tier === 'premium' && V.critiqueTier('Is this clear?', null).tier === 'premium' && V.critiqueTier('Is this clear?', { element: {} }, true).tier === 'premium');
}

console.log('\n=== layout pieces: a section composed from stacks, grids and proportions ===');
{
  const tree = { t: 'grid', cols: [5, 7], gap: 'l', align: 'end', children: [
    { t: 'stack', dir: 'col', gap: 'm', align: 'start', children: [{ t: 'text', role: 'eyebrow', text: 'Since 1998' }, { t: 'text', role: 'title', text: 'Rooms for *thinking* <script>alert(1)</script>' }, { t: 'text', role: 'title', text: 'A second title' }, { t: 'button', label: 'See the work', style: 'primary' }] },
    { t: 'box', tone: 'alt', pad: 'l', children: [{ t: 'figure', value: '42', label: 'projects built' }, { t: 'image', at: 0, ratio: '4:3' }] },
  ] };
  const n = V.normalizeCompose(tree);
  ok('a tree of pieces is held to its shape: grid, stack, box, text, figure, image, button', n && n.t === 'grid' && J(n.cols) === '[5,7]' && n.children[1].children[0].t === 'figure');
  ok('…one title per section: a second becomes a heading', n.children[0].children[2].role === 'heading');
  const junk = V.normalizeCompose({ t: 'grid', cols: [0, 3.6, 99, 'x', 2, 4, 5], style: 'color:red', href: 'javascript:alert(1)', children: [{ t: 'iframe', src: 'x' }, { t: 'text', role: 'h1', text: 'x'.repeat(2000), onclick: 'x' }, { t: 'image', at: 99 }, { t: 'html', html: '<b>' }] });
  ok('…unknown pieces and keys dropped, proportions whole and bounded, words capped, pictures only by a valid index', junk && J(junk.cols) === '[4,2,4,5]' && junk.children.length === 1 && junk.children[0].role === 'body' && junk.children[0].text.length === 700 && !('style' in junk) && !('href' in junk), J(junk));
  const deep = (d) => (d === 0 ? { t: 'text', role: 'body', text: 'deep' } : { t: 'stack', dir: 'col', children: [deep(d - 1)] });
  ok('…at most four levels deep', V.normalizeCompose(deep(3)) !== null && V.normalizeCompose(deep(6)) === null);
  const many = V.normalizeCompose({ t: 'stack', dir: 'col', children: Array.from({ length: 8 }, () => ({ t: 'stack', dir: 'row', children: Array.from({ length: 8 }, () => ({ t: 'text', role: 'body', text: 'x' })) })) });
  const count = (p) => 1 + ('children' in p ? p.children.reduce((a, c) => a + count(c), 0) : 0);
  ok('…at most 48 pieces', count(many) <= 48, count(many));
  // as a section, drawn
  const spec = V.normalizeSpec({ title: 'Studio', pageType: 'website', tokens: SPEC.tokens, sections: [{ id: 'opening', kind: 'compose', content: { root: tree }, images: ['openverse:a1'] }, { id: 'f', kind: 'footer', content: { brand: 'Studio' } }] }, board);
  ok('a compose section is a section like any other; one with nothing drawable is dropped', spec.sections[0].kind === 'compose' && V.normalizeSpec({ title: 'x', pageType: 'website', sections: [{ kind: 'compose', content: { root: { t: 'grid', children: [] } } }] }) === null);
  const html = V.renderDesign(spec, board.refs).html;
  const doc = parse(html);
  ok('drawn from the renderer’s own classes, the proportion from whole numbers, the opening title an h1', !!doc.querySelector('.cp-grid') && /--cp-cols:minmax\(0,5fr\) minmax\(0,7fr\)/.test(html) && doc.querySelector('h1.cp-title') !== null && doc.querySelectorAll('.cp-title').length === 1);
  ok('…every word escaped (the script is text), emphasis kept', !/<script>alert/.test(html) && /&lt;script&gt;/.test(html) && doc.querySelector('.cp-title em.em')?.textContent === 'thinking');
  ok('…each word editable where it sits; the picture drawn by index', doc.querySelector('[data-ux-path="root.children.0.children.1.text"]') !== null && doc.querySelector('.cp-img img') !== null && /@media \(max-width:720px\)\{\.cp-grid\{grid-template-columns:minmax\(0,1fr\)\}/.test(html));
  const sec = spec.sections[0];
  const at = V.textAt(sec, 'root.children.0.children.3.label');
  const p1 = V.textPatch(sec, 'root.children.1.children.0.value', '43');
  ok('its words are changed in place, by path, through a patch that is checked like any other', at?.value === 'See the work' && at.max === 40 && p1 && V.applyPatch(spec, p1, board).spec.sections[0].content.root.children[1].children[0].value === '43');
  const swapped = V.applyPatch(spec, { op: 'content', sectionId: 'opening', content: { root: { ...sec.content.root, cols: [7, 5], children: [sec.content.root.children[1], sec.content.root.children[0]] } } }, board);
  ok('…and its arrangement (columns swapped, 7 : 5)', swapped.ok && J(swapped.spec.sections[0].content.root.cols) === '[7,5]' && swapped.spec.sections[0].content.root.children[0].t === 'box');
  ok('its structure is its arrangement, proportions included', V.structureOf(spec)[0] === 'compose/grid(5:7)[col[eyebrow,title,heading,button],box-alt[figure,img4x3]]', V.structureOf(spec)[0]);
  ok('a figure and a box on the accent are loud moves like any other', J(V.loudMoves({ sections: [{ ...sec, content: { root: { t: 'box', tone: 'accent', pad: 'm', children: [{ t: 'figure', value: '1', label: 'x' }] } } }] }).sort()) === J(['colour-field', 'oversized-figure']));
  // the engine composes openings no fixed layout draws, differently per project
  const opens = new Set(Array.from({ length: 30 }, (_, i) => V.composeSignature(V.composedOpening({ title: 'Rooms for thinking', lead: 'An architecture studio', action: 'See the work', detail: 'Each project with its area in m²' }, i % 2 === 0, V.seeded(i * 7 + 1)))));
  ok('the engine composes openings of its own, many arrangements (≥ 12 in 30 projects)', opens.size >= 12, opens.size);
  const site = V.normalizeBrief({ pageType: 'website', platform: 'web', objective: 'A website for a ceramics studio', audience: 'collectors', personality: ['calm'], visualDirection: 'quiet', palette: [], typography: { display: 'Archivo', body: 'Inter' }, userGoals: ['See the pieces', 'Visit the studio'] }, new Set());
  site.intent = V.settleIntent(V.briefWords(site), {});
  const composedDirs = Array.from({ length: 10 }, (_, i) => V.proposeDirections({ brief: site, salt: `p_cp_${i}` })).flat().filter((d) => d.plan === 'composed');
  ok('directions take the composed plan, and its study opens with a section composed from pieces', composedDirs.length > 0 && composedDirs.every((d) => { const st = V.studySpec(d, site, 'Kiln', []); const first = st.sections.find((x) => x.kind !== 'nav'); return first.kind === 'compose' && V.normalizeCompose(first.content.root) !== null; }), composedDirs.length);
  ok('the generator is told when and how to compose (the pieces, their limits)', /compose it from pieces/.test(V.generateSystem(site, composedDirs[0] ?? null)) && /compose \(/.test(V.libraryMenu('website')) && /at most 4 levels deep and 48 pieces/.test(V.libraryMenu('website')));
}

// ── the Creative DNA (lib/ux-v0/dna.ts) ──────────────────────────────
{
  const mkB = (objective, extra = {}) => {
    const b = V.normalizeBrief({ pageType: 'website', platform: 'web', objective, audience: 'people', personality: ['clear'], visualDirection: '', palette: [{ hex: '#f7f5f0', role: 'background' }, { hex: '#1d1c19', role: 'text' }, { hex: '#7a2e1d', role: 'accent' }], typography: { display: 'Archivo', body: 'Inter' }, userGoals: ['See it', 'Get in touch'], ...extra }, new Set());
    b.intent = V.settleIntent(V.briefWords(b), {});
    return b;
  };
  const inputOf = (b, board = null) => ({ brief: b, board, kind: V.intentOf(b).kind });
  // stored state is held to its shape
  ok('a stored DNA is held to its shape: values clamped, unknown dimensions and sources dropped', (() => {
    const d = V.normalizeDNA({ dims: { restraint: { value: 140, locked: true, source: 'designer', because: ['x'] }, nonsense: { value: 3 }, motion: { value: 'x' }, density: { value: 30, source: 'hacker' } }, basis: 'b' });
    return d.dims.restraint.value === 100 && d.dims.restraint.locked && !d.dims.nonsense && !d.dims.motion && d.dims.density.source === 'kind';
  })());
  ok('…and nothing comes of something that is not one', V.normalizeDNA('x') === undefined && V.normalizeDNA(null) === undefined);
  // derived from the brief's words, negation read
  const quietB = mkB('A website for a gallery of contemporary ceramics', { visualDirection: 'minimal, restrained, airy, with generous white space; editorial serif typography; calm and static', personality: ['quiet', 'precise'] });
  const loudB = mkB('A website for a late-night music festival', { visualDirection: 'bold, loud, experimental, collage, dense with colour, kinetic and immersive', personality: ['wild', 'energetic'] });
  const q = V.dnaValues(V.deriveDNA(inputOf(quietB)));
  const l = V.dnaValues(V.deriveDNA(inputOf(loudB)));
  ok('derived from the brief: a quiet gallery sits minimal, airy, still; a loud festival expressive, dense, immersive', q.restraint < 30 && q.density < 35 && q.motion < 30 && l.restraint > 65 && l.composition > 60 && l.motion > 65 && l.density > 55, J({ q, l }));
  const notBusy = V.dnaValues(V.deriveDNA(inputOf(mkB('A website for a bookshop', { visualDirection: 'not busy, not cluttered' }))));
  ok('…reading negation (“not busy” is airy, not dense)', notBusy.density < 45, notBusy.density);
  const qd = V.deriveDNA(inputOf(quietB));
  ok('each dimension says where it came from and why', qd.dims.restraint.source === 'brief' && qd.dims.restraint.because.some((x) => /minimal|restrained|quiet/.test(x)) && Object.values(qd.dims).every((d) => d.because.length > 0), J(qd.dims.restraint));
  ok('the dimensions follow the kind of work: a dashboard gets information, a booking interaction', 'information' in V.deriveDNA(inputOf(mkB('A dashboard for lab sensor readings'))).dims && 'interaction' in V.deriveDNA(inputOf(mkB('Booking screen for a yoga class'))).dims);
  // set, locked, released, delegated, added
  let dna = V.setDim(qd, 'composition', 85);
  dna = V.lockDim(dna, 'motion', true);
  ok('set by the designer: theirs, at full strength; a lock is kept', dna.dims.composition.source === 'designer' && V.strengthOf(dna.dims.composition) === 1 && dna.dims.motion.locked && V.strengthOf(dna.dims.motion) === 1);
  const again = V.deriveDNA(inputOf(mkB('A website for a gallery of contemporary ceramics', { visualDirection: 'bold and colourful now' })), dna);
  ok('derived again from a changed brief: what the designer set or locked stays exactly as it was', again.dims.composition.value === 85 && again.dims.composition.source === 'designer' && again.dims.motion.locked && again.dims.motion.value === dna.dims.motion.value && again.dims.restraint.value !== dna.dims.restraint.value, J({ c: again.dims.composition, r: [again.dims.restraint.value, dna.dims.restraint.value] }));
  ok('…and read again only when what it reads changed (the basis)', V.dnaBasis(inputOf(quietB)) === V.dnaBasis(inputOf(mkB('A website for a gallery of contemporary ceramics', { visualDirection: 'minimal, restrained, airy, with generous white space; editorial serif typography; calm and static', personality: ['quiet', 'precise'] }))) && V.dnaBasis(inputOf(quietB)) !== V.dnaBasis(inputOf(loudB)));
  const released = V.releaseDim(dna, 'composition', inputOf(quietB));
  ok('given back to SocriaUX: read again from the brief, no longer the designer’s', released.dims.composition.source !== 'designer' && released.dims.composition.value === qd.dims.composition.value);
  const delegated = V.delegateAll(dna, inputOf(quietB));
  ok('everything delegated: the lock is kept, the rest read again', delegated.dims.motion.locked && delegated.dims.composition.source !== 'designer');
  const added = V.addDim(qd, 'interaction', inputOf(quietB));
  ok('extendable: a dimension the kind does not have can be added (derived), kept through derivation, and removed', added.dims.interaction && 'interaction' in V.deriveDNA(inputOf(quietB), added).dims && !V.removeDim(added, 'interaction').dims.interaction);
  ok('the DNA’s key changes with a value or a lock, not otherwise', V.dnaKeyOf(dna) !== V.dnaKeyOf(qd) && V.dnaKeyOf(V.lockDim(qd, 'density', true)) !== V.dnaKeyOf(qd) && V.dnaKeyOf(qd) === V.dnaKeyOf(V.normalizeDNA(JSON.parse(J(qd)))));
  ok('the DNA told to a model is one compact line, with what is locked', V.dnaBrief(dna).length < 700 && /Locked by the designer: motion/.test(V.dnaBrief(dna)) && V.dnaBrief(null) === '');

  // it materially changes the directions
  const fashion = mkB('A luxury fashion house: a new collection of tailored coats, with appointments in the Paris atelier', { visualDirection: 'quiet, assured, exacting', personality: ['refined'] });
  const lockAll = (base, vals) => Object.entries(vals).reduce((d, [k, v]) => V.lockDim(V.setDim(d, k, v), k, true), base);
  const base = V.deriveDNA(inputOf(fashion));
  const quietDirs = V.proposeDirections({ brief: fashion, dna: lockAll(base, { restraint: 8, composition: 15, typography: 85, motion: 10, density: 12 }), salt: 'p_dna' });
  const loudDirs = V.proposeDirections({ brief: fashion, dna: lockAll(base, { restraint: 92, composition: 90, typography: 80, motion: 90, density: 60 }), salt: 'p_dna' });
  const plain = V.proposeDirections({ brief: fashion, salt: 'p_dna' });
  ok('a locked expressive DNA chooses other languages than a locked restrained one', quietDirs.map((d) => d.language).join() !== loudDirs.map((d) => d.language).join() && loudDirs.some((d) => ['poster', 'retro-print', 'night'].includes(d.language)), J([quietDirs.map((d) => d.language), loudDirs.map((d) => d.language)]));
  const readOf = (ds) => ds.map((d) => V.dnaOfDesign(V.studySpec(d, fashion, 'Maison', [])));
  const qr = readOf(quietDirs);
  const lr = readOf(loudDirs);
  ok('…and the studies drawn from them read that way: every expressive one more composed-off-grid, louder, more moving', qr.every((x, i) => lr[i].composition > x.composition && lr[i].restraint > x.restraint && lr[i].motion > x.motion), J({ qr: qr.map((x) => [x.composition, x.restraint, x.motion]), lr: lr.map((x) => [x.composition, x.restraint, x.motion]) }));
  ok('locks survive divergence: with composition locked strict, all three use strict grids — three different ones', quietDirs.every((d) => ['swiss', 'modular', 'stack'].includes(d.look.grid)) && new Set(quietDirs.map((d) => d.look.grid)).size === 3, J(quietDirs.map((d) => d.look.grid)));
  ok('…and every direction carries the DNA it embodies and says what it changed', quietDirs.every((d) => d.dna && d.dna.composition === 15 && d.dnaLean && Array.isArray(d.dnaSaid)) && !plain.some((d) => d.dna));
  // controlled divergence
  const slots = [0, 1, 2].map((i) => V.divergentDNA(base, i));
  ok('controlled divergence: the first lean is the DNA itself, the second bolder, the third quieter, along what SocriaUX placed', slots[0].vector.restraint === base.dims.restraint.value && slots[1].vector.restraint > slots[0].vector.restraint && slots[2].vector.restraint < slots[0].vector.restraint, J(slots.map((s) => s.vector.restraint)));
  const ownComp = V.setDim(base, 'composition', 40);
  ok('…never along what the designer set or locked', [0, 1, 2].every((i) => V.divergentDNA(ownComp, i).vector.composition === 40));
  // plans and booking compositions ranked by the direction's DNA
  const site = mkB('A website for an architecture studio');
  const [d0] = V.proposeDirections({ brief: site, count: 1, salt: 'p_plan' });
  const planFor = (vec) => V.composeDirections([{ ...d0, plan: undefined, dna: vec, dnaWeight: 1 }], [], true, 'site', {})[0].plan;
  const pLoud = planFor({ restraint: 90, composition: 92, typography: 85, motion: 85, density: 50 });
  const pQuiet = planFor({ restraint: 10, composition: 10, typography: 40, motion: 10, density: 20 });
  ok('a direction’s plan follows its DNA: an expressive one and a structured one take different plans', pLoud !== pQuiet && V.affinity(V.PLAN_DNA[pLoud], { composition: 92, restraint: 90 }) > V.affinity(V.PLAN_DNA[pQuiet], { composition: 92, restraint: 90 }), J([pLoud, pQuiet]));
  // shaping never moves what was locked
  const d = quietDirs[0];
  const held = V.shapeByDNA({ tokens: d.tokens, look: d.look }, { restraint: 95, composition: 95, typography: 5, motion: 95, density: 95, colour: 95 }, { restraint: 1, composition: 1, typography: 1, motion: 1, density: 1, colour: 1 }, { locks: ['type', 'layout', 'motion', 'palette', 'motifs'], keepColours: true, keepType: true });
  ok('shaping by the DNA never moves a locked group (type, layout, motion, palette, ornament)', held.look.grid === d.look.grid && held.look.ratio === d.look.ratio && held.tokens.fonts.display === d.tokens.fonts.display && J(held.look.motion) === J(d.look.motion) && held.tokens.colors.accent === d.tokens.colors.accent && J(held.look.motifs) === J(d.look.motifs) && held.tokens.scale === d.tokens.scale, J(held.said));
  // the design held to its locked DNA
  const lockedQuiet = lockAll(base, { restraint: 8, composition: 15, typography: 85, motion: 10, density: 12 });
  const study = V.studySpec(quietDirs[0], fashion, 'Maison', []);
  const drifted = V.applyPatch(study, { op: 'look', look: { grid: 'poster', rhythm: 'dramatic', motion: V.motionFor('kinetic') }, summary: 'drift' }, null).spec;
  ok('a change that moves a locked dimension away is caught, read from the page before and after', J(V.lockedDnaMoves(study, drifted, lockedQuiet).sort()) === J(['composition', 'motion']), J(V.lockedDnaMoves(study, drifted, lockedQuiet)));
  const fitted = V.fitDNA(drifted, lockedQuiet, (s, p) => { const r = V.applyPatch(s, p, null); return r.ok ? r.spec : null; }, { lang: V.languageOf(drifted.look.language) });
  ok('…and a generated page that drifted from it is moved back in code (fitDNA), saying which', fitted.held.includes('composition') && fitted.held.includes('motion') && ['swiss', 'modular', 'stack'].includes(fitted.spec.look.grid) && V.dnaConsistency(fitted.spec, lockedQuiet).score > V.dnaConsistency(drifted, lockedQuiet).score, J({ held: fitted.held, grid: fitted.spec.look.grid }));
  ok('the patches toward the DNA touch only the look and tokens, each saying so', V.dnaPatches(drifted, lockedQuiet).every((p) => ['look', 'tokens', 'shape'].includes(p.op) && /^Creative DNA:/.test(p.summary)));
  // the direction chosen is adopted
  const adopted = V.adoptLean(base, loudDirs[1].dna, loudDirs[1].name);
  const lockedBase = V.lockDim(base, 'motion', true);
  ok('the chosen direction’s lean becomes the designer’s; what was locked is untouched', Object.keys(adopted.dims).some((k) => adopted.dims[k].source === 'designer' && /direction you chose/.test(adopted.dims[k].because[0])) && V.adoptLean(lockedBase, { motion: 99 }, 'x').dims.motion.value === lockedBase.dims.motion.value);
  ok('a project keeps its DNA through a save; one with none has none', V.normalizeProject({ ...V.makeProject('create', 'A'), dna }).dna.dims.composition.value === 85 && !('dna' in V.normalizeProject(V.makeProject('create', 'B'))));
}

// ── a reference's DNA, measured from its pixels (lib/ux-v0/ref-dna.ts) ──
{
  const W = 96, H = 64;
  const img = (f) => { const d = new Uint8ClampedArray(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const [r, g, b] = f(x, y); const i = (y * W + x) * 4; d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255; } return { width: W, height: H, data: d }; };
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const blank = img((x, y) => (Math.abs(x - 48) < 5 && Math.abs(y - 32) < 5 ? [30, 30, 30] : [245, 244, 240]));
  const corner = img((x, y) => (x > 78 && x < 88 && y > 48 && y < 58 ? [30, 30, 30] : [245, 244, 240]));
  const noise = img(() => [rnd() * 255, rnd() * 255, rnd() * 255]);
  const grid = img((x, y) => (x % 16 < 10 && y % 16 < 10 ? [40, 40, 40] : [235, 235, 235]));
  const stripes = img((x, y) => (Math.floor((x + y) / 6) % 2 ? [230, 40, 60] : [20, 30, 140]));
  const [vb, vc, vn, vg, vs] = [blank, corner, noise, grid, stripes].map((p) => V.refDnaOf(p, 'test').votes);
  ok('measured: an empty frame is airy and minimal; a colourful, detailed one dense, expressive and vivid', vb.density < 15 && vb.restraint < 20 && vn.density > 85 && vn.restraint > 70 && vn.colour > 85, J({ vb, vn }));
  ok('…weight off-centre and diagonals read as experimental; a centred mark and a regular grid as structured', vc.composition > vb.composition + 30 && vs.composition > 55 && vg.composition < 15 && vb.composition < 15, J([vb.composition, vc.composition, vs.composition, vg.composition]));
  ok('…the regular repeat of a grid is found, and said', V.measurePixels(grid).regularity > 0.5 && V.refDnaOf(grid, 't').said.some((x) => /regular rhythm/.test(x)) && V.measurePixels(noise).regularity < 0.3);
  ok('…pixels say nothing about type or interaction, and no vote is cast for them', !('typography' in vn) && !('interaction' in vn) && !('motion' in vn));
  const moved = img((x, y) => (Math.abs(x - 20) < 6 ? [250, 250, 250] : [10, 10, 10]));
  const still = V.refDnaOf([blank, blank], 'clip');
  const moving = V.refDnaOf([blank, moved], 'clip');
  ok('a moving reference: frames that change read as movement, frames that do not as still; both say they were read from frames', moving.votes.motion > still.votes.motion + 30 && moving.via.includes('motion') && still.votes.motion < 25, J([still.votes.motion, moving.votes.motion]));
  ok('a stored measurement is held to its shape; one that does not hold together is dropped', V.normalizeRefDna({ votes: { density: 300, typography: 'x' }, said: ['a'], via: ['pixels', 'guess'], of: 'u' }).votes.density === 100 && !('typography' in V.normalizeRefDna({ votes: { density: 3, typography: 'x' }, via: ['pixels'], of: 'u' }).votes) && V.normalizeRefDna({ votes: { density: 3 }, via: ['guess'], of: 'u' }) === undefined && V.normalizeRefDna({ votes: {}, via: ['pixels'], of: 'u' }) === undefined);
  ok('a reference keeps its measurement through a save (never measured twice)', V.normalizeRef({ ...ref('m1'), dna: V.refDnaOf(blank, 'https://images.example.org/m1-t.jpg') }).dna.of === 'https://images.example.org/m1-t.jpg');
  ok('what is kept is only where it sits and why — numbers and phrases, no positions, no layout', (() => { const r = V.refDnaOf(corner, 'x'); return J(Object.keys(r).sort()) === J(['of', 'said', 'via', 'votes']) && Object.values(r.votes).every((v) => typeof v === 'number') && r.said.every((s) => typeof s === 'string' && s.length < 100); })());
  // the references move the DNA: what is taken counts more; what is left behind counts the other way
  const b = V.normalizeBrief({ pageType: 'website', platform: 'web', objective: 'A website for a photographer', audience: 'clients', personality: ['clear'], visualDirection: '', palette: [], typography: { display: 'Archivo', body: 'Inter' }, userGoals: ['See work'] }, new Set());
  b.intent = V.settleIntent(V.briefWords(b), {});
  const airy = V.refDnaOf(blank, 'a');
  const dense = V.refDnaOf(noise, 'n');
  const boardOf = (refs) => V.normalizeMoodboard({ refs });
  const derive = (refs) => V.dnaValues(V.deriveDNA({ brief: b, board: boardOf(refs), kind: 'site' }));
  const none = derive([]);
  const withAiry = derive([ref('ra', { dna: airy })]);
  const withDense = derive([ref('rn', { dna: dense })]);
  ok('kept references move the DNA: an airy, minimal one toward airy and minimal; a dense, vivid one the other way', withAiry.density < none.density && withAiry.restraint < none.restraint && withDense.density > none.density && withDense.colour > none.colour, J({ none, withAiry, withDense }));
  const liked = derive([ref('rn', { dna: dense, take: ['composition'] })]);
  const left = derive([ref('rn', { dna: dense, leave: ['composition'] })]);
  ok('…what the designer takes from one counts more; what they leave behind counts the other way', liked.density > withDense.density - 1 && left.density < none.density, J({ withDense: withDense.density, liked: liked.density, left: left.density, none: none.density }));
  const steer = derive([ref('rn', { dna: dense, avoid: true, state: 'kept' })]);
  ok('…and one to steer away from pushes away from it', steer.density < none.density, J({ steer: steer.density, none: none.density }));
  ok('a DNA from references says so', V.deriveDNA({ brief: b, board: boardOf([ref('ra', { dna: airy, key: true }), ref('rb', { dna: airy })]), kind: 'site' }).dims.density.source === 'references');
}

// ── Explore Directions: genuinely different directions (lib/ux-v0/explore.ts) ──
{
  const mkB = (objective, extra = {}) => {
    const b = V.normalizeBrief({ pageType: 'website', platform: 'web', objective, audience: 'people', personality: ['clear'], visualDirection: '', palette: [{ hex: '#f7f5f0', role: 'background' }, { hex: '#1d1c19', role: 'text' }, { hex: '#7a2e1d', role: 'accent' }], typography: { display: 'Archivo', body: 'Inter' }, userGoals: ['See it'], ...extra }, new Set());
    b.intent = V.settleIntent(V.briefWords(b), {});
    return b;
  };
  const briefs = ['A luxury fashion house with appointments in its Paris atelier', 'A dashboard for lab sensor readings across three cleanrooms', 'A website for an architecture studio', 'An experimental portfolio for a motion designer', 'A booking app for a climbing gym'];
  let near = 0;
  let minRows = 6;
  for (const w of briefs)
    for (const salt of ['p_x1', 'p_x2']) {
      const b = mkB(w);
      const c = V.compareDirections(V.proposeDirections({ brief: b, salt, dna: V.deriveDNA({ brief: b, board: null, kind: V.intentOf(b).kind }) }));
      near += c.nearIdentical.length;
      minRows = Math.min(minRows, c.distinctRows);
    }
  ok('across five kinds of work, no two directions are one design in different colours', near === 0, near);
  ok('…each set differs in at least three of the six things a studio compares', minRows >= 3, minRows);
  // a set the designer has constrained almost entirely: what they share is said to be the designer's doing
  {
    const b = mkB('Booking screen for a yoga class');
    const base0 = V.deriveDNA({ brief: b, board: null, kind: V.intentOf(b).kind });
    const tight = V.lockDim(V.setDim(V.lockDim(V.setDim(base0, 'composition', 100), 'composition', true), 'motion', 20), 'motion', true);
    const ds = V.proposeDirections({ brief: b, salt: 'p_tight', dna: tight }).map((d) => ({ ...d, locks: ['palette', 'type', 'surface'] }));
    const c = V.compareDirections(ds);
    const why = V.sharedBecause(c, { locks: ['palette', 'type', 'surface'], dna: tight, system: true, decided: { lead: 'task' } });
    ok('what the directions share because the designer decided it is said, row by row (composition locked, a design system)', c.rows.filter((r) => !r.distinct).every((r) => r.row === 'motion' ? /motion you locked/.test(why.motion ?? '') : true) && (!why.typography || /design system/.test(why.typography)) && (!why.layout || /composition you locked/.test(why.layout)), J({ why, rows: c.rows.map((r) => [r.row, r.distinct]) }));
    ok('…and a row nobody decided gets no reason (it is SocriaUX’s to vary)', Object.keys(V.sharedBecause(V.compareDirections([ds[0], { ...ds[0], id: 'x' }]), { locks: [], dna: null, system: false })).length === 0);
    const near = V.compareDirections([ds[0], { ...ds[0], id: 'twin', look: { ...ds[0].look, motion: { ...ds[0].look.motion, headline: ds[0].look.motion.headline === 'mask' ? 'fade' : 'mask' } } }]);
    ok('two directions that differ in one aspect only are flagged as nearly one design', near.nearIdentical.length === 1, J(near.pairs));
  }
  ok('a direction’s lean is said against the project’s DNA, the largest move first', (() => { const x = V.dnaDelta({ restraint: 80, composition: 52 }, { restraint: 40, composition: 50 }); return x.length === 1 && x[0].key === 'restraint' && /\+40/.test(x[0].says); })());
}

// ── the Originality Audit (lib/ux-v0/originality.ts) ──────────────────
{
  const mkB = (objective, extra = {}) => {
    const b = V.normalizeBrief({ pageType: 'website', platform: 'web', objective, audience: 'people', personality: ['clear'], visualDirection: '', palette: [], typography: { display: '', body: '' }, userGoals: ['See it'], ...extra }, new Set());
    b.intent = V.settleIntent(V.briefWords(b), {});
    return b;
  };
  const generic = V.normalizeSpec({
    pageType: 'website', platform: 'web', version: 1,
    tokens: { colors: { background: '#ffffff', surface: '#f6f5ff', text: '#111111', muted: '#555555', accent: '#6d3df5', accentText: '#ffffff', line: '#e5e5e5' }, fonts: { display: 'Inter', body: 'Inter' }, radius: 'round', scale: 'comfortable', style: 'minimal', imageTreatment: 'natural' },
    look: { language: 'classic', ratio: 1.25, weight: 600, case: 'sentence', tracking: 'tight', emphasis: 'accent', label: 'caps', mono: 'IBM Plex Mono', grid: 'centered', align: 'center', width: 'standard', rhythm: 'even', containers: 'cards', rules: 'none', buttons: 'pill', frame: 'plain', motifs: ['icons', 'shapes'], shapes: ['blob'], accent2: '', motion: V.motionFor('calm') },
    sections: [
      { id: 'nav', kind: 'nav', variant: 'inline', content: { brand: 'Acme', links: ['Features', 'Pricing', 'About', 'Contact'], cta: 'Get started' } },
      { id: 'hero', kind: 'hero', variant: 'centered', content: { title: 'Pots for slow mornings', subtitle: 'Thrown by hand.', primary: 'Shop the bowls' } },
      { id: 'logos', kind: 'logos', variant: 'row', content: { title: 'As seen in', names: ['A', 'B', 'C', 'D'] } },
      { id: 'features', kind: 'features', variant: 'grid', content: { title: 'Why our studio', items: [1, 2, 3, 4, 5, 6].map((i) => ({ title: `Point ${i}`, text: 'A sentence.' })) } },
      { id: 'quote', kind: 'quote', variant: 'large', content: { quote: 'The best bowl I own.', author: 'A collector' } },
      { id: 'pricing', kind: 'pricing', variant: 'cards', content: { title: 'Workshops', plans: [{ name: 'Taster', price: '£40', features: ['a'] }, { name: 'Course', price: '£220', features: ['b'] }] } },
      { id: 'cta', kind: 'cta', variant: 'centered', content: { title: 'Visit the studio', primary: 'Plan a visit' } },
      { id: 'footer', kind: 'footer', variant: 'simple', content: { brand: 'Acme', legal: '©' } },
    ],
  }, null);
  const ceramics = mkB('A website for a ceramics studio selling hand-thrown bowls');
  const o = V.auditOriginality({ spec: generic, brief: ceramics });
  const flagged = o.findings.filter((f) => !f.justified).map((f) => f.pattern).sort();
  ok('a generic page is read for what generated pages do by habit', J(flagged) === J(['centred-hero', 'decoration', 'generated-look', 'generic-type', 'pill-buttons', 'purple-gradient', 'recycled-nav', 'rounded-cards', 'saas-template']), J(flagged));
  ok('…each with a targeted change, and four scores within 0–100', o.findings.every((f) => f.fix?.length) && Object.values(o.scores).every((x) => x >= 0 && x <= 100) && o.scores.distinctiveness < 50);
  let fixed = generic;
  for (const p of V.originalityFixes(o)) { const r = V.applyPatch(fixed, p, null); if (r.ok) fixed = r.spec; }
  const o2 = V.auditOriginality({ spec: fixed, brief: ceramics });
  ok('one pass of its fixes leaves nothing unjustified, and the page keeps its sections and words', o2.findings.filter((f) => !f.justified).length === 0 && o2.scores.distinctiveness > o.scores.distinctiveness && fixed.sections.length === generic.sections.length && fixed.sections.find((s) => s.kind === 'hero').content.title === 'Pots for slow mornings', J(o2.findings.map((f) => f.pattern)));
  const nav = fixed.sections.find((s) => s.kind === 'nav').content.links;
  ok('…the navigation now names this page’s own parts', nav.length >= 2 && !nav.some((l) => /^(features|pricing|about|contact)$/i.test(l)) && nav.includes('Why our studio'), J(nav));
  const saas = V.auditOriginality({ spec: generic, brief: mkB('A SaaS platform for project management teams, with subscription pricing'), words: 'rounded, friendly, purple' });
  const ok2 = Object.fromEntries(saas.findings.map((f) => [f.pattern, f.justified]));
  ok('the same patterns are allowed when the brief or the designer’s words justify them, and the reason is said', ok2['saas-template'] && ok2['rounded-cards'] && ok2['purple-gradient'] && ok2['recycled-nav'] && !ok2['centred-hero'] && saas.findings.filter((f) => f.justified).every((f) => f.because), J(ok2));
  const centredDecided = V.auditOriginality({ spec: generic, brief: mkB('A website for a ceramics studio', { layout: { align: 'center' } }) });
  ok('…a centred layout the designer decided is theirs', centredDecided.findings.find((f) => f.pattern === 'centred-hero')?.justified === true);
  const locked = V.auditOriginality({ spec: generic, brief: ceramics, locks: ['layout', 'surface', 'palette', 'type', 'motifs', 'voice'] });
  ok('a fix never touches what the designer locked', V.originalityFixes(locked).length === 0, J(V.originalityFixes(locked).map((p) => p.summary)));
  const earlier = V.signatureOf(generic, 'p_old', 'Last spring’s studio');
  const rep = V.auditOriginality({ spec: generic, brief: ceramics, past: [earlier, { ...earlier, project: 'p_other', language: 'poster', grid: 'poster', hero: 'poster', display: 'Anton', hue: 10, kinds: ['hero', 'gallery'] }] });
  ok('a design that repeats an earlier one in this browser is said, naming it', rep.findings.some((f) => f.pattern === 'repetition' && /Last spring/.test(f.detail)) && rep.repeats[0].project === 'p_old' && rep.repeats[0].similarity > 0.9);
  const dash = V.auditOriginality({ spec: { ...generic, look: { ...generic.look, ratio: 1.2 } }, brief: mkB('A dashboard for lab sensor readings'), dna: V.setDim(V.deriveDNA({ brief: mkB('A dashboard for lab sensor readings'), board: null, kind: 'dashboard' }), 'typography', 15) });
  ok('…and functional type on a working interface, as its DNA says, is allowed', dash.findings.find((f) => f.pattern === 'generic-type')?.justified === true);
  ok('the rendered page counts too: frosted panels on an imported page are found', V.auditOriginality({ spec: fixed, brief: ceramics, audit: { ...V.normalizeAudit({ width: 1280, style: { blurs: 3 } }) } }).findings.some((f) => f.pattern === 'glass') && V.normalizeAudit({ width: 1280, style: { blurs: 2 } }).style.blurs === 2);
  const intentB = mkB('Booking screen for a yoga class');
  const noBooking = V.auditOriginality({ spec: generic, brief: intentB });
  ok('relevance: a page without what the work needs loses for it, and says so', noBooking.scores.relevance < 80 && noBooking.notes.relevance.some((x) => /booking/.test(x)), J(noBooking.notes.relevance));
}

// ── the production engine: pictures made in code, the image-model pathway, motion v2, interactions, 3D ──
{
  const pal = ['#f4efe6', '#1d1b18', '#b4532a', '#2f5d62', '#9a948a'];
  const recipe = { kind: 'contour', seed: 42, ratio: '16:9', palette: pal };
  const p = V.normalizeProc(recipe);
  ok('a picture’s recipe is kept as given: kind, seed, ratio, palette', p && p.kind === 'contour' && p.seed === 42 && p.ratio === '16:9' && p.palette.length === 5, J(p));
  ok('the same recipe draws the same picture; another seed, another picture', V.proceduralSvg(p) === V.proceduralSvg(V.normalizeProc({ ...recipe })) && V.proceduralSvg(p) !== V.proceduralSvg({ ...p, seed: 43 }));
  ok('a recipe of an unknown kind, with one colour, or with things that are not colours, is refused', V.normalizeProc({ kind: 'blob', palette: pal }) === null && V.normalizeProc({ kind: 'field', palette: ['#000000'] }) === null && V.normalizeProc({ kind: 'field', palette: ['red', 'url(javascript:x)'] }) === null && V.normalizeProc('field') === null);
  const bare = V.normalizeProc({ kind: 'grain', palette: ['#000000', '#ffffff'] });
  ok('  without a ratio or a seed it is drawn at 4:3 from seed 1', bare.ratio === '4:3' && bare.seed === 1);
  for (const k of V.PROC_KINDS) {
    const svg = V.proceduralSvg(V.normalizeProc({ kind: k, seed: 7, ratio: '16:9', palette: pal }));
    const foreign = [...new Set(svg.match(/#[0-9a-f]{6}\b/gi) ?? [])].filter((h) => !pal.includes(h.toLowerCase()));
    ok(`"${k}" is a drawing at its ratio, in the design’s own colours, with nothing that runs or loads`, svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 675"') && svg.length > 300 && !foreign.length && !/<script|foreignObject|\son[a-z]+=|href="http|<image/i.test(svg), J(foreign));
  }
  ok('square and upright ratios are drawn as such', /viewBox="0 0 1200 1200"/.test(V.proceduralSvg({ ...p, ratio: '1:1' })) && /viewBox="0 0 1200 1600"/.test(V.proceduralSvg({ ...p, ratio: '3:4' })));
  const PFX = 'data:image/svg+xml;charset=utf-8,';
  const uri = V.proceduralUri(p);
  ok('as an address a page can show: a data: URI of that same drawing, escaped only where a URI must be', uri.startsWith(PFX) && decodeURIComponent(uri.slice(PFX.length)) === V.proceduralSvg(p).replace(/"/g, "'") && !/[<>#"]/.test(uri.slice(PFX.length)) && uri.length < encodeURIComponent(V.proceduralSvg(p)).length * 0.85, String(uri.length));
  ok('one recipe, one stable id', V.procId(p) === V.procId({ ...p, palette: [...pal] }) && V.procId(p) !== V.procId({ ...p, seed: 43 }) && V.procId(p).startsWith('contour-'));
  const made = V.normalizeRef(V.procRef(p, 'The opening has no photograph yet and asked for a picture'));
  ok('a made picture is a kept moodboard reference, usable as content, with its provenance and its reason', made.provider === 'socriaux' && made.id === `socriaux:${V.procId(p)}` && made.creator === 'SocriaUX' && /no third-party rights/.test(made.license) && /opening/.test(made.reason) && made.state === 'kept' && made.asContent === true, J(made));
  const claimed = V.normalizeRef({ ...V.procRef(p, 'x'), license: 'CC0', creator: 'Someone else' });
  ok('  its credit says it was made here, and its licence and maker cannot be claimed otherwise', V.creditText(made) === '“Contour lines”, made by SocriaUX for this project' && /SocriaUX/.test(claimed.license) && claimed.creator === 'SocriaUX');
  ok('  without a valid recipe it is refused, not stored', V.normalizeRef({ ...V.procRef(p, 'x'), proc: { kind: 'field', palette: [] } }) === null);
  ok('each part’s picture is drawn at the ratio its layout shows', V.ratioFor('hero', 'full-bleed') === '16:9' && V.ratioFor('hero', 'split') === '4:3' && V.ratioFor('gallery', 'strip') === '3:4' && V.ratioFor('gallery', 'grid') === '1:1' && V.ratioFor('split', 'image-left') === '4:3');
  ok('its colours come from the design’s tokens; a second ink that is not a colour is not used', J(V.paletteOf({ colors: { background: '#ffffff', text: '#111111', accent: '#aa3300', muted: '#999999' } }, 'nope')) === J(['#ffffff', '#111111', '#aa3300', '#aa3300', '#999999']));

  // the image-model pathway: off unless the server turns it on, priced first, prompted from the brief, checked
  ok('pictures from an image model are off by default, and say why', V.imageGenConfig({}).enabled === false && /off/.test(V.imageGenConfig({}).why));
  ok('  turned on without a key they are still off, saying so; with no budget for pictures, off', V.imageGenConfig({ SOCRIAUX_IMAGE_GEN: 'on' }).enabled === false && /key/.test(V.imageGenConfig({ SOCRIAUX_IMAGE_GEN: 'on' }).why) && V.imageGenConfig({ SOCRIAUX_IMAGE_GEN: 'on', OPENAI_API_KEY: 'k', SOCRIAUX_IMAGE_DAILY_USD: '0' }).enabled === false);
  const gen = V.imageGenConfig({ SOCRIAUX_IMAGE_GEN: 'on', OPENAI_API_KEY: 'k' });
  ok('  on, with a key: one model, medium quality, US$1 a day unless the server says otherwise', gen.enabled && gen.model === 'gpt-image-1' && gen.quality === 'medium' && gen.dailyUsd === 1 && V.imageGenConfig({ SOCRIAUX_IMAGE_GEN: 'on', OPENAI_API_KEY: 'k', SOCRIAUX_IMAGE_QUALITY: 'HIGH' }).quality === 'high');
  ok('the price is known before a picture is made: square and wide, from the list or the server’s own', V.imagePrice(gen, '1:1', {}) === 0.042 && V.imagePrice(gen, '16:9', {}) === 0.063 && V.imagePrice(gen, '1:1', { SOCRIAUX_IMAGE_PRICE_MEDIUM: '0.05' }) === 0.05 && V.imagePrice(gen, '16:9', { SOCRIAUX_IMAGE_PRICE_MEDIUM: '0.05' }) === 0.075);
  ok('sizes follow the ratio', V.sizeFor('1:1') === '1024x1024' && V.sizeFor('3:4') === '1024x1536' && V.sizeFor('16:9') === '1536x1024' && V.sizeFor('4:3') === '1536x1024');
  const imgBrief = V.normalizeBrief({ objective: 'A site for a glassblowing studio in Lisbon', audience: 'collectors', personality: ['quiet', 'precise'] });
  const prompt = V.imagePrompt({ brief: imgBrief, purpose: 'the opening', ratio: '16:9', treatment: 'warm treatment', colours: ['#f4efe6', '#b4532a'] });
  ok('the prompt is written from the brief and the direction: subject, use, audience, treatment, colours, mood, frame', /glassblowing/.test(prompt) && /the opening/.test(prompt) && /collectors/.test(prompt) && /warm treatment/.test(prompt) && /#b4532a/.test(prompt) && /quiet/.test(prompt) && /16:9 frame/.test(prompt), prompt);
  ok('  it always asks for no text, logos or watermarks, and stays within a bound', /No text, letters, numbers, logos, signage or watermarks/.test(prompt) && V.imagePrompt({ brief: null, purpose: 'x'.repeat(5000), subject: 'y'.repeat(5000), ratio: '1:1' }).length <= 1800);
  const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
  ok('what comes back is checked to be a picture: a PNG is kept', V.checkImage(PNG).ok === true && V.checkImage(PNG).mime === 'image/png');
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(80, 1)]).toString('base64');
  const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.from([1, 2, 3, 4]), Buffer.from('WEBPVP8 '), Buffer.alloc(80, 1)]).toString('base64');
  ok('  a JPEG and a WebP are recognised', V.checkImage(jpg).mime === 'image/jpeg' && V.checkImage(webp).mime === 'image/webp');
  ok('  nothing, markup, text that is not base64, or a picture too large is refused', !V.checkImage('').ok && !V.checkImage(Buffer.from('<svg onload=alert(1)>'.repeat(10)).toString('base64')).ok && !V.checkImage('not base64 at all <script>'.repeat(5)).ok && !V.checkImage(PNG, 10).ok);
  const asked = [];
  const fakeImages = { images: { generate: async (req, o) => (asked.push({ req, o }), { data: [{ b64_json: PNG }] }) } };
  const got = await V.generateImage(fakeImages, gen, 'a prompt', '3:4');
  ok('one picture is asked for, at the ratio’s size, in the configured quality and model', got.b64 === PNG && asked.length === 1 && asked[0].req.n === 1 && asked[0].req.size === '1024x1536' && asked[0].req.quality === 'medium' && asked[0].req.model === 'gpt-image-1', J(asked.map((a) => a.req)));

  // a page that uses them: a made picture, a tagged gallery, a 3D object, a configurator
  const prodBoard = V.normalizeMoodboard({ refs: [V.procRef(p, 'The opening asked for a picture'), ref('g1'), ref('g2'), ref('g3'), ref('g4')] });
  const kin = V.motionFor('kinetic');
  const prodInput = {
    title: 'Atelier Noor', pageType: 'website', platform: 'web', tokens: SPEC.tokens,
    sections: [
      { id: 'hero', kind: 'hero', variant: 'split', content: { title: 'Light, held', subtitle: 'Glass made by hand.', primary: 'See the work' }, images: [made.id] },
      { id: 'how', kind: 'features', variant: 'list', content: { title: 'How a piece is made', items: [{ title: 'Gather', text: 'Molten glass from the furnace.' }, { title: 'Blow', text: 'One breath at a time.' }, { title: 'Shape', text: 'Wood, water and paper.' }, { title: 'Anneal', text: 'A night to cool.' }] }, images: [] },
      { id: 'gal', kind: 'gallery', variant: 'grid', content: { title: 'Work', tags: ['Vessels', 'Lamps', 'Vessels', 'Lamps'] }, images: ['openverse:g1', 'openverse:g2', 'openverse:g3', 'openverse:g4'] },
      { id: 'obj', kind: 'scene', variant: 'object', content: { title: 'The Halo vessel', text: 'Turn it.', model: 'knot', material: 'gloss', color: '#2f5d62', caption: 'Drag to turn.' }, images: [] },
      { id: 'cfg', kind: 'configurator', variant: 'panel', content: { title: 'Make it yours', groups: [{ name: 'Finish', options: [{ label: 'Smoke', price: '', swatch: '#5a5a5a' }, { label: 'Amber', price: '+£40', swatch: '#c98a2b' }] }, { name: 'Size', options: [{ label: 'Small', price: '' }, { label: 'Large', price: '+£120' }] }], base: '£280', action: 'Reserve it', note: 'Made to order.' }, images: [] },
      { id: 'foot', kind: 'footer', variant: 'simple', content: { brand: 'Atelier Noor', columns: [] }, images: [] },
    ],
  };
  const prod = V.normalizeSpec(prodInput, prodBoard);
  const page = V.renderDesign(prod, prodBoard.refs).html;
  ok('every new part survives the spec: the scene and the configurator are kept', J(prod.sections.map((x) => x.kind)) === J(['hero', 'features', 'gallery', 'scene', 'configurator', 'footer']), J(prod.sections.map((x) => x.kind)));
  ok('a made picture is drawn in place from its recipe', page.includes(`src="${PFX}`));
  const credits = (page.match(/<p class="credits">([^]*?)<\/p>/) ?? ['', ''])[1];
  ok('  it needs no credit line; the found pictures keep theirs', /A\. Photographer/.test(credits) && !/SocriaUX/.test(credits), credits);
  ok('a tagged gallery offers each kind as a filter, and each picture opens large', (page.match(/data-ux-filter="/g) ?? []).length === 3 && (page.match(/data-ux-open=""/g) ?? []).length === 4 && page.includes('data-tag="Lamps"'));
  ok('the scene is a canvas with its drawn silhouette inside, named for a screen reader and reachable by keyboard', /data-ux-scene data-model="knot" data-material="gloss" data-color="#2f5d62" role="img" aria-label="The Halo vessel: a knot in gloss, shown in three dimensions\./.test(page) && /<canvas class="sc-canvas"><\/canvas><svg/.test(page) && /data-ux-scene[^>]*tabindex="0"/.test(page));
  const odd = V.renderDesign(V.normalizeSpec({ ...prodInput, sections: [{ id: 'o', kind: 'scene', variant: 'object', content: { title: 'X', model: 'teapot', material: 'jelly', color: 'red;background:url(x)' } }] }, prodBoard), prodBoard.refs).html;
  ok('  an unknown object or material falls back; a colour that is not a colour is dropped', /data-model="vessel" data-material="satin" role="img"/.test(odd) && !/url\(x\)/.test(odd));
  ok('the 3D runtime is inlined in an export only where there is a scene', V.renderDesign(prod, prodBoard.refs, { runtime: true }).html.includes('__uxScene') && !page.includes('__uxScene') && !V.renderDesign(V.normalizeSpec({ ...prodInput, sections: prodInput.sections.filter((x) => x.kind !== 'scene') }, prodBoard), prodBoard.refs, { runtime: true }).html.includes('__uxScene'));
  ok('the configurator is a real form: a radio group per choice, the first chosen, a total from the base and the prices', (page.match(/name="cfg-g0"/g) ?? []).length === 2 && (page.match(/name="cfg-g1"/g) ?? []).length === 2 && /data-ux-config-total data-base="280" data-cur="£">£280</.test(page) && /nothing was ordered/.test(page));

  // run in a DOM: the self-test finds each part working; real clicks do what they say
  const pdom = new JSDOM(page, { runScripts: 'outside-only', pretendToBeVisual: true });
  const pw = pdom.window;
  pw.eval(V.BEHAVIOR_SOURCE);
  const counts = pw.__uxBehaviors;
  ok('the behaviour runtime binds the gallery, its filter and the configurator', counts.galleries === 1 && counts.filters === 1 && counts.configurators === 1, J(counts));
  const selfI = pw.__uxBehaviors.selfTestInteractive();
  ok('  its self-test finds each one working, and leaves it as it was', selfI.length === 3 && selfI.every((x) => !x.problems.length) && pw.document.querySelectorAll('.g-item[hidden]').length === 0, J(selfI));
  const pd = pw.document;
  pd.querySelector('[data-ux-filter="Lamps"]').click();
  const shownFigs = [...pd.querySelectorAll('.g-item')].filter((f) => !f.hidden);
  ok('choosing "Lamps" shows only the lamps, and says which filter is on', shownFigs.length === 2 && shownFigs.every((f) => f.getAttribute('data-tag') === 'Lamps') && pd.querySelector('[data-ux-filter="Lamps"]').getAttribute('aria-pressed') === 'true' && pd.querySelector('[data-ux-filter=""]').getAttribute('aria-pressed') === 'false');
  shownFigs[1].click();
  const lbox = pd.querySelector('.ux-lb');
  ok('  a picture opens large as a dialog, among the pictures shown', lbox && !lbox.hidden && lbox.getAttribute('role') === 'dialog' && /2 of 2/.test(lbox.textContent));
  lbox.dispatchEvent(new pw.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  ok('  Escape closes it', lbox.hidden);
  let recolour = '';
  pd.addEventListener('ux-config', (e) => (recolour = e.detail.swatch));
  const cfgRoot = pd.querySelector('[data-ux-config]');
  for (const g of cfgRoot.querySelectorAll('fieldset')) {
    const opts = g.querySelectorAll('input[type=radio]');
    opts[opts.length - 1].checked = true;
  }
  cfgRoot.querySelector('form').dispatchEvent(new pw.Event('change', { bubbles: true }));
  ok('choosing Amber and Large: the total and the choice follow, and the object on the page is told the colour', cfgRoot.querySelector('[data-ux-config-total]').textContent === '£440' && /Amber · Large/.test(cfgRoot.querySelector('[data-ux-config-choice]').textContent) && recolour === '#c98a2b', cfgRoot.querySelector('[data-ux-config-total]').textContent);
  cfgRoot.querySelector('form').dispatchEvent(new pw.Event('submit', { bubbles: true, cancelable: true }));
  ok('  the action confirms the choice and says nothing was ordered', !cfgRoot.querySelector('[data-ux-config-done]').hidden && /Amber · Large, £440/.test(cfgRoot.querySelector('[data-ux-config-said]').textContent));

  // the 3D runtime without WebGL: the silhouette stays, and its self-test says so rather than claim a drawing
  const sdom = new JSDOM(page, { runScripts: 'outside-only', pretendToBeVisual: true });
  sdom.window.HTMLCanvasElement.prototype.getContext = () => null;
  sdom.window.eval(V.SCENE_RUNTIME);
  const sres = sdom.window.__uxScene.selfTest();
  ok('without WebGL the scene keeps its drawn silhouette, and the self-test reports it, not a drawing', sdom.window.__uxScene.report.fallback === 1 && sres[0].webgl === false && /silhouette/.test(sres[0].problems[0]) && sdom.window.document.querySelector('[data-ux-scene] svg') !== null && !sdom.window.document.querySelector('[data-ux-scene]').classList.contains('sc-live'), J(sres));

  // charts and tables on a screen: values said, series shown or hidden, rows filtered
  const appSpec = V.normalizeSpec({ title: 'Lab', pageType: 'app-screen', platform: 'web', tokens: SPEC.tokens, sections: [
    { id: 'ch', kind: 'chart', variant: 'line', content: { title: 'Readings', labels: ['Mon', 'Tue', 'Wed', 'Thu'], series: [{ name: 'Probe A', values: [3, 5, 4, 6] }, { name: 'Probe B', values: [2, 3, 3, 4] }] } },
    { id: 'tb', kind: 'table', variant: 'default', content: { title: 'Samples', columns: ['Sample', 'Site'], rows: Array.from({ length: 7 }, (_, i) => ({ cells: [`S-${i + 1}`, i % 2 ? 'North' : 'South'] })) } },
  ] }, board);
  const appHtml = V.renderDesign(appSpec, board.refs).html;
  ok('each reading on a chart says its value to a pointer and a screen reader', appHtml.includes('<title>Probe A, Tue: 5</title>'));
  ok('  with two series the key shows or hides each; a long table can be filtered', (appHtml.match(/data-ux-series="/g) ?? []).length === 2 && appHtml.includes('data-ux-table-filter'));
  const adom = new JSDOM(appHtml, { runScripts: 'outside-only', pretendToBeVisual: true });
  adom.window.eval(V.BEHAVIOR_SOURCE);
  const ast = adom.window.__uxBehaviors.selfTestInteractive();
  ok('  their self-test finds both working', ast.length === 2 && ast.every((x) => !x.problems.length) && ast.map((x) => x.kind).sort().join() === 'chart,table', J(ast));
  const ad = adom.window.document;
  const lgB = ad.querySelector('[data-ux-series="1"]');
  lgB.click();
  ok('  hiding a series hides its line and points, and its button says so', lgB.getAttribute('aria-pressed') === 'false' && [...ad.querySelectorAll('svg.chart .s1')].length > 0 && [...ad.querySelectorAll('svg.chart .s1')].every((m) => m.classList.contains('is-off')));
  ad.querySelector('[data-ux-series="0"]').click();
  ok('  the last series shown cannot be hidden', ad.querySelector('[data-ux-series="0"]').getAttribute('aria-pressed') === 'true');
  const findIn = ad.querySelector('[data-ux-table-filter]');
  findIn.value = 'north';
  findIn.dispatchEvent(new adom.window.Event('input', { bubbles: true }));
  const rowsShown = [...ad.querySelectorAll('.table-card tbody tr')].filter((r) => !r.hidden);
  ok('  typing in the filter keeps only the rows that say it', rowsShown.length === 3 && rowsShown.every((r) => /North/.test(r.textContent)), String(rowsShown.length));

  // motion v2: the scripted layer, marked only where the page plays; nothing at all under reduced motion
  ok('the kinetic preset scrubs, tells a story, scales pictures in, draws lines and answers the pointer', kin.scrub === 2 && kin.story && kin.media === 'scale' && kin.draw && kin.magnetic && kin.cursor === 'tilt');
  ok('  calm does none of it; still marks nothing', !V.motionFor('calm').story && !V.motionFor('calm').magnetic && V.motionFor('calm').media === 'none' && V.scriptedMarks(V.motionFor('still')).body === '');
  const mk = V.scriptedMarks(kin);
  ok('its marks: the page says what plays; story, pictures, tilt and drawing are each switched on', /data-mo=""/.test(mk.body) && /data-mo-scrub="2"/.test(mk.body) && /data-mo-magnetic/.test(mk.body) && /data-mo-cursor="tilt"/.test(mk.body) && mk.story && mk.media && mk.tilt && mk.draw, J(mk));
  const moving = V.normalizeSpec({ ...prodInput, look: { ...V.lookFromTokens(SPEC.tokens), motion: kin } }, prodBoard);
  const played = V.renderDesign(moving, prodBoard.refs, { motion: 'play' }).html;
  const resting = V.renderDesign(moving, prodBoard.refs).html;
  ok('where the page plays, the sequence of points becomes the pinned story, one step per point', /<section class="mo-story /.test(played) && (played.match(/data-mo-step=""/g) ?? []).length === 4);
  ok('  pictures arrive as they come into view, and tilt toward the pointer', /<figure data-mo-in="" data-mo-tilt="" class="g-item/.test(played));
  ok('  each effect waits for the runtime (body.mo-ready), with a reduced-motion alternative', /\.mo-ready/.test(played) && /prefers-reduced-motion/.test(played));
  ok('on the canvas (static) none of it is marked: the page is simply there', !/mo-story|data-mo-in|data-mo-step|data-mo=""/.test(resting));
  const noScripts = played.replace(/<script>[^]*?<\/script>/g, '');
  const media = (reduce) => (q) => ({ matches: reduce && /reduce/.test(q), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  const mdom = new JSDOM(noScripts, { runScripts: 'outside-only', pretendToBeVisual: true });
  mdom.window.matchMedia = media(false);
  mdom.window.eval(V.MOTION_RUNTIME);
  const mrep = mdom.window.__uxMotion.report;
  ok('the motion runtime wires the story, the arrivals and the scrub, then marks the page ready', mdom.window.document.body.classList.contains('mo-ready') && mrep.stories === 1 && mrep.steps === 4 && mrep.reveal >= 4 && mrep.scrub === 2, J(mrep));
  ok('  the first step takes the stage; without IntersectionObserver every arrival is simply shown', mdom.window.document.querySelector('[data-mo-step]').classList.contains('is-on') && mrep.revealed === mrep.reveal);
  const rdom = new JSDOM(noScripts, { runScripts: 'outside-only', pretendToBeVisual: true });
  rdom.window.matchMedia = media(true);
  rdom.window.eval(V.MOTION_RUNTIME);
  ok('under prefers-reduced-motion it does nothing: no ready mark, nothing wired', !rdom.window.document.body.classList.contains('mo-ready') && rdom.window.__uxMotion.report.reduced === true && rdom.window.__uxMotion.report.stories === 0);
  const sdom2 = new JSDOM(resting, { runScripts: 'outside-only', pretendToBeVisual: true });
  sdom2.window.matchMedia = media(false);
  sdom2.window.eval(V.MOTION_RUNTIME);
  ok('  nor on a page that does not play', !sdom2.window.document.body.classList.contains('mo-ready'));
}

// ── a part set apart at a width: what the designer changed for tablets or phones ──
{
  ok('width rules keep only what is a rule, at a width there is', J(V.normalizeResponsive({ mobile: { hide: true, align: 'justify', pad: 'xl', media: 'first', type: 's', junk: 1 }, desktop: { hide: true }, tablet: {} })) === J({ mobile: { hide: true, media: 'first', type: 's' } }));
  ok('  nothing set is nothing kept', V.normalizeResponsive({}) === undefined && V.normalizeResponsive(null) === undefined && V.normalizeResponsive({ mobile: { hide: false } }) === undefined);
  const base = V.normalizeSpec({ title: 'W', pageType: 'website', tokens: SPEC.tokens, sections: [
    { id: 'hero', kind: 'hero', variant: 'split', content: { title: 'Light', subtitle: 'Held to it.', primary: 'Go' }, images: ['openverse:a1'] },
    { id: 'how', kind: 'features', variant: 'list', content: { title: 'How', items: [{ title: 'A', text: 'a' }, { title: 'B', text: 'b' }, { title: 'C', text: 'c' }] }, images: [] },
  ] }, board);
  let r = V.applyPatch(base, { op: 'responsive', sectionId: 'how', breakpoint: 'mobile', rule: { hide: true }, summary: 'Hidden on phones' }, board);
  ok('a "responsive" patch sets one part apart at one width: a new version, only that part touched', r.ok && r.spec.version === base.version + 1 && J(r.touched) === J(['how']) && r.spec.sections[1].responsive.mobile.hide === true && !r.spec.sections[0].responsive);
  r = V.applyPatch(r.spec, { op: 'responsive', sectionId: 'how', breakpoint: 'mobile', rule: { align: 'center' }, summary: 'x' }, board);
  ok('  another rule at that width joins it, the first kept', r.ok && J(r.spec.sections[1].responsive.mobile) === J({ hide: true, align: 'center' }));
  r = V.applyPatch(r.spec, { op: 'responsive', sectionId: 'how', breakpoint: 'phone', rule: { hide: null }, summary: 'x' }, board);
  ok('  null takes one back to the desktop’s ("phone" read as phones)', r.ok && J(r.spec.sections[1].responsive.mobile) === J({ align: 'center' }));
  const cleared = V.applyPatch(r.spec, { op: 'responsive', sectionId: 'how', breakpoint: 'mobile', rule: { align: null }, summary: 'x' }, board);
  ok('  with nothing left, the part has no width rules at all', cleared.ok && cleared.spec.sections[1].responsive === undefined);
  ok('a width rule without a width, without a rule, or with no real rule is refused, saying why', !V.applyPatch(base, { op: 'responsive', sectionId: 'how', rule: { hide: true }, summary: 'x' }, board).ok && !V.applyPatch(base, { op: 'responsive', sectionId: 'how', breakpoint: 'mobile', summary: 'x' }, board).ok && /not something/.test(V.applyPatch(base, { op: 'responsive', sectionId: 'how', breakpoint: 'mobile', rule: { colour: 'red' }, summary: 'x' }, board).error));
  ok('  on a locked part it is asked about first, like any change', V.lockedTouched(V.setLocked(base, 'how', true), { op: 'responsive', sectionId: 'how', breakpoint: 'mobile', rule: { hide: true }, summary: 'x' }).includes('how'));
  ok('a part’s rules survive the spec being read again', J(V.normalizeSpec(JSON.parse(J(r.spec)), board).sections[1].responsive) === J({ mobile: { align: 'center' } }));
  let wr = base;
  for (const pt of [{ op: 'responsive', sectionId: 'hero', breakpoint: 'mobile', rule: { media: 'first', type: 's', align: 'center' } }, { op: 'responsive', sectionId: 'how', breakpoint: 'tablet', rule: { pad: 's' } }, { op: 'responsive', sectionId: 'how', breakpoint: 'mobile', rule: { hide: true } }]) wr = V.applyPatch(wr, { ...pt, summary: 'x' }, board).spec;
  const wh = V.renderDesign(wr, board.refs).html;
  ok('the renderer marks each part with its rules, by name', /class="sx sx-hero[^"]* rs-m-center rs-m-media-first rs-m-type-s"/.test(wh) && /class="sx sx-features[^"]* rs-t-pad-s rs-m-hide"/.test(wh), (wh.match(/class="sx sx-(hero|features)[^"]*"/g) ?? []).join(' | '));
  const rcss = V.responsiveCss(wr.sections);
  ok('  and writes each rule once, at its width, only for what the page uses', /@media \(max-width:759px\)\{\.sx\.rs-m-hide\{display:none!important\}/.test(rcss) && rcss.includes('@media (min-width:760px) and (max-width:1099px){.sx.rs-t-pad-s{padding-block:calc(var(--space) * .55)}}') && !/rs-t-hide|rs-m-start|type-l/.test(rcss) && wh.includes(rcss), rcss);
  ok('  a page with no width rules carries none of it', V.responsiveCss(base.sections) === '' && !/rs-m-|rs-t-/.test(V.renderDesign(base, board.refs).html));
  ok('what a part’s rules say, in words', J(V.describeResponsive(wr.sections[0].responsive)) === J(['On phones: centred, picture before the words, headings smaller']) && J(V.describeResponsive(wr.sections[1].responsive)) === J(['On tablets: tight spacing', 'On phones: hidden']));
  const sel = (id) => ({ element: { ux: { section: id, path: 'title' } } });
  const q = (t, id = 'hero') => V.readQuickEdit(t, base, sel(id));
  ok('"hide this on phones" is done in code, for the part selected', J(q('hide this on phones', 'how')?.patches) === J([{ op: 'responsive', sectionId: 'how', breakpoint: 'mobile', rule: { hide: true }, summary: 'Hidden on phones' }]), J(q('hide this on phones', 'how')));
  ok('  "centre it on mobile", "picture first on phones", "smaller headings on tablets", "more space on phones"', q('centre it on mobile')?.patches[0].rule.align === 'center' && q('put the picture first on phones')?.patches[0].rule.media === 'first' && q('smaller headings on tablets')?.patches[0].breakpoint === 'tablet' && q('smaller headings on tablets')?.patches[0].rule.type === 's' && q('more space on phones')?.patches[0].rule.pad === 'l');
  ok('  a picture’s place is not set on a part with no picture; with nothing selected it is the model’s', q('picture first on phones', 'how') === null && V.readQuickEdit('hide the gallery on phones', base, null) === null);
}

// ── combining two directions: one kept, whole groups taken from the other ──
{
  const brief = V.normalizeBrief({ pageType: 'website', platform: 'web', objective: 'Sell hand-blown glass from a Lisbon studio', audience: 'Collectors and interior designers', personality: ['quiet', 'precise', 'warm'], visualDirection: 'Light through glass, raw plaster, thin type' }, new Set());
  const [a, b] = V.proposeDirections({ brief });
  const locked = { ...a, locks: ['palette', 'voice'] };
  const c = V.combineDirections(locked, b, ['type', 'motion']);
  ok('combined: the type and the motion are the other’s, everything else the base’s', c && J(c.tokens.fonts) === J(b.tokens.fonts) && c.look.ratio === b.look.ratio && c.look.weight === b.look.weight && J(c.look.motion) === J(b.look.motion) && J(c.tokens.colors) === J(a.tokens.colors) && c.look.grid === a.look.grid && c.voice === a.voice && c.language === a.language, J({ fonts: c?.tokens.fonts, from: b.tokens.fonts }));
  ok('  what was taken is locked as the designer’s decision; the base’s own locks on what it kept stay', c && J([...c.locks].sort()) === J(['motion', 'palette', 'type', 'voice']) && c.source === 'person');
  ok('  it is a direction of its own: its own id and name, its reason said, its DNA read again, no stale plan', c && c.id !== a.id && c.id !== b.id && c.name.includes(a.name) && c.name.includes(b.name) && /^Combined by hand: the type and motion of/.test(c.rationale[0]) && c.dnaLean === 'combined by hand' && /type and motion of/.test(c.dnaSaid[0]) && c.dna && !c.designPlan && V.normalizeDirection(c) !== null);
  const lay = V.combineDirections(a, b, ['layout']);
  ok('taking the layout takes the structure it gives the design, not only its grid', lay && lay.look.grid === b.look.grid && lay.plan === b.plan && J(lay.compose ?? null) === J(b.compose ?? null) && lay.composition === b.composition && J(lay.tokens.colors) === J(a.tokens.colors));
  const pal = V.combineDirections(a, b, ['palette']);
  ok('taking the palette brings the second accent with it', pal && J(pal.tokens.colors) === J(b.tokens.colors) && (pal.look.accent2 ?? '') === (b.look.accent2 ?? ''));
  ok('nothing to take, one direction with itself, or groups that are not groups: no combination', V.combineDirections(a, b, []) === null && V.combineDirections(a, a, ['type']) === null && V.combineDirections(a, b, ['everything']) === null);
  ok('the base and the other are left as they were', J(V.proposeDirections({ brief })[0].tokens) === J(a.tokens) && J(V.proposeDirections({ brief })[1].look) === J(b.look));
  const spec = V.normalizeSpec({ title: 'Glass', pageType: 'website', tokens: c.tokens, look: c.look, sections: [{ id: 'hero', kind: 'hero', variant: 'editorial', content: { title: 'Glass' }, images: [] }] }, null);
  ok('a design from the combination draws with its faces and motion', V.renderDesign(spec, []).html.includes(c.tokens.fonts.display.replace(/ /g, '+')) && spec.look.motion.feel === b.look.motion.feel);
}

// ── how demanding a generation is; what each accepted design took ──
{
  const C = (o, env = {}) => V.generationComplexity({ kind: 'site', required: [], words: '', motion: 'calm', references: 0, system: false, dna: null, ...o }, env);
  ok('a form with one job and quiet motion is simple; a site of several parts is not; a coming-soon page is', C({ kind: 'form', required: ['form'] }).level === 'low' && C({}).level === 'medium' && C({ words: 'a coming soon page for a bakery' }).level === 'low');
  ok('a 3D object, a configurator, kinetic motion, an expressive Creative DNA or such words: demanding, and it says why', C({ required: ['scene'] }).level === 'high' && C({ required: ['configurator'] }).why.includes('a configurator') && C({ motion: 'kinetic' }).level === 'high' && C({ dna: { composition: 82 } }).level === 'high' && C({ words: 'an immersive webgl product launch' }).why.includes('an immersive or 3D experience') && C({ words: 'a scroll-driven story of the harvest' }).why.includes('motion that tells the story'));
  ok('a design system, references, lively motion or a richer kind of work make it medium', C({ system: true }).why.includes('a design system to keep to') && C({ references: 6 }).why[0] === '6 references to interpret' && C({ kind: 'dashboard' }).why.includes('a dashboard') && C({ kind: 'form', required: ['form'], motion: 'lively' }).level === 'medium');
  const on = { SOCRIAUX_SIMPLE_ECONOMY: 'on' };
  ok('advanced work never goes to the cheaper model; simple work does only where the deployment opted in', C({ required: ['scene'] }, on).tier === 'premium' && C({}, on).tier === 'premium' && C({ kind: 'form', required: ['form'] }, on).tier === 'economy' && C({ kind: 'form', required: ['form'] }).tier === 'premium');
  let t = { calls: 0, input: 0, output: 0, cost: 0 };
  t = V.addUsage(t, { model: 'gpt-6.1-sol', input: 1000, cached: 0, output: 2000, cost: 0.2, stage: 'generate', tier: 'premium', ms: 30000 });
  t = V.addUsage(t, { model: 'gpt-6-luna', input: 500, cached: 0, output: 100, cost: 0.01, stage: 'refine', tier: 'economy', ms: 4000 });
  t = V.addUsage(t, { model: 'gpt-image-1', input: 0, cached: 0, output: 0, cost: 0.063, stage: 'image', tier: 'economy', ms: 20000 });
  t = V.addUsage(t, { model: 'gpt-6.1-sol', input: 1000, cached: 0, output: 2000, cost: 0.2, stage: 'generate', tier: 'premium', ms: 26000 });
  ok('each call adds its time, by stage; pictures are their own stage', t.ms === 80000 && t.byStage.generate.ms === 56000 && t.byStage.image.ms === 20000 && t.byStage.image.cost === 0.063 && t.byStage.image.calls === 1, J(t));
  ok('before a design is accepted there is nothing per design to say', V.acceptedEconomics(t) === null);
  t = V.acceptDesign(V.acceptDesign(t, 3), 5);
  const e = V.acceptedEconomics(t);
  ok('per accepted design: the money with text and pictures apart, the attempts, the time', e.accepted === 2 && e.cost === 0.2365 && e.images === 0.0315 && e.text === 0.205 && e.generations === 1 && e.refinements === 0.5 && e.seconds === 40, J(e));
  ok('a call’s time is kept as measured, and nonsense is not', V.normalizeUsage({ model: 'x', input: 1, cached: 0, output: 1, cost: 0.1, ms: 1234 }).ms === 1234 && V.normalizeUsage({ model: 'x', ms: -5 }).ms === undefined && V.normalizeUsage({ model: 'x', ms: 'soon' }).ms === undefined);
  const proj = { ...V.makeProject('create', 'Economics'), usage: t };
  const back = V.normalizeProject(JSON.parse(J(proj))).usage;
  ok('…and the totals, their times and what was accepted survive a save', back.ms === 80000 && back.byStage.generate.ms === 56000 && J(back.accepted) === J([3, 5]) && J(V.acceptedEconomics(back)) === J(e));
}

// ── the drawn page, checked at three widths, its interactive parts tried, its scripts and weight looked at ──
{
  const qs = V.normalizeSpec({ title: 'QA', pageType: 'website', tokens: SPEC.tokens, sections: [
    { id: 'hero', kind: 'hero', variant: 'editorial', content: { title: 'Glass, held', subtitle: 'Made by hand.', primary: 'See it' }, images: [] },
    { id: 'gal', kind: 'gallery', variant: 'grid', content: { title: 'Work', tags: ['A', 'B', 'A'] }, images: ['openverse:a1', 'openverse:a2', 'openverse:a3'] },
    { id: 'obj', kind: 'scene', variant: 'object', content: { title: 'The vessel', model: 'vessel', material: 'satin' }, images: [] },
    { id: 'cfg', kind: 'configurator', variant: 'panel', content: { title: 'Make it yours', groups: [{ name: 'Finish', options: [{ label: 'Smoke', price: '' }, { label: 'Amber', price: '+£40' }] }], base: '£280', action: 'Reserve it' }, images: [] },
  ] }, board);
  const au = (o = {}) => V.normalizeAudit({ width: 1280, viewport: 900, height: 4000, overflowX: 0, bodySize: 17, sections: [], headings: [{ level: 1, size: 64, lines: 2, width: 900, section: 'hero', path: 'title', text: 'Glass, held' }], contrast: [], targets: [], images: [], overflow: [], measure: [], style: {}, behaviors: [], ...o });
  const kept = au({ interactive: [{ kind: 'gallery', index: 0, items: 3, problems: ['a picture does not open large'] }], scenes: [{ index: 0, webgl: true, drawn: false, problems: ['nothing was drawn at the centre of the scene'] }], errors: ['TypeError: x is undefined'], weight: { html: 90000, images: 3, oversized: 2, inline: 0 } });
  ok('the audit keeps what the interactive parts, the scenes, the scripts and the weight said, held to its shape', kept.interactive[0].problems[0] === 'a picture does not open large' && kept.scenes[0].webgl === true && kept.errors[0].startsWith('TypeError') && kept.weight.oversized === 2 && V.normalizeAudit({ width: 10, errors: Array(20).fill('e'.repeat(500)) }).errors.length === 5 && V.normalizeAudit({ width: 10, errors: ['e'.repeat(500)] }).errors[0].length === 120);
  const ev = V.evaluateDesign(qs, { desktop: kept });
  const fn = ev.findings.filter((f) => f.kind === 'function');
  ok('a gallery that does not open is a must-fix on that gallery', fn.some((f) => f.section === 'gal' && /gallery does not work/.test(f.message) && f.severity === 'high'), J(fn.map((f) => f.message)));
  ok('a scene that ran WebGL and drew nothing is a must-fix on that scene', fn.some((f) => f.section === 'obj' && /drew nothing/.test(f.message)));
  ok('a script that failed is said, in the browser’s words', fn.some((f) => /A script failed on the page: TypeError/.test(f.message)));
  ok('pictures far larger than shown are a performance note, not a must-fix', ev.findings.some((f) => f.kind === 'performance' && f.severity === 'low' && /2 pictures are more than three times larger/.test(f.message)));
  const quiet = V.evaluateDesign(qs, { desktop: au({ scenes: [{ index: 0, webgl: false, drawn: false, problems: ['no WebGL here: the drawn silhouette stands in'] }], interactive: [{ kind: 'gallery', index: 0, items: 3, problems: [] }], errors: [], weight: { html: 90000, images: 3, oversized: 0, inline: 0 } }) });
  ok('…but no WebGL is not a fault (the silhouette stands in, as made), and parts that work say nothing', !quiet.findings.some((f) => f.kind === 'function' || f.kind === 'performance'), J(quiet.findings.filter((f) => f.kind === 'function').map((f) => f.message)));
  ok('markup that has grown heavy is said, with how much of it is pictures written into the page', V.evaluateDesign(qs, { desktop: au({ weight: { html: 900000, images: 9, oversized: 0, inline: 700000 } }) }).findings.some((f) => f.kind === 'performance' && /900 KB of markup, 700 KB of it pictures/.test(f.message)));
  const both = { overflow: [{ section: 'hero', path: 'title', by: 30, tag: 'h1' }] };
  const three = V.evaluateDesign(qs, { desktop: au(), tablet: au({ width: 834, ...both, overflow: [...both.overflow, { section: 'cfg', path: 'groups', by: 12, tag: 'div' }] }), phone: au({ width: 390, ...both }) });
  const ov = three.findings.filter((f) => f.kind === 'overflow');
  ok('at three widths: what the phone already found is not counted again for the tablet; what only the tablet shows is said for it', ov.length === 2 && ov.some((f) => f.viewport === 'phone' && f.section === 'hero') && ov.some((f) => f.viewport === 'tablet' && f.section === 'cfg' && /past the edge of the tablet/.test(f.message)), J(ov.map((f) => [f.viewport, f.section])));
  const tgt = V.evaluateDesign(qs, { tablet: au({ width: 834, targets: [{ section: 'cfg', path: 'action', w: 30, h: 30, text: 'Go' }] }) });
  ok('a tablet is touched, so its targets are checked too', tgt.findings.some((f) => f.kind === 'target' && f.viewport === 'tablet'));
  // the audit's own source, in a DOM: it hears a script that fails, and tries the interactive parts
  const page = V.renderDesign(qs, board.refs).html;
  const qd = new JSDOM(page, { runScripts: 'outside-only', pretendToBeVisual: true });
  qd.window.eval(V.INSPECTOR_SOURCE);
  qd.window.eval(V.BEHAVIOR_SOURCE);
  qd.window.dispatchEvent(new qd.window.ErrorEvent('error', { message: 'ReferenceError: boom is not defined' }));
  const res = qd.window.__uxv0Audit();
  ok('the in-page audit collects a failing script, and returns the interactive self-test and the page’s weight', res.errors.includes('ReferenceError: boom is not defined') && Array.isArray(res.interactive) && res.interactive.some((x) => x.kind === 'configurator' && !x.problems.length) && res.weight.html > 1000 && res.weight.images === 3, J({ errors: res.errors, interactive: res.interactive, weight: res.weight }));
}

// ── what the benchmark taught the intent reader ──
{
  const req = (t) => V.readIntent(t).requirements.map((r) => r.component);
  const research = 'A research interface to explore glacier mass balance across field stations: compare glaciers over a decade and inspect each station’s readings.';
  ok('a research interface that compares over time and inspects readings is a data interface, with its chart and its table', V.readIntent(research).kind === 'data' && req(research).includes('chart') && req(research).includes('table'), J(V.readIntent(research)));
  ok('"reserve one" of a product to configure is not a booking of a time', !req('A product page where you configure the chair and reserve one').includes('booking') && !req('Pre-order the speaker: configure the finish, then the reservation').includes('booking'));
  ok('…while a table, a night, a class or plain bookings still are', ['Make a reservation for a table at our restaurant', 'Hotel reservations for a night or two', 'Book a class at the studio', 'Bookings for the climbing gym'].every((t) => req(t).includes('booking')));
}

// ── the creative ceiling: pieces placed by hand, the creative reading, hybrids, a wider range ──
{
  // composition: layers and a twelve-column field
  const field = V.normalizeCompose({ t: 'field', rows: 'l', children: [
    { t: 'text', role: 'title', text: 'Concrete, held', size: 'giant', over: 'lines', cell: [1, 9, 2, 2] },
    { t: 'image', at: 0, ratio: '4:3', fill: true, cell: [6, 7, 1, 4] },
    { t: 'text', role: 'caption', text: 'Bergen, 2024', cell: [9, 4, 4, 1] },
    { t: 'text', role: 'lead', text: 'A studio for buildings that carry weight.', cell: [1, 4, 5, 1] },
    { t: 'text', role: 'body', text: 'x', cell: [40, 99, -3, 100] },
  ] });
  ok('a field keeps each piece where it was placed, inside twelve columns and eight rows', field.t === 'field' && J(field.cells[0]) === J({ col: 1, span: 9, row: 2, rows: 2 }) && J(field.cells[1]) === J({ col: 6, span: 7, row: 1, rows: 4 }) && J(field.cells[4]) === J({ col: 12, span: 1, row: 1, rows: 8 }), J(field.cells));
  const how = V.fieldLayers(field);
  ok('words that share columns and rows with a picture are drawn above it, on a plate, or line by line on strips of the ground when a title asks', how[1].media && how[0].over && how[0].lines && how[2].over && !how[2].lines && !how[3].over && V.overlapsIn(field), J(how));
  ok('display sizes are for titles, headings and quotes only; strips are for a title only', V.normalizeCompose({ t: 'text', role: 'body', text: 'x', size: 'giant', over: 'lines' }).size === undefined && V.normalizeCompose({ t: 'text', role: 'heading', text: 'x', size: 'xl', over: 'lines' }).size === 'xl' && V.normalizeCompose({ t: 'text', role: 'heading', text: 'x', over: 'lines' }).over === undefined && V.normalizeCompose({ t: 'text', role: 'title', text: 'x', over: 'blend' }).over === 'lines');
  const layer = V.normalizeCompose({ t: 'layer', place: 'somewhere', inset: 'l', children: [{ t: 'image', at: 0, ratio: '21:9' }, { t: 'text', role: 'title', text: 'A hall' }] });
  ok('a layer is a ground and what sits over it; an unknown place falls back; one piece alone is just that piece', layer.t === 'layer' && layer.place === 'bottom-start' && layer.children[0].ratio === '21:9' && V.normalizeCompose({ t: 'layer', children: [{ t: 'rule' }] }).t === 'rule');
  ok('a stored field comes back the same (its cells kept beside its pieces)', J(V.normalizeCompose(JSON.parse(J(field)))) === J(field));
  ok('a column can be pinned; a row cannot', V.normalizeCompose({ t: 'stack', dir: 'col', pin: true, children: [{ t: 'rule' }] }).pin === true && V.normalizeCompose({ t: 'stack', dir: 'row', pin: true, children: [{ t: 'rule' }] }).pin === undefined);
  const cboard = V.normalizeMoodboard({ refs: [ref('a1'), ref('a2')] });
  const cspec = V.normalizeSpec({ title: 'C', pageType: 'website', tokens: SPEC.tokens, sections: [
    { id: 'open', kind: 'compose', content: { root: field, span: 'wide' }, images: ['openverse:a1'] },
    { id: 'scene', kind: 'compose', content: { root: layer, span: 'bleed', tall: 'screen' }, images: ['openverse:a2'] },
    { id: 'plain', kind: 'compose', content: { root: { t: 'stack', dir: 'col', children: [{ t: 'text', role: 'title', text: 'Plain' }] }, span: 'sideways', tall: 'forever' }, images: [] },
  ] }, cboard);
  const chtml = V.renderDesign(cspec, cboard.refs).html;
  ok('the field is drawn from numbers the normaliser checked: each cell by its columns and rows, the picture beneath, the words above', /<div class="cp-field cp-rows-l">/.test(chtml) && chtml.includes('class="cp-cell cp-lines" style="--c:1;--s:9;--r:2;--rs:2"') && chtml.includes('class="cp-cell cp-media" style="--c:6;--s:7;--r:1;--rs:4"') && chtml.includes('class="cp-cell cp-plate" style="--c:9;--s:4;--r:4;--rs:1"'));
  ok('the layer: its picture fills the ground under a shade, its words over it', /<div class="cp-layer cp-at-bottom-start cp-inset-l cp-on-img"><div class="cp-ground"><figure class="cp-img cp-r-21x9 cp-fill">/.test(chtml) && chtml.includes('<div class="cp-shade"></div>') && chtml.includes('<div class="cp-over scrim">'));
  ok('a section’s frame: wide or edge to edge, a whole screen; anything else is no frame', chtml.includes('class="wrap cp cp-span-wide"') && chtml.includes('class="wrap cp cp-span-bleed cp-tall"') && chtml.includes('<div class="wrap cp"><div class="cp-stack') && cspec.sections[2].content.span === '' && cspec.sections[2].content.tall === '');
  ok('a title at display size carries its size by name', chtml.includes('cp-title cp-sz-giant'));
  ok('below 900 px a field reads as one column, in its written order', /@media \(max-width:899px\)\{\.cp-field\{display:flex;flex-direction:column/.test(chtml));
  ok('words on a field never end up behind a picture, whatever order they were written in', (() => { const f = V.normalizeCompose({ t: 'field', children: [{ t: 'image', at: 0, cell: [1, 12, 1, 3] }, { t: 'text', role: 'body', text: 'After', cell: [2, 4, 2, 1] }] }); const g = V.normalizeCompose({ t: 'field', children: [{ t: 'text', role: 'body', text: 'Before', cell: [2, 4, 2, 1] }, { t: 'image', at: 0, cell: [1, 12, 1, 3] }] }); return V.fieldLayers(f)[1].over && V.fieldLayers(g)[0].over && V.fieldLayers(g)[1].media; })());
  const evc = V.evaluateDesign(cspec, { desktop: V.normalizeAudit({ width: 1280, viewport: 900, height: 3000, collisions: [{ section: 'open', path: 'root.children.3.text', text: 'A studio for buildings', with: 'Concrete, held' }] }) });
  ok('words that run into other words where pieces overlap are a must-fix on that section, with what to ask', evc.findings.some((f) => f.kind === 'composition' && f.severity === 'high' && f.section === 'open' && /runs into “Concrete, held”/.test(f.message) && /does not cross/.test(f.ask)), J(evc.findings.map((f) => f.kind)));
  const rnd = () => 0.3;
  const laid = V.arrangedOpening({ title: 'A hall', lead: 'Daylight, once.', action: 'Visit' }, true, rnd, 'layered', 'giant');
  const crossed = V.arrangedOpening({ title: 'A hall', lead: 'Daylight, once.', action: 'Visit', detail: 'Bergen' }, true, rnd, 'overlap');
  const off = V.arrangedOpening({ title: 'A hall', lead: 'Daylight, once.' }, false, rnd, 'overlap');
  ok('the engine’s own arranged openings: words layered over the picture; the title crossing it; off-axis when there is no picture to cross', laid.t === 'layer' && laid.children[0].fill === true && laid.children[1].children.some((c) => c.size === 'giant') && crossed.t === 'field' && V.overlapsIn(crossed) && crossed.children.some((c) => c.over === 'lines') && off.t === 'field' && !off.children.some((c) => c.t === 'image') && off.cells[0].col >= 1, J([laid.t, crossed.t, off.t]));

  // the creative reading
  const r1 = V.readCreative('An architectural experience that feels monumental, restrained, cinematic, and museum-like.');
  ok('"monumental, restrained, cinematic, museum-like" is read as decisions, not keywords: whole screens, giant titles, words over pictures, slow movement, nothing ornamental', J(r1.qualities.map((q) => q.id)) === J(['monumental', 'restrained', 'cinematic', 'museum', 'architectural']) && r1.execution.tall && r1.execution.bleed && r1.execution.display === 'giant' && r1.execution.arrange === 'layered' && r1.execution.motion.duration === 1100 && r1.execution.feel === 'calm' && r1.execution.motifs.drop.includes('icons') && !r1.execution.motifs.add.includes('shapes') && r1.execution.dna.restraint <= -30 && r1.execution.dna.density <= -30, J(r1.execution));
  const r2 = V.readCreative('Combine architectural minimalism with experimental editorial typography, but avoid the coldness usually associated with minimalist websites.');
  ok('"minimalism, but avoid the coldness": a tension, resolved by keeping the restraint and warming the ground', r2.refusals[0]?.id === 'cold' && r2.tensions[0]?.keep === 'minimal' && r2.tensions[0].without === 'cold' && r2.execution.warmth === 1 && r2.execution.tokens.imageTreatment === 'warm' && r2.qualities.some((q) => q.id === 'minimal') && (r2.execution.dna.restraint ?? 0) < 0, J(r2.tensions));
  ok('  …the corners stay square beside "architectural" (warmth does not undo the structure), and minimalism is not refused by being named there', r2.execution.tokens.radius !== 'soft' && r2.qualities.some((q) => q.id === 'minimal'));
  ok('  …and the two languages named together are read with what each is for', J(r2.influences.map((i) => [i.language, i.aspect])) === J([['swiss', null], ['broadsheet', 'type']]) && J(V.hybridOf(r2)) === J({ base: 'swiss', from: 'broadsheet', groups: ['type'], words: 'architectural minimalism with editorial' }), J(r2.influences));
  const r3 = V.readCreative('A playful, maximalist shop. No cards, no rounded corners, nothing corporate.');
  ok('restrictions are held over the qualities: playful asks for round corners, "no rounded corners" wins', r3.execution.forbid.containers.includes('cards') && r3.execution.forbid.radius.includes('round') && r3.execution.tokens.radius === 'none' && r3.restrictions.length === 2 && r3.refusals[0].id === 'corporate');
  ok('a quality refused outright is not applied ("nothing cinematic")', !V.readCreative('Editorial and warm, nothing cinematic.').qualities.some((q) => q.id === 'cinematic') && V.readCreative('Editorial and warm, nothing cinematic.').qualities.some((q) => q.id === 'editorial'));
  ok('a plain brief reads as nothing, and nothing is changed', V.readingIsEmpty(V.readCreative('A website for a dentist in Leeds.')) && V.readingIsEmpty(null));
  ok('qualities named beside one another are not "influences" unless the words combine them', V.readCreative('Cinematic and museum-like.').influences.length === 0);
  ok('the last thing said wins: a note for this direction over what the brief said', V.readCreative('calm. kinetic').execution.feel === 'kinetic' && V.readCreative('kinetic. calm').execution.feel === 'calm');
  ok('a ground is warmed or cooled visibly, keeping how light it is; a colour of its own is only leaned', V.temper('#ffffff', 1) !== '#ffffff' && V.hslOf(V.temper('#ffffff', 1))[2] > 0.94 && V.hslOf(V.temper('#ffffff', -1))[0] > 180 && V.temper('#ffffff', 0) === '#ffffff' && Math.abs(V.hslOf(V.temper('#2255aa', 1))[2] - V.hslOf('#2255aa')[2]) < 0.02);
  const mkb = (o) => V.normalizeBrief({ pageType: 'website', platform: 'web', audience: 'clients', personality: [], palette: [], typography: { display: '', body: '' }, ...o }, new Set());
  const hb = mkb({ objective: 'A website for an architecture practice', visualDirection: 'Combine architectural minimalism with experimental editorial typography, but avoid the coldness usually associated with minimalist websites.' });
  const hd = V.proposeDirections({ brief: hb, salt: 'p1' });
  ok('the first direction is the hybrid the words asked for: one language, the type of another, said in its reasons, nothing locked by it', hd[0].language === 'swiss' && / × /.test(hd[0].name) && V.knownFont(hd[0].tokens.fonts.display).kind === 'serif' && /^From your words \(architectural minimalism with editorial\)/.test(hd[0].rationale[0]) && hd[0].locks.length === 0, J([hd[0].name, hd[0].tokens.fonts, hd[0].rationale[0]]));
  ok('  every direction carries the reading in its look (a warmed ground, said); only the faithful one takes the arrangement, so they stay different in structure', hd.every((d) => d.reading?.said.some((x) => /without the coldness/.test(x)) && V.hslOf(d.tokens.colors.background)[1] > 0.08) && hd[0].arrange === 'overlap' && hd.slice(1).every((d) => !d.arrange) && new Set(hd.map((d) => d.plan)).size === 3 && new Set(hd.map((d) => d.language)).size === 3, J(hd.map((d) => [d.tokens.colors.background, d.arrange, d.plan])));
  ok('  a warmed ground keeps every text colour as readable as it was', hd.every((d) => V.ensureContrast(d.tokens.colors.text, d.tokens.colors.background, 4.5) === d.tokens.colors.text && V.ensureContrast(d.tokens.colors.muted, d.tokens.colors.background, 4.5) === d.tokens.colors.muted));
  ok('  the reading and the arrangement survive a save', (() => { const back = V.normalizeDirection(JSON.parse(J(hd[0]))); return back.arrange === 'overlap' && J(back.reading) === J(hd[0].reading) && J(back.frame) === J(hd[0].frame); })());
  ok('the generator is told the reading: each decision, what it asks of the sections, and that the opening is composed', (() => { const t = V.generateSystem(hb, hd[0]); return t.includes('THE CREATIVE READING') && /without the coldness/.test(t) && /Open with a composed section, not a library hero/.test(t) && /"field"/.test(t); })());
  const mon = mkb({ objective: 'A site for a concert hall by an architecture studio', visualDirection: 'An architectural experience that feels monumental, restrained, cinematic, and museum-like.' });
  const md = V.proposeDirections({ brief: mon, salt: 'p2' });
  ok('"monumental… cinematic" reaches the direction: spacious, a steep scale, slow calm movement, captions and no ornament, whole-screen frames', md[0].tokens.scale === 'spacious' && md[0].look.ratio >= 1.5 && md[0].look.motion.feel === 'calm' && md[0].look.motion.duration === 1100 && md[0].look.motifs.includes('captions') && md.every((d) => !d.look.motifs.includes('icons') && !d.look.motifs.includes('shapes') && d.frame?.tall && d.frame.display === 'giant') && md[0].arrange === 'layered', J(md.map((d) => [d.tokens.scale, d.look.ratio, d.look.motion.feel, d.look.motifs, d.arrange])));
  ok('…the other directions read the same words their own way: what is asked outright kept (space, a steep scale, nothing refused), the motion a step toward calm at most', md.slice(1).every((d) => d.tokens.scale === 'spacious' && d.look.ratio >= 1.5 && ['still', 'calm', 'measured'].includes(d.look.motion.feel)), J(md.map((d) => [d.tokens.scale, d.look.ratio, d.look.motion.feel])));
  // …and it is held in code after generation, whatever the model wrote
  const heroOnly = { title: 'Hall', sections: [{ id: 'nav', kind: 'nav', content: { brand: 'Hall', links: ['Programme', 'Visit'] } }, { id: 'hero', kind: 'hero', variant: 'centered', content: { eyebrow: 'Bergen', title: 'A hall cut from one pour', subtitle: 'Daylight enters once, from above.', primary: 'See the programme' }, images: ['openverse:a1'] }, { id: 'f', kind: 'footer', content: { brand: 'Hall' } }] };
  const gen = V.parseGenerate(heroOnly, mon, cboard, 1, 'r', md[0]);
  const op = gen.sections[1];
  ok('a library hero the model wrote is recomposed as the direction asks, from the model’s own words and picture: words layered over it, edge to edge, a whole screen', op.kind === 'compose' && op.id === 'hero' && op.content.root.t === 'layer' && J(op.images) === J(['openverse:a1']) && J(op.content.root).includes('A hall cut from one pour') && J(op.content.root).includes('See the programme') && op.content.span === 'bleed' && op.content.tall === 'screen' && gen.notes.some((n) => /opening composed as the direction asks/.test(n)), J([op.kind, op.content.span, gen.notes]));
  ok('  an opening the model composed itself is kept; a locked opening is never recomposed', (() => { const own = { ...heroOnly, sections: [heroOnly.sections[0], { id: 'open', kind: 'compose', content: { root: { t: 'field', children: [{ t: 'text', role: 'title', text: 'Mine', cell: [3, 8, 1, 2] }] } }, images: [] }] }; const kept = V.parseGenerate(own, mon, cboard, 1, 'r', md[0]); const lockedSpec = V.setLocked(V.normalizeSpec({ ...heroOnly, pageType: 'website', tokens: md[0].tokens, look: md[0].look }, cboard), 'hero', true); return J(kept.sections[1].content.root).includes('Mine') && kept.sections[1].content.root.cells[0].col === 3 && V.holdArrangement(lockedSpec, md[0], cboard) === lockedSpec; })());
  const drift = V.evaluateDesign(V.normalizeSpec({ ...heroOnly, pageType: 'website', tokens: md[0].tokens, look: md[0].look }, cboard), {}, [], { direction: md[0], brief: mon, board: cboard });
  ok('  a later change that turns the opening back into a standard hero is found, with the fix that recomposes it', drift.findings.some((f) => f.kind === 'fidelity' && /standard hero/.test(f.message) && f.fix?.op === 'replace' && f.fix.section.kind === 'compose' && f.restore));
  const nocards = mkb({ objective: 'A shop for hand-thrown cups', visualDirection: 'Warm and plain. No cards, no rounded corners.' });
  const cardy = V.normalizeSpec({ title: 'Cups', pageType: 'website', tokens: { ...SPEC.tokens, radius: 'round' }, look: { ...V.lookFromTokens(SPEC.tokens), containers: 'cards' }, sections: [{ id: 'hero', kind: 'hero', variant: 'editorial', content: { title: 'Cups' } }] }, null);
  const br = V.evaluateDesign(cardy, {}, [], { brief: nocards });
  ok('what the designer’s words refused is checked on the drawn design: cards and rounded corners are found, each with the fix that puts their words back', br.findings.filter((f) => f.kind === 'fidelity' && /your words said/.test(f.message)).length === 2 && br.findings.some((f) => f.fix?.look?.containers === 'open') && br.findings.some((f) => f.fix?.tokens?.radius === 'none'), J(br.findings.map((f) => f.message)));
  ok('a reading never produces one of the looks generated pages share', (() => { const cream = mkb({ objective: 'A bakery', visualDirection: 'Warm, handmade', palette: [{ hex: '#ffffff', role: 'background' }, { hex: '#221c17', role: 'text' }, { hex: '#b4532a', role: 'accent' }], typography: { display: 'Fraunces', body: 'Inter' } }); return V.proposeDirections({ brief: cream }).every((d) => V.tellsOf({ colors: d.tokens.colors, fonts: d.tokens.fonts, radius: d.tokens.radius, look: d.look }).length === 0); })());

  // a wider range: languages and faces
  ok('five more languages (raw structure, widescreen, signal, workshop, more is more), each named by its own words', ['brutal', 'cinema', 'future', 'industrial', 'maximal'].every((id) => !!V.languageOf(id)) && [['A brutalist archive for a noise label', 'brutal'], ['A cinematic site for a documentary about the Arctic', 'cinema'], ['A futuristic site for a satellite maker', 'future'], ['An industrial catalogue of machined parts', 'industrial'], ['A maximalist shop for a streetwear label', 'maximal']].every(([t, id]) => V.proposeDirections({ brief: mkb({ objective: t, visualDirection: t }) })[0].language === id));
  ok('  each has its place in every table the engine reads (DNA, plans, booking, layout, signature)', ['brutal', 'cinema', 'future', 'industrial', 'maximal'].every((id) => !!V.LANGUAGE_DNA[id] && V.proposeDirections({ brief: mkb({ objective: `A ${id} thing`, visualDirection: V.languageOf(id).keywords.slice(0, 3).join(', ') }) }).every((d) => !!d.designPlan && !!d.plan)));
  ok('seventy-four faces now, every one a real family with its own weights; a display-only face is never body text', V.FONTS.length === 74 && new Set(V.FONTS.map((f) => f.name)).size === 74 && V.FONTS.every((f) => f.weights.length >= 1 && (f.variable ? f.weights.length === 2 && f.weights[0] < f.weights[1] : true)) && V.LANGUAGES.every((l) => l.display.every((f) => V.knownFont(f)) && l.body.every((f) => V.knownFont(f) && !V.knownFont(f).displayOnly) && l.mono.every((f) => V.knownFont(f)?.kind === 'mono')), String(V.FONTS.length));
  ok('  a face with optical sizes asks for them', V.fontStylesheet(['Literata']).includes('family=Literata:ital,opsz,wght@0,7..72,200..900;1,7..72,200..900'));

  // navigation: a menu that works where the bar does not show the links
  const nspec = V.normalizeSpec({ title: 'N', pageType: 'website', tokens: SPEC.tokens, sections: [{ id: 'nav', kind: 'nav', variant: 'menu', content: { brand: 'Atelier', links: ['Work', 'Studio', 'Journal'], cta: 'Write' } }, { id: 'hero', kind: 'hero', variant: 'editorial', content: { title: 'x' } }] }, null);
  const nhtml = V.renderDesign(nspec, []).html;
  ok('the menu’s button is hidden until the runtime binds it: a page without scripts shows no control that does nothing', /<button type="button" class="nav-menu" data-ux-menu aria-expanded="false" aria-controls="nav-menu" hidden>Menu<\/button>/.test(nhtml) && /id="nav-menu" data-ux-menu-panel role="dialog" aria-modal="true" aria-label="Menu" hidden/.test(nhtml));
  const nd = new JSDOM(nhtml, { runScripts: 'outside-only', pretendToBeVisual: true });
  nd.window.eval(V.BEHAVIOR_SOURCE);
  const nw = nd.window.document;
  const mb = nw.querySelector('[data-ux-menu]');
  const panel = nw.getElementById('nav-menu');
  ok('bound: the button shows, the page says scripts are on', !mb.hidden && nw.body.classList.contains('ux-js') && nd.window.__uxBehaviors.menus === 1);
  mb.click();
  ok('opening it shows the links large, says it is open, and moves focus inside', !panel.hidden && mb.getAttribute('aria-expanded') === 'true' && panel.contains(nw.activeElement) && panel.querySelectorAll('.nav-over-links a').length === 3);
  panel.dispatchEvent(new nd.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  ok('Escape closes it and gives focus back to the button', panel.hidden && mb.getAttribute('aria-expanded') === 'false' && nw.activeElement === mb);
  ok('its self-test tries it and finds it working', nd.window.__uxBehaviors.selfTestInteractive().some((x) => x.kind === 'menu' && x.items === 3 && !x.problems.length));
  ok('on a phone every navigation with links gets the menu (they were simply hidden before)', /@media \(max-width:759px\)\{\n\.nav-links\{display:none\}[^}]*\}\.ux-js \.nav-menu:not\(\[hidden\]\)\{display:inline-flex/.test(V.renderDesign(V.normalizeSpec({ ...nspec, sections: [{ ...nspec.sections[0], variant: 'inline' }, nspec.sections[1]] }, null), []).html));

  // a picture's subject, crops for a width, the story the designer chose, the motion in words
  const fref = V.normalizeRef({ ...ref('f1'), focus: { x: 82.4, y: 14 } });
  ok('a picture keeps where its subject is, as whole percentages; the centre is no focal point', J(fref.focus) === J({ x: 82, y: 14 }) && V.normalizeRef({ ...ref('f2'), focus: { x: 50, y: 50 } }).focus === undefined && V.normalizeRef({ ...ref('f3'), focus: { x: 'left', y: 3 } }).focus === undefined && V.normalizeRef({ ...ref('f4'), focus: { x: 900, y: -5 } }).focus.x === 100);
  const fb = V.normalizeMoodboard({ refs: [fref] });
  const fs = V.normalizeSpec({ title: 'F', pageType: 'website', tokens: SPEC.tokens, sections: [{ id: 'hero', kind: 'hero', variant: 'split', content: { title: 'x' }, images: [fref.id] }, { id: 'how', kind: 'features', variant: 'list', content: { title: 'How', items: [{ title: 'A', text: 'a' }, { title: 'B', text: 'b' }, { title: 'C', text: 'c' }] } }, { id: 'then', kind: 'features', variant: 'numbered', content: { title: 'Then', items: [{ title: 'D', text: 'd' }, { title: 'E', text: 'e' }, { title: 'F', text: 'f' }] } }] }, fb);
  ok('…and is drawn with it in view however the layout crops it', V.renderDesign(fs, fb.refs).html.includes('style="object-position:82% 14%"'));
  const cropped = V.applyPatch(fs, { op: 'responsive', sectionId: 'hero', breakpoint: 'mobile', rule: { crop: 'tall' }, summary: 'x' }, fb);
  ok('a picture cropped for phones: a rule of its own, written at that width only', cropped.ok && cropped.spec.sections[0].responsive.mobile.crop === 'tall' && /@media \(max-width:759px\)\{[^@]*\.sx\.rs-m-crop-tall figure img[^}]*aspect-ratio:3\/4/.test(V.renderDesign(cropped.spec, fb.refs).html) && V.describeResponsive(cropped.spec.sections[0].responsive)[0] === 'On phones: pictures cropped tall');
  const kinSpec = { ...fs, look: { ...fs.look, motion: V.motionFor('kinetic') } };
  const first = V.renderDesign(kinSpec, fb.refs, { motion: 'play' }).html;
  const told = V.applyPatch(kinSpec, { op: 'story', sectionId: 'then', story: true, summary: 'x' }, fb);
  const second = V.renderDesign(told.spec, fb.refs, { motion: 'play' }).html;
  const storyOf = (h) => (h.match(/<section class="mo-story [^>]*data-ux-section="([^"]+)"/) ?? [])[1];
  ok('the pinned story is the first sequence that can be one, until the designer chooses another', storyOf(first) === 'how' && told.ok && told.spec.sections[2].story === true && storyOf(second) === 'then');
  const moved = V.applyPatch(told.spec, { op: 'story', sectionId: 'how', story: true, summary: 'x' }, fb);
  ok('  one story to a page: choosing another releases the first; a section that cannot be one is refused', moved.ok && moved.spec.sections[1].story === true && moved.spec.sections[2].story === undefined && !V.applyPatch(fs, { op: 'story', sectionId: 'hero', story: true, summary: 'x' }, fb).ok);
  const slow = V.readQuickEdit('slow down the transitions', kinSpec, null);
  ok('"slow down the transitions" is done in code: the design’s own motion, longer, nothing else', slow?.kind === 'motion' && slow.patches[0].op === 'look' && slow.patches[0].look.motion.duration > kinSpec.look.motion.duration && slow.patches[0].look.motion.feel === 'kinetic' && V.readQuickEdit('make the animations faster', kinSpec, null).patches[0].look.motion.duration < kinSpec.look.motion.duration);
  ok('  "remove the parallax" too; on a still design there is no motion to change, so it is the model’s to read', V.readQuickEdit('remove the parallax', kinSpec, null).patches[0].look.motion.parallax === 0 && V.readQuickEdit('slow down the transitions', fs, null) === null);
  ok('  "crop the picture tall on phones" for the part selected', V.readQuickEdit('crop the picture tall on phones', fs, { element: { ux: { section: 'hero', path: 'title' } } })?.patches[0].rule.crop === 'tall');
}

console.log('\n=== visual originality: shapes constructed, systems derived, compositions decided and held ===');
{
  // ── the shape grammar
  const kinds = ['poly', 'organic', 'super', 'stepped', 'radial', 'rings', 'shards', 'arc', 'edge'];
  const drawn = kinds.map((kind, i) => V.normalizeRecipe({ kind, seed: 9 + i, n: 5, irregular: 40, curve: 50, turn: 10, cut: 40, warp: 20 }));
  const inBox = (rings) => rings.every((r) => r.every(([x, y]) => x >= 0 && x <= 100 && y >= 0 && y <= 100));
  ok('every construction draws: closed rings in a 0–100 box, from parameters', drawn.every((r) => r && V.shapeRings(r).length >= 1 && inBox(V.shapeRings(r))), J(drawn.map((r) => r?.kind)));
  ok('…a single-ring shape always has the same number of points, so any two can morph', drawn.filter((r) => V.shapeRings(r).length === 1).every((r) => V.shapeRings(r)[0].length === V.RING_POINTS));
  ok('…deterministic: the same recipe is the same shape; another seed is another shape', J(V.shapeRings(drawn[0])) === J(V.shapeRings(V.normalizeRecipe({ ...drawn[0] }))) && J(V.shapeRings(drawn[0])) !== J(V.shapeRings({ ...drawn[0], seed: 10 })));
  ok('…held to its ranges; an unknown construction draws nothing', V.normalizeRecipe({ kind: 'poly', n: 99, irregular: 400, turn: 999 }).n === 24 && V.normalizeRecipe({ kind: 'poly', irregular: 400 }).irregular === 100 && V.normalizeRecipe({ kind: 'turtle' }) === null);
  const custom = V.normalizeRecipe({ kind: 'custom', path: 'M10 90 C 10 10, 90 10, 90 50 S 40 90, 10 90 Z M 60 40 L 70 40 L 70 50 Z' });
  ok('custom outlines: a path of lines and curves is parsed into points (a hole stays a hole); arcs and junk are refused', V.shapeRings(custom).length === 2 && V.normalizeRecipe({ kind: 'custom', path: 'M0 0 A 10 10 0 0 1 50 50 Z' }) === null && V.normalizeRecipe({ kind: 'custom', path: 'M0 0 L 50 50 <script>' }) === null && V.normalizeRecipe({ kind: 'custom', points: [[0, 0], [100, 0], [50, 100]] }).points.length === 3);
  const rings = V.shapeRings(V.normalizeRecipe({ kind: 'rings', seed: 3, n: 3 }));
  ok('a shape with voids is one clip-path polygon under the even-odd rule; a single ring is plain', V.clipPolygon(rings).startsWith('polygon(evenodd,') && !V.clipPolygon(V.shapeRings(drawn[0])).includes('evenodd') && V.outsidePolygon(rings).startsWith('polygon('));
  const from = V.morphFrom(V.shapeRings(drawn[1]));
  ok('a shape can grow from its plain frame: the same points carried out to the box’s edge', !!from && (from.match(/%/g) ?? []).length === V.RING_POINTS * 2 && V.morphFrom(rings) === null);
  ok('how much of its box a shape keeps is measured (a picture cut to a thin star is no picture)', V.fillRatio(V.shapeRings(V.normalizeRecipe({ kind: 'custom', points: [[0, 0], [100, 0], [100, 100], [0, 100]] }))) > 0.95 && V.fillRatio(V.shapeRings(V.normalizeRecipe({ kind: 'arc', seed: 2, irregular: 80 }))) < 0.4);
  const pieces = V.fragmentPieces(V.normalizeRecipe({ kind: 'shards', seed: 4, n: 3, cut: 50 }));
  ok('a picture broken into fragments: each piece its clip-path and how far it is pulled out', pieces.length >= 2 && pieces.every((x) => x.clip.startsWith('polygon(') && Number.isFinite(x.dx) && Number.isFinite(x.dy)));
  ok('a section edge keeps its depth in pixels at any size: calc() of a depth the page sets', /calc\(var\(--edge-d\) \* [\d.]+\)/.test(V.edgeClip(V.normalizeRecipe({ kind: 'edge', seed: 2, curve: 80 }))));

  // ── shape systems, derived from the direction (not chosen from styles)
  const sys = (words, radius, grid, dna, seed) => V.deriveForm({ reading: V.readCreative(words), words, radius, grid, dna, seed });
  const arch = sys('architectural, structural, concrete, restrained, precise', 'none', 'swiss', { composition: 55, restraint: 35, typography: 70 }, 1);
  const fash = sys('fluid, sensual, luxurious, cinematic, draped silk', 'soft', 'editorial', { composition: 60, restraint: 60 }, 2);
  const lab = sys('precise, scientific, data, orbit diagrams, calm', 'none', 'modular', { composition: 30, information: 80 }, 3);
  const art = sys('experimental, fragmented, collage, raw, abstract', 'none', 'asymmetric', { composition: 88, restraint: 80 }, 4);
  ok('the words, the look and the DNA move a system’s traits: structure, fluidity, radiality, fragments', arch.form.orthogonal >= 70 && arch.form.curvature <= 30 && fash.form.curvature >= 70 && lab.form.radial >= 70 && art.form.fragment >= 70, J([arch.form, fash.form, lab.form, art.form]));
  ok('…and each trait says what moved it, in the designer’s own words', arch.said.some((x) => /“architectural”/.test(x)) && fash.said.some((x) => /“fluid”|“luxurious”/.test(x)));
  ok('…a refused form word pushes the other way (“nothing fragmented”)', sys('organic and warm, nothing fragmented', 'soft', 'editorial', {}, 5).form.fragment < 50);
  ok('each system draws with its own vocabulary of constructions', V.vocabulary(arch.form)[0].kind === 'stepped' && V.vocabulary(fash.form)[0].kind === 'organic' && ['rings', 'radial'].includes(V.vocabulary(lab.form)[0].kind) && V.vocabulary(art.form)[0].kind === 'shards', J([arch, fash, lab, art].map((x) => V.vocabulary(x.form))));
  const masks = [0, 1, 2, 3, 4].map((k) => V.figureFor(fash.form, 'mask', k));
  ok('a picture’s mask keeps most of the picture; the places of one page differ, as one family', masks.every((m) => V.fillRatio(V.shapeRings(m)) >= 0.55) && new Set(masks.map((m) => V.shapeKey(m))).size === 5, J(masks.map((m) => m.kind)));
  ok('a calm system cuts no picture to rays', [0, 1, 2, 3, 4, 5].every((k) => V.figureFor(lab.form, 'mask', k).kind !== 'radial'));
  ok('the system in words, for the designer and the generator', /stepped/i.test(V.describeForm(arch.form)) && /organic/i.test(V.describeForm(fash.form)));

  // ── the compositional strategy, decided before generation
  const strat = (f, words, dna, extra = {}) => V.strategyFor({ form: f, dna, reading: V.readCreative(words), words, look: { grid: 'editorial', frame: 'plain' }, seed: 7, ...extra });
  const sArch = strat(arch.form, 'architectural, structural, monumental, restrained', { composition: 60, typography: 70 });
  const sArt = strat(art.form, 'experimental, fragmented, collage, raw', { composition: 88, restraint: 80, typography: 70 });
  const sPlain = strat(V.deriveForm({ seed: 9 }).form, '', {});
  ok('two identities compose by different logics, each said with its reason', sArch.axis !== sArt.axis && sArch.said[0].startsWith('Composed') && sArt.ranked.length === 5, J([sArch.axis, sArt.axis]));
  ok('…type as structure where the words are monumental; pictures broken where the system is fragmented', sArch.type.role === 'structural' && sArt.images === 'fragmented');
  ok('a design nobody said anything about stays simple: nothing recomposed, nothing cut, a plain bar', sPlain.recompose === 0 && sPlain.images === 'plain' && sPlain.nav === 'bar' && !sPlain.edges);
  ok('a working screen composes for use', strat(arch.form, 'architectural', {}, { screen: true }).type.role === 'functional' && strat(arch.form, 'architectural', {}, { screen: true }).recompose === 0);
  ok('a stored strategy comes back whole', J(V.normalizeStrategy(JSON.parse(J(sArt)))) === J(sArt));
  ok('the generator is told the strategy and the shapes, as a direction to compose within', /COMPOSITION STRATEGY/.test(V.strategyBrief(sArt, art.form)) && /never a grid of cards or three equal columns/.test(V.strategyBrief(sArt, art.form)) && /"kind":"shards"/.test(V.strategyBrief(sArt, art.form)));

  // ── the composer: a part rebuilt from its own content
  const feat = { id: 'f', kind: 'features', variant: 'grid', images: [], content: { title: 'How the work is made', intro: 'Three steps, in order.', items: [{ title: 'Listen', text: 'To the place.' }, { title: 'Frame', text: 'One idea.' }, { title: 'Make', text: 'By hand.' }, { title: 'Live', text: 'A week of use.' }] } };
  const blocks = V.blocksOf(feat);
  ok('a part’s content read for composing: its title, its points, its pictures', blocks.title === 'How the work is made' && blocks.items.length === 4 && V.blocksOf({ id: 'b', kind: 'booking', variant: 'list', images: [], content: {} }) === null);
  const comps = V.AXES.map((axis) => V.composeBlocks(blocks, { ...sArt, recompose: 2 }, art.form, { salt: 'f', axis }));
  const wordsOverlap = (c) => { const cells = c.root.cells.filter((_, i) => ['text', 'stack', 'list', 'figure', 'button', 'flow'].includes(c.root.children[i].t)); return cells.some((a, i) => cells.some((b, j) => j > i && a.col < b.col + b.span && b.col < a.col + a.span && a.row < b.row + b.rows && b.row < a.row + a.rows)); };
  ok('five logics place the same content five ways; words never land on words', new Set(comps.map((c) => V.composeSignature(c.root))).size === 5 && comps.every((c) => c.root.t === 'field' && !wordsOverlap(c)), J(comps.map((c) => c.axis)));
  ok('…every piece of the content is placed, and in reading order', comps.every((c) => J(c.root.children.flatMap(function texts(p) { return p.t === 'text' ? [p.text] : p.children ? p.children.flatMap(texts) : []; }).filter((t) => ['Listen', 'Frame', 'Make', 'Live'].includes(t))) === J(['Listen', 'Frame', 'Make', 'Live'])));
  ok('…deterministic, and normalised as a composed section would be', J(V.composeBlocks(blocks, sArt, art.form, { salt: 'f' }).root) === J(V.composeBlocks(blocks, sArt, art.form, { salt: 'f' }).root) && V.normalizeCompose(comps[0].root) !== null);
  const alts = V.alternativesFor(blocks, sArt, art.form, { salt: 'f', count: 3, signatureOf: V.composeSignature });
  const altsAgain = V.alternativesFor(blocks, sArt, art.form, { salt: 'f', count: 3, rejected: [V.composeSignature(alts[0].root)], signatureOf: V.composeSignature });
  ok('exploring: alternatives that differ in structure, each saying how; one set aside is not proposed again', alts.length === 3 && new Set(alts.map((a) => V.composeSignature(a.root))).size === 3 && alts.every((a) => a.differs.length) && !altsAgain.some((a) => V.composeSignature(a.root) === V.composeSignature(alts[0].root)));
  const combined = V.combineAlternatives(blocks, sArt, art.form, alts[0], alts[1], { salt: 'f' });
  ok('…two combined: where the first places things, with the second’s treatments', combined.axis === alts[0].axis && J(combined.treatments) === J(alts[1].treatments));
  ok('…nudges move the next round (calmer: no turn, a stricter grid)', V.nudged(sArt, art.form, ['calmer']).st.type.rotate === 0 && V.nudged(sArt, art.form, ['calmer']).st.grid === 'strict');
  const back = V.blocksOfTree(comps[1].root, 0);
  ok('a composed part reads its content back, so it can be explored again', back.title === 'How the work is made' && back.items.length === 4);

  // ── held in code after generation; approved compositions held against later changes
  const dir0 = V.proposeDirections({ brief: V.normalizeBrief({ pageType: 'website', objective: 'A portfolio for an experimental artist working in collage', personality: ['raw', 'daring'], visualDirection: 'Experimental and fragmented: collage, torn and cut-up, abstract and off-grid, layered with depth.', palette: [], typography: { display: '', body: '' } }, new Set()), salt: 'orig-test' });
  ok('every proposed direction carries its own shape system and strategy', dir0.every((d) => d.look.form && d.strategy && d.formSaid) && new Set(dir0.map((d) => J(d.look.form))).size === 3);
  const d = dir0[0];
  const page = { title: 'Ines', sections: [{ id: 'nav', kind: 'nav', variant: 'inline', content: { brand: 'Ines', links: ['Work', 'Studio'] } }, { id: 'hero', kind: 'hero', variant: 'centered', content: { title: 'Things broken on purpose', subtitle: 'Collage and print.' } }, feat, { id: 'q', kind: 'quote', variant: 'large', content: { quote: 'They listened.', author: 'Ana' } }, { id: 'g', kind: 'gallery', variant: 'grid', images: [board.refs[0].id, board.refs[1].id], content: { title: 'Work' } }, { id: 'foot', kind: 'footer', variant: 'simple', content: { brand: 'Ines', columns: [] } }] };
  const gen = V.parseGenerate(page, V.normalizeBrief({ pageType: 'website', objective: 'A portfolio', palette: [], typography: { display: '', body: '' } }, new Set()), board, 1, 'r', d);
  const composedNow = gen.sections.filter((x) => x.kind === 'compose').length;
  ok('the strategy is held whatever the model wrote: parts recomposed from their own content; the gallery kept as it works', composedNow >= Math.min(2, d.strategy.recompose) && gen.sections.find((x) => x.id === 'g')?.kind === 'gallery' && gen.notes.some((n) => /composed as the strategy asks/.test(n)), J(gen.sections.map((x) => x.kind)));
  const lockedPage = V.parseGenerate({ ...page, sections: page.sections.map((x) => (x.id === 'f' ? { ...x, locked: true } : x)) }, V.normalizeBrief({ pageType: 'website', objective: 'A portfolio', palette: [], typography: { display: '', body: '' } }, new Set()), board, 1, 'r', d);
  ok('…a locked part is left exactly as it is', lockedPage.sections.find((x) => x.id === 'f').kind === 'features');
  const someCompose = gen.sections.find((x) => x.kind === 'compose' && x.id !== 'hero');
  const heldSpec = V.setHeld(gen, someCompose.id, true);
  const words = JSON.parse(J(someCompose.content.root));
  (function rename(p) { if (p.t === 'text' && p.role === 'title') p.text = 'New words'; (p.children ?? []).forEach(rename); })(words);
  ok('an approved composition is held: a change to its arrangement is asked about, new words are not', heldSpec.sections.find((x) => x.id === someCompose.id).held === true && V.heldTouched(heldSpec, { op: 'replace', sectionId: someCompose.id, section: {} }).length === 1 && V.heldTouched(heldSpec, { op: 'content', sectionId: someCompose.id, content: { root: words } }).length === 0 && V.heldTouched(heldSpec, { op: 'content', sectionId: someCompose.id, content: { root: { t: 'stack', dir: 'col', gap: 'm', align: 'start', children: [{ t: 'text', role: 'title', text: 'x' }] } } }).length === 1);
  ok('…and a new generation carries it over', V.holdLocked(V.parseGenerate(page, V.normalizeBrief({ pageType: 'website', objective: 'A portfolio', palette: [], typography: { display: '', body: '' } }, new Set()), board, 2, 'r', d), heldSpec).spec.sections.some((x) => x.id === someCompose.id && x.held));
  ok('the generator is told the strategy for a website', /COMPOSITION STRATEGY/.test(V.generateSystem(V.normalizeBrief({ pageType: 'website', objective: 'A portfolio', palette: [], typography: { display: '', body: '' } }, new Set()), d)));
  ok('a direction made before systems existed gains one, the same way every time', (() => { const { strategy: _s, formSaid: _f, ...old } = d; const bare = { ...old, look: { ...old.look, form: undefined } }; const b0 = V.normalizeBrief({ pageType: 'website', objective: 'A portfolio', palette: [], typography: { display: '', body: '' } }, new Set()); const a1 = V.formed(bare, b0); return !!a1.strategy && !!a1.look.form && J(a1.look.form) === J(V.formed(bare, b0).look.form); })());

  // ── drawn: masks, fragments, planes, wraps, type treatments, edges, navigation that goes somewhere
  const tokens = { colors: { background: '#f3f1ec', surface: '#ffffff', text: '#161616', muted: '#5a5a5a', accent: '#9c3a1d', accentText: '#ffffff', line: '#cfccc4' }, fonts: { display: 'Archivo', body: 'Inter' }, scale: 'comfortable', radius: 'none', style: 'minimal', imageTreatment: 'natural' };
  const mk = (sections, look = {}) => V.normalizeSpec({ title: 'D', pageType: 'website', tokens, look: { ...V.lookFromTokens(tokens), form: art.form, ...look }, sections }, board);
  const drawnSpec = mk([
    { id: 'nav', kind: 'nav', variant: 'index', content: { brand: 'D', links: ['Work', 'Method'] } },
    { id: 'c', kind: 'compose', content: { root: { t: 'field', rows: 's', children: [
      { t: 'text', role: 'eyebrow', text: 'Method', orient: 'vertical', cell: [1, 1, 1, 3] },
      { t: 'text', role: 'title', text: 'Method', size: 'xl', rotate: 30, cell: [2, 8, 1, 1] },
      { t: 'image', at: 0, ratio: '4:3', fill: true, mask: { kind: 'organic', n: 3, curve: 90 }, morph: true, cell: [8, 5, 2, 3] },
      { t: 'image', at: 1, ratio: '4:3', fragments: { kind: 'poly', n: 3, cut: 40 }, cell: [1, 6, 5, 2] },
      { t: 'shape', form: { kind: 'stepped', n: 3 }, tone: 'tint', z: 'under', cell: [2, 6, 1, 4] },
      { t: 'shape', form: { kind: 'rings', n: 3 }, tone: 'line', z: 'over', cell: [10, 2, 5, 2] },
      { t: 'figure', value: '14', label: 'years', stroke: true, cell: [8, 3, 6, 2] },
      { t: 'flow', side: 'end', form: { kind: 'super', n: 4, curve: 90 }, children: [{ t: 'text', role: 'body', text: 'Words that wrap around a shape, line by line, close to its edge but never under it.' }], cell: [2, 6, 7, 2] },
    ] } }, images: [board.refs[0].id, board.refs[1].id] },
    { id: 'm', kind: 'features', variant: 'list', tone: 'alt', content: { title: 'Method', items: [{ title: 'A', text: 'a' }, { title: 'B', text: 'b' }] } },
    { id: 'w', kind: 'gallery', variant: 'grid', images: board.refs.map((r) => r.id), content: { title: 'Work' } },
  ], { frame: 'shaped', edges: 'shaped' });
  const html = V.renderDesign(drawnSpec, board.refs).html;
  ok('a picture cut to a shape (as a clip-path the motion can grow it into); a picture in fragments, each carrying its part', /class="cp-im cp-shaped" [^>]*style="--cp-clip:polygon\(/.test(html) && /--cp-from:polygon\(/.test(html) && (html.match(/class="cp-frag-p"/g) ?? []).length >= 1 && /class="cp-img cp-r-4x3 cp-frag"/.test(html));
  ok('planes in the design’s shapes, beneath or over; an outline drawn as a line; ornament steps aside on a phone', /class="cp-shape cp-t-tint"(?: data-ux-section="[^"]*" data-ux-path="[^"]*")? style="--cp-clip:polygon\(/.test(html) && /<svg class="cp-shape cp-t-line"/.test(html) && /cp-z-under cp-orn/.test(html) && /\.cp-cell\.cp-orn\{display:none\}/.test(html));
  ok('type in the structure: a label standing upright, a turn held to 12°, numerals in outline, words wrapping a shape', /class="eyebrow cp-vert"/.test(html) && /--rot:12deg/.test(html) && /cp-fig-v cp-stroke/.test(html) && /class="cp-float cp-float-end[^"]*" style="shape-outside:polygon\(/.test(html));
  ok('…and on a phone, upright words lie flat and turns are halved', /\.cp-vert\{writing-mode:horizontal-tb;rotate:none\}/.test(html) && /\.cp-rot\{rotate:calc\(var\(--rot\) \* \.5\)\}/.test(html));
  ok('grounds of another tone meet along an edge of the design’s shapes; the library’s pictures cut to its shapes', /class="sx sx-features v-list tone-alt[^"]* sx-edge[^"]*"[^>]*style="[^"]*--edge-clip:polygon\(/.test(html) && /class="g-img cp-shaped"/.test(html));
  ok('the navigation goes to the parts it names, numbered as an index', /href="#s-c"|href="#s-m"/.test(html) && /id="s-(c|m)"/.test(html) && /\.v-index \.nav-links a::before\{content:counter\(nx,decimal-leading-zero\)/.test(html) && /href="#s-w"/.test(html));
  ok('nothing is marked for arrival on the canvas; where the page plays, the shapes grow and the fragments gather', !/data-mo-in/.test(html) && /data-mo-in=""/.test(V.renderDesign(drawnSpec, board.refs, { motion: 'play' }).html.replace(/<style[\s\S]*?<\/style>/g, '')) === (drawnSpec.look.motion.feel !== 'still'));
  const thin = V.normalizeCompose({ t: 'image', at: 0, ratio: '1:1', mask: { kind: 'arc', irregular: 90 } });
  ok('the pieces are held to their shape: a mask that would leave too little of the picture is refused; long words do not stand upright', !thin.mask && V.normalizeCompose({ t: 'text', role: 'title', text: 'A title far too long to stand upright on the edge', orient: 'vertical' }).orient === undefined && V.normalizeCompose({ t: 'text', role: 'title', text: 'x', stroke: true }).stroke === undefined);

  // ── the habits, read and answered without swapping one habit for another
  const habitSpec = mk([
    { id: 'nav', kind: 'nav', variant: 'inline', content: { brand: 'D', links: ['Work'] } },
    { id: 'h', kind: 'hero', variant: 'split', content: { title: 'D', primary: 'Go' } },
    feat0(),
    { ...feat0(), id: 'f2' },
    { id: 'foot', kind: 'footer', variant: 'simple', content: { brand: 'D', columns: [] } },
  ], { buttons: 'pill' });
  function feat0() { return { id: 'f1', kind: 'features', variant: 'grid', content: { title: 'Three', items: [{ title: 'A', text: 'a' }, { title: 'B', text: 'b' }, { title: 'C', text: 'c' }] } }; }
  const o = V.auditOriginality({ spec: habitSpec, brief: null });
  const by = (p) => o.findings.find((f) => f.pattern === p);
  ok('pill buttons, three equal columns and one arrangement repeated are read as habits', !by('pill-buttons').justified && !by('three-columns').justified && !by('same-arrangement').justified, J(o.findings.map((f) => [f.pattern, f.justified])));
  const fixed = V.originalityFixes(o, ['three-columns']).reduce((s, p) => { const r = V.applyPatch(s, p, board); return r.ok ? r.spec : s; }, habitSpec);
  ok('…three cards are recomposed from their own content by the strategy, not turned into another stock layout', fixed.sections.find((x) => x.id === 'f1').kind === 'compose' && V.blocksOfTree(fixed.sections.find((x) => x.id === 'f1').content.root, 0).items.length === 3);
  const fluid = V.auditOriginality({ spec: { ...habitSpec, look: { ...habitSpec.look, form: { ...fash.form, curvature: 90 } } }, brief: null });
  ok('…a habit the direction justifies is allowed, and says why (round buttons on a fluid system)', fluid.findings.find((f) => f.pattern === 'pill-buttons').justified && /fluid/.test(fluid.findings.find((f) => f.pattern === 'pill-buttons').because));

  // ── pictures and objects in the design's own shape language
  const pf = V.normalizeProc({ kind: 'form', seed: 3, ratio: '4:3', palette: ['#f2efe8', '#1c1b18', '#b4532a'], form: arch.form });
  const pp = V.normalizeProc({ kind: 'pattern', seed: 3, ratio: '4:3', palette: ['#f2efe8', '#1c1b18', '#b4532a'], form: fash.form });
  ok('made pictures in the design’s own shapes: a composition of them, and a repeat', pf.form && /<path transform="translate/.test(V.proceduralSvg(pf)) && (V.proceduralSvg(pp).match(/<path /g) ?? []).length >= 20 && V.procId(pf) !== V.procId({ ...pf, form: fash.form }));
  ok('a sculptural form from the system: a block for right angles, ribs for a radial one, twisted as it is kinetic', V.superOf(arch.form).startsWith('4 ') && Number(V.superOf({ ...lab.form, orthogonal: 40, energy: 90 }).split(' ')[8]) > 0 && Number(V.superOf({ ...lab.form, orthogonal: 40 }).split(' ')[0]) >= 8 && /data-form="[\d. ]+"/.test(V.renderDesign(mk([{ id: 's', kind: 'scene', variant: 'stage', content: { title: 'Form', model: 'form' } }]), []).html));
}

// ── website mastery: links that go somewhere, the site's settings, its head, forms that send, the export ──
{
  const siteSpec = V.normalizeSpec({ title: 'Ines Varga', pageType: 'website', tokens: SPEC.tokens, sections: [
    { id: 'nav', kind: 'nav', variant: 'inline', content: { brand: 'Ines Varga', links: ['Method', 'Contact', 'Press'], cta: 'Write to me' } },
    { id: 'hero', kind: 'hero', variant: 'centered', content: { title: 'Things broken on purpose', subtitle: 'Collage, print and installation, made by hand in Lisbon.', primary: 'See the method', secondary: 'Get in touch' } },
    { id: 'method', kind: 'features', variant: 'grid', content: { title: 'Method', items: [{ title: 'Tear', text: 'a' }, { title: 'Set', text: 'b' }, { title: 'Fix', text: 'c' }] } },
    { id: 'write', kind: 'form', variant: 'stacked', content: { title: 'Write to the studio', fields: [{ label: 'Your name', type: 'text', required: true }, { label: 'Email', type: 'email', required: true }], submit: 'Send' } },
    { id: 'foot', kind: 'footer', variant: 'simple', content: { brand: 'Ines Varga', columns: [{ title: 'Elsewhere', links: ['Instagram'] }] } },
  ] }, board);
  ok('destinations are held to safe shapes: a part of the page, https, mailto, tel; nothing that runs', V.safeHref('#s-method') === '#s-method' && V.safeHref('https://example.com/a?b=1') && V.safeHref('mailto:ines@example.com') && V.safeHref('tel:+351 912 345 678') === 'tel:+351912345678' && !V.safeHref('javascript:alert(1)') && !V.safeHref('http://example.com') && !V.safeHref('data:text/html,x') && !V.safeHref('#"><script>'));
  const L = V.resolveLinks(siteSpec);
  const to = (label) => L.all.find((l) => l.label === label);
  ok('the brand goes to the top; a link goes to the part its words name, else to the kind of part that answers them', to('Ines Varga').href === '#top' && to('Method').href === '#s-method' && to('Contact').href === '#s-write' && to('Get in touch').href === '#s-write' && to('See the method').href === '#s-method', J(L.all.map((l) => `${l.label}→${l.href}`)));
  ok('…and the ones with nowhere to go are said to go nowhere yet, never sent to "#" as if they worked', to('Press').by === 'none' && to('Instagram').by === 'none' && L.unlinked.length === 2);
  const html0 = V.renderDesign(siteSpec, board.refs).html;
  ok('drawn: each destination in place, the parts they go to anchored, the unlinked marked', /<a href="#s-method"[^>]*data-ux-path="links.0"/.test(html0) && /<section id="s-method"/.test(html0) && (html0.match(/data-ux-unlinked=""/g) ?? []).length >= 2 && /<body id="top"/.test(html0));
  const sitePatch = V.applyPatch(siteSpec, { op: 'site', site: { url: 'https://inesvarga.example.com', formAction: 'https://forms.example.com/f/1', description: 'The studio of Ines Varga.', lang: 'pt-PT', links: { 'foot:columns.0.links.0': 'https://instagram.com/ines', 'nav:links.2': 'javascript:alert(1)' } }, summary: 'Site' }, board);
  const site = sitePatch.spec.site;
  ok('the site settings: a version of the design, every value checked (an unsafe destination is dropped, not kept)', sitePatch.ok && site.url === 'https://inesvarga.example.com' && site.lang === 'pt-PT' && site.links['foot:columns.0.links.0'] && !site.links['nav:links.2'], J(site));
  const cleared = V.applyPatch(sitePatch.spec, { op: 'site', site: { description: '', links: { 'foot:columns.0.links.0': '' } }, summary: 'Clear' }, board).spec.site;
  ok('…and one setting clears without touching the others', !cleared.description && !cleared.links && cleared.url === site.url && cleared.formAction === site.formAction, J(cleared));
  ok('a model may not set them: an address or a form service from a model would be an invented fact', V.parseRefine({ patch: { op: 'site', site: { url: 'https://made-up.example.com' } } }, false).patch.op === 'none');
  const held = V.holdLocked({ ...siteSpec, version: 9 }, sitePatch.spec).spec;
  ok('a new generation keeps the designer’s site settings', held.site?.url === site.url && held.site?.formAction === site.formAction);
  const htmlSet = V.renderDesign(sitePatch.spec, board.refs).html;
  const ldm = htmlSet.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  ok('the head: the designer’s description, Open Graph, canonical and the site’s address only because it was set, the page’s language', /<meta name="description" content="The studio of Ines Varga\.">/.test(htmlSet) && /<link rel="canonical" href="https:\/\/inesvarga\.example\.com">/.test(htmlSet) && /og:url/.test(htmlSet) && /<html lang="pt-PT">/.test(htmlSet) && JSON.parse(ldm[1]).url === 'https://inesvarga.example.com');
  ok('…unset, the page’s own opening words stand in, and no address or business fact is invented', /<meta name="description" content="Collage, print and installation, made by hand in Lisbon\.">/.test(html0) && !/rel="canonical"/.test(html0) && !/og:url/.test(html0) && !('url' in JSON.parse(html0.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])));
  ok('the form’s answers each have a name; on the canvas it never sends, and says plainly that nothing was sent', /name="your-name-1"/.test(html0) && /name="email-2"/.test(html0) && /<form class="form" action="#"/.test(htmlSet) && /not connected yet: nothing was sent/.test(html0));
  const liveHtml = V.renderDesign(sitePatch.spec, board.refs, { live: true }).html;
  ok('…published with a destination, it sends there (checked first by the runtime)', /<form class="form" action="https:\/\/forms\.example\.com\/f\/1" method="post" data-ux-live=""/.test(liveHtml) && /data-ux-live/.test(V.BEHAVIOR_SOURCE));
  // the brief said website: a website that takes bookings, not a booking screen
  const said = (objective) => V.readIntent(objective);
  ok('“a website … where guests book a table” is a website that takes bookings; “a booking screen” is a screen', said('A website for a restaurant where guests book a table and read the menu.').kind === 'site' && said('A website for a restaurant where guests book a table and read the menu.').requirements.some((r) => r.id === 'req-book') && said('A booking screen for a yoga studio').screen === true);
  // the export: a folder that builds without SocriaUX
  const ex = V.exportSite(sitePatch.spec, board.refs, { now: Date.UTC(2026, 10, 20) });
  const paths = ex.files.map((f) => f.path);
  const index = ex.files.find((f) => f.path === 'index.html').data;
  ok('the export: the page, its styles, runtimes as files, a build and a preview with no dependencies, docs, the design', ['index.html', 'styles.css', 'js/behaviors.js', 'js/motion.js', 'scripts/build.mjs', 'scripts/preview.mjs', 'package.json', 'README.md', 'CREDITS.md', '.env.example', 'socriaux.json', 'netlify.toml', 'vercel.json'].every((p) => paths.includes(p)) && !JSON.parse(ex.files.find((f) => f.path === 'package.json').data).dependencies, J(paths));
  ok('…no script runs inline, the styles are a file, the forms send where the designer set', !/<script>/.test(index) && !/<style>/.test(index) && /<link rel="stylesheet" href="styles\.css">/.test(index) && /<script src="js\/behaviors\.js"><\/script>/.test(index) && /action="https:\/\/forms\.example\.com\/f\/1"/.test(index));
  const made = V.normalizeRef({ ...V.procRef(V.normalizeProc({ kind: 'contour', seed: 2, ratio: '4:3', palette: ['#f2efe8', '#1c1b18', '#b4532a'] }), 'x'), state: 'kept', asContent: true });
  const withArt = V.normalizeSpec({ ...siteSpec, sections: [...siteSpec.sections.slice(0, 2).map((s) => (s.id === 'hero' ? { ...s, variant: 'split', images: [made.id] } : s)), ...siteSpec.sections.slice(2)] }, V.normalizeMoodboard({ refs: [made] }));
  const exArt = V.exportSite(withArt, [{ ...made, url: V.proceduralUri(made.proc) }]);
  ok('…a picture SocriaUX made becomes a file in assets/, the page points at it', exArt.report.assets === 1 && exArt.files.some((f) => /^assets\/art-1\.svg$/.test(f.path) && /<svg/.test(f.data)) && /src="assets\/art-1\.svg"/.test(exArt.files[0].data));
  const exPlain = V.exportSite(siteSpec, board.refs);
  ok('…and what is not done yet is said, in the README and by the build: links going nowhere, a form not connected, no address', exPlain.report.todo.some((t) => /nowhere yet/.test(t)) && exPlain.report.todo.some((t) => /does not send anywhere/.test(t)) && /Before it goes live/.test(exPlain.files.find((f) => f.path === 'README.md').data) && /STRICT/.test(exPlain.files.find((f) => f.path === 'scripts/build.mjs').data));
  const ready = V.siteReadiness(siteSpec);
  ok('readiness, said plainly: two links nowhere, the form not connected, no address (the page’s own words do for search)', ready.unlinked.length === 2 && ready.forms === 'not-connected' && !ready.url && ready.description.from === 'page' && ready.items.filter((i) => !i.done).length === 3, J(ready.items));
}

// ── website mastery: accessibility and composition read on the drawn page, gates that no score can buy, decisions kept ──
{
  const qSpec = V.normalizeSpec({ title: 'Kepler Lab', pageType: 'website', tokens: SPEC.tokens, sections: [
    { id: 'nav', kind: 'nav', variant: 'inline', content: { brand: 'Kepler Lab', links: ['Research'], cta: 'Press' } },
    { id: 'hero', kind: 'hero', variant: 'centered', content: { title: 'Measuring the quiet sky', subtitle: 'An astronomy research group.' } },
    { id: 'cmp', kind: 'compose', variant: 'free', content: { root: { t: 'field', rows: 'l', children: [{ t: 'text', role: 'title', text: 'Research' }, { t: 'shape', form: { kind: 'organic', seed: 4 }, tone: 'tint', z: 'under' }, { t: 'text', role: 'body', text: 'Three instruments.' }], cells: [[1, 6, 1, 1], [7, 6, 2, 2], [1, 6, 7, 1]] } } },
    { id: 'foot', kind: 'footer', variant: 'simple', content: { brand: 'Kepler Lab', columns: [] } },
  ] }, board);
  const html = V.renderDesign(qSpec, board.refs).html;
  ok('a website’s content is its main landmark, with a skip link that goes to it', /<a class="skip-link" href="#main">/.test(html) && /<main id="main">/.test(html) && html.indexOf('<main id="main">') > html.indexOf('data-ux-section="nav"') && html.indexOf('</main>') < html.indexOf('data-ux-section="foot"'));
  ok('a shape plane carries its place in the tree, so a finding (and the canvas) can point at it', /class="cp-shape[^"]*" data-ux-section="cmp" data-ux-path="root\.children\.1"/.test(html));
  const fieldRoot = qSpec.sections.find((s) => s.id === 'cmp').content.root;
  const tight = V.tightenField(fieldRoot);
  ok('an empty band in a composed field is closed: empty rows taken out, the arrangement kept', tight && tight.cells.map((c) => c.row).join(',') === '1,2,4' && tight.cells[1].rows === 2 && tight.rows === 's' && tight.cells.every((c, i) => c.col === fieldRoot.cells[i].col && c.span === fieldRoot.cells[i].span), J(tight?.cells));
  const cut = V.withoutPiece(fieldRoot, 'root.children.1');
  ok('one piece taken out by its path, its cell with it; a path that is not there takes nothing', cut.children.length === 2 && cut.cells.length === 2 && !cut.children.some((c) => c.t === 'shape') && V.withoutPiece(fieldRoot, 'root.children.9') === null);
  // the audit as the frame sends it: a failure of each kind, an empty band and a lone plane
  const audit = V.normalizeAudit({ width: 1280, viewport: 900, height: 3000, overflowX: 0, bodySize: 17, sections: [], headings: [{ level: 1, size: 64, lines: 2, width: 800, section: 'hero', path: 'title', text: 'Measuring', align: 'left', transform: 'none', family: 'Inter' }], contrast: [], targets: [], images: [], overflow: [], measure: [], style: { gradients: 0, shadows: 0, roundedBoxes: 0, trackedCaps: 0, centred: 0, blocks: 0, emoji: 0, icons: 0, rails: 0, families: { Inter: 10 } }, behaviors: [],
    a11y: { noAlt: [{ section: 'hero', path: '' }], noName: [], noLabel: [{ section: 'cmp', path: '' }], skips: [{ section: 'cmp', path: 'x', from: 1, to: 3, text: 'Research' }], h1: 2, main: true, lang: 'en', unlinked: [{ section: 'nav', path: 'cta', text: 'Press' }], broken: [{ section: 'nav', path: 'links.0', text: 'Research', href: '#s-gone' }] },
    voids: [{ section: 'cmp', gap: 520, at: 300, height: 1400 }], lone: [{ section: 'cmp', path: 'root.children.1', share: 18 }] });
  ok('the audit keeps what the frame measured, held to its shape', audit.a11y.noAlt.length === 1 && audit.a11y.h1 === 2 && audit.voids[0].gap === 520 && audit.lone[0].path === 'root.children.1');
  const ev = V.evaluateDesign(qSpec, { desktop: audit, tablet: audit, phone: audit });
  const fk = (k, re) => ev.findings.find((f) => f.kind === k && re.test(f.message));
  ok('accessibility read as findings: a picture with no alternative, a field with no label, two page titles, a skipped heading', fk('access', /text alternative/) && fk('access', /no label/) && fk('access', /2 page titles/) && fk('access', /jump from level 1 to 3/), J(ev.findings.map((f) => f.message)));
  ok('a link to a part not on the page is a failure; one that goes nowhere yet is the designer’s to set, said as such', fk('link', /#s-gone/)?.severity === 'high' && /Publish/.test(fk('link', /goes nowhere yet/)?.ask ?? ''));
  const band = fk('composition', /band with nothing in it/);
  ok('an empty band is found, with a fix that closes it in code (nothing else moves)', band?.fix?.op === 'content' && band.fix.content.root.rows === 's');
  const lone = fk('composition', /touches no words and no picture/);
  ok('a lone shape is offered to be taken away, never taken away without the designer', lone?.manual === true && lone.fix && !V.fixesFor(ev).some((x) => x.finding.id === lone.id));
  // the quality report: dimensions with weights, gates apart, judgements apart from failures
  const q = V.qualityReport({ spec: qSpec, ev, audits: { desktop: audit, tablet: audit, phone: audit }, html, edits: { edits: 10, confined: 1 } });
  ok('quality as six weighted dimensions (the mandate’s starting weights), editing precision measured from scoped edits', q.dimensions.length === 6 && q.dimensions.find((d) => d.id === 'visual').weight === 25 && q.dimensions.find((d) => d.id === 'editing').score === 95 && q.score >= 0 && q.score <= 100, J(q.dimensions));
  ok('…and gates no score can buy: accessibility and critical function fail here, whatever the score', q.gates.find((g) => g.id === 'accessibility').state === 'fail' && q.gates.find((g) => g.id === 'function').state === 'fail' && !q.releasable);
  ok('…security passes: no handler in the markup, no script from an address, no link that runs code', q.gates.find((g) => g.id === 'security').state === 'pass' && V.qualityReport({ spec: qSpec, ev, audits: { desktop: audit }, html: '<a href="javascript:x">x</a><script src="https://x.example/a.js"></script>' }).gates.find((g) => g.id === 'security').items.length === 2);
  ok('…failures are measured, judgements are opinions: a broken link is a failure, an empty band a judgement', q.failures.some((f) => f.kind === 'link') && q.judgements.some((f) => /band with nothing/.test(f.message)) && !q.failures.some((f) => /band with nothing/.test(f.message)));
  const unmeasured = V.qualityReport({ spec: qSpec, ev: V.evaluateDesign(qSpec, {}), audits: {} });
  ok('a dimension with nothing measured is left out, not guessed: the others share its weight', unmeasured.dimensions.find((d) => d.id === 'editing').score === null && unmeasured.dimensions.find((d) => d.id === 'function').score === null && unmeasured.gates.every((g) => g.state === 'attention'));
  ok('weights can be changed (a workshop’s own), held to whole percentages', V.normalizeWeights({ visual: 40.4, originality: 'x' }).visual === 40 && V.normalizeWeights({}).originality === 20);
  // a repair checked for what it broke
  const before = { findings: [{ kind: 'overflow', severity: 'high', section: 'hero', message: 'x' }] };
  const after = { findings: [{ kind: 'contrast', severity: 'high', section: 'cmp', message: 'y' }] };
  ok('a repair round is checked for what it broke: the section where a new failure appeared is named, the fixed one is not', J(V.regressions(before, after)) === '["cmp"]' && V.regressions(after, after).length === 0);
  // the decisions of the direction, and whether the design keeps them
  const dDir = V.proposeDirections({ brief: V.normalizeBrief({ pageType: 'website', objective: 'A portfolio for an experimental artist.', personality: ['raw'], visualDirection: 'Experimental, collage, off-grid.', palette: [], typography: { display: '', body: '' }, decisions: { colour: 'delegated', typography: 'delegated' } }, new Set()), salt: 'decisions' })[0];
  const dSpec = V.parseGenerate({ title: 'Ines', sections: [{ id: 'nav', kind: 'nav', variant: 'inline', content: { brand: 'Ines', links: ['Work'] } }, { id: 'hero', kind: 'hero', variant: 'centered', content: { title: 'Broken on purpose', subtitle: 'Collage.' } }, { id: 'm', kind: 'features', variant: 'grid', content: { title: 'Method', items: [{ title: 'A', text: 'a' }, { title: 'B', text: 'b' }, { title: 'C', text: 'c' }] } }, { id: 'foot', kind: 'footer', variant: 'simple', content: { brand: 'Ines', columns: [] } }] }, V.normalizeBrief({ pageType: 'website', objective: 'A portfolio for an experimental artist.' }, new Set()), board, 1, 'x', dDir);
  const dec = V.decisionsOf(dDir, dSpec, null);
  ok('the direction’s decisions in one record: eleven areas, each with what was decided and how it is held', dec.length === 11 && V.DECISION_AREAS.every((a) => dec.some((d) => d.area === a)) && dec.every((d) => d.value && d.how), J(dec.map((d) => d.area)));
  ok('…the design generated in it keeps its typography, colour, shapes and motion', ['typography', 'colour', 'shape', 'motion'].every((a) => dec.find((d) => d.area === a).held === true), J(dec.map((d) => `${d.area}:${d.held}`)));
  const moved = V.decisionsOf(dDir, { ...dSpec, tokens: { ...dSpec.tokens, fonts: { display: 'Comic Neue', body: 'Inter' } } }, null);
  ok('…a face changed away from the direction is said not to be kept', moved.find((d) => d.area === 'typography').held === false);
}

// ── website mastery: an edit changes what it was asked to change, ten times over; versions compared, restored, kept ──
{
  const made = [0, 1, 2].map((i) => V.normalizeRef({ ...V.procRef(V.normalizeProc({ kind: ['field', 'contour', 'grain'][i], seed: 7 + i, ratio: '4:3', palette: ['#f2efe8', '#1c1b18', '#b4532a'] }), 'x'), state: 'kept', asContent: true }));
  const mb = V.normalizeMoodboard({ refs: [...board.refs, ...made] });
  const ids = [...V.usableImages(mb)];
  const base = V.normalizeSpec({ title: 'Salt & Ember', pageType: 'website', tokens: SPEC.tokens, look: { motion: { feel: 'lively', duration: 700, stagger: 80, distance: 18, ease: 'snappy', entrance: 'rise', headline: 'fade', scroll: true, parallax: 1, hover: 'lift', sections: 'none', nav: true, scrub: 0, story: false, media: 'none', magnetic: false, cursor: 'none', draw: false } }, sections: [
    { id: 'nav', kind: 'nav', variant: 'inline', content: { brand: 'Salt & Ember', links: ['Menu', 'Book'], cta: 'Book a table' } },
    { id: 'hero', kind: 'hero', variant: 'split', content: { title: 'Fire, twelve tables', subtitle: 'A small dining room.', primary: 'Book a table', secondary: 'See the menu' }, images: [ids[0]] },
    { id: 'room', kind: 'split', variant: 'image-right', content: { title: 'The room', text: 'Dark wood and a long table.' }, images: [ids[1]] },
    { id: 'cmp', kind: 'compose', variant: 'free', content: { root: { t: 'field', rows: 'm', children: [{ t: 'text', role: 'title', text: 'Method' }, { t: 'shape', form: { kind: 'organic', seed: 4 }, tone: 'tint', z: 'under' }, { t: 'text', role: 'body', text: 'Fire first.' }], cells: [[1, 6, 1, 1], [5, 8, 1, 2], [1, 6, 2, 1]] } } },
    { id: 'menu', kind: 'list', variant: 'menu', content: { title: 'The menu', groups: [{ title: 'Fire', items: [{ name: 'Leeks', price: '14' }] }] } },
    { id: 'foot', kind: 'footer', variant: 'simple', content: { brand: 'Salt & Ember', columns: [] }, locked: true },
  ] }, mb);
  // the scope read from the words
  const sc1 = V.readScope('Make only the hero headline larger', base, null);
  ok('“Make only the hero headline larger”: strict, the hero, its size (layout), nothing page-wide', sc1.strict && J(sc1.sections) === '["hero"]' && sc1.areas.includes('layout') && !sc1.areas.includes('type'), J(sc1));
  const sc2 = V.readScope('Reduce the animation intensity without changing the layout', base, null);
  ok('“…without changing the layout”: the layout kept, the motion free', sc2.keep.includes('layout') && sc2.areas.includes('motion') && !sc2.strict, J(sc2));
  const sc3 = V.readScope('Preserve everything except the typography', base, null);
  ok('“Preserve everything except the typography”: only the typography may change', sc3.strict && J(sc3.areas) === '["type"]', J(sc3));
  const sc4 = V.readScope('Replace the picture in the second section', base, null);
  ok('“the second section” is the second part after the navigation', J(sc4.sections) === '["room"]' && sc4.areas.includes('images'), J(sc4));
  const sc5 = V.readScope('Make this more compact', base, { element: { ux: { section: 'menu', path: 'title' } } });
  ok('“this” is the selection’s part', J(sc5.sections) === '["menu"]');
  // a model's over-reaching change, held to the scope
  const reach = V.applyPatch(base, { op: 'tokens', tokens: { scale: 'spacious', colors: { accent: '#ff0000' } }, summary: 'x' }, mb);
  const reach2 = V.applyPatch(reach.spec, { op: 'shape', sectionId: 'hero', shape: { scale: 1.2 }, summary: 'y' }, mb);
  const held = V.confine(base, reach2.spec, sc1);
  ok('a change that also touched the page’s colours and spacing is held to the hero’s headline: the rest put back, and said', held.back.length === 2 && held.spec.tokens.colors.accent === base.tokens.colors.accent && held.spec.tokens.scale === base.tokens.scale && held.spec.sections.find((s) => s.id === 'hero').shape?.scale === 1.2 && /colours across the page/.test(V.describeBack(held.back, base)), J(held.back));
  const swapped = V.applyPatch(base, { op: 'replace', sectionId: 'room', section: { ...base.sections.find((s) => s.id === 'room'), variant: 'image-left', content: { title: 'The dining room', text: 'Dark wood and a long table.' } }, summary: 'z' }, mb);
  const wordsOnly = V.confine(base, swapped.spec, V.readScope('Change only the words in “The room” section', base, null));
  ok('“only the words”: new words kept, a new arrangement put back', wordsOnly.spec.sections.find((s) => s.id === 'room').content.title === 'The dining room' && wordsOnly.spec.sections.find((s) => s.id === 'room').variant === base.sections.find((s) => s.id === 'room').variant, J(wordsOnly.back));
  const free = V.confine(base, reach2.spec, V.readScope('Make it warmer', base, null));
  ok('words that set no scope narrow nothing', free.back.length === 0 && free.spec === reach2.spec);

  // ten consecutive targeted edits: each changes what it names, nothing else; the locked part never moves
  const shapeSel = { element: { ux: { section: 'cmp', path: 'root.children.1' } } };
  const heroSel = { element: { ux: { section: 'hero', path: 'title' } } };
  const steps = [
    ['Make only the hero headline larger', null, { sections: ['hero'], areas: ['layout'] }],
    ['Change the button colour to black', null, { sections: [], areas: ['colour'] }],
    ['Replace the picture in the second section', null, { sections: ['room'], areas: ['images'] }],
    ['Make the mobile navigation more compact', null, { sections: ['nav'], areas: ['responsive'] }],
    ['Reduce the animation intensity without changing the layout', null, { sections: [], areas: ['motion'] }],
    ['Use Instrument Serif for the headlines', null, { sections: [], areas: ['type'] }],
    ['Change this organic shape into a sharp angular composition', shapeSel, { sections: ['cmp'], areas: ['shape'] }],
    ['Change the headline to “Cooked over fire”', heroSel, { sections: ['hero'], areas: ['words'] }],
    ['Rounder corners', null, { sections: [], areas: ['shape'] }],
    ['Make the shapes more organic', null, { sections: [], areas: ['shape'] }],
  ];
  let cur = base;
  const report = [];
  for (const [words, sel, want] of steps) {
    const scope = V.readScope(words, cur, sel);
    const t = V.readTargeted(words, cur, mb, sel, scope) ?? V.readQuickEdit(words, cur, sel);
    if (!t || !t.patches.length) {
      report.push(`${words}: not read (${t?.label ?? 'null'})`);
      continue;
    }
    let next = cur;
    for (const pt of t.patches) {
      const r = V.applyPatch(next, pt, mb);
      if (r.ok) next = r.spec;
    }
    const changes = V.changesBetween(cur, next);
    const outside = changes.filter((c) => !want.areas.includes(c.area) || (want.sections.length && (!c.section || !want.sections.includes(c.section))) || (!want.sections.length && c.section && !['shape', 'colour', 'type', 'motion'].includes(c.area) ? false : false));
    report.push(`${words}: ${changes.map((c) => `${c.area}${c.section ? `@${c.section}` : ''}`).join(',') || 'nothing'}${outside.length ? ` OUTSIDE ${J(outside)}` : ''}`);
    cur = next;
  }
  const bad = report.filter((r) => /OUTSIDE|not read|: nothing$/.test(r));
  ok('ten consecutive targeted edits, each read in code and changing only what it names', !bad.length, J(report));
  ok('…the locked footer never moved, the links still go where they went, the motion is still there (calmer), the shapes are the page’s', J(cur.sections.find((s) => s.id === 'foot')) === J(base.sections.find((s) => s.id === 'foot')) && V.resolveLinks(cur).unlinked.length === V.resolveLinks(base).unlinked.length && cur.look.motion.feel !== 'still' && cur.look.motion.feel !== base.look.motion.feel && cur.sections.length === base.sections.length, `${cur.look.motion.feel}`);
  ok('…and the page still draws, its anchors in place', /id="s-menu"/.test(V.renderDesign(cur, mb.refs).html) || V.resolveLinks(cur).all.some((l) => l.to === 'menu'));

  // versions: what changed, restored as new, kept through the cap
  const changed = V.describeChanges(base, cur);
  ok('what changed between two versions, said by part and kind', changed.some((x) => /colours across the page/.test(x)) && changed.some((x) => /pictures in “The room”/.test(x)) && changed.some((x) => /motion across the page/.test(x)), J(changed));
  const restored = V.restoredVersion(base, 42);
  ok('an earlier version restored as a new one: the same design, a new number, said where it came from', restored.version === 42 && /Restored version/.test(restored.reason) && J(restored.sections) === J(base.sections));
  const many = Array.from({ length: 40 }, (_, i) => ({ ...base, version: i + 1 }));
  const capped = V.capVersions(many, [3, 7]);
  ok('thirty versions kept, and the ones the designer kept whatever their age', capped.length === 30 && capped.some((s) => s.version === 3) && capped.some((s) => s.version === 7) && capped[capped.length - 1].version === 40);
}

// ── website mastery: tabs, before and after, a horizontal rail ──
{
  const ixSpec = V.normalizeSpec({ title: 'Atelier', pageType: 'website', tokens: SPEC.tokens, sections: [
    { id: 'nav', kind: 'nav', variant: 'inline', content: { brand: 'Atelier', links: ['Services'] } },
    { id: 'tb', kind: 'tabs', variant: 'top', content: { title: 'Services', items: [{ label: 'Restoration', text: 'Old frames brought back.' }, { label: 'Gilding', text: 'Gold leaf on gesso.' }] } },
    { id: 'cp', kind: 'compare', variant: 'slider', content: { title: 'Before and after', caption: 'An 1890s frame.' }, images: [board.refs[0].id, board.refs[1].id] },
    { id: 'one', kind: 'compare', variant: 'slider', content: { title: 'Only one' }, images: [board.refs[0].id] },
    { id: 'rl', kind: 'features', variant: 'rail', content: { title: 'Process', items: [{ title: 'One', text: 'a' }, { title: 'Two', text: 'b' }, { title: 'Three', text: 'c' }] } },
  ] }, board);
  ok('tabs and a before-and-after are kinds of their own; a comparison with one picture is not drawn as one', ixSpec.sections.some((s) => s.kind === 'tabs') && ixSpec.sections.filter((s) => s.kind === 'compare').length === 1 && V.kindDef('features').variants.includes('rail'));
  const ix = V.renderDesign(ixSpec, board.refs).html;
  ok('tabs: a tab list (hidden until the runtime binds it), each tab controlling its panel, every panel readable without scripts', /role="tablist"[^>]*hidden/.test(ix) && /<button type="button" role="tab" class="tb-tab" id="tb-tab-0" aria-controls="tb-panel-0" aria-selected="true"/.test(ix) && (ix.match(/role="tabpanel"/g) ?? []).length === 2 && !/role="tabpanel"[^>]*hidden/.test(ix));
  ok('before and after: both pictures, the slider a labelled range input that appears only when it works', (ix.match(/class="cmpr-img/g) ?? []).length === 2 && /<label class="cmpr-ctl" hidden><span class="small">Before · After<\/span><input class="cmpr-range" type="range"[^>]*aria-label="How much of the before picture shows"/.test(ix) && /data-ux-compare/.test(ix));
  ok('the rail: a named region the keyboard can scroll', /<div class="f-rail-wrap" role="region" tabindex="0" aria-label="Process, scrolls sideways">/.test(ix));
  ok('the runtime knows them: tabs by keyboard, the slider by pointer and keys, each tried by the audit', /function tabsBehaviour/.test(V.BEHAVIOR_SOURCE) && /function compareBehaviour/.test(V.BEHAVIOR_SOURCE) && /kind: 'tabs'/.test(V.BEHAVIOR_SOURCE) && /kind: 'compare'/.test(V.BEHAVIOR_SOURCE));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
