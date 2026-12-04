import { makeSankeyPlot, sankeyFlowColumns, sankeyRowsToTsv } from "../../core/sankey-plot.js";
import { makeTableStream, makeToolResult } from "../../core/workflow.js";

import { sankeyPlotMetadata } from "./metadata.js";

export async function runSankeyPlot(input, options = {}, context = {}) {
  context.reportProgress?.({ phase: "plotting-sankey", progress: 0.1 });
  context.throwIfCancelled?.();
  await context.yieldIfNeeded?.();

  context.throwIfCancelled?.();
  const title = options.title || (input === sankeyPlotMetadata.examples[0].input ? "Read assignment flow" : "Sankey plot");
  const result = makeSankeyPlot(input, { ...options, title });
  context.throwIfCancelled?.();
  const valueLabel = String(options.valueUnit ?? "").trim() || result.valueColumnLabel || "input units";
  const flowColumns = sankeyFlowColumns.map((column) => column.id === "value"
    ? { ...column, label: `Value (${valueLabel})` }
    : column);
  const outputFormat = options.outputFormat === "flow-tsv" ? "flow-tsv" : "svg";
  const output = outputFormat === "flow-tsv" ? sankeyRowsToTsv(result.rows) : result.svg;

  context.reportProgress?.({ phase: "finished", progress: 1 });
  return makeToolResult({
    output,
    download: {
      filename: outputFormat === "flow-tsv" ? "sankey-flows.tsv" : "sankey-plot.svg",
      mimeType: outputFormat === "flow-tsv" ? "text/tab-separated-values;charset=utf-8" : "image/svg+xml;charset=utf-8"
    },
    warnings: result.warnings,
    optionsUsed: { ...options, ...result.effectiveOptions, title, outputFormat },
    recordsProcessed: result.table.rows.length,
    streams: {
      flowTable: makeTableStream(flowColumns, result.rows, "sankey-flows")
    },
    visual: outputFormat === "svg" ? { svg: result.svg, pngDownload: true } : undefined
  });
}
