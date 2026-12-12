'use client';

// Settings → Data & Privacy.
//
// Four irreversible-ish actions and one explanation, in the order someone
// actually needs them: understand what is held, take a copy, remove the part
// they did not expect, then remove everything.
//
// The explanation comes FIRST and is not collapsed behind a link, because the
// memory Socria keeps is the thing people are most surprised by; a delete
// button for something you did not know existed is not really a choice.

import { useEffect, useState } from 'react';
import { clearLocalMemory, clearSocriaLocalData } from '@/lib/local-data';

type Busy = null | 'export' | 'memory' | 'account';

export function DataPrivacyPanel() {
  const [busy, setBusy] = useState<Busy>(null);
  const [note, setNote] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // clearing memory asks in its own card first (the browser's confirm box was the one dialog not in Socria's hand)
  const [confirmClear, setConfirmClear] = useState(false);
  const [typed, setTyped] = useState('');
  // The occasional note by email: a map still where it was left, a
  // membership opening. One switch, backed by the same row the unsubscribe
  // link writes, so the two never disagree. null until the answer arrives;
  // shown as off when the store cannot say.
  const [notes, setNotes] = useState<boolean | null>(null);
  const [notesBusy, setNotesBusy] = useState(false);
  // The newsletter: what is new in Socria, at most every other day. Its own switch and
  // its own row — the sign-up box writes it, every issue's unsubscribe link
  // removes it. Same rule: null until known, off when unknowable.
  const [letter, setLetter] = useState<boolean | null>(null);
  const [letterBusy, setLetterBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch('/api/email/preferences', { cache: 'no-store' });
        if (!res.ok) return;
        const json = await res.json();
        if (!cancelled) {
          setNotes(json?.lifecycle === true);
          setLetter(json?.newsletter === true);
        }
      } catch {}
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function setNotesOn(on: boolean) {
    setNotesBusy(true); setErr(null);
    try {
      const res = await fetch('/api/email/preferences', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lifecycle: on }),
      });
      if (!res.ok) throw new Error('failed');
      setNotes(on);
    } catch {
      setErr('Could not save that just now. Try again in a moment.');
    }
    setNotesBusy(false);
  }

  async function setLetterOn(on: boolean) {
    setLetterBusy(true); setErr(null);
    try {
      const res = await fetch('/api/email/preferences', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ newsletter: on }),
      });
      if (!res.ok) throw new Error('failed');
      setLetter(on);
    } catch {
      setErr('Could not save that just now. Try again in a moment.');
    }
    setLetterBusy(false);
  }

  async function exportData() {
    setBusy('export'); setErr(null); setNote(null);
    try {
      const res = await fetch('/api/account/export');
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `socria-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setNote('Downloaded.');
    } catch {
      setErr('Could not export just now. Try again, or email hellosocria@gmail.com.');
    }
    setBusy(null);
  }

  async function clearMemory() {
    setConfirmClear(false);
    setBusy('memory'); setErr(null); setNote(null);
    try {
      const res = await fetch('/api/account/memory', { method: 'DELETE' });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error || 'failed');
      // The browser's own copy of the journey goes too. Left in place it
      // would be pushed back up on the next page load as the newest copy,
      // and the clearing would have lasted exactly one reload.
      // The journey AND the imported profile: clearing only the first left
      // `socria.importedProfile.v1` behind, and the next page load pushed it
      // straight back to the server — so the button undid itself on reload.
      clearLocalMemory();
      setNote('Memory cleared. Socria starts fresh from here; your conversations are untouched.');
    } catch {
      setErr('Could not clear memory. Try again.');
    }
    setBusy(null);
  }

  async function deleteAccount() {
    setBusy('account'); setErr(null); setNote(null);
    try {
      const res = await fetch('/api/account/delete', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: 'DELETE' }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error || 'failed');
      // The browser holds conversations, Logos sessions, the imported profile
      // and the derived journey too. Leaving them meant the next person to
      // sign in on a shared device inherited them — and the sync-on-load
      // paths then pushed the deleted person's data up into that new account,
      // undoing the deletion. Clear before leaving the page.
      clearSocriaLocalData();
      window.location.href = '/';
    } catch (e) {
      setErr(
        e instanceof Error && e.message !== 'failed'
          ? e.message
          : 'Could not delete your account. Email hellosocria@gmail.com and we will do it by hand.'
      );
      setBusy(null);
    }
  }

  return (
    <div className="dp">
      <section className="dp-explain">
        <h2>What Socria remembers</h2>
        <p>
          Two different things, kept separately and deleted separately.
        </p>
        <dl>
          <div>
            <dt>What you wrote</dt>
            <dd>
              Your messages, your Logic Maps, your drafts. Yours — delete any
              conversation from the sidebar and it goes, along with its map.
            </dd>
          </div>
          <div>
            <dt>What Socria worked out</dt>
            <dd>
              To hold a thread across turns and sessions, Socria keeps notes{' '}
              <em>about</em> your thinking: goals, values, constraints,
              decisions and open uncertainties, plus a short running account
              across conversations of what you seem to be working through. It is
              why it does not ask you the same thing twice — and it is a
              description of how you think, not a log of what you typed.
            </dd>
          </div>
          <div>
            <dt>One memory for every Socria product</dt>
            <dd>
              Logos, Palette and Stratus share that memory. See each thing it
              holds, correct or delete it, decide what each product may use,
              and switch memory off on{' '}
              <a href="/memory#socria-memory">your Memory page</a>.
            </dd>
          </div>
        </dl>
      </section>

      {note && <p className="dp-ok" role="status">{note}</p>}
      {err && <p className="dp-err" role="alert">{err}</p>}

      <section className="dp-act">
        <div>
          <h3>Take a copy</h3>
          <p>Everything we hold, as one JSON file — including the memory above.</p>
        </div>
        <button type="button" onClick={exportData} disabled={busy !== null}>
          {busy === 'export' ? 'Preparing…' : 'Export my data'}
        </button>
      </section>

      <section className="dp-act">
        <div>
          <h3>Notes by email</h3>
          <p>
            The occasional note from Socria about your thinking here — that a
            map is where you left it, or when something opens. Never what you
            wrote, and never more than a few a month.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void setNotesOn(!(notes ?? false))}
          disabled={notesBusy || notes === null}
          aria-pressed={notes === true}
        >
          {notes === null ? '…' : notesBusy ? 'Saving…' : notes ? 'On — turn off' : 'Off — turn on'}
        </button>
      </section>

      <section className="dp-act">
        <div>
          <h3>The newsletter</h3>
          <p>
            What is new in Socria, at most every other day. About Socria, never about
            you, and never sent to a university address added for student
            access. Every issue has a one-click unsubscribe.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void setLetterOn(!(letter ?? false))}
          disabled={letterBusy || letter === null}
          aria-pressed={letter === true}
        >
          {letter === null ? '…' : letterBusy ? 'Saving…' : letter ? 'Subscribed — unsubscribe' : 'Off — subscribe'}
        </button>
      </section>

      <section className="dp-act">
        <div>
          <h3>Clear Socria&rsquo;s memory</h3>
          <p>
            Forget what Socria worked out, and keep everything you wrote. Your
            conversations, maps and drafts stay exactly as they are.
          </p>
          {confirmClear && (
            <p className="dp-ask">Clear it? What Socria worked out cannot be brought back; it starts fresh from your next message.</p>
          )}
        </div>
        {confirmClear ? (
          <div className="dp-pair">
            <button type="button" onClick={() => void clearMemory()} disabled={busy !== null}>
              Clear it
            </button>
            <button type="button" className="dp-keep" autoFocus onClick={() => setConfirmClear(false)}>
              Keep it
            </button>
          </div>
        ) : (
          <button type="button" onClick={() => setConfirmClear(true)} disabled={busy !== null}>
            {busy === 'memory' ? 'Clearing…' : 'Clear memory'}
          </button>
        )}
      </section>

      <section className="dp-act dp-danger">
        <div>
          <h3>Delete your account</h3>
          <p>
            Everything: conversations, maps, drafts, memory, connected accounts
            and the account itself. If you have a Socria One subscription it is
            cancelled first, so you are never billed for an account that no
            longer exists. <strong>This cannot be undone.</strong>
          </p>
          {confirmDelete && (
            <div className="dp-confirm">
              <label htmlFor="dp-type">
                Type <code>DELETE</code> to confirm
              </label>
              <input
                id="dp-type"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                autoComplete="off"
                spellCheck={false}
              />
            </div>
          )}
        </div>
        {confirmDelete ? (
          <button
            type="button"
            className="dp-go"
            onClick={deleteAccount}
            disabled={typed.trim() !== 'DELETE' || busy !== null}
          >
            {busy === 'account' ? 'Deleting…' : 'Delete everything'}
          </button>
        ) : (
          <button type="button" onClick={() => setConfirmDelete(true)} disabled={busy !== null}>
            Delete account
          </button>
        )}
      </section>

      <p className="dp-foot">
        Questions, or anything that did not work:{' '}
        <a href="mailto:hellosocria@gmail.com">hellosocria@gmail.com</a>. What we
        collect and why is in the <a href="/privacy">privacy policy</a>.
      </p>
    </div>
  );
}
