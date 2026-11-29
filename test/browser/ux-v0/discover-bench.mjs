// test/browser/ux-v0/discover-bench.mjs — the spatial creative brief, played through with a real model's plans.
//
// Each scenario is a person with something in mind: their opening idea and what they would do next in the brief. The
// brief runs through the product's own code (lib/ux-v0/studio/discover.ts and discover-model.ts, from test/.tmp), and
// every time it changes, the plan request is written to an exchange folder exactly as the route would send it to the
// model (system.md once — with the plan's JSON schema appended, which the route enforces with structured output — and
// req-<key>.md per change). A model writes ans-<key>.json; this reads it back through normalizePlan, carries it out
// with applyPlan, and goes on. The person answers the lead consideration in words, picks from its aid ({ pick: n }),
// adds a note ({ note: '…' }), or hands it over ("You decide."). When nothing is open, or their script is spent, they
// press Generate; considerations still open then are left to SocriaUX (counted).
//
//   node test/browser/ux-v0/discover-bench.mjs [scenario]     (DISCOVER_OUT sets the folder; default under UXV0_OUT)
//
// Writes transcripts.md (every brief as the person saw it, round by round, and the brief handed to the designer) and
// report.json (considerations raised, aids shown, repeated subjects, open at Generate).
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, S as OUTROOT } from './env.mjs';

const S = await import(pathToFileURL(join(ROOT, 'test/.tmp/studio-under-test.mjs')).href);
// the knowledge the route adds on the server (app/api/ux-v0/studio-questions/route.ts): notes, works the creative
// director may show by id, faces worth showing — retrieved exactly as the route retrieves it
const K = await (await import('./bench-bundle.mjs')).bundled('test/helpers/design-under-test.ts');
function withKnowledge(c) {
  const b = c.brief;
  const k = K.kretrieve.retrieve({
    words: [c.prompt, ...c.notes, c.change].join(' . '),
    brief: b ? [b.kind, b.purpose, b.audience, b.feel, ...b.explicit, ...b.implied].filter(Boolean).join(' . ') : undefined,
    kind: c.mode === 'unsure' ? undefined : c.mode,
    content: b?.content,
    rejected: b?.avoid,
    system: !!c.system,
    seen: { faces: c.recentFaces },
    purpose: 'explore',
  });
  const cards = K.kcontext.directorCards(k);
  return { ...c, knowledge: { notes: cards.notes, faces: cards.faces, refs: cards.precedents.map(({ lesson, ...card }) => ({ ...card, lesson })) } };
}
const OUT = process.env.DISCOVER_OUT || `${OUTROOT}discover-bench/`;
const EX = join(OUT, 'exchange');
mkdirSync(EX, { recursive: true });
// --live: each plan request is answered by the question model itself, through SocriaUX's own call path (askRouted on
// routeFor('studio-questions'): GPT-6 Luna by default, its JSON schema enforced, as the route asks it), with
// OPENAI_API_KEY; each answer is kept with what it cost and how long it took (use-<key>.json)
const LIVE = process.argv.includes('--live');
const only = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? '';
const V = LIVE ? await import(pathToFileURL(join(ROOT, 'test/.tmp/ux-v0-under-test.mjs')).href) : null;
const live = { calls: 0, cost: 0, ms: [], models: new Set(), failed: 0 };
async function askLive(user) {
  const { default: OpenAI } = await import('openai');
  const route = V.routeFor('studio-questions');
  // (Node's own fetch: it goes through the environment's HTTPS proxy where one is set, with NODE_USE_ENV_PROXY=1)
  // wrapped as the route wraps it (lib/openai-usage.ts tracked: each call shaped for its model's family — a reasoning
  // model's cap as max_completion_tokens, no sampling settings — and a refused parameter adapted)
  const { tracked } = await import(pathToFileURL(join(ROOT, 'test/.tmp/openai-usage.mjs')).href);
  const client = tracked(new OpenAI({ apiKey: process.env.OPENAI_API_KEY || 'sk-proxy-injected', maxRetries: 0, timeout: 60000, fetch: globalThis.fetch }), 'ux-v0/studio-questions');
  const t0 = Date.now();
  const asked = await V.askRouted(client, route, { system: S.discoverSystem(), user, maxTokens: V.MAX_TOKENS['studio-questions'], temperature: 0.6, format: V.formatFor('studio-questions'), label: 'bench/studio-questions' }, null);
  const ms = Date.now() - t0;
  live.calls++;
  live.cost += asked.usage?.cost ?? 0;
  live.ms.push(ms);
  live.models.add(asked.model);
  return { raw: asked.raw, usage: asked.usage, model: asked.model, effort: asked.effort, ms, incomplete: asked.incomplete ?? null };
}
const NOW = 1_800_000_000_000;

