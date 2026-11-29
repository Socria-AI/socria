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
  type DesignState,
} from '@/lib/ux-v0/design/doc';
import { applyHandEdit, elementFacts, labelOf, type HandEdit } from '@/lib/ux-v0/design/elements';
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
import { facesFor } from '@/lib/ux-v0/design/frame';
import { addUpload } from '../uploads';
import { Canvas, fitView, type ElementPick, type FrameEvent, type View } from './Canvas';
import { Inspector } from './Inspector';
import { Chat } from './Chat';
import { CompareModal, HistoryPanel } from './Versions';
import { assetData, brandOf, browserBench, deckFact, parseHtml, routeTransport, type BrandContext, shownPicture } from './runtime';
import './design.css';

type Busy = { phase: 'writing' | 'looking' | 'fixing' | 'reviewing'; say: string; started: number } | null;

const withDesign = (p: DesignProject): DesignProject => (p.design ? p : { ...p, medium: 'design', design: emptyState('graphic', undefined, p.intent ?? '') });

export function DesignWorkspace({ initial, signedIn, onExit, startIntent, onBrand }: { initial: DesignProject; signedIn: boolean; onExit: () => void; startIntent?: string; /** draw a design system out of what is approved here (the Design System Manager's import, from this project) */ onBrand?: () => void }) {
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
  useEffect(() => {
    let live = true;
    const files = [...(brand?.fonts ?? []), ...(company ? company.library.filter((i) => i.asset.kind === 'font' && !i.retired).map((i) => i.asset) : [])];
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
      if (!live) return;
      setOwnFonts(out);
      setFontsKey(out.map((f) => `${f.family}:${f.weight}:${f.italic ? 'i' : 'n'}`).join(','));
    })();
    return () => {
      live = false;
    };
  }, [brand, company]);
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

  const ask = useCallback(
    async (words: string, o: { selection?: boolean; picture?: boolean; target?: { artboard: string; element: string | null }; finding?: string } = {}) => {
      if (abort.current) return;
      const st = cur.current.design!;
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
      const wanted = [...new Set([...fresh.current.slice().reverse(), ...named.map((x) => x.id), ...pointed.map((x) => x.id)])].filter((id) => pool.some((x) => x.id === id)).slice(0, 2);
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
      const out = await runRequest(before, { words, selection, answering, system: brand ? { name: brand.name, rules: brand.rules } : null, withPicture: !!selection && (o.picture ?? looky), company: more.company, library: more.library, engine, ...(shownNow.length ? { shown: shownNow } : {}) }, transport, bench, {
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
      // a finding is applied when something was really changed for it
      if (o.finding && out.kind === 'done' && (out.applied.touched.length || out.applied.tokensChanged)) update((x) => markFinding(x, o.finding!, 'applied'));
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
  const menu = (id: string, action: 'duplicate' | 'delete' | 'variations' | 'export') => {
    const a = artboardOf(s.doc, id);
    if (!a) return;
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
  const adapt = () => {
    const a = artboardOf(s.doc, formatsFor);
    setFormatsFor(null);
    if (!a || !chosenFormats.length) return;
    const list = chosenFormats.map((id) => formatOf(id)).filter(Boolean).map((f) => `${f!.label} (format="${f!.id}")`);
    void ask(`Adapt “${a.name}” to ${list.join(', ')}: one new artboard each, in one group beside it, each recomposed for its own shape — the same idea, words, palette and type, not just resized.`, { selection: false });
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
    if (a) tell(`“${a.name}” is approved and locked. This version is kept in the history for good.`);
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

  return (
    <div className="dx sb">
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
            <button type="button" className="dx-btn" onClick={() => setExportMenu((m) => !m)} disabled={!count || !!exporting} aria-expanded={exportMenu}>
              {exporting || 'Export'}
            </button>
            {exportMenu && (
              <div className="dx-menu" role="menu" aria-label="Export everything">
                {(() => {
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
                })()}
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
            control={control}
            guides={guides}
            fontsKey={fontsKey}
          />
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
            <p className="dx-muted">Each is recomposed for its own shape, not just resized.</p>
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
              <button type="button" className="dx-btn dx-primary" onClick={adapt} disabled={!chosenFormats.length}>
                Make {chosenFormats.length || ''} {chosenFormats.length === 1 ? 'artboard' : 'artboards'}
              </button>
            </div>
          </div>
        </div>
      )}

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
