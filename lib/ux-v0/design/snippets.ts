// lib/ux-v0/design/snippets.ts — one designed element lifted out of an artboard, and placed in another, as it looks.
//
// An element on an artboard looks the way it does because of its markup, the rules of the artboard's <style> that
// reach it or its children, and the custom properties those rules use (the shared styles' colours and faces). Lifted
// out, all three travel with it: the element's own markup, only the rules that match something in it (tested against
// the element itself, not guessed from class names), and the values of the variables they use, frozen. Placed in
// another artboard it is wrapped in a scope of its own — its rules are prefixed with that scope, its variables set on
// it — so it looks as it did and nothing on the target artboard changes because it arrived.
// This is what a collection keeps of an element, and what a remix gives the designer as material.

import { prepareFragment, type Parse } from './elements';

export interface Snippet {
  /** the element's markup (its data-sx ids removed: it is given new ones where it lands) */
  html: string;
  /** the rules that reach it, each selector as written in its artboard */
  css: string;
  /** the custom properties those rules use, with the values they had */
  vars: Record<string, string>;
  /** its size where it was, in that artboard's pixels (when measured) */
  w?: number;
  h?: number;
  /** its words, for naming it */
  text: string;
}

const STYLE_TEXT = (d: Document): string =>
  Array.from(d.querySelectorAll('style'))
    .map((s) => s.textContent ?? '')
    .join('\n');

/** CSS text split into its top-level rules (with @media blocks kept whole), without a CSS engine. */
export function cssRules(css: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  const src = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) {
        out.push(src.slice(start, i + 1).trim());
        start = i + 1;
      }
    }
  }
  return out.filter(Boolean);
}

const splitSelectors = (sel: string): string[] => sel.split(',').map((s) => s.trim()).filter(Boolean);

/** Whether a selector matches the element or anything inside it (pseudo-classes and pseudo-elements stripped to test). */
function reaches(sel: string, root: Element): boolean {
  const test = sel.replace(/::?[a-z-]+(\([^)]*\))?/gi, '').trim();
  if (!test || /^(:root|html|body)$/i.test(test)) return false;
  try {
    if (root.matches(test)) return true;
    return !!root.querySelector(test);
  } catch {
    return false;
  }
}

/** The custom properties a CSS text uses (var(--x)), and those a tokens text defines. */
const usedVars = (css: string): string[] => [...new Set([...css.matchAll(/var\(\s*(--[\w-]+)/g)].map((m) => m[1]))];
export function definedVars(tokens: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of tokens.matchAll(/(--[\w-]+)\s*:\s*([^;}]+)/g)) if (!(m[1] in out)) out[m[1]] = m[2].trim();
  return out;
}

/** Element `id` of an artboard, lifted out with what makes it look as it does (see the head). Null when it is not there. */
export function extractElement(html: string, id: string, tokens: string, parse: Parse, box?: { w: number; h: number }): Snippet | null {
  const d = parse(`<!doctype html><html><head></head><body>${html}</body></html>`);
  const el = d.body.querySelector(`[data-sx="${id}"]`);
  if (!el) return null;
  const css = STYLE_TEXT(d);
  const kept: string[] = [];
  for (const rule of cssRules(css)) {
    const head = rule.slice(0, rule.indexOf('{')).trim();
    if (/^@media|^@supports/i.test(head)) {
      const inner = rule.slice(rule.indexOf('{') + 1, rule.lastIndexOf('}'));
      const sub = cssRules(inner).filter((r) => splitSelectors(r.slice(0, r.indexOf('{'))).some((s) => reaches(s, el)));
      if (sub.length) kept.push(`${head}{${sub.join('\n')}}`);
    } else if (/^@keyframes|^@font-face/i.test(head)) {
      // an animation or a face the element's rules name travels with it
      const name = /@keyframes\s+([\w-]+)/i.exec(head)?.[1];
      if (name ? new RegExp(`\\b${name}\\b`).test(css.replace(rule, '')) : true) kept.push(rule);
    } else if (splitSelectors(head).some((s) => reaches(s, el))) kept.push(rule);
  }
  // keyframes only if a kept rule names them
  const keptCss = kept.filter((r) => !/^@keyframes/i.test(r) || kept.some((k) => !/^@keyframes/i.test(k) && new RegExp(`\\b${/@keyframes\s+([\w-]+)/i.exec(r)?.[1]}\\b`).test(k))).join('\n');
  const all = { ...definedVars(tokens), ...definedVars(css) };
  const vars: Record<string, string> = {};
  const inline = el.outerHTML;
  for (const v of usedVars(`${keptCss}\n${inline}`)) if (all[v]) vars[v] = all[v];
  // a variable whose value names another is carried too
  for (let pass = 0; pass < 3; pass++) for (const v of Object.values(vars)) for (const w of usedVars(v)) if (all[w] && !vars[w]) vars[w] = all[w];
  const clone = el.cloneNode(true) as Element;
  for (const x of [clone, ...Array.from(clone.querySelectorAll('[data-sx]'))]) x.removeAttribute('data-sx');
  return { html: clone.outerHTML, css: keptCss, vars, ...(box ? { w: Math.round(box.w), h: Math.round(box.h) } : {}), text: (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 120) };
}

