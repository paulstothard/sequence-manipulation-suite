import {
  buildFastaFaiIndex,
  checkFastaIndexCancellation,
  checkFastaIndexHardByteLimit,
  fastaFaiIndexColumns,
  fastaIndexByteLength,
  FASTA_INDEX_HARD_LIMITS,
  FASTA_INDEX_UNCOMPRESSED_ERROR,
  hasCompressedFastaIndexFilename,
  makeFastaIndexReport
} from "../../core/fasta-index-creator.js";
import { exportDelimitedTable } from "../../core/table.js";
import { makeTableStream, makeTextStream, makeToolResult } from "../../core/workflow.js";
import { effectiveToolLimit } from "../../core/tool-limit-policy.js";

const OUTPUT_FORMATS = new Set(["fai", "table", "report"]);

function normalizeOutputFormat(value) {
  return OUTPUT_FORMATS.has(value) ? value : "fai";
}

function checkByteLimit(byteLength, limit) {
  checkFastaIndexHardByteLimit(byteLength);
  if (byteLength > limit) {
    throw new Error(`Input has ${byteLength} bytes, which exceeds the current FASTA index creator limit of ${limit} bytes.`);
  }
}

async function readFastaIndexFile(file, limit, context) {
  if (hasCompressedFastaIndexFilename(file.name)) {
    throw new Error(FASTA_INDEX_UNCOMPRESSED_ERROR);
  }
  if (typeof file.arrayBuffer !== "function") throw new Error("Could not read the selected FASTA file.");
  checkByteLimit(file.size, limit);
  checkFastaIndexCancellation(context);
  const bytes = new Uint8Array(await file.arrayBuffer());
  checkFastaIndexCancellation(context);
  checkByteLimit(bytes.byteLength, limit);
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    throw new Error(FASTA_INDEX_UNCOMPRESSED_ERROR);
  }
  try {
    // Keep the BOM in the decoded text so the scanner can count its bytes.
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new Error("The selected FASTA is not valid UTF-8. Use an uncompressed ASCII or UTF-8 FASTA file.");
  }
}

export async function runFastaIndexCreator(input, options = {}, context = {}) {
  const configuredLimit = Number(options.maxInputCharacters);
  const maxInputBytes = effectiveToolLimit(options, "maxInputCharacters",
    Number.isSafeInteger(configuredLimit) && configuredLimit > 0 ? configuredLimit : 50_000_000);

  context.reportProgress?.({ phase: "indexing-fasta", progress: 0.05 });
  checkFastaIndexCancellation(context);
  await context.yieldIfNeeded?.();

  const file = options.fastaInputFile;
  const text = file
    ? await readFastaIndexFile(file, maxInputBytes, context)
    : String(input ?? "");
  if (!file) checkByteLimit(fastaIndexByteLength(text), maxInputBytes);
  const result = await buildFastaFaiIndex(text, { ...options, inputFilename: file?.name ?? options.inputFilename }, context);

  context.reportProgress?.({ phase: "building-output", progress: 0.8 });
  checkFastaIndexCancellation(context);
  await context.yieldIfNeeded?.();

  const outputFormat = normalizeOutputFormat(options.outputFormat);
  const requested = Array.isArray(options.requestedFastaIndexOutputs) ? options.requestedFastaIndexOutputs : [];
  const wanted = new Set([outputFormat, ...requested.filter((id) => OUTPUT_FORMATS.has(id))]);
  const faiText = wanted.has("fai") ? result.faiText : "";
  const tableText = outputFormat === "table" ? exportDelimitedTable(fastaFaiIndexColumns, result.rows, "\t") : "";
  const report = wanted.has("report") ? makeFastaIndexReport(result) : "";
  const output = outputFormat === "table" ? tableText : outputFormat === "report" ? report : faiText;
  const fastaFilename = file
    ? String(file.name ?? "").split(/[\\/]/).at(-1) || "sequence.fasta"
    : "sequence.fasta";
  const filename = outputFormat === "table"
    ? "fasta-index-table.tsv"
    : outputFormat === "report"
      ? "fasta-index-report.txt"
      : `${fastaFilename}.fai`;
  const downloads = outputFormat === "fai" && !file
    ? [{
      label: "Download matching FASTA",
      filename: fastaFilename,
      exactFilename: true,
      mimeType: "text/x-fasta;charset=utf-8",
      text
    }]
    : [];
  const mimeType = outputFormat === "table"
    ? "text/tab-separated-values;charset=utf-8"
    : "text/plain;charset=utf-8";

  context.reportProgress?.({ phase: "finished", progress: 1 });

  return makeToolResult({
    output,
    download: { filename, mimeType, ...(outputFormat === "fai" ? { exactFilename: true } : {}) },
    downloads,
    warnings: result.warnings,
    notes: [
      file
        ? "Byte offsets refer to the original uncompressed local file, including its line endings."
        : "Byte offsets refer to the UTF-8 bytes of the entered text. Use the matching FASTA download when saving a .fai.",
      "The index uses zero-based byte offsets; bases per line excludes line endings and bytes per line includes them."
    ],
    optionsUsed: {
      source: file ? "Uncompressed local FASTA file" : "Entered FASTA text",
      ...(file?.name ? { fastaFilename } : {}),
      inputBytes: result.inputBytes,
      lineEndings: result.lineEndings,
      outputFormat,
      adjustableInputByteLimit: Number.isFinite(maxInputBytes) ? maxInputBytes : "disabled",
      fixedInputByteLimit: FASTA_INDEX_HARD_LIMITS.maxInputBytes,
      fixedRecordLimit: FASTA_INDEX_HARD_LIMITS.maxRecords
    },
    optionsUsedIsComplete: true,
    recordsProcessed: result.rows.length,
    basesProcessed: result.totalBases,
    processedUnitLabel: "sequence character",
    streams: {
      ...(wanted.has("fai") ? { fai: makeTextStream(faiText, "text/plain") } : {}),
      ...(wanted.has("report") ? { report: makeTextStream(report, "text/plain") } : {}),
      ...(wanted.has("table") ? { table: makeTableStream(fastaFaiIndexColumns, result.rows, "fasta-fai-index") } : {})
    }
  });
}
