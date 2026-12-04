import { parseSequenceInput } from "./fasta.js";
import { BoundedTextBuilder, StreamingFastaFormatter } from "./bounded-text-builder.js";
import { detectDelimiter, escapeDelimitedValue, parseDelimitedRows } from "./table.js";

export const FASTA_ID_LIMITS = Object.freeze({
  queryCharacters: 4_000_000,
  queryFileBytes: 16 * 1024 * 1024,
  scanFileBytes: 25 * 1024 * 1024,
  scanDecodedBytes: 64 * 1024 * 1024,
  scanSequenceCharacters: 50_000_000,
  scanRecords: 10_000,
  scanTitleCharacters: 10_000,
  scanTotalTitleCharacters: 5_000_000,
  queries: 50_000,
  matchRows: 200_000,
  substringChecks: 5_000_000,
  indexBytes: 16 * 1024 * 1024,
  indexRecords: 100_000,
  indexedReads: 5_000,
  indexedCharacters: 25_000_000,
  outputCharacters: 20_000_000,
  outputRecords: 100_000
});

export function fastaIdLimit(options, key) {
  const value = options.fastaIdLimits?.[key];
  return Number.isSafeInteger(value) && value > 0 ? Math.min(value, FASTA_ID_LIMITS[key]) : FASTA_ID_LIMITS[key];
}

export function checkFastaIdLimit(label, value, limit) {
  if (value > limit) throw new Error(`${label} exceed the FASTA Extract fixed limit of ${limit.toLocaleString("en-US")}. Use a smaller source or ID list.`);
}

export function checkFastaIdCancellation(context = {}) {
  context.throwIfCancelled?.();
  if (context.signal?.aborted) throw new DOMException("FASTA ID extraction cancelled.", "AbortError");
}

export const fastaExtractByIdColumns = [
  { id: "query", label: "Query", type: "string" },
  { id: "record", label: "Record", type: "string" },
  { id: "matched", label: "Matched", type: "boolean" },
  { id: "length", label: "Length", type: "number" }
];

const FASTA_MATCH_TSV_HEADER = fastaExtractByIdColumns.map(column => column.id).join("\t");

function matchTsvRow(row) {
  return fastaExtractByIdColumns.map(column => escapeDelimitedValue(row[column.id], "\t")).join("\t");
}

const FASTA_ID_INPUT_FORMAT = "sms3-fasta-id-panes-v1";

export function packFastaExtractByIdInput(fastaText, queryText) {
  return JSON.stringify({ format: FASTA_ID_INPUT_FORMAT, fastaText, queryText });
}

export function splitFastaExtractByIdInput(input, separator) {
  const text = String(input ?? "");
  if (text.trimStart().startsWith("{")) {
    let packed;
    try { packed = JSON.parse(text); } catch (error) {
      if (text.includes(`"${FASTA_ID_INPUT_FORMAT}"`)) throw new Error("Could not read the separated FASTA and ID-list inputs.", { cause: error });
    }
    if (packed?.format === FASTA_ID_INPUT_FORMAT) {
      if (typeof packed.fastaText !== "string" || typeof packed.queryText !== "string") {
        throw new Error("Separated FASTA and ID-list inputs must be text.");
      }
      return { fastaText: packed.fastaText, queryText: packed.queryText, warnings: [] };
    }
  }
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const splitIndex = lines.findIndex((line) => line.trim() === separator);
  if (splitIndex === -1) {
    return {
      fastaText: String(input ?? ""),
      queryText: "",
      warnings: [`Separator line "${separator}" was not found; no ID list was provided.`]
    };
  }
  return {
    fastaText: lines.slice(0, splitIndex).join("\n"),
    queryText: lines.slice(splitIndex + 1).join("\n"),
    warnings: []
  };
}

function recordId(record) {
  return String(record.title ?? "").trim().split(/\s+/)[0] ?? "";
}

function normalizeQuery(value, caseSensitive) {
  return caseSensitive ? String(value) : String(value).toLowerCase();
}

function looksLikeIdHeader(value) {
  return /^(id|ids|identifier|identifiers|accession|accessions|query|queries|title|titles)$/i.test(String(value ?? "").trim());
}

export function normalizeFastaIdListFormat(value) {
  return ["plain", "csv", "tsv"].includes(value) ? value : "auto";
}