/** Every selector of a CSS text prefixed with a scope, so its rules reach only inside it (@media kept, @keyframes left). */
export function scopeCss(css: string, scope: string): string {
  return cssRules(css)
    .map((rule) => {
      const head = rule.slice(0, rule.indexOf('{')).trim();
      const body = rule.slice(rule.indexOf('{'));
      if (/^@media|^@supports/i.test(head)) return `${head}{${scopeCss(body.slice(1, body.lastIndexOf('}')), scope)}}`;
      if (/^@/.test(head)) return rule;
      // the element itself carried a class the rule names: the scope is its wrapper, so both "inside" and "itself" match
      return `${splitSelectors(head)
        .map((s) => `${scope} ${s}`)
        .join(', ')}${body}`;
    })
    .join('\n');
}

/**
 * Where something placed on an artboard goes. An artboard's fragment is drawn inside the frame's own root (.sx-root:
 * positioned, its own stacking context), so a new absolutely placed element belongs at the fragment's top level, beside
 * the work — unless the whole work sits in one wrapper (a single div, section… holding everything), which may carry
 * the artboard's ground: then it goes inside that wrapper, or a drawing placed behind the work would be hidden under
 * the wrapper's background. Never inside a heading, a paragraph or a drawing.
 */
const WRAPPER = /^(div|section|main|article|header|footer|figure|aside|nav)$/;
export function containerOf(body: Element): { el: Element; wrapper: boolean } {
  const kids = Array.from(body.children).filter((c) => !/^(style|script)$/i.test(c.tagName));
  if (kids.length === 1 && WRAPPER.test(kids[0].tagName.toLowerCase()) && kids[0].children.length) return { el: kids[0], wrapper: true };
  return { el: body, wrapper: false };
}
/** The first element of a container that is not a <style>: what something placed behind the work goes before. */
export const firstContent = (el: Element): Element | null => Array.from(el.children).find((c) => !/^(style|script)$/i.test(c.tagName)) ?? null;

/**
 * A snippet placed on an artboard at `at` (its pixels), absolutely, in a scope of its own (see the head), in front of
 * the work (containerOf says where). Returns the new fragment and the id of the placed wrapper.
 */
export function placeSnippet(html: string, sn: Snippet, at: { x: number; y: number }, parse: Parse, o: { scale?: number } = {}): { html: string; id: string } | null {
  const d = parse(`<!doctype html><html><body>${html}</body></html>`);
  const { el: root } = containerOf(d.body);
  const before = new Set(Array.from(d.body.querySelectorAll('[data-sx]')).map((e) => e.getAttribute('data-sx')));
  const scope = `sx-s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const wrap = d.createElement('div');
  wrap.setAttribute('class', `sx-snip ${scope}`);
  const vars = Object.entries(sn.vars)
    .map(([k, v]) => `${k}:${v}`)
    .join(';');
  wrap.setAttribute('style', `position:absolute;left:${Math.round(at.x)}px;top:${Math.round(at.y)}px;${sn.w ? `width:${sn.w}px;` : ''}${o.scale && o.scale !== 1 ? `transform:scale(${o.scale});transform-origin:0 0;` : ''}${vars}`);
  wrap.innerHTML = `${sn.css ? `<style>${scopeCss(sn.css, `.${scope}`)}</style>` : ''}${sn.html}`;
  // where it sat on its own artboard is not part of how it looks: its offsets are cleared, so the wrapper places it
  const el = Array.from(wrap.children).find((c) => c.tagName.toLowerCase() !== 'style');
  if (el) el.setAttribute('style', `${(el.getAttribute('style') ?? '').replace(/;?\s*$/, '')};left:0;top:0;right:auto;bottom:auto;margin:0`.replace(/^;/, ''));
  root.appendChild(wrap);
  const out = prepareFragment(d.body.innerHTML, parse);
  const d2 = parse(`<!doctype html><html><body>${out}</body></html>`);
  const added = Array.from(d2.body.querySelectorAll(`.${scope}[data-sx]`)).map((e) => e.getAttribute('data-sx')!).find((x) => !before.has(x));
  return added ? { html: out, id: added } : null;
}

/** A snippet as material for the designer: its markup and its rules, compact, with the values of its variables. */
export function snippetMaterial(sn: Snippet, from: string): string {
  const vars = Object.entries(sn.vars)
    .map(([k, v]) => `${k}: ${v}`)
    .join('; ');
  return [`From ${from}${sn.text ? ` (“${sn.text.slice(0, 60)}”)` : ''}:`, sn.html.slice(0, 3000), sn.css ? `<style>${sn.css.slice(0, 3000)}</style>` : '', vars ? `Its variables: ${vars}` : ''].filter(Boolean).join('\n');
}
