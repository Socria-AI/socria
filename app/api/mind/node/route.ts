// app/api/mind/node/route.ts
// POST   → add an object by hand
// PATCH  → edit, re-type, re-status, archive, confirm or challenge one node
// DELETE → forget a node, or an edge, for good
//
// This is where the Memory page stops being a visualization. A graph you can
// only look at is a report; a graph you can correct is memory; a graph you can
// ADD TO is a workspace.
//
// POST arrived last and matters most for that third thing: until it existed,
// every object in the graph had been put there by an extractor, and the one
// participant who could not say "this too, and it rests on that" was the person
// whose thinking it was. The rules it writes under are in lib/workspace/write.ts
// — tombstones outrank it, duplicates are refused with the id of what is
// already there, and everything it writes is marked as stated by them, which is
// what makes it immune to being re-typed later.
//
// PATCH also records what an edit REACHED: correcting something other claims
// rest on leaves those claims marked as needing another look (lib/mind/waiting.ts).
// The marks say where to look and nothing else — no claim is re-decided, no
// standing is lowered, and only the person can clear one.

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { enforceRateLimit } from '@/lib/rate-limit';
import { listProjects, loadGraph, persistGraph } from '@/lib/mind/store';
import { challengeNode, confirmNode, forgetEdge, forgetNode } from '@/lib/mind/apply';
import { recordImpact } from '@/lib/mind/waiting';
import { createNode } from '@/lib/workspace/write';
import { NODE_STATUSES, MAX_CONTENT, MAX_LABEL, boundProvenance, clip, fingerprintNode, type NodeStatus } from '@/lib/mind/types';
import { secretIn } from '@/lib/memory/sensitive';

/**
 * Passwords, keys, tokens and card numbers are never memory, however they arrive (lib/memory/sensitive.ts). The
 * extractor's gate refuses them in conversation; this is the same rule for what is typed in by hand.
 */
const SECRET_REFUSED =
  'That looks like a password, key or other secret. Socria never keeps those in memory — keep it in a password manager instead.';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Add an object by hand.
 *
 * Refusals come back as 200 with `refused` rather than as errors, because every
 * one of them has something for the person to act on: the id of the thing that
 * is already there, or the fact that they forgot this in March. An HTTP error
 * would leave the interface with nothing to say but "that didn't work".
 */