export function parseFastaIdList(queryText, options = {}) {
  const text = String(queryText ?? "");
  checkFastaIdLimit("Characters in the ID list", text.length, fastaIdLimit(options, "queryCharacters"));
  const source = text.replace(/\r\n?/g, "\n");
  const uncommented = source
    .split("\n")
    .filter((line) => !line.trim().startsWith("#"))
    .join("\n");
  const format = normalizeFastaIdListFormat(options.queryFormat);
  const checked = (items) => {
    checkFastaIdLimit("ID-list items", items.length, fastaIdLimit(options, "queries"));
    return items;
  };
  const plain = () => checked(uncommented.split("\n").map((line) => line.trim()).filter(Boolean));
  if (format === "plain") return plain();
  const detection = format === "auto" ? detectDelimiter(uncommented) : null;
  if (detection?.confidence <= 0) return plain();
  const delimiter = format === "csv" ? "," : format === "tsv" ? "\t" : detection.delimiter;
  const parsed = parseDelimitedRows(uncommented, delimiter);
  const rows = parsed.rows ?? parsed;
  const headerIndexes = rows.length > 1
    ? rows[0]?.map((value, index) => looksLikeIdHeader(value) ? index : -1).filter((index) => index >= 0) ?? []
    : [];
  // An unheaded line containing punctuation may be the literal FASTA title.
  // Explicit CSV/TSV still permits deliberately supplying an unheaded table.
  if (format === "auto" && options.matchMode?.startsWith("title-") && !headerIndexes.length) return plain();
  const dataRows = headerIndexes.length > 0 ? rows.slice(1) : rows;
  return checked(dataRows
    .flatMap((row) => headerIndexes.length > 0 ? headerIndexes.map((index) => row[index]) : row)
    .map((value) => String(value ?? "").trim())
    .filter(Boolean));
}

const matchModeLabels = {
  "id-exact": "Match first FASTA title word",
  "title-exact": "Match full FASTA title",
  "title-contains": "Title contains ID/list item"
};

function summarizeCounts(items, caseSensitive) {
  const rows = [];
  const indexByKey = new Map();
  for (const item of items) {
    const key = normalizeQuery(item, caseSensitive);
    const rowIndex = indexByKey.get(key);
    if (rowIndex === undefined) {
      indexByKey.set(key, rows.length);
      rows.push({ item, count: 1 });
    } else {
      rows[rowIndex].count += 1;
    }
  }
  return rows;
}

function truncateList(items, limit = 12) {
  if (items.length <= limit) {
    return items;
  }
  return [...items.slice(0, limit), `... ${items.length - limit} more`];
}

function makeReport({
  records,
  queries,
  queryCounts,
  matched,
  outputCount,
  action,
  outputOrder,
  mode,
  caseSensitive,
  missingQueries,
  multiMatchQueries,
  sourceSummary
}) {
  const duplicateQueries = queryCounts.filter((row) => row.count > 1);
  const matchedQueryCount = queryCounts.length - missingQueries.length;
  const report = [
    "FASTA Extract By ID List",
    "",
    "Input",
    ...(sourceSummary?.label ? [`Source: ${sourceSummary.label}`] : []),
    ...(sourceSummary?.indexedRecordCount != null ? [
      `Records in FASTA index: ${sourceSummary.indexedRecordCount}`,
      `FASTA records retrieved: ${records.length}`
    ] : [`FASTA records: ${records.length}`]),
    ...(sourceSummary?.backend ? [`Indexed reader: ${sourceSummary.backend}`] : []),
    `ID/list items: ${queries.length}`,
    `Unique ID/list items: ${queryCounts.length}`,
    `Duplicate ID/list items: ${duplicateQueries.length}`,
    `${sourceSummary?.indexedRecordCount != null ? "Retrieved record" : "Record"} ID preview: ${
      records
        .slice(0, 4)
        .map((record) => `${recordId(record)} from "${record.title}"`)
        .join("; ") || "none"
    }`,
    "",
    "Matching",
    `Action: ${action === "keep" ? "Keep matching records" : "Remove matching records"}`,
    `Output order: ${action === "keep" ? (outputOrder === "id-list" ? "ID-list order" : "FASTA order") : "FASTA order"}`,
    `Match mode: ${matchModeLabels[mode] ?? mode}`,
    `Case-sensitive matching: ${caseSensitive ? "yes" : "no"}`,
    "",
    "Results",
    `IDs/list items with matches: ${matchedQueryCount}`,
    `Missing IDs/list items: ${missingQueries.length}`,
    `IDs/list items matching multiple records: ${multiMatchQueries.length}`,
    `Matched FASTA records: ${matched.size}`,
    `${action === "keep" ? "Records kept" : "Records removed"}: ${action === "keep" ? outputCount : matched.size}`,
    `Output records: ${outputCount}`
  ];

  if (duplicateQueries.length > 0) {
    report.push(
      "",
      "Duplicate ID/list items",
      ...truncateList(duplicateQueries.map((row) => `${row.item} (${row.count}x)`))
    );
  }

  if (missingQueries.length > 0) {
    report.push("", "Missing ID/list items", ...truncateList(missingQueries.map((row) => row.item)));
  }

  if (multiMatchQueries.length > 0) {
    report.push(
      "",
      "ID/list items matching multiple records",
      ...truncateList(multiMatchQueries.map((row) => `${row.query} (${row.count} records)`))
    );
  }

  return report.join("\n");
}

