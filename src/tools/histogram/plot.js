import { HISTOGRAM_LIMITS as limits } from './limits.js';
import { parseDelimitedTable, findColumnByLabel } from '../../core/table.js';
import { renderHistogramSvg, axisRenderOptions, HISTOGRAM_BIN_LIMIT } from '../../core/plot-tools.js';
import { makePlotAxisLabel } from '../../core/publication-plot-style.js';
import { isNumericStatisticsColumn } from '../../core/statistics-utils.js';
import { escapeXml } from '../../core/plot-renderer.js';

function quantile(values, p) {
  const index = (values.length - 1) * p;
  const lo = Math.floor(index), hi = Math.ceil(index);
  return values[lo] * (hi - index || 1) + (hi === lo ? 0 : values[hi] * (index - lo));
}

export async function makeHistogram(input, options, context = {}, { explicitColumn = true } = {}) {
  if (typeof input !== 'string') throw new Error('Histogram requires a CSV or TSV table. Open the table file or supply a text/table workflow stream.');
  if (input.length > limits.sourceCharacters) throw new Error(`Histogram accepts at most ${limits.sourceCharacters.toLocaleString('en-US')} source characters. Split the table into smaller files.`);
  const table = parseDelimitedTable(input, {
    delimiter: options.delimiter, hasHeader: options.hasHeader !== false,
    rowLimits: { maxRows: limits.rows + 1, maxColumns: limits.columns, maxCells: limits.cells, maxWarnings: limits.warnings }
  });
  if (table.rows.length > limits.rows) throw new Error('Histogram accepts at most 50,000 rows. Split the table into smaller files.');
  const requested = String(options.valueColumn ?? '').trim();
  const selectedColumn = requested ? findColumnByLabel(table.columns, requested) : undefined;
  if (requested && explicitColumn && !selectedColumn) throw new Error(`Value column "${requested}" was not found. Choose an available column or leave Value column blank for automatic selection.`);
  const column = selectedColumn ?? table.columns.find((candidate) => candidate.type === 'number' || isNumericStatisticsColumn(table.rows, candidate.id));
  const warnings = [...table.warnings];
  const values = [];
  let skipped = 0, min = Infinity, max = -Infinity;
  for (let i = 0; i < table.rows.length; i++) {
    const text = String(table.rows[i][column?.id] ?? '').trim();
    const value = text && /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text) ? Number(text) : NaN;
    if (Number.isFinite(value)) { values.push(value); min = Math.min(min, value); max = Math.max(max, value); }
    else skipped++;
    if (i % 256 === 255) { context.throwIfCancelled?.(); await context.yieldIfNeeded?.(); context.throwIfCancelled?.(); }
  }
  if (skipped) warnings.push(`Skipped ${skipped} row(s) without finite decimal numeric values for the selected histogram column.`);
  if (!values.length) {
    warnings.push('No numeric values were available for the selected histogram column.');
    return { table, rows: [], warnings, selectedColumn: column?.label ?? '', svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 120" role="img" aria-label="Histogram"><rect width="900" height="120" fill="white"/><text x="24" y="40" fill="black">${escapeXml(warnings.at(-1))}</text></svg>` };
  }
  const constant = min === max;
  if (constant) {
    const pad = Math.max(0.5, Math.abs(min) * 1e-6);
    min -= pad; max += pad;
  }
  const span = max - min;
  if (!Number.isFinite(min) || !Number.isFinite(max) || !Number.isFinite(span) || span <= 0) throw new Error('The measurement range cannot be represented as finite bin edges. Rescale the values to smaller units.');
  let binCount;
  if (options.binMode === 'manual') {
    const text = String(options.binCount ?? '').trim();
    binCount = Number(text);
    if (!/^[+]?[\d]+$/.test(text) || !Number.isInteger(binCount) || binCount < 1 || binCount > HISTOGRAM_BIN_LIMIT) throw new Error(`Bins must be a whole number from 1 to ${HISTOGRAM_BIN_LIMIT}.`);
  } else {
    const sorted = [...values].sort((a,b) => a-b);
    const iqr = quantile(sorted, .75) - quantile(sorted, .25);
    const width = 2 * (iqr / Math.cbrt(values.length));
    binCount = constant ? 1 : iqr > 0 && Number.isFinite(width) && width > 0 ? Math.ceil(span / width) : Math.ceil(Math.log2(values.length) + 1);
    binCount = Math.min(HISTOGRAM_BIN_LIMIT, Math.max(1, binCount));
  }
  const edges = Array.from({length:binCount+1}, (_,i) => i===0 ? min : i===binCount ? max : min + span * (i/binCount));
  if (edges.some((v,i) => !Number.isFinite(v) || i>0 && v<=edges[i-1])) throw new Error('The requested bins are finer than numeric precision permits. Use fewer bins or rescale the values.');
  const rows = edges.slice(0,-1).map((start,i) => ({bin_start:start,bin_end:edges[i+1],count:0}));
  for (const value of values) {
    // Search the actual exported edges: interior endpoints belong to the next bin.
    let lo=0,hi=binCount;
    while(lo+1<hi){const mid=(lo+hi)>>1;if(value<edges[mid])hi=mid;else lo=mid;}
    rows[lo].count++;
  }
  return {table,rows,warnings,selectedColumn:column.label,svg:renderHistogramSvg(rows,{
    title:options.title || (column.label === 'read_length' ? 'Read length histogram' : 'Histogram'),
    xLabel:makePlotAxisLabel(column.label,options.xAxisLabel,options.xAxisUnit),
    yLabel:makePlotAxisLabel('Count',options.yAxisLabel,options.yAxisUnit),
    ...axisRenderOptions(options,warnings)
  })};
}
