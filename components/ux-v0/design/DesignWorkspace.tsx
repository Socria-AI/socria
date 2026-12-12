'use client';
// components/ux-v0/design/DesignWorkspace.tsx — where a design is made: the conversation, the canvas, the inspector.
//
// The designer writes the design as HTML and CSS (lib/ux-v0/design); it streams onto the canvas as it is written,
// is looked at once when it is new or rewritten, and becomes a version. Anything can then be changed by hand on the
// canvas (select, retype, drag, the inspector) with no model at all, or in words, with or without a selection.
// Every change — the designer's or the person's — is a version: undo, redo and the history move between them.
// Everything is kept on the project in this browser first and, signed in, in the account (lib/ux-v0/store.ts).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { putProject } from '@/lib/ux-v0/store';
import { makeNonce } from '@/lib/ux-v0/sandbox';
import { getSystem } from '@/lib/ux-v0/dsi/store';
import type { DesignProject } from '@/lib/ux-v0/types';
import {
  amend,
  annotate,
  approveArtboard,
  artboardOf,
  canRedo,
  canUndo,
  commit,
  emptyState,
  keepVersion,
  moveTo,
  newId,
  placeNew,
  redoTarget,
  reopenArtboard,
  restoreArtboard,
  undoTarget,
  withArtboardLock,
  withElementLock,
  withState,
  type ArtboardState,
  type DesignArtboard,
  type DesignAsset,
  type DesignDoc,
  type DesignFinding,
  type DesignFont,
  type DesignState,
} from '@/lib/ux-v0/design/doc';
import { applyHandEdit, elementFacts, labelOf, prepareFragment, type HandEdit } from '@/lib/ux-v0/design/elements';
import { markFinding, runRequest, runReview } from '@/lib/ux-v0/design/flow';
import { checkLocks } from '@/lib/ux-v0/design/locks';
import { mergePins, pinsFrom } from '@/lib/ux-v0/design/pins';
import { wantsReview, wantsSeen } from '@/lib/ux-v0/design/request';
import { firstRequest } from '@/lib/ux-v0/design/start';
import { brandForDesign, type BrandForDesign } from '@/lib/ux-v0/design/brand';
import { getCompany } from '@/lib/ux-v0/company/store';
import { companyTold, libraryAssetId, libraryFor, libraryPictures, missingFor } from '@/lib/ux-v0/company/told';
import type { BrandFact } from '@/lib/ux-v0/design/brandcheck';
import type { Company } from '@/lib/ux-v0/company/schema';
import { SystemBadge } from '../systems/SystemBadge';
import { useLinkedSystem } from '../systems/useLinkedSystem';
import { FORMATS, formatOf, sizeLabel } from '@/lib/ux-v0/design/formats';
import { frameDoc } from '@/lib/ux-v0/design/frame';
import { engineOf, type Engine } from '@/lib/ux-v0/design/routing';
import { artboardHtml, artboardPicture, artboardsPdf, artboardsPrintPdf, artboardSvg, artboardsZip, download, embeddedFonts, fileName, motionFrames, motionVideo, motionZip, videoType, walkthroughHtml } from '@/lib/ux-v0/design/export';
import { moves } from '@/lib/ux-v0/design/production';
import { carrying, changeWords, type Dependent } from '@/lib/ux-v0/design/dependents';
import { guidelinesDoc, refreshGuidelines } from '@/lib/ux-v0/design/guidelines';
import { faceStatus, ownFamilies, ownFontOf, setOwnFonts, swapFace, type OwnFont } from '@/lib/ux-v0/design/typefaces';
import { GRAPHIC_FONTS } from '@/lib/ux-v0/fonts';
import { getArtifact } from '@/lib/ux-v0/store';
import { toDataUrl } from '@/lib/ux-v0/design/export';
import { faceHeads } from '@/lib/ux-v0/design/frame';
import { facesFor, unservedFaces } from '@/lib/ux-v0/design/frame';
import { addUpload } from '../uploads';
import { Canvas, fitView, type ElementPick, type FrameEvent, type View } from './Canvas';
import { Inspector } from './Inspector';
import { Chat } from './Chat';
import { BranchCompare, CompareModal, HistoryPanel } from './Versions';
import { PreflightPanel } from './Preflight';
import { TOOLS, ToolDrawer, type Tool } from './Tools';
import { ExchangePanel, type ExchangeTab } from './Exchange';
import { contentForLink } from '@/lib/ux-v0/dsi/link';
import { preflightArtboard, type PreflightItem } from '@/lib/ux-v0/design/preflight';
import { FORMAT_SETS, batchWords, scaledCopy, scaledSaid, setFormats } from '@/lib/ux-v0/design/batch';
import { GENERATORS, coloursOf, genOf, placeGenerated, redrawGenerated } from '@/lib/ux-v0/design/procedural';
import { ProceduralPanel } from './Procedural';
import { CollectionPanel, MemoryPanel } from './Keep';
import { itemMaterial, normalizeItem, paletteFrom, paletteIntoTokens, typeCss, typeFrom, typeSaid, type CollectionItem, type CollectionKind } from '@/lib/ux-v0/design/collections';
import { approvedSaid, learn, memoryLines, normalizeEntry, tasteSaid, type MemoryEntry, type MemoryKind } from '@/lib/ux-v0/design/memory';
import { addSeen, loadSeen, saveSeen } from '@/lib/ux-v0/design/seen';
import { directionOf, isVague, type ExploreContext, type Explored } from '@/lib/ux-v0/design/explore';
import { ExplorePanel, type ExploreAnswer } from './Explore';
import { operationId, post } from '../api';
import type { BriefModule } from '@/lib/ux-v0/studio/brief';
import { lookPicture } from '@/lib/ux-v0/design/export';
import { deleteKept, listKept, putKept } from '@/lib/ux-v0/design/keep-store';
import { flushUntaught, linkToLogos, projectLinks, projectMemory, setProjectMemory, teach, unlink, untaught, type ProjectMemoryMode, type WorkLink } from './memoryClient';
import { extractElement, placeSnippet, snippetMaterial } from '@/lib/ux-v0/design/snippets';
import { dHash, measurePixels, referenceLines, tooClose, type ReferenceNote } from '@/lib/ux-v0/design/references';
import { ReferencesPanel, RemixPanel } from './Inspire';
import { ReviewPanel, type Round } from './Review';
import { HandoffPanel } from './Handoff';
import { PathEditor, VectorPanel } from './Vector';
import { MockupsPanel, type MockupArt } from './Mockups';
import { SHAPE_KINDS, combinePaths, insertShape, maskWith, offsetD, readPath, setPathD, shapeD, writePath, type BoolOp } from '@/lib/ux-v0/design/vector';
import { handoffFiles, handoffZip } from '@/lib/ux-v0/design/handoff';
import { decisionName, revisionWords, type ReviewNote } from '@/lib/ux-v0/design/review';
import { adoptBranch, branchArtboard, discardBranch } from '@/lib/ux-v0/design/branches';
import type { ArtboardAction } from './Canvas';
import { assetData, brandOf, browserBench, deckFact, measureArtboard, measureOffscreen, parseHtml, routeTransport, type BrandContext, shownPicture } from './runtime';
import './design.css';

type Busy = { phase: 'writing' | 'looking' | 'fixing' | 'reviewing'; say: string; started: number } | null;

const withDesign = (p: DesignProject): DesignProject => (p.design ? p : { ...p, medium: 'design', design: emptyState('graphic', undefined, p.intent ?? '') });

