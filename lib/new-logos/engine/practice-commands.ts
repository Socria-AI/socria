// lib/new-logos/engine/practice-commands.ts — PRACTICE IN THE WORKSPACE, through the same commands as everything else.
//
// A practice problem is an open question in the workspace, made from a skill, a level and a seed (its id carries all
// three, so its answer is worked out again whenever it is needed and never stored where it would show). Answering
// records the attempt on the problem in plain words; the attempts are what mastery and the next level are worked out
// from, so the record the student sees is the record the choice of problem uses. Hints and the worked solution come
// only when asked for, and attempts after the solution has been shown do not count.
//
// No request to the assistant: every problem, check and diagnosis is deterministic (lib/new-logos/practice.ts).

import { itemById, type RepItem } from '../representation';
import type { RepOp } from '../representation-ops';
import { repRef } from '../rep-layout';
import * as P from '../practice';
import type { WorkspaceCtx } from './resolve';

type Args = Record<string, unknown>;
type Plan = { label: string; rep?: RepOp[]; result?: string[]; ui?: { do: string; [k: string]: unknown }[] };
type Def = { id: string; title: string; hint: string; needs: 'none'; available: (ctx: WorkspaceCtx, sel: { items: RepItem[] }) => boolean; plan: (ctx: WorkspaceCtx, a: Args) => Plan | { error: string } };
const err = (error: string) => ({ error });

type Practice = Extract<RepItem, { kind: 'unknown' }>;
const problems = (ctx: WorkspaceCtx): Practice[] => ctx.rep.items.filter((i): i is Practice => i.kind === 'unknown' && i.id.startsWith('u_pr_') && !!P.problemOf(i.id));
const OFFER = 'derivatives (the power, chain or product rule), integrals, linear or quadratic equations, limits, market equilibrium, kinematics, Ohm’s law or determinants';

/** The problem meant: the one selected, else the latest still open (or, when `any`, the latest of all). */
function current(ctx: WorkspaceCtx, any = false): Practice | null {
  const all = problems(ctx);
  const sel = ctx.selection.map((r) => r.replace(/^r:/, '')).map((id) => all.find((p) => p.id === id)).find((p): p is Practice => !!p);
  if (sel) return sel;
  const open = all.filter((p) => !p.answer);
  return (open[open.length - 1] ?? (any ? all[all.length - 1] : undefined)) ?? null;
}
const pct = (x: number) => `${Math.round(x * 100)}%`;
/** A line added to a problem's record, dropping the oldest attempts if the record would grow past what it holds. */
function appendLine(detail: string | undefined, line: string): string {
  const lines = [...(detail ?? '').split('\n').filter(Boolean), line];
  const shown = lines.some((l) => /^Solution shown\b/.test(l));
  while (lines.join('\n').length > 1900 && lines.length > 1) lines.shift();
  if (shown && !lines.some((l) => /^Solution shown\b/.test(l))) lines.unshift('Solution shown.');
  return lines.join('\n');
}

