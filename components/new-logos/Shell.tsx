'use client';
// components/new-logos/Shell.tsx — the frame around every signed-in New Logos page: a thin top bar (home, all
// conversations, archive), the navigation dock down the left edge (components/new-logos/dock: workspaces, create,
// search, the canvas's outline, sources, saved work, settings, the account — each a small panel over the canvas), the
// shared state, one place for passing notices, and the focus viewer. No sidebar of conversations and no content page:
// the dock orients, the outline gives the structure, the canvas is where the work is, the Omnibox does everything.

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { NLProvider, useNL } from './state';
import { SourcesProvider } from './sources/state';
import { SourceLibrary } from './sources/Library';
import { SourceViewer } from './sources/Viewer';
import { Glyph } from './ui';
import { DockProvider } from './dock/state';
import { Dock } from './dock/Dock';

function Frame({ children }: { children: ReactNode }) {
  const path = usePathname() ?? '';
  const { notice, say, loadError, setup } = useNL();
  const here = (p: string) => (path === p || path.startsWith(`${p}/`) ? 'page' : undefined);
  return (
    <>
      <header className="nl-top">
        <Link href="/new-logos" className="nl-home" aria-current={path === '/new-logos' ? 'page' : undefined}>
          <Glyph type="home" />
          Home
        </Link>
        <nav className="nl-top-nav" aria-label="Main">
          <Link href="/new-logos/conversations" className="nl-top-link" aria-current={here('/new-logos/conversations')}>
            Conversations
          </Link>
          <Link href="/new-logos/archive" className="nl-top-link" aria-current={here('/new-logos/archive')}>
            Archive
          </Link>
        </nav>
      </header>
      {loadError ? (
        <div className="nl-page" style={{ paddingBottom: 0 }}>
          <div className="nl-notice" role="alert">
            {loadError}
          </div>
        </div>
      ) : null}
      {setup === false ? (
        <div className="nl-page" style={{ paddingBottom: 0 }}>
          <div className="nl-notice" role="status">
            Objectives, questions, knowledge, decisions and artifacts are not available yet: their storage has not been set up on this database.
            Every conversation is available and works as usual.
          </div>
        </div>
      ) : null}
      {children}
      <Dock />
      <SourceLibrary />
      <SourceViewer />
      <div aria-live="polite" className={notice ? '' : 'nl-sr'}>
        {notice ? (
          <div className="nl-toast" role="status">
            <span>{notice}</span>
            <button type="button" onClick={() => say(null)}>
              Dismiss
            </button>
          </div>
        ) : null}
      </div>
    </>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  return (
    <NLProvider>
      <SourcesProvider>
        <DockProvider>
          <Frame>{children}</Frame>
        </DockProvider>
      </SourcesProvider>
    </NLProvider>
  );
}