export function DesignWorkspace({ initial, signedIn, onExit, startIntent, onBrand, onOpenProject }: { initial: DesignProject; signedIn: boolean; onExit: () => void; startIntent?: string; /** draw a design system out of what is approved here (the Design System Manager's import, from this project) */ onBrand?: () => void; /** a Palette bundle brought in to open as a project of its own */ onOpenProject?: (name: string, state: DesignState) => void }) {
  const [project, setProject] = useState(() => withDesign(initial));
  const s = project.design!;
  const cur = useRef(project);
  cur.current = project;
  const nonce = useMemo(() => makeNonce(), []);

  // ── keeping it ──
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void putProject(cur.current), 500);
  }, [project]);
  useEffect(
    () => () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      void putProject(cur.current);
    },
    []
  );
  const update = useCallback((fn: (st: DesignState) => DesignState) => setProject((p) => ({ ...p, design: fn(p.design!), updatedAt: Date.now() })), []);

  // ── pictures and the brand ──
  // the project's own, the brand's approved ones, and its company's library: all placed as asset:<id>
  const [brand, setBrand] = useState<BrandForDesign | null>(null);
  const [company, setCompany] = useState<Company | null>(null);
  // (the first request waits for the company too, so the first design is made within it)
  const [companyReady, setCompanyReady] = useState(!initial.companyId);
  useEffect(() => {
    let live = true;
    void getCompany(project.companyId)
      .catch(() => null)
      .then((c) => {
        if (!live) return;
        setCompany(c);
        setCompanyReady(true);
      });
    return () => {
      live = false;
    };
  }, [project.companyId]);
  const shared = useMemo(() => {
    const m = new Map<string, DesignAsset>();
    for (const a of [...(brand?.pictures ?? []), ...(company ? libraryPictures(company) : [])]) if (!m.has(a.id)) m.set(a.id, a);
    return [...m.values()];
  }, [brand, company]);
  const sharedRef = useRef(shared);
  sharedRef.current = shared;
  const allAssets = useCallback(() => {
    const own = cur.current.design!.assets;
    return [...own, ...sharedRef.current.filter((x) => !own.some((a) => a.id === x.id))];
  }, []);
  // the company's and the brand's own font files: from here on every frame and export draws with them
  const [fontsKey, setFontsKey] = useState('');
  // (the brand's and the company's, as files a package or a bundle carries: Exchange.tsx)
  const sharedFontFiles = useRef<OwnFont[]>([]);
  const projectFonts = s.fonts ?? [];
  const projectFontsKey = projectFonts.map((f) => f.id).join(',');
  useEffect(() => {
    let live = true;
    const files = [...(brand?.fonts ?? []), ...(company ? company.library.filter((i) => i.asset.kind === 'font' && !i.retired).map((i) => i.asset) : [])];
    const mine = cur.current.design!.fonts ?? [];
    void (async () => {
      const out: OwnFont[] = [];
      const seen = new Set<string>();
      for (const a of files) {
        if (seen.has(a.hash) || !a.src) continue;
        seen.add(a.hash);
        let data = a.src;
        if (data.startsWith('upload:')) {
          const rec = await getArtifact(data.slice('upload:'.length)).catch(() => null);
          data = rec ? await toDataUrl(rec.data).catch(() => '') : '';
        }
        const f = ownFontOf(a, data);
        if (f) out.push(f);
      }
      sharedFontFiles.current = [...out];
      // the project's own fonts (brought in with Import): drawn like the company's, the newest file of a face winning
      for (const f of mine) {
        let data = f.src;
        if (data.startsWith('upload:')) {
          const rec = await getArtifact(data.slice('upload:'.length)).catch(() => null);
          data = rec ? await toDataUrl(rec.data).catch(() => '') : '';
        }
        if (data.startsWith('data:')) out.push({ family: f.family, weight: f.weight, italic: f.italic, data, format: f.format, licence: f.licence });
      }
      if (!live) return;
      setOwnFonts(out);
      setFontsKey(out.map((f) => `${f.family}:${f.weight}:${f.italic ? 'i' : 'n'}`).join(','));
    })();
    return () => {
      live = false;
    };
  }, [brand, company, projectFontsKey]);
  const sharedFonts = useCallback(
    async (): Promise<DesignFont[]> =>
      sharedFontFiles.current.map((f, i) => ({ id: `shared${i}`, family: f.family, weight: f.weight, italic: f.italic, format: f.format, src: f.data, file: `${f.family}-${f.weight}${f.italic ? '-italic' : ''}`, bytes: Math.round((f.data.length - f.data.indexOf(',') - 1) * 0.75), sha256: '', licence: f.licence, at: 0 })),
    []
  );
  const assetsKey = `${s.assets.map((a) => a.id).join(',')}|${shared.map((a) => a.id).join(',')}|${fontsKey}`;
  const [assets, setAssets] = useState<Map<string, string>>(new Map());
  useEffect(() => {
    let live = true;
    void assetData(allAssets()).then((m) => live && setAssets(m));
    return () => {
      live = false;
    };
  }, [assetsKey, allAssets]);
  const assetsNow = useCallback(() => assetData(allAssets()), [allAssets]);
  /** What a request is told beyond the project: its company, and the pictures of the brand and the library it may use. */
  const beyond = useCallback(
    (words: string) => {
      const lib = new Map<string, { id: string; name: string; width: number; height: number; note?: string }>();
      for (const a of [...(brand?.pictures ?? []), ...(company ? libraryFor(company, words) : [])]) if (!lib.has(a.id)) lib.set(a.id, { id: a.id, name: a.name, width: a.width, height: a.height, note: a.note });
      const absent = company ? missingFor(company, words) : [];
      const told = company ? companyTold(company) : null;
      const mine = ownFamilies();
      const faces = mine.length ? [`Its own typefaces, available here by name as font-family (beside the library): ${mine.join(', ')}`] : [];
      return { company: told ? { ...told, about: [...told.about, ...faces], missing: [...new Set([...absent, ...told.missing])] } : undefined, library: [...lib.values()], absent };
    },
    [brand, company]
  );
  // the first request waits for the system a project is built in, so the first design is made in it
  const [brandReady, setBrandReady] = useState(!initial.systemLink);
  const systemRec = useRef<{ name: string; json: unknown } | null>(null);
  const linked = useLinkedSystem(project.systemLink);
  useEffect(() => {
    const link = project.systemLink;
    if (!link) {
      setBrand(null);
      setBrandReady(true);
      return;
    }
    let live = true;
    void getSystem(link.id)
      .catch(() => null)
      .then((rec) => {
      if (!live) return;
      setBrandReady(true);
      if (!rec) return;
      const pinned = contentForLink(rec, link.pin);
      systemRec.current = pinned ? { name: rec.name, json: { format: 'palette.linked-system', version: 1, id: rec.id, name: rec.name, systemVersion: pinned.version, content: pinned.content } } : null;
      const b = brandForDesign(rec, link);
      setBrand(b);
      // the system's tokens become the shared styles of a design that has none yet
      if (b && !cur.current.design!.doc.tokens) update((st) => ({ ...st, doc: { ...st.doc, tokens: b.css } }));
    });
    return () => {
      live = false;
    };
  }, [project.systemLink, update]);

  // ── selection, the view ──
  const [sel, setSel] = useState<{ artboard: string | null; element: string | null }>({ artboard: s.doc.artboards[0]?.id ?? null, element: null });
  const [pick, setPick] = useState<ElementPick | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ x: 40, y: 40, k: 0.3 });
  const fit = useCallback((doc?: DesignDoc) => {
    const el = stage.current;
    if (!el) return;
    setView(fitView(doc ?? cur.current.design!.doc, el.clientWidth, el.clientHeight));
  }, []);
  const count = s.doc.artboards.length;
  const fitted = useRef(-1);
  useEffect(() => {
    if (count !== fitted.current) {
      fitted.current = count;
      fit();
    }
  }, [count, fit]);
  const control = useRef<((artboard: string, msg: Record<string, unknown>) => void) | null>(null);

  // ── the designer ──
  const [busy, setBusy] = useState<Busy>(null);
  const [draftDoc, setDraftDoc] = useState<DesignDoc | null>(null);
  const [writing, setWriting] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  // the model the person chose for the designer (automatic, Sonnet or Opus): remembered in this browser for the project
  const engineKey = `sx-engine:${project.id}`;
  const [engine, setEngineState] = useState<Engine>(() => {
    try {
      return engineOf(typeof localStorage !== 'undefined' ? localStorage.getItem(engineKey) : null);
    } catch {
      return 'auto';
    }
  });
  const setEngine = (e: Engine) => {
    setEngineState(e);
    try {
      localStorage.setItem(engineKey, e);
    } catch {
      /* a private window: chosen for now only */
    }
  };
  const abort = useRef<AbortController | null>(null);
  const transport = useMemo(() => routeTransport(project.id), [project.id]);
  // what every artboard is checked against: the brand's colours and faces, its protected logos, what was allowed here
  const brandCtx = useRef<BrandContext | null>(null);
  brandCtx.current = useMemo(
    () => ({
      basis: brand?.basis ?? null,
      protectedIds: new Set([...(brand?.protected ?? []), ...(company ? company.library.filter((i) => i.asset.protected).map(libraryAssetId) : [])]),
      allowed: s.memory.allowed,
      screenshots: new Set(company ? company.library.filter((i) => i.what === 'screenshot').map(libraryAssetId) : []),
      people: new Set(company ? company.library.filter((i) => i.people).map(libraryAssetId) : []),
    }),
    [brand, company, s.memory.allowed]
  );
  const bench = useMemo(() => browserBench(assetsNow, () => brandCtx.current), [assetsNow]);

  // something said about what just happened on the canvas (a protected thing left alone), gone after a moment
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tell = useCallback((text: string) => {
    setNotice(text);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), 6000);
  }, []);
  useEffect(() => () => void (noticeTimer.current && clearTimeout(noticeTimer.current)), []);

  // a critical look at the work: findings to apply or set aside, and nothing changed (flow.ts runReview)
  const review = useCallback(
    async (words = '') => {
      if (abort.current) return;
      const st = cur.current.design!;
      const one = artboardOf(st.doc, sel.artboard);
      const ids = one ? [one.id] : st.doc.artboards.slice(-3).map((a) => a.id);
      if (!ids.length) return;
      setError(null);
      setDraft('');
      const ctl = new AbortController();
      abort.current = ctl;
      setBusy({ phase: 'reviewing', say: '', started: Date.now() });
      const more = beyond(words);
      // a deck is also looked at as a whole: whether most of its slides arrange their words the same way (measured)
      const first = artboardOf(st.doc, ids[0])!;
      const deck = await deckFact(st.doc, first, await assetsNow()).catch(() => null);
      // a review of the identity itself is also told what the system's own values show (measured: lib/ux-v0/dsi/audit.ts)
      const ofSystem = brand?.audit.length && (cur.current.guidelinesOf || /\b(identity|brand|system|palette|tokens?|inconsisten\w*|consisten\w*|audit)\b/i.test(words)) ? brand.audit.slice(0, 6) : [];
      const told = [...(deck ? [deck] : []), ...ofSystem];
      const out = await runReview(st, { words, artboards: ids, system: brand ? { name: brand.name, rules: brand.rules } : null, company: more.company, library: more.library, engine, ...(told.length ? { facts: { [first.id]: told } } : {}) }, transport, bench, { signal: ctl.signal });
      abort.current = null;
      setBusy(null);
      if (out.kind === 'failed') {
        if (words) setDraft(words);
        setError(out.cancelled ? 'Stopped. Nothing changed.' : out.signIn ? 'Sign in to design with SocriaUX. Your work stays in this browser either way.' : out.error);
        return;
      }
      update((x) => ({ ...x, turns: [...x.turns, ...out.state.turns.slice(st.turns.length)] }));
    },
    [assetsNow, bench, beyond, brand, sel.artboard, transport, update]
  );

  // ── what the person keeps across projects: their collection and their creative memory (keep-store.ts) ──
  const [kept, setKept] = useState<CollectionItem[]>([]);
  // what the person hands the designer for their next request, exactly as it is (a collection item, kept material)
  const [given, setGiven] = useState<{ id: string; name: string; material: string }[]>([]);
  const givenRef = useRef(given);
  givenRef.current = given;
  const [memory, setMemory] = useState<MemoryEntry[]>([]);
  const memRef = useRef<MemoryEntry[]>([]);
  memRef.current = memory;
  // Socria Memory, the memory every Socria product shares (memory-sync.ts): each entry kept here is taught to it as
  // evidence; what it then holds is told to the designer from there, and is no longer sent from here
  const syncMemory = useCallback(async (entries: readonly MemoryEntry[]) => {
    if (!entries.length) return;
    const { sync } = await teach(entries);
    const changed: MemoryEntry[] = [];
    const next = memRef.current.map((e) => {
      const v = sync[e.id];
      if (!v || e.sync === v || e.muted) return e;
      const x = { ...e, sync: v };
      changed.push(x);
      return x;
    });
    if (!changed.length) return;
    memRef.current = next;
    setMemory(next);
    for (const x of changed) void putKept('memory', x);
  }, []);
  useEffect(() => {
    void listKept('collection', normalizeItem).then(setKept);
    void listKept('memory', normalizeEntry).then(async (entries) => {
      memRef.current = entries;
      setMemory(entries);
      // take-backs that could not reach memory last time go first; then what was kept before memory was shared
      await flushUntaught();
      await syncMemory(entries);
    });
  }, [syncMemory]);
  const remember = useCallback(
    (kind: MemoryKind, text: string, from: string, o: { words: 'person' | 'product'; faces?: string[] }) => {
      const r = learn(memRef.current, kind, text, from, Date.now(), company?.id ?? null, { ...o, project: project.id });
      memRef.current = r.entries;
      setMemory(r.entries);
      void putKept('memory', r.entry);
      void syncMemory([r.entry]);
    },
    [company?.id, project.id, syncMemory]
  );
  // how memory works in this project (Socria Memory settings, per project): read once, changed from the memory tool
  const [projectMode, setProjectMode] = useState<{ mode: ProjectMemoryMode; enabled: boolean; paused: boolean } | null>(null);
  useEffect(() => {
    void projectMemory(project.id).then(setProjectMode);
  }, [project.id]);
  // the Logos projects this one belongs with: memory for one reaches the other, and nowhere else (memory_links)
  const [links, setLinks] = useState<{ links: WorkLink[]; logos: { id: string; name: string }[] } | null | undefined>(undefined);
  const loadLinks = useCallback(() => void projectLinks(project.id).then(setLinks), [project.id]);
  const linkLogos = async (logosId: string) => {
    const target = links?.logos.find((l) => l.id === logosId);
    if (!target) return;
    const ok = await linkToLogos(project.id, project.name, target, links?.links[0] ?? null);
    tell(ok ? `Linked to “${target.name}” in Logos: what is remembered for one is available in the other.` : 'The link could not be saved just now. Nothing changed.');
    loadLinks();
  };
  const unlinkWork = async (id: string) => {
    const ok = await unlink(id);
    tell(ok ? 'Unlinked: memory from one no longer reaches the other.' : 'The link could not be removed just now.');
    loadLinks();
  };
  const changeProjectMode = async (mode: ProjectMemoryMode) => {
    const was = projectMode;
    if (was) setProjectMode({ ...was, mode });
    const ok = await setProjectMemory(project.id, mode);
    if (!ok) {
      setProjectMode(was);
      tell('Memory could not be reached, so this project’s memory setting did not change. Try again in a moment.');
    }
  };
  // the brief's refusals are the person's: learnt once per project, from the brief discovery wrote
  useEffect(() => {
    const brief = s.memory.brief ?? '';
    const k = `sx-learnt:${project.id}`;
    try {
      if (!brief || localStorage.getItem(k)) return;
      localStorage.setItem(k, '1');
    } catch {
      return;
    }
    const m = /Avoid:\n((?:- [^\n]+\n?)+)/.exec(brief);
    // (the brief is discovery's words for what the person turned down: kept as the product's words, never as theirs)
    for (const line of (m?.[1] ?? '').split('\n').map((x) => x.replace(/^- /, '').trim()).filter(Boolean).slice(0, 8)) remember('avoided', line, project.name, { words: 'product' });
  }, [project.id, project.name, remember, s.memory.brief]);
  // references the person marked (references.ts): told to the designer, shown to it, and checked against afterwards
  const referenceLinesNow = () => referenceLines(cur.current.design!.memory.references ?? [], Object.fromEntries(allAssets().map((a) => [a.id, a.name])));
  const [refClose, setRefClose] = useState<{ artboard: string; name: string; ref: string; refName: string }[]>([]);
  // ── continuous creative questioning (lib/ux-v0/design/explore.ts): beside the work, never blocking ──
  const [explore, setExplore] = useState<{ artboard: string; explored: Explored; said?: string } | null>(null);
  const [thinkingExplore, setThinkingExplore] = useState(false);
  const exploreWanted = () => {
    try {
      return localStorage.getItem('socria-ux-v0-explore') !== 'off';
    } catch {
      return true;
    }
  };
  const exploreCall = async (mode: ExploreContext['mode'], a: DesignArtboard, words: string, answering?: ExploreContext['answering'], timeoutMs = 20_000, docNow?: DesignDoc): Promise<Explored | null> => {
    try {
      const st = cur.current.design!;
      const doc = docNow ?? st.doc;
      const map = await assetsNow();
      const [picture, m] = await Promise.all([lookPicture(a, doc.tokens, map).catch(() => null), measureArtboard(a, doc, map, brandCtx.current).catch(() => null)]);
      const pins = st.memory.pins;
      const context = {
        mode,
        artboard: { id: a.id, name: a.name, format: a.format },
        brief: st.memory.brief.slice(0, 4000),
        words,
        ...(answering ? { answering } : {}),
        measured: m?.facts.slice(0, 10) ?? [],
        signs: m?.signs ?? [],
        faces: faceHeads(a, doc.tokens),
        elements: (m?.texts ?? []).filter((t) => t.text.trim()).slice(0, 16).map((t) => ({ id: t.id, label: t.text.slice(0, 80) })),
        others: doc.artboards.filter((x) => x.id !== a.id).slice(-8).map((x) => ({ id: x.id, label: x.name })),
        decided: [...(pins?.faces?.length ? [`faces kept: ${pins.faces.join(', ')}`] : []), ...(pins?.colours?.length ? [`colours kept: ${pins.colours.join(', ')}`] : []), ...(pins?.require?.length ? [`colours approved: ${pins.require.join(', ')}`] : []), ...st.memory.decisions.slice(-8), ...st.memory.rejected.slice(-6).map((x) => `turned down: ${x}`), ...(a.locks ?? []).map((l) => `locked: [${l.id}] ${l.what}`)],
        said: st.turns.filter((t) => t.role === 'person').slice(-6).map((t) => t.text.slice(0, 300)),
        recentFaces: loadSeen().faces.slice(0, 12),
      };
      const r = await post<{ explored?: Explored }>('/api/ux-v0/design/explore', { context, picture, projectId: project.id, ...(company ? { companyId: company.id } : {}) }, { operationId: operationId('question'), timeoutMs });
      return r.ok && r.data?.explored ? r.data.explored : null;
    } catch {
      return null;
    }
  };
  /** An answer to the creative director's question, carried out through the art direction it stands for. */
  const answerExplore = async (x: ExploreAnswer) => {
    const ex = explore;
    if (!ex) return;
    const a = cur.current.design!.doc.artboards.find((y) => y.id === ex.artboard);
    const m = x.module;
    let direction = '';
    if (m.kind === 'slider' && x.value !== undefined) direction = [x.value <= 60 ? m.directions?.[0] : '', x.value >= 40 ? m.directions?.[1] : ''].filter(Boolean).join(x.value > 40 && x.value < 60 ? ' Balance this against: ' : ' ') + ` (set ${x.value}% of the way from “${m.slider?.low}” to “${m.slider?.high}”)`;
    else direction = directionOf(m, x.picks, x.words ?? '');
    if (m.aid?.kind === 'type') {
      const t = m.aid.options[x.picks[0]];
      if (t) direction += ` Set it in exactly these faces: ${t.display}${t.weight ? ` at ${t.weight}` : ''}${t.body !== t.display ? `, with ${t.body} for text` : ''}${t.caption ? `, ${t.caption} for captions` : ''}.`;
    }
    if (x.colours?.length) {
      // colours approved here are the person's exact decision: each must appear from now on (pins.ts require)
      update((s) => ({ ...s, memory: { ...s.memory, pins: { ...(s.memory.pins ?? {}), require: [...new Set([...(s.memory.pins?.require ?? []), ...x.colours!.map((c) => c.hex)])].slice(0, 8) } } }));
      direction += ` Use these approved colours, exactly: ${x.colours.map((c) => c.hex).join(', ')}.`;
    }
    if (x.refs?.length && m.refs) direction += ` Carry over, from SocriaUX's library: ${x.refs.map((r) => `from “${m.refs![r.index].title}”, its ${r.aspects.join(' and ')}`).join('; ')} — the quality only, never its composition, imagery or marks.`;
    if (x.keep?.length && a) for (const id of x.keep) lockElement(a.id, id, (m.details ?? []).find((d) => d.id === id)?.label ?? 'kept');
    if (!direction.trim()) {
      const tr = a ? await exploreCall('translate', a, x.said, { question: m.question, options: m.options, picked: [x.said] }) : null;
      direction = tr?.direction ?? '';
    }
    setExplore(null);
    if (a) setSel({ artboard: a.id, element: null });
    void ask(`${m.question} — ${x.said}`, { direction: direction.trim() || undefined, noTriage: true, selection: !!a });
  };
  const answerExploreWords = async (m: BriefModule, words: string) => {
    const ex = explore;
    if (!ex) return;
    const a = cur.current.design!.doc.artboards.find((y) => y.id === ex.artboard);
    setThinkingExplore(true);
    const tr = a ? await exploreCall('translate', a, words, { question: m.question, options: m.options, picked: [] }) : null;
    setThinkingExplore(false);
    setExplore(null);
    void ask(words, { direction: tr?.direction, noTriage: true });
  };
  const checkCloseness = async (ids: string[], doc: DesignDoc = cur.current.design!.doc, precedents: { id: string; title: string; institution: string; dhash?: string }[] = []) => {
    const notes = (cur.current.design!.memory.references ?? []).filter((n) => n.measured);
    // the library's precedents shown to the designer for this request are held to the same test as the person's own
    // references: a design is never to come out close to one (lib/ux-v0/knowledge, scripts/knowledge/ingest.mjs dHash)
    const prec = precedents.filter((p) => p.dhash);
    if ((!notes.length && !prec.length) || !ids.length) return;
    const map = await assetsNow();
    const found: { artboard: string; name: string; ref: string; refName: string }[] = [];
    for (const id of ids.slice(0, 8)) {
      const a = doc.artboards.find((x) => x.id === id);
      if (!a) continue;
      // the artboard as drawn, words and all, small: its structure is what is compared
      const pic = await artboardPicture(a, doc.tokens, map, { type: 'image/png', maxSide: 360 }).catch(() => null);
      const px = pic ? await blobPixels(pic.blob) : null;
      if (!px) continue;
      const h = dHash(px.data, px.width, px.height);
      for (const n of notes) if (tooClose(h, n.measured!.hash)) found.push({ artboard: a.id, name: a.name, ref: n.asset, refName: allAssets().find((x) => x.id === n.asset)?.name ?? 'a reference' });
      for (const p of prec) if (tooClose(h, p.dhash!)) tell(`“${a.name}” came out very close in structure to “${p.title}” (${p.institution}), a precedent the designer was shown for what it teaches. Ask for it to be made its own — the lesson kept, the composition new.`);
    }
    setRefClose(found);
    if (found.length) tell(`“${found[0].name}” is very close in structure to the reference “${found[0].refName}”. See Tools → References to have it made its own.`);
  };
  const ask = useCallback(
    async (words: string, o: { selection?: boolean; picture?: boolean; target?: { artboard: string; element: string | null }; finding?: string; kindOf?: 'remix' | 'batch' | 'branch'; formats?: number; material?: string[]; direction?: string; noTriage?: boolean } = {}) => {
      if (abort.current) return;
      const st = cur.current.design!;
      // words that are a feeling rather than an instruction ("too boxy", "make it less basic") are read first by the
      // creative director, who either asks one grounded question beside the work or writes the direction at once
      // (lib/ux-v0/design/explore.ts); when it cannot answer quickly, the words go to the designer as they are
      if (!o.direction && !o.noTriage && !o.target && !o.kindOf && st.doc.artboards.length && isVague(words) && exploreWanted()) {
        const on = artboardOf(st.doc, sel.artboard) ?? st.doc.artboards[st.doc.artboards.length - 1];
        setThinkingExplore(true);
        const tri = await exploreCall('triage', on, words, undefined, 9000);
        setThinkingExplore(false);
        if (tri?.act === 'ask' && tri.modules.length) {
          setExplore({ artboard: on.id, explored: tri, said: words });
          setDraft('');
          return;
        }
        if (tri?.act === 'direct' && tri.direction) o = { ...o, direction: tri.direction };
      }
      // what they say about taste, in their own words, is remembered (memory.ts tasteSaid: likes, refusals, "too …")
      for (const t of tasteSaid(words)) remember(/\b(hate|dislike|can'?t stand|don'?t like|do not like|never|no more|stop using|avoid|not a fan|too)\b/i.test(t) ? 'avoided' : 'said', t, cur.current.name, { words: 'person' });
      // asked for a judgement of the work, not a change to it: a review
      if (!o.target && st.doc.artboards.length && wantsReview(words)) return review(words);
      setError(null);
      setDraft('');
      const a = artboardOf(st.doc, o.target?.artboard ?? sel.artboard);
      const element = o.target ? o.target.element : sel.element;
      const useSel = o.selection !== false && !!a;
      const selection = useSel ? { artboard: a!.id, element, label: element ? (pick && pick.id === element && !o.target ? labelOf({ id: pick.id, tag: pick.tag, text: pick.text, classes: pick.classes, style: '' }) : labelOf(elementFacts(a!.html, element, parseHtml))) : `artboard “${a!.name}”` } : null;
      const last = st.turns[st.turns.length - 1];
      const answering = last?.role === 'designer' && last.options?.length ? { text: last.text, options: last.options } : null;
      // a change of look travels with a picture of the artboard as it is
      const looky = /\b(feel|look|mood|atmospher|cinematic|premium|sophisticat|better|stronger|bolder|cleaner|minimal|vibe|style|theme|colou?r|warmer|cooler|darker|lighter|elegant|playful|modern|editorial)/i.test(words);
      const ctl = new AbortController();
      abort.current = ctl;
      setBusy({ phase: 'writing', say: '', started: Date.now() });
      // the person's words appear at once
      const pending = { id: newId('t'), role: 'person' as const, text: words, at: Date.now(), ...(selection ? { selection } : {}) };
      update((x) => ({ ...x, turns: [...x.turns, pending] }));
      const before = { ...st };
      const more = beyond(words);
      // what was asked for that the company does not have: said at once, and told to the designer so nothing stands in
      if (more.absent.length) tell(`Not in ${company?.name ?? 'the company'}’s library: ${more.absent.join('; ')}. The designer is told not to invent it.`);
      // the pictures the request is about are shown to the designer: those just attached, those the words name, and
      // — asked to work from a screenshot or a photograph — the ones of the library the words point at. Two at most.
      const pool = [...st.assets.map((x) => ({ id: x.id, name: x.name, note: x.note ?? '' })), ...more.library.filter((l) => !st.assets.some((x) => x.id === l.id)).map((l) => ({ id: l.id, name: l.name, note: l.note ?? '' }))];
      const lower = words.toLowerCase();
      const named = pool.filter((x) => x.name.replace(/\.[a-z0-9]+$/i, '').length >= 4 && lower.includes(x.name.replace(/\.[a-z0-9]+$/i, '').toLowerCase()));
      const pointed = wantsSeen(words) ? pool.filter((x) => /screenshot|photograph|illustration/i.test(x.note) && !/\blogo\b|\bmark\b/i.test(x.note.split(';')[0])) : [];
      // references are looked at for work on the whole (not for a change to one element)
      const refs = !o.target && !(useSel && element) ? (st.memory.references ?? []).filter((n) => n.likes.length || n.words.trim()).map((n) => n.asset) : [];
      const wanted = [...new Set([...fresh.current.slice().reverse(), ...named.map((x) => x.id), ...pointed.map((x) => x.id), ...refs])].filter((id) => pool.some((x) => x.id === id)).slice(0, 2);
      const shownNow: { id: string; name: string; src: string }[] = [];
      if (wanted.length) {
        const data = await assetsNow();
        for (const id of wanted) {
          const src = data.get(id);
          const pic = src ? await shownPicture(src) : null;
          if (pic) shownNow.push({ id, name: pool.find((x) => x.id === id)!.name, src: pic });
        }
        if (shownNow.length) tell(`Shown to the designer: ${shownNow.map((x) => x.name).join(' and ')}.`);
      }
      const material = [...(o.material ?? []), ...givenRef.current.map((g) => g.material)].slice(0, 6);
      // an answer turned into art direction travels with the words; the conversation shows the person's own words
      const designerWords = o.direction ? `${words}\n\nArt direction from SocriaUX's creative director, read from what the person chose or said (carry it out; it keeps every locked element and every kept face and colour): ${o.direction}` : words;
      const out = await runRequest(before, { words: designerWords, ...(o.direction ? { say: words } : {}), selection, answering, system: brand ? { name: brand.name, rules: brand.rules } : null, withPicture: !!selection && (o.picture ?? looky), company: more.company, library: more.library, engine, ...(o.kindOf ? { kindOf: o.kindOf, ...(o.formats ? { formats: o.formats } : {}) } : {}), taste: memoryLines(memRef.current, { company: company?.id ?? null, untaughtOnly: true }), companyId: company?.id ?? null, references: referenceLinesNow(), ...(material.length ? { material } : {}), ...(shownNow.length ? { shown: shownNow } : {}), seen: loadSeen() }, transport, bench, {
        parse: parseHtml,
        signal: ctl.signal,
        onDraft: (doc, ans) => {
          setDraftDoc(doc);
          setBusy((b) => (b ? { ...b, say: ans.say } : b));
          const open = new Set<string>();
          for (const blk of ans.blocks) if (blk.kind === 'artboard' && blk.open) doc.artboards.forEach((x) => !st.doc.artboards.some((y) => y.id === x.id && y.html === x.html) && open.add(x.id));
          setWriting(open);
        },
        onPhase: (ph) => setBusy((b) => (b ? { ...b, phase: ph } : b)),
      });
      abort.current = null;
      setBusy(null);
      setDraftDoc(null);
      setWriting(new Set());
      if (out.kind === 'failed') {
        // the words go back in the composer; the turn shown at once is taken back
        update((x) => ({ ...x, turns: x.turns.filter((t) => t.id !== pending.id) }));
        setDraft(words);
        setError(out.cancelled ? 'Stopped. Nothing changed.' : out.signIn ? 'Sign in to design with SocriaUX. Your work stays in this browser either way.' : out.error);
        return;
      }
      // (the pictures attached for this request have been shown: the next request is not about them unless it says so)
      fresh.current = [];
      // (and what was handed to the designer has been given)
      if (givenRef.current.length) setGiven([]);
      // the outcome's turns already hold the person's words: replace the one shown at once
      update((x) => {
        const kept = x.turns.filter((t) => t.id !== pending.id);
        const added = out.state.turns.slice(before.turns.length);
        return { ...out.state, assets: x.assets, comments: x.comments, turns: [...kept, ...added] };
      });
      if (out.kind === 'done' && out.applied.made.length) {
        setSel({ artboard: out.applied.made[0], element: null });
        setPick(null);
      }
      // what this design was really set in, and what the library offered for it, are remembered so the next one can
      // vary from them (seen.ts); a face named here is one the artboards made ask for first (frame.ts faceHeads)
      if (out.kind === 'done' && (out.applied.made.length || out.told)) {
        const madeBoards = out.state.doc.artboards.filter((x) => out.applied.made.includes(x.id) || out.applied.touched.includes(x.id));
        const usedFaces = [...new Set(madeBoards.flatMap((x) => faceHeads(x, out.state.doc.tokens)))];
        saveSeen(addSeen(loadSeen(), { faces: usedFaces, precedents: out.told?.precedents.map((p) => p.id), heuristics: out.told?.heuristics, ...(out.applied.made.length ? { idea: out.turn.text } : {}) }));
      }
      // (with the document this request made: it is not rendered into the workspace's state yet)
      if (out.kind === 'done') void checkCloseness([...new Set([...out.applied.made, ...out.applied.touched])], out.state.doc, out.told?.precedents ?? []);
      // something new was made: the creative director looks at it and may ask what would help decide (never blocking)
      if (out.kind === 'done' && out.applied.made.length && !o.kindOf && exploreWanted()) {
        const made = out.state.doc.artboards.find((x) => x.id === out.applied.made[0]);
        if (made) void exploreCall('explore', made, words, undefined, 45_000, out.state.doc).then((ex) => ex && ex.act !== 'none' && (ex.modules.length || ex.direction) && setExplore({ artboard: made.id, explored: ex }));
      }
      // a finding is applied when something was really changed for it
      if (o.finding && out.kind === 'done' && (out.applied.touched.length || out.applied.tokensChanged)) update((x) => markFinding(x, o.finding!, 'applied'));
      return out;
    },
    [assetsNow, bench, beyond, brand, company, pick, review, sel.artboard, sel.element, tell, transport, update]
  );

  // the first design is asked for the moment a project begun in conversation opens
  const started = useRef(false);
  useEffect(() => {
    if (started.current || !signedIn || !brandReady || !companyReady) return;
    const st = cur.current.design!;
    if (st.doc.artboards.length || st.turns.length) return;
    started.current = true;
    if (startIntent?.trim()) void ask(startIntent.trim(), { selection: false });
    else if (st.memory.brief) void ask(firstRequest(st.kind), { selection: false });
  }, [ask, signedIn, startIntent, brandReady, companyReady]);

  // words changed on one artboard that other artboards also carry: offered, never done for the person
  const [follow, setFollow] = useState<{ from: string; to: string; deps: Dependent[] } | null>(null);

  // ── by hand ──
  const lastHand = useRef<{ key: string; at: number } | null>(null);
  const hand = useCallback(
    (artboard: string, e: HandEdit) => {
      const st = cur.current.design!;
      const a = artboardOf(st.doc, artboard);
      if (!a) return;
      // what the person protected is not changed by hand either: said, and the frame drawn again as it was
      const refuse = (why: string) => {
        tell(why);
        control.current?.(artboard, { sx: 'redraw' });
      };
      if (a.locked) return refuse(a.state === 'approved' ? `“${a.name}” is approved and locked. Reopen it to change it.` : `“${a.name}” is locked. Unlock it to change it.`);
      const html = applyHandEdit(a.html, e, parseHtml);
      if (html == null || html === a.html) return;
      if (a.locks?.length) {
        const c = checkLocks(a, html, st.doc.tokens, st.doc.tokens, parseHtml);
        if (!c.ok) return refuse(`${c.broken[0][0].toUpperCase()}${c.broken[0].slice(1)} is protected. Unlock it to change it.`);
      }
      const doc = { ...st.doc, artboards: st.doc.artboards.map((x) => (x.id === artboard ? { ...x, html } : x)) };
      if (e.op === 'text') {
        // the same words elsewhere (a campaign's line across its formats): found and offered
        const was = (elementFacts(a.html, e.id, parseHtml)?.text ?? '').trim();
        const deps = was && was !== e.text.trim() && was.length < 200 ? carrying(st.doc, was, artboard, parseHtml) : [];
        setFollow(deps.length ? { from: was, to: e.text.trim(), deps } : null);
      }
      const key = `${artboard}:${e.id}:${e.op}${e.op === 'style' ? `:${Object.keys(e.props).join(',')}` : ''}`;
      const recent = lastHand.current && lastHand.current.key === key && Date.now() - lastHand.current.at < 1500 && st.versions[st.at]?.by === 'person';
      update((x) => (recent ? amend(x, doc) : commit(x, doc, `Edited on the canvas${pick && pick.id === e.id ? `: ${labelOf({ id: pick.id, tag: pick.tag, text: pick.text, classes: pick.classes, style: '' })}` : ''}`, 'person')));
      lastHand.current = { key, at: Date.now() };
      if (e.op === 'remove') {
        setSel({ artboard, element: null });
        setPick(null);
      }
    },
    [pick, tell, update]
  );

  /** A key that acts on the selected element (delete, duplicate, nudge), wherever the keyboard's focus is. */
  const keyOnSelection = useCallback(
    (key: string, shift: boolean, mod: boolean): boolean => {
      const el = sel.element;
      if (!sel.artboard || !el) return false;
      if (mod && /^d$/i.test(key)) hand(sel.artboard, { op: 'duplicate', id: el });
      else if (key === 'Delete' || key === 'Backspace') hand(sel.artboard, { op: 'remove', id: el });
      else if (key.startsWith('Arrow')) {
        const d = shift ? 10 : 1;
        hand(sel.artboard, { op: 'move', id: el, dx: key === 'ArrowLeft' ? -d : key === 'ArrowRight' ? d : 0, dy: key === 'ArrowUp' ? -d : key === 'ArrowDown' ? d : 0 });
      } else return false;
      return true;
    },
    [hand, sel.artboard, sel.element]
  );

  // undo: the version this one was made from; redo: the newest made from this one (a branch is never lost)
  const undo = useCallback(() => update((x) => (canUndo(x) ? moveTo(x, undoTarget(x)) : x)), [update]);
  const redo = useCallback(() => update((x) => (canRedo(x) ? moveTo(x, redoTarget(x)) : x)), [update]);

  const onFrame = useCallback(
    (e: FrameEvent) => {
      if (abort.current) return;
      if (e.type === 'select') {
        setSel({ artboard: e.artboard, element: e.pick?.id ?? null });
        setPick(e.pick);
      } else if (e.type === 'move') hand(e.artboard, { op: 'move', id: e.id, dx: e.dx, dy: e.dy });
      else if (e.type === 'text') hand(e.artboard, { op: 'text', id: e.id, text: e.text });
      else if (e.type === 'key') {
        if (e.mod && /^z$/i.test(e.key)) (e.shift ? redo : undo)();
        else if (e.mod && /^y$/i.test(e.key)) redo();
        else if (e.key === 'Escape') {
          setSel({ artboard: e.artboard, element: null });
          setPick(null);
        } else if (sel.artboard === e.artboard) keyOnSelection(e.key, e.shift, e.mod);
      }
    },
    [hand, keyOnSelection, redo, sel.artboard, undo]
  );

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && /^z$/i.test(e.key)) {
        e.preventDefault();
        (e.shiftKey ? redo : undo)();
      } else if (mod && /^y$/i.test(e.key)) {
        e.preventDefault();
        redo();
      } else if (e.key === 'Escape') {
        setSel((x) => ({ ...x, element: null }));
        setPick(null);
      } else if (!abort.current && !document.querySelector('.dx-modal, .dx-present') && keyOnSelection(e.key, e.shiftKey, mod)) e.preventDefault();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [keyOnSelection, redo, undo]);

  // ── artboards ──
  const setArtboards = (fn: (a: DesignArtboard[]) => DesignArtboard[], said: string) => update((x) => commit(x, { ...x.doc, artboards: fn(x.doc.artboards) }, said, 'person'));
  const [branchView, setBranchView] = useState<string | null>(null);
  const adopt = (id: string) => {
    const b = artboardOf(s.doc, id);
    const r = adoptBranch(s.doc, id);
    if (!r.ok) return tell(r.error);
    setArtboards(() => r.doc.artboards, `Adopted the branch “${b?.name ?? ''}” into “${r.origin.name}”`);
    setSel({ artboard: r.origin.id, element: null });
    setBranchView(null);
    tell(`“${r.origin.name}” now has the branch’s design. Its own design is kept in the history: Undo, or History, brings it back.`);
  };
  const discard = (id: string) => {
    const b = artboardOf(s.doc, id);
    if (!b?.branch) return;
    setArtboards(() => discardBranch(s.doc, id).artboards, `Discarded the branch “${b.name}”`);
    setSel({ artboard: b.branch.of, element: null });
    setBranchView(null);
  };
  const menu = (id: string, action: ArtboardAction) => {
    const a = artboardOf(s.doc, id);
    if (!a) return;
    if (action === 'branch') {
      const r = branchArtboard(s.doc, id);
      if (!r) return;
      setArtboards(() => r.doc.artboards, `Branched “${a.name}”`);
      setSel({ artboard: r.branch.id, element: null });
      tell(`“${r.branch.name}” is a branch: change it freely — “${a.name}” stays as it is until you adopt the branch.`);
      return;
    }
    if (action === 'adopt') return adopt(id);
    if (action === 'discard') return discard(id);
    if (action === 'compare-branch') return setBranchView(id);
    if (action === 'duplicate') {
      const at = placeNew(s.doc, a.width, a.height, a);
      // a copy is a new piece of work: it starts unprotected and unapproved
      const { state: _s, locked: _l, locks: _k, ...plain } = a;
      void _s, _l, _k;
      const copy = { ...plain, id: newId('ab'), name: `${a.name} copy`.slice(0, 80), x: at.x, y: at.y };
      setArtboards((list) => [...list, copy], `Duplicated “${a.name}”`);
      setSel({ artboard: copy.id, element: null });
    } else if (action === 'delete') {
      if (a.locked) return tell(`“${a.name}” is ${a.state === 'approved' ? 'approved and ' : ''}locked. ${a.state === 'approved' ? 'Reopen' : 'Unlock'} it first.`);
      setArtboards((list) => list.filter((x) => x.id !== id), `Deleted “${a.name}”`);
      setSel({ artboard: null, element: null });
      setPick(null);
    } else if (action === 'variations') {
      setSel({ artboard: id, element: null });
      void ask(`Make three distinctly different directions for “${a.name}” as new artboards beside it (one group): each a different idea and structure, not a recolour, with the same words.`, { selection: false });
    } else if (action === 'export') {
      setSel({ artboard: id, element: null });
      setPick(null);
    }
  };

  const [formatsFor, setFormatsFor] = useState<string | null>(null);
  const [chosenFormats, setChosenFormats] = useState<string[]>([]);
  const quick = (kind: 'variations' | 'formats' | 'better' | 'review') => {
    if (kind === 'review') return void review();
    const a = artboardOf(s.doc, sel.artboard) ?? s.doc.artboards[s.doc.artboards.length - 1];
    if (!a) return;
    if (kind === 'variations') return menu(a.id, 'variations');
    if (kind === 'formats') {
      setChosenFormats([]);
      return setFormatsFor(a.id);
    }
    setSel({ artboard: a.id, element: null });
    void ask(`Push “${a.name}” further: look at it as a demanding art director would and make it stronger — sharper idea, bolder scale, more considered type — keeping its words and what already works.`, { selection: false, picture: true });
  };
  // the formats made at once, checked against their source: any that is only the source scaled is said (batch.ts)
  const [batchCheck, setBatchCheck] = useState<{ source: string; results: { id: string; name: string; scaled: boolean; text: string; ask: string }[] } | null>(null);
  const adapt = async () => {
    const a = artboardOf(s.doc, formatsFor);
    setFormatsFor(null);
    if (!a || !chosenFormats.length) return;
    const formats = [...chosenFormats];
    const before = new Set(s.doc.artboards.map((x) => x.id));
    const out = await ask(batchWords(a, formats), { selection: false, kindOf: 'batch', formats: formats.length });
    // (the document the request made: the workspace has not rendered it yet)
    const doc = out && 'state' in out && out.kind === 'done' ? out.state.doc : cur.current.design!.doc;
    const made = doc.artboards.filter((x) => !before.has(x.id) && formats.includes(x.format));
    if (!made.length) return;
    const map = await assetsNow();
    const src = await measureOffscreen(a, doc.tokens, map);
    if (!src) return;
    const results: { id: string; name: string; scaled: boolean; text: string; ask: string }[] = [];
    for (const m of made) {
      const d = await measureOffscreen(m, doc.tokens, map);
      if (!d) continue;
      const r = scaledCopy({ w: a.width, h: a.height, texts: src.texts }, { w: m.width, h: m.height, texts: d.texts });
      const said = scaledSaid(m.name, a.name, r);
      // (fewer than three of the same words: nothing to judge an arrangement by, and it is said so, not passed as composed)
      const text = r.scaled ? said.text : r.matched < 3 ? `“${m.name}” shares too few of the same words with “${a.name}” to compare their arrangements (${r.matched} found in both).` : `“${m.name}” is composed for its own shape (${r.matched - r.same} of the ${r.matched} words found in both sit elsewhere relative to each other).`;
      results.push({ id: m.id, name: m.name, scaled: r.scaled, text, ask: said.ask });
    }
    setBatchCheck({ source: a.id, results });
    const scaled = results.filter((x) => x.scaled);
    if (scaled.length) {
      tell(`${scaled.length === 1 ? `“${scaled[0].name}” is` : `${scaled.length} formats are`} only “${a.name}” scaled. See Tools → Formats at once to recompose ${scaled.length === 1 ? 'it' : 'them'}.`);
      setTool('batch');
    }
  };

  // ── pictures ──
  // pictures attached since the last request: the next one is about them, and the designer is shown them
  const fresh = useRef<string[]>([]);
  const attach = async (files: FileList) => {
    const added: DesignAsset[] = [];
    for (const f of Array.from(files).slice(0, 8)) {
      const r = await addUpload(f);
      if (!r.ok) {
        setError(r.error);
        continue;
      }
      added.push({ id: newId('img'), name: r.ref.title || f.name, src: `upload:${r.ref.providerId}`, width: r.ref.width, height: r.ref.height });
    }
    if (!added.length) return;
    fresh.current = [...fresh.current, ...added.map((a) => a.id)].slice(-4);
    update((x) => ({ ...x, assets: [...x.assets, ...added].slice(-60) }));
    setDraft((d) => `${d}${d ? ' ' : ''}(Added ${added.length === 1 ? `a picture: ${added[0].name}` : `${added.length} pictures`}.) `);
  };

  // ── export ──
  const [exporting, setExporting] = useState('');
  const [exportMenu, setExportMenu] = useState(false);
  // the tools beside the canvas, one at a time in the drawer (components/ux-v0/design/Tools.tsx)
  const [tool, setTool] = useState<Tool | null>(null);
  const [toolsMenu, setToolsMenu] = useState(false);
  // import, export and hand off: one panel in the drawer (Exchange.tsx); files dropped anywhere on the workspace go to it
  const [exTab, setExTab] = useState<ExchangeTab>('import');
  const [dropped, setDropped] = useState<{ files: File[]; at: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const openExchange = (t: ExchangeTab) => {
    setExTab(t);
    setTool('exchange');
    setExportMenu(false);
  };
  const hasFiles = (e: { dataTransfer: DataTransfer | null }) => Array.from(e.dataTransfer?.types ?? []).includes('Files');
  // preflight: every artboard measured as drawn, sorted for the person (lib/ux-v0/design/preflight.ts)
  const [pf, setPf] = useState<{ items: PreflightItem[] | null; running: string | null; at: number | null }>({ items: null, running: null, at: null });
  const runPreflight = async () => {
    const doc = s.doc;
    const map = await assetsNow();
    const held = new Set(map.keys());
    const items: PreflightItem[] = [];
    for (let i = 0; i < doc.artboards.length; i++) {
      const a = doc.artboards[i];
      setPf((p) => ({ ...p, running: `Checking ${i + 1} of ${doc.artboards.length}…` }));
      const m = await measureArtboard(a, doc, map, brandCtx.current);
      items.push(...preflightArtboard({ a, measured: m.measured ? m : null, unserved: unservedFaces(a, doc.tokens), held, parse: parseHtml }));
    }
    setPf({ items, running: null, at: Date.now() });
  };
  const doExport = async (kind: 'png' | 'jpeg' | 'pdf' | 'svg' | 'html' | 'zip' | 'walk' | 'print' | 'video' | 'frames' | 'css', ids?: string[]) => {
    const st = cur.current.design!;
    const boards = (ids ?? (sel.artboard ? [sel.artboard] : st.doc.artboards.map((a) => a.id))).map((id) => artboardOf(st.doc, id)).filter((a): a is DesignArtboard => !!a);
    if (!boards.length) return;
    setExportMenu(false);
    setExporting(`Exporting ${kind === 'walk' ? 'HTML' : kind.toUpperCase()}…`);
    try {
      const map = await assetData(allAssets());
      if (kind === 'css') {
        if (!st.doc.tokens.trim()) {
          setExporting('');
          return tell('This design has no shared styles to export: its colours and type are written on each artboard.');
        }
        download(new Blob([`/* ${project.name} — shared styles (the custom properties every artboard uses) */\n${st.doc.tokens}\n`], { type: 'text/css' }), `${fileName(project.name)}-tokens.css`);
      } else if (kind === 'zip') {
        const r = await artboardsZip(boards, st.doc.tokens, map, { onProgress: (d, of) => setExporting(`Drawing ${d} of ${of}…`) });
        download(r.blob, `${fileName(project.name)}.zip`);
        tell(`${r.names.length} PNG files in one ZIP, numbered in order.${r.fontsSubstituted ? ' A typeface could not be fetched and was drawn in a fallback.' : ''}`);
      } else if (kind === 'walk') {
        const proto = boards.some((a) => /\sdata-go="/.test(a.html));
        download(new Blob([walkthroughHtml(boards, st.doc.tokens, map, { title: project.name, prototype: proto })], { type: 'text/html' }), `${fileName(project.name)}${proto ? '-prototype' : ''}.html`);
        tell(proto ? 'One HTML file: a click-through of the designed screens (live text). It shows the design; it is not a working product.' : 'One HTML file that walks through every artboard with the arrow keys: live text, its typefaces linked.');
      } else if (kind === 'print') {
        const r = await artboardsPrintPdf(boards, st.doc.tokens, map, project.name);
        download(r.blob, `${fileName(project.name)}-print.pdf`);
        const p0 = r.pages[0];
        tell(`Print PDF: ${r.pages.length} sheet${r.pages.length === 1 ? '' : 's'} with ${p0.bleedMm} mm bleed and crop marks, pictures at ${p0.ppi} pixels to the inch. Its colour is RGB — it is not a CMYK file and claims no print standard: a printer converts it, or tells you what they need.`);
      } else if (kind === 'video' || kind === 'frames') {
        const a = boards[0];
        const ctl = new AbortController();
        const m = await motionFrames(a, st.doc.tokens, map, { signal: ctl.signal, lossless: kind === 'frames', onProgress: (d, of) => setExporting(`Drawing frame ${d} of ${of}…`) });
        if (kind === 'frames') {
          download(await motionZip(m, a.name), `${fileName(a.name)}-frames.zip`);
          tell(`${m.frames.length} PNG frames at ${m.fps} a second (${m.seconds} s), ${m.w} × ${m.h} px, in one ZIP.`);
        } else {
          setExporting(`Recording ${m.seconds} s…`);
          const v = await motionVideo(m);
          download(v.blob, `${fileName(a.name)}.${v.ext}`);
          tell(`${v.ext === 'mp4' ? 'MP4 (H.264)' : 'WebM'} video: ${m.seconds} s at ${m.fps} frames a second, ${m.w} × ${m.h} px, no sound.${v.ext === 'webm' ? ' This browser records WebM; some editors and phones want MP4 — convert it, or export the frames.' : ''}`);
        }
      } else if (kind === 'pdf') {
        const r = await artboardsPdf(boards, st.doc.tokens, map, project.name);
        download(r.blob, `${fileName(project.name)}.pdf`);
      } else
        for (const a of boards) {
          if (kind === 'png' || kind === 'jpeg') {
            const r = await artboardPicture(a, st.doc.tokens, map, { type: kind === 'png' ? 'image/png' : 'image/jpeg', scale: a.medium === 'print' ? 1 : 2 });
            download(r.blob, `${fileName(a.name)}.${kind === 'png' ? 'png' : 'jpg'}`);
          } else if (kind === 'svg') {
            const fonts = await embeddedFonts(facesFor(a, st.doc.tokens).faces);
            download(new Blob([artboardSvg(a, st.doc.tokens, { fontCss: fonts.css, assets: map, background: '#ffffff' })], { type: 'image/svg+xml' }), `${fileName(a.name)}.svg`);
          } else download(new Blob([artboardHtml(a, st.doc.tokens, map)], { type: 'text/html' }), `${fileName(a.name)}.html`);
        }
      setExporting('');
    } catch (e) {
      setExporting('');
      setError(e instanceof Error ? e.message : 'The export could not be made.');
    }
  };

  // ── the person's authority: states, locks, what to keep, findings ──
  const setState = (id: string, state: ArtboardState) => update((x) => annotate(x, withState(x.doc, id, state), 'Changed its status'));
  const approve = (id: string) => {
    update((x) => approveArtboard(x, id));
    const a = artboardOf(s.doc, id);
    if (a) {
      tell(`“${a.name}” is approved and locked. This version is kept in the history for good.`);
      // remembered as what was approved FOR this work: its faces, its colours, the idea the designer said it had
      const lastSay = [...s.turns].reverse().find((t) => t.role === 'designer' && (t.touched ?? []).includes(a.id))?.text ?? '';
      const colours = [...new Set([...(a.html.match(/#[0-9a-fA-F]{6}\b/g) ?? []), ...paletteFrom(s.doc.tokens).map((c) => c.value)])].slice(0, 5);
      const faces = facesFor(a, s.doc.tokens).faces.slice(0, 3);
      remember('approved', approvedSaid({ artboard: a.name, project: project.name, faces, colours, idea: lastSay.split(/(?<=[.!?])\s/)[0] ?? '', brief: (s.memory.brief ?? '').replace(/^In their words[^“]*“/, '').slice(0, 120) }), project.name, { words: 'product', faces });
    }
  };
  const lockArtboard = (id: string, locked: boolean) => update((x) => annotate(x, withArtboardLock(x.doc, id, locked), locked ? 'Locked an artboard' : 'Unlocked an artboard'));
  const lockElement = (id: string, element: string, what: string | null) => update((x) => annotate(x, withElementLock(x.doc, id, element, what), what === null ? 'Unlocked an element' : 'Locked an element'));
  const keep = (what: 'faces' | 'colours') => {
    const a = artboardOf(s.doc, sel.artboard);
    if (!a) return;
    const pins = pinsFrom(a, s.doc.tokens, what);
    const got = what === 'faces' ? pins.faces ?? [] : pins.colours ?? [];
    if (!got.length) return tell(what === 'faces' ? 'No typeface is named on this artboard to keep.' : 'No colour is written on this artboard to keep.');
    update((x) => ({ ...x, memory: { ...x.memory, pins: mergePins(x.memory.pins, pins) } }));
    tell(what === 'faces' ? `Keeping ${got.join(', ')}: everything made from now on is held to ${got.length === 1 ? 'it' : 'them'}.` : `Keeping these ${got.length} colours, their tints and shades.`);
  };
  const release = (what: 'faces' | 'colours') =>
    update((x) => {
      const { [what]: _gone, ...rest } = x.memory.pins ?? {};
      void _gone;
      const { pins: _p, ...memory } = x.memory;
      void _p;
      return { ...x, memory: Object.keys(rest).length ? { ...memory, pins: rest } : memory };
    });
  const showElement = (artboard: string, element: string | null) => {
    setSel({ artboard, element });
    setPick(null);
    if (element) control.current?.(artboard, { sx: 'select', id: element, report: true });
  };
  const onFinding = (f: DesignFinding, action: 'apply' | 'dismiss' | 'show' | 'reopen') => {
    if (action === 'show') return showElement(f.artboard, f.element);
    if (action === 'dismiss') return update((x) => markFinding(x, f.id, 'dismissed'));
    if (action === 'reopen') return update((x) => markFinding(x, f.id, 'open'));
    // applied: asked of the designer about that element only — a targeted change, never a new design
    showElement(f.artboard, f.element);
    void ask(f.fix, { target: { artboard: f.artboard, element: f.element }, finding: f.id });
  };

  // what the selected artboard does against its brand, as it stands (shown in the inspector; nothing is changed)
  const [brandNow, setBrandNow] = useState<BrandFact[]>([]);
  const selHtml = artboardOf(s.doc, sel.artboard)?.html ?? '';
  useEffect(() => {
    const a = artboardOf(cur.current.design!.doc, sel.artboard);
    const ctx = brandCtx.current;
    if (!a || !ctx || (!ctx.basis && !ctx.protectedIds.size)) return setBrandNow([]);
    let live = true;
    const t = setTimeout(() => void assetsNow().then((map) => brandOf(a, cur.current.design!.doc.tokens, map, ctx)).then((f) => live && setBrandNow(f)), 350);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [sel.artboard, selHtml, s.doc.tokens, brand, company, s.memory.allowed, assetsNow]);
  const allow = (what: 'faces' | 'colours', value: string, on: boolean) =>
    update((x) => {
      const had = x.memory.allowed?.[what] ?? [];
      const next = on ? [...had.filter((v) => v.toLowerCase() !== value.toLowerCase()), value].slice(-12) : had.filter((v) => v.toLowerCase() !== value.toLowerCase());
      const allowed = { ...(x.memory.allowed ?? {}), [what]: next };
      if (!allowed.faces?.length) delete allowed.faces;
      if (!allowed.colours?.length) delete allowed.colours;
      const { allowed: _a, ...memory } = x.memory;
      void _a;
      return { ...x, memory: Object.keys(allowed).length ? { ...memory, allowed } : memory };
    });

  // ── typefaces: what really draws each, and the same artboard tried in others (by code, no model) ──
  const facesNow = useMemo(() => {
    const a = artboardOf(s.doc, sel.artboard);
    return a ? faceStatus(faceHeads(a, s.doc.tokens)) : [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel.artboard, selHtml, s.doc.tokens, fontsKey]);
  const [typeFor, setTypeFor] = useState<{ artboard: string; from: string } | null>(null);
  const [typePick, setTypePick] = useState<string[]>([]);
  const [typeFind, setTypeFind] = useState('');
  const compareType = () => {
    const t = typeFor;
    setTypeFor(null);
    const a = t ? artboardOf(s.doc, t.artboard) : null;
    if (!a || !t || !typePick.length) return;
    const group = `type-${newId('g').slice(-6)}`;
    let at = placeNew(s.doc, a.width, a.height, a);
    const made: DesignArtboard[] = typePick.map((face) => {
      const { state: _s, locked: _l, locks: _k, ...plain } = a;
      void _s, _l, _k;
      const copy = { ...plain, id: newId('ab'), name: `${a.name} — ${face}`.slice(0, 80), group, html: swapFace(a, s.doc.tokens, t.from, face), x: at.x, y: at.y };
      at = { x: at.x + a.width + 120, y: at.y };
      return copy;
    });
    setArtboards((list) => [...list, ...made], `Set “${a.name}” in ${typePick.join(', ')} in place of ${t.from}`);
    setSel({ artboard: made[0].id, element: null });
    setPick(null);
    tell(`${made.length} cop${made.length === 1 ? 'y' : 'ies'} beside it, each with ${t.from} replaced and nothing else changed. No model was asked.`);
  };

  // ── comments ──
  const comment = (text: string) => {
    if (!sel.artboard) return;
    update((x) => ({ ...x, comments: [...x.comments, { id: newId('c'), artboard: sel.artboard!, element: sel.element, text: text.slice(0, 2000), at: Date.now(), resolved: false }] }));
  };
  const notes = s.comments.filter((c) => !c.resolved);
  const notesBy = useMemo(() => notes.reduce<Record<string, number>>((m, c) => ((m[c.artboard] = (m[c.artboard] ?? 0) + 1), m), {}), [notes]);

  // ── versions, presenting ──
  // pictures the design places that this browser does not hold (a library kept on another device): said, not hidden
  const absentPictures = useMemo(() => {
    const out = new Set<string>();
    for (const a of s.doc.artboards) for (const m of a.html.matchAll(/asset:([A-Za-z0-9_-]{1,40})/g)) if (!assets.has(m[1])) out.add(m[1]);
    return out.size;
  }, [s.doc.artboards, assets]);
  const [history, setHistory] = useState(false);
  const [guides, setGuides] = useState(false);
  const [comparing, setComparing] = useState<number | null>(null);
  const [presenting, setPresenting] = useState<number | null>(null);
  const shown = draftDoc ?? s.doc;
  const selArtboard = artboardOf(shown, sel.artboard);

  // ── the collection: what the person keeps across projects, used when they choose (collections.ts) ──
  const selPick = pick && sel.element && pick.id === sel.element ? pick : null;
  const selType = selPick?.textual ? typeFrom(selPick.style) : null;
  const paletteNow = (): { name: string; value: string }[] => {
    const shared = paletteFrom(s.doc.tokens);
    if (shared.length) return shared;
    const a = artboardOf(s.doc, sel.artboard);
    if (!a) return [];
    const named = paletteFrom(a.html);
    if (named.length) return named;
    // no named colours: the colours the artboard writes, the most used first
    const n = new Map<string, number>();
    for (const m of a.html.matchAll(/#[0-9a-fA-F]{6}\b/g)) n.set(m[0].toLowerCase(), (n.get(m[0].toLowerCase()) ?? 0) + 1);
    return [...n.entries()].sort((x, y) => y[1] - x[1]).slice(0, 8).map(([value]) => ({ name: '', value }));
  };
  const keepItem = (item: CollectionItem, said: string) => {
    setKept((k) => [item, ...k.filter((x) => x.id !== item.id)]);
    void putKept('collection', item).then((ok) => tell(ok ? said : 'This browser could not keep it: its storage is not available here (a private window keeps nothing).'));
  };
  const saveToCollection = (kind: CollectionKind) => {
    const a = artboardOf(s.doc, sel.artboard);
    const base = { id: newId('k'), kind, at: Date.now(), from: a ? `${a.name}, in ${project.name}` : project.name };
    if (kind === 'type') {
      if (!selType) return tell('Select some words on the canvas to keep their type treatment.');
      const name = typeSaid(selType).split(',')[0].slice(0, 80);
      return keepItem({ ...base, name, type: selType }, `Kept the type treatment “${name}” in your collection.`);
    }
    if (kind === 'palette') {
      const palette = paletteNow();
      if (!palette.length) return tell('No colours are written here to keep.');
      const name = `${project.name} colours`.slice(0, 80);
      return keepItem({ ...base, name, palette }, `Kept ${palette.length} colours as “${name}”.`);
    }
    if (!a) return tell('Select an artboard first.');
    if (kind === 'element') {
      if (!sel.element) return tell('Select an element on the canvas to keep it.');
      const sn = extractElement(a.html, sel.element, s.doc.tokens, parseHtml, selPick ? { w: selPick.box.w, h: selPick.box.h } : undefined);
      if (!sn) return tell('That element could not be lifted out of its artboard.');
      const name = (sn.text ? `“${sn.text.slice(0, 48)}”` : labelOf(elementFacts(a.html, sel.element, parseHtml))).slice(0, 80);
      return keepItem({ ...base, name, element: sn }, `Kept ${name} in your collection, with the rules and colours that make it look as it does.`);
    }
    keepItem({ ...base, name: a.name, composition: { html: a.html, tokens: s.doc.tokens, width: a.width, height: a.height, format: a.format, medium: a.medium, name: a.name } }, `Kept the composition of “${a.name}” in your collection.`);
  };
  const applyItem = (item: CollectionItem) => {
    const a = artboardOf(s.doc, sel.artboard);
    if (item.type) {
      if (!a || !sel.element) return tell('Select the words to set in this treatment.');
      hand(a.id, { op: 'style', id: sel.element, props: typeCss(item.type) });
      return;
    }
    if (item.palette) {
      update((x) => commit(x, { ...x.doc, tokens: paletteIntoTokens(x.doc.tokens, item) }, `Added the palette “${item.name}” to the shared styles`, 'person'));
      return tell(`“${item.name}” is in the shared styles now; nothing on the canvas changed. Give it to the designer to have it used.`);
    }
    if (item.element) {
      if (!a) return tell('Select the artboard to place it on.');
      if (a.locked) return tell(`“${a.name}” is locked. Unlock it to place anything on it.`);
      const w = item.element.w ?? 0;
      const h = item.element.h ?? 0;
      const scale = w > a.width * 0.9 ? (a.width * 0.9) / w : 1;
      const r = placeSnippet(a.html, item.element, { x: Math.max(0, (a.width - w * scale) / 2), y: Math.max(0, (a.height - h * scale) / 2) }, parseHtml, { scale });
      if (!r) return tell('It could not be placed on this artboard.');
      setArtboards((list) => list.map((x) => (x.id === a.id ? { ...x, html: r.html } : x)), `Placed ${item.name} from your collection on “${a.name}”`);
      setSel({ artboard: a.id, element: r.id });
      setPick(null);
      return tell(`Placed ${item.name} as it was kept${scale < 1 ? `, at ${Math.round(scale * 100)}% to fit` : ''}. Drag it where it belongs.`);
    }
    if (item.composition) {
      const c = item.composition;
      const at = placeNew(s.doc, c.width, c.height);
      // drawn with the shared styles it was made with, so it comes back exactly as it was kept
      const own = c.tokens.trim() && c.tokens.trim() !== s.doc.tokens.trim() ? `<style>${c.tokens}</style>` : '';
      const medium = c.medium === 'print' || c.medium === 'web' ? c.medium : 'screen';
      const art: DesignArtboard = { id: newId('ab'), name: c.name, format: formatOf(c.format) ? c.format : 'custom', width: c.width, height: c.height, medium, html: prepareFragment(`${own}${c.html}`, parseHtml), x: at.x, y: at.y };
      setArtboards((list) => [...list, art], `Added “${c.name}” from your collection`);
      setSel({ artboard: art.id, element: null });
      setPick(null);
      return tell(`“${c.name}” is back as a new artboard, exactly as it was kept${own ? ', in the colours and type it was made with' : ''}.`);
    }
  };
  const give = (id: string, name: string, material: string) => {
    setGiven((g) => [...g.filter((x) => x.id !== id), { id, name, material }].slice(-4));
    setDraft((d) => d || `Use my “${name}” `);
    tell(`“${name}” goes to the designer with your next request, exactly as it is.`);
  };

  // ── creative memory: shown whole, and the person's to change (memory.ts) ──
  const setMem = (next: MemoryEntry[]) => {
    memRef.current = next;
    setMemory(next);
  };
  // (what an entry taught Socria Memory is taken back with it: muted, it is not used anywhere; rewritten, memory
  // hears the new words — in the person's own words now — and only after the old ones are gone)
  const editMemory = async (e: MemoryEntry, change: { text?: string; muted?: boolean }) => {
    const rewritten = change.text !== undefined && change.text.replace(/\s+/g, ' ').trim() !== e.text;
    const x: MemoryEntry = { ...e, ...(rewritten ? { text: change.text!.replace(/\s+/g, ' ').trim().slice(0, 400), words: 'person' as const } : {}) };
    if (change.muted === true) x.muted = true;
    if (change.muted === false) delete x.muted;
    const takeBack = e.sync === 'held' && (rewritten || change.muted === true);
    if (takeBack || rewritten) delete x.sync;
    setMem(memRef.current.map((m) => (m.id === e.id ? x : m)));
    void putKept('memory', x);
    if (takeBack && !(await untaught(e.id))) tell('Memory could not be reached: what this taught it is taken back the next time you open a project.');
    if (!x.muted && !x.sync) void syncMemory([x]);
  };
  const forgetMemory = async (e: MemoryEntry) => {
    setMem(memRef.current.filter((m) => m.id !== e.id));
    void deleteKept('memory', e.id);
    if (e.sync === 'held' && !(await untaught(e.id))) tell('Forgotten here. Memory could not be reached: what this taught it is taken back the next time you open a project.');
  };

  // ── references: pictures marked as inspiration, measured in code (references.ts) ──
  const setReference = (asset: string, note: ReferenceNote | null) =>
    update((x) => {
      const others = (x.memory.references ?? []).filter((n) => n.asset !== asset);
      const references = note ? [...others, note].slice(-12) : others;
      const { references: _r, ...rest } = x.memory;
      void _r;
      return { ...x, memory: references.length ? { ...rest, references } : rest };
    });
  const measureReference = async (asset: string, file?: Blob) => {
    let px: Awaited<ReturnType<typeof blobPixels>> = null;
    if (file) px = await blobPixels(file, 480);
    else {
      const src = (await assetsNow()).get(asset);
      px = src ? await srcPixels(src, 480) : null;
    }
    if (!px) return tell('That picture could not be measured here; what you say you like in it still goes to the designer.');
    const measured = measurePixels(px.data, px.width, px.height);
    update((x) => {
      const refs = x.memory.references ?? [];
      return refs.some((r) => r.asset === asset) ? { ...x, memory: { ...x.memory, references: refs.map((r) => (r.asset === asset ? { ...r, measured } : r)) } } : x;
    });
  };
  const onReference = (asset: string, note: ReferenceNote | null) => {
    const had = (cur.current.design!.memory.references ?? []).find((n) => n.asset === asset);
    setReference(asset, note ? { ...note, ...(had?.measured && !note.measured ? { measured: had.measured } : {}) } : null);
    if (note && !note.measured && !had?.measured) void measureReference(asset);
  };
  const addReferences = async (files: FileList) => {
    const added: { a: DesignAsset; f: File }[] = [];
    for (const f of Array.from(files).slice(0, 6)) {
      const r = await addUpload(f);
      if (!r.ok) {
        tell(r.error);
        continue;
      }
      added.push({ a: { id: newId('img'), name: r.ref.title || f.name, src: `upload:${r.ref.providerId}`, width: r.ref.width, height: r.ref.height, note: 'a reference the person brought for inspiration: translate the qualities they name, never place it or copy it' }, f });
    }
    if (!added.length) return;
    update((x) => ({ ...x, assets: [...x.assets, ...added.map((y) => y.a)].slice(-60) }));
    for (const { a, f } of added) {
      setReference(a.id, { asset: a.id, likes: [], words: '', avoid: '' });
      void measureReference(a.id, f);
    }
  };
  const reworkClose = (artboard: string, refName: string) => {
    const a = artboardOf(s.doc, artboard);
    if (!a) return;
    setRefClose((c) => c.filter((x) => x.artboard !== artboard));
    showElement(artboard, null);
    void ask(`“${a.name}” is too close in structure to the reference “${refName}”. Rework its composition so it is its own: carry over only the qualities I named in the reference, never its layout. Keep the words.`, { target: { artboard, element: null }, picture: true });
  };

  // ── remix: elements picked from different artboards, composed into something new (snippets.ts) ──
  const [picked, setPicked] = useState<{ artboard: string; element: string; label: string; artboardName: string; w?: number; h?: number }[]>([]);
  const remixSel = selArtboard && sel.element && selPick ? { artboard: selArtboard.id, element: sel.element, label: labelOf({ id: selPick.id, tag: selPick.tag, text: selPick.text, classes: selPick.classes, style: '' }) } : null;
  const pickedSnippet = (x: (typeof picked)[number]) => {
    const a = artboardOf(s.doc, x.artboard);
    return a ? extractElement(a.html, x.element, s.doc.tokens, parseHtml, x.w && x.h ? { w: x.w, h: x.h } : undefined) : null;
  };
  const remixPlace = (i: number) => {
    const x = picked[i];
    const a = artboardOf(s.doc, sel.artboard);
    if (!x || !a) return;
    if (a.locked) return tell(`“${a.name}” is locked. Unlock it to place anything on it.`);
    const sn = pickedSnippet(x);
    if (!sn) return tell(`“${x.label}” is no longer on “${x.artboardName}”.`);
    const scale = sn.w && sn.w > a.width * 0.9 ? (a.width * 0.9) / sn.w : 1;
    const r = placeSnippet(a.html, sn, { x: Math.max(0, (a.width - (sn.w ?? 0) * scale) / 2), y: Math.max(0, (a.height - (sn.h ?? 0) * scale) / 2) }, parseHtml, { scale });
    if (!r) return tell('It could not be placed on this artboard.');
    setArtboards((list) => list.map((y) => (y.id === a.id ? { ...y, html: r.html } : y)), `Placed ${x.label} from “${x.artboardName}” on “${a.name}”`);
    setSel({ artboard: a.id, element: r.id });
    setPick(null);
  };
  // ── vector editing (Vector.tsx, lib/ux-v0/design/vector.ts): by hand, a version each, what is protected kept ──
  /** A change made with a tool to one artboard: refused (and said) when the artboard or what it changes is protected. */
  const toolEdit = (a: DesignArtboard, html: string | null, said: string, why = 'That could not be done to this artboard.'): boolean => {
    if (!html) {
      tell(why);
      return false;
    }
    if (html === a.html) return false;
    if (a.locked) {
      tell(`“${a.name}” is ${a.state === 'approved' ? 'approved and ' : ''}locked. ${a.state === 'approved' ? 'Reopen' : 'Unlock'} it to change it.`);
      return false;
    }
    if (a.locks?.length) {
      const c = checkLocks(a, html, s.doc.tokens, s.doc.tokens, parseHtml);
      if (!c.ok) {
        tell(`${c.broken[0][0].toUpperCase()}${c.broken[0].slice(1)} is protected. Unlock it to change it.`);
        return false;
      }
    }
    setArtboards((list) => list.map((x) => (x.id === a.id ? { ...x, html } : x)), said);
    return true;
  };
  const [vpair, setVpair] = useState<{ artboard: string | null; a: string | null; b: string | null }>({ artboard: null, a: null, b: null });
  const [pathEdit, setPathEdit] = useState<{ artboard: string; id: string; d: string; viewBox: { x: number; y: number; w: number; h: number }; context: { d: string; fill: string }[]; fill: string } | null>(null);
  /** A path's extent, its handles included (where the editor frames it when it has no drawing of its own to show). */
  const pathBounds = (d: string) => {
    const xs: number[] = [];
    const ys: number[] = [];
    for (const sp of readPath(d).subpaths) for (const n of sp.nodes) for (const q of [n, n.in, n.out]) if (q) (xs.push(q.x), ys.push(q.y));
    if (!xs.length) return { x: 0, y: 0, w: 100, h: 100 };
    const x0 = Math.min(...xs);
    const y0 = Math.min(...ys);
    return { x: x0, y: y0, w: Math.max(1, Math.max(...xs) - x0), h: Math.max(1, Math.max(...ys) - y0) };
  };
  /** A path of an artboard as the editor shows it: its data, the drawing's frame, and its drawing's other paths. */
  const pathContext = (html: string, id: string) => {
    const doc = parseHtml(`<!doctype html><html><body>${html}</body></html>`);
    const el = doc.body.querySelector(`[data-sx="${id}"]`);
    if (!el || el.tagName.toLowerCase() !== 'path') return null;
    const own = el.getAttribute('d') ?? '';
    const svg = el.closest('svg');
    const transformed = (x: Element) => {
      for (let e: Element | null = x; e && e !== svg; e = e.parentElement) if (e.getAttribute('transform')) return true;
      return false;
    };
    const vb = (svg?.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
    const wh = [Number(svg?.getAttribute('width')), Number(svg?.getAttribute('height'))];
    const frame = vb.length === 4 && vb.every(Number.isFinite) && vb[2] > 0 && vb[3] > 0 ? { x: vb[0], y: vb[1], w: vb[2], h: vb[3] } : wh.every((v) => v > 0) ? { x: 0, y: 0, w: wh[0], h: wh[1] } : null;
    // (a path moved by a transform is edited in its own coordinates, alone: its drawing would not line up with it)
    const alone = !frame || transformed(el);
    const fill = el.getAttribute('fill') ?? '';
    return {
      d: own,
      viewBox: alone ? pathBounds(own) : frame!,
      context: alone || !svg ? [] : Array.from(svg.querySelectorAll('path')).filter((x) => x !== el && !transformed(x) && x.getAttribute('d')).slice(0, 40).map((x) => ({ d: x.getAttribute('d')!, fill: '#e4e1d8' })),
      fill: /^#[0-9a-f]{3,8}$/i.test(fill) ? fill : '#465a26',
    };
  };
  /** The drawing (<svg>) an element of an artboard is, or is in. */
  const drawingOf = (html: string, id: string | null): string | null => {
    if (!id) return null;
    const el = parseHtml(`<!doctype html><html><body>${html}</body></html>`).body.querySelector(`[data-sx="${id}"]`);
    const svg = el ? (el.tagName.toLowerCase() === 'svg' ? el : el.closest('svg')) : null;
    return svg?.getAttribute('data-sx') ?? null;
  };
  /** A new shape added to a drawing: a <path> in its own coordinates, about half its size, straddling its lower right
   *  edge — so joining it, cutting it out or intersecting it with what is there each makes a visible difference. */
  const addToDrawing = (a: DesignArtboard, svgId: string, kind: string, fill: string): { html: string; id: string } | null => {
    const doc = parseHtml(`<!doctype html><html><body>${a.html}</body></html>`);
    const svg = doc.body.querySelector(`svg[data-sx="${svgId}"]`);
    if (!svg) return null;
    const vb = (svg.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
    const box = vb.length === 4 && vb.every(Number.isFinite) && vb[2] > 0 && vb[3] > 0 ? { x: vb[0], y: vb[1], w: vb[2], h: vb[3] } : { x: 0, y: 0, w: Number(svg.getAttribute('width')) || 100, h: Number(svg.getAttribute('height')) || 100 };
    const side = Math.min(box.w, box.h) * 0.55;
    const d0 = shapeD(kind, side, side);
    if (!d0) return null;
    const dx = box.x + box.w * 0.74 - side / 2;
    const dy = box.y + box.h * 0.66 - side / 2;
    const p = readPath(d0);
    const at = (q: { x: number; y: number } | null) => (q ? { x: q.x + dx, y: q.y + dy } : null);
    const d = writePath({ subpaths: p.subpaths.map((sp) => ({ ...sp, nodes: sp.nodes.map((n) => ({ ...n, x: n.x + dx, y: n.y + dy, in: at(n.in), out: at(n.out) })) })) }, 2);
    const before = new Set(Array.from(doc.body.querySelectorAll('[data-sx]')).map((e) => e.getAttribute('data-sx')));
    const path = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d);
    if (fill.startsWith('var(')) path.setAttribute('style', `fill:${fill}`);
    else path.setAttribute('fill', fill);
    svg.appendChild(path);
    const html = prepareFragment(doc.body.innerHTML, parseHtml);
    const added = Array.from(parseHtml(`<!doctype html><html><body>${html}</body></html>`).body.querySelectorAll(`svg[data-sx="${svgId}"] path[data-sx]`)).map((e) => e.getAttribute('data-sx')!).find((x) => !before.has(x));
    return added ? { html, id: added } : null;
  };
  const vectorInsert = (kind: string, fill: string, into: string | null) => {
    const a = artboardOf(s.doc, sel.artboard);
    if (!a) return;
    if (into) {
      const r = addToDrawing(a, into, kind, fill);
      if (toolEdit(a, r?.html ?? null, `Added a ${SHAPE_KINDS.find((k) => k.id === kind)?.name.toLowerCase() ?? 'shape'} to a drawing on “${a.name}”`, 'That shape could not be added to the drawing.')) {
        setSel({ artboard: a.id, element: r!.id });
        setPick(null);
      }
      return;
    }
    const side = Math.round(Math.min(a.width, a.height) * 0.4);
    const r = insertShape(a.html, kind, { x: Math.round((a.width - side) / 2), y: Math.round((a.height - side) / 2), w: side, h: side }, fill, parseHtml);
    if (toolEdit(a, r?.html ?? null, `Put a ${SHAPE_KINDS.find((k) => k.id === kind)?.name.toLowerCase() ?? 'shape'} on “${a.name}”`, 'That shape could not be drawn here.')) {
      setSel({ artboard: a.id, element: r!.pathId });
      setPick(null);
    }
  };
  const vectorEdit = () => {
    const a = artboardOf(s.doc, sel.artboard);
    const ctx = a && sel.element ? pathContext(a.html, sel.element) : null;
    if (!a || !sel.element || !ctx) return tell('Select a path on the canvas to edit its nodes.');
    if (!readPath(ctx.d).subpaths.length) return tell('This path’s data could not be read to edit.');
    setPathEdit({ artboard: a.id, id: sel.element, ...ctx });
  };
  const vectorOffset = (sign: number) => {
    const a = artboardOf(s.doc, sel.artboard);
    const ctx = a && sel.element ? pathContext(a.html, sel.element) : null;
    if (!a || !sel.element || !ctx) return;
    // a step of 3% of the path's own extent
    const b = pathBounds(ctx.d);
    const d = offsetD(ctx.d, sign * Math.max(0.5, Math.max(b.w, b.h) * 0.03));
    toolEdit(a, d ? setPathD(a.html, sel.element, d, parseHtml) : null, sign > 0 ? 'Grew a path’s outline' : 'Shrank a path’s outline', 'Its outline could not be moved (an open line has no inside).');
  };
  const vectorPair = (which: 'a' | 'b') => {
    if (!sel.artboard || !sel.element) return;
    setVpair((p) => (p.artboard && p.artboard !== sel.artboard ? { artboard: sel.artboard, a: which === 'a' ? sel.element : null, b: which === 'b' ? sel.element : null } : { ...p, artboard: sel.artboard, [which]: sel.element }));
  };
  const vectorBoolean = (op: BoolOp) => {
    const a = artboardOf(s.doc, vpair.artboard);
    if (!a || !vpair.a || !vpair.b) return;
    const r = combinePaths(a.html, vpair.a, vpair.b, op, parseHtml);
    const verb = { union: 'Joined', subtract: 'Cut one path out of another', intersect: 'Intersected', exclude: 'Excluded the overlap of' }[op];
    if (toolEdit(a, r?.html ?? null, `${verb}${op === 'subtract' ? '' : ' two paths'} on “${a.name}”`, op === 'intersect' ? 'They do not overlap, so their intersection would be nothing.' : 'They must be two paths of the same drawing.')) {
      setSel({ artboard: a.id, element: r!.id });
      setPick(null);
      setVpair({ artboard: null, a: null, b: null });
    }
  };
  const vectorMask = (kind: string) => {
    const a = artboardOf(s.doc, sel.artboard);
    if (!a || !sel.element) return;
    toolEdit(a, maskWith(a.html, sel.element, kind, parseHtml, selPick?.box ? { box: { w: selPick.box.w, h: selPick.box.h } } : {}), `Masked an element on “${a.name}” with a ${SHAPE_KINDS.find((k) => k.id === kind)?.name.toLowerCase() ?? 'shape'}`, 'It could not be masked with that shape.');
  };
  // ── mockups (Mockups.tsx): the selected artboard as drawn now, on the things it will live on ──
  const loadMockupArt = async (): Promise<MockupArt | null> => {
    const st = cur.current.design!;
    const a = artboardOf(st.doc, sel.artboard);
    if (!a) return null;
    const pic = await artboardPicture(a, st.doc.tokens, await assetsNow(), { type: 'image/png', maxSide: 2400 });
    return { art: await createImageBitmap(pic.blob), w: a.width, h: a.height, name: a.name };
  };

  // ── developer handoff: the package an engineer builds the design from (Handoff.tsx, lib/ux-v0/design/handoff.ts) ──
  const [handing, setHanding] = useState<string | null>(null);
  const downloadHandoff = async (ids: string[]) => {
    const st = cur.current.design!;
    const boards = st.doc.artboards.filter((a) => ids.includes(a.id));
    if (!boards.length) return;
    try {
      const map = await assetsNow();
      // where the canvas draws each artboard's words: the specs carry these boxes, and say "not measured" for the rest
      const measured: Record<string, Record<string, { x: number; y: number; w: number; h: number }>> = {};
      for (let i = 0; i < boards.length; i++) {
        setHanding(`Measuring ${i + 1} of ${boards.length}…`);
        const m = await measureOffscreen(boards[i], st.doc.tokens, map).catch(() => null);
        if (m) measured[boards[i].id] = Object.fromEntries(m.texts.map((t) => [t.id, { x: Math.round(t.x), y: Math.round(t.y), w: Math.round(t.w), h: Math.round(t.h) }]));
      }
      setHanding('Packing…');
      const files = handoffFiles({ doc: { ...st.doc, artboards: boards }, name: project.name, assets: map, measured }, parseHtml);
      const zip = await handoffZip(files);
      download(zip instanceof Blob ? zip : new Blob([zip as BlobPart], { type: 'application/zip' }), `${fileName(project.name)}-handoff.zip`);
      const comps = files.filter((f) => /^components\/.+\.tsx$/.test(f.path)).length;
      tell(`The handoff package: ${files.length} files — tokens, ${boards.length} page${boards.length === 1 ? '' : 's'} with ${boards.length === 1 ? 'its spec' : 'their specs'}${comps ? `, ${comps} component${comps === 1 ? '' : 's'}` : ''}, the pictures and the faces. Start from its README.`);
    } catch (e) {
      setError(e instanceof Error ? `The handoff package could not be made: ${e.message}` : 'The handoff package could not be made.');
    } finally {
      setHanding(null);
    }
  };

  // ── review: rounds shared with others, and what they left (Review.tsx, lib/ux-v0/design/review.ts) ──
  const [rounds, setRounds] = useState<Round[] | null>(null);
  const [reviewSaid, setReviewSaid] = useState<string | null>(null);
  const [sharing, setSharing] = useState<string | null>(null);
  const [litNote, setLitNote] = useState<string | null>(null);
  const [activeRound, setActiveRound] = useState<string | null>(null);
  const loadReviews = useCallback(async () => {
    if (!signedIn) {
      setRounds([]);
      return setReviewSaid('Sign in to share for review.');
    }
    const r = await fetch(`/api/ux-v0/review?project=${encodeURIComponent(project.id)}`, { cache: 'no-store' }).catch(() => null);
    const j = r ? await r.json().catch(() => null) : null;
    if (!r || !r.ok) return setReviewSaid(j?.error ?? 'The reviews could not be read just now.');
    if (j.setup === false) setReviewSaid('Sharing for review is not set up on this deployment yet.');
    setRounds(Array.isArray(j.reviews) ? j.reviews : []);
  }, [project.id, signedIn]);
  // read once when the design opens (what reviewers asked is said), and every half minute while the tool is open
  const reviewsTold = useRef(false);
  useEffect(() => {
    if (!signedIn) return;
    void loadReviews();
  }, [loadReviews, signedIn]);
  useEffect(() => {
    if (reviewsTold.current || !rounds?.length) return;
    reviewsTold.current = true;
    const open = rounds.flatMap((r) => r.notes).filter((n) => n.kind === 'revision' && !n.resolved).length;
    if (open) tell(`Reviewers asked for ${open} revision${open === 1 ? '' : 's'}. See Tools → Review.`);
  }, [rounds, tell]);
  useEffect(() => {
    if (tool !== 'review') return;
    void loadReviews();
    const t = setInterval(() => document.visibilityState === 'visible' && void loadReviews(), 30_000);
    return () => clearInterval(t);
  }, [tool, loadReviews]);
  const shareForReview = async (ids: string[], message: string) => {
    const doc = s.doc;
    const boards = ids.map((id) => artboardOf(doc, id)).filter((a): a is DesignArtboard => !!a);
    if (!boards.length) return;
    const map = await assetsNow();
    const artboards: { id: string; name: string; width: number; height: number; picture: string }[] = [];
    try {
      for (let i = 0; i < boards.length; i++) {
        const a = boards[i];
        setSharing(`Drawing ${i + 1} of ${boards.length}…`);
        // as it is now, drawn at most 1600 px on its longer side (smaller again if that is too heavy to send)
        let pic = await artboardPicture(a, doc.tokens, map, { type: 'image/jpeg', maxSide: 1600, quality: 0.86 });
        if (pic.blob.size > 1_100_000) pic = await artboardPicture(a, doc.tokens, map, { type: 'image/jpeg', maxSide: 1100, quality: 0.8 });
        artboards.push({ id: a.id, name: a.name, width: a.width, height: a.height, picture: await toDataUrl(pic.blob) });
      }
    } catch {
      setSharing(null);
      return setReviewSaid('An artboard could not be drawn to share. Try again, or share fewer at once.');
    }
    setSharing('Sharing…');
    const r = await fetch('/api/ux-v0/review', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ project: { id: project.id, name: project.name }, message, artboards }) }).catch(() => null);
    const j = r ? await r.json().catch(() => null) : null;
    setSharing(null);
    if (!r || !r.ok || !j?.url) return setReviewSaid(j?.error ?? 'The review could not be shared just now.');
    const href = `${window.location.origin}${j.url}`;
    let copied = false;
    try {
      await navigator.clipboard.writeText(href);
      copied = true;
    } catch {
      /* shown under the round instead */
    }
    setReviewSaid(`Round ${j.round} is shared${copied ? ': its link is copied' : ''}. Anyone with the link can review it.`);
    await loadReviews();
  };
  const reviewCall = async (method: 'PATCH' | 'DELETE', body: Record<string, unknown>, query = '') => {
    const r = await fetch(`/api/ux-v0/review${query}`, { method, headers: { 'content-type': 'application/json' }, ...(method === 'PATCH' ? { body: JSON.stringify(body) } : {}) }).catch(() => null);
    const j = r ? await r.json().catch(() => null) : null;
    if (!r || !r.ok) setReviewSaid(j?.error ?? 'That could not be done just now.');
    await loadReviews();
    return r?.ok ? j : null;
  };
  /** The words at a point of an artboard, as drawn now: the smallest box of text holding it (null: none there). */
  const elementAtPoint = async (a: DesignArtboard, x: number, y: number): Promise<string | null> => {
    const m = await measureOffscreen(a, s.doc.tokens, await assetsNow()).catch(() => null);
    const hit = (m?.texts ?? []).filter((b) => x >= b.x - 4 && x <= b.x + b.w + 4 && y >= b.y - 4 && y <= b.y + b.h + 4).sort((p, q) => p.w * p.h - q.w * q.h)[0];
    return hit && a.html.includes(`data-sx="${hit.id}"`) ? hit.id : null;
  };
  const showNote = (n: ReviewNote) => {
    setLitNote(n.id);
    showElement(n.artboard, null);
  };
  const applyRevision = async (_r: Round, n: ReviewNote) => {
    const a = artboardOf(s.doc, n.artboard);
    if (!a) return;
    if (a.locked) return tell(`“${a.name}” is ${a.state === 'approved' ? 'approved and ' : ''}locked. ${a.state === 'approved' ? 'Reopen' : 'Unlock'} it to change it.`);
    const element = n.x != null && n.y != null ? await elementAtPoint(a, n.x, n.y) : null;
    setLitNote(n.id);
    showElement(a.id, element);
    await ask(revisionWords(n, a.name, element), { target: { artboard: a.id, element }, picture: true });
    tell('When the change is right, resolve the note — and share a new round so they can see it.');
  };
  const holdApproval = async (_r: Round, n: ReviewNote) => {
    const a = artboardOf(s.doc, n.artboard);
    if (!a) return;
    if (n.decision === 'whole') return approve(a.id);
    if (n.decision === 'type' || n.decision === 'colour') {
      const what = n.decision === 'type' ? 'faces' : 'colours';
      const pins = pinsFrom(a, s.doc.tokens, what);
      const got = what === 'faces' ? pins.faces ?? [] : pins.colours ?? [];
      if (!got.length) return tell(what === 'faces' ? `No typeface is named on “${a.name}” to keep.` : `No colour is written on “${a.name}” to keep.`);
      update((x) => ({ ...x, memory: { ...x.memory, pins: mergePins(x.memory.pins, pins) } }));
      return tell(what === 'faces' ? `Keeping ${got.join(', ')}, as ${n.author} approved: everything made from now on is held to ${got.length === 1 ? 'it' : 'them'}.` : `Keeping the ${got.length} colours of “${a.name}”, as ${n.author} approved.`);
    }
    if (n.decision) {
      const line = `In review, ${n.author} approved ${decisionName(n.decision).toLowerCase()} of “${a.name}”: keep it`.slice(0, 300);
      update((x) => (x.memory.decisions.includes(line) ? x : { ...x, memory: { ...x.memory, decisions: [...x.memory.decisions, line].slice(-30) } }));
      return tell(`Recorded as decided: the designer keeps ${decisionName(n.decision).toLowerCase()} of “${a.name}” from now on.`);
    }
    if (n.x == null || n.y == null) return;
    const element = await elementAtPoint(a, n.x, n.y);
    if (!element) return tell(`No single element of “${a.name}” is at the point ${n.author} approved, so nothing was protected.`);
    lockElement(a.id, element, `${labelOf(elementFacts(a.html, element, parseHtml))}, approved in review by ${n.author}`);
    showElement(a.id, element);
    tell(`Protected what ${n.author} approved on “${a.name}”: it is not changed until you unlock it.`);
  };
  const reviewMarks = useMemo(() => {
    if (tool !== 'review' || !rounds?.length) return undefined;
    const r = rounds.find((x) => x.id === activeRound) ?? rounds[0];
    const out: Record<string, { key: string; n: number; x: number; y: number; kind: string; resolved?: boolean; lit?: boolean; title: string }[]> = {};
    for (const b of r.boards) {
      const art = artboardOf(s.doc, b.id);
      if (!art) continue;
      // where they pointed, on the artboard as it is now (scaled if it has been resized since)
      const kx = art.width / b.width;
      const ky = art.height / b.height;
      out[b.id] = r.notes
        .filter((n) => n.artboard === b.id)
        .sort((p, q) => p.at - q.at)
        .map((n, i) => ({ n, i }))
        .filter(({ n }) => n.x != null && n.y != null)
        .map(({ n, i }) => ({ key: n.id, n: i + 1, x: n.x! * kx, y: n.y! * ky, kind: n.kind, resolved: !!n.resolved, lit: litNote === n.id, title: `${n.author}: ${n.text || 'approved'}` }));
    }
    return out;
  }, [tool, rounds, activeRound, s.doc, litNote]);

  const remix = (words: string) => {
    const parts = picked.map((x) => ({ x, sn: pickedSnippet(x) })).filter((p): p is { x: (typeof picked)[number]; sn: NonNullable<ReturnType<typeof pickedSnippet>> } => !!p.sn);
    if (parts.length < 2) return tell('Pick at least two elements that are still on their artboards.');
    const material = parts.map(({ x, sn }) => snippetMaterial(sn, `“${x.artboardName}”`));
    const said = parts.map(({ x }) => `${x.label} from “${x.artboardName}”`).join('; ');
    void ask(`Remix the elements I picked — ${said} — into one new artboard${words ? `: ${words}` : ''}. Use each as it is (its type, its colour, its drawing) and compose them freshly: a composition of its own, not any of the artboards they came from.`, { selection: false, kindOf: 'remix', material });
  };

  return (
    <div
      className="dx sb"
      onDragEnter={(e) => {
        if (hasFiles(e)) setDragging(true);
      }}
    >
      {dragging ? (
        <div
          className="dx-dropping"
          onDragOver={(e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
          }}
          onDragLeave={(e) => {
            if (e.currentTarget === e.target) setDragging(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const files = Array.from(e.dataTransfer.files);
            if (!files.length) return;
            setDropped({ files, at: Date.now() });
            openExchange('import');
          }}
        >
          <p>
            <b>Drop to import</b>
            <span>Pictures, SVG, PDF, fonts, web pages, tokens, briefs and Palette projects. Nothing changes until you choose what each becomes.</span>
          </p>
        </div>
      ) : null}
      <header className="dx-head">
        <button type="button" className="dx-home" onClick={onExit} aria-label="All designs">
          <img src="/socria-mark.png" alt="" width={20} height={20} />
          <span>
            Socria<em>UX</em>
          </span>
        </button>
        <input className="dx-name" value={project.name} onChange={(e) => setProject((p) => ({ ...p, name: e.target.value.slice(0, 80), updatedAt: Date.now() }))} aria-label="Design name" />
        <div className="dx-head-r">
          {company && (
            <a className="dx-badge" href={`/ux-v0?company=${company.id}`} title={`Made for ${company.name}: designed within its identity, with its library. Nothing here changes the company.`}>
              For {company.name}
            </a>
          )}
          <SystemBadge
            project={project}
            linked={linked}
            onApply={(fn) => {
              const r = fn(cur.current);
              const turn = { id: newId('t'), role: 'designer' as const, text: r.say, at: Date.now() };
              setProject({ ...r.project, design: { ...r.project.design!, turns: [...r.project.design!.turns, turn] } });
            }}
          />
          <button type="button" className="dx-btn dx-ghost" onClick={undo} disabled={!canUndo(s) || !!busy} title="Undo (⌘Z)">
            Undo
          </button>
          <button type="button" className="dx-btn dx-ghost" onClick={redo} disabled={!canRedo(s) || !!busy} title="Redo (⇧⌘Z)">
            Redo
          </button>
          <div className="dx-pop">
            <button type="button" className="dx-btn dx-ghost" onClick={() => setHistory((h) => !h)} disabled={!s.versions.length} aria-expanded={history}>
              History{s.versions.length ? ` (${s.versions.length})` : ''}
            </button>
            {history && (
              <HistoryPanel
                s={s}
                onOpen={(i) => {
                  update((x) => moveTo(x, i));
                  setHistory(false);
                }}
                onCompare={(i) => {
                  setComparing(i);
                  setHistory(false);
                }}
                onKeep={(i) => update((x) => keepVersion(x, i, 'Kept by you'))}
              />
            )}
          </div>
          <button type="button" className="dx-btn dx-ghost" onClick={() => fit()} disabled={!count}>
            Fit
          </button>
          <span className="dx-zoom">{Math.round(view.k * 100)}%</span>
          <button type="button" className="dx-btn dx-ghost" onClick={() => setPresenting(0)} disabled={!count}>
            Present
          </button>
          <button type="button" className={`dx-btn dx-ghost${guides ? ' is-on' : ''}`} onClick={() => setGuides((g) => !g)} disabled={!count} aria-pressed={guides} title="Where a platform draws over the picture, a print sheet’s safe margin and bleed">
            Guides
          </button>
          <div className="dx-pop">
            <button type="button" className={`dx-btn dx-ghost${tool && tool !== 'exchange' ? ' is-on' : ''}`} onClick={() => setToolsMenu((m) => !m)} aria-expanded={toolsMenu} aria-haspopup="menu">
              Tools
            </button>
            {toolsMenu && (
              <div className="dx-menu" role="menu" aria-label="Tools">
                {TOOLS.filter((t) => t.id !== 'exchange').map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setTool(t.id);
                      setToolsMenu(false);
                    }}
                  >
                    <b>{t.name}</b>
                    <small>{t.note}</small>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="dx-pop">
            <button type="button" className={`dx-btn${tool === 'exchange' ? ' is-on' : ''}`} onClick={() => setExportMenu((m) => !m)} disabled={!!exporting} aria-expanded={exportMenu} aria-haspopup="menu">
              {exporting || 'Import / Export'}
            </button>
            {exportMenu && (
              <div className="dx-menu" role="menu" aria-label="Import, export and hand off">
                <button type="button" role="menuitem" onClick={() => openExchange('import')}>
                  <b>Import…</b>
                  <small>Pictures, SVG, PDF, fonts, web pages, design tokens, briefs, Palette projects — or work back from a coding agent.</small>
                </button>
                <button type="button" role="menuitem" onClick={() => openExchange('export')} disabled={!count}>
                  <b>Export…</b>
                  <small>Every format, with its settings: an element, artboards, or the whole project.</small>
                </button>
                <button type="button" role="menuitem" onClick={() => openExchange('handoff')} disabled={!count}>
                  <b>Hand off to a coding agent…</b>
                  <small>A package Claude Code, Codex or any agent builds the design from, and the prompt to start it.</small>
                </button>
                {count ? <div className="dx-menu-rule" role="separator" /> : null}
                {count ? (() => {
                  const all = s.doc.artboards.map((a) => a.id);
                  const print = s.doc.artboards.filter((a) => a.medium === 'print').map((a) => a.id);
                  const proto = s.doc.artboards.some((a) => /\sdata-go="/.test(a.html));
                  return (
                    <>
                      <button type="button" role="menuitem" onClick={() => void doExport('pdf', all)}>
                        <b>Export PDF</b>
                        <small>Every artboard a page, at its exact size. Pages are pictures: their words cannot be selected or edited.</small>
                      </button>
                      <button type="button" role="menuitem" onClick={() => void doExport('zip', all)}>
                        <b>PNG files (ZIP)</b>
                        <small>One picture each, numbered in order — a carousel’s slides, a campaign’s formats.</small>
                      </button>
                      <button type="button" role="menuitem" onClick={() => void doExport('walk', all)}>
                        <b>{proto ? 'Prototype (HTML)' : 'Walk-through (HTML)'}</b>
                        <small>{proto ? 'One file: click through the designed screens. Not a working product.' : 'One file: every artboard with live text, arrow keys to move.'}</small>
                      </button>
                      {print.length > 0 && (
                        <button type="button" role="menuitem" onClick={() => void doExport('print', print)}>
                          <b>Print PDF</b>
                          <small>The {print.length === 1 ? 'print sheet' : `${print.length} print sheets`} with bleed and crop marks. RGB — not a CMYK file.</small>
                        </button>
                      )}
                      <button type="button" role="menuitem" onClick={() => void doExport('css', all)}>
                        <b>Shared styles (CSS)</b>
                        <small>The custom properties every artboard uses.</small>
                      </button>
                    </>
                  );
                })() : null}
              </div>
            )}
          </div>
        </div>
      </header>
      <div className="dx-body">
        <Chat
          turns={s.turns}
          busy={busy}
          selection={selArtboard ? { label: sel.element && pick ? labelOf({ id: pick.id, tag: pick.tag, text: pick.text, classes: pick.classes, style: '' }) : `“${selArtboard.name}”` } : null}
          error={error}
          draft={draft}
          onDraft={setDraft}
          onSend={(w) => void ask(w)}
          onCancel={() => abort.current?.abort()}
          onClearSelection={() => {
            setSel({ artboard: null, element: null });
            setPick(null);
          }}
          onAttach={(f) => void attach(f)}
          onQuick={quick}
          onFinding={onFinding}
          names={Object.fromEntries(s.doc.artboards.map((a) => [a.id, a.name]))}
          hasArtboards={!!count}
          signedIn={signedIn}
          engine={engine}
          onEngine={setEngine}
          given={given.map(({ id, name }) => ({ id, name }))}
          onUngive={(id) => setGiven((g) => g.filter((x) => x.id !== id))}
        />
        <div ref={stage} className="dx-stage">
          {!shown.artboards.length && !busy && (
            <div className="dx-stage-empty">
              <p>Your design appears here, drawn as it is written.</p>
            </div>
          )}
          {!shown.artboards.length && busy && (
            <div className="dx-stage-empty">
              <p className="dx-shimmer">Designing…</p>
            </div>
          )}
          <Canvas
            doc={shown}
            assets={assets}
            nonce={nonce}
            interactive={!busy}
            writing={writing}
            selected={sel}
            view={view}
            onView={setView}
            onSelectArtboard={(id) => {
              setSel({ artboard: id, element: null });
              setPick(null);
            }}
            onFrame={onFrame}
            onRename={(id, name) => setArtboards((list) => list.map((a) => (a.id === id ? { ...a, name } : a)), `Renamed to “${name}”`)}
            onMenu={menu}
            comments={notesBy}
            marks={reviewMarks}
            onMark={(id) => setLitNote(id)}
            control={control}
            guides={guides}
            fontsKey={fontsKey}
          />
          {thinkingExplore && !explore && (
            <p className="dx-explore-thinking" role="status">
              Thinking about what you mean…
            </p>
          )}
          {explore && (
            <ExplorePanel
              explored={explore.explored}
              artboardName={shown.artboards.find((x) => x.id === explore.artboard)?.name ?? 'the design'}
              format={shown.artboards.find((x) => x.id === explore.artboard)?.format ?? ''}
              said={explore.said}
              busy={!!busy || thinkingExplore}
              names={Object.fromEntries(shown.artboards.map((x) => [x.id, x.name]))}
              onAnswer={(x) => void answerExplore(x)}
              onWords={(m, w) => void answerExploreWords(m, w)}
              onDirect={() => {
                const ex = explore;
                setExplore(null);
                void ask(ex.said ?? 'Do what you suggest', { direction: ex.explored.direction, noTriage: true });
              }}
              onClose={() => setExplore(null)}
            />
          )}
          {absentPictures > 0 && assets.size + absentPictures > 0 && (
            <div className="dx-warn" role="status">
              {absentPictures === 1 ? 'A picture this design uses is' : `${absentPictures} pictures this design uses are`} not in this browser, so {absentPictures === 1 ? 'it is' : 'they are'} drawn as nothing here. {company ? `Add ${absentPictures === 1 ? 'it' : 'them'} to ${company.name}’s library on this device.` : 'Add the file again to see it.'}
            </div>
          )}
          {project.guidelinesOf && (project.guidelinesOf.version === 0 || (linked && linked.rec.published > project.guidelinesOf.version)) ? (
            <div className="dx-warn dx-version" role="status">
              {project.guidelinesOf.version === 0 ? (
                'A preview written from a draft. It is not the brand: every page says so, and it stays a preview until the draft is published and guidelines are written from that version.'
              ) : (
                <>
                  Written from {linked!.rec.name} v{project.guidelinesOf.version}; v{linked!.rec.published} is published.{' '}
                  <button
                    type="button"
                    className="dx-btn dx-small"
                    disabled={!!busy}
                    onClick={() => {
                      const rec = linked!.rec;
                      const fresh = guidelinesDoc(rec, { version: 'latest', parse: parseHtml });
                      if (!fresh.ok) return tell(fresh.error);
                      const r = refreshGuidelines(cur.current.design!, fresh);
                      setProject((p) => ({
                        ...p,
                        design: { ...commit(p.design!, r.doc, `Brought up to date with ${rec.name} v${fresh.of.version}`, 'person'), assets: r.assets },
                        // (held where an approved page would change: the project stays on the version its approved pages were written from)
                        ...(r.tokensHeld ? {} : { guidelinesOf: fresh.of, systemLink: p.systemLink ? { ...p.systemLink, pin: fresh.of.version, version: fresh.of.version, at: Date.now() } : p.systemLink }),
                        updatedAt: Date.now(),
                      }));
                      tell(`${r.replaced.length} page${r.replaced.length === 1 ? '' : 's'} rewritten from v${fresh.of.version}${r.added.length ? `, ${r.added.length} added` : ''}.${r.kept.length ? ` Left as approved: ${r.kept.join(', ')} — reopen ${r.kept.length === 1 ? 'it' : 'them'} to bring ${r.kept.length === 1 ? 'it' : 'them'} up to date.` : ''} The pages as they were are in the history.`);
                    }}
                  >
                    Bring them up to date
                  </button>
                </>
              )}
            </div>
          ) : null}
          {follow && (
            <div className="dx-follow" role="status">
              <p>
                “{follow.from.slice(0, 60)}
                {follow.from.length > 60 ? '…' : ''}” is also on {follow.deps.length === 1 ? `“${follow.deps[0].name}”` : `${follow.deps.length} other artboards`}
                {follow.deps.some((d) => d.locked) ? ` (${follow.deps.filter((d) => d.locked).length} protected: ${follow.deps.filter((d) => d.locked).length === 1 ? 'it stays' : 'they stay'} as approved)` : ''}.
              </p>
              <div className="dx-row">
                {follow.deps.some((d) => !d.locked) ? (
                  <button
                    type="button"
                    className="dx-btn dx-primary"
                    onClick={() => {
                      const f = follow;
                      setFollow(null);
                      const r = changeWords(cur.current.design!.doc, f.deps, f.to, parseHtml);
                      if (!r.changed.length) return;
                      update((x) => commit(x, changeWords(x.doc, f.deps, f.to, parseHtml).doc, `Changed the same words on ${r.changed.length} other artboard${r.changed.length === 1 ? '' : 's'}`, 'person'));
                      tell(`Changed on ${r.changed.join(', ')}.${r.left.length ? ` Left as approved: ${r.left.join(', ')}.` : ''}`);
                    }}
                  >
                    Change {follow.deps.filter((d) => !d.locked).length === 1 ? 'it there' : 'them'} too
                  </button>
                ) : null}
                <button type="button" className="dx-btn dx-ghost" onClick={() => setFollow(null)}>
                  Leave {follow.deps.length === 1 ? 'it' : 'them'}
                </button>
              </div>
            </div>
          )}
          {notice && (
            <div className="dx-toast" role="status">
              {notice}
            </div>
          )}
        </div>
        <div className="dx-side">
          <Inspector
            pick={sel.element ? pick : null}
            artboard={selArtboard}
            onEdit={(e) => sel.artboard && hand(sel.artboard, e)}
            onParent={() => sel.artboard && control.current?.(sel.artboard, { sx: 'parent' })}
            onAsk={(pre) => setDraft(pre)}
            onFormat={(f) => {
              const a = selArtboard;
              const fmt = formatOf(f);
              if (!a || !fmt || f === a.format) return;
              void ask(`Recompose “${a.name}” as ${fmt.label} (${sizeLabel(fmt)}): rewrite it whole with format="${fmt.id}", the same idea and words, composed for the new shape.`, { selection: false });
            }}
            onExport={(k) => void doExport(k)}
            onComment={comment}
            pins={s.memory.pins}
            faces={facesNow}
            onCompareType={(from) => {
              if (!sel.artboard) return;
              setTypePick([]);
              setTypeFind('');
              setTypeFor({ artboard: sel.artboard, from });
            }}
            brand={brand || brandCtx.current?.protectedIds.size ? { name: brand?.name ?? company?.name ?? 'the brand', facts: brandNow, allowed: s.memory.allowed, onAllow: allow } : null}
            busy={!!busy}
            onState={(st) => sel.artboard && setState(sel.artboard, st)}
            onApprove={() => sel.artboard && approve(sel.artboard)}
            onReopen={() => sel.artboard && update((x) => reopenArtboard(x, sel.artboard!))}
            onLockArtboard={(l) => sel.artboard && lockArtboard(sel.artboard, l)}
            onLockElement={(el, what) => sel.artboard && lockElement(sel.artboard, el, what)}
            onKeep={keep}
            onRelease={release}
            onShow={(el) => sel.artboard && showElement(sel.artboard, el)}
            onReview={() => void review()}
            extra={
              <>
                {selArtboard?.medium === 'print' ? (
                  <>
                    <h4 className="dx-sub">Print</h4>
                    <button type="button" className="dx-btn" disabled={!!exporting} onClick={() => void doExport('print')}>
                      Print PDF with bleed and crop marks
                    </button>
                    <p className="dx-muted dx-small">What is designed to the edge is carried past the cut. The file is RGB: it is not CMYK and claims no print standard. Turn on Guides to see the safe margin.</p>
                  </>
                ) : null}
                {selArtboard && moves(selArtboard) ? (
                  <Motion
                    key={selArtboard.id}
                    a={selArtboard}
                    busy={!!exporting}
                    canRecord={videoType()}
                    onTime={(t) => control.current?.(selArtboard.id, t === null ? { sx: 'play' } : { sx: 'time', t })}
                    onLength={(secs) => update((x) => commit(x, { ...x.doc, artboards: x.doc.artboards.map((b) => (b.id === selArtboard.id ? { ...b, seconds: secs } : b)) }, `Set “${selArtboard.name}” to ${secs} s`, 'person'))}
                    onExport={(k) => void doExport(k)}
                  />
                ) : null}
                {onBrand && s.doc.artboards.some((a) => a.state === 'approved') ? (
                <>
                  <h4 className="dx-sub">Make it the brand</h4>
                  <button
                    type="button"
                    className="dx-btn"
                    onClick={async () => {
                      await putProject(cur.current);
                      onBrand();
                    }}
                  >
                    Draw a design system from what is approved
                  </button>
                  <p className="dx-muted dx-small">Its colours, typefaces and logo — never its compositions — become a draft in the Design System Manager. Nothing is the brand until you publish it there.</p>
                </>
                ) : null}
              </>
            }
          />
          {selArtboard && notes.some((c) => c.artboard === selArtboard.id) && (
            <div className="dx-notes">
              <h4 className="dx-sub">Notes</h4>
              <ul>
                {notes
                  .filter((c) => c.artboard === selArtboard.id)
                  .map((c) => (
                    <li key={c.id}>
                      <p>{c.text}</p>
                      <div className="dx-row">
                        {c.element && (
                          <button type="button" className="dx-btn dx-ghost dx-small" onClick={() => setSel({ artboard: c.artboard, element: c.element })}>
                            Show
                          </button>
                        )}
                        <button type="button" className="dx-btn dx-ghost dx-small" onClick={() => void ask(`Act on this note${c.element ? ` about data-sx="${c.element}"` : ''}: ${c.text}`, { selection: false })}>
                          Ask the designer
                        </button>
                        <button type="button" className="dx-btn dx-ghost dx-small" onClick={() => update((x) => ({ ...x, comments: x.comments.map((y) => (y.id === c.id ? { ...y, resolved: true } : y)) }))}>
                          Resolve
                        </button>
                      </div>
                    </li>
                  ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      {typeFor && (
        <div className="dx-modal" role="dialog" aria-label="Compare typefaces" onClick={(e) => e.target === e.currentTarget && setTypeFor(null)}>
          <div className="dx-modal-box">
            <h3 className="dx-h">See it in other typefaces</h3>
            <p className="dx-muted">
              A copy of the artboard for each face you choose, with <strong>{typeFor.from}</strong> replaced wherever it is used and nothing else changed — real specimens, in context, side by side. Up to six. None is suggested: the choice is yours.
            </p>
            <input className="dx-note-in" type="search" placeholder="Find a face by name" aria-label="Find a face" value={typeFind} onChange={(e) => setTypeFind(e.target.value)} />
            <div className="dx-formats dx-faces">
              {[...ownFamilies().map((name) => ({ name, kind: 'yours' })), ...GRAPHIC_FONTS.map((f) => ({ name: f.name, kind: String(f.kind) }))]
                .filter((f) => f.name.toLowerCase() !== typeFor.from.toLowerCase() && (!typeFind.trim() || f.name.toLowerCase().includes(typeFind.trim().toLowerCase())))
                .map((f) => (
                  <label key={`${f.kind}:${f.name}`} className="dx-check">
                    <input type="checkbox" checked={typePick.includes(f.name)} disabled={!typePick.includes(f.name) && typePick.length >= 6} onChange={(e) => setTypePick((c) => (e.target.checked ? [...c, f.name].slice(0, 6) : c.filter((x) => x !== f.name)))} />
                    <span>{f.name}</span>
                    <small>{f.kind === 'yours' ? 'your font file' : f.kind}</small>
                  </label>
                ))}
            </div>
            <div className="dx-row dx-end">
              <button type="button" className="dx-btn dx-ghost" onClick={() => setTypeFor(null)}>
                Cancel
              </button>
              <button type="button" className="dx-btn dx-primary" onClick={compareType} disabled={!typePick.length}>
                Make {typePick.length || ''} {typePick.length === 1 ? 'copy' : 'copies'}
              </button>
            </div>
          </div>
        </div>
      )}

      {formatsFor && (
        <div className="dx-modal" role="dialog" aria-label="Other formats" onClick={(e) => e.target === e.currentTarget && setFormatsFor(null)}>
          <div className="dx-modal-box">
            <h3 className="dx-h">Other formats</h3>
            <p className="dx-muted">Each is recomposed for its own shape, not just resized. Afterwards each is measured against the original, and any that is only scaled is said.</p>
            <div className="dx-sets" role="group" aria-label="Sets of formats">
              {FORMAT_SETS.map((set) => (
                <button key={set.id} type="button" className="dx-btn dx-ghost" title={set.note} onClick={() => setChosenFormats(setFormats(set.id, artboardOf(s.doc, formatsFor)?.format))}>
                  {set.name}
                </button>
              ))}
            </div>
            <div className="dx-formats">
              {FORMATS.filter((f) => f.id !== artboardOf(s.doc, formatsFor)?.format).map((f) => (
                <label key={f.id} className="dx-check">
                  <input type="checkbox" checked={chosenFormats.includes(f.id)} onChange={(e) => setChosenFormats((c) => (e.target.checked ? [...c, f.id] : c.filter((x) => x !== f.id)))} />
                  <span>{f.label}</span>
                  <small>{sizeLabel(f)}</small>
                </label>
              ))}
            </div>
            <div className="dx-row dx-end">
              <button type="button" className="dx-btn dx-ghost" onClick={() => setFormatsFor(null)}>
                Cancel
              </button>
              <button type="button" className="dx-btn dx-primary" onClick={() => void adapt()} disabled={!chosenFormats.length}>
                Make {chosenFormats.length || ''} {chosenFormats.length === 1 ? 'artboard' : 'artboards'}
              </button>
            </div>
          </div>
        </div>
      )}

      {tool ? (
        <ToolDrawer tool={tool} onClose={() => setTool(null)} wide={tool === 'exchange'}>
          {tool === 'exchange' ? (
            <ExchangePanel
              tab={exTab}
              onTab={setExTab}
              state={s}
              current={() => cur.current.design!}
              name={project.name}
              selection={{ artboard: sel.artboard, element: selPick && sel.artboard ? { id: selPick.id, label: labelOf({ id: selPick.id, tag: selPick.tag, text: selPick.text, classes: selPick.classes, style: '' }), box: selPick.box } : null }}
              assets={assets}
              assetsNow={assetsNow}
              shared={shared}
              sharedFonts={sharedFonts}
              linkedSystem={systemRec.current}
              parse={parseHtml}
              dropped={dropped}
              onApply={update}
              onMade={(ids) => setSel({ artboard: ids[ids.length - 1] ?? null, element: null })}
              onOpenProject={(name, state) => (onOpenProject ? onOpenProject(name, state) : setError('This bundle can be opened as a project from Palette’s home.'))}
              onMotion={(kind, ids) => void doExport(kind, ids)}
            />
          ) : null}
          {tool === 'preflight' ? (
            <PreflightPanel
              items={pf.items}
              running={pf.running}
              at={pf.at}
              names={Object.fromEntries(s.doc.artboards.map((a) => [a.id, a.name]))}
              busy={!!busy}
              onRun={() => void runPreflight()}
              onShow={(ab, el) => showElement(ab, el)}
              onFix={(it) => {
                showElement(it.artboard, it.element);
                void ask(`${it.text}${it.fix ? ` ${it.fix}.` : ''} Fix this, and change nothing else.`, { target: { artboard: it.artboard, element: it.element } });
              }}
            />
          ) : null}
          {tool === 'procedural' ? (
            <ProceduralPanel
              key={`${sel.artboard ?? ''}:${sel.element ?? ''}`}
              tokens={s.doc.tokens}
              artboard={selArtboard ? { id: selArtboard.id, name: selArtboard.name, width: selArtboard.width, height: selArtboard.height, locked: !!selArtboard.locked } : null}
              target={selArtboard && sel.element ? { id: sel.element, box: pick && pick.id === sel.element ? pick.box : null, spec: genOf(selArtboard.html, sel.element, parseHtml) } : null}
              onPlace={(spec, where, layer) => {
                const a = selArtboard;
                if (!a || a.locked) return;
                if (layer === 'back' && (a.locks ?? []).length) return tell(`“${a.name}” has protected elements: a pattern behind the work changes how its root is layered. Place it over the work, or release them first.`);
                const at = where === 'element' && pick?.box ? pick.box : { x: 0, y: 0, w: a.width, h: a.height };
                const r = placeGenerated(a.html, spec, at, layer, parseHtml);
                if (!r) return tell('The pattern could not be placed on this artboard.');
                setArtboards((list) => list.map((x) => (x.id === a.id ? { ...x, html: r.html } : x)), `Placed a ${GENERATORS.find((g) => g.kind === spec.kind)?.label.toLowerCase() ?? 'pattern'} on “${a.name}”`);
                setSel({ artboard: a.id, element: r.id });
              }}
              onRedraw={(spec) => {
                const a = selArtboard;
                if (!a || !sel.element || a.locked) return;
                const html = redrawGenerated(a.html, sel.element, spec, parseHtml);
                if (!html) return;
                setArtboards((list) => list.map((x) => (x.id === a.id ? { ...x, html } : x)), `Redrew the pattern on “${a.name}”`);
              }}
            />
          ) : null}
          {tool === 'batch' ? (
            <div className="dx-tool">
              <p className="dx-tool-lede">One piece in many formats at once, each composed for its own shape. Select an artboard, then choose its formats; afterwards each new format is measured against it.</p>
              <button type="button" className="dx-btn dx-primary" disabled={!sel.artboard || !!busy} onClick={() => sel.artboard && (setChosenFormats([]), setFormatsFor(sel.artboard))}>
                {sel.artboard ? `Choose formats for “${artboardOf(s.doc, sel.artboard)?.name ?? ''}”` : 'Select an artboard first'}
              </button>
              {batchCheck ? (
                <ul className="dx-batch">
                  {batchCheck.results.map((r) => (
                    <li key={r.id} className={r.scaled ? 'is-scaled' : 'is-ok'}>
                      <span>{r.text}</span>
                      {r.scaled ? (
                        <button type="button" className="dx-link" disabled={!!busy} onClick={() => void ask(r.ask, { target: { artboard: r.id, element: null } })}>
                          Recompose it
                        </button>
                      ) : null}
                      <button type="button" className="dx-link" onClick={() => showElement(r.id, null)}>
                        Show
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
          {tool === 'remix' ? (
            <RemixPanel
              picked={picked}
              selection={remixSel}
              target={selArtboard ? { id: selArtboard.id, name: selArtboard.name, locked: !!selArtboard.locked } : null}
              busy={!!busy}
              onAdd={() => {
                if (!remixSel || !selArtboard) return;
                if (picked.some((x) => x.artboard === remixSel.artboard && x.element === remixSel.element)) return;
                setPicked((list) => [...list, { ...remixSel, artboardName: selArtboard.name, ...(selPick ? { w: Math.round(selPick.box.w), h: Math.round(selPick.box.h) } : {}) }].slice(-6));
              }}
              onRemove={(i) => setPicked((list) => list.filter((_, n) => n !== i))}
              onPlace={remixPlace}
              onRemix={remix}
            />
          ) : null}
          {tool === 'references' ? (
            <ReferencesPanel
              pictures={allAssets().map((a) => ({ id: a.id, name: a.name, src: assets.get(a.id) ?? null }))}
              notes={s.memory.references ?? []}
              close={refClose}
              busy={!!busy}
              onChange={onReference}
              onAdd={(files) => void addReferences(files)}
              onRework={reworkClose}
            />
          ) : null}
          {tool === 'collections' ? (
            <CollectionPanel
              items={kept}
              can={{ type: !!selType, element: !!(selArtboard && sel.element), palette: paletteNow().length > 0, composition: !!selArtboard }}
              busy={!!busy}
              onSave={saveToCollection}
              onApply={applyItem}
              onGive={(item) => give(item.id, item.name, itemMaterial(item))}
              onRename={(item, name) => keepItem({ ...item, name: name.slice(0, 80) }, `Renamed it “${name.slice(0, 80)}”.`)}
              onDelete={(item) => {
                setKept((k) => k.filter((x) => x.id !== item.id));
                void deleteKept('collection', item.id);
              }}
            />
          ) : null}
          {tool === 'vector' ? (
            <VectorPanel
              target={{ artboard: selArtboard ? { id: selArtboard.id, name: selArtboard.name, locked: !!selArtboard.locked } : null, element: selArtboard && sel.element ? { id: sel.element, tag: selPick?.tag ?? elementFacts(selArtboard.html, sel.element, parseHtml)?.tag ?? '', box: selPick?.box ? { w: selPick.box.w, h: selPick.box.h } : null } : null, drawing: selArtboard ? drawingOf(selArtboard.html, sel.element) : null }}
              colours={coloursOf(s.doc.tokens).length ? coloursOf(s.doc.tokens) : paletteNow()}
              pair={{ a: vpair.a, b: vpair.b }}
              busy={!!busy}
              onInsert={vectorInsert}
              onEdit={vectorEdit}
              onOffset={vectorOffset}
              onPair={vectorPair}
              onBoolean={vectorBoolean}
              onMask={vectorMask}
            />
          ) : null}
          {tool === 'mockups' ? (
            <MockupsPanel
              artboard={selArtboard ? { id: selArtboard.id, name: selArtboard.name } : null}
              load={loadMockupArt}
              onDownload={(blob, name) => download(blob, `${fileName(name)}.png`)}
              onAll={async (files) => {
                const { default: JSZip } = await import('jszip');
                const z = new JSZip();
                for (const f of files) z.file(`${fileName(f.name)}.png`, f.blob);
                download(await z.generateAsync({ type: 'blob' }), `${fileName(selArtboard?.name ?? project.name)}-mockups.zip`);
                tell(`${files.length} mockups in one ZIP. Each is a drawn mockup, and says so in its corner.`);
              }}
            />
          ) : null}
          {tool === 'handoff' ? <HandoffPanel doc={s.doc} parse={parseHtml} selected={sel.artboard} working={handing} onDownload={(ids) => void downloadHandoff(ids)} /> : null}
          {tool === 'review' ? (
            <ReviewPanel
              rounds={rounds}
              status={reviewSaid}
              artboards={s.doc.artboards.map((a) => ({ id: a.id, name: a.name }))}
              selected={sel.artboard}
              busy={!!busy}
              sharing={sharing}
              lit={litNote}
              onActive={setActiveRound}
              onShare={(ids, message) => void shareForReview(ids, message)}
              onRefresh={() => void loadReviews()}
              onClose={(r, close) => void reviewCall('PATCH', { id: r.id, close })}
              onReset={(r) => void reviewCall('PATCH', { id: r.id, reset: true }).then((j) => j && setReviewSaid(`Round ${r.round} has a new link: the old one no longer opens it.`))}
              onDelete={(r) => void reviewCall('DELETE', {}, `?id=${encodeURIComponent(r.id)}`)}
              onResolve={(r, n, resolved, reply) => void reviewCall('PATCH', { id: r.id, note: n.id, resolved, ...(reply ? { reply } : {}) })}
              onShow={showNote}
              onApply={(r, n) => void applyRevision(r, n)}
              onHold={(r, n) => void holdApproval(r, n)}
            />
          ) : null}
          {tool === 'memory' ? (
            <MemoryPanel
              entries={memory}
              company={company?.id ?? null}
              projectMode={projectMode}
              onProjectMode={(m) => void changeProjectMode(m)}
              links={links}
              onLoadLinks={loadLinks}
              onLink={(id) => void linkLogos(id)}
              onUnlink={(id) => void unlinkWork(id)}
              onAdd={(kind, text) => remember(kind, text, project.name, { words: 'person' })}
              onEdit={(e, text) => void editMemory(e, { text })}
              onMute={(e) => void editMemory(e, { muted: !e.muted })}
              onForget={(e) => void forgetMemory(e)}
            />
          ) : null}
        </ToolDrawer>
      ) : null}
      {pathEdit ? (
        <PathEditor
          d={pathEdit.d}
          viewBox={pathEdit.viewBox}
          context={pathEdit.context}
          fill={pathEdit.fill}
          name={pathEdit.id}
          onClose={() => setPathEdit(null)}
          onApply={(d) => {
            const a = artboardOf(s.doc, pathEdit.artboard);
            if (a && toolEdit(a, setPathD(a.html, pathEdit.id, d, parseHtml), `Edited a path’s nodes on “${a.name}”`, 'The path could not be written back.')) setPathEdit(null);
          }}
        />
      ) : null}
      {branchView && artboardOf(s.doc, branchView) ? (
        <BranchCompare
          branch={artboardOf(s.doc, branchView)!}
          origin={(() => {
            const b = artboardOf(s.doc, branchView)!;
            return b.branch ? artboardOf(s.doc, b.branch.of) ?? null : null;
          })()}
          tokens={s.doc.tokens}
          assets={assets}
          nonce={nonce}
          onAdopt={() => adopt(branchView)}
          onDiscard={() => discard(branchView)}
          onClose={() => setBranchView(null)}
        />
      ) : null}
      {comparing != null && s.versions[comparing] && comparing !== s.at && (
        <CompareModal
          s={s}
          other={comparing}
          assets={assets}
          nonce={nonce}
          selected={sel.artboard}
          onOther={setComparing}
          onOpen={(i) => {
            update((x) => moveTo(x, i));
            setComparing(null);
          }}
          onRestore={(id) => {
            const from = comparing;
            update((x) => restoreArtboard(x, from, id));
            setComparing(null);
            const back = s.versions[from]?.doc.artboards.find((a) => a.id === id);
            tell(`Brought back from v${from + 1}${back?.state === 'approved' ? ', approved and locked as it was there' : ''}. Everything else is as it was.`);
          }}
          onClose={() => setComparing(null)}
        />
      )}

      {presenting != null && s.doc.artboards[presenting] && <Present doc={s.doc} at={presenting} assets={assets} nonce={nonce} onAt={setPresenting} />}
    </div>
  );
}

/** An artboard that moves: its length, a moment of it, and what it can be exported as (each said for what it is). */
function Motion({ a, busy, canRecord, onTime, onLength, onExport }: { a: DesignArtboard; busy: boolean; canRecord: string | null; onTime: (t: number | null) => void; onLength: (seconds: number) => void; onExport: (k: 'video' | 'frames' | 'html') => void }) {
  const length = a.seconds ?? 4;
  const [t, setT] = useState(length);
  return (
    <>
      <h4 className="dx-sub">Motion</h4>
      <div className="dx-row">
        <label className="dx-field dx-grow">
          <span>
            Moment — {t.toFixed(1)} s of {length} s
          </span>
          <input
            type="range"
            min={0}
            max={length}
            step={0.1}
            value={t}
            aria-label="Moment"
            onChange={(e) => {
              const v = Number(e.target.value);
              setT(v);
              onTime(v);
            }}
          />
        </label>
        <button
          type="button"
          className="dx-btn"
          onClick={() => {
            setT(0);
            onTime(null);
          }}
        >
          Play
        </button>
      </div>
      <label className="dx-field dx-wide">
        <span>Length (seconds)</span>
        <input type="number" min={0.5} max={60} step={0.5} defaultValue={length} aria-label="Length in seconds" onBlur={(e) => Number(e.target.value) >= 0.5 && Number(e.target.value) !== length && onLength(Math.min(60, Math.round(Number(e.target.value) * 10) / 10))} />
      </label>
      <div className="dx-row">
        <button type="button" className="dx-btn" disabled={busy || !canRecord} onClick={() => onExport('video')} title={canRecord ? undefined : 'This browser cannot record video'}>
          Video ({canRecord ? (canRecord.startsWith('video/mp4') ? 'MP4' : 'WebM') : 'not here'})
        </button>
        <button type="button" className="dx-btn" disabled={busy} onClick={() => onExport('frames')}>
          Frames (ZIP)
        </button>
        <button type="button" className="dx-btn" disabled={busy} onClick={() => onExport('html')}>
          HTML
        </button>
      </div>
      <p className="dx-muted dx-small">
        The video is recorded in this browser from the design itself, frame by frame, with no sound{canRecord ? (canRecord.startsWith('video/mp4') ? '.' : ' — as WebM, which this browser records; MP4 and GIF are not made here.') : '. This browser cannot record one: export the frames, or the HTML, which plays as designed.'} What moves is the CSS on the artboard; animation inside an SVG (SMIL) is not drawn in exports.
      </p>
    </>
  );
}

function Present({ doc, at, assets, nonce, onAt }: { doc: DesignDoc; at: number; assets: ReadonlyMap<string, string>; nonce: string; onAt: (i: number | null) => void }) {
  const a = doc.artboards[at];
  const frame = useRef<HTMLIFrameElement>(null);
  const proto = useMemo(() => doc.artboards.some((x) => /\sdata-go="/.test(x.html)), [doc.artboards]);
  // a click on something that leads to another artboard (said by the frame it was clicked in, and only that frame)
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      const m = e.data;
      if (!m || typeof m !== 'object') return;
      // (a key pressed while the keyboard is in the frame moves the presentation as it does outside it)
      if (m.sx === 'key') {
        if (m.key === 'Escape') onAt(null);
        else if (m.key === 'ArrowRight' || m.key === ' ') onAt(Math.min(doc.artboards.length - 1, at + 1));
        else if (m.key === 'ArrowLeft') onAt(Math.max(0, at - 1));
        return;
      }
      if (m.sx !== 'go' || typeof m.to !== 'string') return;
      const i = doc.artboards.findIndex((x) => x.id === m.to);
      if (i >= 0) onAt(i);
    };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, [at, doc.artboards, onAt]);
  const [size, setSize] = useState({ w: typeof window !== 'undefined' ? window.innerWidth : 1200, h: typeof window !== 'undefined' ? window.innerHeight : 800 });
  useEffect(() => {
    const r = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', r);
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onAt(null);
      else if (e.key === 'ArrowRight' || e.key === ' ') onAt(Math.min(doc.artboards.length - 1, at + 1));
      else if (e.key === 'ArrowLeft') onAt(Math.max(0, at - 1));
    };
    window.addEventListener('keydown', k);
    return () => {
      window.removeEventListener('resize', r);
      window.removeEventListener('keydown', k);
    };
  }, [at, doc.artboards.length, onAt]);
  const k = Math.min((size.w - 80) / a.width, (size.h - 100) / a.height);
  const page = useMemo(() => frameDoc(a, doc.tokens, { parse: parseHtml, nonce, assets, interactive: false, walk: true }), [a, doc.tokens, nonce, assets]);
  return (
    <div className="dx-present" role="dialog" aria-label="Presentation">
      <div className="dx-present-board" style={{ width: a.width * k, height: a.height * k }}>
        <iframe ref={frame} title={a.name} sandbox="allow-scripts" srcDoc={page} style={{ width: a.width, height: a.height, transform: `scale(${k})`, transformOrigin: '0 0' }} />
      </div>
      <div className="dx-present-bar">
        <button type="button" onClick={() => onAt(Math.max(0, at - 1))} disabled={at === 0}>
          ←
        </button>
        <span>
          {a.name} · {at + 1} / {doc.artboards.length}
        </span>
        <button type="button" onClick={() => onAt(Math.min(doc.artboards.length - 1, at + 1))} disabled={at === doc.artboards.length - 1}>
          →
        </button>
        {moves(a) ? (
          <button type="button" onClick={() => frame.current?.contentWindow?.postMessage({ sx: 'play' }, '*')}>
            Play again
          </button>
        ) : null}
        <button type="button" onClick={() => onAt(null)}>
          Close
        </button>
        {proto ? <em className="dx-present-note">A click-through of designed screens — not a working product.</em> : null}
      </div>
    </div>
  );
}

/** A picture's pixels, decoded in the browser and drawn at most `max` pixels on its longer side (null when it cannot be). */
async function blobPixels(blob: Blob, max = 0): Promise<{ data: Uint8ClampedArray; width: number; height: number } | null> {
  try {
    return drawnPixels(await createImageBitmap(blob), max);
  } catch {
    return null;
  }
}

/** The same, from a data address (an <img> decodes it: no request is made). */
async function srcPixels(src: string, max = 0): Promise<{ data: Uint8ClampedArray; width: number; height: number } | null> {
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    return drawnPixels(img, max);
  } catch {
    return null;
  }
}

function drawnPixels(pic: ImageBitmap | HTMLImageElement, max: number): { data: Uint8ClampedArray; width: number; height: number } | null {
  const w0 = 'naturalWidth' in pic ? pic.naturalWidth : pic.width;
  const h0 = 'naturalHeight' in pic ? pic.naturalHeight : pic.height;
  if (!w0 || !h0) return null;
  const k = max && Math.max(w0, h0) > max ? max / Math.max(w0, h0) : 1;
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w0 * k));
  c.height = Math.max(1, Math.round(h0 * k));
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(pic, 0, 0, c.width, c.height);
  const d = ctx.getImageData(0, 0, c.width, c.height);
  return { data: d.data, width: c.width, height: c.height };
}
