# Writing SocriaUX design knowledge

SocriaUX's designer and creative director use a knowledge base stored under `lib/ux-v0/knowledge/data`. It is not
put in front of the model whole. Retrieval picks a few records relevant to each request (`lib/ux-v0/knowledge/retrieve.ts`).
Each record has to earn its place in that small selection.

The shape of every record is `lib/ux-v0/knowledge/schema.ts`. Check a file with:

    node scripts/knowledge/validate.mjs lib/ux-v0/knowledge/data/heuristics/composition.json

## What a good record is

- **Knowledge, not a rule.** Give the reason a principle works, where it helps, where it is wrong, and how it fails.
  "Use whitespace" is not a heuristic. What empty space does to visual weight and pacing, and when it reads as
  absence instead of intention, is one.
- **Contextual.** A principle that suits a government information site can be wrong for an experimental music
  poster. Every heuristic says where it is inappropriate.
- **No favourites.** Never map a feeling to a face ("luxury → Didone"), an industry to a palette ("finance → navy")
  or a word to a style ("premium → minimal"). Never treat one movement, one designer or one aesthetic as the measure
  of quality. A dense design is not worse than a sparse one, and an experimental one is not worse than a conventional one.
- **No templates.** No layout skeletons, no placeholder copy, no "headline here, image there" recipes. Describe
  relationships (scale, weight, tension, rhythm, grouping), not positions to fill.
- **Plain facts only when sure.** Name a designer, a work, a date or a book only when it is well documented and you
  are certain of it: Meggs' *History of Graphic Design*, Müller-Brockmann's *Grid Systems in Graphic Design* (1981),
  Bringhurst's *The Elements of Typographic Style* (1992), Albers' *Interaction of Color* (1963), Tschichold's *Die
  neue Typographie* (1928), Gerstner's *Designing Programmes* (1964), Ruder's *Typographie* (1967), Tufte's *The
  Visual Display of Quantitative Information* (1983), Arnheim's *Art and Visual Perception* (1954) and similar
  standard works. When unsure, describe the example instead of attributing it. Never invent a citation, a quotation,
  a statistic or a work.
- **Examples are described executions.** "A concert poster where the date is set at the size of the headline and
  rotated into the margin…" is useful. A real work belongs in an example only when the facts are certain.
- **Tags bridge people's words to knowledge.** Include the plain words someone might use about the problem: boxy,
  basic, plain, flat, generic, busy, cluttered, empty, cold, corporate, expensive, cheap, timeless, dated, playful,
  serious, "looks like AI", "too safe", "no personality". Add the technical words as well: figure-ground, baseline,
  tracking. Use 4–14 lowercase tags.
- **No filler.** Each record covers one idea at depth. Two records that say the same thing in different words are
  refused (the validator flags near-duplicates).

## Provenance

- `practice` is for widely documented professional practice with no single source. `by` names who wrote it, for
  example `"Claude (model-drafted for SocriaUX), not yet reviewed by a person"`.
- `source` is for a claim that rests on published works. List them in `sources` with titles and authors you are certain of.
- `interpretation` is for a reading of something, such as a precedent's analysis. It is also the honest label for a
  record drafted from general knowledge where no source you are certain of covers the topic. Do not keep a standard
  work as a citation for a subject it barely treats: several world and recent-web history records were relabelled for
  that reason.

## Reviewing

Every record drafted by a model says so in `by`. A person reviewing a record changes `by` to name themselves and
keeps the record's version history (`version`). Start with medium-confidence records, the `source` records whose
citations were paraphrased, and records that name works, people or dates.

Set confidence to `high` for long-established practice, `medium` for informed judgement that reasonable designers
weigh differently, and `low` for an interpretation that is worth considering.

## Ubiquity, from evidence

A typeface's `ubiquity` says how common it is in generated design, SocriaUX's own included. Revise it from what the
designer actually does, not from impressions:

    node test/browser/ux-v0/intelligence-bench.mjs habits

counts, over every rendered benchmark design, the faces drawn without having been offered for that brief. A face drawn
unoffered in at least a tenth of the designs is a default rather than a choice: rate it `ubiquitous` and make the
evidence its first caution (a request shows only the first). Then run `node scripts/knowledge/build-index.mjs`, which
regenerates `data/common-faces.ts`; the designer's library list marks those faces `[c]`. A mark is never a ban: the
face stays in the library and is right when the brief calls for it.

## Ids

Ids are lowercase and dotted. Use `comp.` for composition, `struct.` for structure and grids, `type.` for typography
as composition, `tsel.` for typeface selection and pairing, `colour.`, `graph.` for graphic language, `image.` for
imagery, `rich.` for richness and detail, `ad.` for art direction, `eval.` for evaluation, and `med.<medium>.` for a
medium's own heuristics. The other record types use `hist.` for history, `cmp.` for comparisons, `medium.<medium>`
for medium profiles, `face.<name>` for typefaces and `prec.<collection>.<record>` for precedents. `related` may only
name ids that exist. When writing one file, link within that file; cross-file links are computed from tags.
