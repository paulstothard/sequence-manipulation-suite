import {
  fastaValidationTableColumns,
  checkFastaSummaryCancellation,
  FASTA_SUMMARIZER_LIMITS,
  summarizeFastaSource
} from "../../core/fasta-validator.js";
import { FASTA_RECORD_SOURCE_LIMITS, openFastaRecordSource } from "../../core/fasta-record-source.js";
import { BoundedTextBuilder } from "../../core/bounded-text-builder.js";
import { escapeDelimitedValue } from "../../core/table.js";
import { makeTableStream, makeTextStream, makeToolResult } from "../../core/workflow.js";
import { applyDisabledFastaSourceLimits, effectiveToolLimit } from "../../core/tool-limit-policy.js";

const TABLE_COLUMNS = fastaValidationTableColumns;

function makeSummaryTsv(rows, maxCharacters, materialize = true) {
  const builder = new BoundedTextBuilder(maxCharacters, "FASTA summary table output");
  let measuredCharacters = 0;
  const append = text => {
    if (materialize) builder.append(text);
    else {
      measuredCharacters += text.length;
      if (measuredCharacters > maxCharacters) throw new Error(`FASTA summary table output would contain more than ${maxCharacters.toLocaleString()} characters.`);
    }
  };
  append(TABLE_COLUMNS.map(column => escapeDelimitedValue(column.id, "\t")).join("\t"));
  for (const row of rows) {
    append("\n");
    append(TABLE_COLUMNS.map(column => escapeDelimitedValue(row[column.id], "\t")).join("\t"));
  }
  return builder.toString();
}