export async function POST(req: NextRequest) {
  const { userId } = auth();
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const limited = await enforceRateLimit(req, userId, 'aux');
  if (limited) return limited;

  const body = await req.json().catch(() => null);
  const label = typeof body?.label === 'string' ? body.label : '';
  const type = typeof body?.type === 'string' ? body.type : '';
  if (!label || !type) return NextResponse.json({ error: 'What is it, and what kind?' }, { status: 400 });
  if (secretIn(`${label}\n${typeof body?.content === 'string' ? body.content : ''}\n${typeof body?.note === 'string' ? body.note : ''}`)) {
    return NextResponse.json({ ok: false, refused: 'secret', say: SECRET_REFUSED });
  }

  const before = await loadGraph(userId);
  const now = Date.now();
  let n = 0;
  const written = createNode(
    before,
    {
      type,
      label,
      content: typeof body?.content === 'string' ? body.content : '',
      note: typeof body?.note === 'string' ? body.note : undefined,
      // Only ever true because they were told it was forgotten and said to add
      // it anyway — the interface asks, this does not decide.
      reassert: body?.reassert === true,
    },
    {
      now,
      nextId: () => `m_${now.toString(36)}_h${(n++).toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    }
  );

  if (!written.ok) {
    return NextResponse.json({ ok: false, refused: written.reason, say: written.say, id: written.id ?? null });
  }

  const saved = await persistGraph(userId, before, written.graph);
  if (!saved.ok) return NextResponse.json({ error: 'Could not save that.' }, { status: 500 });
  return NextResponse.json({ ok: true, node: written.it, say: written.say });
}

export async function PATCH(req: NextRequest) {
  const { userId } = auth();
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const limited = await enforceRateLimit(req, userId, 'aux');
  if (limited) return limited;

  const body = await req.json().catch(() => null);
  const id = typeof body?.id === 'string' ? body.id : '';
  if (!id) return NextResponse.json({ error: 'Which node?' }, { status: 400 });
  const typed = [body?.label, body?.content, body?.challenge].filter((v): v is string => typeof v === 'string').join('\n');
  if (typed && secretIn(typed)) return NextResponse.json({ error: SECRET_REFUSED, refused: 'secret' }, { status: 422 });

  const before = await loadGraph(userId);
  const node = before.nodes.find((n) => n.id === id);
  if (!node) return NextResponse.json({ error: 'No such node.' }, { status: 404 });

  const now = Date.now();
  let after = before;

  // Challenging is not editing and not deleting. The claim stays, marked, with
  // the person's disagreement attached — because a claim Socria got wrong is
  // part of the history of getting it wrong, and erasing it loses that. They
  // can still delete it outright if they want it gone.
  if (typeof body?.challenge === 'string' && body.challenge.trim()) {
    after = challengeNode(before, id, now, body.challenge);
  } else if (body?.confirm === true) {
    // "Yes — that's right": held as theirs, and never reworded by an extraction again
    after = confirmNode(before, id, now);
  } else {
    const label = typeof body?.label === 'string' ? clip(body.label, MAX_LABEL) : null;
    const content = typeof body?.content === 'string' ? clip(body.content, MAX_CONTENT) : null;
    const type = typeof body?.type === 'string' ? clip(body.type, 40) : null;
    const status =
      typeof body?.status === 'string' && (NODE_STATUSES as readonly string[]).includes(body.status)
        ? (body.status as NodeStatus)
        : null;

    after = {
      ...before,
      nodes: before.nodes.map((n) =>
        n.id !== id
          ? n
          : {
              ...n,
              label: label || n.label,
              content: content ?? n.content,
              type: type || n.type,
              status: status ?? n.status,
              // Their correction is a first-class ground, recorded like any
              // other — so the node's history says a person changed it, and
              // when, and what it said before (`prior`), rather than simply
              // showing different words than before. Bounded the way every
              // record is, so the first ground is never the one dropped.
              provenance: boundProvenance([
                ...n.provenance,
                {
                  kind: 'stated' as const,
                  surface: 'user' as const,
                  at: now,
                  note: 'edited by hand',
                  ...((label && label !== n.label) || (content !== null && content !== n.content) ? { prior: { label: n.label, content: n.content } } : {}),
                },
              ]),
              updatedAt: now,
            }
      ),
    };
  }

  const saved = await persistGraph(userId, before, after);
  if (!saved.ok) return NextResponse.json({ error: 'Could not save that.' }, { status: 500 });

  // What this edit reached. Best-effort and after the save: the edit is the
  // thing they asked for, and a store that cannot record the marks must not
  // make it look as though the edit failed.
  let reached: { marks: unknown[]; say: string } = { marks: [], say: '' };
  try {
    reached = await recordImpact(userId, after, id, now);
  } catch (e) {
    console.error('[socria/mind] could not record what that edit reached', e);
  }

  return NextResponse.json({
    ok: true,
    node: after.nodes.find((n) => n.id === id) ?? null,
    reached: reached.marks.length,
    say: reached.say,
  });
}

export async function DELETE(req: NextRequest) {
  const { userId } = auth();
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const limited = await enforceRateLimit(req, userId, 'aux');
  if (limited) return limited;

  const body = await req.json().catch(() => null);
  const id = typeof body?.id === 'string' ? body.id : '';
  const kind = body?.kind === 'edge' ? 'edge' : body?.kind === 'pending' ? 'pending' : 'node';
  if (!id) return NextResponse.json({ error: 'Which one?' }, { status: 400 });

  const before = await loadGraph(userId);

  // A claim noticed once and not yet believed. It is shown on the Memory
  // page, so it has to be dismissible there — a page that displays something
  // Socria is holding about somebody and gives them no way to say "no" is
  // showing them a thing they cannot act on.
  //
  // Dismissing writes a tombstone as well as clearing the sighting, because
  // otherwise the next conversation proposes it again and they dismiss it
  // again, for ever.
  if (kind === 'pending') {
    const claim = before.pending.find((p) => p.fingerprint === id);
    if (!claim) return NextResponse.json({ error: 'No such claim.' }, { status: 404 });
    const fp = fingerprintNode(claim.type, claim.label);
    const after = {
      ...before,
      pending: before.pending.filter((p) => p.fingerprint !== id),
      tombstones: before.tombstones.includes(fp)
        ? before.tombstones
        : [...before.tombstones, fp],
    };
    const saved = await persistGraph(userId, before, after);
    if (!saved.ok) return NextResponse.json({ error: 'Could not save that.' }, { status: 500 });
    return NextResponse.json({ ok: true, forgotten: true });
  }
  // A Project's own node cannot be forgotten from here. Forgetting it would
  // leave the Project pointing at a node that no longer exists — its
  // conversations and files still filed under it, nothing new ever tied to
  // it again, and a tombstone stopping Socria from re-learning that the
  // person works on it at all. Deleting a Project is its own act, with its
  // own account of what goes and what stays; it lives in the folder's settings.
  if (kind === 'node') {
    const projects = await listProjects(userId).catch(() => []);
    const owner = projects.find((p) => p.nodeId === id);
    if (owner) {
      return NextResponse.json(
        { error: `This is your Project “${owner.name}”. Archive or delete it from its folder instead.` },
        { status: 409 }
      );
    }
  }

  // Both write a tombstone. Without one, deletion is theatre: the next
  // extraction notices the same thing and puts it back, and the person
  // concludes — correctly — that deleting does not work here.
  const after = kind === 'edge' ? forgetEdge(before, id) : forgetNode(before, id, Date.now());
  if (after === before) return NextResponse.json({ error: 'No such thing.' }, { status: 404 });

  const saved = await persistGraph(userId, before, after);
  if (!saved.ok) return NextResponse.json({ error: 'Could not save that.' }, { status: 500 });
  return NextResponse.json({ ok: true, forgotten: true });
}
