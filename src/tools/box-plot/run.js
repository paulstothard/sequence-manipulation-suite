import { BOX_PLOT_METHOD_NOTE } from "./definitions.js";
import { exportDelimitedTable, findColumnByLabel } from "../../core/table.js";
import { BOX_PLOT_DEFAULT_OPTIONS, normalizeBoxPlotOptions } from "./options.js";
import {
  makeBoxPlot,
  boxPlotColumns
} from "../../core/plot-tools.js";
import { makeTableStream, makeToolResult } from "../../core/workflow.js";

export async function runBoxPlot(input, options = {}, context = {}) {
  options = normalizeBoxPlotOptions(options);
  context.reportProgress?.({ phase: "plotting-table", progress: 0.1 });
  context.throwIfCancelled?.();
  await context.yieldIfNeeded?.();

  const result = makeBoxPlot(input, options);
  for (const [id, label] of [["valueColumn", "Value"], ["groupColumn", "Group"]]) {
    const requested = String(options[id] ?? "").trim();
    if (requested && requested !== BOX_PLOT_DEFAULT_OPTIONS[id] && !findColumnByLabel(result.table.columns, requested)) {
      throw new Error(`${label} column "${requested}" was not found. Choose an available column.`);
    }
  }
  const outputFormat = options.outputFormat === "box-tsv" ? "box-tsv" : "svg";
  const tsv = exportDelimitedTable(boxPlotColumns.map((column) => ({ id: column.id, label: column.id })), result.rows, "\t");
  const output = outputFormat === "box-tsv" ? tsv : result.svg;

  context.reportProgress?.({ phase: "finished", progress: 1 });
  return makeToolResult({
    output,
    download: {
      filename: outputFormat === "box-tsv" ? "box-summary.tsv" : "box-plot.svg",
      mimeType: outputFormat === "box-tsv" ? "text/tab-separated-values;charset=utf-8" : "image/svg+xml;charset=utf-8"
    },
    warnings: result.warnings,
    notes: [BOX_PLOT_METHOD_NOTE],
    optionsUsed: options,
    recordsProcessed: result.table.rows.length,
    streams: {
      boxTable: makeTableStream(boxPlotColumns, result.rows, "box-summary")
    },
    visual: outputFormat === "svg" ? { svg: result.svg, pngDownload: true } : undefined
  });
}