export function PRACTICE_COMMANDS(): Def[] {
  return [
    {
      id: 'practice',
      title: 'Practise',
      hint: 'A problem at the right level, checked when you answer',
      needs: 'none',
      available: () => false,
      plan(ctx, a) {
        const topic = typeof a.topic === 'string' ? a.topic.trim() : '';
        const asked = topic ? P.skillFor(topic) : null;
        if (topic && !asked) return err(`There is no practice on “${topic}” here yet. Try ${OFFER}.`);
        const items = problems(ctx);
        const choice = P.nextProblem(items, asked);
        const taken = new Set(ctx.rep.items.map((i) => i.id));
        let seed = (Math.floor(ctx.now / 1000) % 900_000) + 1 + items.length * 13;
        while (taken.has(P.problemId({ skill: choice.skill, level: choice.level, seed }))) seed++;
        const p = P.makeProblem(choice.skill, choice.level, seed);
        const id = P.problemId(p);
        return {
          label: `${choice.why} Answer with “my answer is …”; ask for a hint if you need one.`,
          rep: [{ op: 'add', item: { id, kind: 'unknown', text: `Practice — ${P.SKILLS[p.skill].name}, level ${p.level}: ${P.pretty(p.prompt)}` } } as RepOp],
          result: [repRef(id)],
          ui: [{ do: 'focus', ref: repRef(id) }],
        };
      },
    },
    {
      id: 'practice-answer',
      title: 'Answer the practice problem',
      hint: 'Checked by the engine; the answer is never given away',
      needs: 'none',
      available: () => false,
      plan(ctx, a) {
        const given = String(a.answer ?? '').trim().replace(/^(?:my answer is|answer:?|i got)\s*/i, '');
        const it = current(ctx);
        if (!it) return err('There is no practice problem waiting for an answer here. Ask for one: “practise the chain rule”.');
        const p = P.problemOf(it.id)!;
        const v = P.checkAnswer(p, given);
        if (v.correct === null) return { label: v.message };
        const n = P.attemptsIn(it.detail).length + 1;
        const detail = appendLine(it.detail, P.attemptLine(n, given, v));
        const ops: RepOp[] = [{ op: 'update', id: it.id, set: { detail } } as RepOp];
        if (v.correct) ops.push({ op: 'answer', id: it.id, answer: given } as RepOp);
        // what the attempts now say: the estimate, and what would come next
        const after = problems(ctx).map((x) => (x.id === it.id ? { ...x, detail } : x));
        const rec = P.records(after).find((r) => r.skill === p.skill);
        const next = P.nextProblem(after, null);
        const label = v.correct
          ? `${v.message} ${rec ? `${rec.correct} of ${rec.attempts} right on ${P.SKILLS[p.skill].name}; estimated mastery ${pct(rec.mastery)}.` : ''} Say “another” for the next one (${next.why.replace(/\.$/, '')}).`
          : `${v.message}${v.gap && v.gap !== p.skill ? ` This points to ${P.SKILLS[v.gap].name}.` : ''} Try again, ask for a hint, or say “show the solution”.`;
        return { label, rep: ops, result: [repRef(it.id)] };
      },
    },
    {
      id: 'practice-hint',
      title: 'A hint',
      hint: 'A nudge for the practice problem, not the answer',
      needs: 'none',
      available: () => false,
      plan(ctx) {
        const it = current(ctx);
        if (!it) return err('There is no practice problem open here.');
        const p = P.problemOf(it.id)!;
        return { label: `Hint: ${p.hint}`, rep: [{ op: 'update', id: it.id, set: { detail: appendLine(it.detail, 'Hint asked.') } } as RepOp], result: [repRef(it.id)] };
      },
    },
    {
      id: 'practice-solution',
      title: 'Show the worked solution',
      hint: 'Only when asked; later attempts on it do not count',
      needs: 'none',
      available: () => false,
      plan(ctx) {
        const it = current(ctx, true);
        if (!it) return err('There is no practice problem here to show a solution for.');
        const p = P.problemOf(it.id)!;
        const sid = `s_${it.id.slice(2)}`.slice(0, 40);
        if (itemById(ctx.rep, sid)) return { label: 'The worked solution is already beside the problem.', ui: [{ do: 'focus', ref: repRef(sid) }] };
        return {
          label: 'The worked solution is beside the problem. Attempts on it from now on do not count towards mastery.',
          rep: [
            { op: 'add', item: { id: sid, kind: 'sequence', text: `Worked solution: ${P.pretty(p.prompt)}`, steps: p.steps.map((text) => ({ text: P.pretty(text) })) } } as RepOp,
            { op: 'relate', from: sid, to: it.id, kind: 'answers', status: 'established' } as RepOp,
            { op: 'update', id: it.id, set: { detail: appendLine(it.detail, 'Solution shown.') } } as RepOp,
          ],
          result: [repRef(sid)],
          ui: [{ do: 'focus', ref: repRef(sid) }],
        };
      },
    },
    {
      id: 'practice-progress',
      title: 'How practice is going',
      hint: 'Attempts, estimated mastery and gaps, per skill',
      needs: 'none',
      available: () => false,
      plan(ctx) {
        const recs = P.records(problems(ctx));
        if (!recs.length) return err(`Nothing practised here yet. Try “practise ${'the chain rule'}”.`);
        const id = 'p_prprogress';
        const rows = recs.map((r) => [P.SKILLS[r.skill].short, String(r.attempts), String(r.correct), pct(r.mastery), String(r.level), r.gaps.map((g) => P.SKILLS[g].short).join(', ') || '—']);
        const weakest = [...recs].sort((x, y) => x.mastery - y.mastery)[0];
        const ops: RepOp[] = [];
        if (itemById(ctx.rep, id)) ops.push({ op: 'remove', id } as RepOp);
        ops.push({ op: 'add', item: { id, kind: 'matrix', text: 'Practice so far (mastery is an estimate from your attempts)', columns: [{ name: 'Skill' }, { name: 'Tries' }, { name: 'Right' }, { name: 'Mastery' }, { name: 'Level' }, { name: 'Gaps' }], rows } } as RepOp);
        return { label: `${recs.length} skill${recs.length === 1 ? '' : 's'} practised. Least secure: ${P.SKILLS[weakest.skill].name} (${pct(weakest.mastery)})${weakest.gaps.length ? `; mistakes there point to ${weakest.gaps.map((g) => P.SKILLS[g].name).join(' and ')}` : ''}.`, rep: ops, result: [repRef(id)], ui: [{ do: 'focus', ref: repRef(id) }] };
      },
    },
  ];
}
