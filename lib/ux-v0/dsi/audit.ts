// lib/ux-v0/dsi/audit.ts — what a system shows about itself, measured.
//
// An identity brought in from a company's own files is rarely as tidy as it believes: one colour written out in four
// places, two steps of a scale that hold the same value, a ground that could not be told from a tint, a face named
// after the fallback that hides it. These are found by reading the values, never by judging them: each finding says
// what is there and names the tokens, so a person — or a review of the identity — can decide what it means. Nothing
// is changed, and nothing here is an opinion about whether the identity is good.

import { hexA, hexOf, parseColour } from './colour';
import type { SystemContent } from './schema';
import { isAlias, roleHex } from './tokens';

export interface SystemFinding {
  kind: 'one-colour-many-names' | 'flat-scale' | 'near-colours' | 'many-strengths' | 'role-missing' | 'role-unsure' | 'set-elsewhere' | 'face-unreached' | 'contrast';
  text: string;
  /** the tokens it is about */
  paths: string[];
}

const GENERIC = new Set(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-serif', 'ui-sans-serif', 'ui-monospace', 'ui-rounded', 'math', 'emoji', 'fangsong']);
const NEEDED = ['background', 'text', 'accent', 'display', 'body'] as const;
const WORD: Record<string, string> = { background: 'ground', text: 'text colour', accent: 'accent', display: 'display face', body: 'text face' };

const lum = (hex: string) => {
  const c = parseColour(hex)!;
  const f = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
};
const ratio = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const some = (ps: readonly string[], n = 6) => (ps.length > n ? `${ps.slice(0, n).join(', ')} and ${ps.length - n} more` : ps.join(', '));
const COUNT = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const count = (n: number) => COUNT[n] ?? String(n);
/** The variables a stylesheet's value referred to that were set nowhere in what was imported (import-css.ts). */
const absentOf = (ext: Record<string, unknown> | undefined): string[] => {
  const css = ext?.['org.socriaux.css'];
  const a = css && typeof css === 'object' ? (css as Record<string, unknown>).absent : null;
  return Array.isArray(a) ? a.filter((x): x is string => typeof x === 'string').slice(0, 8) : [];
};
const channelGap = (a: string, b: string) => {
  const p = parseColour(a)!;
  const q = parseColour(b)!;
  return Math.round(Math.max(Math.abs(p.r - q.r), Math.abs(p.g - q.g), Math.abs(p.b - q.b)) * 255);
};

/** What the system's own values show (see the head of this file). Ordered: the plainest first. */
export function auditSystem(c: SystemContent): SystemFinding[] {
  const out: SystemFinding[] = [];
  // colours written out as values (a reference to another token is one colour on purpose, and is not counted)
  const colours = Object.values(c.tokens)
    .filter((t) => t.type === 'color' && typeof t.value === 'string' && !isAlias(t.value) && !t.deprecated)
    .map((t) => ({ path: t.path, raw: String(t.value), hex: hexA(t.value), rgb: hexOf(t.value), a: parseColour(t.value)?.a ?? 1 }))
    .filter((t): t is { path: string; raw: string; hex: string; rgb: string; a: number } => !!t.hex && !!t.rgb);

  // steps of one scale that do not step
  const scales = new Map<string, { path: string; step: number; hex: string }[]>();
  for (const t of colours) {
    const m = /^(.+)\.(\d{1,4})$/.exec(t.path);
    if (m) scales.set(m[1], [...(scales.get(m[1]) ?? []), { path: t.path, step: Number(m[2]), hex: t.hex }]);
  }
  const flat = new Set<string>();
  for (const [, steps] of scales) {
    const s = [...steps].sort((a, b) => a.step - b.step);
    // (steps of one colour at different strengths are a different kind of scale: many-strengths, below)
    if (s.length < 3 || s.every((x) => x.hex.length > 7)) continue;
    for (let i = 1; i < s.length; i++) {
      if (s[i].hex !== s[i - 1].hex) continue;
      flat.add(s[i].hex);
      out.push({ kind: 'flat-scale', text: `${s[i - 1].path} and ${s[i].path} are the same colour (${s[i].hex}): the scale does not step between them.`, paths: [s[i - 1].path, s[i].path] });
    }
  }

  // one colour written out under several names
  const byHex = new Map<string, typeof colours>();
  for (const t of colours) byHex.set(t.hex, [...(byHex.get(t.hex) ?? []), t]);
  for (const [, ts] of [...byHex].sort((a, b) => b[1].length - a[1].length)) {
    if (ts.length < 2) continue;
    out.push({ kind: 'one-colour-many-names', text: `${ts[0].raw} is written out under ${count(ts.length)} names (${some(ts.map((t) => t.path))}): changed in one place, it stays as it was in the others.`, paths: ts.map((t) => t.path) });
  }

  // colours that are nearly, but not, one colour (opaque; one name for each value)
  const opaque = [...byHex.values()].map((ts) => ts[0]).filter((t) => t.a >= 0.999);
  const near: SystemFinding[] = [];
  for (let i = 0; i < opaque.length; i++)
    for (let j = i + 1; j < opaque.length; j++) {
      const gap = channelGap(opaque[i].rgb, opaque[j].rgb);
      if (gap > 0 && gap <= 4) near.push({ kind: 'near-colours', text: `${opaque[i].path} (${opaque[i].rgb}) and ${opaque[j].path} (${opaque[j].rgb}) are nearly one colour: no channel differs by more than ${gap} in 255.`, paths: [opaque[i].path, opaque[j].path] });
    }
  out.push(...near.slice(0, 4));

  // one colour kept at many strengths
  const byRgb = new Map<string, typeof colours>();
  for (const t of colours) if (t.a < 0.999) byRgb.set(t.rgb, [...(byRgb.get(t.rgb) ?? []), t]);
  for (const [rgb, ts] of byRgb) {
    const strengths = [...new Set(ts.map((t) => Math.round(t.a * 100)))].sort((a, b) => a - b);
    if (strengths.length < 5) continue;
    const close: string[] = [];
    for (let i = 1; i < strengths.length; i++) if (strengths[i] - strengths[i - 1] <= 5) close.push(`${strengths[i - 1]} and ${strengths[i]}`);
    const base = colours.find((t) => t.rgb === rgb && t.a >= 0.999)?.path ?? rgb;
    out.push({ kind: 'many-strengths', text: `${base} is kept at ${count(strengths.length)} strengths (${strengths.join(', ')}%)${close.length ? `; ${close.join(', ')} are within five points of each other` : ''}.`, paths: ts.map((t) => t.path) });
  }

  // what the products draw with: named, and named with confidence
  for (const role of NEEDED) {
    const b = c.roles[role];
    if (!b) out.push({ kind: 'role-missing', text: `No token is named as the ${WORD[role]}.`, paths: [] });
    else if (b.status === 'inferred' && b.confidence < 0.7) out.push({ kind: 'role-unsure', text: `The ${WORD[role]} could not be told with confidence: it was read as ${b.path} (${String(c.tokens[b.path]?.value ?? '').slice(0, 60)}).`, paths: [b.path] });
  }

  // values that lean on variables set somewhere the import did not see (a stylesheet of another theme, the
  // application at run time): read with their fallbacks, so what is drawn where those are set may differ
  const leaning = Object.values(c.tokens)
    .map((t) => ({ path: t.path, absent: absentOf(t.extensions) }))
    .filter((t) => t.absent.length);
  if (leaning.length) {
    const vars = [...new Set(leaning.flatMap((t) => t.absent))];
    out.push({ kind: 'set-elsewhere', text: `${count(leaning.length)} value${leaning.length === 1 ? '' : 's'} (${some(leaning.map((t) => t.path), 2)}) lean${leaning.length === 1 ? 's' : ''} on ${vars.length === 1 ? 'a variable' : 'variables'} the import never saw set (${some(vars, 2)}): read with ${vars.length === 1 ? 'its fallback' : 'their fallbacks'}, so the live ${leaning.length === 1 ? 'value' : 'values'} may differ.`, paths: leaning.map((t) => t.path) });
  }

  // a face named after the generic family that hides it (where the stack is all there is to go on)
  for (const t of Object.values(c.tokens)) {
    if (t.type !== 'fontFamily' || typeof t.value !== 'string' || isAlias(t.value) || absentOf(t.extensions).length) continue;
    const stack = t.value.split(',').map((x) => x.replace(/["']/g, '').trim()).filter(Boolean);
    const at = stack.findIndex((f) => GENERIC.has(f.toLowerCase()));
    const hidden = at >= 0 ? stack.slice(at + 1).filter((f) => !GENERIC.has(f.toLowerCase()) && !stack.slice(0, at).includes(f)) : [];
    if (hidden.length) out.push({ kind: 'face-unreached', text: `${t.path}: “${stack[at]}” (a generic family) comes before ${some(hidden, 3)} in the stack, so as it is written ${hidden.length === 1 ? 'that face is' : 'those faces are'} never reached.`, paths: [t.path] });
  }

  // can it be read
  const ground = roleHex(c, 'background');
  const ink = roleHex(c, 'text');
  const accent = roleHex(c, 'accent');
  if (ground && ink && ratio(ground, ink) < 4.5) out.push({ kind: 'contrast', text: `The text colour on the ground is ${ratio(ground, ink).toFixed(1)} to 1: ordinary text needs 4.5.`, paths: [c.roles.background!.path, c.roles.text!.path] });
  if (ground && accent && ratio(ground, accent) < 3) out.push({ kind: 'contrast', text: `The accent on the ground is ${ratio(ground, accent).toFixed(1)} to 1: it cannot carry words or thin lines there (3 is the least for large type).`, paths: [c.roles.background!.path, c.roles.accent!.path] });
  return out;
}

/**
 * The findings in the order they are best read: the first of each kind, then the second of each — so a system with
 * many copies of one colour does not crowd out the one thing said about its type.
 */
export function auditOrdered(fs: readonly SystemFinding[]): SystemFinding[] {
  const kinds = [...new Set(fs.map((f) => f.kind))];
  const by = new Map(kinds.map((k) => [k, fs.filter((x) => x.kind === k)]));
  const out: SystemFinding[] = [];
  for (let round = 0; out.length < fs.length; round++) for (const k of kinds) if (by.get(k)![round]) out.push(by.get(k)![round]);
  return out;
}

/** The findings as lines a review is told, in that order, to a number that can be read. */
export function auditSaid(fs: readonly SystemFinding[], n = 10): string[] {
  return auditOrdered(fs)
    .slice(0, n)
    .map((f) => {
      const line = `In the system itself: ${f.text}`;
      return line.length <= 200 ? line : `${line.slice(0, 199)}…`;
    });
}
