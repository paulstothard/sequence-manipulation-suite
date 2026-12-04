import {
  fastaLengthFilterTableColumns,
  FASTA_LENGTH_FILTER_LIMITS,
  makeFastaLengthFilterOutputPlan,
  filterFastaRecordSource
} from "../../core/fasta-length-filter.js";
import { BoundedTextBuilder } from "../../core/bounded-text-builder.js";
import { escapeDelimitedValue } from "../../core/table.js";
import { openFastaRecordSource } from "../../core/fasta-record-source.js";
import { makeTableStream, makeTextStream, makeToolResult } from "../../core/workflow.js";
import { applyDisabledFastaSourceLimits, effectiveToolLimit } from "../../core/tool-limit-policy.js";

function selectedOutputLimit(value) {
  if (value === Infinity) return Infinity;
  const parsed = Number.parseInt(value, 10);
  return Number.isSafeInteger(parsed) && parsed > 0
    ? parsed
    : FASTA_LENGTH_FILTER_LIMITS.maxMaterializedOutputCharacters;
}

function makeFastaDecisionTsv(rows, maxCharacters) {
  const builder = new BoundedTextBuilder(maxCharacters, "FASTA decision table output");
  const ids = fastaLengthFilterTableColumns.map(column => column.id);
  builder.append(ids.join("\t"));
  for (const row of rows) {
    builder.append("\n");
    builder.append(ids.map(id => escapeDelimitedValue(row[id], "\t")).join("\t"));
  }
  return builder.toString();
}

function sourceOptionsUsed(source, options, inputText, result, outputFormat) {
  const streamed = source.sourceMode === "loaded" ? options.loadedFastaFile : options.fastaFile;
  const activeFile = streamed?.stream || (source.sourceMode !== "loaded" && streamed?.slice) ? streamed : null;
  const normalized = result.options;
  const formatLimit = limit => Number.isFinite(limit) ? limit : "disabled";
  return {
    source: source.sourceLabel,
    sourceMode: source.sourceMode,
    ...(activeFile?.name ? { sourceFilename: activeFile.name } : {}),
    ...(source.sourceMode !== "loaded" && options.faiFile?.name ? { fastaIndexFilename: options.faiFile.name } : {}),
    ...(source.sourceMode === "bgzf" && options.gziFile?.name ? { bgzfIndexFilename: options.gziFile.name } : {}),
    activeTextInputCharacters: activeFile ? 0 : String(inputText ?? "").length,
    minLength: normalized.minLength,
    maxLength: Number.isFinite(normalized.maxLength) ? normalized.maxLength : "unbounded",
    ...(normalized.titleContains ? { titleContains: normalized.titleContains } : {}),
    ...(normalized.sequenceContains ? { sequenceContains: normalized.sequenceContains } : {}),
    ...(normalized.minGcPercent !== null ? { minGcPercent: normalized.minGcPercent } : {}),
    ...(normalized.maxGcPercent !== null ? { maxGcPercent: normalized.maxGcPercent } : {}),
    ...(normalized.maxAmbiguousCount !== null ? { maxAmbiguousCount: normalized.maxAmbiguousCount } : {}),
    selectionAction: normalized.selectionAction,
    sortMode: normalized.sortMode,
    trimTerminalPolyAt: normalized.trimTerminalPolyAt,
    ...(normalized.trimTerminalPolyAt ? { polyAtMinLength: normalized.polyAtMinLength } : {}),
    joinSelectedRecords: normalized.joinSelectedRecords,
    ...(normalized.joinSelectedRecords ? { joinedTitle: normalized.joinedTitle } : {}),
    outputFormat,
    ...(outputFormat === "filtered-fasta" || outputFormat === "removed-fasta" ? { lineWidth: normalized.lineWidth } : {}),
    sourceFileByteLimit: formatLimit(source.limits.maxSourceBytes),
    decodedTextByteLimit: formatLimit(source.limits.maxDecodedBytes),
    sourceRecordLimit: formatLimit(source.limits.maxRecords),
    sourceSequenceCharacterLimit: formatLimit(source.limits.maxAcceptedBases),
    outputCharacterLimit: formatLimit(options.maxMaterializedOutputCharacters)
  };
}

