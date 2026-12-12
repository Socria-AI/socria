// Bundle the libraries under test into plain ESM.
//
// The suites exercise pure modules — the evaluator, the visualisation
// builders, the entitlement table, the local detectors. None of them touch
// React, the network or the database, which is what makes them fast enough to
// run on every push and worth trusting when they pass.
//
// esbuild rather than a test framework: the project already carries it, it
// strips the types in milliseconds, and a runner this small is easier to read
// than the configuration a framework would need.

import { build } from 'esbuild';
import { mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const OUT = join(here, '..', '.tmp');

/** Every module a suite may import. Add one here when a suite needs it. */
const MODULES = [
  'lib/logos-math.ts',
  'lib/transfer/explore.ts',
  'lib/gifts.ts',
  'lib/logos5/seeds.ts',
  'lib/teaching/teaching.ts',
  'lib/transfer/cap-reports.ts',
  'lib/logos-viz.ts',
  'lib/logos-layout.ts',
  'lib/numeric/linalg.ts',
  'lib/numeric/ode.ts',
  'lib/numeric/roots.ts',
  'lib/numeric/spectral.ts',
  'lib/numeric/dynamics.ts',
  'lib/numeric/fields.ts',
  'lib/numeric/dimensional.ts',
  'lib/numeric/bvp.ts',
  'lib/logos-structure.ts',
  'lib/view-request.ts',
  'lib/logos.ts',
  'lib/representation.ts',
  'lib/logos-synthesis.ts',
  'lib/canvas.ts',
  'lib/canvas-store.ts',
  'lib/objects/index.ts',
  'lib/objects/scene-intent.ts',
  'lib/objects/scene-chat.ts',
  'lib/objects/scene-geometry.ts',
  'lib/objects/scene-plan.ts',
  'lib/objects/scene.ts',
  'lib/objects/matrix.ts',
  'lib/objects/matrix-analysis.ts',
  'lib/onboarding-roles.ts',
  'lib/onboarding-paths.ts',
  'lib/onboarding-name.ts',
  'lib/theme.ts',
  'lib/new-socria.ts',
  // the Memory view's atlas: regions, states, placement, words (lib/logos5/memoryAtlas.ts)
  'lib/logos5/memoryAtlas.ts',
  // Celestial: the sky, generated and painted (lib/celestial.ts)
  'lib/celestial.ts',
  'lib/entitlements.ts',
  'lib/usage-scope.ts',
  'lib/logos-flow.ts',
  'lib/onboarding-script.ts',
  'lib/pfp.ts',
  'lib/tour.ts',
  'lib/hints.ts',
  'lib/find.ts',
  'lib/socria-one.ts',
  'lib/rich-text.ts',
  'lib/easter-eggs.ts',
  'lib/upstream-error.ts',
  'lib/upstream-health.ts',
  'lib/logos-explore.ts',
  'lib/logos-physics.ts',
  'lib/elements.ts',
  'lib/hand-gestures.ts',
  'lib/socria-model-store.ts',
  'lib/math-context.ts',
  'lib/topic-drift.ts',
  'lib/one-prompt.ts',
  'lib/analytics.ts',
  'lib/tex-split.ts',
  'lib/logos-econ.ts',
  'lib/starters.ts',
  'lib/subscriptions.ts',
  'lib/entitlement-rule.ts',
  'lib/billing-message.ts',
  'lib/stripe-diagnosis.ts',
  'lib/socria-edu.ts',
  'lib/clerk-errors.ts',
  'lib/qr.ts',
  'lib/account-guards.ts',
  'lib/logos-style.ts',
  'lib/logos-guidance.ts',
  'lib/conversation-style.ts',
  'lib/logos-viz3d.ts',
  'lib/viz-model.ts',
  'lib/model/schema.ts',
  'lib/model/primitives.ts',
  'lib/model/sample.ts',
  'lib/model/compile.ts',
  'lib/model/spec.ts',
  'lib/model/state.ts',
  'lib/model/system.ts',
  'lib/model/mechanism.ts',
  'lib/model/estimate.ts',
  'lib/model/solve.ts',
  'lib/model/propose.ts',
  'lib/model/docs.ts',
  'lib/model/gravity.ts',
  'lib/model/ids.ts',
  'lib/model/expr.ts',
  'lib/model/terms.ts',
  'lib/model/derive.ts',
  'lib/model/views.ts',
  'lib/model/viewdata.ts',
  'lib/model/phase.ts',
  'lib/model/engineering.ts',
  'lib/model/pde.ts',
  'lib/model/iterate.ts',
  'lib/model/dynamics-examples.ts',
  'lib/model/inspect.ts',
  'lib/model/algebra.ts',
  'lib/model/equations.ts',
  'lib/model/deps.ts',
  'lib/model/symbols.ts',
  'lib/model/unpack.ts',
  'lib/model/ask.ts',
  'lib/model/library.ts',
  'lib/model/science.ts',
  'lib/surface-science.ts',
  'lib/workspace/object.ts',
  'lib/workspace/store.ts',
  'lib/workspace/trace.ts',
  'lib/workspace/adapters.ts',
  'lib/workspace/write.ts',
  'lib/workspace/impact.ts',
  'lib/workspace/portable.ts',
  'lib/link-preview.ts',
  'lib/support-faq.ts',
  'lib/model/wants.ts',
  'lib/mind/ar.ts',
  'lib/rooms-flag.ts',
  'lib/workspace/tiling.ts',
  'lib/workspace/surfaces.ts',
  'lib/workspace/interface-request.ts',
  'lib/workspace/focus.ts',
  'lib/model/binding.ts',
  'lib/model/kinds.ts',
  'lib/model/units.ts',
  'lib/model/solid.ts',
  'lib/model/formula.ts',
  'lib/model/solid-words.ts',
  'lib/collab.ts',
  'lib/collab-transport.ts',
  'lib/conversation-surface.ts',
  'lib/viz-semantics.ts',
  'lib/why-not-answer.ts',
  'lib/wrong-chat.ts',
  'lib/auth-links.ts',
  'lib/auth-flow.ts',
  'lib/session-rail.ts',
  'lib/map-edit.ts',
  'lib/first-run.ts',
  'lib/logos-connect.ts',
  'lib/access-codes-server.ts',
  'lib/feature-gates.ts',
  'lib/feature-gates-server.ts',
  'lib/local-data.ts',
  'lib/cognition/state.ts',
  'lib/core4/signals.ts',
  'lib/core4/questions.ts',
  'lib/core4/merge.ts',
  'lib/core4/budget.ts',
  'lib/core4/split.ts',
  'lib/core4/activity.ts',
  'lib/core4/allocation.ts',
  'lib/core4/intervene.ts',
  'lib/core4/considered.ts',
  'lib/core4/problem.ts',
  'lib/core4/contribution.ts',
  'lib/core4/guard2.ts',
  'lib/core4/verify.ts',
  // Logos 4: the Cognitive Interaction Engine
  'lib/cognition/assist.ts',
  // accuracy: notation, claims, the deterministic checker, pushback, the per-turn plan
  'lib/accuracy/notation.ts',
  'lib/accuracy/numeric-check.ts',
  'lib/accuracy/claims.ts',
  'lib/accuracy/checker.ts',
  'lib/accuracy/pushback.ts',
  'lib/accuracy/accuracy.ts',
  'lib/core4/ledger.ts',
  'lib/core4/capability.ts',
  'lib/core4/counterfactual.ts',
  'lib/core4/history.ts',
  'lib/core4/turn.ts',
  'lib/core4/voice.ts',
  'lib/core4/web.ts',
  'lib/core4/trace.ts',
  'lib/core4/stream-gate.ts',
  'lib/cognition/router.ts',
  'lib/cognition/guard.ts',
  'lib/mind/types.ts',
  'lib/mind/layout.ts',
  'lib/mind/projects.ts',
  'lib/mind/resolve.ts',
  'lib/mind/self.ts',
  'lib/mind/gate.ts',
  'lib/mind/apply.ts',
  'lib/mind/evolve.ts',
  'lib/mind/activate.ts',
  'lib/mind/serialize.ts',
  'lib/mind/extract.ts',
  'lib/mind/ingest-text.ts',
  'lib/mind/atlas.ts',
  'lib/mind/constellation.ts',
  'lib/mind/logos-turn.ts',
  // a stated claim held to the person's own words; a file never the person (lib/mind/ground.ts)
  'lib/mind/ground.ts',
  'lib/project-home.ts',
  'lib/project-visual.ts',
  'lib/share/roles.ts',
  'lib/share/sync.ts',
  'lib/chat-thread.ts',
  'lib/real-power.ts',
  'lib/objects/function.ts',
  'lib/share/comments.ts',
  'lib/share/hue.ts',
  'lib/checkout-attribution.ts',
  'lib/person-memory.ts',
  'lib/file-kinds.ts',
  // what a phone's photo is, by its type, its name and its first bytes; how it is stepped down (lib/image-kind.ts)
  'lib/image-kind.ts',
  // what a paste carries, as files (lib/paste.ts)
  'lib/paste.ts',
  // which model answers, by tier and by turn (lib/model-router.ts)
  'lib/model-router.ts',
  // every request shaped for the model it goes to (lib/model-params.ts)
  'lib/model-params.ts',
  'lib/upload-paths.ts',
  'lib/chat-attachments.ts',
  'lib/file-extract.ts',
  'lib/first-session.ts',
  'components/MapPoster.tsx',
  'components/LogosRail.tsx',
  'lib/logos3-showcase.ts',
  'lib/science/random.ts',
  'lib/science/provenance.ts',
  'lib/science/table.ts',
  'lib/science/geo.ts',
  'lib/science/signal.ts',
  'lib/science/track.ts',
  'lib/science/special.ts',
  'lib/science/glm.ts',
  'lib/science/occupancy.ts',
  'lib/science/ecology.ts',
  'lib/science/crossval.ts',
  'lib/science/taxonomy.ts',
  'lib/science/flight.ts',
  'lib/science/sensitivity.ts',
  'lib/science/records.ts',
  'lib/science/bundle.ts',
  'components/workspace/panels.tsx',
  // the model viewer: the frame, the figure and its side (test/model-viewer)
  'components/model/ModelView.tsx',
  'components/model/Understand.tsx',
  // Logos 3.5 — the everyday displays (objects of thought)
  'lib/objects/display-base.ts',
  'lib/objects/display-plan.ts',
  'lib/plot-words.ts',
  'lib/objects/display-numberline.ts',
  'lib/objects/display-words.ts',
  'lib/objects/display-argument.ts',
  'lib/objects/display-diagram.ts',
  'components/display/PlanFigure.tsx',
  'lib/objects/display-data.ts',
  'lib/objects/display-market.ts',
  'lib/objects/display-accounts.ts',
  'lib/objects/display-worksheet.ts',
  'lib/objects/display-exercise.ts',
  'lib/objects/display-compare.ts',
  'lib/objects/display-venn.ts',
  // Logos 3.5 — the human-first experiences
  'lib/objects/reasoning.ts',
  'lib/objects/display-crossroads.ts',
  'lib/objects/display-untangle.ts',
  'lib/objects/display-commonground.ts',
  'lib/objects/display-timemachine.ts',
  'lib/objects/timeline.ts',
  'lib/objects/display-request.ts',
  'lib/objects/display-make.ts',
  'lib/map-history.ts',
  'lib/objects/experience-asks.ts',
  'components/objects/ObjectFigure.tsx',
  'components/display/Gallery.tsx',
  'lib/lifecycle.ts',
  'lib/email.ts',
  'lib/newsletter.ts',
  'lib/newsletter-issues.ts',
  'lib/newsletter-consent.ts',
  'lib/seo.ts',
  'lib/og-cards.ts',
  'lib/structured-data.ts',
  'lib/first-touch.ts',
  'lib/socria-prompt.ts',
  'app/explore/scenarios.ts',
  'app/docs/registry.ts',
  'lib/rewards/rewards-config.ts',
  'lib/rewards/promo-engine.ts',
  'lib/rewards/rewards-store.ts',
  'lib/rewards/challenge-rule.ts',
  'lib/rewards/referral-rule.ts',
  'lib/rewards/rewards-service.ts',
  'lib/rewards/popup-rule.ts',
  // documents in Logos: the readers, grounding, the document view and its context, in one bundle
  'test/helpers/docs-under-test.tsx',
  // document intelligence: question kinds, what is shown for each, the grounded reading, passages in the original
  'test/helpers/docint-under-test.ts',
  // the developer dashboard: gate, counters, aggregation and the page body, in one bundle
  'test/helpers/dashboard-under-test.tsx',
  // Logos 4, Point & Ask: focus descriptions, the message's "about", the picker, in one bundle
  'test/helpers/point-ask-under-test.tsx',
  // Logos 4: Instant Resume's view store, and the feature switches
  'lib/logos4/resume.ts',
  'lib/logos4/flags.ts',
  // Socria events: the rules (validation, sheet rows, stats, dates) and the confirmation email
  'test/helpers/events-under-test.ts',
  // Logos 6: switches, measures, feature tests, the challenge engine, Focus, links, evidence (docs/LOGOS-6.md)
  'test/helpers/logos6-under-test.ts',
  'test/helpers/logos6-ui-under-test.tsx',
  // Logos 5: the turn, the chrome, rich reading and the stage preferences
  'test/helpers/logos5-under-test.tsx',
  // the Draft Space and the Writing Space: the document, Word, the checks, the board (lib/write/*)
  'test/helpers/write-under-test.ts',
  // what each model call cost: the usage log and the client wrapper (lib/openai-usage.ts)
  'lib/openai-usage.ts',
  // Sleep Mode: a free account's week of tokens — the week, the words, the counting rule (lib/sleep.ts),
  // holding and settling one call against a store (lib/token-allowance.ts), whose request a call is
  // (lib/token-meter.ts)
  'lib/sleep.ts',
  'lib/token-allowance.ts',
  'lib/token-meter.ts',
  // the turns the map is not redrawn for (lib/map-skip.ts)
  'lib/map-skip.ts',
  // the Logos Runtime (lib/runtime): six subsystems in one bundle
  'test/helpers/runtime-under-test.ts',
  'test/helpers/mr-under-test.ts',
  // Logos 5's four views, titles, Content (lib/logos5/views.ts, title.ts, content.ts, contentBoard.ts)
  'test/helpers/l5views-under-test.ts',
  // Study, read left to right (Logos 5, Screen 4): the desk, its facts, where the conversation docks
  'test/helpers/study-desk-under-test.tsx',
  // One board, the chatbox is the chat (Logos 5, VIII · One view)
  'test/helpers/one-view-under-test.tsx',
  // Everything in one space (Logos 5.5, Revision III): files, ideas, made things and the conversation together
  'test/helpers/space-under-test.tsx',
  // The seven-day trial (Logos 5.5): its rules, the dashboard's counts, the holds it runs on, the plan table
  'test/helpers/trial-under-test.ts',
  // Socria Live AR Guidance: overlay schema, safety, tracking, session, prompt (lib/guide)
  'test/helpers/live-guide-under-test.ts',
  // The universal Logic Map's diagram lenses: cycle, tree, parts, concept map, a dated timeline (Logos 5)
  'test/helpers/diagram-layout-under-test.ts',
  // The universal Logic Map: the model, diagram routing, the map pass's instructions, edits, the free plan's rule
  'test/helpers/universal-map-under-test.ts',
  // adaptive response rendering: the inline vocabulary, its planner, its gate and its components
  'test/helpers/inline-under-test.tsx',
  // Mind Map 2.0: one graph, three ways of working with it (lib/logos6/graph.ts, the canvas)
  'test/helpers/mindmap-under-test.tsx',
  'test/helpers/objective-under-test.tsx',
  'test/helpers/omnibox-under-test.tsx',
  // New Logos: nodes, containment and relations, the context package, conversation helpers (docs/NEW-LOGOS.md)
  'test/helpers/new-logos-under-test.ts',
  // what to make, seen before it is chosen: the gallery, its templates, the artifacts the map draws
  'test/helpers/make-under-test.tsx',
  // four views, four jobs: routing, the shape a reply may take, Content's write-ups, made-when-asked
  'test/helpers/four-views-under-test.tsx',
  // Split View, redone: the views beside each other, a model's tools in its artifact, CAD made
  'test/helpers/split-view-under-test.tsx',
  // what Socria does: the tutorials and their miniatures; Quick capture as a page of a notebook
  // what a page that broke says, and the root layout's last net (app/error.tsx, app/global-error.tsx)
  'test/helpers/errors-under-test.tsx',
  'test/helpers/guide-under-test.tsx',
  // any artifact, from a few primitives: the custom kind, its templates, Make's "Your own", its figure
  'test/helpers/custom-under-test.tsx',
  // Socria Voice: the turn, the ear, the yes, the workspace and the writing in words, the panel
  'test/helpers/voice-under-test.tsx',
  // the relaunch: the gate, the code, the entry, the opening as numbers, the page
  'test/helpers/campaign-under-test.tsx',
  // an easy view: a photo of small print, read, kept, drawn large and clear; the sheet; Make's card
  'test/helpers/easy-under-test.tsx',
  // big-screen mode: a car's centre screen, parked, or any large touchscreen — when it is on, and its dock
  'test/helpers/cabin-under-test.tsx',
  // the line of thinking zoomed out: the turns as a spine, what each made beside it, the chatbox docked
  'test/helpers/canvas-under-test.tsx',
  // AR Mode: the Logic Map moved with your hands — its geometry, who may use it, the overlay, the store
  'test/helpers/ar-under-test.tsx',
  // the welcome's tips and features, and Socria One's button and its note on return
  'test/helpers/tips-under-test.tsx',
  // native file preview: workbooks, decks and delimited text drawn from the original file
  'test/helpers/preview-under-test.ts',
  // SocriaUX (/ux): the project, the checks, the model's brief and reply, the code, the store
  'test/helpers/ux-under-test.ts',
  // SocriaUX v0 (/ux-v0): shapes, spec and patches, renderer, sandbox, inspector, selection, gate, prompts, providers
  'test/helpers/ux-v0-under-test.ts',
  // SocriaUX Design System Intelligence (lib/ux-v0/dsi): canonical system, tokens, importers, registry, adapters, sync, export
  'test/helpers/dsi-under-test.ts',
  // SocriaUX studio (lib/ux-v0/studio): intent recognition, adaptive discovery, the creative context, engine mappings
  'test/helpers/studio-under-test.ts',
  'test/helpers/creative-under-test.ts',
  // the design core: HTML artboards written by the designer (lib/ux-v0/design)
  'test/helpers/design-under-test.ts',
  // SocriaUX 2.0: synthesis across artboards, alternatives, comments, controls, the visual review, research
  'test/helpers/platform-under-test.ts',
  // Socria Memory: policy, screening, evidence, learning, ranking, assembly, consolidation, commands; Palette's teaching
  'test/helpers/memory-under-test.ts',
];

/** Some bundles built again in place (those whose path contains one of `names`): for a benchmark between full runs. */
export const buildOnly = (names) => buildAll(names);

export async function buildAll(only = null) {
  if (!only) rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  const root = join(here, '..', '..');
  // ONE NAME PER MODULE, AND A COLLISION IS A SILENT DISASTER.
  //
  // The output was the basename alone, so lib/model/state.ts and
  // lib/cognition/state.ts both wrote .tmp/state.mjs and whichever finished
  // last won — a suite importing one of them got the other's exports, and the
  // error it produced pointed at the import rather than at the overwrite.
  // Where two modules share a basename, both take their folder with them; the
  // rest keep the name every existing suite already imports.
  const seen = new Map();
  for (const m of MODULES) {
    const base = m.split('/').pop().replace(/\.tsx?$/, '');
    seen.set(base, (seen.get(base) ?? 0) + 1);
  }
  const outName = (m) => {
    const parts = m.replace(/\.tsx?$/, '').split('/');
    const base = parts[parts.length - 1];
    if ((seen.get(base) ?? 0) < 2) return `${base}.mjs`;
    const dir = parts[parts.length - 2] ?? 'lib';
    return `${dir}-${base}.mjs`;
  };

  await Promise.all(
    MODULES.filter((m) => !only || only.some((n) => m.includes(n))).map((m) =>
      build({
        entryPoints: [join(root, m)],
        bundle: true,
        format: 'esm',
        platform: 'node',
        outfile: join(OUT, outName(m)),
        // tsconfig says jsx: preserve, which Node cannot load; the one .tsx
        // module under test (the poster) is bundled with the automatic runtime.
        jsx: 'automatic',
        // A component carries its stylesheet (the rail imports app-shell.css);
        // under test the markup is what is checked, so the sheet is nothing.
        loader: { '.css': 'empty' },
        // `server-only` is a guard, not code: its whole job is to throw when
        // resolved for a browser. esbuild picks the browser condition by
        // default even at platform:'node', so a server-only module under test
        // would explode on import. Resolving it as Next.js does on the server
        // gives the no-op, and the guard still does its real job at build time
        // — test/no-client-secrets asserts separately that no client component
        // imports one of these modules.
        // See test/helpers/server-only-shim.mjs: the marker package throws
        // when resolved outside a server component, which would stop a
        // server-only module being tested at all.
        alias: {
          'server-only': join(here, 'server-only-shim.mjs'),
          // Next's link and image need Next's runtime; a component under test
          // needs an anchor and an img. See the two shims beside this file.
          'next/link': join(here, 'next-link-shim.mjs'),
          'next/image': join(here, 'next-image-shim.mjs'),
          // A browser-only piece loaded on demand renders its loading state under test.
          'next/dynamic': join(here, 'next-dynamic-shim.mjs'),
        },
        // undici uses dynamic require() internally, which does not survive
        // being bundled into ESM. It is a real dependency at runtime, so let
        // Node resolve it there instead of inlining it.
        // Both use dynamic require() internally, which does not survive
        // being bundled into ESM. They are real dependencies at runtime, so
        // Node resolves them there.
        // React itself stays external too: a component bundled WITH its own
        // copy of React cannot be rendered by the react-dom in node_modules —
        // two Reacts, and every hook throws. The same for Next's primitives.
        external: ['undici', 'openai', 'unpdf', 'react', 'react/jsx-runtime', 'react-dom'],
        logLevel: 'error',
      })
    )
  );
}
