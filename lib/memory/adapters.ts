// lib/memory/adapters.ts
//
// How each product takes part in the one memory. An adapter does not hold memories — the Mind Graph does. It says,
// for its product:
//
//   which categories matter to it, and how much (retrieval weights)
//   which signals it may send, and what each is evidence of
//   what it is doing (intents), and which facets or categories each intent wants
//   how much context it may be given (items and characters)
//   its own tighter privacy rules (Stratus: nothing about other people, nothing from the screen)
//   where its memories apply by default, and how long temporary context lives
//   how it names memory to the person
//
// A future product registers an adapter (registerAdapter) and is then a product like the others: same storage, same
// policy, same controls on the account page. An unregistered product id gets the default adapter, which learns
// nothing and receives little.

import type { EvidenceKind } from './types';
import { COMMUNICATION_FACETS, type Category, type ProductId, type ScopeKind } from './types';

export interface IntentSpec {
  /** categories this intent wants more of */
  categories?: Category[];
  /** attribute facets this intent wants more of ('typography', 'export-location') */
  facets?: string[];
}

export interface ProductAdapter {
  id: ProductId;
  name: string;
  /** retrieval weight per category, 0..1; a category not listed weighs `otherWeight` */
  categories: Partial<Record<Category, number>>;
  otherWeight: number;
  /** the signal kinds the product may send, as the evidence each is */
  signals: Partial<Record<string, EvidenceKind>>;
  intents: Record<string, IntentSpec>;
  /**
   * Facets of how the person wants this product to work with them, whatever they ask: always worth attention
   * (lib/memory/rank.ts worthAttention). Logos: how they like things explained. None: every memory waits for a
   * request it bears on.
   */
  standingFacets?: readonly string[];
  budget: { items: number; chars: number };
  /** the category a signal lands in when its words do not say */
  defaultCategory: Category;
  /** where a learned memory applies when the product does not say: the person, or the project it came from */
  defaultScope: ScopeKind;
  /** how long session context lives (ms) */
  sessionTtlMs: number;
  /** another person's contact details in a signal are refused, not minimised (lib/memory/sensitive.ts) */
  strictThirdParty: boolean;
  /**
   * The attribute facets this product may write. Null: any. A product that sits close to private material (Stratus,
   * on the desktop) may only write facets it has named here — never free text about what was on the screen.
   */
  writableFacets: readonly string[] | null;
  /** remembered procedures never authorise anything: stated in every adapter so no product can forget it */
  authorizes: false;
  /** what the product calls memory in its interface */
  usedLabel: string;
}

const DAY = 86_400_000;

export const LOGOS: ProductAdapter = {
  id: 'logos',
  name: 'Logos',
  categories: { cognitive: 1, personal: 0.8, professional: 0.8, project: 0.75, organizational: 0.6, creative: 0.35, operational: 0.3 },
  otherWeight: 0.3,
  signals: {
    stated: 'stated',
    explicit: 'explicit',
    confirmed: 'confirmed',
    corrected: 'corrected',
    critique: 'critique',
    inferred: 'inferred',
  },
  intents: {
    chat: {},
    // how they like things explained; what they are studying is relevant when the request is about it
    explain: { facets: ['explanation', 'depth', 'examples', 'pace', 'length'] },
    study: { categories: ['cognitive', 'project'], facets: ['explanation', 'examples', 'depth', 'pace'] },
    brainstorm: { categories: ['creative', 'project', 'professional'] },
    plan: { categories: ['project', 'professional', 'operational'] },
    write: { categories: ['personal', 'professional'], facets: ['tone', 'length', 'format'] },
  },
  standingFacets: COMMUNICATION_FACETS,
  budget: { items: 12, chars: 1600 },
  defaultCategory: 'cognitive',
  defaultScope: 'personal',
  sessionTtlMs: 1 * DAY,
  strictThirdParty: false,
  writableFacets: null,
  authorizes: false,
  usedLabel: 'Memory used',
};

