// test/new-logos-dock.test.mjs — THE NAVIGATION DOCK AND THE OUTLINE (docs/NEW-LOGOS.md, "The navigation dock").
//
// The outline is read from the workspace's own state (never stored): objectives first, the person's groups nested as
// they nest, models joined into one entry named for what they work out, the rest in reading order, and what is still
// open and what is pinned gathered at the end. Searched, flattened for keyboard movement, found again from an object.
// Everything it does goes through the operation engine: regrouping (with cycles and depth refused), collapsing and
// expanding every group, and the dock's own commands, each also asked for in words. The dock's visibility is a
// preference kept on the device. Search across workspaces matches every word, newest workspaces first.

import * as X from './.tmp/new-logos-under-test.mjs';

const { RepOps: O, Rep: R, Outline: OL, Groups: G, Cmd, Intent: I, Canvas: Cv, Living: LV } = X;
let pass = 0,
  fail = 0;
const ok = (name, cond, extra = '') => (cond ? (pass++, console.log('  ok   ' + name)) : (fail++, console.log('  FAIL ' + name + (extra ? '  ' + String(extra).slice(0, 400) : ''))));
const NOW = 1_800_000_000_000;
const add = (item) => ({ op: 'add', item });

// a workspace: a model (price, units, revenue, a graph of it), a goal, an assumption, two open questions (one
// answered), and an objective node; grouped as the person grouped it
const rep = O.applyRepOps(R.sanitizeRepresentation({}), [
  add({ id: 'p_price', kind: 'variable', name: 'price', value: 6, min: 0, max: 30, text: 'Price' }),
  add({ id: 'p_units', kind: 'variable', name: 'units', value: 500, min: 0, max: 5000, text: 'Units' }),
  add({ id: 'p_rev', kind: 'equation', expr: 'revenue = price * units', text: 'Revenue model' }),
  add({ id: 'p_graph', kind: 'plot', text: 'Revenue against price', series: [{ expr: 'x * units' }], x: { min: 0, max: 30 } }),
  add({ id: 'm_rev', kind: 'metric', text: 'Revenue', expr: 'revenue' }),
  add({ id: 'g_aim', kind: 'goal', text: 'Reach 1,000 customers' }),
  add({ id: 'a_market', kind: 'assumption', text: 'Our market is students', status: 'held' }),
  add({ id: 'u_open', kind: 'unknown', text: 'What do shops charge?' }),
  add({ id: 'u_done', kind: 'unknown', text: 'How many campuses?' }),
  { op: 'answer', id: 'u_done', answer: 'Twelve' },
], { by: 'ai', at: NOW }).rep;
const ids = Object.fromEntries(rep.items.map((i) => [i.text || i.kind, i.id]));
const idOf = (kind, pred = () => true) => rep.items.find((i) => i.kind === kind && pred(i)).id;
const place = (pairs) => Object.fromEntries(pairs.map(([id, x, y, extra]) => [`r:${id}`, { x, y, ...(extra ?? {}) }]));
const layout = Cv.sanitizeLayout({
  items: {
    ...place([
      [idOf('variable', (i) => i.text === 'Price'), 0, 100],
      [idOf('variable', (i) => i.text === 'Units'), 0, 220],
      [idOf('equation'), 340, 100],
      [idOf('plot'), 340, 260],
      [idOf('metric'), 700, 100],
      [idOf('goal'), 0, 0],
      [idOf('assumption'), 700, 400, { group: 'g_qset' }],
      [idOf('unknown', (i) => !i.answer), 700, 520, { group: 'g_qset', locked: true }],
      [idOf('unknown', (i) => !!i.answer), 700, 640, { group: 'g_done' }],
    ]),
    'n:obj1': { x: 400, y: -200 },
  },
  groups: { g_qset: { name: 'Questions to settle' }, g_done: { name: 'Settled', parent: 'g_qset' } },
});
const outline = OL.outlineOf({ title: 'Launch plan', layout, rep, nodes: [{ id: 'obj1', type: 'objective', title: 'Launch in September' }] });

