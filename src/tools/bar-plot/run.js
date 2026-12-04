import { BAR_PLOT_DEFAULT_OPTIONS, normalizeBarPlotOptions } from "./options.js";
import { exportDelimitedTable, findColumnByLabel } from "../../core/table.js";
import {
  makeBarPlot,
  barPlotColumns
} from "../../core/plot-tools.js";
import { makeTableStream, makeToolResult } from "../../core/workflow.js";

export async function runBarPlot(input, options = {}, context = {}) {
  options = normalizeBarPlotOptions(options);
  context.reportProgress?.({ phase: "plotting-table", progress: 0.1 });
  context.throwIfCancelled?.();
  await context.yieldIfNeeded?.();

  const result = makeBarPlot(input, options);
  for (const [id, label] of [["categoryColumn", "Category"], ["valueColumn", "Value"], ["groupColumn", "Group"]]) {
    const requested = String(options[id] ?? "").trim();
    const usesDefaultGrouping = id === "groupColumn" && requested === BAR_PLOT_DEFAULT_OPTIONS.groupColumn;
    if (requested && !usesDefaultGrouping && !findColumnByLabel(result.table.columns, requested)) {
      throw new Error(`${label} column "${requested}" was not found. Choose an available column or leave the field blank for automatic selection.`);
    }
  }
  const outputFormat = options.outputFormat === "bar-tsv" ? "bar-tsv" : "svg";
  const tsv = exportDelimitedTable(barPlotColumns.map((column) => ({ id: column.id, label: column.id })), result.rows, "\t");
  const output = outputFormat === "bar-tsv" ? tsv : result.svg;

  context.reportProgress?.({ phase: "finished", progress: 1 });
  return makeToolResult({
    output,
    download: {
      filename: outputFormat === "bar-tsv" ? "bar-values.tsv" : "bar-plot.svg",
      mimeType: outputFormat === "bar-tsv" ? "text/tab-separated-values;charset=utf-8" : "image/svg+xml;charset=utf-8"
    },
    warnings: result.warnings,
    recordsProcessed: result.table.rows.length,
    streams: {
      barTable: makeTableStream(barPlotColumns, result.rows, "bar-values")
    },
    visual: outputFormat === "svg" ? { svg: result.svg, pngDownload: true } : undefined
  });
}
