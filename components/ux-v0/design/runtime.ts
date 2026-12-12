'use client';
// components/ux-v0/design/runtime.ts — the design flow's transport and bench in the browser.
//
// The transport is the design route (app/api/ux-v0/design), called with the shared post helper so a cancel, a
// timeout, a sign-in or a budget refusal is said the same way as everywhere in SocriaUX; the answer's text is passed
// on as it streams. The bench takes pictures with lib/ux-v0/design/export.ts and measures an artboard by drawing it
// in a hidden sandboxed frame whose own script reports what is cut off or outside (frame.ts INTERACT_SOURCE).

import { developmentSigns, facesNotLoaded, formSaid, normalizeForm, type Form } from '@/lib/ux-v0/design/form';
import { getArtifact } from '@/lib/ux-v0/store';
import { makeNonce } from '@/lib/ux-v0/sandbox';
import type { DesignArtboard, DesignAsset, DesignDoc } from '@/lib/ux-v0/design/doc';
import { frameDoc } from '@/lib/ux-v0/design/frame';
import { artboardHtml, artboardPixels, lookPicture, toDataUrl } from '@/lib/ux-v0/design/export';
import { contrastFacts, contrastSaid, type TextBox } from '@/lib/ux-v0/design/contrast';
import { brandFacts, brandSaid, integrityFacts, logoFacts, type Allowed, type BrandBasis, type ImageBox } from '@/lib/ux-v0/design/brandcheck';
import { layoutSignature, motionFacts, placementFacts, repeatedLayout, repetitionSaid, resolutionFacts } from '@/lib/ux-v0/design/production';
import { freezeAt, freezeCss } from '@/lib/ux-v0/design/motion';
import type { Bench, MadeMemory, Sent, Told, Transport, WriteBody } from '@/lib/ux-v0/design/flow';
import { operationId, post } from '../api';

export const parseHtml = (html: string) => new DOMParser().parseFromString(html, 'text/html');

/** The route, streamed (see the head of this file). */
export function routeTransport(projectId: string): Transport {
  return {
    async send(body: WriteBody, onText, signal): Promise<Sent> {
      const r = await post<{ text: string; model?: string; usage?: Record<string, unknown>; tier?: string; effort?: string; why?: string[]; notice?: string; told?: unknown; memory?: unknown }>(
        '/api/ux-v0/design',
        { ...body, projectId },
        { signal, onText, operationId: operationId(body.mode === 'look' ? 'design-look' : 'design'), timeoutMs: 300_000 }
      );
      if (!r.ok) return { ok: false, error: r.error, ...(r.cancelled ? { cancelled: true } : {}), ...(r.signIn ? { signIn: true } : {}), ...(r.limit ? { limit: true } : {}) };
      return {
        ok: true,
        text: String(r.data.text ?? ''),
        model: r.data.model ?? null,
        usage: r.data.usage ?? null,
        tier: typeof r.data.tier === 'string' ? r.data.tier : null,
        effort: typeof r.data.effort === 'string' ? r.data.effort : null,
        why: Array.isArray(r.data.why) ? r.data.why.filter((x): x is string => typeof x === 'string').slice(0, 8) : [],
        notice: typeof r.data.notice === 'string' ? r.data.notice : null,
        told: readTold(r.data.told),
        memory: readMemoryUsed(r.data.memory),
      };
    },
  };
}

const dataCache = new Map<string, string>();

/** Each asset's picture as a data address (uploads read from this browser); those it does not have are left out. */
export async function assetData(assets: readonly DesignAsset[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const a of assets) {
    if (a.src.startsWith('data:')) {
      out.set(a.id, a.src);
      continue;
    }
    const hit = dataCache.get(a.src);
    if (hit) {
      out.set(a.id, hit);
      continue;
    }
    if (!a.src.startsWith('upload:')) continue;
    try {
      const rec = await getArtifact(a.src.slice('upload:'.length));
      if (!rec) continue;
      const url = await toDataUrl(rec.data);
      dataCache.set(a.src, url);
      out.set(a.id, url);
    } catch {
      /* missing: drawn as nothing, said by the workspace */
    }
  }
  return out;
}

