// lib/memory/policy.ts
//
// Who may see a memory, where, and how much it counts — decided BEFORE anything reaches a model.
//
// Retrieval runs every candidate through `eligible` before ranking; a memory that fails is never scored, never
// summarised, never cached for the request. The checks run in a fixed order, and the first failure is the answer, so
// the reason the account page shows ("not used in Palette: you keep Logos out of Palette") is the real one:
//
//   deleted → expired → owner → approval → conversation-only → scope → mode → category → product → sharing →
//   sensitivity → stage
//
// Writes go through `mayWrite`: the same owner and isolation rules, plus the ones only writing has (an organisation
// contribution from a member starts pending; nothing personal or sensitive is ever written into an organisation).
//
// PRECEDENCE is how assembled context is ordered and labelled for a model:
//
//   security and privacy rules (never in memory: they are code, and come first)
//   protected organisation rules — for anyone but an organisation admin, above the current request
//   the current explicit instruction (the request itself; never in memory)
//   project requirements (decided for this project or brand)
//   organisation standards
//   established preferences (explicit or established, personal)
//   inferred preferences (developing, personal)
//   defaults (never in memory)
//
// Pure: everything it needs is passed in.

import {
  ANY_PRODUCT, STAGE_RANK, isOrgOwner, orgOwner, usableStage,
  type MemoryContext, type MemoryRecord, type Scope, type Sensitivity, type Stage,
} from './types';
import { categoryAllowed, sharingAllowed, type MemorySettings, type ModeBits } from './settings';

export type Ineligible =
  | 'deleted'
  | 'expired'
  | 'not-owner'
  | 'not-approved'
  | 'conversation-only'
  | 'out-of-scope'
  | 'mode'
  | 'category-off'
  | 'product'
  | 'sharing-off'
  | 'sensitive'
  | 'too-weak';

export type Eligibility = { ok: true } | { ok: false; why: Ineligible };

const OK: Eligibility = { ok: true };
const no = (why: Ineligible): Eligibility => ({ ok: false, why });

export function isOrgAdmin(role: string | null | undefined): boolean {
  return role === 'org:admin' || role === 'admin';
}

/** Whether this memory belongs to the asker or to the organisation they are acting in right now. */
export function ownedHere(rec: Pick<MemoryRecord, 'owner'>, ctx: Pick<MemoryContext, 'userId' | 'orgId'>): boolean {
  if (!ctx.userId) return false;
  if (rec.owner === ctx.userId) return true;
  return !!ctx.orgId && rec.owner === orgOwner(ctx.orgId);
}

/** Whether a memory's scope covers the work in hand. Scope is a filter: a project memory is invisible elsewhere. */
export function scopeCovers(scope: Scope, ctx: MemoryContext, owner: string): boolean {
  switch (scope.kind) {
    case 'personal':
      // an organisation's knowledge is never 'personal'; a row claiming so is not trusted to mean "everywhere"
      return !isOrgOwner(owner);
    case 'project':
      return !!scope.ref && (scope.ref === ctx.projectRef || (ctx.linkedRefs ?? []).includes(scope.ref));
    case 'brand':
      return !!scope.ref && scope.ref === ctx.brandRef;
    case 'org':
      return !!ctx.orgId && scope.ref === ctx.orgId && owner === orgOwner(ctx.orgId);
    case 'session':
      return !!scope.ref && scope.ref === ctx.sessionRef;
    default:
      return false;
  }
}

/** A protected organisation rule: governance, which a member's switches and modes do not turn off. */
export function isGovernance(rec: Pick<MemoryRecord, 'owner' | 'attributes'>): boolean {
  return isOrgOwner(rec.owner) && rec.attributes?.protected === true;
}

/**
 * May this memory be used for this request?
 *
 * `bits` is what memory may do here, everything considered (lib/memory/settings.ts effectiveBits). A protected
 * organisation rule is not the person's memory and is not switched off by the person's switches — it still has to
 * pass every check that is about access (owner, approval, scope, product).
 */
