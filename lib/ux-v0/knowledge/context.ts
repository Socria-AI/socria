// lib/ux-v0/knowledge/context.ts — a pack of knowledge written for the model that will use it, compactly.
//
// The designer (Claude) gets reasoning: each principle with when it is wrong and how it fails, each precedent as the
// lesson it teaches with where it would be wrong, history as principle, the faces worth considering with what their
// letters do — and the instruction that none of it is a layout. The look and the review get what to judge this
// brief by. The creative director (Luna) gets the same knowledge as short plain notes and cards it can show (a
// precedent's picture link, a face's name), to ask better questions without using the words.
//
// Bounded: each list is already cut to its budget by retrieval; here each record is cut to its essentials, so the
// whole section stays within a couple of thousand tokens.

import type { FaceCandidate, KnowledgePack } from './retrieve';

const cut = (s: string | undefined, n: number) => {
  const t = (s ?? '').replace(/\s+/g, ' ').trim();
  if (t.length <= n) return t;
  const i = t.lastIndexOf(' ', n);
  return `${t.slice(0, i > n * 0.6 ? i : n)}…`;
};
// (a stop ends a sentence only before a space and a capital, or at the end: "about 1.618" and "e.g." do not)
const firstSentence = (s: string, n = 220) => cut((s.match(/^.+?[.!?](?=\s+[A-Z“"‘'(]|\s*$)/s) ?? [s])[0], n);
/** a record's phrase set inside a sentence of ours: cut, without its own closing stop */
const clause = (s: string | undefined, n: number) => cut(s, n).replace(/[\s.;:,]+$/, '');

/** The knowledge section of the designer's message (empty when nothing was retrieved). */
export function knowledgeLines(k: KnowledgePack): string[] {
  const out: string[] = [];
  const p = k.problem;
  if (!k.heuristics.length && !k.precedents.length && !k.history.length && !k.faces.length && !k.media.length) return out;
  out.push(`## Knowledge for this request (retrieved for it from SocriaUX's design library — reasoning to weigh, never a layout to copy or a rule to obey)`);
  if (k.media.length) out.push(`The medium: ${k.media.map((m) => `${m.title} — ${m.considerations.slice(0, 3).map((c) => cut(c, 110)).join('; ')}`).join(' | ')}`);
  if (k.heuristics.length) {
    out.push('Principles that bear on it (each with where it is wrong — this brief decides):');
    for (const h of k.heuristics) out.push(`- ${h.title}: ${firstSentence(h.principle)} Useful when: ${clause(h.useful_when[0], 120)}. Wrong when: ${clause(h.inappropriate_when[0], 120)}. Fails as: ${clause(h.failure_modes[0], 110)}.`);
  }
  if (k.comparisons.length) {
    out.push('A judgement worth having in mind:');
    for (const c of k.comparisons) out.push(`- ${c.problem} (${cut(c.context, 90)}): weaker — ${cut(c.weaker, 170)}; stronger — ${cut(c.stronger, 170)}. Not a rule: ${clause(c.not_a_rule, 120)}.`);
  }
  if (k.precedents.length) {
    out.push('Precedents (real works from open collections, for the relationships they teach — never reproduce a precedent\'s composition, geometry, imagery, marks or words; this work must not resemble them):');
    for (const r of k.precedents) {
      const a = r.analysis!;
      out.push(`- “${cut(r.source.title, 80)}”${r.source.creator ? `, ${cut(r.source.creator, 60)}` : ''}${r.source.date ? `, ${cut(r.source.date, 30)}` : ''} (${r.source.institution}): ${a.lessons.slice(0, 2).map((l) => cut(l, 150)).join(' ')} Wrong for: ${clause(a.inappropriate_for[0], 100)}.`);
    }
  }
  if (k.history.length) {
    out.push('History it touches, as principle (never as costume):');
    for (const h of k.history) out.push(`- ${h.name} (${h.period.from}${h.period.to ? `–${h.period.to}` : ''}): ${cut(h.principles.slice(0, 2).join(' '), 260)} Caution: ${clause(h.cautions[0], 140)}.`);
  }
  if (k.faces.length) {
    const req = k.faces.filter((f) => f.required);
    const rest = k.faces.filter((f) => !f.required);
    if (req.length) out.push(`Required faces (kept, approved or chosen by the person — use exactly these): ${req.map((f) => f.name).join(', ')}.`);
    if (rest.length) {
      const line = (f: (typeof rest)[number]) => `- ${f.name} — ${f.tradition.slice(0, 2).join(', ')}; ${f.voice.slice(0, 3).join(', ')}${f.displayOnly ? '; headlines only' : ''}${f.axes.length ? `; axes ${f.axes.slice(0, 3).join(', ')}` : ''}. ${cut(f.why, 125)}${f.cautions[0] ? ` (${clause(f.cautions[0], 80)})` : ''}`;
      out.push(`Faces worth considering (for what their letters do; any library face may be used; a face generated design reaches for by habit only with a reason that belongs to this brief):`);
      const groups: [FaceCandidate['basis'], string][] = [
        ['brief', 'Pointed to by words in this brief —'],
        ['text', 'Able to set its supporting words (dates, places, captions, paragraphs) —'],
        ['range', 'From other traditions, for range (nothing in the brief points to these; one is worth using only for a reason the brief gives) —'],
      ];
      for (const [basis, head] of groups) {
        const fs = rest.filter((f) => f.basis === basis);
        if (!fs.length) continue;
        out.push(head);
        for (const f of fs) out.push(line(f));
      }
    }
  }
  if (k.recentFaces.length) out.push(`Faces used in recent work for this person: ${k.recentFaces.join(', ')} — vary from them unless this brief needs them.`);
  if (k.recentIdeas.length) out.push(`Ideas in this person's recent work, in the designer's own words: ${k.recentIdeas.map((i) => `“${i}”`).join('; ')} — if this brief is one of theirs again, find a different idea, not the same one redrawn, unless the person asks for it.`);
  if (p.richness === 'rich') out.push('The brief asks for richness: develop relationships, layers, fine detail and a graphic language — complexity that serves the idea, never scattered decoration.');
  if (p.scripts.length) out.push(`The words need these writing systems: ${p.scripts.join(', ')} — choose faces that cover them.`);
  return out;
}

/** What the look or the review should judge this design by, for this brief. */
export function judgingLines(k: KnowledgePack, indicators: string[] = []): string[] {
  const out: string[] = [];
  if (k.media.length) out.push(`Judge it as ${k.media.map((m) => m.title.toLowerCase()).join(' and ')}: ${k.media.flatMap((m) => m.evaluation.slice(0, 4)).map((c) => cut(c, 110)).join('; ')}.`);
  for (const h of k.heuristics.filter((x) => x.domain === 'evaluation' || x.domain === 'richness').slice(0, 3)) out.push(`- ${h.title}: ${firstSentence(h.principle, 200)}`);
  if (indicators.length) out.push(`Measured signs that may mean it is less developed than the brief asks (judge against the brief — a deliberately simple design can be right): ${indicators.join('; ')}.`);
  return out;
}

export interface DirectorCards {
  notes: string[];
  precedents: { id: string; title: string; creator?: string; date?: string; institution: string; image: string; url: string; rights: string; lesson: string }[];
  faces: { name: string; tradition: string; voice: string }[];
}

/** The same knowledge for the creative director: short notes, and cards it may show. */
export function directorCards(k: KnowledgePack): DirectorCards {
  return {
    notes: [
      ...k.heuristics.map((h) => `${h.title}: ${firstSentence(h.principle, 180)} (wrong when: ${clause(h.inappropriate_when[0], 80)})`),
      ...k.comparisons.map((c) => `${c.problem}: ${cut(c.why, 160)}`),
      ...k.history.map((h) => `${h.name}: ${cut(h.principles[0], 160)}`),
    ].slice(0, 9),
    precedents: k.precedents
      .filter((r) => r.image?.url)
      .map((r) => ({ id: r.id, title: cut(r.source.title, 90), ...(r.source.creator ? { creator: cut(r.source.creator, 70) } : {}), ...(r.source.date ? { date: cut(r.source.date, 30) } : {}), institution: r.source.institution, image: r.image!.url, url: r.source.url, rights: r.rights.attribution ?? r.rights.statement, lesson: cut(r.analysis!.lessons[0], 160) })),
    faces: k.faces.map((f) => ({ name: f.name, tradition: f.tradition.slice(0, 2).join(', '), voice: f.voice.slice(0, 3).join(', ') })),
  };
}