export const PALETTE: ProductAdapter = {
  id: 'palette',
  name: 'Palette',
  categories: { creative: 1, project: 0.9, organizational: 0.85, professional: 0.55, operational: 0.45, cognitive: 0.2, personal: 0.2 },
  otherWeight: 0.2,
  signals: {
    selected: 'selected',
    rejected: 'rejected',
    approved: 'approved',
    locked: 'locked',
    reverted: 'reverted',
    adjusted: 'adjusted',
    critique: 'critique',
    stated: 'stated',
    explicit: 'explicit',
    confirmed: 'confirmed',
    corrected: 'corrected',
  },
  intents: {
    // the discovery conversation: what is already decided, so it is not asked again
    discover: { categories: ['project', 'creative', 'organizational'] },
    // making directions: taste, project decisions, brand standards
    explore: { categories: ['creative', 'project', 'organizational'] },
    // writing the design itself
    write: { categories: ['creative', 'project', 'organizational'] },
    critique: { categories: ['creative', 'project'], facets: ['accessibility', 'hierarchy', 'detail'] },
    export: { categories: ['operational', 'project'], facets: ['export-location', 'file-format', 'naming-convention', 'handoff'] },
  },
  budget: { items: 14, chars: 1800 },
  defaultCategory: 'creative',
  defaultScope: 'personal',
  sessionTtlMs: 2 * DAY,
  strictThirdParty: false,
  writableFacets: null,
  authorizes: false,
  usedLabel: 'Memory used',
};

/** What Stratus may remember: how someone works, never what was on their screen. */
export const STRATUS_FACETS = [
  'export-location',
  'folder-structure',
  'naming-convention',
  'file-format',
  'preferred-app',
  'workflow-step',
  'shortcut',
  'handoff',
  'review-step',
  'schedule',
] as const;

export const STRATUS: ProductAdapter = {
  id: 'stratus',
  name: 'Stratus',
  categories: { operational: 1, project: 0.75, professional: 0.6, organizational: 0.6, creative: 0.3, cognitive: 0.2, personal: 0.15 },
  otherWeight: 0.15,
  signals: {
    observed: 'observed',
    approved: 'approved',
    rejected: 'rejected',
    corrected: 'corrected',
    stated: 'stated',
    explicit: 'explicit',
    confirmed: 'confirmed',
  },
  intents: {
    assist: { categories: ['operational', 'project'] },
    organize: { categories: ['operational'], facets: ['folder-structure', 'naming-convention'] },
    export: { categories: ['operational', 'project'], facets: ['export-location', 'file-format', 'naming-convention'] },
    automate: { categories: ['operational'], facets: ['workflow-step', 'preferred-app', 'review-step', 'schedule'] },
  },
  budget: { items: 10, chars: 1200 },
  defaultCategory: 'operational',
  defaultScope: 'personal',
  sessionTtlMs: 1 * DAY,
  strictThirdParty: true,
  writableFacets: STRATUS_FACETS,
  authorizes: false,
  usedLabel: 'Memory used',
};

/** For a product id nobody registered: learns nothing (no signals), receives a little general context. */
export const DEFAULT_ADAPTER: ProductAdapter = {
  id: 'unknown',
  name: 'Socria',
  categories: {},
  otherWeight: 0.3,
  signals: {},
  intents: {},
  budget: { items: 6, chars: 800 },
  defaultCategory: 'personal',
  defaultScope: 'session',
  sessionTtlMs: 1 * DAY,
  strictThirdParty: true,
  writableFacets: [],
  authorizes: false,
  usedLabel: 'Memory used',
};

const REGISTRY = new Map<string, ProductAdapter>([
  [LOGOS.id, LOGOS],
  [PALETTE.id, PALETTE],
  [STRATUS.id, STRATUS],
]);

/**
 * Add a product. Code only — there is no route that registers an adapter, so a request can never invent a product
 * with looser rules. Refuses to replace a registered product.
 */
export function registerAdapter(a: ProductAdapter): boolean {
  if (REGISTRY.has(a.id) || !/^[a-z][a-z0-9-]{1,23}$/.test(a.id)) return false;
  REGISTRY.set(a.id, { ...a, authorizes: false });
  return true;
}

export function adapterFor(product: string): ProductAdapter {
  return REGISTRY.get(product) ?? DEFAULT_ADAPTER;
}

export function registeredProducts(): ProductId[] {
  return [...REGISTRY.keys()];
}

export function categoryWeight(a: ProductAdapter, category: Category): number {
  return a.categories[category] ?? a.otherWeight;
}

/** Whether this product may write a memory about this facet. */
export function mayWriteFacet(a: ProductAdapter, facet: string | undefined): boolean {
  if (a.writableFacets === null) return true;
  return !!facet && a.writableFacets.includes(facet);
}