/** An artboard drawn in a hidden frame and measured by its own script; nothing when it does not answer in time. */
export function measureOffscreen(a: DesignArtboard, tokens: string, assets: ReadonlyMap<string, string>, timeoutMs = 4000): Promise<{ issues: { id: string; kind: string; text: string; by?: number }[]; height: number; texts: TextBox[]; images: ImageBox[]; form?: Form | null } | null> {
  return new Promise((resolve) => {
    const f = document.createElement('iframe');
    f.setAttribute('sandbox', 'allow-scripts');
    f.setAttribute('aria-hidden', 'true');
    f.tabIndex = -1;
    f.style.cssText = `position:fixed;left:-${a.width + 100}px;top:0;width:${a.width}px;height:${a.height}px;border:0;visibility:hidden;pointer-events:none`;
    let done = false;
    const finish = (v: { issues: { id: string; kind: string; text: string; by?: number }[]; height: number; texts: TextBox[]; images: ImageBox[]; form?: Form | null } | null) => {
      if (done) return;
      done = true;
      window.removeEventListener('message', on);
      clearTimeout(timer);
      f.remove();
      resolve(v);
    };
    const on = (e: MessageEvent) => {
      if (e.source !== f.contentWindow) return;
      const m = e.data;
      if (!m || typeof m !== 'object' || m.sx !== 'ready' || m.passive) return;
      const issues = Array.isArray(m.issues) ? m.issues.filter((x: any) => x && typeof x.id === 'string' && typeof x.kind === 'string').slice(0, 20).map((x: any) => ({ id: String(x.id).slice(0, 12), kind: String(x.kind).slice(0, 12), text: String(x.text ?? '').slice(0, 60), ...(typeof x.by === 'number' && Number.isFinite(x.by) && x.by > 0 ? { by: Math.min(9999, Math.round(x.by)) } : {}) })) : [];
      const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
      const texts: TextBox[] = Array.isArray(m.texts)
        ? m.texts
            .filter((x: any) => x && typeof x.id === 'string' && /^e\d{1,6}$/.test(x.id) && typeof x.color === 'string')
            .slice(0, 40)
            .map((x: any) => ({ id: x.id, x: n(x.x), y: n(x.y), w: n(x.w), h: n(x.h), color: String(x.color).slice(0, 60), size: n(x.size), weight: n(x.weight) || 400, text: String(x.text ?? '').slice(0, 60) }))
        : [];
      const images: ImageBox[] = Array.isArray(m.imgs)
        ? m.imgs
            .filter((x: any) => x && typeof x.id === 'string' && /^e\d{1,6}$/.test(x.id))
            .slice(0, 30)
            .map((x: any) => ({ id: x.id, nw: n(x.nw), nh: n(x.nh), w: n(x.w), h: n(x.h), fit: String(x.fit ?? '').slice(0, 20), filter: String(x.filter ?? '').slice(0, 80), opacity: typeof x.opacity === 'number' ? x.opacity : 1, blend: String(x.blend ?? '').slice(0, 20), tilt: x.tilt === true, clip: String(x.clip ?? '').slice(0, 40), vec: x.vec === true }))
        : [];
      finish({ issues, height: Number(m.height) || a.height, texts, images, form: normalizeForm(m.form) });
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    window.addEventListener('message', on);
    // (one that moves is measured as it rests — at its full length, when everything has arrived — not in mid-flight)
    const still = a.seconds ? { ...a, html: freezeAt(a.html, a.seconds) } : a;
    f.srcdoc = frameDoc(still, a.seconds ? freezeCss(tokens, a.seconds) : tokens, { parse: parseHtml, nonce: makeNonce(), assets, interactive: true });
    document.body.appendChild(f);
  });
}

/**
 * A web page opened as it is exported, at a phone's width, and measured there by a script of ours in its frame: how
 * wide the page really is, and what runs past the screen. Null when it does not answer.
 */
export function measureNarrow(a: DesignArtboard, tokens: string, assets: ReadonlyMap<string, string>, width = 390, timeoutMs = 4000): Promise<{ width: number; over: string[] } | null> {
  return new Promise((resolve) => {
    const f = document.createElement('iframe');
    f.setAttribute('sandbox', 'allow-scripts');
    f.setAttribute('aria-hidden', 'true');
    f.tabIndex = -1;
    f.style.cssText = `position:fixed;left:-${width + 100}px;top:0;width:${width}px;height:800px;border:0;visibility:hidden;pointer-events:none`;
    let done = false;
    const finish = (v: { width: number; over: string[] } | null) => {
      if (done) return;
      done = true;
      window.removeEventListener('message', on);
      clearTimeout(timer);
      f.remove();
      resolve(v);
    };
    const on = (e: MessageEvent) => {
      if (e.source !== f.contentWindow) return;
      const m = e.data;
      if (!m || typeof m !== 'object' || m.sx !== 'narrow') return;
      finish({ width: Number(m.width) || width, over: Array.isArray(m.over) ? m.over.slice(0, 3).map((x: unknown) => String(x).slice(0, 60)) : [] });
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    window.addEventListener('message', on);
    const probe = `<script>(function(){var go=function(){setTimeout(function(){var w=window.innerWidth,over=[],els=document.querySelectorAll('.sx-root *');for(var i=0;i<els.length&&over.length<3;i++){var r=els[i].getBoundingClientRect();if(r.width>0&&r.right>w+2&&!els[i].children.length){over.push((els[i].textContent||els[i].tagName).replace(/\\s+/g,' ').trim().slice(0,50))}}parent.postMessage({sx:'narrow',width:Math.max(document.documentElement.scrollWidth,document.body.scrollWidth),over:over},'*')},60)};if(document.fonts&&document.fonts.ready){document.fonts.ready.then(go)}else{go()}})();<\/script>`;
    f.srcdoc = artboardHtml(a, tokens, assets).replace('</body>', `${probe}</body>`);
    document.body.appendChild(f);
  });
}

/**
 * A picture of the person's as the designer is shown it: no larger than it needs to be to be read (its longest side
 * held to `maxSide`), as a JPEG data address under the route's limit. Null when it cannot be drawn.
 */
export async function shownPicture(src: string, maxSide = 1280, maxBytes = 850_000): Promise<string | null> {
  try {
    const img = new Image();
    img.decoding = 'async';
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error('not a picture'));
      img.src = src;
    });
    const w0 = img.naturalWidth || 1000;
    const h0 = img.naturalHeight || 1000;
    let k = Math.min(1, maxSide / Math.max(w0, h0));
    for (let i = 0; i < 4; i++) {
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w0 * k));
      c.height = Math.max(1, Math.round(h0 * k));
      const x = c.getContext('2d');
      if (!x) return null;
      // (a picture with a clear ground is shown on white: what it would look like on paper)
      x.fillStyle = '#ffffff';
      x.fillRect(0, 0, c.width, c.height);
      x.drawImage(img, 0, 0, c.width, c.height);
      const url = c.toDataURL('image/jpeg', 0.84);
      if (url.length * 0.75 <= maxBytes) return url;
      k *= 0.75;
    }
    return null;
  } catch {
    return null;
  }
}

