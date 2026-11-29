'use client';
// components/ux-v0/design/Mockups.tsx — the selected artboard shown on the things it will live on (lib/ux-v0/design/
// mockups.ts): a phone, a laptop, a tablet, a poster on a wall, a billboard, a hanging sign, a product box, a tote, a
// t-shirt, business cards, a can. Every scene is drawn here, in this browser, with the artboard as it is now mapped onto
// the surface in true perspective — no photograph is fetched or pretended: each picture says it is a drawn mockup.
// One scene is seen large and can be downloaded; all of them can be downloaded at once.

import { useEffect, useRef, useState } from 'react';
import { MOCKUPS, renderMockup, type MockupId } from '@/lib/ux-v0/design/mockups';

export interface MockupArt {
  /** the artboard as drawn now, and its size in pixels */
  art: CanvasImageSource;
  w: number;
  h: number;
  name: string;
}

const GROUP_NAME: Record<string, string> = { devices: 'Devices', print: 'Print', signage: 'Signage', packaging: 'Packaging', clothing: 'Clothing' };

const toBlob = (c: HTMLCanvasElement | OffscreenCanvas): Promise<Blob | null> => ('convertToBlob' in c ? c.convertToBlob({ type: 'image/png' }) : new Promise((res) => (c as HTMLCanvasElement).toBlob(res, 'image/png')));

export function MockupsPanel(p: { artboard: { id: string; name: string } | null; load: () => Promise<MockupArt | null>; onDownload: (blob: Blob, name: string) => void; onAll: (files: { name: string; blob: Blob }[]) => void }) {
  const [art, setArt] = useState<MockupArt | null>(null);
  const [thumbs, setThumbs] = useState<Partial<Record<MockupId, string>>>({});
  const [open, setOpen] = useState<MockupId | null>(null);
  const [big, setBig] = useState<string | null>(null);
  const [working, setWorking] = useState<string | null>(null);
  const urls = useRef<string[]>([]);
  const keep = (u: string) => (urls.current.push(u), u);
  useEffect(
    () => () => {
      for (const u of urls.current) URL.revokeObjectURL(u);
    },
    []
  );
  // the artboard drawn once, then every scene drawn small from it
  useEffect(() => {
    let live = true;
    setArt(null);
    setThumbs({});
    setOpen(null);
    setBig(null);
    if (!p.artboard) return;
    setWorking('Drawing the artboard…');
    void (async () => {
      const a = await p.load().catch(() => null);
      if (!live) return;
      setArt(a);
      if (!a) return setWorking('The artboard could not be drawn here.');
      for (const m of MOCKUPS) {
        if (!live) return;
        setWorking(`Drawing ${m.name.toLowerCase()}…`);
        await new Promise((r) => setTimeout(r, 0));
        try {
          const blob = await toBlob(renderMockup(m.id, a.art, a.w, a.h, { width: 480 }));
          if (blob && live) setThumbs((t) => ({ ...t, [m.id]: keep(URL.createObjectURL(blob)) }));
        } catch {
          /* a scene that cannot be drawn here is left out */
        }
      }
      if (live) setWorking(null);
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.artboard?.id]);
  const show = async (id: MockupId) => {
    if (!art) return;
    setOpen(id);
    setBig(null);
    const blob = await toBlob(renderMockup(id, art.art, art.w, art.h, { width: 1600 })).catch(() => null);
    if (blob) setBig(keep(URL.createObjectURL(blob)));
  };
  const download = async (id: MockupId) => {
    if (!art) return;
    const blob = await toBlob(renderMockup(id, art.art, art.w, art.h, { width: 2400 })).catch(() => null);
    if (blob) p.onDownload(blob, `${art.name} — ${MOCKUPS.find((m) => m.id === id)?.name ?? id}`);
  };
  const all = async () => {
    if (!art) return;
    const files: { name: string; blob: Blob }[] = [];
    for (const m of MOCKUPS) {
      setWorking(`Drawing ${m.name.toLowerCase()} at full size…`);
      await new Promise((r) => setTimeout(r, 0));
      const blob = await toBlob(renderMockup(m.id, art.art, art.w, art.h, { width: 2400 })).catch(() => null);
      if (blob) files.push({ name: m.name, blob });
    }
    setWorking(null);
    p.onAll(files);
  };
  const info = open ? MOCKUPS.find((m) => m.id === open) : null;
  const groups = [...new Set(MOCKUPS.map((m) => m.group))];
  return (
    <div className="dx-tool dx-mockups">
      <p className="dx-tool-lede">The selected artboard on the things it will live on, drawn here with the artboard mapped onto each surface in perspective. Each is a drawn mockup, and says so — never a photograph.</p>
      {!p.artboard ? <p className="dx-muted">Select an artboard on the canvas.</p> : null}
      {working ? <p className="dx-muted">{working}</p> : null}
      {info ? (
        <figure className="dx-mk-big">
          {big ? <img src={big} alt={`“${p.artboard?.name}” on ${info.name.toLowerCase()} (a drawn mockup)`} /> : <div className="dx-mk-wait">Drawing…</div>}
          <figcaption>
            <b>{info.name}</b> <span className="dx-muted">{info.note}</span>
            <span className="dx-pf-acts">
              <button type="button" className="dx-link" onClick={() => void download(info.id)}>
                Download PNG
              </button>
              <button type="button" className="dx-link" onClick={() => (setOpen(null), setBig(null))}>
                Back to all
              </button>
            </span>
          </figcaption>
        </figure>
      ) : null}
      {art && !info
        ? groups.map((g) => (
            <section key={g}>
              <h4>{GROUP_NAME[g] ?? g}</h4>
              <div className="dx-mk-grid">
                {MOCKUPS.filter((m) => m.group === g).map((m) => (
                  <button key={m.id} type="button" className="dx-mk-thumb" onClick={() => void show(m.id)} title={m.note}>
                    {thumbs[m.id] ? <img src={thumbs[m.id]} alt="" /> : <span className="dx-mk-wait" />}
                    <span>{m.name}</span>
                  </button>
                ))}
              </div>
            </section>
          ))
        : null}
      {art ? (
        <button type="button" className="dx-btn" disabled={!!working} onClick={() => void all()}>
          Download all {MOCKUPS.length} (ZIP)
        </button>
      ) : null}
    </div>
  );
}
