import {
  checkFastaIdCancellation,
  checkFastaIdLimit,
  fastaIdLimit,
  extractFastaRecordsByIdCooperative,
  fastaExtractByIdColumns,
  makeFastaExtractByIdTsv,
  parseFastaIdList,
  splitFastaExtractByIdInput
} from "../../core/fasta-extract-by-id.js";
import { openFastaRecordSource } from "../../core/fasta-record-source.js";
import {
  makeIndexedFastaReader,
  parseFaiIndex,
  resolveIndexedFastaRegionInput
} from "../../core/indexed-genomics/indexed-fasta-reader.js";
import { makeTableStream, makeTextStream, makeToolResult } from "../../core/workflow.js";

const OUTPUT_FORMATS = new Set(["fasta", "table-tsv", "report"]);
const OPTIONAL_STREAMS = new Set(["fasta", "report", "table", "sequenceRecords", "warnings", "primary"]);

function wantedOutputStreams(format, requests = []) {
  if (!Array.isArray(requests) || requests.some(id => !OPTIONAL_STREAMS.has(id))) {
    throw new Error("Invalid requested FASTA Extract output streams.");
  }
  const wanted = new Set(requests);
  if (format === "fasta") { wanted.add("fasta"); wanted.add("sequenceRecords"); }
  else wanted.add(format === "table-tsv" ? "table" : "report");
  return wanted;
}

function normalizeOutputFormat(value) {
  return OUTPUT_FORMATS.has(value) ? value : "fasta";
}

function sourceModeUsesIndexedFasta(options) {
  if (options.sourceMode === "loaded") return false;
  return ["indexed", "bgzf"].includes(options.sourceMode) ||
    Boolean(options.fastaFile?.slice || options.faiFile?.text || options.gziFile?.slice);
}

function normalizeQuery(value, caseSensitive) {
  return caseSensitive ? String(value) : String(value).toLowerCase();
}

async function readIndexedLookup(input, options, context) {
  const separator = String(options.separator ?? "---").trim() || "---";
  const split = splitFastaExtractByIdInput(input, separator);
  const queries = parseFastaIdList(split.queryText, options);
  const caseSensitive = options.caseSensitive !== false;
  const action = ["remove"].includes(options.action) ? "remove" : "keep";
  const matchMode = ["id-exact", "title-exact", "title-contains"].includes(options.matchMode)
    ? options.matchMode
    : "id-exact";

  if (action !== "keep") {
    throw new Error("Indexed FASTA ID lookup can keep matching records, but cannot remove non-matching records without scanning every FASTA record. Use paste/upload mode for remove workflows.");
  }
  if (matchMode !== "id-exact") {
    throw new Error("Indexed FASTA ID lookup supports exact first-title-word matching because .fai indexes store sequence names, not full FASTA titles. Use paste/upload mode for full-title or contains matching.");
  }

  const indexByteLimit = fastaIdLimit(options, "indexBytes");
  checkFastaIdLimit("FAI index bytes", options.faiFile?.size ?? 0, indexByteLimit);
  const activeOptions = options.sourceMode === "indexed" ? { ...options, gziFile: undefined } : options;
  checkFastaIdLimit("GZI index bytes", activeOptions.gziFile?.size ?? 0, indexByteLimit);
  const compressedName = /\.(?:gz|bgz|bgzf)$/i.test(String(activeOptions.fastaFile?.name ?? ""));
  if ((options.sourceMode === "bgzf" || compressedName) && !activeOptions.gziFile?.slice) {
    throw new Error("Indexed compressed FASTA requires a BGZF FASTA plus matching .fai and .gzi files. Use Paste/upload for ordinary gzip.");
  }
  const indexedInput = await resolveIndexedFastaRegionInput(input, activeOptions);
  checkFastaIdLimit("FAI index bytes", new TextEncoder().encode(indexedInput.faiText).byteLength, indexByteLimit);
  const fai = parseFaiIndex(indexedInput.faiText);
  const warnings = [...split.warnings, ...fai.warnings];
  checkFastaIdLimit("Records in FASTA index", fai.records.size, fastaIdLimit(options, "indexRecords"));
  // Fetch each selected index entry once in source order. The common matcher
  // applies the user’s requested order and any query repetition afterwards.
  const requestedKeys = new Set(queries.map((query) => normalizeQuery(query, caseSensitive)));
  const namesToFetch = [...fai.records.keys()].filter((name) => requestedKeys.has(normalizeQuery(name, caseSensitive)));

  checkFastaIdLimit("Selected indexed FASTA records", namesToFetch.length, fastaIdLimit(options, "indexedReads"));
  const indexedCharacters = namesToFetch.reduce((sum, name) => sum + fai.records.get(name).length, 0);
  checkFastaIdLimit("Selected indexed FASTA characters", indexedCharacters, fastaIdLimit(options, "indexedCharacters"));

  const reader = makeIndexedFastaReader(indexedInput);
  const includeSequence = options.fastaIdWantedStreams.has("fasta") || options.fastaIdWantedStreams.has("sequenceRecords");
  const records = [];
  let readCount = 0;
  context.reportProgress?.({ phase: "reading-indexed-fasta", progress: 0.15 });
  checkFastaIdCancellation(context);
  for (const [index, name] of namesToFetch.entries()) {
    const { length } = fai.records.get(name);
    const sequence = length ? await reader.getSequence(name, 0, length, { signal: context.signal }) : "";
    checkFastaIdCancellation(context);
    if (sequence?.length !== length) {
      throw new Error(`Indexed FASTA record "${name}" did not contain the ${length.toLocaleString("en-US")} characters declared in the FAI. Choose matching source and index files.`);
    }
    if (length) readCount++;
    records.push({ title: name, hadHeader: true, ...(includeSequence ? { sequence } : { length }) });
    context.reportProgress?.({
      phase: "extracting-indexed-fasta-records",
      progress: 0.15 + ((index + 1) / Math.max(1, namesToFetch.length)) * 0.5
    });
    await context.yieldIfNeeded?.();
  }
  return {
    records, queryText: split.queryText,
    warnings: readCount ? [...warnings, ...reader.warnings] : warnings,
    sourceSummary: {
      label: indexedInput.isBgzip ? "indexed BGZF FASTA" : "indexed FASTA",
      indexedRecordCount: fai.records.size, fastaTextCharacters: 0, idListCharacters: split.queryText.length,
      backend: readCount ? (reader.backend === "samtools-faidx" && reader.warnings.length
        ? `${reader.backendLabel}; JS fallback used on at least one record` : reader.backendLabel) : ""
    }
  };
}

