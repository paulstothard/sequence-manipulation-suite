import {
  makeReshapedTableTsv,
  reshapeTable
} from "../../core/table-reshape.js";
import { makeTableStream, makeTextStream, makeToolResult } from "../../core/workflow.js";

import { tableReshapeMetadata } from "./metadata.js";

function collectDefaults(options) {
  return Object.fromEntries(options.flatMap(option => option.type === "group"
    ? Object.entries(collectDefaults(option.options ?? []))
    : option.id && option.defaultValue !== undefined ? [[option.id, option.defaultValue]] : []));
}

const DEFAULT_OPTIONS = Object.freeze(collectDefaults(tableReshapeMetadata.options));
const DELIMITERS = new Set(["auto", "tab", "comma", "semicolon", "pipe"]);
const DUPLICATE_MODES = new Set(["first", "last", "sum", "mean"]);

function effectiveOptions(options) {
  const settings = { ...DEFAULT_OPTIONS, ...Object.fromEntries(Object.entries(options).filter(([, value]) => value !== undefined)) };
  settings.mode = settings.mode === "wide-to-long" ? "wide-to-long" : "long-to-wide";
  settings.delimiter = settings.delimiter == null ? "auto" : DELIMITERS.has(settings.delimiter) ? settings.delimiter : "tab";
  settings.hasHeader = settings.hasHeader !== false;
  settings.trimCells = settings.trimCells !== false;
  settings.outputFormat = normalizeOutputFormat(settings.outputFormat);
  if (settings.mode === "wide-to-long") {
    settings.namesTo = settings.namesTo || "feature";
    settings.valuesTo = settings.valuesTo || "value";
    delete settings.namesFrom;
    delete settings.valuesFrom;
    delete settings.duplicateMode;
  } else {
    settings.duplicateMode = DUPLICATE_MODES.has(settings.duplicateMode) ? settings.duplicateMode : "first";
    delete settings.valueColumns;
    delete settings.namesTo;
    delete settings.valuesTo;
  }
  return settings;
}

const OUTPUT_FORMATS = new Set(["tsv", "report"]);

function normalizeOutputFormat(value) {
  return OUTPUT_FORMATS.has(value) ? value : "tsv";
}

export async function runTableReshape(input, options = {}, context = {}) {
  context.reportProgress?.({ phase: "parsing-input", progress: 0.05 });
  context.throwIfCancelled?.();
  await context.yieldIfNeeded?.();

  const settings = effectiveOptions(options);
  const result = reshapeTable(input, settings);

  context.reportProgress?.({ phase: "building-output", progress: 0.75 });
  context.throwIfCancelled?.();
  await context.yieldIfNeeded?.();

  const outputFormat = settings.outputFormat;
  const tsv = makeReshapedTableTsv(result.outputColumns, result.outputRows);
  const outputs = {
    tsv,
    report: result.report
  };

  context.reportProgress?.({ phase: "finished", progress: 1 });

  return makeToolResult({
    output: outputs[outputFormat],
    download: {
      filename: outputFormat === "report" ? "table-reshape.txt" : "table-reshape.tsv",
      mimeType: outputFormat === "report" ? "text/plain;charset=utf-8" : "text/tab-separated-values;charset=utf-8"
    },
    optionsUsed: settings,
    optionsUsedIsComplete: true,
    warnings: result.warnings,
    notes: result.notes,
    recordsProcessed: result.rows.length,
    streams: {
      report: makeTextStream(result.report, "text/plain"),
      table: makeTableStream(result.outputColumns, result.outputRows, "table-reshape")
    }
  });
}
