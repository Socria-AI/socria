// lib/ux-v0/exchange/web.ts — web pages and stylesheets brought into Palette as artboards, and what could not come.
//
// A PALETTE ARTBOARD IS HTML AND CSS, so a page comes in as itself: its styles and its markup become an artboard's
// fragment, drawn by the same sandboxed frame as everything else. What a static artboard cannot be is said, never
// faked: scripts are removed (the page's behaviour does not come with it), forms stop posting, frames and embeds go,
// and every address that would reach the network — remote pictures, stylesheets, fonts, @import — is taken out, so
// opening an imported page tells nobody it was opened. A stylesheet the page links is read in when it came in the same
// import; a picture it shows is kept when its file came too (it becomes one of the project's pictures). Each of these
// is counted and said.
//
// What is NOT promised: a page built by JavaScript arrives as the markup it shipped, often nearly empty; layout that
// depends on the window (vh, media queries for other widths) is drawn at the artboard's width; web fonts not in
// Palette's library are drawn in a fallback face until their files are imported. The import says which apply.

import { prepareFragment, type Parse } from '../design/elements';

export interface WebImportInput {
  /** the page's file name (its folder is where relative addresses start) */
  name: string;
  html: string;
  /** stylesheets that came in the same import, by their path (as written in an archive, or their file name) */
  stylesheets?: ReadonlyMap<string, string>;
  /** pictures that came in the same import: their path → the project asset id they became */
  pictures?: ReadonlyMap<string, string>;
  /** the project's own pictures, by id. A page coming back from a handoff package shows them as ASSETS/<id>.<ext>,
   *  and links the package's TOKENS/tokens.css and FONTS/fonts.css: those are the project's own tokens and faces,
   *  which the artboard already draws with, so they are neither missing nor needed. */
  projectAssets?: ReadonlySet<string>;
}

export interface WebImport {
  /** the artboard's fragment: its <style> and its markup, every element with its id */
  html: string;
  title: string;
  /** what was removed or not brought, said plainly */
  removed: string[];
  /** limits of the conversion that apply to this page */
  limits: string[];
  /** stylesheets it linked that were not in the import */
  missingStyles: string[];
  /** pictures it shows that were not in the import */
  missingPictures: string[];
  /** a width the page asks for (a fixed-width body or wrapper), when it says one */
  width: number | null;
}

const REMOTE = /^\s*(?:[a-z][a-z0-9+.-]*:)?\/\//i;
const bump = (m: Map<string, number>, k: string, n = 1) => m.set(k, (m.get(k) ?? 0) + n);

