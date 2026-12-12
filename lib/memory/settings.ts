// lib/memory/settings.ts
//
// What the person has decided about their memory, as one bounded record (user_profiles.memory_settings).
//
// Every switch here NARROWS. Nothing a request carries can widen what these allow: a product can ask for less memory
// for one request ('no-retrieve', 'off'), never for more than the person has allowed. The service reads these on the
// server, from the authenticated person's own row, before anything is retrieved or learned.
//
// Defaults are deliberately the conservative reading of the product:
//
//   - memory on, used and learned in Logos and Palette, as it already was in Logos;
//   - Stratus learns NOTHING until the person turns it on: it sits on their desktop, where the material is the most
//     private, so it is opt-in (it may still USE what they have told Socria elsewhere);
//   - sensitive memory (health, beliefs, finances…) off: kept only when they ask in so many words, and only after
//     they have allowed it here;
//   - sharing between products on, pair by pair, so "keep my Logos conversations out of Palette" is one switch.
//
// Pure: no storage, no clock (callers pass `now`).

import {
  CATEGORIES, KNOWN_PRODUCTS, MEMORY_MODES, cleanMode, cleanProductId, cleanRef,
  type MemoryMode, type ProductId,
} from './types';

export interface ProductSwitch {
  /** may this product learn from what happens in it */
  learn: boolean;
  /** may this product use memory */
  use: boolean;
}

export interface MemorySettings {
  v: 1;
  /** the master switch: off, Socria neither learns nor uses memory anywhere */
  enabled: boolean;
  /** learning paused everywhere until they resume it; memory already kept is still used */
  paused: boolean;
  products: Record<string, ProductSwitch>;
  /** 'from->to': false keeps what was learned in `from` out of `to` */
  sharing: Record<string, boolean>;
  /** a category switched off is neither learned nor used */
  categories: Record<string, boolean>;
  /** sensitive memory may be kept when they ask for it explicitly */
  sensitive: boolean;
  /** per project or session: how memory works there ('palette:p_1' → 'no-history') */
  projects: Record<string, MemoryMode>;
  /**
   * Bumped on every change that must be seen at once — a setting, a deletion, a correction. It is the stamp every
   * retrieval cache keys on, so a memory deleted a moment ago can never be served from a cache.
   */
  rev: number;
  updatedAt: number;
}

/** The most projects a person can set a mode for; past this the oldest-set entries give way. */
export const MAX_PROJECT_MODES = 400;

export function defaultSettings(): MemorySettings {
  return {
    v: 1,
    enabled: true,
    paused: false,
    products: {
      logos: { learn: true, use: true },
      palette: { learn: true, use: true },
      stratus: { learn: false, use: true },
    },
    sharing: {},
    categories: {},
    sensitive: false,
    projects: {},
    rev: 0,
    updatedAt: 0,
  };
}

/** A product without an entry: learns and uses, like Logos and Palette — except a product unknown to this build. */
export function productSwitch(s: MemorySettings, product: string): ProductSwitch {
  // The account page is the person's own hand, not a product: what they write there is explicit (nothing is learned
  // there by inference — no adapter takes signals from it), and only the master switch and the pause govern it.
  if (product === 'account') return { learn: true, use: true };
  const set = s.products[product];
  if (set) return set;
  // A product this build has never heard of gets nothing until somebody registers it and the person sees it.
  return (KNOWN_PRODUCTS as readonly string[]).includes(product) ? { learn: true, use: true } : { learn: false, use: false };
}

export function sharingAllowed(s: MemorySettings, from: string, to: string): boolean {
  if (!from || !to || from === to) return true;
  // the account page and imports are the person's own hand: every product may use them
  if (from === 'account' || from === 'import') return true;
  return s.sharing[`${from}->${to}`] !== false;
}

export function categoryAllowed(s: MemorySettings, category: string): boolean {
  return s.categories[category] !== false;
}

// ── modes ───────────────────────────────────────────────────────────

/** What a mode allows, as three independent bits. Combining modes ANDs them, so the result is always the narrower. */
export interface ModeBits {
  /** learn from this work */
  learn: boolean;
  /** use memory in this work */
  use: boolean;
  /** use the person's general (personal-scope) memory; false keeps only what belongs to this project */
  history: boolean;
}

export function bitsOf(mode: MemoryMode): ModeBits {
  switch (mode) {
    case 'off':
      return { learn: false, use: false, history: false };
    case 'no-history':
      return { learn: true, use: true, history: false };
    case 'no-extract':
      return { learn: false, use: true, history: true };
    case 'no-retrieve':
      return { learn: true, use: false, history: true };
    default:
      return { learn: true, use: true, history: true };
  }
}