console.log('=== the outline, read from the workspace ===');
{
  ok('the workspace is the root, named', outline.ref === '@workspace' && outline.label === 'Launch plan');
  ok('objectives come first: what the work is for', outline.children[0].kind === 'objective' && outline.children[0].label === 'Launch in September');
  const model = outline.children.find((n) => n.kind === 'model');
  ok('a model is one entry, named for what it works out (its graph), its parts folded inside', !!model && model.label === 'Revenue against price' && model.children.length === 5 && model.refs.length === 5);
  ok('…its variables and measure are minor parts (shown when it is opened)', model.children.filter((c) => c.minor).length === 3);
  const group = outline.children.find((n) => n.kind === 'group');
  ok('groups nest as the person nested them, named', group?.label === 'Questions to settle' && group.children.some((c) => c.kind === 'group' && c.label === 'Settled'));
  ok('the open question is gathered at the end, under Unresolved questions; the answered one is not', outline.children.some((n) => n.ref === '@open' && n.children.length === 1 && /shops/.test(n.children[0].label)));
  ok('…and what is pinned, under Pinned', outline.children.some((n) => n.ref === '@pinned' && n.children.length === 1 && n.children[0].pinned));
  ok('it is not ordered by time: sections last, the rest top to bottom', outline.children.at(-1).kind === 'section' && outline.children.at(-2).kind === 'section');
  const withEmpty = OL.outlineOf({ title: 'x', layout: Cv.sanitizeLayout({ ...layout, groups: { ...layout.groups, g_none: { name: 'Nothing left' } } }), rep });
  ok('a group that holds nothing any more is not part of the structure', !OL.flatten(withEmpty).some((x) => x.node.label === 'Nothing left'));
  const empty = OL.outlineOf({ title: '', layout: Cv.sanitizeLayout({}), rep: R.sanitizeRepresentation({}) });
  ok('an empty canvas: an empty outline, never an error', empty.children.length === 0 && empty.label === 'This workspace');
}

console.log('\n=== searched, flattened, found again ===');
{
  const f = OL.filterOutline(outline, 'revenue');
  ok('a search keeps the way down to each match, and counts them', f.matches >= 2 && f.node.children.some((n) => n.kind === 'model'));
  ok('…every word must match, in any order', OL.filterOutline(outline, 'shops charge').matches >= 1 && OL.filterOutline(outline, 'shops nothing').matches === 0);
  const flat = OL.flatten(outline);
  ok('flattened depth first with depths (for the arrow keys)', flat[0].depth === 0 && flat.some((x) => x.depth === 2));
  const closed = OL.flatten(outline, (n) => n.kind !== 'model');
  ok('…a closed entry hides its parts', closed.length < flat.length);
  const path = OL.findInOutline(outline, `r:${idOf('variable', (i) => i.text === 'Price')}`);
  ok('an object is found inside its model (the path to open)', path.length === 2 && path[0].kind === 'model');
  ok('search words: lower case, two letters or more, at most six', JSON.stringify(OL.searchWords('Find the Revenue, a model!')) === '["find","the","revenue","model"]');
  const across = OL.findAcross([{ key: 'c:new', rep }, { key: 'c:old', rep }], ['revenue'], 3);
  ok('across workspaces: the newest workspace first, cut to the limit', across.length === 3 && across.every((x) => x.key === 'c:new' && /revenue/i.test(x.text)));
  const both = OL.findAcross([{ key: 'c:new', rep }, { key: 'c:old', rep }], ['revenue', 'price']);
  ok('…every word must match', both.length === 2 && both.every((x) => /revenue against price/i.test(x.text)) && both[1].key === 'c:old');
}

