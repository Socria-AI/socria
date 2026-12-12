// lib/ux-v0/exchange/behaviour.ts — how a design moves, answers and reflows, read from its own CSS and markup.
//
// Only what the design writes is reported: its animations and @keyframes, transitions, the states it styles (hover,
// focus, active), the links between its screens (data-go), and, for pages, the conditions it changes under (@media,
// @container) with what changes, and the fluid units it is built with. Nothing is inferred beyond that; where the design
// says nothing, the files say so instead of inventing behaviour.

import type { DesignArtboard, DesignDoc } from '../design/doc';
import type { Parse } from '../design/elements';
import { parseCss } from '../dsi/css-parse';

const styleOf = (html: string) => [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join('\n');
const STATE = /:(hover|focus|focus-visible|focus-within|active|checked|target)\b/;

export interface Behaviour {
  artboard: DesignArtboard;
  animations: { selector: string; value: string }[];
  keyframes: string[];
  transitions: { selector: string; value: string }[];
  states: { selector: string; props: string[] }[];
  links: { text: string; to: string }[];
  /** how long it moves, when it is a motion piece */
  seconds?: number;
  reducedMotion: boolean;
}

export interface Reflow {
  artboard: DesignArtboard;
  conditions: { when: string; changes: { selector: string; props: string[] }[] }[];
  fluid: string[];
}

/** Each artboard's movement and interaction (only those that have any). */
export function behaviourOf(doc: DesignDoc, parse: Parse): Behaviour[] {
  const out: Behaviour[] = [];
  const names = new Map(doc.artboards.map((a) => [a.id, a.name]));
  for (const a of doc.artboards) {
    const css = styleOf(a.html);
    const sheet = parseCss(css);
    const b: Behaviour = { artboard: a, animations: [], keyframes: [...new Set([...css.matchAll(/@keyframes\s+([\w-]+)/gi)].map((m) => m[1]))], transitions: [], states: [], links: [], reducedMotion: /prefers-reduced-motion/i.test(css) };
    if (a.seconds) b.seconds = a.seconds;
    for (const r of sheet.rules) {
      if (r.context.some((c) => /@keyframes/i.test(c))) continue;
      const sel = r.selectors.join(', ');
      for (const d of r.decls) {
        if (/^animation(-name)?$/.test(d.prop) && !/^none$/i.test(d.value.trim())) b.animations.push({ selector: sel, value: d.value });
        else if (/^transition(-property)?$/.test(d.prop) && !/^none$/i.test(d.value.trim())) b.transitions.push({ selector: sel, value: d.value });
      }
      if (r.selectors.some((s) => STATE.test(s))) b.states.push({ selector: sel, props: r.decls.map((d) => `${d.prop}: ${d.value}`) });
    }
    if (a.html.includes('data-go="')) {
      const body = parse(`<!doctype html><body>${a.html}</body>`).body;
      for (const el of Array.from(body.querySelectorAll('[data-go]'))) {
        const to = el.getAttribute('data-go') ?? '';
        b.links.push({ text: (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 80) || `<${el.tagName.toLowerCase()}>`, to: names.get(to) ?? to });
      }
    }
    if (b.animations.length || b.keyframes.length || b.transitions.length || b.states.length || b.links.length || b.seconds) out.push(b);
  }
  return out;
}

/** How each page reflows (web artboards), from its own CSS and the shared tokens. */
export function reflowOf(doc: DesignDoc): Reflow[] {
  const out: Reflow[] = [];
  for (const a of doc.artboards.filter((x) => x.medium === 'web')) {
    const css = `${doc.tokens}\n${styleOf(a.html)}`;
    const sheet = parseCss(css);
    const by = new Map<string, Map<string, Set<string>>>();
    for (const r of sheet.rules) {
      const when = r.context.filter((c) => /^@(media|container|supports)/i.test(c)).join(' and ');
      if (!when) continue;
      const m = by.get(when) ?? new Map<string, Set<string>>();
      by.set(when, m);
      const sel = r.selectors.join(', ');
      const props = m.get(sel) ?? new Set<string>();
      for (const d of r.decls) props.add(`${d.prop}: ${d.value}`);
      m.set(sel, props);
    }
    const fluid: string[] = [];
    if (/clamp\(/i.test(css)) fluid.push('clamp() sizes');
    if (/\d(\.\d+)?(vw|vh|svh|dvh|vmin|vmax)\b/i.test(css)) fluid.push('viewport units');
    if (/\b(auto-fit|auto-fill|minmax\()/i.test(css)) fluid.push('self-arranging grid columns');
    if (/\bflex-wrap\s*:\s*wrap/i.test(css)) fluid.push('wrapping flex rows');
    if (/max-width\s*:/i.test(css)) fluid.push('maximum widths');
    if (/\d%/.test(css)) fluid.push('percentages');
    out.push({ artboard: a, conditions: [...by].map(([when, m]) => ({ when, changes: [...m].map(([selector, p]) => ({ selector, props: [...p] })) })), fluid });
  }
  return out;
}