export function andBits(...all: ModeBits[]): ModeBits {
  return all.reduce((a, b) => ({ learn: a.learn && b.learn, use: a.use && b.use, history: a.history && b.history }), {
    learn: true,
    use: true,
    history: true,
  });
}

/** The nearest single mode for a set of bits, for the plan and for saying it back. */
export function modeOfBits(b: ModeBits): MemoryMode {
  if (!b.use && !b.learn) return 'off';
  if (!b.use) return 'no-retrieve';
  if (!b.history) return b.learn ? 'no-history' : 'off';
  return b.learn ? 'on' : 'no-extract';
}

/**
 * What memory may do for one request, everything considered: the master switch, the pause, the product's switches,
 * the mode the person set for this project or session, and whatever narrower mode the request asked for. Each can
 * only take away.
 */
export function effectiveBits(
  s: MemorySettings,
  product: string,
  opts: { projectRef?: string | null; sessionRef?: string | null; requested?: MemoryMode | null; incognito?: boolean } = {}
): ModeBits {
  if (!s.enabled || opts.incognito) return bitsOf('off');
  const p = productSwitch(s, product);
  const own: ModeBits = { learn: p.learn && !s.paused, use: p.use, history: true };
  const project = opts.projectRef ? s.projects[opts.projectRef] : undefined;
  const session = opts.sessionRef ? s.projects[opts.sessionRef] : undefined;
  return andBits(own, bitsOf(project ?? 'on'), bitsOf(session ?? 'on'), bitsOf(opts.requested ?? 'on'));
}

// ── reading what is stored ──────────────────────────────────────────

const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);
const SHARE_KEY = /^[a-z][a-z0-9-]{1,23}->[a-z][a-z0-9-]{1,23}$/;

/**
 * Whatever is stored, as settings: strict types (the string "false" is not false), defaults for anything missing,
 * every map bounded. The one parser for the column, used on every read and before every write.
 */
export function cleanSettings(raw: unknown): MemorySettings {
  const d = defaultSettings();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return d;
  const r = raw as Record<string, unknown>;
  const products: Record<string, ProductSwitch> = { ...d.products };
  if (r.products && typeof r.products === 'object') {
    for (const [k, v] of Object.entries(r.products as Record<string, unknown>).slice(0, 24)) {
      const id = cleanProductId(k);
      if (!id || !v || typeof v !== 'object') continue;
      const base = products[id] ?? { learn: true, use: true };
      const sw = v as Record<string, unknown>;
      products[id] = { learn: bool(sw.learn, base.learn), use: bool(sw.use, base.use) };
    }
  }
  const sharing: Record<string, boolean> = {};
  if (r.sharing && typeof r.sharing === 'object') {
    for (const [k, v] of Object.entries(r.sharing as Record<string, unknown>).slice(0, 144)) {
      if (SHARE_KEY.test(k) && typeof v === 'boolean') sharing[k] = v;
    }
  }
  const categories: Record<string, boolean> = {};
  if (r.categories && typeof r.categories === 'object') {
    for (const [k, v] of Object.entries(r.categories as Record<string, unknown>).slice(0, 32)) {
      if (/^[a-z][a-z-]{1,31}$/.test(k) && typeof v === 'boolean') categories[k] = v;
    }
  }
  const projects: Record<string, MemoryMode> = {};
  if (r.projects && typeof r.projects === 'object') {
    const entries = Object.entries(r.projects as Record<string, unknown>);
    for (const [k, v] of entries.slice(Math.max(0, entries.length - MAX_PROJECT_MODES))) {
      const ref = cleanRef(k);
      if (ref && typeof v === 'string' && (MEMORY_MODES as readonly string[]).includes(v) && v !== 'on') projects[ref] = v as MemoryMode;
    }
  }
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
  return {
    v: 1,
    enabled: bool(r.enabled, d.enabled),
    paused: bool(r.paused, d.paused),
    products,
    sharing,
    categories,
    sensitive: bool(r.sensitive, d.sensitive),
    projects,
    rev: num(r.rev),
    updatedAt: num(r.updatedAt),
  };
}

// ── changing them ───────────────────────────────────────────────────

/** A change the account page, a product or a memory command may ask for. Every field optional; unknown ones ignored. */
export interface SettingsPatch {
  enabled?: boolean;
  paused?: boolean;
  products?: Record<string, Partial<ProductSwitch>>;
  sharing?: Record<string, boolean>;
  categories?: Record<string, boolean>;
  sensitive?: boolean;
  /** a project's or session's mode; 'on' clears it */
  projects?: Record<string, MemoryMode>;
}

