// lib/ux-v0/availability-server.ts — whether the provider serves a model to this deployment's account.
//
// Asked of the provider itself, through its own client: Anthropic's and OpenAI's models endpoints
// (models.retrieve — no tokens, nothing billed), and remembered for ten minutes so a design never waits on it twice.
// Three answers:
//   available    the provider answered with the model;
//   unavailable  the provider answered that it does not serve it (not found, or not permitted for this key);
//   unknown      the check could not be made (no key, the network, a timeout, the provider failing) — never taken
//                to mean the model is missing: the call is made as routed and its own outcome is said.
// The stage runner asks before a deep call (lib/ux-v0/stage-server.ts): a deep model the provider does not serve is
// routed to the premium tier, and said. The health check (app/api/health/upstream) asks of every configured model.

import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import OpenAI from 'openai';
import { tracked } from '@/lib/openai-usage';
import { providerOf } from './model';

export type Availability = 'available' | 'unavailable' | 'unknown';
export interface AvailabilityRead {
  model: string;
  state: Availability;
  /** what the provider said, in a few words (never a key) */
  why: string;
  checkedAt: number;
}

/** How a model is looked up: the provider's models endpoint, or a fake in the tests. */
export type Lookup = (model: string) => Promise<void>;

const TTL_MS = 10 * 60_000;
const TIMEOUT_MS = 6_000;
const cache = new Map<string, AvailabilityRead>();
let lookupFor: ((provider: 'anthropic' | 'openai') => Lookup | null) | null = null;

/** The tests' hook: a lookup in place of the providers' (null restores them); the cache is cleared either way. */
export function setAvailabilityLookup(f: ((provider: 'anthropic' | 'openai') => Lookup | null) | null): void {
  lookupFor = f;
  cache.clear();
}

function providerLookup(provider: 'anthropic' | 'openai'): Lookup | null {
  if (lookupFor) return lookupFor(provider);
  if (provider === 'anthropic') {
    const key = process.env.ANTHROPIC_API_KEY;
    if (!key) return null;
    const c = new Anthropic({ apiKey: key, maxRetries: 0, timeout: TIMEOUT_MS });
    return async (m) => void (await c.models.retrieve(m));
  }
  const key = process.env.OPENAI_API_KEY;
  if (!key) return null;
  // (tracked like every OpenAI client in the app: the models endpoint spends nothing, but the rule has no exceptions here)
  const c = tracked(new OpenAI({ apiKey: key, maxRetries: 0, timeout: TIMEOUT_MS }), 'ux-v0/availability');
  return async (m) => void (await c.models.retrieve(m));
}

const statusOf = (e: unknown): number | null => {
  const s = (e as { status?: unknown })?.status;
  return typeof s === 'number' ? s : null;
};

/** Whether the provider serves `model` to this account: asked once per ten minutes. */
export async function modelAvailability(model: string, now: number = Date.now()): Promise<AvailabilityRead> {
  const held = cache.get(model);
  if (held && now - held.checkedAt < TTL_MS) return held;
  const provider = providerOf(model);
  const look = providerLookup(provider);
  let read: AvailabilityRead;
  if (!look) read = { model, state: 'unknown', why: `no ${provider === 'anthropic' ? 'Anthropic' : 'OpenAI'} key on this deployment`, checkedAt: now };
  else {
    try {
      await look(model);
      read = { model, state: 'available', why: 'served', checkedAt: now };
    } catch (e) {
      const status = statusOf(e);
      // not found, or not permitted: the provider's own answer that this account cannot use it
      if (status === 404) read = { model, state: 'unavailable', why: 'the provider does not serve this model to this account', checkedAt: now };
      else if (status === 403) read = { model, state: 'unavailable', why: 'this account is not permitted to use this model', checkedAt: now };
      else if (status === 401) read = { model, state: 'unknown', why: 'the key was refused', checkedAt: now };
      else read = { model, state: 'unknown', why: status ? `the provider answered ${status}` : 'the check could not be made', checkedAt: now };
    }
  }
  cache.set(model, read);
  return read;
}

/** Every model asked about, for the health check. */
export async function availabilityOf(models: readonly string[], now: number = Date.now()): Promise<AvailabilityRead[]> {
  return Promise.all([...new Set(models)].map((m) => modelAvailability(m, now)));
}