/** Issues said in words, for the designer. */
export function issuesSaid(issues: { id: string; kind: string; text: string; by?: number }[]): string[] {
  return issues.slice(0, 10).map((i) =>
    i.kind === 'cut'
      ? `words cut off in data-sx="${i.id}" (“${i.text}”)`
      : i.kind === 'past'
        ? `words run past the edge of the artboard${i.by ? ` by ${i.by} px` : ''} and are cut there, in data-sx="${i.id}" (“${i.text}”): make them fit (smaller, or broken onto another line)`
        : `words outside the artboard in data-sx="${i.id}" (“${i.text}”)`
  );
}

/** What a design is checked against beyond itself: its brand, its protected logos, what the person allowed. */
export interface BrandContext {
  basis: BrandBasis | null;
  protectedIds: ReadonlySet<string>;
  allowed: Allowed | undefined;
  /** pictures that are real screenshots of a product, and photographs of real people (their ids on a design) */
  screenshots?: ReadonlySet<string>;
  people?: ReadonlySet<string>;
}

/** What an artboard does against its brand, as checked and as measured (lib/ux-v0/design/brandcheck.ts). */
export async function brandOf(a: DesignArtboard, tokens: string, assets: ReadonlyMap<string, string>, ctx: BrandContext, images?: ImageBox[]) {
  const real = { screenshots: ctx.screenshots ?? new Set<string>(), people: ctx.people ?? new Set<string>() };
  const imgs = images ?? ((ctx.protectedIds.size || real.screenshots.size || real.people.size) && /asset:/.test(a.html) ? (await measureOffscreen(a, tokens, assets))?.images ?? [] : []);
  return [...logoFacts(imgs, a.html, ctx.protectedIds, ctx.basis), ...integrityFacts(imgs, a.html, real), ...brandFacts(a, tokens, ctx.basis, ctx.allowed)];
}

