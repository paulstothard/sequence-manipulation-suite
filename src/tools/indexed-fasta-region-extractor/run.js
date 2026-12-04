import {
  indexedFastaRegionColumns,
  parseIndexedFastaExampleBundle,
  parseIndexedFastaRegions,
  readLoadedFastaRegions,
  readIndexedFastaRegions,
  resolveIndexedFastaRegionInput
} from "../../core/indexed-genomics/indexed-fasta-reader.js";
import { makeDnaViewerData, makeDnaViewerStream } from "../../core/dna-viewer-data.js";
import { exportDelimitedTable } from "../../core/table.js";
import { makeTableStream, makeTextStream, makeToolResult } from "../../core/workflow.js";
import { SAMTOOLS_VERSION } from "../../core/indexed-genomics/biowasm-hts.js";
import { FASTA_REGION_DEFAULTS as D, FASTA_REGION_LIMITS as L } from "./limits.js";
import { effectiveToolLimit } from "../../core/tool-limit-policy.js";

const OUTPUT_FORMATS = new Set(["fasta", "table-tsv", "interactive-viewer", "report"]);

const OUTPUT_STREAMS = new Set(["primary", "warnings", "viewer", "report", "regionTable", "sequenceRecords"]);
function wantedOutputs(format, requests = []) {
  if (!Array.isArray(requests) || requests.some(id => !OUTPUT_STREAMS.has(id))) throw new Error("Invalid requested FASTA region output streams.");
  const wanted = new Set(requests);
  if (format === "fasta") wanted.add("sequenceRecords");
  else if (format === "table-tsv") wanted.add("regionTable");
  else wanted.add("report");
  if (format === "interactive-viewer") { wanted.add("viewer"); wanted.add("sequenceRecords"); }
  return wanted;
}

function shouldUseIndexedSource(input, options) {
  if (options.sourceMode === "loaded") return false;
  return ["indexed", "bgzf"].includes(options.sourceMode) ||
    Boolean(options.fastaFile?.slice || options.faiFile?.text || options.gziFile?.slice) ||
    Boolean(parseIndexedFastaExampleBundle(input));
}

function makeReport(result) {
  return [
    "FASTA region extractor",
    "",
    `Source: ${result.sourceLabel ?? "loaded FASTA"}`,
    `Reader: ${result.backendLabel ?? "loaded FASTA scanner"}`,
    `Source sequences: ${result.indexedSequences.length}`,
    `Regions requested: ${result.requestedCount}`,
    `Regions extracted: ${result.rows.length}`,
    "",
    "Coordinate policy: ranges are 1-based inclusive in the UI and output table.",
    "Reader policy: loaded FASTA and ordinary FASTA.GZ are scanned after browser loading; prepared FASTA+FAI and BGZF FASTA+FAI+GZI bundles use random-access region reads. Ordinary gzip FASTA is not random-access indexed FASTA."
  ].join("\n") + "\n";
}

function normalizePositiveInteger(value, fallback) {
  if (value === undefined || value === null || value === "") return fallback;
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number <= 0) {
    throw new Error("Maximum bases per region must be a positive safe integer.");
  }
  return number;
}

function makeRegionViewer(sequenceRecords, alphabet) {
  return makeDnaViewerData(sequenceRecords.map((record, index) => ({
    id: `fasta-region-${index + 1}`,
    title: record.title,
    sequence: record.sequence,
    length: record.sequence.length,
    topology: "linear",
    tracks: [],
    hideSequenceInterpretationControls: !alphabet
  })), {
    title: "FASTA region viewer",
    layout: "linear",
    alphabet
  });
}

async function checkSourceBudget(text, label, maximum, context) {
  if (text.length > maximum) throw new Error(`${label} exceeds the fixed ${maximum.toLocaleString("en-US")}-character limit.`);
  let start = 0;
  let lines = 0;
  while (start < text.length) {
    let end = text.indexOf("\n", start);
    if (end < 0) end = text.length;
    if (end - start > L.lineCharacters) throw new Error(`${label} contains a line longer than ${L.lineCharacters.toLocaleString("en-US")} characters.`);
    if (++lines > L.sourceLines) throw new Error(`${label} exceeds the fixed line-count limit.`);
    start = end + 1;
    if (lines % 256 === 0) await context.yieldIfNeeded();
  }
  context.throwIfCancelled();
}