export function extractFastaById(input, options = {}, sourceSummary) {
  const separator = String(options.separator ?? "---").trim() || "---";
  const split = splitFastaExtractByIdInput(input, separator);
  const records = parseSequenceInput(split.fastaText, "sequence");
  return extractFastaRecordsById(records, split.queryText, options, sourceSummary, split.warnings);
}

export function extractFastaRecordsById(records, queryText, options = {}, sourceSummary, warnings = []) {
  const work = makeFastaIdExtractionSteps(records, queryText, options, sourceSummary, warnings);
  while (true) {
    const step = work.next();
    if (step.done) return step.value;
  }
}

export async function extractFastaRecordsByIdCooperative(records, queryText, options = {}, sourceSummary, warnings = [], context = {}) {
  const work = makeFastaIdExtractionSteps(records, queryText, options, sourceSummary, warnings);
  while (true) {
    checkFastaIdCancellation(context);
    const step = work.next();
    if (step.done) return step.value;
    context.reportProgress?.({ phase: "matching-fasta-ids", ...step.value, progress: 0.72 });
    await context.yieldIfNeeded?.();
  }
}

function* makeFastaIdExtractionSteps(records, queryText, options, sourceSummary, warnings) {
  const mode = ["id-exact", "title-exact", "title-contains"].includes(options.matchMode) ? options.matchMode : "id-exact";
  const rawAction = ["keep", "remove", "order"].includes(options.action) ? options.action : "keep";
  const action = rawAction === "order" ? "keep" : rawAction;
  const outputOrder = rawAction === "order" || options.outputOrder === "id-list" ? "id-list" : "input";
  const caseSensitive = options.caseSensitive !== false;
  const queries = parseFastaIdList(queryText, { ...options, matchMode: mode });
  const queryCounts = summarizeCounts(queries, caseSensitive);
  const matched = new Set();
  const wanted = options.fastaIdWantedStreams;
  const has = (stream) => !wanted || wanted.has(stream);
  const needOrderedRecords = has("fasta") || has("sequenceRecords");
  const rows = [];
  const orderedRecords = [];
  const missingByKey = new Map();
  const multiMatchByKey = new Map();

  const listOrder = action === "keep" && outputOrder === "id-list";
  let matchedRowCount = 0;
  let rowCount = 0;
  const rowLimit = fastaIdLimit(options, "matchRows");
  const outputCharacterLimit = fastaIdLimit(options, "outputCharacters");
  const materializedRecordLimit = fastaIdLimit(options, "outputRecords");
  let tableCharacters = FASTA_MATCH_TSV_HEADER.length;
  if (has("table")) checkFastaIdLimit("Match TSV characters", tableCharacters, outputCharacterLimit);
  const substring = mode === "title-contains";
  if (substring) checkFastaIdLimit("Title substring comparisons", queries.length * records.length, fastaIdLimit(options, "substringChecks"));
  const matchingKeys = new Map();
  const titleKeys = [];
  let workUnits = 0;
  let queriesProcessed = 0;
  for (const record of records) {
    const key = normalizeQuery(mode === "id-exact" ? recordId(record) : record.title, caseSensitive);
    if (substring) titleKeys.push(key);
    else {
      if (!matchingKeys.has(key)) matchingKeys.set(key, []);
      matchingKeys.get(key).push(record);
    }
    if (++workUnits % 256 === 0) yield { queriesProcessed, workUnits };
  }

  const recordMatch = (query, record) => {
    checkFastaIdLimit("FASTA match table rows", ++rowCount, rowLimit);
    if (record) {
      matched.add(record);
      matchedRowCount++;
      if (needOrderedRecords && listOrder) {
        checkFastaIdLimit("Materialized FASTA records", matchedRowCount, materializedRecordLimit);
        orderedRecords.push(record);
      }
    }
    if (has("table")) {
      const row = record
        ? { query, record: record.title, matched: true, length: record.length ?? record.sequence.length }
        : { query, record: "", matched: false, length: 0 };
      tableCharacters += 1 + matchTsvRow(row).length;
      checkFastaIdLimit("Match TSV characters", tableCharacters, outputCharacterLimit);
      rows.push(row);
    }
  };
  for (const query of queries) {
    const key = normalizeQuery(query, caseSensitive);
    let count = 0;
    if (substring) {
      for (let i = 0; i < titleKeys.length; i++) {
        if (titleKeys[i].includes(key)) { count++; recordMatch(query, records[i]); }
        if (++workUnits % 256 === 0) yield { queriesProcessed, workUnits };
      }
    } else {
      const matches = matchingKeys.get(key) ?? [];
      count = matches.length;
      for (const record of matches) {
        recordMatch(query, record);
        if (++workUnits % 256 === 0) yield { queriesProcessed, workUnits };
      }
    }
    if (count === 0) {
      recordMatch(query);
      if (!missingByKey.has(key)) missingByKey.set(key, { item: query });
    }
    if (count > 1 && !multiMatchByKey.has(key)) multiMatchByKey.set(key, { query, count });
    queriesProcessed++;
    if (++workUnits % 256 === 0) yield { queriesProcessed, workUnits };
  }

  const includeRecord = record => action === "remove" ? !matched.has(record) : matched.has(record);
  const outputCount = action === "remove" ? records.length - matched.size : listOrder ? matchedRowCount : matched.size;
  if (needOrderedRecords) checkFastaIdLimit("Materialized FASTA records", outputCount, materializedRecordLimit);
  const outputRecords = !needOrderedRecords ? [] : listOrder ? orderedRecords : records.filter(includeRecord);
  const fastaBuilder = has("fasta") ? new BoundedTextBuilder(outputCharacterLimit, "FASTA text output") : null;
  const formatter = fastaBuilder ? new StreamingFastaFormatter(fastaBuilder, options.lineWidth ?? 60) : null;
  let sequenceRecordCharacters = 0;
  for (const record of outputRecords) {
    if (has("sequenceRecords")) {
      sequenceRecordCharacters += record.title.length + record.sequence.length;
      checkFastaIdLimit("Typed FASTA record characters", sequenceRecordCharacters, outputCharacterLimit);
    }
    if (formatter) {
      formatter.startRecord(record.title);
      for (let start = 0; start < record.sequence.length; start += 65_536) {
        formatter.appendSequence(record.sequence.slice(start, start + 65_536));
        if (++workUnits % 32 === 0) yield { queriesProcessed, workUnits, phase: "formatting-fasta-output" };
      }
      formatter.finishRecord();
    }
    if (++workUnits % 256 === 0) yield { queriesProcessed, workUnits, phase: "formatting-fasta-output" };
  }
  const fasta = fastaBuilder?.toString() ?? "";
  const missingQueries = [...missingByKey.values()];
  const multiMatchQueries = [...multiMatchByKey.values()];
  const report = has("report") ? makeReport({
    records,
    queries,
    queryCounts,
    matched,
    outputCount,
    action,
    outputOrder,
    mode,
    caseSensitive,
    missingQueries,
    multiMatchQueries,
    sourceSummary
  }) : "";
  checkFastaIdLimit("FASTA report characters", report.length, outputCharacterLimit);
  return {
    records,
    outputRecords,
    rows,
    fasta,
    report,
    stats: {
      queries: queries.length,
      uniqueQueries: queryCounts.length,
      duplicateQueries: queryCounts.filter((row) => row.count > 1).length,
      missingQueries: missingQueries.length,
      multiMatchQueries: multiMatchQueries.length,
      matchedRecords: matched.size
    },
    warnings,
    sourceSummary,
    optionsUsed: { action, outputOrder: action === "remove" ? "input" : outputOrder, matchMode: mode,
      queryFormat: normalizeFastaIdListFormat(options.queryFormat), caseSensitive }
  };
}

export function makeFastaExtractByIdTsv(rows) {
  return [FASTA_MATCH_TSV_HEADER, ...rows.map(matchTsvRow)].join("\n");
}
