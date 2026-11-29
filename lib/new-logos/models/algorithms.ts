// lib/new-logos/models/algorithms.ts — ALGORITHM TRACES, recorded step by step, worked out here and never guessed.
//
// A sort or a search is run on the person's own values and every comparison, swap and halving is recorded with the
// state after it. The workspace then shows the trace as a living model: a step slider, bars for the array that move as
// the step changes, the pair being compared marked, the running counts, and the whole trace as a table to read. Small
// inputs only (a trace is for understanding, not for timing): at most 10 values.
//
// Pure: no I/O.

export const TRACE_LIMITS = { values: 10, steps: 100 } as const;

export type SortAlgorithm = 'bubble' | 'insertion' | 'selection';

export interface TraceStep {
  /** the array after this step */
  state: number[];
  /** the positions this step looks at (compared, swapped or probed); empty for the first and last */
  marks: number[];
  /** what happens, in words */
  text: string;
  comparisons: number;
  swaps: number;
}
export interface SortTrace {
  algorithm: SortAlgorithm;
  input: number[];
  steps: TraceStep[];
  sorted: number[];
  comparisons: number;
  swaps: number;
}

const show = (x: number) => (Number.isInteger(x) ? String(x) : String(Number(x.toPrecision(6))));

/** The numbers in a phrase like "[5, 3, 8, 1]" or "5 3 8 1". */
export function valuesIn(text: string): number[] {
  return (text.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number).filter(Number.isFinite);
}

/** Run a sort on the values, recording every comparison and swap. */
export function sortTrace(algorithm: SortAlgorithm, input: number[]): SortTrace | { error: string } {
  if (input.length < 2) return { error: 'Give at least two values to sort.' };
  if (input.length > TRACE_LIMITS.values) return { error: `A trace is for understanding: give at most ${TRACE_LIMITS.values} values.` };
  const a = [...input];
  const steps: TraceStep[] = [{ state: [...a], marks: [], text: `Start: ${a.map(show).join(', ')}`, comparisons: 0, swaps: 0 }];
  let comparisons = 0, swaps = 0;
  const record = (marks: number[], text: string) => steps.push({ state: [...a], marks, text, comparisons, swaps });
  const swap = (i: number, j: number) => {
    [a[i], a[j]] = [a[j], a[i]];
    swaps++;
  };
  if (algorithm === 'bubble') {
    for (let pass = 0; pass < a.length - 1; pass++) {
      let any = false;
      for (let j = 0; j < a.length - 1 - pass; j++) {
        comparisons++;
        if (a[j] > a[j + 1]) {
          const [x, y] = [a[j], a[j + 1]];
          swap(j, j + 1);
          any = true;
          record([j, j + 1], `Pass ${pass + 1}: compare ${show(x)} and ${show(y)}: out of order, swap them`);
        } else record([j, j + 1], `Pass ${pass + 1}: compare ${show(a[j])} and ${show(a[j + 1])}: in order, leave them`);
      }
      if (!any) {
        record([], `Pass ${pass + 1} made no swaps: the array is sorted, so stop early`);
        break;
      }
    }
  } else if (algorithm === 'insertion') {
    for (let i = 1; i < a.length; i++) {
      const key = a[i];
      let j = i;
      while (j > 0) {
        comparisons++;
        if (a[j - 1] > a[j]) {
          const left = a[j - 1];
          swap(j - 1, j);
          record([j - 1, j], `Insert ${show(key)}: ${show(left)} is larger, so it moves right`);
          j--;
        } else {
          record([j - 1, j], `Insert ${show(key)}: ${show(a[j - 1])} is not larger, so ${show(key)} stays here`);
          break;
        }
      }
    }
  } else {
    for (let i = 0; i < a.length - 1; i++) {
      let min = i;
      for (let j = i + 1; j < a.length; j++) {
        comparisons++;
        const before = min;
        if (a[j] < a[min]) min = j;
        record([before, j], min === j ? `Looking for the smallest from position ${i}: ${show(a[j])} is smaller than ${show(a[before])}` : `Looking for the smallest from position ${i}: ${show(a[j])} is not smaller than ${show(a[min])}`);
      }
      if (min !== i) {
        const [x, y] = [a[i], a[min]];
        swap(i, min);
        record([i, min], `Swap the smallest, ${show(y)}, into position ${i} (${show(x)} goes to position ${min})`);
      } else record([i], `${show(a[i])} is already the smallest: it stays in position ${i}`);
    }
  }
  steps.push({ state: [...a], marks: [], text: `Sorted: ${a.map(show).join(', ')} — ${comparisons} comparisons, ${swaps} swaps`, comparisons, swaps });
  if (steps.length > TRACE_LIMITS.steps) return { error: 'That trace is too long to show step by step: try fewer values.' };
  return { algorithm, input: [...input], steps, sorted: a, comparisons, swaps };
}

export interface SearchStep {
  lo: number;
  hi: number;
  /** the position probed (−1 for the first and last steps) */
  mid: number;
  text: string;
}
export interface SearchTrace {
  values: number[];
  target: number;
  steps: SearchStep[];
  /** where the target is, or −1 */
  found: number;
  /** whether the values had to be sorted first */
  sortedFirst: boolean;
}

/** Binary search for the target, recording each halving. Unsorted values are sorted first (and that is said). */
export function binarySearchTrace(input: number[], target: number): SearchTrace | { error: string } {
  if (!input.length) return { error: 'Give the values to search.' };
  if (input.length > TRACE_LIMITS.values * 2) return { error: `A trace is for understanding: give at most ${TRACE_LIMITS.values * 2} values.` };
  const values = [...input].sort((x, y) => x - y);
  const sortedFirst = values.some((v, i) => v !== input[i]);
  const steps: SearchStep[] = [{ lo: 0, hi: values.length - 1, mid: -1, text: `${sortedFirst ? 'Sorted first (binary search needs sorted values). ' : ''}Search for ${show(target)} in positions 0 to ${values.length - 1}` }];
  let lo = 0, hi = values.length - 1, found = -1;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    const v = values[mid];
    if (v === target) {
      found = mid;
      steps.push({ lo, hi, mid, text: `Look in the middle, position ${mid}: ${show(v)} is the target. Found.` });
      break;
    }
    if (v < target) {
      steps.push({ lo, hi, mid, text: `Look in the middle, position ${mid}: ${show(v)} is less than ${show(target)}, so it can only be to the right` });
      lo = mid + 1;
    } else {
      steps.push({ lo, hi, mid, text: `Look in the middle, position ${mid}: ${show(v)} is more than ${show(target)}, so it can only be to the left` });
      hi = mid - 1;
    }
  }
  if (found < 0) steps.push({ lo, hi, mid: -1, text: `Nothing left to search: ${show(target)} is not in the list (${steps.length - 1} looks)` });
  return { values, target, steps, found, sortedFirst };
}

/** The most comparisons each algorithm can need for n values: what the trace is measured against. */
export function worstComparisons(algorithm: SortAlgorithm | 'binary', n: number): number {
  return algorithm === 'binary' ? Math.floor(Math.log2(Math.max(1, n))) + 1 : (n * (n - 1)) / 2;
}
