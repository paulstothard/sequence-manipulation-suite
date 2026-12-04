import { SCATTER_PLOT_DEFAULT_OPTIONS, normalizeScatterPlotOptions } from "./options.js";
import { exportDelimitedTable, findColumnByLabel } from "../../core/table.js";
import {
  makeScatterPlot,
  scatterPlotColumns
} from "../../core/plot-tools.js";
import { makeTableStream, makeToolResult } from "../../core/workflow.js";

export async function runScatterPlot(input, options = {}, context = {}) {
  options = normalizeScatterPlotOptions(options);
  context.reportProgress?.({ phase: "plotting-table", progress: 0.1 });
  context.throwIfCancelled?.();
  await context.yieldIfNeeded?.();

  context.throwIfCancelled?.();
  const result = makeScatterPlot(input, options);
  const table = result.table;
  for (const [id, label] of [["xColumn", "X"], ["yColumn", "Y"], ["groupColumn", "Group"], ["labelColumn", "Point label"]]) {
    const requested = String(options[id] ?? "").trim();
    if (table.columns.length && requested && requested !== SCATTER_PLOT_DEFAULT_OPTIONS[id] && !findColumnByLabel(table.columns, requested)) {
      throw new Error(`${label} column "${requested}" was not found. Choose an available column or leave the field blank for automatic selection.`);
    }
  }
  options = { ...options, ...result.roles };
  const outputFormat = options.outputFormat === "point-tsv" ? "point-tsv" : "svg";
  const output = outputFormat === "point-tsv"
    ? exportDelimitedTable(scatterPlotColumns.map(column => ({ ...column, label: column.id })), result.rows, "\t")
    : result.svg;

  context.reportProgress?.({ phase: "finished", progress: 1 });
  return makeToolResult({
    output,
    optionsUsed: { ...options, outputFormat },
    optionsUsedIsComplete: true,
    download: {
      filename: outputFormat === "point-tsv" ? "scatter-points.tsv" : "scatter-plot.svg",
      mimeType: outputFormat === "point-tsv" ? "text/tab-separated-values;charset=utf-8" : "image/svg+xml;charset=utf-8"
    },
    warnings: result.warnings,
    recordsProcessed: result.table.rows.length,
    streams: {
      pointTable: makeTableStream(scatterPlotColumns, result.rows, "scatter-points")
    },
    visual: outputFormat === "svg" ? { svg: result.svg, pngDownload: true } : undefined
  });
}
