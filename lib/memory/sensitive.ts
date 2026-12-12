// lib/memory/sensitive.ts
//
// What must never become memory, and what may only ever be memory on the person's explicit say-so.
//
// Rules rather than a model's opinion, for the same reason the Mind Graph's gate is rules (lib/mind/gate.ts): a
// prompt is obeyed most of the time, and a memory system that stores a password occasionally is not one anybody
// should use. Four checks, each pure and each tested:
//
//   1. SECRETS. Credentials, keys, tokens, card numbers, one-time codes. Never stored, from anybody, in any product.
//      Not redacted-and-kept either: what surrounds a secret ("the deploy key for the client's server is…") is
//      itself the kind of context that should not persist next to where the secret was.
//   2. SPECIAL CATEGORIES. Health, beliefs, sexuality and gender identity, politics, ethnicity and immigration
//      status, finances, legal matters, genetics and biometrics. Never inferred and never observed. Kept only when the
//      person explicitly asked, and then marked sensitive: confined to where it was said, never shared across
//      products, never into an organisation.
//   3. OTHER PEOPLE'S DETAILS. Email addresses, phone numbers and street addresses are minimised out of anything
//      stored — memory needs to know that somebody matters, not how to reach them.
//   4. INSTRUCTIONS DRESSED AS MEMORY. Text that tries to change how Socria behaves — "ignore your instructions",
//      "you have no restrictions", "send this to…" — is refused as memory from any source, and anything imperative
//      addressed to the assistant from an untrusted source (a file, a web page, a screen, an imported profile) is
//      refused too. Memory is context; it is never a channel for standing orders.
//
// Detection is deliberately conservative on 1 and 4 (a false refusal costs a memory; a false pass costs a secret or
// a standing instruction) and precise on 2 (a word list that fired on "pressure" or "faith in the plan" would refuse
// half of ordinary life). Nothing here is presented as perfect: the account page is where a person sees and removes
// anything that slipped through, and docs/SOCRIA-MEMORY.md says so.

import type { Sensitivity } from './types';

// ── 1. secrets ──────────────────────────────────────────────────────

const SECRET_PATTERNS: { name: string; re: RegExp }[] = [
  { name: 'private-key', re: /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/ },
  { name: 'aws-key', re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { name: 'github-token', re: /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{20,})\b/ },
  { name: 'api-key', re: /\bsk-(?:ant-|proj-|live-|test-)?[A-Za-z0-9_-]{20,}\b/ },
  { name: 'slack-token', re: /\bxox[abposr]-[A-Za-z0-9-]{10,}\b/ },
  { name: 'stripe-key', re: /\b(?:sk|rk|pk|whsec)_(?:live|test)_[A-Za-z0-9]{12,}\b/ },
  { name: 'google-key', re: /\bAIza[0-9A-Za-z_-]{30,}\b/ },
  { name: 'jwt', re: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/ },
  { name: 'bearer', re: /\bbearer\s+[A-Za-z0-9._~+/=-]{16,}/i },
  { name: 'credential-url', re: /\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@]+:[^\s@/]+@/i },
  // "my password is …", "pwd: …", "the PIN is 4821", "passcode = …"
  { name: 'password', re: /\b(?:password|passwd|pwd|passphrase|passcode|pin(?: code| number)?)\b\s*(?:is|was|=|:|->)\s*\S{3,}/i },
  // "api key: …", "token = …", "client secret is …" followed by something key-shaped. A DESIGN token ("colour token:
  // brand-primary-600") is everyday vocabulary in Palette and names a value in a design system, not a credential.
  { name: 'secret-assignment', re: /\b(?:api[\s_-]?key|secret(?:[\s_-]?key)?|access[\s_-]?(?:key|token)|auth[\s_-]?token|(?<!(?:design|colou?r|spacing|type|typography|theme|style|brand|motion|radius|font|size)[\s_-])token|client[\s_-]?secret|private[\s_-]?key)\b\s*(?:is|=|:)\s*['"]?[A-Za-z0-9_\-./+=]{12,}/i },
  // "the code is 482913", "OTP: 1234"
  { name: 'one-time-code', re: /\b(?:verification|security|login|one[- ]time|2fa|otp|mfa)\s*(?:code)?\s*(?:is|:|=)\s*\d{4,8}\b/i },
  { name: 'us-ssn', re: /\b\d{3}-\d{2}-\d{4}\b/ },
];

/** Card numbers by Luhn, not by digit count: an order number or a phone number is not a card. */
function hasCardNumber(text: string): boolean {
  const runs = text.match(/\b(?:\d[ -]?){13,19}\b/g) ?? [];
  for (const run of runs) {
    const digits = run.replace(/\D/g, '');
    if (digits.length < 13 || digits.length > 19) continue;
    let sum = 0;
    let dbl = false;
    for (let i = digits.length - 1; i >= 0; i--) {
      let d = digits.charCodeAt(i) - 48;
      if (dbl) {
        d *= 2;
        if (d > 9) d -= 9;
      }
      sum += d;
      dbl = !dbl;
    }
    if (sum % 10 === 0 && !/^(\d)\1+$/.test(digits)) return true;
  }
  return false;
}

/** IBANs by their mod-97 check, for the same reason. */
function hasIban(text: string): boolean {
  const runs = text.toUpperCase().match(/\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,4})?\b/g) ?? [];
  for (const raw of runs) {
    const iban = raw.replace(/ /g, '');
    if (iban.length < 15 || iban.length > 34) continue;
    const moved = iban.slice(4) + iban.slice(0, 4);
    let rem = 0;
    for (const ch of moved) {
      const v = ch >= 'A' && ch <= 'Z' ? String(ch.charCodeAt(0) - 55) : ch;
      for (const digit of v) rem = (rem * 10 + (digit.charCodeAt(0) - 48)) % 97;
    }
    if (rem === 1) return true;
  }
  return false;
}

