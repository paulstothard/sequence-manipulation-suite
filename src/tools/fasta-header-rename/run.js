import {
  fastaHeaderRenameTableColumns,
  renameFastaHeaders
} from "../../core/fasta-header-rename.js";
import { resolveFastaSourceInput } from "../fasta-source-runner.js";
import { exportDelimitedTable } from "../../core/table.js";
import { makeTableStream, makeTextStream, makeToolResult } from "../../core/workflow.js";

const OUTPUT_FORMATS = new Set(["fasta", "report", "tsv"]);
const INPUT_SCOPE_NOTE = "Removal of line wrapping and whitespace between sequence characters changes formatting only. Sequence letters retain their case and order.";
const INDEXED_HEADER_NOTE = "Indexed FASTA uses sequence names from the FAI; full original header descriptions are available in paste/upload mode.";

function usesIndexedInput(options) {
  if (options.sourceMode === "loaded") return false;
  return ["indexed", "bgzf"].includes(options.sourceMode) ||
    Boolean(options.fastaFile?.slice || options.faiFile?.text || options.gziFile?.slice);
}

function normalizeOutputFormat(value) {
  return OUTPUT_FORMATS.has(value) ? value : "fasta";
}

function requestedStreams(format, requested = []) {
  const valid = new Set(["primary", "warnings", "fasta", "report", "table", "sequenceRecords"]);
  if (!Array.isArray(requested) || requested.some((stream) => !valid.has(stream))) {
    throw new Error("Invalid requested FASTA Header Rename output streams.");
  }
  const wanted = new Set(requested);
  if (format === "fasta") {
    wanted.add("fasta");
    wanted.add("sequenceRecords");
  } else {
    wanted.add(format === "tsv" ? "table" : "report");
  }
  return wanted;
}

function makeTsv(rows) {
  const columns = fastaHeaderRenameTableColumns.map((column) => ({ ...column, label: column.id }));
  return exportDelimitedTable(columns, rows, "\t");
}

function checkCancellation(context) {
  context.signal?.throwIfAborted();
  context.throwIfCancelled?.();
}

export async function runFastaHeaderRename(input, options = {}, context = {}) {
  context.reportProgress?.({ phase: "parsing-input", progress: 0.05 });
  checkCancellation(context);
  await context.yieldIfNeeded?.();
  checkCancellation(context);

  const outputFormat = normalizeOutputFormat(options.outputFormat);
  const wanted = requestedStreams(outputFormat, options.requestedOutputStreams);
  const indexed = usesIndexedInput(options);
  if (options.sourceMode === "bgzf" && !options.gziFile?.slice) {
    throw new Error("Choose the matching .gzi index for BGZF FASTA input.");
  }
  const sourceOptions = options.sourceMode === "indexed" ? { ...options, gziFile: undefined } : options;
  const resolvedInput = indexed
    ? await resolveFastaSourceInput(input, sourceOptions, context)
    : { input, warnings: [] };
  checkCancellation(context);
  const result = renameFastaHeaders(resolvedInput.input, options, wanted);
  if (resolvedInput.warnings.length) {
    result.warnings.unshift(...resolvedInput.warnings);
  }

  context.reportProgress?.({ phase: "building-output", progress: 0.75 });
  checkCancellation(context);
  await context.yieldIfNeeded?.();
  checkCancellation(context);

  const tsv = outputFormat === "tsv" ? makeTsv(result.tableRows) : "";
  const outputs = {
    fasta: result.fasta,
    report: result.report,
    tsv
  };
  const filenames = {
    fasta: "renamed-headers.fasta",
    report: "fasta-header-rename-report.txt",
    tsv: "fasta-header-rename.tsv"
  };
  const mimeTypes = {
    fasta: "text/plain;charset=utf-8",
    report: "text/plain;charset=utf-8",
    tsv: "text/tab-separated-values;charset=utf-8"
  };

  const effective = result.options;
  const sourceMode = indexed ? (sourceOptions.gziFile?.slice ? "bgzf" : "indexed") : "loaded";
  const optionsUsed = {
    sourceMode,
    ...(indexed && options.fastaFile?.name ? { fastaFilename: options.fastaFile.name } : {}),
    ...(indexed && options.faiFile?.name ? { indexFilename: options.faiFile.name } : {}),
    ...(sourceMode === "bgzf" && sourceOptions.gziFile?.name ? { gziFilename: sourceOptions.gziFile.name } : {}),
    ...(effective.findText ? {
      findText: effective.findText,
      replaceText: effective.replaceText,
      findMode: effective.useRegex ? "regex" : "plain",
      ...(effective.useRegex ? { regexFlags: effective.regexFlags } : {})
    } : {}),
    ...(effective.prefix ? { prefix: effective.prefix } : {}),
    ...(effective.suffix ? { suffix: effective.suffix } : {}),
    safeIds: effective.safeIds,
    numberMode: effective.numberMode,
    ...(effective.numberMode !== "none" ? {
      numberStart: effective.numberStart, numberWidth: effective.numberWidth
    } : {}),
    ...(wanted.has("fasta") ? { lineWidth: effective.lineWidth } : {}),
    outputFormat
  };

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
      INPUT_SCOPE_NOTE,
      ...(indexed ? [INDEXED_HEADER_NOTE, "A text checksum describes submitted text. Attached FASTA and index files are identified by name."] : [])
    ],
    optionsUsed,
    optionsUsedIsComplete: true,
    recordsProcessed: result.records.length,
    basesProcessed: result.basesProcessed,
    processedUnitLabel: "sequence character",
    charactersRemoved: 0,
    streams: {
      ...(wanted.has("fasta") ? { fasta: makeTextStream(result.fasta, "text/x-fasta") } : {}),
      ...(wanted.has("report") ? { report: makeTextStream(result.report, "text/plain") } : {}),
      ...(wanted.has("table") ? { table: makeTableStream(fastaHeaderRenameTableColumns, result.tableRows, "fasta-header-rename") } : {}),
      ...(wanted.has("sequenceRecords") ? { sequenceRecords: {
        kind: "sequence-records",
        schema: "fasta-header-rename-records",
        records: result.renamedRecords
      } } : {})
    }
  });
}