/** A relative address resolved against the folder of the file it is written in ("css/site.css" from "pages/a.html"). */
export function resolveRelative(from: string, href: string): string | null {
  const h = href.trim().replace(/[?#].*$/, '');
  if (!h || REMOTE.test(h) || /^[a-z][a-z0-9+.-]*:/i.test(h)) return null;
  const base = from.includes('/') ? from.slice(0, from.lastIndexOf('/') + 1) : '';
  const parts = (h.startsWith('/') ? h.slice(1) : base + h).split('/');
  const out: string[] = [];
  for (const p of parts) {
    if (!p || p === '.') continue;
    if (p === '..') {
      if (!out.length) return null;
      out.pop();
    } else out.push(decodeURIComponentSafe(p));
  }
  return out.join('/');
}

const decodeURIComponentSafe = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/** Find a file in the import by a path, then by its name alone (a page and its files are often dropped flat). */
function findIn<T>(m: ReadonlyMap<string, T> | undefined, path: string | null): T | undefined {
  if (!m || !path) return undefined;
  if (m.has(path)) return m.get(path);
  const leaf = path.split('/').pop()!.toLowerCase();
  for (const [k, v] of m) if (k.split('/').pop()!.toLowerCase() === leaf) return v;
  return undefined;
}

/**
 * CSS made safe for an artboard: no @import, no address outside the import (remote url() removed, a relative one
 * becoming asset:<id> when its picture came too), no expressions or bindings. Returns the CSS and what was removed.
 */
export function sanitizeCss(css: string, o: { from?: string; pictures?: ReadonlyMap<string, string>; removed?: Map<string, number>; missing?: Set<string>; own?: (href: string) => string | null } = {}): string {
  const removed = o.removed ?? new Map<string, number>();
  let s = css.replace(/@import\s+[^;]+;?/gi, () => (bump(removed, '@import rules (stylesheets fetched from elsewhere)'), ''));
  s = s.replace(/expression\s*\([^)]*\)|behavior\s*:[^;}]+|-moz-binding\s*:[^;}]+|javascript:|vbscript:/gi, () => (bump(removed, 'script-like style values'), ''));
  s = s.replace(/url\(\s*(['"]?)([^'")]*)\1\s*\)/gi, (whole, _q, raw: string) => {
    const href = raw.trim();
    if (/^data:(image|font|application\/font|application\/x-font)/i.test(href) || /^#/.test(href)) return whole;
    if (/^asset:[\w-]+$/.test(href)) return whole;
    if (REMOTE.test(href) || /^[a-z][a-z0-9+.-]*:/i.test(href)) {
      bump(removed, 'addresses outside the page (remote pictures and fonts)');
      return 'none';
    }
    const id = findIn(o.pictures, resolveRelative(o.from ?? '', href)) ?? o.own?.(href);
    if (id) return `url(asset:${id})`;
    o.missing?.add(href);
    return 'none';
  });
  return s;
}

/** A page as an artboard fragment (see the head of this file). */
export function importWebPage(input: WebImportInput, parse: Parse): WebImport {
  const removed = new Map<string, number>();
  const limits: string[] = [];
  const missingStyles: string[] = [];
  const missingPictures = new Set<string>();
  const own = (href: string): string | null => {
    const m = /(?:^|\/)ASSETS\/([\w-]{1,96})\.[a-z0-9]{2,5}$/i.exec(href.trim().replace(/[?#].*$/, ''));
    return m && input.projectAssets?.has(m[1]) ? m[1] : null;
  };
  const doc = parse(/<html[\s>]|<body[\s>]|<head[\s>]/i.test(input.html) ? input.html : `<!doctype html><html><head></head><body>${input.html}</body></html>`);
  const title = (doc.querySelector('title')?.textContent ?? '').trim().slice(0, 120);
  const scripts = Array.from(doc.querySelectorAll('script'));
  if (scripts.length) {
    bump(removed, 'scripts (the page’s behaviour does not come with it)', scripts.length);
    const text = scripts.map((s) => s.textContent ?? '').join('');
    for (const s of scripts) s.remove();
    const bodyText = (doc.body?.textContent ?? '').replace(/\s+/g, '').length;
    if (bodyText < 40 && text.length > 200) limits.push('This page is built by JavaScript: what arrives is the little markup it ships, not what a browser shows after its scripts run. A screenshot or a saved copy of the rendered page imports more faithfully.');
  }
  // styles: inline <style>, and <link rel=stylesheet> read from the import
  const styles: string[] = [];
  for (const el of Array.from(doc.querySelectorAll('style, link'))) {
    if (el.tagName.toLowerCase() === 'style') {
      styles.push(sanitizeCss(el.textContent ?? '', { from: input.name, pictures: input.pictures, removed, missing: missingPictures, own }));
      continue;
    }
    const rel = (el.getAttribute('rel') ?? '').toLowerCase();
    if (!rel.split(/\s+/).includes('stylesheet')) continue;
    const href = el.getAttribute('href') ?? '';
    if (REMOTE.test(href)) {
      bump(removed, 'stylesheets linked from other sites (not fetched)');
      continue;
    }
    if (input.projectAssets && /(?:^|\/)(?:TOKENS\/tokens|FONTS\/fonts)\.css$/i.test(href.replace(/[?#].*$/, ''))) continue;
    const path = resolveRelative(input.name, href);
    const css = findIn(input.stylesheets, path);
    if (css === undefined) missingStyles.push(href.slice(0, 200));
    else styles.push(sanitizeCss(css, { from: path ?? '', pictures: input.pictures, removed, missing: missingPictures, own }));
  }
  const body = doc.body ?? doc.createElement('body');
  for (const el of Array.from(body.querySelectorAll('style'))) {
    styles.push(sanitizeCss(el.textContent ?? '', { from: input.name, pictures: input.pictures, removed, missing: missingPictures, own }));
    el.remove();
  }
  // what the frame would drop anyway, counted so it can be said
  const count = (sel: string, label: string) => {
    const n = body.querySelectorAll(sel).length;
    if (n) bump(removed, label, n);
  };
  count('iframe, frame, frameset, object, embed, applet, portal', 'embedded frames and plug-ins');
  count('form[action]', 'form destinations (forms no longer send anywhere)');
  let handlers = 0;
  for (const el of Array.from(body.querySelectorAll('*')))
    for (const a of Array.from(el.attributes)) if (/^on/i.test(a.name)) handlers++;
  if (handlers) bump(removed, 'event handlers', handlers);
  // pictures: a file that came in becomes an asset; anything remote is taken out
  for (const el of Array.from(body.querySelectorAll('img, source, video, audio, image, use'))) {
    for (const attr of ['src', 'srcset', 'href', 'xlink:href', 'poster']) {
      const v = el.getAttribute(attr);
      if (v === null) continue;
      if (attr === 'srcset') {
        el.removeAttribute('srcset');
        continue;
      }
      if (/^data:image\//i.test(v) || /^#/.test(v) || /^asset:[\w-]+$/.test(v)) continue;
      if (REMOTE.test(v) || /^[a-z][a-z0-9+.-]*:/i.test(v)) {
        bump(removed, 'addresses outside the page (remote pictures and fonts)');
        el.removeAttribute(attr);
        continue;
      }
      const id = findIn(input.pictures, resolveRelative(input.name, v)) ?? own(v);
      if (id) el.setAttribute(attr, `asset:${id}`);
      else {
        missingPictures.add(v.slice(0, 200));
        el.removeAttribute(attr);
      }
    }
  }
  for (const el of Array.from(body.querySelectorAll('[style]'))) el.setAttribute('style', sanitizeCss(el.getAttribute('style') ?? '', { from: input.name, pictures: input.pictures, removed, missing: missingPictures, own }));
  // links stay as text: a page's own links mean nothing inside Palette and must not navigate out of the frame
  for (const el of Array.from(body.querySelectorAll('a[href]'))) {
    const href = el.getAttribute('href') ?? '';
    if (!href.startsWith('#')) el.setAttribute('data-href', href.slice(0, 400));
    el.removeAttribute('href');
  }
  const css = styles.filter((s) => s.trim()).join('\n');
  // the width the page itself asks for: a fixed width on body or its single wrapper
  let width: number | null = null;
  const fixed = /(?:^|[\s,}])(?:body|html|\.(?:container|wrapper|page|site))\s*\{[^}]*?(?:max-)?width\s*:\s*(\d{3,4})px/i.exec(css);
  if (fixed) width = Math.min(3840, Math.max(320, Number(fixed[1])));
  if (/\b\d+(?:\.\d+)?d?vh\b/.test(css)) limits.push('It sizes things by the height of the window (vh): on an artboard that is the artboard’s height.');
  if (/@media[^{]*\((?:max|min)-width/i.test(css)) limits.push('It changes with the width of the window (media queries): the artboard shows it at one width; a narrower artboard shows the narrower layout.');
  const fragment = prepareFragment(`${css ? `<style>\n${css}\n</style>\n` : ''}${body.innerHTML}`, parse);
  if (!fragment.replace(/<style[\s\S]*?<\/style>/gi, '').trim()) limits.push('Nothing visible was left once the page was made safe.');
  return {
    html: fragment,
    title,
    removed: [...removed].map(([k, n]) => `${n} ${k}`),
    limits,
    missingStyles,
    missingPictures: [...missingPictures],
    width,
  };
}

/** A stylesheet on its own: its custom properties (for the project's shared styles) and whether it has more than that. */
export function cssCustomProperties(css: string): { vars: Map<string, string>; otherRules: number } {
  const vars = new Map<string, string>();
  let otherRules = 0;
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sel = m[1].trim();
    if (/^(:root|html)$/i.test(sel)) {
      for (const d of m[2].split(';')) {
        const i = d.indexOf(':');
        if (i < 0) continue;
        const k = d.slice(0, i).trim();
        const v = d.slice(i + 1).trim();
        if (/^--[\w-]{1,80}$/.test(k) && v) vars.set(k, v.slice(0, 2000));
      }
    } else if (sel && !sel.startsWith('@')) otherRules++;
  }
  return { vars, otherRules };
}