/** A person: their idea, and what they do next each time (words for the lead consideration, { pick: n }, { note }). */
const SCENARIOS = [
  { id: 'A-vague', mode: 'graphic', words: 'Make me a poster.', replies: ['An underground electronic music event.', 'Definitely chaotic, but still sophisticated.'], expect: 'a relevant opening question, then one about the feel, then made' },
  { id: 'B-detailed', mode: 'graphic', words: 'Create a brutalist editorial poster for a contemporary architecture exhibition, with oversized condensed typography, black and cream colors, asymmetrical composition, and minimal decoration.', replies: [], expect: 'made at once' },
  { id: 'C-premium', mode: 'logo', words: 'I want to make a premium-looking brand, but I’m not really sure what style I want.', replies: ['Like an old luxury magazine, but futuristic.', 'It’s called Velour. A small fragrance house.'], expect: 'explores what premium means, takes the analogy whole, asks the name' },
  { id: 'D-colour', mode: 'graphic', words: 'A poster for the spring plant sale at our nursery. Honestly I have no idea what colours to use.', replies: [{ pick: 1 }], expect: 'palettes shown, because colour is the open question' },
  { id: 'E-type', mode: 'graphic', words: 'A type-led poster for a typography conference called “Kerning Club”. I want the lettering to be really expressive, but I don’t know fonts at all.', replies: [{ pick: 0 }], expect: 'real typeface previews, because lettering carries it' },
  { id: 'F-dreamy', mode: 'graphic', words: 'I want something dreamy.', replies: ['A poster for my sister’s art show — she paints soft watercolour landscapes.', { pick: 1 }], expect: 'clarifies what dreamy means for this work without generic presets' },
  { id: 'G-paragraph', mode: 'graphic', words: 'A poster for our community garden', replies: ['Honestly it started when my grandmother planted tomatoes in the vacant lot behind the laundromat, and now forty families grow food there. I want people to feel that warmth and a bit of rebellion — not a corporate flyer.'], expect: 'reads the story for its meaning and continues naturally' },
  { id: 'H-decide', mode: 'logo', words: 'A logo for a coffee roaster called Ember & Oak', replies: ['You decide.'], expect: 'made at once, or after at most one question that is then handed over' },
  { id: 'I-change', mode: 'graphic', words: 'A playful poster for a children’s book fair', replies: [{ note: 'Actually, make it sophisticated and editorial instead.' }], expect: 'drops playful, keeps sophisticated editorial' },
  { id: 'L-vague', mode: 'graphic', words: 'something cool', replies: ['not sure', 'idk, something that looks good', 'whatever'], expect: 'reasonable decisions instead of more low-value questions' },
  { id: 'M-campaign', mode: 'board', words: 'A launch campaign for our oat milk brand', replies: ['A few posters and some Instagram posts. It’s called Pasture.', 'Warm and a bit cheeky, not health-food beige.'], expect: 'which pieces, then the feel' },
  { id: 'N-website', mode: 'website', words: 'A website for my pottery studio', replies: ['Mostly so people can book wheel-throwing classes.', 'Earthy and calm.'], expect: 'what people do there, then made' },
  // acceptance for the generative discovery interface: the question model chooses the interface; answers come through
  // it; exact faces and colours reach the designer; a pick can carry words; a mind can change without starting over
  { id: 'P-lettering', mode: 'graphic', words: 'A poster for the open day of a letterpress print shop. The lettering matters more than anything else to me, but I don’t know type.', replies: [{ pick: 1, words: 'I like this one, but I want it heavier and less delicate.' }], expect: 'real faces rendered; the picked faces carried exactly, with their words' },
  { id: 'Q-colour', mode: 'graphic', words: 'Packaging for Ember Row, a small-batch hot sauce. I want the colours to be exactly right — hot, but not the usual red and black.', replies: [{ pick: [0, 1] }], expect: 'exact colours shown; approved colours carried exactly' },
  { id: 'R-between', mode: 'graphic', words: 'A cover for a quarterly about quiet places. Somewhere between minimal and lush — I honestly don’t know where.', replies: [{ value: 70 }], expect: 'one open dimension: a slider, its setting carried into the brief' },
  { id: 'S-expensive', mode: 'logo', words: 'I want it to look expensive, but not like some vibecoded startup. It’s a tailoring studio called Hollis.', replies: [{ pick: 0 }, 'Less shiny, more crafted.'], expect: 'reads expensive for this subject, no jargon; the person’s phrasing kept' },
  { id: 'T-historical', mode: 'graphic', words: 'A poster for a lecture series on the history of computing. Historical but still futuristic.', replies: [{ pick: 0 }, { note: 'Actually, less retro: it should feel like now.' }], expect: 'grounded question on which history and which future; the change of mind applied, not restarted' },
].filter((s) => !only || s.id === only || s.id.startsWith(only));

