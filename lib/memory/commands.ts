// lib/memory/commands.ts
//
// Memory controls in plain words: "remember that I prefer…", "forget this conversation", "only use this for this
// project", "don't use my previous preferences here", "what do you remember about my design preferences?".
//
// A command is recognised only at the START of the person's message or of one of its sentences — never inside a
// quotation, a file, a pasted document or a model's reply, which is why the parser takes the person's own message
// and nothing else. Recognising a command does nothing by itself: the service (lib/memory/service.ts runCommand)
// performs it and returns what actually changed, and only that is said back. A product must never tell the person a
// memory was saved or deleted on the strength of this parser alone.
//
// Pure.

import { cleanProductId, oneLine, type ProductId } from './types';

export type MemoryCommand =
  | { kind: 'remember'; text: string; target: 'person' | 'project' | 'org' }
  | { kind: 'remember-org-pending'; text: null }
  | { kind: 'forget'; query: string }
  | { kind: 'forget-recent' }
  | { kind: 'forget-conversation' }
  | { kind: 'off-record' }
  | { kind: 'on-record' }
  | { kind: 'scope-to-project'; query: string | null }
  | { kind: 'forget-direction' }
  | { kind: 'exclude-history' }
  | { kind: 'include-history' }
  | { kind: 'no-longer'; verb: string; query: string }
  | { kind: 'keep-out'; from: ProductId; to: ProductId }
  | { kind: 'pause' }
  | { kind: 'memory-off' }
  | { kind: 'resume' }
  | { kind: 'what'; query: string | null };

const MAX_MESSAGE = 2000;
const MAX_COMMANDS = 3;

