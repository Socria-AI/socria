'use client';
// components/new-logos/dock/state.tsx — THE DOCK'S STATE: which panel is open (one at a time, or none), what was asked
// of it (a search, a filter), and the link the open workspace gives it: its outline, what is selected, and how to act
// on it. The workspace keeps its own state and engine; the dock only reads the outline it is given and asks the
// workspace to act (every change goes through the workspace's operation engine, so it is validated, saved and undone
// like any other).

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import type { OutlineNode } from '@/lib/new-logos/outline';

export type DockPanel = 'workspaces' | 'create' | 'search' | 'outline' | 'sources' | 'saved' | 'settings' | 'account';
export const DOCK_PANELS: readonly DockPanel[] = ['workspaces', 'create', 'search', 'outline', 'sources', 'saved', 'settings', 'account'];

/** What the outline asks the workspace to do. */
export type OutlineAction =
  | { do: 'locate'; ref: string; refs?: string[] }
  | { do: 'select'; ref: string }
  | { do: 'rename'; ref: string; name: string }
  | { do: 'regroup'; refs: string[]; into: string | null }
  | { do: 'pin' | 'unpin'; ref: string }
  | { do: 'collapse' | 'expand' | 'ungroup'; ref: string }
  | { do: 'inspect'; ref: string }
  | { do: 'remove'; ref: string }
  /** a concept kept for later, taken up: explored beside what it belongs to */
  | { do: 'explore'; concept: string; near?: string };

/** The open workspace, as the dock sees it. */
export interface CanvasLink {
  key: string;
  title: string;
  outline: OutlineNode;
  selection: readonly string[];
  /** the group each object or group sits in directly (for "take it out of its group") */
  groupOf: (ref: string) => string | null;
  act: (a: OutlineAction) => void;
  /** make a component of a kind on this canvas, where the person is looking */
  make: (kind: string) => void;
}

interface DockCtx {
  panel: DockPanel | null;
  open: (p: DockPanel, ask?: { query?: string; filter?: string }) => void;
  close: () => void;
  toggle: (p: DockPanel) => void;
  /** what the last opening asked for (a search's words, the Saved panel's filter) */
  ask: { panel: DockPanel; query?: string; filter?: string; nonce: number } | null;
  canvas: CanvasLink | null;
  setCanvas: (c: CanvasLink | null) => void;
}

const Ctx = createContext<DockCtx | null>(null);

export function DockProvider({ children }: { children: ReactNode }) {
  const [panel, setPanel] = useState<DockPanel | null>(null);
  const [ask, setAsk] = useState<DockCtx['ask']>(null);
  const [canvas, setCanvas] = useState<CanvasLink | null>(null);
  const open = useCallback((p: DockPanel, a?: { query?: string; filter?: string }) => {
    setPanel(p);
    setAsk({ panel: p, ...(a ?? {}), nonce: Date.now() });
  }, []);
  const close = useCallback(() => setPanel(null), []);
  const toggle = useCallback((p: DockPanel) => setPanel((cur) => (cur === p ? null : p)), []);
  const value = useMemo(() => ({ panel, open, close, toggle, ask, canvas, setCanvas }), [panel, open, close, toggle, ask, canvas]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** The dock, where there is one (every signed-in page has it). */
export const useDock = (): DockCtx | null => useContext(Ctx);