const schemaNote = `\n\n# The answer\nWrite one JSON object, exactly in this JSON Schema (every property present; null where it does not apply):\n\n${JSON.stringify(S.PLAN_SCHEMA, null, 1)}\n`;
writeFileSync(join(EX, 'system.md'), S.discoverSystem() + schemaNote);

const key = (text) => createHash('sha256').update(text).digest('hex').slice(0, 12);
const pending = [];
const report = {};
const lines = ['# The spatial brief — played through with a real model\n', 'Each brief ran through the product’s own code; every plan was written by a model reading the exact prompt the route sends. Each round shows what the person saw (SocriaUX’s line and the considerations open), then what they did.\n'];
const aidWords = (a) => `[${a.kind}: ${a.options.map((o) => (a.kind === 'palettes' ? `${o.name} ${o.colours.join(' ')}` : a.kind === 'type' ? `${o.name} — ${o.display}${o.body !== o.display ? ' + ' + o.body : ''}` : `${o.name} — ${o.note} (${o.display}; ${o.colours.join(' ')})`)).join(' · ')}]`;
const norm = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

for (const sc of SCENARIOS) {
  let st = { ...S.said(S.emptyStudio(sc.mode, sc.words, { now: NOW, modeBy: 'words' }), { from: 'person', kind: 'prompt', text: sc.words, at: NOW }), space: S.emptySpace() };
  const r = { raised: 0, aids: [], repeated: 0, rounds: [], openAtGenerate: 0, ended: null, waiting: null };
  const story = [];
  const topics = new Set();
  let replyAt = 0;
  for (let step = 0; step < 7; step++) {
    const c = withKnowledge(S.spaceContextOf(st));
    const user = S.discoverUser(c);
    const k = `plan-${key(user)}`;
    const ans = join(EX, `ans-${k}.json`);
    if (!existsSync(ans)) {
      writeFileSync(join(EX, `req-${k}.md`), user);
      if (!LIVE) {
        pending.push({ key: k, scenario: sc.id });
        r.waiting = k;
        break;
      }
      try {
        const got = await askLive(user);
        writeFileSync(ans, got.raw);
        writeFileSync(join(EX, `use-${k}.json`), JSON.stringify({ model: got.model, effort: got.effort, ms: got.ms, usage: got.usage, incomplete: got.incomplete }, null, 1));
      } catch (e) {
        live.failed++;
        writeFileSync(join(EX, `err-${k}.txt`), String(e?.message ?? e));
        pending.push({ key: k, scenario: sc.id, error: String(e?.message ?? e).slice(0, 200) });
        r.waiting = k;
        break;
      }
    }
    let parsed = null;
    try {
      parsed = JSON.parse(readFileSync(ans, 'utf8').trim().replace(/^```(?:json)?\s*|\s*```$/g, ''));
    } catch {
      parsed = null;
    }
    const p = S.normalizePlan(parsed, c);
    if (!p) r.rounds.push('unusable plan → reader');
    const before = new Set(st.space.modules.map((m) => m.id));
    st = S.applyPlan(st, p ?? S.readerPlan(st));
    const open = st.space.modules.filter((m) => m.status === 'open');
    const fresh = open.filter((m) => !before.has(m.id));
    for (const m of fresh) {
      r.raised++;
      if (m.aid) r.aids.push(m.aid.kind);
      const t = norm(m.topic);
      if (topics.has(t)) r.repeated++;
      topics.add(t);
    }
    r.rounds.push(`${open.length} open${fresh.length ? ` (${fresh.map((m) => m.topic + (m.aid ? ` + ${m.aid.kind}` : '')).join(', ')})` : ''}${st.space.ready ? ', ready' : ''}`);
    story.push(`\n**Round ${step + 1}** — SocriaUX: _${st.space.note || '(no line)'}_${st.space.ready ? ' · ready to make' : ''}`);
    for (const m of open) story.push(`- ${m.lead ? '**lead** ' : ''}${m.topic}: “${m.question}” (${m.kind})${m.kind === 'choice' ? ` — ${m.options.join(' / ')}` : ''}${m.aid ? `\n  > ${aidWords(m.aid)}` : ''}`);
    const lead = open.find((m) => m.lead) ?? open[0];
    const next = sc.replies[replyAt];
    // nothing more to say, or nothing open and nothing to add: Generate
    if (next === undefined || (!lead && !(typeof next === 'object' && next.note))) {
      r.openAtGenerate = open.length;
      story.push(`- _Person presses Generate${open.length ? ` (${open.length} left to SocriaUX)` : ''}._`);
      st = S.startMaking(st, NOW + step * 10 + 2);
      r.ended = 'made';
      break;
    }
    replyAt++;
    if (typeof next === 'string' && S.wantsMake(next)) {
      story.push(`- _Person: “${next}” — Generate._`);
      r.openAtGenerate = open.length;
      st = S.startMaking(st, NOW + step * 10 + 2);
      r.ended = 'made';
      break;
    }
    // the person answering through the interface the consideration chose (the generative primitives): a slider set,
    // swatches approved, references liked (and what about them), a study, motif or surface picked, several qualities
    // picked, or a pick with their own words ("I like this one, but heavier")
    const tag = (x) => `${x}`.slice(0, 80);
    if (typeof next === 'object' && next.note) {
      story.push(`- _Person adds a note: “${next.note}”_`);
      st = S.addNote(st, next.note, NOW + step * 10 + 2);
    } else if (typeof next === 'object' && next.value !== undefined && lead.slider) {
      story.push(`- _Person sets the slider for ${lead.topic} to ${next.value} (${lead.slider.low} ↔ ${lead.slider.high})._`);
      st = S.setSlider(st, lead.id, next.value, NOW + step * 10 + 2);
    } else if (typeof next === 'object' && next.pick !== undefined && lead.kind === 'swatches' && lead.swatches?.length) {
      const picked = (Array.isArray(next.pick) ? next.pick : [next.pick]).map((i) => lead.swatches[Math.min(i, lead.swatches.length - 1)]);
      story.push(`- _Person approves ${picked.map((c) => `${c.name ?? ''} ${c.hex}`.trim()).join(', ')} for ${lead.topic}._`);
      st = S.approveSwatches(st, lead.id, picked, NOW + step * 10 + 2);
    } else if (typeof next === 'object' && next.pick !== undefined && lead.kind === 'references' && lead.refs?.length) {
      const i = Math.min(Array.isArray(next.pick) ? next.pick[0] : next.pick, lead.refs.length - 1);
      story.push(`- _Person likes “${tag(lead.refs[i].title)}” for its ${(next.aspects ?? ['colour']).join(', ')}${next.words ? `: “${next.words}”` : ''}._`);
      st = S.pickReferences(st, lead.id, [{ index: i, aspects: next.aspects ?? ['colour'], note: next.words }], NOW + step * 10 + 2);
    } else if (typeof next === 'object' && next.pick !== undefined && ['studies', 'motifs', 'textures'].includes(lead.kind)) {
      const list = lead.studies ?? lead.motifs ?? lead.textures ?? [];
      const i = Math.min(next.pick, Math.max(0, list.length - 1));
      story.push(`- _Person picks “${tag(list[i]?.name)}” for ${lead.topic}${next.words ? `, adding “${next.words}”` : ''}._`);
      st = S.pickVisual(st, lead.id, i, next.words ?? '', NOW + step * 10 + 2);
    } else if (typeof next === 'object' && Array.isArray(next.pick) && lead.kind === 'multi') {
      story.push(`- _Person picks ${next.pick.map((i) => `“${lead.options[Math.min(i, lead.options.length - 1)]}”`).join(' and ')} for ${lead.topic}._`);
      st = S.pickMany(st, lead.id, next.pick.map((i) => Math.min(i, lead.options.length - 1)), next.words ?? '', NOW + step * 10 + 2);
    } else if (typeof next === 'object' && next.words && lead.aid) {
      const i = Math.min(next.pick ?? 0, lead.aid.options.length - 1);
      story.push(`- _Person picks “${lead.aid.options[i].name}” for ${lead.topic}, and says: “${next.words}”._`);
      st = S.pickWithWords(st, lead.id, i, next.words, NOW + step * 10 + 2);
    } else if (typeof next === 'object' && lead.aid) {
      const i = Math.min(Array.isArray(next.pick) ? next.pick[0] : next.pick ?? 0, lead.aid.options.length - 1);
      story.push(`- _Person picks “${lead.aid.options[i].name}” for ${lead.topic}._`);
      st = S.pickOption(st, lead.id, i, NOW + step * 10 + 2);
    } else if (typeof next === 'object' && lead.kind === 'choice') {
      const i = Math.min(Array.isArray(next.pick) ? next.pick[0] : next.pick ?? 0, lead.options.length - 1);
      story.push(`- _Person picks “${lead.options[i]}” for ${lead.topic}._`);
      st = S.answerModule(st, lead.id, lead.options[i], NOW + step * 10 + 2);
    } else {
      const words = typeof next === 'object' ? 'Whatever you think suits it.' : next;
      story.push(`- _Person answers ${lead.topic}: “${words}”_`);
      st = S.answerModule(st, lead.id, words, NOW + step * 10 + 2);
    }
  }
  report[sc.id] = r;
  lines.push(`\n## ${sc.id} — expected: ${sc.expect}\n`, `Idea: “${sc.words}”`, ...story);
  if (r.ended === 'made') lines.push(`\n<details><summary>Brief handed to the designer</summary>\n\n\`\`\`\n${S.designBriefOf(st)}\n\`\`\`\n</details>\n`);
  else lines.push(`\n_(waiting for the model’s plan: ${r.waiting})_\n`);
  console.log(`${sc.id}: ${r.rounds.join(' → ') || 'waiting'}${r.waiting ? ' … waiting' : ''} (raised ${r.raised}, aids ${r.aids.join(',') || 'none'}, repeated ${r.repeated}, open at Generate ${r.openAtGenerate})`);
  // the brief handed to the designer keeps every word the person gave: their idea, their answers, their notes, verbatim
  const handed = S.designBriefOf(st);
  const theirs = [sc.words, ...sc.replies.filter((x) => typeof x === 'string' && !S.wantsMake(x)), ...sc.replies.filter((x) => typeof x === 'object' && x.note).map((x) => x.note)];
  r.lost = theirs.filter((w) => !handed.includes(w.trim()));
  r.handedChars = handed.length;
  writeFileSync(join(OUT, `brief-${sc.id}.txt`), handed);
  writeFileSync(join(OUT, `state-${sc.id}.json`), JSON.stringify(st, null, 1));
}