export function eligible(
  rec: MemoryRecord & { deletedAt?: number | null },
  ctx: MemoryContext,
  s: MemorySettings,
  bits: ModeBits,
  now: number,
  opts: { ignoreStage?: boolean } = {}
): Eligibility {
  if (rec.deletedAt) return no('deleted');
  if (rec.expiresAt !== null && rec.expiresAt <= now) return no('expired');
  if (!ownedHere(rec, ctx)) return no('not-owner');
  const org = isOrgOwner(rec.owner);
  if (org ? rec.approval !== 'approved' && rec.approval !== 'not-required' : rec.approval === 'rejected' || rec.approval === 'pending') {
    return no('not-approved');
  }
  if (rec.conversationOnly) return no('conversation-only');
  if (!scopeCovers(rec.scope, ctx, rec.owner)) return no('out-of-scope');
  const governance = isGovernance(rec);
  if (!governance) {
    if (!bits.use) return no('mode');
    if (!bits.history && rec.scope.kind === 'personal') return no('mode');
  }
  if (!org && !categoryAllowed(s, rec.category)) return no('category-off');
  if (!rec.products.includes(ANY_PRODUCT) && !rec.products.includes(ctx.product)) return no('product');
  if (!org && !sharingAllowed(s, rec.sourceProduct, ctx.product)) return no('sharing-off');
  const sens = sensitivityAllows(rec.sensitivity, rec, ctx, s);
  if (!sens) return no('sensitive');
  // The Mind Graph's own recall labels uncertain memories as uncertain and weighs them down itself; it asks for
  // access to be checked, not strength (lib/mind/pipeline.ts recall).
  if (!opts.ignoreStage && !usableStage(rec.stage)) return no('too-weak');
  return OK;
}

function sensitivityAllows(level: Sensitivity, rec: MemoryRecord, ctx: MemoryContext, s: MemorySettings): boolean {
  switch (level) {
    case 'normal':
      return true;
    case 'personal':
      // about their own life: never into work done inside an organisation, where colleagues read the output
      return !ctx.orgId;
    case 'sensitive':
      // explicit only, allowed only while they allow it, never outside the product it was told to, never in an org
      return (
        s.sensitive &&
        !ctx.orgId &&
        rec.explicitness === 'explicit' &&
        (rec.sourceProduct === ctx.product || rec.sourceProduct === 'account')
      );
    default:
      return false; // restricted is never stored; a row claiming it is never used
  }
}

/** Why a memory is not used here, in words for the account page. Built only from the policy's own reason. */
export function ineligibleSaid(why: Ineligible, productName: string): string {
  switch (why) {
    case 'deleted':
      return 'Being deleted.';
    case 'expired':
      return 'Expired.';
    case 'not-owner':
      return 'Not available to you here.';
    case 'not-approved':
      return 'Waiting for an organisation admin to approve it.';
    case 'conversation-only':
      return 'Used only inside the conversation it came from.';
    case 'out-of-scope':
      return 'Belongs to a different project, brand or session.';
    case 'mode':
      return `Memory is limited for this work in ${productName}.`;
    case 'category-off':
      return 'You switched this kind of memory off.';
    case 'product':
      return `Not shared with ${productName}.`;
    case 'sharing-off':
      return `You keep memory from where this came from out of ${productName}.`;
    case 'sensitive':
      return 'Sensitive: used only where you asked for it, with sensitive memory allowed.';
    case 'too-weak':
      return 'Not yet sure enough to use — kept so you can see it.';
  }
}

// ── writing ─────────────────────────────────────────────────────────

export type WriteRefusal =
  | 'memory-off'
  | 'not-learning'
  | 'temporary'
  | 'category-off'
  | 'not-member'
  | 'personal-into-org'
  | 'sensitive-off';

export interface WriteTarget {
  /** the owner the write is for: the asker, or 'org:<id>' */
  owner: string;
  scope: Scope;
  category: string;
  sensitivity: Sensitivity;
  /** the person asked for it in so many words (a command, the account page) */
  explicit: boolean;
}

