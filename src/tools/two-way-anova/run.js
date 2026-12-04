import {
  runTwoWayAnova,
  twoWayAnovaColumns,
  twoWayAnovaRowsToTsv
} from "../../core/hypothesis-tests.js";
import { makeTableStream, makeTextStream, makeToolResult } from "../../core/workflow.js";

const OUTPUT_FORMATS = new Set(["result-tsv", "report"]);

export async function runTwoWayAnovaTool(input, options = {}, context = {}) {
  context.reportProgress?.({ phase: "fitting-two-way-anova", progress: 0.1 });
  context.throwIfCancelled?.();
  await context.yieldIfNeeded?.();
  context.throwIfCancelled?.();

  const outputFormat = OUTPUT_FORMATS.has(options.outputFormat) ? options.outputFormat : "result-tsv";
  const result = runTwoWayAnova(input, options);
  context.throwIfCancelled?.();
  await context.yieldIfNeeded?.();
  context.throwIfCancelled?.();

  const report = result.report ?? ["Two-Way ANOVA", "No test result was calculated.", ...result.warnings].join("\n") + "\n";
  const output = outputFormat === "report" ? report : twoWayAnovaRowsToTsv(result.rows);

  context.reportProgress?.({ phase: "finished", progress: 1 });
  return makeToolResult({
    output,
    download: {
      filename: outputFormat === "report" ? "two-way-anova.txt" : "two-way-anova.tsv",
      mimeType: outputFormat === "report" ? "text/plain;charset=utf-8" : "text/tab-separated-values;charset=utf-8"
    },
    warnings: result.warnings,
    recordsProcessed: result.table?.rows.length ?? 0,
    streams: {
      report: makeTextStream(report, "text/plain"),
      resultTable: makeTableStream(twoWayAnovaColumns, result.rows, "two-way-anova")
    }
  });
}
