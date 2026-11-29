// test/browser/ux-v0/primitives-harness/entry.tsx — every discovery primitive on one page, filled with data the
// product's own normalizers accepted, for the browser check (primitives-qa.mjs). Each control's answer is recorded on
// window.__ANSWERS__ exactly as the spatial brief would receive it.
import { createRoot } from 'react-dom/client';
import { normalizeModule, type BriefModule } from '@/lib/ux-v0/studio/brief';
import { MultiBubbles, SliderControl, SwatchPicker, ReferenceCards, VisualCards, sheetRatio } from '@/components/ux-v0/studio/Primitives';

const answers: Record<string, unknown> = ((window as any).__ANSWERS__ = {});
const mod = (x: Record<string, unknown>) => normalizeModule({ status: 'open', answer: null, lead: false, size: 'm', placeholder: '', options: [], aid: null, ...x }) as BriefModule;
const multi = mod({ id: 'q-multi', topic: 'Qualities', question: 'Which of these should it have?', kind: 'multi', options: ['Warm', 'Precise', 'Handmade', 'Quiet'] });
const slider = mod({ id: 'q-slider', topic: 'Richness', question: 'How spare or lush?', kind: 'slider', slider: { low: 'quiet and spare', high: 'rich and layered', value: 40 } });
const swatches = mod({ id: 'q-sw', topic: 'Colours', question: 'Which colours belong?', kind: 'swatches', swatches: [{ hex: '#1f3d2b', name: 'Moss' }, { hex: '#e8dcc4', name: 'Linen' }, { hex: '#c4572a', name: 'Rust' }, { hex: '#2c2c30', name: 'Ink' }] });
const refs = mod({ id: 'q-ref', topic: 'Taste', question: 'Which of these is closer?', kind: 'references', refs: [{ id: 'prec.met.1', title: 'A chart of the coast', institution: 'The Metropolitan Museum of Art', image: 'https://images.example.test/chart.png', url: 'https://www.metmuseum.org/art/collection/search/1', rights: 'Public domain', shows: 'how fine lines hold a large title' }, { id: 'prec.aic.2', title: 'A poster', institution: 'The Art Institute of Chicago', image: 'https://images.example.test/poster.png', url: 'https://www.artic.edu/artworks/2', rights: 'Public domain', shows: 'two flat colours carrying the figure' }] });
const studies = mod({ id: 'q-st', topic: 'Space', question: 'Which use of the space?', kind: 'studies', studies: [{ name: 'Weight at the foot', note: 'Everything settles low', boxes: [{ role: 'title', x: 6, y: 64, w: 88, h: 22, r: 0 }, { role: 'image', x: 6, y: 6, w: 88, h: 50, r: 0 }] }, { name: 'A diagonal', note: 'The title climbs', boxes: [{ role: 'title', x: 10, y: 40, w: 80, h: 18, r: -12 }, { role: 'detail', x: 60, y: 70, w: 30, h: 20, r: 0 }] }] });
const motifs = mod({ id: 'q-mo', topic: 'Graphic language', question: 'Which language of marks?', kind: 'motifs', motifs: [{ name: 'Contours', note: 'like a survey', motif: 'contour', density: 0.5, angle: 0 }, { name: 'Rays', note: 'from one point', motif: 'rays', density: 0.4, angle: 20 }] });
const missing = [multi, slider, swatches, refs, studies, motifs].filter((m) => !m).length;
(window as any).__MISSING__ = missing;
function App() {
  return (
    <div style={{ display: 'grid', gap: 28, padding: 24, maxWidth: 900, fontFamily: 'system-ui' }}>
      <section data-q="multi"><h3>{multi.question}</h3><MultiBubbles m={multi} busy={false} onPicks={(p) => (answers.multi = p)} /></section>
      <section data-q="slider"><h3>{slider.question}</h3><SliderControl m={slider} busy={false} onSet={(v) => (answers.slider = v)} /></section>
      <section data-q="swatches"><h3>{swatches.question}</h3><SwatchPicker m={swatches} busy={false} onApprove={(c) => (answers.swatches = c)} /></section>
      <section data-q="refs"><h3>{refs.question}</h3><ReferenceCards m={refs} busy={false} onPick={(p) => (answers.refs = p)} /></section>
      <section data-q="studies"><h3>{studies.question}</h3><VisualCards m={studies} ratio={sheetRatio('poster')} busy={false} onPick={(i) => (answers.studies = i)} /></section>
      <section data-q="motifs"><h3>{motifs.question}</h3><VisualCards m={motifs} ratio={1} busy={false} onPick={(i) => (answers.motifs = i)} /></section>
    </div>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
