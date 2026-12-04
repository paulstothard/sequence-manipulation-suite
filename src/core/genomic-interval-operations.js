import { GENOMIC_INTERVAL_EXECUTION_LIMITS as executionLimits, groupIntervals, assertIntervalWorkBudget, collectIntervalRows, assertIntervalOutputBudget } from "./genomic-interval-execution.js";
import { splitPairedAnnotationAndFasta } from "./paired-annotation-input.js";
import { parseGff3Attributes } from "./gff3-fields.js";
import { parseUnsignedIntegerToken } from "./integer-token.js";
import { createBioWasmCli, requireBioWasmRuntime } from "./biowasm-runner.js";
import { exportDelimitedTable } from "./table.js";
import { normalizeGenomicIntervalOptions } from "./genomic-interval-options.js";
export { normalizeGenomicIntervalOptions } from "./genomic-interval-options.js";

const BEDTOOLS_VERSION = "2.31.0";
const SPLIT_SEPARATOR = "---";
let bedtoolsCliPromise = null;
let runCounter = 0;

export const genomicIntervalOperationColumns = [
  { id: "record", label: "Record" },
  { id: "start", label: "Start" },
  { id: "end", label: "End" },
  { id: "name", label: "Name" },
  { id: "source_set", label: "Source set" },
  { id: "operation", label: "Operation" },
  { id: "partner_record", label: "Partner record" },
  { id: "partner_start", label: "Partner start" },
  { id: "partner_end", label: "Partner end" },
  { id: "partner_name", label: "Partner name" },
  { id: "overlap_bp", label: "Overlap bp" },
  { id: "distance_bp", label: "Distance bp" },
  { id: "strand", label: "Strand" },
  { id: "notes", label: "Notes" }
];

function splitInput(input) {
  const text = String(input ?? "").replace(/\r\n?/g, "\n");
  const parts = text.split(new RegExp(`\\n\\s*${SPLIT_SEPARATOR}\\s*\\n`, "u"));
  return {
    queryText: parts[0] ?? "",
    referenceText: parts.length > 1 ? parts.slice(1).join(`\n${SPLIT_SEPARATOR}\n`) : ""
  };
}

function intervalSourceLines(text) {
  return String(text ?? "").replace(/\r\n?/g, "\n").split("\n");
}

function nonCommentLines(text) {
  return intervalSourceLines(text).filter(line => line.trim() && !line.startsWith("track ") && !line.startsWith("browser "));
}

function isIntervalDataLine(line) {
  return line.trim() && !line.startsWith("#") && !line.startsWith("track ") && !line.startsWith("browser ");
}

