// lib/ux-v0/exchange/agents.ts — the coding agents a design can be handed to, and how each is told about it.
//
// THERE IS NO DIRECT CONNECTION. No coding agent offers Palette an API to receive a project and start work, so none is
// pretended: a handoff is a package of files any agent can read, plus, for each agent named here, the file it reads by
// itself when it starts in a folder (Claude Code reads CLAUDE.md; Codex reads AGENTS.md), the prompt to give it, and the
// command that starts it — the agent's own command-line tool, run by the person, on their machine.
//
// Adding an agent is adding an entry: its name, the file it reads on start (if any), how to start it, and anything its
// instructions should say differently. The package builder (agent.ts) is the same for all.

export type AgentId = 'claude-code' | 'codex' | 'generic';

export interface AgentTarget {
  id: AgentId;
  name: string;
  /** one line for the person choosing */
  note: string;
  /** the file the agent reads by itself when started in a folder (absent: the person points it at the handoff) */
  startFile?: 'CLAUDE.md' | 'AGENTS.md';
  /** how to start it in the unpacked folder, as the person would type it (absent: no command-line tool assumed) */
  command?: (promptFile: string) => string;
  /** where its own documentation says how to install it */
  docs?: string;
  /** what its instructions add, as lines of Markdown */
  extra: string[];
}

export const AGENTS: readonly AgentTarget[] = [
  {
    id: 'claude-code',
    name: 'Claude Code',
    note: 'Anthropic’s coding agent, in your terminal or editor. It reads CLAUDE.md on start, which points it here.',
    startFile: 'CLAUDE.md',
    command: (f) => `claude "$(cat ${f})"`,
    docs: 'https://code.claude.com/docs/en/overview',
    extra: [
      'Begin in plan mode: read this file and the previews, then propose the plan before writing code.',
      'If you work inside an existing repository, copy this folder into it (for example as `design/palette-handoff/`) and keep CLAUDE.md’s pointer to it in the repository’s own CLAUDE.md.',
    ],
  },
  {
    id: 'codex',
    name: 'OpenAI Codex',
    note: 'OpenAI’s coding agent (the Codex CLI, IDE extension or cloud). It reads AGENTS.md on start, which points it here.',
    startFile: 'AGENTS.md',
    command: (f) => `codex "$(cat ${f})"`,
    docs: 'https://github.com/openai/codex',
    extra: [
      'Work in small, reviewable steps and run the project’s own checks after each.',
      'If you work inside an existing repository, copy this folder into it and add a line to its AGENTS.md pointing to `PALETTE_HANDOFF.md`.',
    ],
  },
  {
    id: 'generic',
    name: 'Another coding agent',
    note: 'Any assistant that can read files: give it this folder and the prompt.',
    extra: ['Read every file this one points to before writing code; the package is self-contained and needs no network access except for Google Fonts.'],
  },
];

export const agentOf = (id: string): AgentTarget => AGENTS.find((a) => a.id === id) ?? AGENTS[AGENTS.length - 1];

export const STACKS = [
  { id: 'match', name: 'Match the existing project', note: 'Use the framework and styling the destination project already uses.' },
  { id: 'html', name: 'HTML and CSS', note: 'Static pages, no framework.' },
  { id: 'react', name: 'React', note: 'React components with CSS (or CSS modules).' },
  { id: 'next', name: 'Next.js', note: 'A Next.js app (App Router), CSS or CSS modules.' },
  { id: 'tailwind', name: 'Tailwind CSS', note: 'Utility classes, with the theme from TOKENS/tailwind.theme.js.' },
] as const;
export type StackId = (typeof STACKS)[number]['id'];
export const stackOf = (id: string) => STACKS.find((s) => s.id === id) ?? STACKS[0];