function fixedLoadedScanBounds(options) {
  const bounded = (optionId, limitKey) => {
    const userValue = options[optionId];
    const fixedLimit = fastaIdLimit(options, limitKey);
    return Number.isSafeInteger(userValue) && userValue > 0 ? Math.min(userValue, fixedLimit) : fixedLimit;
  };
  return {
    maxSourceBytes: bounded("maxSourceBytes", "scanFileBytes"),
    maxDecodedSourceBytes: bounded("maxDecodedSourceBytes", "scanDecodedBytes"),
    maxSourceBases: bounded("maxSourceBases", "scanSequenceCharacters"),
    maxSourceRecords: bounded("maxSourceRecords", "scanRecords"),
    maxFastaHeaderCharacters: bounded("maxFastaHeaderCharacters", "scanTitleCharacters"),
    maxTotalFastaHeaderCharacters: bounded("maxTotalFastaHeaderCharacters", "scanTotalTitleCharacters")
  };
}

async function extractLoadedFastaInput(input, options, context) {
  const separator = String(options.separator ?? "---").trim() || "---";
  const split = splitFastaExtractByIdInput(input, separator);
  const source = await openFastaRecordSource(split.fastaText, { ...options, ...fixedLoadedScanBounds(options), sourceMode: "loaded", allowRawSequence: true }, context);
  const records = [];
  const includeSequence = options.fastaIdWantedStreams.has("sequenceRecords") || options.fastaIdWantedStreams.has("fasta");
  let sequenceParts = [];
  for await (const event of source.events()) {
    if (event.type === "record-start") sequenceParts = [];
    else if (event.type === "sequence-chunk" && includeSequence) sequenceParts.push(event.text);
    else if (event.type === "record-end") {
      records.push({ title: event.title || "sequence", hadHeader: event.hadHeader,
        ...(includeSequence ? { sequence: sequenceParts.join("") } : { length: event.length }) });
      sequenceParts = [];
    }
  }
  return extractFastaRecordsByIdCooperative(records, split.queryText, options, {
    label: source.sourceLabel,
    fastaTextCharacters: options.loadedFastaFile?.stream ? 0 : split.fastaText.length,
    idListCharacters: split.queryText.length
  }, [...split.warnings, ...source.warnings], context);
}