function normalizedPositive(value, fallback) {
  if (value === Infinity) return Infinity;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function selectedOutputLimit(value) {
  if (value === Infinity) return Infinity;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0
    ? parsed
    : FASTA_SUMMARIZER_LIMITS.maxMaterializedOutputCharacters;
}

export async function runFastaValidatorNormalizer(input, options = {}, context = {}) {
  context.reportProgress?.({ phase: "parsing-input", progress: 0.05 });
  checkFastaSummaryCancellation(context);
  await context.yieldIfNeeded?.();

  const maxOutputCharacters = effectiveToolLimit(options, "fastaOutput", selectedOutputLimit(options.maxMaterializedOutputCharacters));
  const outputFormat = ["report", "fasta", "tsv"].includes(options.outputFormat) ? options.outputFormat : "report";
  const sourceMode = ["indexed", "bgzf"].includes(options.sourceMode) ? options.sourceMode : "loaded";
  const sourceLimitDefaults = {
    sourceChunkSize: FASTA_RECORD_SOURCE_LIMITS.chunkSize,
    maxSourceBytes: FASTA_RECORD_SOURCE_LIMITS.maxSourceBytes,
    maxDecodedSourceBytes: FASTA_RECORD_SOURCE_LIMITS.maxDecodedBytes,
    maxSourceBases: FASTA_RECORD_SOURCE_LIMITS.maxAcceptedBases,
    maxSourceRecords: FASTA_RECORD_SOURCE_LIMITS.maxRecords,
    maxFastaHeaderCharacters: FASTA_RECORD_SOURCE_LIMITS.maxHeaderCharacters,
    maxTotalFastaHeaderCharacters: FASTA_RECORD_SOURCE_LIMITS.maxTotalHeaderCharacters,
    maxIndexBytes: FASTA_RECORD_SOURCE_LIMITS.maxIndexBytes
  };
  const sourceLimits = Object.fromEntries(Object.entries(sourceLimitDefaults).map(([key, fallback]) => [key, normalizedPositive(options[key], fallback)]));
  const sourceOptions = applyDisabledFastaSourceLimits({
    ...options,
    ...sourceLimits,
    sourceMode,
    ...(sourceMode === "indexed" ? {gziFile: undefined} : {}),
    outputFormat,
    lineWidth: normalizedPositive(options.lineWidth, 60),
    maxReverseComplementBases: normalizedPositive(options.maxReverseComplementBases, FASTA_SUMMARIZER_LIMITS.maxReverseComplementBases),
    maxMaterializedOutputCharacters: maxOutputCharacters
  }, {
    maxSourceBytes: "fastaSourceFile",
    maxDecodedSourceBytes: "fastaDecodedText",
    maxSourceRecords: "fastaRecords",
    maxSourceBases: "fastaRecords"
  });
  const source = await openFastaRecordSource(input, sourceOptions, context);
  const result = await summarizeFastaSource(source, sourceOptions, context);
  context.reportProgress?.({ phase: "building-output", progress: 0.75 });
  checkFastaSummaryCancellation(context);
  await context.yieldIfNeeded?.();

  const tsv = outputFormat === "tsv"
    ? makeSummaryTsv(result.tableRows, maxOutputCharacters)
    : "";
  if (outputFormat !== "tsv" && options.requestedOutputStreams?.includes("table")) makeSummaryTsv(result.tableRows, maxOutputCharacters, false);
  let output = result.report;
  let filename = "fasta-summary-report.txt";
  let mimeType = "text/plain;charset=utf-8";

  if (outputFormat === "fasta") {
    output = result.normalizedFasta;
    filename = "normalized.fasta";
    mimeType = "text/plain;charset=utf-8";
  } else if (outputFormat === "tsv") {
    output = tsv;
    filename = "fasta-summary.tsv";
    mimeType = "text/tab-separated-values;charset=utf-8";
  }

  if (output.length > maxOutputCharacters) {
    throw new Error(`Selected output contains ${output.length.toLocaleString()} characters, above the current materialized-output limit of ${maxOutputCharacters.toLocaleString()}.`);
  }

  checkFastaSummaryCancellation(context);
  context.reportProgress?.({ phase: "finished", progress: 1 });

  return makeToolResult({
    output,
    download: { filename, mimeType },
    warnings: result.warnings,
    notes: [
      "Sequence letters and case are preserved in normalized FASTA; whitespace between letters is removed.",
      "Exact sequence duplicates are compared case-insensitively; repeated records remain in the output.",
      "Formatting diagnostics describe source line structure separately from duplicate status.",
      ...(source.sourceMode !== "loaded" ? ["Indexed scans recover indexed names and sequence spans; full original titles and original line-format diagnostics are unavailable."] : [])
    ],
    optionsUsedIsComplete: true,
    optionsUsed: {
      sourceMode: source.sourceMode,
      source: source.sourceLabel,
      outputFormat,
      checkReverseComplement: sourceOptions.checkReverseComplement === true,
      activeTextInputCharacters: source.sourceMode === "loaded" && !options.loadedFastaFile?.stream ? String(input ?? "").length : 0,
      ...(source.sourceMode === "loaded" && options.loadedFastaFile?.name ? {fastaFilename: options.loadedFastaFile.name} : {}),
      ...(source.sourceMode !== "loaded" ? {
        ...(options.fastaFile?.name ? {fastaFilename: options.fastaFile.name} : {}),
        ...(options.faiFile?.name ? {indexFilename: options.faiFile.name} : {}),
        ...(source.sourceMode === "bgzf" && options.gziFile?.name ? {gziFilename: options.gziFile.name} : {})
      } : {}),
      maxMaterializedOutputCharacters: maxOutputCharacters,
      ...(sourceOptions.checkReverseComplement === true ? {maxReverseComplementBases: sourceOptions.maxReverseComplementBases ?? FASTA_SUMMARIZER_LIMITS.maxReverseComplementBases} : {}),
      ...(outputFormat === "fasta" || options.requestedOutputStreams?.includes("fasta") ? {lineWidth: sourceOptions.lineWidth} : {}),
      sourceLimits: Object.fromEntries(Object.entries(source.limits).map(([key, value]) => [key, value === Infinity ? "disabled" : value]))
    },
    processedUnitLabel: "sequence character",
    recordsProcessed: result.records.length,
    basesProcessed: result.basesProcessed,
    charactersRemoved: source.stats.ignoredSequenceWhitespace,
    streams: {
      ...(outputFormat === "fasta" || options.requestedOutputStreams?.includes("fasta") ? { fasta: makeTextStream(result.normalizedFasta, "text/x-fasta") } : {}),
      ...(outputFormat === "tsv" || options.requestedOutputStreams?.includes("table") ? { table: makeTableStream(TABLE_COLUMNS, result.tableRows, "fasta-validation") } : {}),
      ...(outputFormat === "report" || !["fasta", "tsv"].includes(outputFormat) || options.requestedOutputStreams?.includes("report") ? { report: makeTextStream(result.report, "text/plain") } : {})
    }
  });
}