/** Courtesy and address in front of a command: "Hey Socria, could you please…". */
const PREFIX =
  /^(?:(?:hey|hi|ok(?:ay)?|so|also|and|oh(?:,)? and|actually|btw|by the way)[,\s]+)?(?:(?:socria|logos|palette|stratus)[,:\s]+)?(?:(?:can|could|would|will) you (?:please )?|please,? |pls |kindly |i(?:'d| would) like you to |i want you to |i need you to )?/i;

const STRIP_END = /[\s?.!]+$/;

function tidy(s: string): string {
  return oneLine(s.replace(STRIP_END, ''), 400);
}

/** Sentences of a message, each trimmed, the first one always included. */
function sentences(message: string): string[] {
  const text = message.slice(0, MAX_MESSAGE);
  return text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Parse one sentence. Null when it is not a memory command. */
export function parseCommand(sentence: string): MemoryCommand | null {
  const raw = sentence.trim();
  if (raw.length < 4) return null;
  // Quoted or reported speech is not a command to Socria ("she said 'remember that…'").
  if (/^["“'‘>]/.test(raw)) return null;
  const s = raw.replace(PREFIX, '').trim();
  let m: RegExpExecArray | null;

  // ── what do you remember ──
  if ((m = /^(?:what (?:do|did) you (?:remember|know|have (?:stored|saved|remembered|on me))|what have you (?:remembered|learned|learnt|saved|stored|kept)|what(?:'s| is) in (?:your|my) memory|show (?:me )?(?:what you (?:remember|know)|my memor(?:y|ies)))(?:\s+about)?\s*(.*)$/i.exec(s))) {
    const q = tidy(m[1] ?? '').replace(/^(?:me|myself)(?:\s+and\s+|\s*,\s*)?/i, '').replace(/^my\s+/i, '');
    return { kind: 'what', query: q.length >= 2 ? q : null };
  }

  // ── conversation-wide ──
  if (/^(?:forget|delete|erase|wipe)\s+(?:everything\s+(?:from|in|about)\s+|all\s+of\s+)?(?:this|our|the)\s+(?:whole\s+|entire\s+)?(?:conversation|chat|session|thread)\b/i.test(s)) {
    return { kind: 'forget-conversation' };
  }
  if (/^(?:do(?:n'?t| not))\s+remember\s+(?:anything\s+(?:from|in|about)\s+)?(?:this|our)\s+(?:conversation|chat|session)\b/i.test(s)) {
    return { kind: 'forget-conversation' };
  }
  if (/^(?:forget|delete|erase)\s+(?:what|everything)\s+i\s+(?:just\s+)?(?:said|told you|wrote|mentioned)\b/i.test(s)) {
    return { kind: 'forget-recent' };
  }
  if (/^(?:this\s+is\s+|let'?s\s+(?:go|be|keep\s+this)\s+|we'?re\s+|going\s+)?off\s+the\s+record\b/i.test(s)) return { kind: 'off-record' };
  if (/^(?:do(?:n'?t| not))\s+(?:remember|save|keep|store|log)\s+(?:any\s+of\s+)?(?:this|that|what\s+i\s+(?:say|tell\s+you)(?:\s+here|\s+now)?)\s*$/i.test(s.replace(STRIP_END, ''))) {
    return { kind: 'off-record' };
  }
  if (/^(?:you\s+can\s+remember\s+(?:this|that|again|things\s+again)|(?:we'?re\s+)?back\s+on\s+the\s+record|ok(?:ay)?\s+to\s+remember(?:\s+again)?)\b/i.test(s)) {
    return { kind: 'on-record' };
  }

  // ── off, pause and resume ──
  // "Turn memory off" means off — neither used nor learned — not the gentler pause, which keeps using what is known.
  if (/^(?:(?:turn|switch)\s+off|disable)\s+(?:your\s+|the\s+|all\s+)?memory\b|^(?:turn|switch)\s+(?:your\s+|the\s+)?memory\s+off\b/i.test(s)) return { kind: 'memory-off' };
  if (/^(?:pause|stop|turn\s+off|switch\s+off)\s+(?:your\s+|the\s+)?(?:memory|remembering|learning)\b|^(?:turn|switch)\s+(?:your\s+|the\s+)?(?:remembering|learning)\s+off\b/i.test(s)) return { kind: 'pause' };
  if (/^(?:do(?:n'?t| not))\s+(?:remember|learn)\s+anything\s+(?:new\s+)?(?:for\s+now|until\s+i\s+(?:say|tell\s+you)|from\s+now\s+on)\b/i.test(s)) return { kind: 'pause' };
  if (/^(?:resume|restart|enable|turn\s+(?:on|back\s+on)|switch\s+(?:on|back\s+on))\s+(?:your\s+|the\s+)?(?:memory|remembering|learning)\b|^(?:turn|switch)\s+(?:your\s+|the\s+)?(?:memory|remembering|learning)\s+(?:back\s+)?on\b|^(?:start|you\s+can\s+start)\s+(?:remembering|learning)\s+again\b/i.test(s)) {
    return { kind: 'resume' };
  }

  // ── Palette: a direction ──
  if (/^(?:forget|discard|drop|remove)\s+(?:this|that|the\s+current|the\s+last)\s+direction\b/i.test(s)) return { kind: 'forget-direction' };

  // ── history in this project ──
  if (
    /^(?:do(?:n'?t| not))\s+use\s+(?:my\s+|any\s+)?(?:previous|past|earlier|old|other|usual)\s+(?:preferences|taste|work|projects|memor(?:y|ies)|choices|style)\b/i.test(s) ||
    /^(?:ignore|forget\s+about)\s+my\s+(?:usual\s+|past\s+|previous\s+)?(?:preferences|taste|style)\s+(?:here|for\s+this(?:\s+project)?|on\s+this(?:\s+one)?|this\s+time)\b/i.test(s) ||
    /^start\s+(?:fresh|from\s+scratch)\s+(?:here|for\s+this(?:\s+project)?|on\s+this(?:\s+one)?)\b/i.test(s)
  ) {
    return { kind: 'exclude-history' };
  }
  if (/^(?:use|bring\s+back)\s+my\s+(?:previous|past|earlier|usual)\s+(?:preferences|taste|work|style)\s+(?:again|here)\b/i.test(s)) return { kind: 'include-history' };

  // ── product separation ──
  if ((m = /^(?:do(?:n'?t| not))\s+use\s+(?:my\s+|what\s+i\s+(?:say|do|tell\s+you)\s+in\s+)?(logos|palette|stratus)(?:\s+(?:conversations?|chats?|work|projects?|memory|memories))?\s+(?:in|for|with)\s+(logos|palette|stratus)\b/i.exec(s))) {
    const from = cleanProductId(m[1].toLowerCase());
    const to = cleanProductId(m[2].toLowerCase());
    if (from && to && from !== to) return { kind: 'keep-out', from, to };
  }

  // ── scope ──
  if ((m = /^(?:only\s+use\s+(?:this|that|it)\s+(?:for|in)\s+this\s+project|keep\s+(?:this|that|it)\s+(?:to|in|within)\s+this\s+project|(?:this|that)\s+(?:is|was)\s+(?:only|just)\s+for\s+this\s+project|(?:this|that)\s+only\s+applies\s+(?:to|in)\s+this\s+project)\b[:,]?\s*(.*)$/i.exec(s))) {
    const q = tidy(m[1] ?? '');
    return { kind: 'scope-to-project', query: q.length >= 2 ? q : null };
  }

  // ── changed preferences ──
  if ((m = /^i\s+(?:no\s+longer\s+|don'?t\s+(?:really\s+)?|do\s+not\s+)(prefer|like|want|use|need|love|enjoy)\s+(.{2,}?)(?:\s+any\s?more)?\s*[.!]?$/i.exec(s))) {
    const negatedNow = /^i\s+no\s+longer/i.test(s) || /\s+any\s?more\s*[.!]?$/i.test(s);
    if (negatedNow) return { kind: 'no-longer', verb: m[1].toLowerCase(), query: tidy(m[2]) };
  }

  // ── remember for the organisation ──
  if ((m = /^(?:remember|save|keep|note|add)\s+(?:this|that|the\s+following)?\s*(?:for|in|to)\s+(?:the|my|our)\s+(?:team|organi[sz]ation|org|company|workspace)(?:'s)?(?:\s+memory)?(?:\s*[:,\-–—]\s*|\s+that\s+|\s+)?(.*)$/i.exec(s))) {
    const t = tidy(m[1] ?? '');
    return t.length >= 3 ? { kind: 'remember', text: t, target: 'org' } : { kind: 'remember-org-pending', text: null };
  }

  // ── remember for this project ──
  if ((m = /^(?:remember|note|keep\s+in\s+mind)\s+(?:for|in)\s+this\s+project(?:\s+that)?\s*[:,\-–—]?\s*(.{3,})$/i.exec(s))) {
    return { kind: 'remember', text: tidy(m[1]), target: 'project' };
  }

  // ── remember ──
  if (/^remember\s+(?:when|how|what|who|whom|where|why|whether|if|the\s+time|me\b|to\b|us\b|that\s+time)/i.test(s)) return null;
  if ((m = /^(?:remember|note|keep\s+in\s+mind|don'?t\s+forget|do\s+not\s+forget|make\s+a\s+note|save\s+(?:this|that)\s+to\s+(?:your\s+)?memory)(?:\s+that)?\s*[:,\-–—]?\s+(.{3,})$/i.exec(s))) {
    const t = tidy(m[1]);
    if (t.length >= 3) return { kind: 'remember', text: t, target: 'person' };
  }

  // ── forget ──
  if (/^(?:forget|never\s*mind)\s+(?:it|about\s+it|that|this|i\s+(?:said|asked)\b.*|the\s+(?:last|previous)\s+(?:message|question))\s*[.!?]*$/i.test(s)) return null;
  if ((m = /^(?:forget|delete|erase|remove)\s+(?:the\s+fact\s+that\s+|that\s+|what\s+i\s+said\s+about\s+|about\s+|the\s+memory\s+(?:about|that)\s+|my\s+memory\s+(?:about|of)\s+|everything\s+(?:about|on)\s+)?(.{2,})$/i.exec(s))) {
    const q = tidy(m[1]);
    // "forget it", a lone pronoun, or an instruction to drop something on screen is not about memory
    if (/^(?:it|this|that|them|those|these)$/i.test(q)) return null;
    if (/^(?:the|this|that)\s+(?:file|attachment|image|draft|tab|step|last\s+one)\b/i.test(q)) return null;
    return { kind: 'forget', query: q };
  }
  return null;
}

/**
 * The memory commands in a message: at most a few, from the starts of its sentences, in order. Duplicates of the
 * same kind collapse to the first.
 */
export function parseCommands(message: string): MemoryCommand[] {
  if (typeof message !== 'string' || !message.trim()) return [];
  const out: MemoryCommand[] = [];
  const seen = new Set<string>();
  for (const sentence of sentences(message)) {
    const c = parseCommand(sentence);
    if (!c) continue;
    const key = c.kind === 'remember' || c.kind === 'forget' ? `${c.kind}:${'text' in c ? c.text : c.query}` : c.kind;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(c);
    if (out.length >= MAX_COMMANDS) break;
  }
  return out;
}

/** Whether a message is ONLY memory commands (so a product may answer it without a model call). */
export function onlyCommands(message: string): boolean {
  const parts = sentences(message);
  return parts.length > 0 && parts.every((p) => !!parseCommand(p));
}