/** Validate a patch from a request body. Anything malformed is dropped, never coerced. */
export function cleanPatch(raw: unknown): SettingsPatch | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const out: SettingsPatch = {};
  if (typeof r.enabled === 'boolean') out.enabled = r.enabled;
  if (typeof r.paused === 'boolean') out.paused = r.paused;
  if (typeof r.sensitive === 'boolean') out.sensitive = r.sensitive;
  if (r.products && typeof r.products === 'object') {
    const p: Record<string, Partial<ProductSwitch>> = {};
    for (const [k, v] of Object.entries(r.products as Record<string, unknown>).slice(0, 24)) {
      const id = cleanProductId(k);
      if (!id || !v || typeof v !== 'object') continue;
      const sw = v as Record<string, unknown>;
      const one: Partial<ProductSwitch> = {};
      if (typeof sw.learn === 'boolean') one.learn = sw.learn;
      if (typeof sw.use === 'boolean') one.use = sw.use;
      if (Object.keys(one).length) p[id] = one;
    }
    if (Object.keys(p).length) out.products = p;
  }
  if (r.sharing && typeof r.sharing === 'object') {
    const sh: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(r.sharing as Record<string, unknown>).slice(0, 144)) if (SHARE_KEY.test(k) && typeof v === 'boolean') sh[k] = v;
    if (Object.keys(sh).length) out.sharing = sh;
  }
  if (r.categories && typeof r.categories === 'object') {
    const c: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(r.categories as Record<string, unknown>).slice(0, 32)) {
      if ((CATEGORIES as readonly string[]).includes(k) && typeof v === 'boolean') c[k] = v;
    }
    if (Object.keys(c).length) out.categories = c;
  }
  if (r.projects && typeof r.projects === 'object') {
    const pm: Record<string, MemoryMode> = {};
    for (const [k, v] of Object.entries(r.projects as Record<string, unknown>).slice(0, 50)) {
      const ref = cleanRef(k);
      if (ref && typeof v === 'string' && (MEMORY_MODES as readonly string[]).includes(v)) pm[ref] = cleanMode(v);
    }
    if (Object.keys(pm).length) out.projects = pm;
  }
  return Object.keys(out).length ? out : null;
}

/** The settings after a patch, with `rev` bumped. Pure: the caller writes it with a compare-and-set. */
export function applyPatch(cur: MemorySettings, patch: SettingsPatch, now: number): MemorySettings {
  const next: MemorySettings = {
    ...cur,
    products: { ...cur.products },
    sharing: { ...cur.sharing },
    categories: { ...cur.categories },
    projects: { ...cur.projects },
  };
  if (typeof patch.enabled === 'boolean') next.enabled = patch.enabled;
  if (typeof patch.paused === 'boolean') next.paused = patch.paused;
  if (typeof patch.sensitive === 'boolean') next.sensitive = patch.sensitive;
  for (const [id, sw] of Object.entries(patch.products ?? {})) {
    const base = productSwitch(cur, id);
    next.products[id] = { learn: sw.learn ?? base.learn, use: sw.use ?? base.use };
  }
  for (const [k, v] of Object.entries(patch.sharing ?? {})) {
    if (v) delete next.sharing[k];
    else next.sharing[k] = false;
  }
  for (const [k, v] of Object.entries(patch.categories ?? {})) {
    if (v) delete next.categories[k];
    else next.categories[k] = false;
  }
  for (const [ref, mode] of Object.entries(patch.projects ?? {})) {
    delete next.projects[ref]; // re-inserted last, so the newest-set modes survive the bound
    if (mode !== 'on') next.projects[ref] = mode;
  }
  const refs = Object.keys(next.projects);
  for (const old of refs.slice(0, Math.max(0, refs.length - MAX_PROJECT_MODES))) delete next.projects[old];
  next.rev = cur.rev + 1;
  next.updatedAt = now;
  return next;
}

/** Only the rev, for a change that must invalidate caches without touching a setting (a deletion, a correction). */
export function bumped(cur: MemorySettings, now: number): MemorySettings {
  return { ...cur, rev: cur.rev + 1, updatedAt: now };
}

/** The products the account page offers switches for: the known ones, and any the person has settings for. */
export function productsOnPage(s: MemorySettings): ProductId[] {
  const out = new Set<string>(KNOWN_PRODUCTS);
  for (const k of Object.keys(s.products)) out.add(k);
  return [...out];
}
