// Socria Memory's pure core, in one bundle: the rules every product's memory goes through (lib/memory), and Palette's
// side of teaching it (lib/ux-v0/design/memory-sync.ts). Namespaced, because several modules export a `rank`, a
// `screen` or a `memory`, and a flat bundle would make one of them silently win.
export * as types from '../../lib/memory/types';
export * as sensitive from '../../lib/memory/sensitive';
export * as evidence from '../../lib/memory/evidence';
export * as classify from '../../lib/memory/classify';
export * as creative from '../../lib/memory/creative';
export * as settings from '../../lib/memory/settings';
export * as policy from '../../lib/memory/policy';
export * as adapters from '../../lib/memory/adapters';
export * as commands from '../../lib/memory/commands';
export * as rank from '../../lib/memory/rank';
export * as assemble from '../../lib/memory/assemble';
export * as learn from '../../lib/memory/learn';
export * as consolidate from '../../lib/memory/consolidate';
export * as mind from '../../lib/memory/mind';
export * as cache from '../../lib/memory/cache';
export * as paletteSync from '../../lib/ux-v0/design/memory-sync';
export * as paletteMemory from '../../lib/ux-v0/design/memory';