async function checkRequestBudget(input, options, useIndexedSource, context) {
  await checkSourceBudget(String(input ?? ""), "Loaded FASTA text", L.sourceCharacters, context);
  const rangesText = String(options.rangeText ?? "").trim() || (useIndexedSource ? parseIndexedFastaExampleBundle(input)?.rangesText : "") || "";
  await checkSourceBudget(rangesText, "Region request text", L.rangeCharacters, context);
  const regions = parseIndexedFastaRegions(rangesText);
  if (regions.length > L.requestedRegions) throw new Error(`At most ${L.requestedRegions.toLocaleString("en-US")} regions may be requested per run.`);
  let requestedCharacters = 0;
  for (const region of regions) {
    if (Number.isSafeInteger(region.start) && Number.isSafeInteger(region.end) && region.start > 0 && region.end >= region.start) {
      requestedCharacters += region.end - region.start + 1;
      if (requestedCharacters > L.requestedCharacters) throw new Error(`Requested spans exceed the fixed ${L.requestedCharacters.toLocaleString("en-US")}-character budget.`);
    }
  }
  if (useIndexedSource) for (const [key, label] of [["faiFile", "FAI"], ["gziFile", "GZI"]]) {
    if (options[key]?.size > L.sidecarBytes) throw new Error(`${label} index exceeds the fixed sidecar byte limit.`);
  }
}

function cancellationContext(context) {
  const check = () => {
    context.throwIfCancelled?.();
    if (context.signal?.aborted) {
      const error = new Error("FASTA region extraction was cancelled.");
      error.name = "AbortError";
      throw error;
    }
  };
  return { ...context, throwIfCancelled: check, yieldIfNeeded: async () => {
    check();
    await context.yieldIfNeeded?.();
    check();
  } };
}

