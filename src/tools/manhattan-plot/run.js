import { normalizeManhattanPlotOptions } from "./options.js";
import { exportDelimitedTable, findColumnByLabel } from "../../core/table.js";
import {
  makeManhattanPlot,
  manhattanPlotColumns
} from "../../core/plot-tools.js";
import { makeTableStream, makeToolResult } from "../../core/workflow.js";

export async function runManhattanPlot(input, options = {}, context = {}) {
  const requestedOptions = options;
  options = normalizeManhattanPlotOptions(options);
  context.throwIfCancelled?.();
  context.reportProgress?.({ phase: "plotting-table", progress: 0.1 });
  context.throwIfCancelled?.();
  await context.yieldIfNeeded?.();

  context.throwIfCancelled?.();
  const result = makeManhattanPlot(input, { ...options, positionColumn: requestedOptions.positionColumn });
  for (const [id, label] of [["chromosomeColumn", "Category"], ["pValueColumn", "Probability"], ["markerColumn", "Point label"]]) {
    const requested = String(requestedOptions[id] ?? "").trim();
    if (requested && !findColumnByLabel(result.table.columns, requested)) {
      throw new Error(`${label} column "${requested}" was not found. Choose an available column.`);
    }
  }
  const probabilityColumn = result.selected.pValueColumn;
  if (probabilityColumn) {
    const underflow = result.table.rows.filter(row => {
      const text = String(row[probabilityColumn.id] ?? "").trim();
      return /^\+?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text)
        && /[1-9]/.test(text.split(/e/i)[0]) && Number(text) === 0;
    }).length;
    if (underflow) result.warnings.push(`Skipped ${underflow} positive probability value(s) that underflow JavaScript's numeric range. True zero values are also excluded; zero has no finite negative logarithm.`);
  }
  const effectiveColumns = Object.fromEntries(Object.entries(result.selected).map(([id, column]) =>
    [id, column ? (findColumnByLabel(result.table.columns, column.label) === column ? column.label : column.id) : ""]));
  const outputFormat = options.outputFormat === "point-tsv" ? "point-tsv" : "svg";
  const tsv = exportDelimitedTable(manhattanPlotColumns.map(column => ({ ...column, label: column.id })), result.rows, "\t");
  const output = outputFormat === "point-tsv" ? tsv : result.svg;

  context.reportProgress?.({ phase: "finished", progress: 1 });
  return makeToolResult({
    output,
    optionsUsed: { ...options, ...effectiveColumns, outputFormat },
    optionsUsedIsComplete: true,
    download: {
      filename: outputFormat === "point-tsv" ? "manhattan-points.tsv" : "manhattan-plot.svg",
      mimeType: outputFormat === "point-tsv" ? "text/tab-separated-values;charset=utf-8" : "image/svg+xml;charset=utf-8"
    },
    warnings: result.warnings,
    recordsProcessed: result.table.rows.length,
    basesProcessed: result.rows.length,
    processedUnitLabel: "marker",
    streams: {
      pointTable: makeTableStream(manhattanPlotColumns, result.rows, "manhattan-points")
    },
    visual: outputFormat === "svg" ? { svg: result.svg, pngDownload: true } : undefined
  });
}