export async function runFastaLengthFilter(input, options = {}, context = {}) {
  context.reportProgress?.({ phase: "parsing-input", progress: 0.05 });
  context.throwIfCancelled?.();
  await context.yieldIfNeeded?.();

  const maxOutputCharacters = effectiveToolLimit(options, "filterOutput", selectedOutputLimit(options.maxMaterializedOutputCharacters));
  const sourceOptions = applyDisabledFastaSourceLimits({
    ...options,
    allowRawSequence: true,
    maxMaterializedOutputCharacters: maxOutputCharacters
  }, {
    maxSourceBytes: "filterSourceFile",
    maxDecodedSourceBytes: "filterDecodedText",
    maxSourceRecords: "filterRecords",
    maxSourceBases: "filterRecords"
  });
  const source = await openFastaRecordSource(input, sourceOptions, context);
  const result = await filterFastaRecordSource(source, sourceOptions, context);

  context.reportProgress?.({ phase: "building-output", progress: 0.75 });
  context.throwIfCancelled?.();
  await context.yieldIfNeeded?.();

  const { format: outputFormat, streams } = makeFastaLengthFilterOutputPlan(options);
  const tsv = streams.has("table")
    ? makeFastaDecisionTsv(result.tableRows, maxOutputCharacters)
    : "";
  const outputs = {
    "filtered-fasta": result.keptFasta,
    "removed-fasta": result.removedFasta,
    report: result.report,
    tsv
  };
  const filenames = {
    "filtered-fasta": "filtered-selected.fasta",
    "removed-fasta": "removed-selected.fasta",
    report: "fasta-filter-select-report.txt",
    tsv: "fasta-filter-select.tsv"
  };
  const mimeTypes = {
    "filtered-fasta": "text/plain;charset=utf-8",
    "removed-fasta": "text/plain;charset=utf-8",
    report: "text/plain;charset=utf-8",
    tsv: "text/tab-separated-values;charset=utf-8"
  };
  if (outputs[outputFormat].length > maxOutputCharacters) {
    throw new Error(`Selected output contains ${outputs[outputFormat].length.toLocaleString()} characters, above the current materialized-output limit of ${maxOutputCharacters.toLocaleString()}.`);
  }

  context.reportProgress?.({ phase: "finished", progress: 1 });

  return makeToolResult({
    output: outputs[outputFormat],
    download: {
      filename: filenames[outputFormat],
      mimeType: mimeTypes[outputFormat]
    },
    warnings: result.warnings,
    notes: [
      ...result.notes,
      `${result.keptCount.toLocaleString()} record(s) selected; ${result.removedCount.toLocaleString()} not selected.`,
      "Length, title, and literal sequence filters apply before optional cleanup. Table rows retain input order; sort affects selected FASTA records.",
      ...(result.options.minGcPercent !== null || result.options.maxGcPercent !== null || result.options.maxAmbiguousCount !== null
        ? ["GC and ambiguous-character filters use the nucleotide alphabet. GC divides the G/C count by A/C/G/T/U count; values without any comparable letters are unavailable."]
        : [])
    ],
    optionsUsed: sourceOptionsUsed(source, sourceOptions, input, result, outputFormat),
    optionsUsedIsComplete: true,
    recordsProcessed: result.records.length,
    basesProcessed: result.basesProcessed,
    processedUnitLabel: "sequence character",
    charactersRemoved: source.stats.ignoredSequenceWhitespace,
    streams: {
      ...(streams.has("filteredFasta") ? { filteredFasta: makeTextStream(result.keptFasta, "text/x-fasta") } : {}),
      ...(streams.has("removedFasta") ? { removedFasta: makeTextStream(result.removedFasta, "text/x-fasta") } : {}),
      ...(streams.has("sequenceRecords") ? { sequenceRecords: {
        kind: "sequence-records",
        schema: "fasta-length-filter-records",
        records: result.keptRecords
      } } : {}),
      ...(streams.has("table") ? { table: makeTableStream(fastaLengthFilterTableColumns, result.tableRows, "fasta-length-filter") } : {}),
      ...(streams.has("report") ? { report: makeTextStream(result.report, "text/plain") } : {})
    }
  });
}
