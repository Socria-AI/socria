'use client';
// components/new-logos/StudyPage.tsx — what the study is, what taking part means, and joining or leaving it.
// Plain and complete before anyone agrees; no claim that any version is better (that is what is not yet known).

import { useState } from 'react';
import { useNL } from './state';
import { Crumbs } from './ui';
import { useStudy } from './study';
import { CONDITION_WORD } from '@/lib/new-logos/study';

export function StudyPage() {
  const { nodes } = useNL();
  const { state, join, leave } = useStudy();
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const run = async (f: () => Promise<{ ok: boolean; error?: string }>, done: string) => {
    setBusy(true);
    const r = await f();
    setBusy(false);
    setSaid(r.ok ? done : r.error ?? 'That could not be done.');
  };
  return (
    <main className="nl-page is-narrow">
      <Crumbs nodes={nodes} at={null} current="Taking part in a study" />
      <div className="nl-head">
        <h1 className="nl-title">Taking part in a study</h1>
        <p className="nl-sub">A study of how people reason with different kinds of interface. Whether one kind helps more than another is not known yet: finding out is what the study is for.</p>
      </div>
      <section className="nl-study">
        <h2 className="nl-study-h">What happens</h2>
        <p>
          You are given one of three versions of the workspace, chosen when you join and the same on every visit: {CONDITION_WORD.conversation.toLowerCase()}; {CONDITION_WORD.static.toLowerCase()} but not change; or {CONDITION_WORD.interactive.toLowerCase()}. Everything else is the same.
        </p>
        <h2 className="nl-study-h">What is recorded</h2>
        <p>
          The kinds of action you take (for example, asking a question, comparing two scenarios, undoing a change), when you take them, and how long a task takes. Never what you write, what the assistant writes, or what your workspaces hold.
        </p>
        <h2 className="nl-study-h">Your choice</h2>
        <p>Taking part is voluntary. You can leave at any time here: leaving deletes what was recorded for the study and puts you back in the usual workspace. Deleting your account deletes it too, and exporting your data includes it.</p>
        {!state.running ? (
          <p className="nl-hint">The study is not running at the moment.</p>
        ) : state.taking ? (
          <div className="nl-study-now">
            <p>
              You are taking part. Your version: <strong>{state.condition ? CONDITION_WORD[state.condition] : '—'}</strong>.
            </p>
            <button type="button" className="nl-btn" disabled={busy} onClick={() => void run(leave, 'You have left the study. What was recorded for it has been deleted.')}>
              Leave the study
            </button>
          </div>
        ) : (
          <div className="nl-study-now">
            <button type="button" className="nl-btn is-primary" disabled={busy} onClick={() => void run(join, 'You are taking part. Thank you.')}>
              Take part
            </button>
          </div>
        )}
        {said ? (
          <p className="nl-hint" role="status">
            {said}
          </p>
        ) : null}
      </section>
    </main>
  );
}
