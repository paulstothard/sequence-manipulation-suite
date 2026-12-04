import { normalizeLinePlotOptions } from "./options.js";
import { exportDelimitedTable, findColumnByLabel } from "../../core/table.js";
import {
  makeLinePlot,
  linePlotColumns
} from "../../core/plot-tools.js";
import { makeTableStream, makeToolResult } from "../../core/workflow.js";

export async function runLinePlot(input, options = {}, context = {}) {
  const requestedOptions = options;
  options = normalizeLinePlotOptions(options);
  context.throwIfCancelled?.();
  context.reportProgress?.({ phase: "plotting-table", progress: 0.1 });
  context.throwIfCancelled?.();
  await context.yieldIfNeeded?.();

  context.throwIfCancelled?.();
  const result = makeLinePlot(input, options);
  const table = result.table;
  for (const [id, label] of [["xColumn", "X"], ["yColumn", "Y"], ["seriesColumn", "Series"], ["labelColumn", "Point label"]]) {
    const requested = String(requestedOptions[id] ?? "").trim();
    if (requested && !findColumnByLabel(table.columns, requested)) {
      throw new Error(`${label} column "${requested}" was not found. Choose an available column or leave the field blank for automatic selection.`);
    }
  }
  const resolved = Object.fromEntries(Object.entries(result.selected).map(([id, column]) =>
    [id, column ? (findColumnByLabel(table.columns, column.label) === column ? column.label : column.id) : ""]));
  options = { ...options, ...resolved };
  const outputFormat = options.outputFormat === "point-tsv" ? "point-tsv" : "svg";
  const tsv = exportDelimitedTable(linePlotColumns.map(column => ({ ...column, label: column.id })), result.rows, "\t");
  const output = outputFormat === "point-tsv" ? tsv : result.svg;

  context.reportProgress?.({ phase: "finished", progress: 1 });
  return makeToolResult({
    output,
    optionsUsed: { ...options, outputFormat },
    optionsUsedIsComplete: true,
    download: {
      filename: outputFormat === "point-tsv" ? "line-points.tsv" : "line-plot.svg",
      mimeType: outputFormat === "point-tsv" ? "text/tab-separated-values;charset=utf-8" : "image/svg+xml;charset=utf-8"
    },
    warnings: result.warnings,
    recordsProcessed: result.table.rows.length,
    streams: {
      pointTable: makeTableStream(linePlotColumns, result.rows, "line-points")
    },
    visual: outputFormat === "svg" ? { svg: result.svg, pngDownload: true } : undefined
  });
}
