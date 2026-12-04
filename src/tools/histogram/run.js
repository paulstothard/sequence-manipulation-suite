import { makeHistogram } from './plot.js';
import { normalizeHistogramOptions } from './options.js';
import {
  histogramColumns,
  plotRowsToTsv
} from "../../core/plot-tools.js";
import { makeTableStream, makeToolResult } from "../../core/workflow.js";

export async function runHistogram(input, options = {}, context = {}) {
  const explicitColumn = options?.valueColumn !== undefined;
  options = normalizeHistogramOptions(options);
  context.reportProgress?.({ phase: "plotting-table", progress: 0.1 });
  context.throwIfCancelled?.();
  await context.yieldIfNeeded?.();

  context.throwIfCancelled?.();
  const result = await makeHistogram(input, options, context, { explicitColumn });
  const outputFormat = options.outputFormat === "bin-tsv" ? "bin-tsv" : "svg";
  const tsv = plotRowsToTsv(histogramColumns, result.rows);
  const output = outputFormat === "bin-tsv" ? tsv : result.svg;

  context.throwIfCancelled?.();
  await context.yieldIfNeeded?.();
  context.throwIfCancelled?.();
  context.reportProgress?.({ phase: "finished", progress: 1 });
  return makeToolResult({
    output,
    download: {
      filename: outputFormat === "bin-tsv" ? "histogram-bins.tsv" : "histogram.svg",
      mimeType: outputFormat === "bin-tsv" ? "text/tab-separated-values;charset=utf-8" : "image/svg+xml;charset=utf-8"
    },
    warnings: result.warnings,
    recordsProcessed: result.table.rows.length,
    processedUnitLabel: 'value',
    basesProcessed: result.rows.reduce((sum, row) => sum + row.count, 0),
    optionsUsed: { ...options, valueColumn: result.selectedColumn, binCount: result.rows.length },
    optionsUsedIsComplete: true,
    notes: ['Bins include their lower edge and exclude their upper edge; the final bin also includes its upper edge. Heights are raw counts.'],
    streams: {
      binTable: makeTableStream(histogramColumns, result.rows, "histogram-bins")
    },
    visual: outputFormat === "svg" ? { svg: result.svg, pngDownload: true } : undefined
  });
}
