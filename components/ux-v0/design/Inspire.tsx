'use client';
// components/ux-v0/design/Inspire.tsx — references the person brings, and remixes of what is already designed.
//
// References (lib/ux-v0/design/references.ts): any picture in the project can be marked as a reference, with what
// they like in it and what they do not want from it; it is measured in code when marked. Every request after that
// tells the designer, and shows it the pictures; anything made too close to one in structure is said, with an offer
// to rework it.
// Remix (lib/ux-v0/design/snippets.ts): elements picked from any artboards — a headline from one, a pattern from
// another — given to the designer together, exactly as they are, to compose into a new artboard that is its own; or
// one of them placed as it is on the selected artboard.

import { QUALITIES, type Quality, type ReferenceNote } from '@/lib/ux-v0/design/references';

export function ReferencesPanel(p: {
  pictures: { id: string; name: string; src: string | null }[];
  notes: ReferenceNote[];
  close: { artboard: string; name: string; ref: string; refName: string }[];
  busy: boolean;
  onChange: (asset: string, note: ReferenceNote | null) => void;
  onAdd: (files: FileList) => void;
  onRework: (artboard: string, refName: string) => void;
}) {
  const noteOf = (id: string) => p.notes.find((n) => n.asset === id) ?? null;
  return (
    <div className="dx-tool dx-refs">
      <p className="dx-tool-lede">Mark a picture as a reference and say what you like in it. The designer sees it and is told to carry those qualities into original work — never its layout, imagery or words. Anything made too close to it is said.</p>
      <label className="dx-btn dx-ghost dx-file">
        Add pictures
        <input type="file" accept="image/png,image/jpeg,image/webp" multiple hidden onChange={(e) => e.target.files?.length && (p.onAdd(e.target.files), (e.target.value = ''))} />
      </label>
      {p.close.length ? (
        <ul className="dx-batch">
          {p.close.map((c) => (
            <li key={`${c.artboard}:${c.ref}`} className="is-scaled">
              <span>
                “{c.name}” is very close in structure to the reference “{c.refName}”.
              </span>
              <button type="button" className="dx-link" disabled={p.busy} onClick={() => p.onRework(c.artboard, c.refName)}>
                Make it its own
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <ul className="dx-ref-list">
        {p.pictures.map((pic) => {
          const n = noteOf(pic.id);
          return (
            <li key={pic.id} className={`dx-ref${n ? ' is-on' : ''}`}>
              {pic.src ? <img src={pic.src} alt={pic.name} /> : <span className="dx-muted">Not in this browser</span>}
              <div>
                <label className="dx-check">
                  <input type="checkbox" checked={!!n} onChange={(e) => p.onChange(pic.id, e.target.checked ? { asset: pic.id, likes: [], words: '', avoid: '' } : null)} />
                  <b>{pic.name}</b>
                </label>
                {n ? (
                  <>
                    <div className="dx-quals" role="group" aria-label={`What you like in ${pic.name}`}>
                      {QUALITIES.map((q) => (
                        <button key={q.id} type="button" className={`dx-qual${n.likes.includes(q.id) ? ' is-on' : ''}`} aria-pressed={n.likes.includes(q.id)} onClick={() => p.onChange(pic.id, { ...n, likes: n.likes.includes(q.id) ? n.likes.filter((x) => x !== q.id) : [...n.likes, q.id as Quality] })}>
                          {q.name}
                        </button>
                      ))}
                    </div>
                    <input className="dx-in" defaultValue={n.words} placeholder="What you like about it, in your words" aria-label="What you like about it" onBlur={(e) => e.target.value !== n.words && p.onChange(pic.id, { ...n, words: e.target.value })} />
                    <input className="dx-in" defaultValue={n.avoid} placeholder="What you do not want from it" aria-label="What you do not want from it" onBlur={(e) => e.target.value !== n.avoid && p.onChange(pic.id, { ...n, avoid: e.target.value })} />
                    {n.measured ? (
                      <small className="dx-muted">
                        Measured: {n.measured.key} in key, contrast {Math.round(n.measured.contrast * 100)}%, saturation {Math.round(n.measured.saturation * 100)}% ·{' '}
                        <span className="dx-keep-pal">
                          {n.measured.palette.map((c) => (
                            <i key={c.hex} style={{ background: c.hex }} title={`${c.hex} ${Math.round(c.share * 100)}%`} />
                          ))}
                        </span>
                      </small>
                    ) : (
                      <small className="dx-muted">Measuring…</small>
                    )}
                  </>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      {!p.pictures.length ? <p className="dx-muted">No pictures in this project yet.</p> : null}
    </div>
  );
}

export function RemixPanel(p: {
  picked: { artboard: string; element: string; label: string; artboardName: string }[];
  selection: { artboard: string; element: string; label: string } | null;
  target: { id: string; name: string; locked: boolean } | null;
  busy: boolean;
  onAdd: () => void;
  onRemove: (i: number) => void;
  onRemix: (words: string) => void;
  onPlace: (i: number) => void;
}) {
  return (
    <div className="dx-tool dx-remix">
      <p className="dx-tool-lede">Pick elements from any artboards — select one on the canvas, then add it. The designer gets each exactly as it is and composes them into a new artboard that is its own; or place one as it is on the selected artboard.</p>
      <button type="button" className="dx-btn" disabled={!p.selection} onClick={p.onAdd}>
        {p.selection ? `Add “${p.selection.label}”` : 'Select an element on the canvas'}
      </button>
      {p.picked.length ? (
        <ol className="dx-remix-list">
          {p.picked.map((x, i) => (
            <li key={`${x.artboard}:${x.element}`}>
              <span>
                {x.label} <small className="dx-muted">from “{x.artboardName}”</small>
              </span>
              <span className="dx-pf-acts">
                <button type="button" className="dx-link" disabled={!p.target || p.target.locked || p.busy} onClick={() => p.onPlace(i)} title={p.target ? `Place it as it is on “${p.target.name}”` : 'Select an artboard to place it on'}>
                  Place a copy
                </button>
                <button type="button" className="dx-link" onClick={() => p.onRemove(i)}>
                  Remove
                </button>
              </span>
            </li>
          ))}
        </ol>
      ) : null}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const w = String(new FormData(e.currentTarget).get('words') ?? '').trim();
          p.onRemix(w);
        }}
      >
        <textarea name="words" className="dx-in" rows={3} placeholder="How they should come together (optional): “the headline treatment from the poster, the pattern from the story, as a square post”" aria-label="How they should come together" />
        <button type="submit" className="dx-btn dx-primary" disabled={p.picked.length < 2 || p.busy}>
          Remix {p.picked.length >= 2 ? `${p.picked.length} elements` : ''} into a new artboard
        </button>
      </form>
    </div>
  );
}
