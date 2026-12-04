import {
  makeViolinPlot,
  violinDensityColumns,
  violinSummaryColumns
} from "../../core/plot-tools.js";
import { exportDelimitedTable } from "../../core/table.js";
import { makeTableStream, makeToolResult } from "../../core/workflow.js";

const OUTPUT_FORMATS = new Set(["svg", "density-tsv", "summary-tsv"]);

export async function runViolinPlot(input, options = {}, context = {}) {
  context.reportProgress?.({ phase: "plotting-table", progress: 0.1 });
  context.throwIfCancelled?.();
  await context.yieldIfNeeded?.();

  const result = makeViolinPlot(input, options);
  const outputFormat = OUTPUT_FORMATS.has(options.outputFormat) ? options.outputFormat : "svg";
  const density = outputFormat === "density-tsv";
  const columns = density ? violinDensityColumns : violinSummaryColumns;
  const output = outputFormat === "svg" ? result.svg : exportDelimitedTable(
    columns.map(column => ({ id: column.id, label: column.id })),
    density ? result.densityRows : result.summaries, "\t"
  );

  context.reportProgress?.({ phase: "finished", progress: 1 });
  return makeToolResult({
    output,
    download: {
      filename: outputFormat === "density-tsv"
        ? "violin-density.tsv"
        : outputFormat === "summary-tsv"
          ? "violin-summary.tsv"
          : "violin-plot.svg",
      mimeType: outputFormat === "svg"
        ? "image/svg+xml;charset=utf-8"
        : "text/tab-separated-values;charset=utf-8"
    },
    warnings: result.warnings,
    optionsUsed: { ...options, ...result.roles, outputFormat },
    recordsProcessed: result.table.rows.length,
    streams: {
      densityTable: makeTableStream(violinDensityColumns, result.densityRows, "violin-density"),
      summaryTable: makeTableStream(violinSummaryColumns, result.summaries, "violin-summary")
    },
    visual: outputFormat === "svg" ? { svg: result.svg, pngDownload: true } : undefined
  });
}
