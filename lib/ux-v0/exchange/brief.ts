// lib/ux-v0/exchange/brief.ts — what a project is for, written out: the person's brief, the decisions they took, what
// they turned down, what they asked to keep, and what they liked in the references they brought.
//
// Everything here is the person's own record, kept by Palette as the work went on (design/doc.ts DesignMemory): it is
// copied out, never summarised or improved. When a project has none of it, there is no brief file at all.

import type { DesignState } from '../design/doc';

/** The owner's words as they wrote them, on one line (read raw by people and agents alike: nothing is escaped). */
const md = (s: string) => s.replace(/\s*\n\s*/g, ' ');

/** CREATIVE_BRIEF.md for a project, or '' when the project holds no brief, decision or rule to write. */
export function creativeBriefMarkdown(s: DesignState, name: string): string {
  const m = s.memory;
  const pins = m.pins;
  const refs = (m.references ?? []).filter((r) => r.words || r.likes.length || r.avoid);
  const has = !!m.brief.trim() || m.decisions.length || m.rejected.length || !!pins?.faces?.length || !!pins?.colours?.length || !!pins?.require?.length || refs.length;
  if (!has) return '';
  const L = [`# ${md(name)} — creative brief`, ''];
  L.push(`A ${md(s.kind || 'design')} project. Everything below is the owner's own record, as Palette kept it while the work was made: it is the intent the design answers to.`, '');
  if (m.brief.trim()) L.push('## The brief', '', ...m.brief.trim().split('\n').map((l) => (l.trim() ? `> ${l}` : '>')), '');
  if (m.decisions.length) L.push('## Decisions taken', '', ...m.decisions.map((d) => `- ${md(d)}`), '');
  if (m.rejected.length) L.push('## Turned down', '', 'Proposals the owner said no to. Do not bring them back.', '', ...m.rejected.map((d) => `- ${md(d)}`), '');
  if (pins?.faces?.length || pins?.colours?.length || pins?.require?.length) {
    L.push('## What must be kept', '');
    if (pins.faces?.length) L.push(`- Typefaces: ${pins.faces.map(md).join(', ')} — no others.`);
    if (pins.colours?.length) L.push(`- Colours: ${pins.colours.join(', ')} — their tints and shades count as theirs; no others.`);
    if (pins.require?.length) L.push(`- Colours that must appear, exactly: ${pins.require.join(', ')}.`);
    L.push('');
  }
  if (m.allowed && (m.allowed.faces?.length || m.allowed.colours?.length)) L.push('## Allowed for this project only', '', ...(m.allowed.faces?.length ? [`- Typefaces beyond the brand: ${m.allowed.faces.map(md).join(', ')}`] : []), ...(m.allowed.colours?.length ? [`- Colours beyond the brand: ${m.allowed.colours.join(', ')}`] : []), '');
  if (refs.length) {
    L.push('## References and what was liked in them', '', 'Qualities to carry over, never copied: not their composition, imagery or marks.', '');
    const named = new Map(s.assets.map((a) => [a.id, a.name]));
    for (const r of refs) L.push(`- ${md(named.get(r.asset) ?? 'A reference picture')}: ${[r.likes.length ? `its ${r.likes.join(', ')}` : '', r.words ? `“${md(r.words)}”` : '', r.avoid ? `not: “${md(r.avoid)}”` : ''].filter(Boolean).join('; ')}`);
    L.push('');
  }
  return `${L.join('\n').trimEnd()}\n`;
}
