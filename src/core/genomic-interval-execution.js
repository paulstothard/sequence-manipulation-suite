export const GENOMIC_INTERVAL_EXECUTION_LIMITS = Object.freeze({
  inputCharacters: 50_000_000, intervalsPerSet: 250_000,
  sms3Comparisons: 10_000_000, nativeOverlapPairs: 250_000,
  materializedRows: 250_000, outputCharacters: 25_000_000, nativeOutputCharacters: 25_000_000
});
export function groupIntervals(intervals) {
  const groups = new Map();
  for (const interval of intervals) {
    if (!groups.has(interval.record)) groups.set(interval.record, []);
    groups.get(interval.record).push(interval);
  }
  return groups;
}
function upperBound(values, value) {
  let lo = 0, hi = values.length;
  while (lo < hi) { const mid = (lo + hi) >>> 1; if (values[mid] <= value) lo = mid + 1; else hi = mid; }
  return lo;
}
export function assertIntervalWorkBudget(query, reference, options) {

  const groups = groupIntervals(reference);
  let comparisons = 0, overlaps = 0, nativeCharacters = 0;
  const indexes = new Map();
  for (const [record, intervals] of groups) indexes.set(record, {
    starts: intervals.map(i => i.start).sort((a,b)=>a-b), ends: intervals.map(i => i.end).sort((a,b)=>a-b)
  });
  for (const interval of query) {
    comparisons += options.operation === 'merge' ? 0 : (groups.get(interval.record)?.length ?? 0);
    if (options.intervalEngine === 'sms3' && comparisons > GENOMIC_INTERVAL_EXECUTION_LIMITS.sms3Comparisons) {
      throw new Error(`SMS3 interval work exceeds the fixed ${GENOMIC_INTERVAL_EXECUTION_LIMITS.sms3Comparisons.toLocaleString()} same-record comparison budget. Reduce the sets or use the bedtools engine.`);
    }
    if (options.intervalEngine === 'bedtools' && ['intersect','subtract'].includes(options.operation)) {
      const index = indexes.get(interval.record);
      const matches = index ? upperBound(index.starts, interval.end) - upperBound(index.ends, interval.start - 1) : 0;
      overlaps += matches;
      nativeCharacters += (options.operation === 'subtract' ? matches + 1 : matches) * (2 * interval.record.length + 200);
      if (overlaps > GENOMIC_INTERVAL_EXECUTION_LIMITS.nativeOverlapPairs) throw new Error(`The bedtools join exceeds the fixed ${GENOMIC_INTERVAL_EXECUTION_LIMITS.nativeOverlapPairs.toLocaleString()} raw overlapping-pair budget before overlap filters. Reduce or partition the interval sets.`);
    } else if (options.intervalEngine === 'bedtools') {
      nativeCharacters += 2 * interval.record.length + 200;
    }
  }
  if (nativeCharacters > GENOMIC_INTERVAL_EXECUTION_LIMITS.nativeOutputCharacters) throw new Error(`Estimated bedtools output exceeds the fixed ${GENOMIC_INTERVAL_EXECUTION_LIMITS.nativeOutputCharacters.toLocaleString()} character budget. Reduce or partition the interval sets.`);
}
export async function collectIntervalRows(iterator, options, warnings, context = {}) {
  const rows = [];
  let lastYield = performance.now();
  for (const row of iterator) {
    context.throwIfCancelled?.();
    if (performance.now() - lastYield >= 8) {
      context.reportProgress?.({phase: 'calculating-intervals', progress: 0.7});
      await context.yieldIfNeeded?.();
      context.throwIfCancelled?.();
      lastYield = performance.now();
    }
    if (!row) continue;
    if (rows.length >= options.maxOutputRows) {
      warnings.push(`Only the first ${options.maxOutputRows.toLocaleString()} output row(s) were retained.`);
      return rows;
    }
    if (rows.length >= GENOMIC_INTERVAL_EXECUTION_LIMITS.materializedRows) throw new Error(`Interval output exceeds the fixed ${GENOMIC_INTERVAL_EXECUTION_LIMITS.materializedRows.toLocaleString()} materialized-row budget. Reduce the sets or set a lower output-row limit.`);
    rows.push(row);
  }
  return rows;
}
export function assertIntervalOutputBudget(rows, outputFormat) {
  if (outputFormat === 'summary-report') return;
  let characters = 512;
  for (const row of rows) {
    for (const value of Object.values(row)) {
      const text = String(value);
      // Includes table quoting or BED percent encoding and structured table text.
      characters += text.length + 3;
      for (const c of text) if (c === '"' || /[%\u0000-\u001f\u007f]/.test(c)) characters += 2;
    }
    if (characters > GENOMIC_INTERVAL_EXECUTION_LIMITS.outputCharacters) throw new Error(`Interval output exceeds the fixed ${GENOMIC_INTERVAL_EXECUTION_LIMITS.outputCharacters.toLocaleString()} character materialization budget. Reduce the output-row limit or select Summary report.`);
  }
}