export async function runIndexedFastaRegionExtractor(input, options = {}, context = {}) {
  context = cancellationContext(context);
  context.throwIfCancelled();
  const useIndexedSource = shouldUseIndexedSource(input, options);
  const sourceOptions = options.sourceMode === "indexed" ? { ...options, gziFile: undefined } : options;
  const activeInput = useIndexedSource && sourceOptions.fastaFile?.slice ? "" : input;
  if (options.sourceMode === "bgzf" && !options.gziFile?.slice) throw new Error("Choose the matching .gzi index for BGZF FASTA mode.");
  context.reportProgress?.({ phase: useIndexedSource ? "reading-index" : "reading-fasta", progress: 0.05 });
  context.throwIfCancelled?.();
  const alphabet = ["dna-rna", "protein"].includes(options.recordAlphabet) ? options.recordAlphabet : "";
  const outputFormat = OUTPUT_FORMATS.has(options.outputFormat) ? options.outputFormat : D.outputFormat;
  const wanted = wantedOutputs(outputFormat, options.requestedOutputStreams);
  const maxBasesPerRegion = effectiveToolLimit(
    options,
    "maxBasesPerRegion",
    normalizePositiveInteger(options.maxBasesPerRegion, D.maxBasesPerRegion)
  );
  await checkRequestBudget(activeInput, sourceOptions, useIndexedSource, context);
  const result = useIndexedSource
    ? await readIndexedFastaRegions({
      ...(await resolveIndexedFastaRegionInput(activeInput, sourceOptions)),
      maxBasesPerRegion
    }, context)
    : await readLoadedFastaRegions(input, options.rangeText ?? "", context);
  const tableTsv = outputFormat === "table-tsv" ? exportDelimitedTable(indexedFastaRegionColumns.map(column => ({ ...column, label: column.id })), result.rows, "\t") : "";
  const report = wanted.has("report") ? makeReport(result) : "";
  const viewer = wanted.has("viewer") ? makeRegionViewer(result.sequenceRecords, alphabet) : null;
  const output = outputFormat === "table-tsv"
    ? tableTsv
    : outputFormat === "fasta"
      ? result.fasta
      : report;
  if ([output, tableTsv, report, result.fasta].some(value => value.length > L.outputCharacters)) throw new Error("FASTA region output exceeds the fixed output-character limit.");
  context.throwIfCancelled();
  context.reportProgress?.({ phase: "finished", progress: 1 });
  return makeToolResult({
    output,
    download: {
      filename: outputFormat === "table-tsv"
        ? "fasta-regions.tsv"
        : outputFormat === "report"
          ? "fasta-region-extractor.txt"
          : outputFormat === "interactive-viewer"
            ? "fasta-region-viewer.txt"
            : "fasta-regions.fasta",
      mimeType: outputFormat === "table-tsv"
        ? "text/tab-separated-values;charset=utf-8"
        : outputFormat === "fasta"
          ? "text/x-fasta;charset=utf-8"
          : "text/plain;charset=utf-8"
    },
    warnings: result.warnings,
    processedUnitLabel: "sequence character",
    optionsUsedIsComplete: true,
    optionsUsed: {
      sourceMode: useIndexedSource ? result.sourceLabel.includes("BGZF") ? "bgzf" : "indexed" : "loaded",
      source: result.sourceLabel,
      reader: result.backendLabel,
      ...(result.backend === "samtools-faidx" ? { samtoolsVersion: SAMTOOLS_VERSION } : {}),
      ...(useIndexedSource ? {
        ...(sourceOptions.fastaFile?.name ? { fastaFilename: sourceOptions.fastaFile.name } : {}),
        ...(sourceOptions.faiFile?.name ? { indexFilename: sourceOptions.faiFile.name } : {}),
        ...(result.sourceLabel.includes("BGZF") && sourceOptions.gziFile?.name ? { gziFilename: sourceOptions.gziFile.name } : {}),
        maxBasesPerRegion
      } : { loadedTextCharacters: String(input ?? "").length }),
      rangeText: String(options.rangeText ?? "").trim() || (useIndexedSource ? parseIndexedFastaExampleBundle(activeInput)?.rangesText : "") || "",
      outputFormat,
      recordAlphabet: alphabet || "unspecified"
    },
    notes: [
      "Requests use positive 1-based inclusive coordinates in the source record; the table retains those coordinates and the extracted viewer ruler starts at 1 for each crop.",
      "Loaded FASTA whitespace is removed between sequence characters. Indexed files are read using the matching FAI offsets; a loaded text checksum does not identify file bytes or prove reference/index pairing.",
      "Duplicate request labels and repeated ranges are preserved as separate results. Missing, reversed or out-of-bounds requests are skipped with a warning.",
      ...(alphabet ? [`Record alphabet: ${alphabet}. Extracted sequence letters are preserved.`] : ["Record alphabet is unspecified. Viewer labels use the DNA/RNA base layout with strand and translation controls hidden; choose Protein for protein-viewer interpretation. Workflow records remain untyped."])
    ],
    recordsProcessed: result.rows.length,
    basesProcessed: result.rows.reduce((sum, row) => sum + row.length, 0),
    streams: {
      ...(viewer ? { viewer: makeDnaViewerStream(viewer) } : {}),
      ...(wanted.has("report") ? { report: makeTextStream(report, "text/plain") } : {}),
      ...(wanted.has("regionTable") ? { regionTable: makeTableStream(indexedFastaRegionColumns, result.rows, "indexed-fasta-regions") } : {}),
      ...(wanted.has("sequenceRecords") ? { sequenceRecords: {
        kind: "sequence-records",
        schema: "indexed-fasta-regions",
        label: "Extracted FASTA regions",
        ...(alphabet ? { alphabet } : {}),
        records: result.sequenceRecords
      } } : {})
    },
    visual: viewer ? { viewer } : undefined
  });
}