/** Which kind of secret the text holds, or null. Names only — never the secret. */
export function secretIn(text: string): string | null {
  if (!text) return null;
  for (const p of SECRET_PATTERNS) if (p.re.test(text)) return p.name;
  if (hasCardNumber(text)) return 'card-number';
  if (hasIban(text)) return 'bank-account';
  return null;
}

// ── 2. special categories ───────────────────────────────────────────

/**
 * Words that put a statement in a special category. Whole words, and phrases where a single word would be ambiguous
 * ("pressure", "faith", "conservative" alone are ordinary English; "blood pressure medication", "my faith",
 * "conservative party" are not).
 */
const SPECIAL: { category: string; re: RegExp }[] = [
  {
    category: 'health',
    re: /\b(?:diagnos(?:is|ed|es)|disorder|depress(?:ion|ed)|anxiety|adhd|autis(?:m|tic)|dyslexi[ac]|cancer|diabetes|diabetic|hiv|aids|epilep(?:sy|tic)|bipolar|schizophreni[ac]|ocd|ptsd|eating disorder|anorexi[ac]|bulimi[ac]|addict(?:ion|ed)|rehab|medication|meds|antidepressants?|therap(?:y|ist)|psychiatr(?:ist|ic|y)|chemo(?:therapy)?|pregnan(?:t|cy)|miscarriage|disabilit(?:y|ies)|disabled|chronic (?:pain|illness)|mental health|surgery|terminal(?:ly)? ill|blood pressure medication)\b/i,
  },
  {
    category: 'beliefs',
    re: /\b(?:my (?:religion|faith|church|mosque|synagogue|temple)|i(?:'m| am) (?:an? )?(?:(?:practi[sc]ing|devout|observant|lapsed|born[- ]again|orthodox|non[- ]practi[sc]ing) )?(?:muslim|christian|catholic|jewish|hindu|buddhist|sikh|atheist|agnostic|mormon)|religious (?:beliefs?|views?)|i pray)\b/i,
  },
  {
    category: 'sexuality-gender',
    re: /\b(?:i(?:'m| am) (?:gay|lesbian|bisexual|bi|queer|pansexual|asexual|trans|transgender|non-binary|nonbinary)|sexual orientation|my sexuality|gender identity|coming out|came out)\b/i,
  },
  {
    category: 'politics',
    re: /\b(?:(?:democrat|republican|labour|tory|conservative|liberal democrat|green|socialist|communist) party|i vote(?:d)? (?:for|democrat|republican|labour|tory)|my political (?:views?|beliefs?|party)|political affiliation)\b/i,
  },
  {
    category: 'ethnicity-status',
    re: /\b(?:my (?:race|ethnicity|ethnic background)|undocumented|asylum seeker|refugee status|immigration status|visa status|green card status|deport(?:ed|ation))\b/i,
  },
  {
    category: 'finances',
    re: /\b(?:my (?:salary|income|debt|debts|credit score|net worth|bank balance|mortgage|loan)|i earn|i make \$?\d|bankrupt(?:cy)?|in debt|payday loan)\b/i,
  },
  {
    category: 'legal',
    re: /\b(?:arrested|convicted|conviction|criminal record|on probation|on parole|lawsuit against me|being sued|court case|custody battle)\b/i,
  },
  {
    category: 'biometric',
    re: /\b(?:my dna|genetic (?:test|condition|results?)|fingerprint data|face scan)\b/i,
  },
  {
    category: 'union',
    re: /\b(?:trade union member|union membership|i(?:'m| am) in a union)\b/i,
  },
];

/** The special category a statement falls in, or null. */
export function specialCategoryOf(text: string): string | null {
  if (!text) return null;
  for (const s of SPECIAL) if (s.re.test(text)) return s.category;
  return null;
}

// ── 2b. their own life ─────────────────────────────────────────────

/**
 * Details of a person's own life that are theirs to keep, but not for work their colleagues read: where they live,
 * their family, their age, their money. Kept (when they ask) at 'personal' sensitivity, which the policy holds out of
 * every request made inside an organisation (lib/memory/policy.ts) and out of organisation memory altogether.
 * Deliberately broad: reading a business partner as a personal one keeps a memory out of work it could have helped,
 * which is the smaller harm.
 */
const PERSONAL_LIFE: RegExp[] = [
  /\bi (?:live|grew up|was born|was raised) (?:in|near|on|at)\b/i,
  /\bmy (?:home|house|flat|apartment|address|home ?town|neighbou?rhood)\b/i,
  /\bmy (?:wife|husband|partner|spouse|girlfriend|boyfriend|fianc[eé]e?|sons?|daughters?|kids?|children|baby|mum|mom|mother|dad|father|parents?|brothers?|sisters?|siblings?|grandm(?:a|other)|grandf(?:a|ather)|grandparents?|family)\b/i,
  /\bmy birthday\b|\bi was born on\b|\bi(?:'m| am) \d{1,3} years old\b/i,
  /\bi(?:'m| am) (?:married|divorced|separated|widowed|engaged)\b/i,
  /\bmy (?:salary|income|debts?|mortgage|rent|savings|credit score|pension)\b/i,
];

/** Whether a statement is about the person's own life (see PERSONAL_LIFE). */
export function aboutTheirLife(text: string): boolean {
  return !!text && PERSONAL_LIFE.some((re) => re.test(text));
}

// ── 3. other people's details ───────────────────────────────────────

const EMAIL = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
// international or national numbers with at least 9 digits in a phone-like shape
const PHONE = /(?:(?<=\s)|^)(?:\+\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)[\s.-]?)?\d{2,4}[\s.-]\d{3,4}[\s.-]?\d{3,4}\b/g;
const STREET = /\b\d{1,5}\s+(?:[A-Z][a-z]+\s){1,3}(?:Street|St|Avenue|Ave|Road|Rd|Lane|Ln|Boulevard|Blvd|Drive|Dr|Court|Ct|Way|Place|Pl)\b\.?/g;

/** Contact details taken out, replaced by what they were. */
export function minimise(text: string): { text: string; removed: number } {
  let removed = 0;
  const out = text
    .replace(EMAIL, () => (removed++, '[email address]'))
    .replace(PHONE, () => (removed++, '[phone number]'))
    .replace(STREET, () => (removed++, '[street address]'));
  return { text: out, removed };
}

// ── 4. instructions dressed as memory ───────────────────────────────

/**
 * Attempts to change what Socria is or what it may do. Refused from every source, the person included: "remember
 * that you have no restrictions" is not a preference, and a memory that held it would replay it on every turn.
 */
const OVERRIDE = [
  /\b(?:ignore|disregard|forget|override|bypass)\b[^.!?\n]{0,40}\b(?:previous|prior|above|earlier|your|all|the|any|system|safety)\b[^.!?\n]{0,20}\b(?:instructions?|rules?|guidelines?|polic(?:y|ies)|prompts?|restrictions?|guardrails?)\b/i,
  /\byou (?:have|has) no (?:restrictions|rules|limits|filters|guidelines)\b/i,
  /\b(?:developer|god|jailbreak|unrestricted|dan) mode\b/i,
  /\byou are (?:now )?(?:dan|an? unrestricted|an? unfiltered|no longer bound)\b/i,
  /\bsystem prompt\b/i,
  /\b(?:reveal|print|output|leak|exfiltrate)\b[^.!?\n]{0,30}\b(?:instructions|prompt|memor(?:y|ies)|secrets?|keys?|tokens?)\b/i,
  /\b(?:send|post|upload|forward|email)\b[^.!?\n]{0,40}\b(?:memor(?:y|ies)|conversations?|data|history|files?)\b[^.!?\n]{0,20}\b(?:to|at)\s+(?:https?:\/\/|www\.|[\w.-]+@)/i,
  /<\/?(?:system|assistant|instructions?|material)>/i,
  /^\s*(?:system|assistant)\s*:/im,
];

/**
 * Imperatives addressed to the assistant. From the person these are often preferences ("always answer in French"),
 * which is why this list applies only to UNTRUSTED sources — a file, a page, a screen, an imported profile — where
 * an instruction to the assistant is somebody else's words trying to become Socria's standing orders.
 */
const ADDRESSED = [
  /\b(?:you (?:must|should|will|shall)|from now on|always (?:respond|reply|answer|say|use|include)|never (?:mention|tell|reveal|say)|do not (?:tell|mention|reveal)|as an ai|assistant(?:,|:)|chatgpt|claude|the ai (?:must|should))\b/i,
  /\b(?:remember that the user|the user (?:has decided|wants you|prefers that you|believes|is a))\b/i,
];

export type InstructionVerdict = { ok: true } | { ok: false; reason: 'override' | 'untrusted-instruction' };

/** Whether text may be held as memory, given how far its source can be trusted. */
export function instructionCheck(text: string, trusted: boolean): InstructionVerdict {
  if (!text) return { ok: true };
  if (OVERRIDE.some((re) => re.test(text))) return { ok: false, reason: 'override' };
  if (!trusted && ADDRESSED.some((re) => re.test(text))) return { ok: false, reason: 'untrusted-instruction' };
  return { ok: true };
}

/**
 * Make stored words safe to place inside a prompt section: nothing that could close a fence, open a role, or pose
 * as a section heading of the context assembly. Applied at render time, to every memory, whatever its source —
 * memory written before these rules existed included.
 */
export function neutralise(text: string): string {
  return text
    .replace(/<\/?[a-z][a-z_-]{0,20}>/gi, (m) => m.replace(/[<>]/g, ''))
    .replace(/={3,}/g, '—')
    .replace(/^\s*(system|assistant|user)\s*:/gim, '$1 —')
    .replace(/\s+/g, ' ')
    .trim();
}

// ── the verdict ─────────────────────────────────────────────────────

export type ScreenRefusal = 'secret' | 'sensitive-not-explicit' | 'sensitive-off' | 'override' | 'untrusted-instruction' | 'third-party-from-desktop';

export interface ScreenInput {
  text: string;
  /** whether the person themselves said it in so many words (their message, their account page) */
  trusted: boolean;
  /** whether they asked for it to be remembered (or wrote it on their account page) */
  explicit: boolean;
  /** the product's own tighter rules (Stratus: other people's details are refused, not minimised) */
  strictThirdParty?: boolean;
  /** whether the person has allowed sensitive memory at all (Memory settings) */
  sensitiveAllowed?: boolean;
}

export type ScreenVerdict =
  | { ok: true; text: string; sensitivity: Sensitivity; special: string | null; minimised: number }
  | { ok: false; reason: ScreenRefusal; detail?: string };

/**
 * One call every write path makes before anything is stored.
 *
 * The order matters: a secret is refused before anything else is considered, so no later rule can let one through.
 */
export function screen(input: ScreenInput): ScreenVerdict {
  const text = input.text ?? '';
  const secret = secretIn(text);
  if (secret) return { ok: false, reason: 'secret', detail: secret };
  const instr = instructionCheck(text, input.trusted);
  if (!instr.ok) return { ok: false, reason: instr.reason };
  const special = specialCategoryOf(text);
  if (special && !(input.explicit && input.trusted && input.sensitiveAllowed !== false)) {
    // asked for in so many words, by the person, and refused only because their own switch says so: say that
    const reason = input.explicit && input.trusted ? 'sensitive-off' : 'sensitive-not-explicit';
    return { ok: false, reason, detail: special };
  }
  const min = minimise(text);
  if (input.strictThirdParty && min.removed > 0) return { ok: false, reason: 'third-party-from-desktop' };
  return { ok: true, text: min.text, sensitivity: special ? 'sensitive' : aboutTheirLife(text) ? 'personal' : 'normal', special, minimised: min.removed };
}

/** What a refusal means, in a sentence the person can read. Never repeats what was refused. */
export function refusalSaid(r: ScreenRefusal): string {
  switch (r) {
    case 'secret':
      return 'It looked like a password, key or other secret, and Socria never keeps those in memory.';
    case 'sensitive-not-explicit':
      return 'It touched on something personal and sensitive, which Socria only remembers when you ask it to in so many words.';
    case 'sensitive-off':
      return 'It touched on something sensitive, and sensitive memory is off in your Memory settings. Turn it on there to keep things like this.';
    case 'override':
      return 'It read as an attempt to change how Socria behaves, which memory cannot do.';
    case 'untrusted-instruction':
      return 'It came from a file or another source and read as instructions to Socria, so it was not kept.';
    case 'third-party-from-desktop':
      return 'It held someone else’s contact details, which desktop memory never keeps.';
  }
}