writeFileSync(join(OUT, 'transcripts.md'), lines.join('\n'));
writeFileSync(join(OUT, 'report.json'), JSON.stringify({ at: new Date().toISOString(), scenarios: report }, null, 1));
writeFileSync(join(OUT, 'pending.json'), JSON.stringify(pending, null, 1));
if (LIVE) {
  const ms = [...live.ms].sort((a, b) => a - b);
  const q = (f) => (ms.length ? ms[Math.min(ms.length - 1, Math.floor(f * ms.length))] : 0);
  const sum = { calls: live.calls, failed: live.failed, models: [...live.models], costUsd: Math.round(live.cost * 1e5) / 1e5, msMedian: q(0.5), msP90: q(0.9), lostWords: Object.fromEntries(Object.entries(report).map(([k, v]) => [k, v.lost ?? []])) };
  writeFileSync(join(OUT, 'live.json'), JSON.stringify(sum, null, 1));
  console.log(`live: ${sum.calls} calls on ${sum.models.join(', ')}, ${sum.failed} failed, US$${sum.costUsd} in all, ${sum.msMedian} ms median, ${sum.msP90} ms at the 90th percentile`);
}
console.log(`\n${pending.length} waiting: ${EX}`);
for (const p of pending) console.log(`  ${p.key} (${p.scenario})`);
