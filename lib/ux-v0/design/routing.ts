// lib/ux-v0/design/routing.ts — which model a design request runs on, and how hard it thinks, read in code.
//
// The designer's calls run on Claude: Sonnet for everyday generation and routine changes, Opus for what asks the most
// of it (lib/ux-v0/model.ts DEEP). Which, and at what effort, is read here from the request itself, before the model is
// asked — never from a model's own say-so — and the reasons are returned so the person can see why:
//
//   deep (Opus)      brand or identity development; experimental design; several distinct directions at once; a
//                    complex transformation (a remix of several designs, many formats composed together, a redesign
//                    from a picture, one piece turned into another kind); effort high when two or more of these meet
//   premium (Sonnet) a new design, a change of feel, composition or the whole; effort high for a set of several
//                    pieces or a long, detailed instruction, medium otherwise
//   economy (Sonnet) an exact change to something named or selected; effort low
//
// The person can choose instead: Sonnet (never routed deeper) or Opus (always deep, unless the deployment cannot
// serve it or a budget would not hold it — lib/ux-v0/budget.ts and stage-server say so). A review is judgement about
// the whole: premium, at high effort when it covers a set or an identity, unless the person chose Opus.

import type { Effort } from '../../model-params';
import type { Tier } from '../model';

export type Engine = 'auto' | 'sonnet' | 'opus';
export const ENGINES: readonly Engine[] = ['auto', 'sonnet', 'opus'];
export const engineOf = (v: unknown): Engine => (v === 'sonnet' || v === 'opus' ? v : 'auto');
export const ENGINE_LABEL: Record<Engine, string> = { auto: 'Automatic', sonnet: 'Sonnet', opus: 'Opus' };

/** What a design request is, as far as routing needs to know. */
export interface DesignNeedInput {
  mode: 'write' | 'review';
  words: string;
  /** artboards already in the project, and whether the person has something selected */
  artboards: number;
  selected: boolean;
  /** pictures shown to the designer with this message */
  shown: number;
  /** a request the workspace made for a known kind of work */
  kind?: 'remix' | 'batch' | 'branch' | null;
  /** formats asked for at once (a batch) */
  formats?: number;
  engine?: Engine;
}

export interface DesignNeed {
  tier: Tier;
  effort: Effort;
  engine: Engine;
  /** the reasons, in plain words, for the tier and the effort */
  why: string[];
}

const IDENTITY = /\b(identity|identities|brand(?:ing)?|rebrand\w*|logos?|logotype|wordmark|monogram|lettermark|visual (?:language|system)|design system|brand ?(?:book|guidelines))\b/;
const EXPERIMENTAL = /\b(experiment(?:al|s)?|radical\w*|unexpected|unconventional|avant[- ]garde|break(?:ing)? (?:the )?(?:grid|rules)|weird|strange|surreal\w*|provocative|deconstruct\w*|anti[- ]design|push (?:it |this )?(?:much )?further|wild(?:er)?)\b/;
const DIRECTIONS = /\b(?:two|three|four|five|several|multiple|distinct|different|contrasting) (?:directions|routes|concepts|interpretations|approaches|identities|takes)\b|\bexplore (?:directions|options|ideas|routes)\b/;
const TRANSFORM = /\b(?:turn|transform|translate|adapt|convert|rework) (?:this|the|it|our|my)\b[^.?!]{0,80}\b(?:into|as)\b/;
const REDESIGN = /\b(redesign\w*|re-?think\w*|rework\w*|improve|overhaul\w*|modernis\w*|moderniz\w*)\b/;
const SET = /\b(campaign|set of|series|carousel|deck|slides|presentation|system of|family of|suite)\b|\b(?:[3-9]|1\d|three|four|five|six|seven|eight|nine|ten|twelve) (?:posts|slides|pages|screens|posters|pieces|artboards|formats|sizes|frames|variations)\b/;
const EXACT = /\b(smaller|bigger|larger|size|bold(?:er)?|lighter|thinner|heavier|colou?r|black|white|red|blue|green|yellow|move|left|right|top|bottom|cent(?:re|er)|align|remove|delete|hide|uppercase|lowercase|capitals|italic|spacing|padding|margin|rename|replace (?:the )?(?:word|text)|swap|typo)\b/;

/** The tier, effort and reasons for one design request (see the head of this file). */
export function readDesignNeed(x: DesignNeedInput): DesignNeed {
  const engine = engineOf(x.engine);
  const w = String(x.words ?? '').toLowerCase();
  const deep: string[] = [];
  if (IDENTITY.test(w)) deep.push('brand or identity development');
  if (EXPERIMENTAL.test(w)) deep.push('experimental design');
  if (DIRECTIONS.test(w)) deep.push('several distinct directions');
  if (x.kind === 'remix') deep.push('a remix of elements from several designs');
  if (x.kind === 'batch' && (x.formats ?? 0) >= 4) deep.push(`${x.formats} formats composed together`);
  if (x.shown > 0 && REDESIGN.test(w)) deep.push('a redesign from a picture');
  if (TRANSFORM.test(w)) deep.push('one piece turned into another kind');
  const wide: string[] = [];
  if (SET.test(w) || (x.kind === 'batch' && (x.formats ?? 0) >= 2)) wide.push('a set of several pieces');
  if (w.length > 900) wide.push('a long, detailed instruction');
  if (x.shown > 0) wide.push('a picture to look at');

  if (x.mode === 'review') {
    if (engine === 'opus') return { tier: 'deep', effort: deep.length || x.artboards >= 4 ? 'high' : 'medium', engine, why: ['Opus, as chosen', ...(deep.length ? deep : [])] };
    const high = x.artboards >= 4 || IDENTITY.test(w);
    return { tier: 'premium', effort: high ? 'high' : 'medium', engine, why: [engine === 'sonnet' ? 'Sonnet, as chosen' : 'a review: judgement about the whole', ...(high ? [x.artboards >= 4 ? `${x.artboards} artboards to judge together` : 'an identity to judge'] : [])] };
  }

  const exact = x.artboards > 0 && !deep.length && !wide.length && w.length <= 160 && EXACT.test(w) && (x.selected || /\b(the|this|that) \w+/.test(w));
  if (engine === 'opus') return { tier: 'deep', effort: deep.length >= 2 || (deep.length && wide.length) ? 'high' : 'medium', engine, why: ['Opus, as chosen', ...deep, ...wide] };
  if (engine === 'sonnet') {
    if (exact) return { tier: 'economy', effort: 'low', engine, why: ['Sonnet, as chosen', 'an exact change to something named'] };
    return { tier: 'premium', effort: deep.length || wide.length ? 'high' : 'medium', engine, why: ['Sonnet, as chosen', ...deep, ...wide] };
  }
  if (deep.length) return { tier: 'deep', effort: deep.length >= 2 || wide.length ? 'high' : 'medium', engine, why: [...deep, ...wide] };
  if (exact) return { tier: 'economy', effort: 'low', engine, why: ['an exact change to something named'] };
  if (wide.length) return { tier: 'premium', effort: 'high', engine, why: wide };
  return { tier: 'premium', effort: 'medium', engine, why: [x.artboards ? 'a change to the feel, the composition or the whole' : 'a new design'] };
}
