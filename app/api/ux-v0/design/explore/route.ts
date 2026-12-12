// app/api/ux-v0/design/explore/route.ts
// POST { context, picture? } → { explored } — continuous creative questioning on a design (lib/ux-v0/design/explore.ts).
//
// The creative director (the question model) is shown the artboard as it rendered — the picture, what was measured of
// its form, the faces it is set in, its elements — with the brief, what is decided and the person's own words, and
// knowledge the design library retrieved for it here on the server (notes, works it may show by id, faces worth trying).
// It answers under a strict schema: questions to ask (each with the interface it chose, every option with the art
// direction it stands for), or a direction to carry out, or nothing worth asking. normalizeExplored holds it to shape;
// references are kept only if the library offered them, elements and artboards only if they exist. Nothing is stored.
// The browser never waits on this: when it fails, the person's words go to the designer as they are.

import { NextRequest } from 'next/server';
import { withMeter } from '@/lib/token-meter';
import { formatFor } from '@/lib/ux-v0/schemas';
import { MAX_TOKENS } from '@/lib/ux-v0/model';
import { bad, imageDataUrl, projectIdOf, readBodyPrinted } from '@/lib/ux-v0/route-kit';
import { admit, refuse, runStage } from '@/lib/ux-v0/stage-server';
import { memoryPromptLines, paletteMemory, usedForBrowser } from '@/lib/ux-v0/memory-server';
import { exploreSystem, exploreUser, normalizeExploreContext, normalizeExplored } from '@/lib/ux-v0/design/explore';
import { retrieve } from '@/lib/ux-v0/knowledge/retrieve';
import { directorCards } from '@/lib/ux-v0/knowledge/context';
import { briefSubject } from '@/lib/ux-v0/studio/discover';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export const POST = withMeter(async function POST(req: NextRequest) {
  const a = await admit(req);
  if (!a.ok) return a.res;
  const { body, print } = await readBodyPrinted(req, 2_000_000);
  if (!body) return refuse(req, bad('The design is needed.'));
  const context = normalizeExploreContext(body.context);
  if (!context) return refuse(req, bad('The design is needed.'));
  const picture = imageDataUrl(body.picture, 900_000);
  // what the library offers this moment: the brief and the person's words, the signs measured on the sheet
  const k = retrieve({
    words: [context.words, ...context.signs].join(' . '),
    brief: briefSubject(context.brief),
    format: context.artboard.format,
    artboards: 1,
    seen: { faces: context.recentFaces },
    purpose: 'explore',
  });
  const cards = directorCards(k);
  context.knowledge = { notes: cards.notes, faces: cards.faces, refs: cards.precedents.map(({ lesson, ...card }) => ({ ...card, lesson })) };

  const mem = await paletteMemory(
    { userId: a.userId, orgId: a.orgId },
    { intent: 'explore', projectId: projectIdOf(body.projectId), companyId: body.companyId, query: [context.words, ...context.signs].join(' . '), directions: 3, seed: Date.now() % 997 }
  );

  return runStage(req, { userId: a.userId, orgId: a.orgId, projectId: projectIdOf(body.projectId), fingerprint: print }, {
    stage: 'design-explore',
    operation: 'question',
    label: `ux-v0/design-${context.mode}`,
    budgetMs: 45_000,
    prompt: {
      system: exploreSystem(),
      // what the person's memory says (lib/ux-v0/memory-server.ts): what is decided for this project or brand is not
      // asked again; their taste is offered as one option, never assumed; nothing at all when memory is off for it
      user: exploreUser(context) + memoryPromptLines(mem),
      maxTokens: MAX_TOKENS['design-explore'],
      temperature: 0.5,
      format: formatFor('design-explore'),
      cacheScope: 'design-explore',
      ...(picture ? { images: [{ url: picture, detail: 'high' as const }], extraChars: 6000 } : {}),
    },
    finish: (asked) => {
      const explored = normalizeExplored(asked.json, context);
      if (!explored) return { status: 422, body: { error: 'The answer came back in a shape SocriaUX cannot use.', unreadable: true } };
      return { body: { explored, memory: { mode: mem.mode, used: usedForBrowser(mem.used) } } };
    },
  });
});