/** What the route says Socria Memory gave the designer, held to shape (null when it said nothing). */
function readMemoryUsed(v: unknown): MadeMemory | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const mode = typeof o.mode === 'string' && /^[a-z-]{2,16}$/.test(o.mode) ? o.mode : null;
  if (!mode) return null;
  const s = (x: unknown, n: number) => (typeof x === 'string' ? x.slice(0, n) : '');
  const used = (Array.isArray(o.used) ? o.used : [])
    .filter((u): u is Record<string, unknown> => !!u && typeof u === 'object' && typeof (u as { label?: unknown }).label === 'string')
    .slice(0, 16)
    .map((u) => ({ label: s(u.label, 80), scope: s(u.scope, 16), product: s(u.product, 16), why: (Array.isArray(u.why) ? u.why : []).filter((w): w is string => typeof w === 'string').map((w) => w.slice(0, 160)).slice(0, 4) }));
  return { mode, used };
}

/** What the route says it told the designer from the library, held to shape (null when it said nothing). */
function readTold(v: unknown): Told | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const strs = (x: unknown, n: number) => (Array.isArray(x) ? x.filter((y): y is string => typeof y === 'string').map((y) => y.slice(0, 120)).slice(0, n) : []);
  const precedents = (Array.isArray(o.precedents) ? o.precedents : [])
    .filter((p): p is Record<string, unknown> => !!p && typeof p === 'object' && typeof (p as { id?: unknown }).id === 'string')
    .slice(0, 6)
    .map((p) => ({ id: String(p.id).slice(0, 90), title: String(p.title ?? '').slice(0, 120), institution: String(p.institution ?? '').slice(0, 80), url: /^https:\/\//.test(String(p.url ?? '')) ? String(p.url) : '', ...(typeof p.dhash === 'string' && /^[0-9a-f]{16}$/.test(p.dhash) ? { dhash: p.dhash } : {}) }));
  return { precedents, faces: strs(o.faces, 16), heuristics: strs(o.heuristics, 12) };
}

/** The browser's bench for the flow: pictures and measures of artboards. */
export function browserBench(assets: () => Promise<Map<string, string>>, brand?: () => BrandContext | null): Bench {
  // the development signs of the last measure, by artboard (asked for right after: lib/ux-v0/design/flow.ts lookOnce)
  const lastSigns = new Map<string, string[]>();
  return {
    signs(ids: string[]) {
      return [...new Set(ids.flatMap((id) => lastSigns.get(id) ?? []))].slice(0, 6);
    },
    async picture(a: DesignArtboard, tokens: string) {
      return lookPicture(a, tokens, await assets());
    },
    async measure(doc: DesignDoc, ids: string[]) {
      const map = await assets();
      const out: Record<string, string[]> = {};
      // (a look takes three; when more were made, all of them are measured so the ones with a fault are found:
      // lib/ux-v0/design/flow.ts)
      for (const id of ids.slice(0, 12)) {
        const a = doc.artboards.find((x) => x.id === id);
        if (!a) continue;
        const r = await measureArtboard(a, doc, map, brand?.() ?? null);
        lastSigns.set(id, r.signs);
        if (r.facts.length) out[id] = r.facts;
      }
      return out;
    },
  };
}

/**
 * Whether the slides of a deck (the artboards of one group, or all of one format) mostly arrange their words the same
 * way — measured by drawing each; said about the deck, for a review. Nothing when they differ or are too few.
 */
export async function deckFact(doc: DesignDoc, of: DesignArtboard, assets: ReadonlyMap<string, string>): Promise<string | null> {
  const slides = doc.artboards.filter((a) => (of.group ? a.group === of.group : a.format === of.format && a.format === 'presentation')).slice(0, 16);
  if (slides.length < 4) return null;
  const sig: Record<string, string[]> = {};
  for (const a of slides) {
    const m = await measureOffscreen(a, doc.tokens, assets, 3000);
    if (m) sig[a.id] = layoutSignature(m.texts, a.width, a.height);
  }
  const r = repeatedLayout(sig);
  return r ? repetitionSaid(r) : null;
}

/**
 * One artboard measured as drawn: what the look and the preflight are told (its words cut or run past the edge, the
 * contrast of its words on the picture, a web page opened on a phone, what its place asks of it, its brand), with the
 * boxes of its words and pictures. One measurement, used by both, so the person and the designer read the same facts.
 */
export async function measureArtboard(a: DesignArtboard, doc: DesignDoc, map: Map<string, string>, ctx: BrandContext | null): Promise<{ facts: string[]; texts: TextBox[]; images: ImageBox[]; measured: boolean; form: Form | null; signs: string[] }> {
  const facts: string[] = [];
  const m = await measureOffscreen(a, doc.tokens, map);
  if (m?.issues.length) facts.push(...issuesSaid(m.issues));
  // the contrast of its words, measured on the picture (a still sheet: one that moves is measured as it rests)
  if (m?.texts.length) {
    const px = await artboardPixels(a, doc.tokens, map);
    const low = px ? contrastFacts(m.texts, px) : [];
    if (low.length) facts.push(...low.map(contrastSaid));
  }
  // a web page is opened as it will be on a phone, and what does not fit there is said (a page that scrolls: an app
  // screen is a window of one size, and is not asked to be another)
  if (a.medium === 'web' && a.width > 700 && (a.format === 'web-page' || a.height >= a.width * 1.5) && !a.locked) {
    const narrow = await measureNarrow(a, doc.tokens, map);
    if (narrow && narrow.width > 390 + 4) facts.push(`on a phone, measured: opened 390 px wide, the page is ${narrow.width} px wide, so it scrolls sideways${narrow.over.length ? ` (what runs past the screen begins with “${narrow.over[0]}”)` : ''}; under @media (max-width: 720px) stack its columns and step its type down until nothing is wider than the screen`);
  }
  // against the place it is made for: a platform's interface, a sheet's trim, a picture's pixels, motion
  if (m && !a.locked) facts.push(...placementFacts(a, m.texts), ...resolutionFacts(a, m.images), ...motionFacts(a));
  // against its brand: colours, faces, and the protected logo as it is drawn (a locked artboard is not re-judged)
  if (ctx && m && !a.locked) {
    const off = await brandOf(a, doc.tokens, map, ctx, m.images);
    if (off.length) facts.push(...off.slice(0, 8).map(brandSaid));
  }
  // what the sheet is made of, counted as drawn (lib/ux-v0/design/form.ts): facts to weigh against the brief, and any
  // face the design names that did not load (a defect: a fallback is drawn in its place)
  const form = m?.form ?? null;
  const off = facesNotLoaded(form);
  if (off.length) facts.push(`faces that did not load, measured: ${off.join(', ')} — a fallback is drawn instead; use a face from the library by its exact name`);
  const said = formSaid(form);
  if (said && !a.locked) facts.push(said);
  return { facts, texts: m?.texts ?? [], images: m?.images ?? [], measured: !!m, form, signs: developmentSigns(form, m?.texts.length ?? 0) };
}
