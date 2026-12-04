import {
  calculateTableColumn,
  makeCalculatedTableTsv
} from "../../core/table-column-calculator.js";
import { makeTableStream, makeTextStream, makeToolResult } from "../../core/workflow.js";

import { tableColumnCalculatorMetadata } from "./metadata.js";

function collectDefaults(options) {
  return Object.fromEntries(options.flatMap(option => option.type === "group"
    ? Object.entries(collectDefaults(option.options ?? []))
    : option.id && option.defaultValue !== undefined ? [[option.id, option.defaultValue]] : []));
}

const DEFAULT_OPTIONS = Object.freeze(collectDefaults(tableColumnCalculatorMetadata.options));
const OPERATIONS = new Set(["add", "subtract", "multiply", "divide", "percent", "log2", "log10", "zscore"]);
const DELIMITERS = new Set(["auto", "tab", "comma", "semicolon", "pipe"]);

function effectiveOptions(options) {
  const values = { ...DEFAULT_OPTIONS, ...Object.fromEntries(Object.entries(options).filter(([, value]) => value !== undefined)) };
  // Preserve the core's existing fallbacks for explicit unsupported values.
  values.operation = OPERATIONS.has(values.operation) ? values.operation : "divide";
  values.delimiter = values.delimiter == null ? "auto" : DELIMITERS.has(values.delimiter) ? values.delimiter : "tab";
  values.hasHeader = values.hasHeader !== false;
  values.resultColumn = String(values.resultColumn ?? "").trim() || "calculated_value";
  values.outputFormat = normalizeOutputFormat(values.outputFormat);
  return values;
}

const OUTPUT_FORMATS = new Set(["tsv", "report"]);

function normalizeOutputFormat(value) {
  return OUTPUT_FORMATS.has(value) ? value : "tsv";
}

export async function runTableColumnCalculator(input, options = {}, context = {}) {
  context.reportProgress?.({ phase: "parsing-input", progress: 0.05 });
  context.throwIfCancelled?.();
  await context.yieldIfNeeded?.();

  const settings = effectiveOptions(options);
  const result = calculateTableColumn(input, settings);

  context.reportProgress?.({ phase: "building-output", progress: 0.75 });
  context.throwIfCancelled?.();
  await context.yieldIfNeeded?.();

  const outputFormat = settings.outputFormat;
  const tsv = makeCalculatedTableTsv(result.outputColumns, result.outputRows);
  const outputs = {
    tsv,
    report: result.report
  };

  context.reportProgress?.({ phase: "finished", progress: 1 });

  return makeToolResult({
    output: outputs[outputFormat],
    download: {
      filename: outputFormat === "report" ? "table-column-calculator.txt" : "table-column-calculator.tsv",
      mimeType: outputFormat === "report" ? "text/plain;charset=utf-8" : "text/tab-separated-values;charset=utf-8"
    },
    optionsUsed: settings,
    optionsUsedIsComplete: true,
    warnings: result.warnings,
    recordsProcessed: result.rows.length,
    streams: {
      report: makeTextStream(result.report, "text/plain"),
      table: makeTableStream(result.outputColumns, result.outputRows, "table-column-calculator")
    }
  });
}