function detectIntervalFormat(text) {
  const lines = nonCommentLines(text);
  if (lines.some((line) => line.startsWith("##fileformat=VCF")) || lines.some((line) => line.startsWith("#CHROM"))) {
    return "vcf";
  }
  if (lines.some(line => /^##gff-version[ \t]+3\b/.test(line))) return "gff";
  const firstDataLine = lines.find((line) => !line.startsWith("#"));
  if (!firstDataLine) return "bed";
  const columns = firstDataLine.split("\t");
  // BED optional fields extend through BED12; field count alone is ambiguous.
  if (columns.length >= 3 && Number.isFinite(parseUnsignedIntegerToken(columns[1]))
    && Number.isFinite(parseUnsignedIntegerToken(columns[2]))) return "bed";
  if (columns.length === 9) {
    if (/gene_id\s+"|transcript_id\s+"/u.test(columns[8])) return "gtf";
    return "gff";
  }
  return "bed";
}

function parseAttributes(text, format) {
  const attributes = {};
  const source = String(text ?? "").trim();
  if (format === "gtf" || /;\s*\w+\s+"/u.test(source)) {
    for (const match of source.matchAll(/([A-Za-z0-9_.:-]+)\s+"([^"]*)"/gu)) {
      attributes[match[1]] = match[2];
    }
    return attributes;
  }
  return parseGff3Attributes(source);
}

function bestFeatureName(attributes, fallback) {
  return attributes.Name || attributes.ID || attributes.gene_name || attributes.gene_id || attributes.transcript_id || fallback;
}

function parseInfoAttributes(infoText) {
  const values = {};
  for (const field of String(infoText ?? "").split(";")) {
    if (!field) continue;
    const [key, ...rest] = field.split("=");
    values[key] = rest.length > 0 ? rest.join("=") : true;
  }
  return values;
}

function makeInterval({
  record,
  start,
  end,
  name,
  sourceSet,
  sourceFormat,
  sourceType = "",
  strand = ".",
  attributes = {},
  raw = "",
  index
}) {
  return {
    id: `${sourceSet}_${index}`,
    index,
    record: String(record ?? ""),
    start,
    end,
    name: String(name ?? `${sourceSet}_${index + 1}`) || `${sourceSet}_${index + 1}`,
    sourceSet,
    sourceFormat,
    sourceType,
    strand: strand === "+" || strand === "-" ? strand : ".",
    attributes,
    raw,
    length: Math.max(0, end - start + 1)
  };
}

function parseBed(text, sourceSet, warnings, maxIntervals) {
  const intervals = [];
  let skipped = 0;
  for (const [lineIndex, line] of intervalSourceLines(text).entries()) {
    if (!isIntervalDataLine(line)) continue;
    const columns = line.split("\t");
    if (columns.length < 3) {
      skipped += 1;
      warnings.push(`${sourceSet}: BED line ${lineIndex + 1} requires at least three tab-separated fields.`);
      continue;
    }
    if (!["+", "-", "."].includes(columns[5] || ".")) {
      skipped += 1;
      warnings.push(`${sourceSet}: invalid BED strand on line ${lineIndex + 1}.`);
      continue;
    }
    const start0 = parseUnsignedIntegerToken(columns[1]);
    const end0 = parseUnsignedIntegerToken(columns[2]);
    if (!columns[0] || !Number.isFinite(start0) || !Number.isFinite(end0) || start0 < 0 || end0 <= start0) {
      skipped += 1;
      warnings.push(`${sourceSet}: invalid BED coordinates on line ${lineIndex + 1}.`);
      continue;
    }
    intervals.push(makeInterval({
      record: columns[0],
      start: start0 + 1,
      end: end0,
      name: columns[3] || `${sourceSet}_bed_${lineIndex + 1}`,
      sourceSet,
      sourceFormat: "bed",
      sourceType: "BED interval",
      strand: columns[5] || ".",
      raw: line,
      index: intervals.length
    }));
    if (intervals.length > maxIntervals) {
      intervals.pop();
      warnings.push(`Only the first ${maxIntervals.toLocaleString()} ${sourceSet} interval(s) were parsed.`);
      break;
    }
  }
  if (skipped > 0) {
    warnings.push(`${sourceSet}: skipped ${skipped.toLocaleString()} invalid BED row(s).`);
  }
  return intervals;
}

function parseGffLike(text, sourceSet, format, warnings, maxIntervals) {
  const intervals = [];
  let skipped = 0;
  const annotation = splitPairedAnnotationAndFasta(text).annotationPart;
  for (const [lineIndex, line] of annotation.split("\n").entries()) {
    if (!line.trim() || line.startsWith("#")) continue;
    const columns = line.split("\t");
    if (columns.length !== 9) {
      skipped += 1;
      warnings.push(`${sourceSet}: line ${lineIndex + 1} requires exactly 9 tab-separated ${format.toUpperCase()} fields.`);
      continue;
    }
    if (!["+", "-", ".", "?"].includes(columns[6])) {
      skipped += 1;
      warnings.push(`${sourceSet}: invalid ${format.toUpperCase()} strand on line ${lineIndex + 1}.`);
      continue;
    }
    const start = parseUnsignedIntegerToken(columns[3]);
    const end = parseUnsignedIntegerToken(columns[4]);
    if (!columns[0] || !Number.isFinite(start) || !Number.isFinite(end) || start < 1 || end < start) {
      skipped += 1;
      warnings.push(`${sourceSet}: invalid ${format.toUpperCase()} coordinates on line ${lineIndex + 1}.`);
      continue;
    }
    let record, attributes;
    try {
      record = format === "gff" ? decodeURIComponent(columns[0]) : columns[0];
      if (/[\u0000-\u001f\u007f]/.test(record)) throw new Error("Contig IDs with control characters cannot be represented in BED output.");
      attributes = parseAttributes(columns[8], format);
    } catch (error) {
      skipped += 1;
      warnings.push(`${sourceSet}: invalid ${format.toUpperCase()} ID or attributes on line ${lineIndex + 1}: ${error.message}`);
      continue;
    }
    const fallback = `${columns[2] || "feature"}_${intervals.length + 1}`;
    intervals.push(makeInterval({
      record,
      start,
      end,
      name: bestFeatureName(attributes, fallback),
      sourceSet,
      sourceFormat: format,
      sourceType: columns[2] || "feature",
      strand: columns[6],
      attributes,
      raw: line,
      index: intervals.length
    }));
    if (intervals.length > maxIntervals) {
      intervals.pop();
      warnings.push(`Only the first ${maxIntervals.toLocaleString()} ${sourceSet} feature(s) were parsed.`);
      break;
    }
  }
  if (skipped > 0) {
    warnings.push(`${sourceSet}: skipped ${skipped.toLocaleString()} invalid ${format.toUpperCase()} row(s).`);
  }
  return intervals;
}

function parseVcf(text, sourceSet, warnings, maxIntervals) {
  const intervals = [];
  let skipped = 0;
  for (const [lineIndex, line] of intervalSourceLines(text).entries()) {
    if (!isIntervalDataLine(line)) continue;
    const columns = line.split("\t");
    const pos = parseUnsignedIntegerToken(columns[1]);
    const ref = columns[3] || "";
    const inferredEnd = pos + (ref.length - 1);
    const info = parseInfoAttributes(columns[7]);
    const endFields = String(columns[7] ?? "").split(";").filter(field => /^END(?:=|$)/.test(field));
    const hasEnd = endFields.length > 0;
    const infoEnd = hasEnd ? parseUnsignedIntegerToken(info.END === true ? "" : info.END) : inferredEnd;
    if (columns.length < 8 || !columns[0] || !Number.isSafeInteger(pos) || pos < 1
      || !/^[ACGTN]+$/i.test(ref) || !columns[4]
      || !Number.isSafeInteger(inferredEnd) || !Number.isSafeInteger(infoEnd) || infoEnd < pos || endFields.length > 1) {
      skipped += 1;
      warnings.push(`${sourceSet}: invalid VCF fields or POS/REF/END span on line ${lineIndex + 1}.`);
      continue;
    }
    // Breakends refer to a local locus, not the interval to their remote mate.
    const end = /[\[\]]/.test(columns[4]) ? inferredEnd : Math.max(inferredEnd, infoEnd);
    intervals.push(makeInterval({
      record: columns[0],
      start: pos,
      end,
      name: columns[2] && columns[2] !== "." ? columns[2] : `${columns[3]}>${columns[4]}`,
      sourceSet,
      sourceFormat: "vcf",
      sourceType: "variant",
      strand: ".",
      attributes: info,
      raw: line,
      index: intervals.length
    }));
    if (intervals.length > maxIntervals) {
      intervals.pop();
      warnings.push(`Only the first ${maxIntervals.toLocaleString()} ${sourceSet} variant(s) were parsed.`);
      break;
    }
  }
  if (skipped > 0) {
    warnings.push(`${sourceSet}: skipped ${skipped.toLocaleString()} invalid VCF variant row(s).`);
  }
  return intervals;
}

export function parseIntervalSet(text, requestedFormat, sourceSet, maxIntervals = 100000) {
  const warnings = [];
  const format = requestedFormat === "auto" ? detectIntervalFormat(text) : requestedFormat;
  let intervals = [];
  if (format === "bed") intervals = parseBed(text, sourceSet, warnings, maxIntervals);
  if (format === "gff" || format === "gtf") intervals = parseGffLike(text, sourceSet, format, warnings, maxIntervals);
  if (format === "vcf") intervals = parseVcf(text, sourceSet, warnings, maxIntervals);
  if (intervals.length === 0) {
    warnings.push(`${sourceSet}: no ${format.toUpperCase()} intervals were parsed.`);
  }
  return { format, intervals, warnings };
}

function isEmptyVcf(text, parsed) {
  return parsed.format === "vcf" && /^#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO(?:\t|\r?$)/m.test(text)
    && nonCommentLines(text).every(line => line.startsWith("#"));
}

export function parseGenomicIntervalInput(input, options = {}) {
  const normalized = normalizeGenomicIntervalOptions(options);
  const text = String(input ?? "");
  if (text.length > executionLimits.inputCharacters) throw new Error(`Input exceeds the fixed ${executionLimits.inputCharacters.toLocaleString()} character execution ceiling.`);
  if (text.length > normalized.maxInputCharacters) {
    throw new Error(`Input contains ${text.length.toLocaleString()} characters, which exceeds the current limit of ${normalized.maxInputCharacters.toLocaleString()} characters.`);
  }
  const { queryText, referenceText } = splitInput(text);
  if (!queryText.trim()) {
    throw new Error("BED/GFF/VCF Interval Operations requires intervals to analyze before the separator.");
  }
  if (normalized.operation !== "merge" && !referenceText.trim()) {
    throw new Error("This interval operation requires reference intervals after the separator.");
  }

  const query = parseIntervalSet(queryText, normalized.queryFormat, "query", Math.min(normalized.maxQueryIntervals, executionLimits.intervalsPerSet));
  const reference = referenceText && normalized.operation !== "merge"
    ? parseIntervalSet(referenceText, normalized.referenceFormat, "reference", Math.min(normalized.maxReferenceIntervals, executionLimits.intervalsPerSet))
    : { format: normalized.operation === "merge" ? "ignored by merge" : normalized.referenceFormat, intervals: [], warnings: [] };
  // A filtered, header-only VCF is a valid empty set. Invalid data rows must
  // still fail rather than masquerading as an absence of overlaps.
  const notes = [];
  if (isEmptyVcf(queryText, query)) {
    query.warnings = [];
    notes.push("The analyze VCF contains no variant records; there are no query intervals to process.");
  }
  if (normalized.operation !== "merge" && isEmptyVcf(referenceText, reference)) {
    reference.warnings = [];
    notes.push("The compare VCF contains no variant records; an empty compare set was used.");
  }
  if (query.intervals.length === 0 && !isEmptyVcf(queryText, query)) {
    throw new Error(`No query intervals could be parsed. ${query.warnings.slice(0, 3).join(" ")}`);
  }
  if (normalized.operation !== "merge" && reference.intervals.length === 0 && !isEmptyVcf(referenceText, reference)) {
    throw new Error(`No reference intervals could be parsed. ${reference.warnings.slice(0, 3).join(" ")}`);
  }

  return {
    query,
    reference,
    options: normalized,
    notes,
    warnings: [...query.warnings, ...reference.warnings]
  };
}

function intervalOverlapBp(left, right) {
  if (left.record !== right.record) return 0;
  return Math.max(0, Math.min(left.end, right.end) - Math.max(left.start, right.start) + 1);
}

function intervalDistanceBp(left, right) {
  if (left.record !== right.record) return Number.POSITIVE_INFINITY;
  const overlap = intervalOverlapBp(left, right);
  if (overlap > 0) return 0;
  if (left.end < right.start) return right.start - left.end;
  return left.start - right.end;
}

function passesOverlap(query, reference, overlap, options) {
  if (overlap < options.minOverlapBp) return false;
  if (options.minReciprocalOverlapPercent <= 0) return true;
  const threshold = options.minReciprocalOverlapPercent / 100;
  return overlap / query.length >= threshold && overlap / reference.length >= threshold;
}

function makeOperationRow(interval, operation, partner = null, details = {}) {
  return {
    record: interval.record,
    start: interval.start,
    end: interval.end,
    name: interval.name,
    source_set: interval.sourceSet,
    operation,
    partner_record: partner?.record ?? "",
    partner_start: partner?.start ?? "",
    partner_end: partner?.end ?? "",
    partner_name: partner?.name ?? "",
    overlap_bp: details.overlapBp ?? "",
    distance_bp: details.distanceBp ?? "",
    strand: interval.strand,
    notes: details.notes ?? ""
  };
}

function sortIntervals(intervals) {
  return [...intervals].sort((left, right) =>
    (left.record < right.record ? -1 : left.record > right.record ? 1 : 0) ||
    left.start - right.start ||
    left.end - right.end ||
    left.index - right.index
  );
}

function* runFallbackIntervals(queryIntervals, referenceIntervals, options) {
  queryIntervals = sortIntervals(queryIntervals);
  const referenceGroups = groupIntervals(sortIntervals(referenceIntervals));
  let work = 0;
  if (options.operation === "intersect" || options.operation === "nearest") {
    for (const query of queryIntervals) {
      let best = null, bestDistance = Infinity;
      for (const reference of referenceGroups.get(query.record) ?? []) {
        if ((++work & 1023) === 0) yield null;
        const overlapBp = intervalOverlapBp(query, reference);
        if (options.operation === "intersect") {
          if (passesOverlap(query, reference, overlapBp, options)) yield makeOperationRow(query, "intersect", reference, { overlapBp });
        } else {
          const distance = intervalDistanceBp(query, reference);
          if (distance < bestDistance) { best = reference; bestDistance = distance; }
        }
      }
      if (options.operation === "nearest") yield best
        ? makeOperationRow(query, "nearest", best, { overlapBp: intervalOverlapBp(query, best), distanceBp: bestDistance })
        : makeOperationRow(query, "nearest", null, { notes: "No compare interval on this record" });
    }
    return;
  }
  if (options.operation === "subtract") {
    for (const query of queryIntervals) {
      let cursor = query.start;
      for (const reference of referenceGroups.get(query.record) ?? []) {
        if ((++work & 1023) === 0) yield null;
        if (reference.end < cursor) continue;
        if (reference.start > query.end) break;
        if (reference.start > cursor) yield makeOperationRow({ ...query, start: cursor, end: reference.start - 1 }, "subtract", null, { notes: "Query segment remaining after subtracting reference intervals" });
        cursor = Math.max(cursor, reference.end + 1);
        if (cursor > query.end) break;
      }
      if (cursor <= query.end) yield makeOperationRow({ ...query, start: cursor }, "subtract", null, { notes: "Query segment remaining after subtracting reference intervals" });
    }
    return;
  }
  let group = [], end = 0;
  for (const interval of queryIntervals) {
    if ((++work & 1023) === 0) yield null;
    if (group.length && (group[0].record !== interval.record || end + options.mergeGapBp + 1 < interval.start)) {
      yield makeMergedRow(group);
      group = [];
    }
    group.push(interval);
    end = group.length === 1 ? interval.end : Math.max(end, interval.end);
  }
  if (group.length) yield makeMergedRow(group);
}

function makeMergedRow(intervals) {
  const ordered = sortIntervals(intervals);
  const strands = new Set(ordered.map(interval => interval.strand));
  return makeOperationRow({
    ...ordered[0],
    end: ordered.reduce((end, interval) => Math.max(end, interval.end), 0),
    name: [...new Set(ordered.map(interval => interval.name))].join(","),
    strand: strands.size === 1 ? ordered[0].strand : "."
  }, "merge", null, { notes: "Merged query intervals" });
}

function nextRunId() {
  runCounter += 1;
  return `sms3_intervals_${Date.now()}_${runCounter}`;
}

async function getBioWasmBedtoolsCli() {
  if (!bedtoolsCliPromise) {
    bedtoolsCliPromise = createBioWasmCli({
      tool: "bedtools",
      program: "bedtools",
      version: BEDTOOLS_VERSION,
      assetPath: "../vendor/biowasm/bedtools/2.31.0"
    });
  }
  return bedtoolsCliPromise;
}

function intervalToBedLine(interval) {
  return [
    interval.record,
    String(interval.start - 1),
    String(interval.end),
    interval.id,
    "0",
    interval.strand === "+" || interval.strand === "-" ? interval.strand : "."
  ].join("\t");
}

function makeBedText(intervals) {
  return `${sortIntervals(intervals).map(intervalToBedLine).join("\n")}\n`;
}

function bedtoolsArgsForOperation(options, queryPath, referencePath) {
  if (options.operation === "intersect") {
    return ["intersect", "-a", queryPath, "-b", referencePath, "-wa", "-wb"];
  }
  if (options.operation === "subtract") {
    return ["subtract", "-a", queryPath, "-b", referencePath];
  }
  if (options.operation === "nearest") {
    return ["closest", "-a", queryPath, "-b", referencePath, "-d", "-t", "first"];
  }
  return ["merge", "-i", queryPath, "-d", String(options.mergeGapBp), "-c", "4,6", "-o", "distinct,distinct"];
}

function parseBedtoolsRows(stdout, queryMap, referenceMap, operation, options) {
  const rows = [];
  for (const line of String(stdout ?? "").trim().split("\n")) {
    if (rows.length > options.maxOutputRows) break;
    if (rows.length > executionLimits.materializedRows) throw new Error("Native interval output exceeds the fixed materialized-row budget.");
    if (!line) continue;
    const fields = line.split("\t");
    if (operation === "intersect" && fields.length >= 12) {
      const query = queryMap.get(fields[3]);
      const reference = referenceMap.get(fields[9]);
      if (query && reference) {
        const overlapBp = intervalOverlapBp(query, reference);
        if (passesOverlap(query, reference, overlapBp, options)) {
          rows.push(makeOperationRow(query, "intersect", reference, { overlapBp }));
        }
      }
    } else if (operation === "nearest" && fields.length >= 13) {
      const query = queryMap.get(fields[3]);
      const reference = referenceMap.get(fields[9]);
      if (query && !reference) {
        rows.push(makeOperationRow(query, "nearest", null, { notes: "No compare interval on this record" }));
      } else if (query && reference) {
        rows.push(makeOperationRow(query, "nearest", reference, {
          overlapBp: intervalOverlapBp(query, reference),
          distanceBp: Number(fields[12])
        }));
      }
    } else if (operation === "subtract" && fields.length >= 6) {
      const query = queryMap.get(fields[3]);
      if (query) {
        rows.push(makeOperationRow({
          ...query,
          start: Number.parseInt(fields[1], 10) + 1,
          end: Number.parseInt(fields[2], 10)
        }, "subtract", null, { notes: "Query segment remaining after subtracting reference intervals" }));
      }
    } else if (operation === "merge" && fields.length >= 5) {
      const intervals = fields[3].split(",").map(id => queryMap.get(id)).filter(Boolean);
      if (intervals.length) rows.push(makeMergedRow(intervals));
    }
  }
  return rows;
}

function bedtoolsError(stderr) {
  const message = String(stderr ?? "").trim();
  if (!message) return "";
  if (/error|failed|fail to|could not|not found|no such file|invalid|unable/i.test(message)) {
    return message;
  }
  return "";
}

async function runBedtoolsIntervals(queryIntervals, referenceIntervals, options, context = {}) {
  requireBioWasmRuntime("bedtools interval operations");
  const cli = await getBioWasmBedtoolsCli();
  // bedtools 2.31.0 closest retains unsafe native state across callMain runs.
  // Aioli reinit resets the WASM module while retaining the worker/mounted inputs.
  // Aioli mount retains File/Blob references between calls. These are temporary
  // interval inputs; release the previous set before reinitializing its mount.
  cli.files = [];
  await cli.reinit("bedtools");
  const runId = nextRunId();
  const queryName = `${runId}_query.bed`;
  const referenceName = `${runId}_reference.bed`;
  const files = [{ name: queryName, data: new Blob([makeBedText(queryIntervals)], { type: "text/plain" }) }];
  if (options.operation !== "merge") {
    files.push({ name: referenceName, data: new Blob([makeBedText(referenceIntervals)], { type: "text/plain" }) });
  }
  context.reportProgress?.({ phase: "mounting-bedtools-input", progress: 0.25 });
  const mountedPaths = await cli.mount(files);
  const queryPath = mountedPaths[0];
  const referencePath = mountedPaths[1];
  context.throwIfCancelled?.();
  const args = bedtoolsArgsForOperation(options, queryPath, referencePath);
  context.reportProgress?.({ phase: "running-bedtools", progress: 0.55 });
  const result = await cli.exec("bedtools", args);
  context.throwIfCancelled?.();
  const error = bedtoolsError(result?.stderr);
  if (error) {
    throw new Error(`bedtools reported an error: ${error}`);
  }
  const queryMap = new Map(queryIntervals.map((interval) => [interval.id, interval]));
  const referenceMap = new Map(referenceIntervals.map((interval) => [interval.id, interval]));
  return {
    rows: parseBedtoolsRows(result?.stdout, queryMap, referenceMap, options.operation, options),
    command: `bedtools ${args.map((arg) => (arg === queryPath ? "query.bed" : arg === referencePath ? "reference.bed" : arg)).join(" ")}`,
    stdout: result?.stdout ?? "",
    stderr: result?.stderr ?? ""
  };
}

function makeIntervalTable(rows) {
  return exportDelimitedTable(genomicIntervalOperationColumns.map(column => ({ ...column, label: column.id })), rows);
}

function makeBedOutput(rows) {
  return rows.map((row) => [
    row.record,
    Number(row.start) - 1,
    row.end,
    String(row.name || ".").replace(/[%\u0000-\u001f\u007f]/g, character => "%" + character.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")),
    0,
    row.strand || "."
  ].join("\t")).join("\n") + (rows.length ? "\n" : "");
}

function makeReport({ query, reference, rows, options, warnings, notes, engine, command }) {
  const lines = [
    "BED/GFF/VCF Interval Operations report",
    "",
    `Operation: ${options.operation}`,
    ...(options.operation === "intersect" ? [`Minimum overlap: ${options.minOverlapBp} bp`, `Minimum reciprocal overlap: ${options.minReciprocalOverlapPercent}% of each interval`] : []),
    ...(options.operation === "merge" ? [`Merge gap: ${options.mergeGapBp} bp`] : []),
    `Engine: ${engine}`,
    ...(command ? [`Command: ${command}`] : []),
    `Query intervals: ${query.intervals.length.toLocaleString()} (${query.format.toUpperCase()})`,
    `Reference intervals: ${reference.intervals.length.toLocaleString()} (${reference.format.toUpperCase()})`,
    `Output rows: ${rows.length.toLocaleString()}`,
    "",
    "Coordinate conventions:",
    "Input BED rows are interpreted as 0-based half-open intervals. SMS3 table/report output uses 1-based inclusive coordinates. GFF/GTF and VCF input coordinates are interpreted as 1-based.",
    "",
    "Run notes:",
    ...notes.map(note => `- ${note}`),
    "",
    warnings.length ? `Warnings:\n${warnings.map((warning) => `- ${warning}`).join("\n")}` : "Warnings: none reported."
  ];
  return lines.join("\n");
}

export async function runGenomicIntervalOperationsCore(input, options = {}, context = {}) {
  context.throwIfCancelled?.();
  const parsed = parseGenomicIntervalInput(input, options);
  context.reportProgress?.({phase: "checking-interval-bounds", progress: 0.15});
  await context.yieldIfNeeded?.();
  context.throwIfCancelled?.();
  assertIntervalWorkBudget(parsed.query.intervals, parsed.reference.intervals, parsed.options);
  const warnings = [...parsed.warnings];
  let rows;
  let engine = "sms3";
  let command = "";

  if (parsed.query.intervals.length === 0) {
    rows = [];
    engine = "not run (empty query set)";

  } else if (parsed.options.operation !== "merge" && parsed.reference.intervals.length === 0) {
    rows = await collectIntervalRows(runFallbackIntervals(parsed.query.intervals, [], parsed.options), parsed.options, warnings, context);
    engine = "not run (empty compare set)";
  } else if (parsed.options.intervalEngine === "bedtools") {
    const bedtoolsResult = await runBedtoolsIntervals(parsed.query.intervals, parsed.reference.intervals, parsed.options, context);
    rows = await collectIntervalRows(bedtoolsResult.rows, parsed.options, warnings, context);
    engine = `bedtools ${BEDTOOLS_VERSION}`;
    command = bedtoolsResult.command;
  } else {
    rows = await collectIntervalRows(runFallbackIntervals(parsed.query.intervals, parsed.reference.intervals, parsed.options), parsed.options, warnings, context);
  }

  context.throwIfCancelled?.();
  assertIntervalOutputBudget(rows, parsed.options.outputFormat);
  const table = parsed.options.outputFormat === "interval-table" ? makeIntervalTable(rows) : undefined;
  const bed = parsed.options.outputFormat === "bed" ? makeBedOutput(rows) : undefined;
  const notes = [...parsed.notes,
    "Contig identifiers match exactly. BED inputs are 0-based half-open; interval tables use 1-based inclusive coordinates, and BED exports use 0-based half-open coordinates.",
    "Operations compare whole, non-empty spans without strand filtering or BED block splitting. GFF/GTF feature rows are independent intervals. VCF spans include the REF anchor and valid END; breakends use only the local REF span, with no mate-locus or uncertainty expansion.",
    "Rows use contig/start/end order; exact coordinate ties retain source order.",
    ...(parsed.options.operation === "intersect" ? ["Intersect reports the complete analyze span once per qualifying pair. Both intervals must meet the reciprocal percentage threshold; duplicate input intervals and multiple matching partners can repeat analyze spans in BED output."] : []),
    ...(parsed.options.operation === "subtract" ? ["Subtract removes the union of compare spans and retains each remaining analyze fragment with its source name."] : []),
    ...(parsed.options.operation === "merge" ? ["Merge uses only the analyze set, joins overlapping or nearby spans including permitted gaps, lists distinct whole source names separated by commas, and reports mixed strand as unknown (.)."] : []),
    ...(parsed.options.operation === "nearest" ? ["Nearest selects the first compare interval in contig/start/end/source order among equal-distance ties. Overlap distance is 0; adjacent spans have distance 1 bp. Unmatched queries retain blank partner and distance fields."] : [])
  ];
  if (parsed.options.outputFormat === "bed" && rows.some(row => /[%\u0000-\u001f\u007f]/.test(row.name))) notes.push("BED names have percent-encoded percent signs and control characters to preserve six fields per row; the interval table retains the original names.");
  const report = parsed.options.outputFormat === "summary-report" ? makeReport({
    query: parsed.query,
    reference: parsed.reference,
    rows,
    options: parsed.options,
    warnings,
    notes,
    engine,
    command
  }) : undefined;

  return {
    ...parsed,
    rows,
    table,
    bed,
    report,
    warnings,
    engine,
    command,
    notes,
    recordsProcessed: parsed.query.intervals.length + parsed.reference.intervals.length
  };
}
