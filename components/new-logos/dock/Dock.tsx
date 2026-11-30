'use client';
// components/new-logos/dock/Dock.tsx — THE NAVIGATION DOCK: a narrow column of icons at the left edge, for finding
// one's way, never a list of past conversations. Each icon opens one small panel beside it, over the canvas: the
// canvas keeps its size, place, camera and zoom. One panel at a time; it closes on a click elsewhere, on Escape, or on
// its icon again (the outline stays open while things on the canvas are chosen, so it can show what is selected).
// Everything here can also be asked for in words, in the Omnibox; the dock is a convenience, never the only way.
//
// Immersive: the dock can be hidden (Ctrl/Cmd+\, the Settings panel, or "hide the navigation dock"); a small handle at
// the left edge brings it back, and the choice is remembered on this device.

import { useEffect, useRef, type ReactNode } from 'react';
import { usePrefs } from '../living/prefs';
import { useSources } from '../sources/state';
import { AccountPanel, CreatePanel, SavedPanel, SearchPanel, SettingsPanel, WorkspacesPanel } from './panels';
import { OutlinePanel } from './Outline';
import { useDock, type DockPanel } from './state';

const P = { width: 18, height: 18, viewBox: '0 0 18 18', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;
export function DockIcon({ panel }: { panel: DockPanel | 'reveal' }) {
  switch (panel) {
    case 'workspaces':
      return (
        <svg {...P}>
          <rect x="2.5" y="2.5" width="5.5" height="5.5" rx="1" />
          <rect x="10" y="2.5" width="5.5" height="5.5" rx="1" />
          <rect x="2.5" y="10" width="5.5" height="5.5" rx="1" />
          <rect x="10" y="10" width="5.5" height="5.5" rx="1" />
        </svg>
      );
    case 'create':
      return (
        <svg {...P}>
          <path d="M9 3.5v11M3.5 9h11" />
        </svg>
      );
    case 'search':
      return (
        <svg {...P}>
          <circle cx="8" cy="8" r="4.75" />
          <path d="m11.5 11.5 3.5 3.5" />
        </svg>
      );
    case 'outline':
      return (
        <svg {...P}>
          <path d="M3 4h7M6 9h8M6 14h8M3 4v10M3 9h1.5M3 14h1.5" />
        </svg>
      );
    case 'sources':
      return (
        <svg {...P}>
          <path d="M4.5 2.5h6l3 3v10h-9z" />
          <path d="M10.5 2.5v3h3M7 9.5h4M7 12h3" />
        </svg>
      );
    case 'saved':
      return (
        <svg {...P}>
          <path d="M5 2.5h8v13l-4-3-4 3z" />
        </svg>
      );
    case 'settings':
      return (
        <svg {...P}>
          <path d="M3 5h12M3 9h12M3 13h12" />
          <circle cx="6.5" cy="5" r="1.5" fill="var(--nl-bg)" />
          <circle cx="11.5" cy="9" r="1.5" fill="var(--nl-bg)" />
          <circle cx="7.5" cy="13" r="1.5" fill="var(--nl-bg)" />
        </svg>
      );
    case 'account':
      return (
        <svg {...P}>
          <circle cx="9" cy="6.5" r="3" />
          <path d="M3.5 15.5c.8-2.8 3-4.3 5.5-4.3s4.7 1.5 5.5 4.3" />
        </svg>
      );
    case 'reveal':
      return (
        <svg {...P} width={14} height={14}>
          <path d="m7 4 5 5-5 5" />
        </svg>
      );
  }
}

export const DOCK_LABEL: Record<DockPanel, string> = {
  workspaces: 'Workspaces',
  create: 'Create',
  search: 'Search',
  outline: 'Outline',
  sources: 'Sources',
  saved: 'Saved',
  settings: 'Settings',
  account: 'Account',
};
const DOCK_HINT: Record<DockPanel, string> = {
  workspaces: 'Workspaces — every objective and space',
  create: 'Create — a workspace, a component, an artifact',
  search: 'Search — across your workspaces and what is in them',
  outline: 'Outline — the structure of this canvas',
  sources: 'Sources — your files and references',
  saved: 'Saved — what you kept: artifacts, knowledge, decisions',
  settings: 'Settings — how the canvas looks and moves',
  account: 'Account',
};
const UPPER: DockPanel[] = ['workspaces', 'create', 'search', 'outline', 'sources', 'saved'];
const LOWER: DockPanel[] = ['settings', 'account'];

function Panel({ panel, children }: { panel: DockPanel; children: ReactNode }) {
  return (
    <div className="nl-dock-panel nl-cv-ui" role="dialog" aria-label={DOCK_LABEL[panel]} data-dock-panel={panel}>
      {children}
    </div>
  );
}

export function Dock() {
  const dock = useDock();
  const { prefs, set } = usePrefs();
  const box = useRef<HTMLDivElement>(null);
  const shown = prefs.dock;
  const panel = dock?.panel ?? null;

  // a click elsewhere, or Escape, closes the panel (the source library closes itself the same way)
  useEffect(() => {
    if (!panel || panel === 'sources' || !dock) return;
    const away = (e: PointerEvent) => {
      const t = e.target as HTMLElement | null;
      if (!t || box.current?.contains(t) || t.closest('[data-dock-keep]')) return;
      // the outline follows the work: choosing things on the canvas, or asking in the Omnibox, keeps it open (a click
      // on the empty canvas, Escape or its icon closes it)
      if (panel === 'outline' && t.closest('.nl-cv-obj, .nl-actbar, .nl-ri, .nl-omni, .nl-rnote, .nl-ctxmenu')) return;
      dock.close();
    };
    // Escape closes the panel first (the topmost layer), and nothing else: a second Escape is the canvas's own
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const t = e.target as HTMLElement | null;
      // a name being typed, or the outline's own menu, takes its Escape first
      if (t?.closest?.('[data-dock-panel] input[data-renaming]') || document.querySelector('.nl-ol-menu')) return;
      e.preventDefault();
      e.stopPropagation();
      dock.close();
    };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', esc, true);
    return () => (document.removeEventListener('pointerdown', away, true), document.removeEventListener('keydown', esc, true));
  }, [panel, dock]);

  // Ctrl/Cmd+\ hides or shows the dock
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === '\\') {
        e.preventDefault();
        set({ dock: !shown });
        if (shown) dock?.close();
      }
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [shown, set, dock]);
  useEffect(() => {
    if (!shown) dock?.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown]);

  if (!dock) return null;
  if (!shown)
    return (
      <button type="button" className="nl-dock-reveal nl-cv-ui" aria-label="Show the navigation dock (Ctrl+\)" title="Show the navigation dock (Ctrl+\)" onClick={() => set({ dock: true })}>
        <DockIcon panel="reveal" />
      </button>
    );
  const button = (p: DockPanel) => (
    <button
      key={p}
      type="button"
      className={`nl-dock-btn${panel === p ? ' is-on' : ''}`}
      aria-label={DOCK_LABEL[p]}
      aria-pressed={panel === p}
      aria-haspopup="dialog"
      data-tip={DOCK_HINT[p]}
      data-dock={p}
      onClick={() => dock.toggle(p)}
    >
      <DockIcon panel={p} />
    </button>
  );
  return (
    <div className="nl-dock-wrap nl-cv-ui" ref={box}>
      <nav className="nl-dock" aria-label="Navigation">
        <div className="nl-dock-group">{UPPER.map(button)}</div>
        <div className="nl-dock-group">{LOWER.map(button)}</div>
      </nav>
      {panel === 'workspaces' ? (
        <Panel panel="workspaces">
          <WorkspacesPanel />
        </Panel>
      ) : panel === 'create' ? (
        <Panel panel="create">
          <CreatePanel />
        </Panel>
      ) : panel === 'search' ? (
        <Panel panel="search">
          <SearchPanel />
        </Panel>
      ) : panel === 'outline' ? (
        <Panel panel="outline">
          <OutlinePanel />
        </Panel>
      ) : panel === 'saved' ? (
        <Panel panel="saved">
          <SavedPanel />
        </Panel>
      ) : panel === 'settings' ? (
        <Panel panel="settings">
          <SettingsPanel />
        </Panel>
      ) : panel === 'account' ? (
        <Panel panel="account">
          <AccountPanel />
        </Panel>
      ) : null}
    </div>
  );
}

/** The source library opens from the dock: the dock's Sources panel is the library itself. */
export function useDockSources() {
  const dock = useDock();
  const { libraryAsk } = useSources();
  return { open: dock?.panel === 'sources', setOpen: (o: boolean) => (o ? dock?.open('sources') : dock?.panel === 'sources' && dock.close()), libraryAsk };
}
