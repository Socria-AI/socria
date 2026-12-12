'use client';
// components/ux-v0/design/Tools.tsx — the tools beside the canvas, in one drawer, one at a time.
//
// The workspace stays the conversation, the canvas and the inspector; what is needed only sometimes — checking
// everything before export, making many formats at once, a pattern, a mockup, a collection, what SocriaUX has learnt
// of your taste, references, a handoff for developers, a review with others — opens here, beside the work, and
// closes again. Each tool acts on the same design: nothing is a separate application.

import type { ReactNode } from 'react';

export type Tool = 'preflight' | 'batch' | 'procedural' | 'vector' | 'mockups' | 'collections' | 'memory' | 'references' | 'remix' | 'handoff' | 'review' | 'exchange';

export const TOOLS: readonly { id: Tool; name: string; note: string }[] = [
  { id: 'preflight', name: 'Preflight', note: 'Check every artboard before it leaves: typefaces, overlaps, pictures, accessibility, export.' },
  { id: 'procedural', name: 'Patterns & textures', note: 'Generate original patterns, textures and parametric artwork in this design’s colours.' },
  { id: 'vector', name: 'Vector & shapes', note: 'Shapes, Bézier nodes and handles, joining and cutting paths, masks — on the artboard itself.' },
  { id: 'mockups', name: 'Mockups', note: 'The artboard on a phone, a laptop, packaging, clothing, signage and print — drawn, in perspective.' },
  { id: 'batch', name: 'Formats at once', note: 'One piece in many formats, each composed for its shape — and checked that none is only scaled.' },
  { id: 'remix', name: 'Remix', note: 'Pick elements from different artboards and have them composed into something new.' },
  { id: 'references', name: 'References', note: 'Pictures you bring for inspiration: say what you like in each, and it is translated — never copied.' },
  { id: 'collections', name: 'Collection', note: 'Your type treatments, palettes, elements and compositions, kept across projects to use again.' },
  { id: 'memory', name: 'Creative memory', note: 'What SocriaUX has learnt of your taste, whole: edit, mute or forget any of it.' },
  { id: 'handoff', name: 'Developer handoff', note: 'Tokens, a page and spec per artboard, components in React, HTML and CSS, pictures and faces — one package for developers.' },
  { id: 'exchange', name: 'Import, export & hand off', note: 'Bring in pictures, PDFs, fonts, web pages, tokens and projects; export every format; package the design for a coding agent.' },
  { id: 'review', name: 'Review', note: 'Share for review: others pin comments, ask for changes and approve each decision; it all comes back here.' },
];

export const toolName = (t: Tool): string => TOOLS.find((x) => x.id === t)?.name ?? 'Tool';

export function ToolDrawer({ tool, onClose, children, wide }: { tool: Tool; onClose: () => void; children: ReactNode; /** a tool that shows previews side by side */ wide?: boolean }) {
  return (
    <aside className={`dx-drawer${wide ? ' is-wide' : ''}`} aria-label={toolName(tool)}>
      <header className="dx-drawer-head">
        <b>{toolName(tool)}</b>
        <button type="button" className="dx-btn dx-ghost" onClick={onClose} aria-label={`Close ${toolName(tool)}`}>
          Close
        </button>
      </header>
      <div className="dx-drawer-body">{children}</div>
    </aside>
  );
}