export async function runFastaExtractById(input, options = {}, context = {}) {
  context.reportProgress?.({ phase: "parsing-input", progress: 0.05 });
  checkFastaIdCancellation(context);
  await context.yieldIfNeeded?.();

  const outputFormat = normalizeOutputFormat(options.outputFormat);
  const wanted = wantedOutputStreams(outputFormat, options.requestedOutputStreams);
  const runOptions = { ...options, fastaIdWantedStreams: wanted };
  const indexedLookup = sourceModeUsesIndexedFasta(options)
    ? await readIndexedLookup(input, runOptions, context)
    : null;
  const result = indexedLookup
    ? await extractFastaRecordsByIdCooperative(indexedLookup.records, indexedLookup.queryText,
      runOptions, indexedLookup.sourceSummary, indexedLookup.warnings, context)
    : await extractLoadedFastaInput(input, runOptions, context);

  context.reportProgress?.({ phase: "building-output", progress: 0.75 });
  checkFastaIdCancellation(context);
  await context.yieldIfNeeded?.();

  const alphabet = ["dna-rna", "protein"].includes(options.recordAlphabet) ? options.recordAlphabet : "";
  const tsv = outputFormat === "table-tsv" ? makeFastaExtractByIdTsv(result.rows) : "";
  const sourceSummary = result.sourceSummary;
  const sourceMode = indexedLookup ? sourceSummary.label.includes("BGZF") ? "bgzf" : "indexed" : "loaded";
  const file = !indexedLookup && options.loadedFastaFile?.stream ? options.loadedFastaFile : null;
  const optionsUsed = {
    sourceMode,
    source: sourceSummary.label,
    ...(file?.name ? { fastaFilename: file.name } : {}),
    ...(indexedLookup ? {
      ...(options.fastaFile?.name ? { fastaFilename: options.fastaFile.name } : {}),
      ...(options.faiFile?.name ? { indexFilename: options.faiFile.name } : {}),
      ...(sourceMode === "bgzf" && options.gziFile?.name ? { gziFilename: options.gziFile.name } : {}),
      ...(sourceSummary.backend ? { indexedReader: sourceSummary.backend } : {})
    } : {}),
    fastaTextCharacters: sourceSummary.fastaTextCharacters,
    idListCharacters: sourceSummary.idListCharacters,
    ...result.optionsUsed,
    outputFormat,
    recordAlphabet: alphabet || "unspecified",
    ...(wanted.has("fasta") ? { lineWidth: Math.max(1, Number.parseInt(options.lineWidth ?? 60, 10) || 60) } : {})
  };
  const notes = [
    "FASTA sequence letters are not changed; whitespace between letters is removed when building extracted records.",
    "The match table lists matches and missing queries; it does not list the unmatched records preserved by Remove.",
    "A text checksum, when shown, fingerprints the separately encoded active FASTA and ID-list text, not the attached files.",
    ...(indexedLookup ? ["Indexed lookup matches first-word IDs and does not restore the original full header description. Processed counts are for records retrieved, not the complete indexed file."] : []),
    ...(result.optionsUsed.outputOrder === "id-list" ? ["Repeated list items repeat each actual matching record once per item."] : [])
  ];
  const outputs = {
    fasta: result.fasta,
    "table-tsv": tsv,
    report: result.report
  };

  context.reportProgress?.({ phase: "finished", progress: 1 });

  return makeToolResult({
    output: outputs[outputFormat],
    download: {
      filename: outputFormat === "fasta" ? "fasta-extract-by-id.fasta" : outputFormat === "table-tsv" ? "fasta-extract-by-id.tsv" : "fasta-extract-by-id.txt",
      mimeType: outputFormat === "fasta" ? "text/x-fasta;charset=utf-8" : outputFormat === "table-tsv" ? "text/tab-separated-values;charset=utf-8" : "text/plain;charset=utf-8"
    },
    warnings: result.warnings,
    notes,
    optionsUsed,
    optionsUsedIsComplete: true,
    recordsProcessed: result.records.length,
    basesProcessed: result.records.reduce((sum, record) => sum + (record.length ?? record.sequence.length), 0),
    processedUnitLabel: "sequence character",
    streams: {
      ...(wanted.has("fasta") ? { fasta: makeTextStream(result.fasta, "text/x-fasta") } : {}),
      ...(wanted.has("report") ? { report: makeTextStream(result.report, "text/plain") } : {}),
      ...(wanted.has("table") ? { table: makeTableStream(fastaExtractByIdColumns, result.rows, "fasta-extract-by-id") } : {}),
      ...(wanted.has("sequenceRecords") ? { sequenceRecords: {
        kind: "sequence-records",
        ...(alphabet ? { alphabet } : {}),
        label: "Extracted FASTA records",
        schema: "fasta-extract-by-id",
        records: result.outputRecords
      } } : {})
    }
  });
}