/**
 * May this be written, and with what approval?
 *
 * An explicit request (their words, their account page) is not "learning": it goes through while learning is paused,
 * or in a project where Socria does not learn ('no-extract'). It does NOT go through when memory is off, or in a
 * temporary conversation — then the honest answer is that nothing here is kept, and how to change that.
 */
export function mayWrite(
  t: WriteTarget,
  ctx: MemoryContext,
  s: MemorySettings,
  bits: ModeBits,
  opts: { temporary?: boolean } = {}
): { ok: true; approval: MemoryRecord['approval'] } | { ok: false; why: WriteRefusal } {
  if (!s.enabled) return { ok: false, why: 'memory-off' };
  if (opts.temporary) return { ok: false, why: 'temporary' };
  if (!t.explicit && !bits.learn) return { ok: false, why: 'not-learning' };
  if (t.explicit && !bits.use && !bits.learn) return { ok: false, why: 'temporary' };
  if (isOrgOwner(t.owner)) {
    if (!ctx.orgId || t.owner !== orgOwner(ctx.orgId)) return { ok: false, why: 'not-member' };
    if (t.sensitivity !== 'normal') return { ok: false, why: 'personal-into-org' };
    return { ok: true, approval: isOrgAdmin(ctx.orgRole) ? 'approved' : 'pending' };
  }
  if (t.owner !== ctx.userId) return { ok: false, why: 'not-member' };
  if (!categoryAllowed(s, t.category)) return { ok: false, why: 'category-off' };
  if (t.sensitivity === 'sensitive' && !(t.explicit && s.sensitive)) return { ok: false, why: 'sensitive-off' };
  return { ok: true, approval: 'not-required' };
}

export function writeRefusalSaid(why: WriteRefusal): string {
  switch (why) {
    case 'memory-off':
      return 'Memory is switched off, so nothing was kept. You can turn it on in Memory settings.';
    case 'not-learning':
      return 'Socria is not learning from this work right now, so nothing was kept.';
    case 'temporary':
      return 'This is temporary — nothing from it is kept. Turn temporary mode off to save this.';
    case 'category-off':
      return 'You switched this kind of memory off, so it was not kept.';
    case 'not-member':
      return 'Only members of that organisation can add to its memory.';
    case 'personal-into-org':
      return 'Personal or sensitive details are never added to an organisation’s memory.';
    case 'sensitive-off':
      return 'Sensitive memory is off. Allow it in Memory settings first if you want Socria to keep this.';
  }
}

// ── precedence ──────────────────────────────────────────────────────

export const PRECEDENCE = [
  'security',
  'governance',
  'instruction',
  'project',
  'organization',
  'established',
  'inferred',
  'default',
] as const;
export type Precedence = (typeof PRECEDENCE)[number];
export const PRECEDENCE_RANK: Record<Precedence, number> = Object.fromEntries(PRECEDENCE.map((p, i) => [p, i])) as Record<Precedence, number>;

/** Where a memory sits in the order of authority for this asker. */
export function precedenceOf(rec: Pick<MemoryRecord, 'owner' | 'scope' | 'stage' | 'attributes'>, ctx: Pick<MemoryContext, 'orgRole'>): Precedence {
  if (isOrgOwner(rec.owner)) {
    // An admin may change a protected rule (that is what admin means); for everyone else it outranks their request.
    if (rec.attributes?.protected === true && !isOrgAdmin(ctx.orgRole)) return 'governance';
    if (rec.scope.kind === 'project' || rec.scope.kind === 'brand') return 'project';
    return 'organization';
  }
  if (rec.scope.kind === 'project' || rec.scope.kind === 'brand') return 'project';
  return strongStage(rec.stage) ? 'established' : 'inferred';
}

function strongStage(s: Stage): boolean {
  return STAGE_RANK[s] >= STAGE_RANK.established;
}
