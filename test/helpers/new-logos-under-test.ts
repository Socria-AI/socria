// New Logos (docs/NEW-LOGOS.md): the node model, its operations, the context package, the conversation helpers — and
// the existing objective contract the context must satisfy, and the relaunch gate's path rules.
export * from '../../lib/new-logos/model';
export * from '../../lib/new-logos/ops';
export * from '../../lib/new-logos/context';
export * from '../../lib/new-logos/convo';
export { memoryStore, NlSetupError } from '../../lib/new-logos/store';
export { sanitizeObjectiveTurn, objectiveBlock } from '../../lib/logos6/objective';
export { decide as takeoverDecide, pathClass } from '../../lib/takeover';
// the spatial layer: exchanges, layouts, placement — and the existing Point & Ask contracts a canvas ask must satisfy
export * as Canvas from '../../lib/new-logos/canvas';
export { askMessage } from '../../components/new-logos/ask';
export { sanitizeFocus, focusBlock } from '../../lib/workspace/focus';
export { cleanAboutRef, aboutLine } from '../../lib/chat-thread';
// visual primitives and composable artifacts: the expression language, the primitive model, shared state, operations
export * as Expr from '../../lib/new-logos/expr';
export * as Prim from '../../lib/new-logos/primitives';
export * as Compose from '../../lib/new-logos/compose';
export * as AOps from '../../lib/new-logos/artifact-ops';
export { readEquationLine, equationLine } from '../../components/new-logos/primitives/Equation';
// sources: the canonical records, references, retrieval for a question — and the existing reader they reuse
export * as Src from '../../lib/new-logos/sources';
export * as SrcOps from '../../lib/new-logos/source-ops';
export { memorySourceStore } from '../../lib/new-logos/source-store';
export { readPlain } from '../../lib/docs/plain';
export { sanitizeSourceDoc } from '../../lib/docs/sanitize';
// representations: a problem as typed items and relations that evolve, the operations that change them, and the
// reading of what the assistant sends back
export * as Rep from '../../lib/new-logos/representation';
export * as RepOps from '../../lib/new-logos/representation-ops';
export * as RepModel from '../../lib/new-logos/represent-model';
// reasoning as a living system: dependencies, provenance, impact, reconsider marks, tensions, lenses
export * as Reason from '../../lib/new-logos/reasoning';
export * as Tensions from '../../lib/new-logos/tensions';
export * as Lenses from '../../lib/new-logos/lenses';
// other versions and earlier states: scenarios as deltas over the original, and the reasoning's history as events
export * as Scen from '../../lib/new-logos/scenarios';
export * as Replay from '../../lib/new-logos/replay';
export * as Across from '../../lib/new-logos/across';
export * as Study from '../../lib/new-logos/study';
export * as StudyStore from '../../lib/new-logos/study-store';
export * as Sym from '../../lib/new-logos/math/symbolic';
export * as Calc from '../../lib/new-logos/math/calculus';
export * as Units from '../../lib/new-logos/math/units';
export * as Linalg from '../../lib/new-logos/math/linalg';
export * as Stats from '../../lib/new-logos/math/stats';
export * as Verify from '../../lib/new-logos/math/verify';
export * as Models from '../../lib/new-logos/models/templates';
export * as Chem from '../../lib/new-logos/models/chemistry';
export * as Alg from '../../lib/new-logos/models/algorithms';
export * as Practice from '../../lib/new-logos/practice';
export * as Living from '../../lib/new-logos/living';
export * as Caps from '../../lib/new-logos/capabilities';
export * as Manip from '../../lib/new-logos/engine/manipulate-commands';
export * as Formulas from '../../lib/new-logos/models/formulas';
export * as MathCmd from '../../lib/new-logos/engine/math-commands';
// the unified operation engine: spatial groups, placement, commands, intent, references, transformations
export * as Groups from '../../lib/new-logos/groups';
export * as RepLayout from '../../lib/new-logos/rep-layout';
export * as Cmd from '../../lib/new-logos/engine/commands';
export * as Intent from '../../lib/new-logos/engine/intent';
export * as Resolve from '../../lib/new-logos/engine/resolve';
export * as Xf from '../../lib/new-logos/engine/transforms';
export * as RepSvc from '../../lib/new-logos/representation-service';
export { memoryRepresentationStore } from '../../lib/new-logos/representation-store';
export * as Space from '../../lib/new-logos/space';
// composed, never replied: the composition checks, and the record kept on the device before storage exists
export * as CompCheck from '../../lib/new-logos/composition-check';
export * as Device from '../../lib/new-logos/device-record';
export * as Prompt from '../../lib/new-logos/represent-prompt';
// the navigation dock's outline: a canvas's structure, read from its state
export * as Outline from '../../lib/new-logos/outline';
// the cognitive allocator: contract, signals, policies, temporary state, validation, the turn, feedback
export * as Alloc from '../../lib/new-logos/allocator/allocator';
export * as AllocContract from '../../lib/new-logos/allocator/contract';
export * as AllocSignals from '../../lib/new-logos/allocator/signals';
export * as AllocPolicies from '../../lib/new-logos/allocator/policies';
export * as AllocState from '../../lib/new-logos/allocator/state';
export * as AllocValidator from '../../lib/new-logos/allocator/validator';
export * as AllocFeedback from '../../lib/new-logos/allocator/feedback';
// spatial brainstorming: discovery, and the exploratory operations
export * as Ideas from '../../lib/new-logos/ideas/discovery';
export * as Ideate from '../../lib/new-logos/engine/ideate-commands';
export * as Gen from '../../lib/new-logos/engine/generate-commands';
export * as Prefs from '../../lib/new-logos/generation/prefs';
