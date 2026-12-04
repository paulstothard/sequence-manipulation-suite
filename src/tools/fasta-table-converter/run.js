import {
  TABLE_TO_FASTA_DEFAULTS,
  TABLE_TO_FASTA_LIMITS,
  convertFastaTable,
  fastaTableColumns,
  makeFastaTableTsv
} from "../../core/fasta-table-converter.js";
import { resolveFastaSourceInput } from "../fasta-source-runner.js";
import { makeTableStream, makeTextStream, makeToolResult } from "../../core/workflow.js";

const OUTPUT_FORMATS = new Set(["auto", "table-tsv", "fasta", "report"]);
const STREAM_IDS = new Set(["primary", "fasta", "report", "table", "sequenceRecords", "warnings"]);

function getTableToFastaOutputPlan(options) {
  const format = normalizeOutputFormat(options.outputFormat, TABLE_TO_FASTA_DEFAULTS.outputFormat);
  const selected = format === "auto" ? "fasta" : format;
  const requested = options.requestedOutputStreams ?? [];
  if (!Array.isArray(requested) || requested.some((id) => !STREAM_IDS.has(id))) {
    throw new Error("Invalid requested Table To FASTA output streams.");
  }
  const wanted = new Set(requested);
  wanted.add(selected === "table-tsv" ? "table" : selected);
  if (selected !== "report") wanted.add("sequenceRecords");
  return { selected, wanted };
}

function normalizeOutputFormat(value, fallback = "auto") {
  return OUTPUT_FORMATS.has(value) ? value : fallback;
}

function checkCancellation(context) {
  if (context.signal?.aborted) throw context.signal.reason ?? new DOMException("Run cancelled.", "AbortError");
  context.throwIfCancelled?.();
}

export async function runFastaTableConverter(input, options = {}, context = {}) {
  checkCancellation(context);
  context.reportProgress?.({ phase: "parsing-input", progress: 0.05 });
  await context.yieldIfNeeded?.();
  checkCancellation(context);

  const resolvedInput = options.mode === "fasta-to-table"
    ? await resolveFastaSourceInput(input, options, context)
    : { input, warnings: [] };
  checkCancellation(context);
  const isTableInput = options.mode === "table-to-fasta" ||
    (options.mode !== "fasta-to-table" && !String(resolvedInput.input ?? "").trimStart().startsWith(">"));
  const plan = isTableInput ? getTableToFastaOutputPlan(options) : null;
  const result = convertFastaTable(resolvedInput.input, options, plan ? {
    fasta: plan.wanted.has("fasta"),
    table: plan.wanted.has("table"),
    report: plan.wanted.has("report")
  } : {});
  if (resolvedInput.warnings.length) {
    result.warnings.unshift(...resolvedInput.warnings);
  }

  context.reportProgress?.({ phase: "building-output", progress: 0.75 });
  await context.yieldIfNeeded?.();
  checkCancellation(context);

  const requestedOutputFormat = normalizeOutputFormat(options.outputFormat);
  const outputFormat = plan?.selected ?? (requestedOutputFormat === "auto" ? "table-tsv" : requestedOutputFormat);
  const isWanted = (id) => !plan || plan.wanted.has(id);
  const recordAlphabet = result.tableSettings ? result.tableSettings.recordAlphabet : "dna-rna";
  const tsv = isWanted("table") && (plan || outputFormat === "table-tsv") ? makeFastaTableTsv(result.tableRows, {
    useColumnIds: Boolean(plan),
    maxCharacters: plan ? TABLE_TO_FASTA_LIMITS.outputCharacters : Infinity,
    materialize: outputFormat === "table-tsv"
  }) : "";
  const outputs = {
    "table-tsv": tsv,
    fasta: result.fasta,
    report: result.report
  };

  checkCancellation(context);
  context.reportProgress?.({ phase: "finished", progress: 1 });

  return makeToolResult({
    output: outputs[outputFormat],
    download: {
      filename: outputFormat === "fasta" ? "fasta-table-converter.fasta" : outputFormat === "table-tsv" ? "fasta-table-converter.tsv" : "fasta-table-converter.txt",
      mimeType: outputFormat === "fasta" ? "text/x-fasta;charset=utf-8" : outputFormat === "table-tsv" ? "text/tab-separated-values;charset=utf-8" : "text/plain;charset=utf-8"
    },
    warnings: result.warnings,
    recordsProcessed: result.sequenceRecords.length,
    ...(result.mode === "table-to-fasta" ? {
      basesProcessed: result.totalSequenceCharacters,
      processedUnitLabel: "sequence character",
      charactersRemoved: result.sequenceWhitespaceRemoved,
      optionsUsed: { ...result.tableSettings, outputFormat },
      optionsUsedIsComplete: true
    } : {}),
    streams: {
      ...(isWanted("fasta") ? { fasta: makeTextStream(result.fasta, "text/x-fasta") } : {}),
      ...(isWanted("report") ? { report: makeTextStream(result.report, "text/plain") } : {}),
      ...(isWanted("table") ? { table: makeTableStream(fastaTableColumns, result.tableRows, "fasta-table-converter") } : {}),
      ...(isWanted("sequenceRecords") ? { sequenceRecords: {
        kind: "sequence-records",
        ...(recordAlphabet !== "unspecified" ? { alphabet: recordAlphabet } : {}),
        ...(result.mode === "table-to-fasta" ? { label: "FASTA sequence records" } : {}),
        schema: "fasta-table-converter",
        records: result.sequenceRecords
      } } : {})
    }
  });
}

export { runFastaToTable } from "./fasta-to-table-run.js";

export async function runTableToFasta(input, options = {}, context = {}) {
  return runFastaTableConverter(input, {
    ...options,
    mode: "table-to-fasta",
    outputFormat: normalizeOutputFormat(options.outputFormat, TABLE_TO_FASTA_DEFAULTS.outputFormat)
  }, context);
}