console.log('\n=== regrouping through the engine ===');
{
  const ctx = (sel = []) => ({ key: 'c:lg_d', rep, layout, selection: sel, recent: [], nodes: [], sources: [], sizeOf: () => ({ w: 300, h: 120 }), now: NOW, scenarios: [] });
  const assumption = `r:${idOf('assumption')}`;
  const p = Cmd.commandById('regroup').plan(ctx(), { refs: [assumption], into: 'g:g_done' });
  ok('into another group: one layout change, said in words', !('error' in p) && p.layout.items[assumption].group === 'g_done' && /into ‘?Settled/.test(p.label), JSON.stringify(p));
  const out = Cmd.commandById('regroup').plan(ctx(), { refs: [assumption] });
  ok('out of every group', !('error' in out) && out.layout.items[assumption].group === undefined && /out of its group/.test(out.label));
  ok('a group into itself, or into its own inner group, is refused', 'error' in Cmd.commandById('regroup').plan(ctx(), { refs: ['g:g_qset'], into: 'g:g_done' }) && G.regroupPatch(layout, ['g:g_qset'], 'g_qset') === null);
  const inner = Cmd.commandById('regroup').plan(ctx(), { refs: ['g:g_done'] });
  ok('an inner group taken out to the top level', !('error' in inner) && inner.layout.groups.g_done.parent === undefined);
  ok('already there: nothing to do, said', 'error' in Cmd.commandById('regroup').plan(ctx(), { refs: [assumption], into: 'g:g_qset' }));
  const applied = G.applyPatch(layout, p.layout);
  const undone = G.applyPatch(applied, G.invertPatch(layout, p.layout));
  ok('…and undone exactly', undone.items[assumption].group === 'g_qset');
  const all = Cmd.commandById('collapse-all').plan(ctx(), {});
  ok('collapse every group: one change', !('error' in all) && Object.values(all.layout.groups).every((g) => g.collapsed) && /2 groups/.test(all.label));
  const again = Cmd.commandById('collapse-all').plan({ ...ctx(), layout: G.applyPatch(layout, all.layout) }, {});
  ok('…already collapsed: said, nothing changed', !again.layout && /already collapsed/.test(again.label));
  ok('expand every group', /Expanded|already expanded/.test(Cmd.commandById('expand-all').plan({ ...ctx(), layout: G.applyPatch(layout, all.layout) }, {}).label));
  ok('no groups: said', 'error' in Cmd.commandById('collapse-all').plan({ ...ctx(), layout: Cv.sanitizeLayout({}) }, {}));
}

console.log('\n=== the dock, in words, through the same engine ===');
{
  const read = (t) => I.readIntent(t).steps?.[0];
  const cases = [
    ['Open the outline', 'dock', { panel: 'outline' }],
    ['Show my sources', 'find-source', {}],
    ['Take me to the revenue model', 'focus', { target: 'the revenue model' }],
    ['Find everything related to pricing', 'dock', { panel: 'search', query: 'pricing' }],
    ['Collapse all groups', 'collapse-all', {}],
    ['Show my saved artifacts', 'dock', { panel: 'saved', filter: 'artifact' }],
    ['Go back to my workspaces', 'navigate-home', {}],
    ['Hide the navigation dock', 'dock', { show: false }],
    ['Show the navigation dock', 'dock', { show: true }],
    ['enter immersive mode', 'dock', { show: false }],
    ['expand all the groups', 'expand-all', {}],
    ['open settings', 'dock', { panel: 'settings' }],
  ];
  for (const [t, cmd, args] of cases) {
    const s = read(t);
    ok(`“${t}” → ${cmd}`, s?.command === cmd && Object.entries(args).every(([k, v]) => s.args[k] === v), JSON.stringify(s));
  }
  ok('…what is not about the dock is read as before', read('collapse the explanations')?.command === 'collapse' && read('find the derivative of x^2')?.command === 'differentiate');
  const ctx = { key: 'c:lg_d', rep, layout, selection: [], recent: [], nodes: [], sources: [], sizeOf: () => ({ w: 300, h: 120 }), now: NOW, scenarios: [] };
  const d = Cmd.commandById('dock').plan(ctx, { panel: 'search', query: 'pricing' });
  ok('the dock command: a panel opened, with what it is asked to find', d.ui?.[0]?.do === 'dock' && d.ui[0].panel === 'search' && d.ui[0].query === 'pricing' && /Search: “pricing”/.test(d.label));
  ok('…hidden, said with the way back', /Ctrl\+\\/.test(Cmd.commandById('dock').plan(ctx, { show: false }).label));
  ok('…an unknown panel is refused', 'error' in Cmd.commandById('dock').plan(ctx, { panel: 'nowhere' }));
  ok('going home is a navigation', Cmd.commandById('navigate-home').plan(ctx, {}).ui[0].href === '/new-logos');
  ok('the assistant may not open the person’s panels or take them elsewhere', 'error' in Cmd.planFromModel({ command: 'dock', panel: 'outline' }, ctx) && 'error' in Cmd.planFromModel({ command: 'navigate-home' }, ctx));
  ok('…it may regroup what is here, as the person can', !('error' in Cmd.planFromModel({ command: 'regroup', refs: [`r:${idOf('assumption')}`] }, ctx)));
}

console.log('\n=== immersive: the dock’s visibility, kept on the device ===');
{
  ok('shown by default', LV.DEFAULT_PREFS.dock === true && LV.sanitizePrefs({}).dock === true);
  ok('hidden when chosen, and anything else reads as shown', LV.sanitizePrefs({ dock: false }).dock === false && LV.sanitizePrefs({ dock: 'no' }).dock === true);
}

console.log(`\nnew-logos-dock: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
