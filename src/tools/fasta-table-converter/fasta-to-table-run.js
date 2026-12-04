import { fastaTableColumns } from "../../core/fasta-table-converter.js";
import { BoundedTextBuilder, StreamingFastaFormatter } from "../../core/bounded-text-builder.js";
import { openFastaRecordSource } from "../../core/fasta-record-source.js";
import { escapeDelimitedValue } from "../../core/table.js";
import { checkFastaTableCancelled, checkFastaTableIndexRows, fastaTableSourceLimit, resolveFastaToTableSource } from "./fasta-to-table-source.js";
import { makeTableStream, makeTextStream, makeToolResult } from "../../core/workflow.js";

const outputDetails = {
  "table-tsv": ["fasta-table-converter.tsv", "text/tab-separated-values;charset=utf-8"],
  fasta: ["fasta-table-converter.fasta", "text/x-fasta;charset=utf-8"],
  report: ["fasta-table-converter.txt", "text/plain;charset=utf-8"]
};
const streamIds = ["fasta", "report", "table", "sequenceRecords", "primary", "warnings"];

function outputPlan(format, requested = []) {
  if (!Array.isArray(requested) || requested.some(id => !streamIds.includes(id))) throw new Error("Invalid requested FASTA To Table output streams.");
  const result = new Set(requested);
  if (format === "report") result.add("report");
  else {
    result.add(format === "table-tsv" ? "table" : "fasta");
    result.add("sequenceRecords");
  }
  return result;
}

async function validateFastaHeadings(input, context) {
  const text = String(input ?? "").replace(/^\uFEFF/, "");
  let sawSequenceBeforeHeader = false;
  let sawHeader = false;
  let lines = 0;
  let start = 0;
  function check(line) {
    lines++;
    if (!line.trim()) return;
    if (line.trimStart().startsWith(">")) {
      if (!line.startsWith(">")) throw new Error(`FASTA header on line ${lines} is indented. Put > in column one.`);
      if (sawSequenceBeforeHeader) throw new Error(`Sequence text appears before the first FASTA header on line ${lines}.`);
      if (!line.slice(1).trim()) throw new Error(`FASTA header on line ${lines} is missing a title.`);
      sawHeader = true;
    } else if (!sawHeader) sawSequenceBeforeHeader = true;
  }
  for (const ending of text.matchAll(/\r\n?|\n/g)) {
    check(text.slice(start, ending.index));
    start = ending.index + ending[0].length;
    if (lines % 256 === 0) {
      checkFastaTableCancelled(context);
      context.reportProgress?.({ phase: "checking-fasta-headings", progress: 0.62, lines });
      await context.yieldIfNeeded?.();
    }
  }
  if (start < text.length) check(text.slice(start));
  return text;
}

async function collectRecords(text, options, wanted, context) {
  const bodies = wanted.has("table") || wanted.has("fasta") || wanted.has("sequenceRecords");
  const materializedLimit = fastaTableSourceLimit(options, "outputCharacters");
  const source = await openFastaRecordSource(text, {
    sourceMode: "loaded", allowRawSequence: true,
    maxDecodedSourceBytes: fastaTableSourceLimit(options, "decodedBytes"),
    maxSourceRecords: fastaTableSourceLimit(options, "records"),
    maxSourceBases: fastaTableSourceLimit(options, "sequenceCharacters"),
    maxFastaHeaderCharacters: fastaTableSourceLimit(options, "titleCharacters"),
    maxTotalFastaHeaderCharacters: fastaTableSourceLimit(options, "totalTitleCharacters")
  }, context);
  let parts = [];
  let materializedCharacters = 0;
  let bases = 0;
  const records = [];
  const retain = (count, value) => {
    materializedCharacters += count;
    if (materializedCharacters > materializedLimit) {
      throw new Error(`Materialized FASTA title and sequence data exceed ${materializedLimit.toLocaleString("en-US")} characters. Choose Summary report or a smaller source.`);
    }
    if (value) parts.push(value);
  };
  for await (const event of source.events()) {
    if (event.type === "record-start") {
      parts = [];
      if (bodies) retain(event.title.length);
    } else if (event.type === "sequence-chunk" && bodies) {
      retain(event.text.length, event.text);
    } else if (event.type === "record-end") {
      const title = event.title || "sequence";
      records.push({ id: title.split(/\s+/)[0], title, length: event.length, hadHeader: event.hadHeader,
        ...(bodies ? { sequence: parts.join("") } : {}) });
      bases += event.length;
      if (records.length % 128 === 0) {
        checkFastaTableCancelled(context);
        context.reportProgress?.({ phase: "collecting-fasta-table-records", progress: 0.7, records: records.length });
        await context.yieldIfNeeded?.();
      }
    }
  }
  return { records, bases, warnings: source.warnings };
}

async function makeSelectedOutputs(records, count, wanted, format, options, context) {
  const limit = fastaTableSourceLimit(options, "outputCharacters");
  const tableWanted = wanted.has("table");
  const tsv = format === "table-tsv" ? new BoundedTextBuilder(limit, "FASTA table TSV") : null;
  const fasta = wanted.has("fasta") ? new BoundedTextBuilder(limit, "FASTA text") : null;
  const formatter = fasta ? new StreamingFastaFormatter(fasta, options.lineWidth ?? 60) : null;
  const typed = [];
  const table = [];
  const heading = fastaTableColumns.map(column => column.id).join("\t");
  let tableCharacters = heading.length;
  const checkTableCharacters = () => {
    if (tableCharacters > limit) throw new Error(`FASTA table TSV would contain more than ${limit.toLocaleString("en-US")} characters. Choose Summary report or a smaller source.`);
  };
  if (tableWanted) checkTableCharacters();
  tsv?.append(heading);
  let chunks = 0;
  for (const [index, record] of records.entries()) {
    if (tableWanted) {
      const { id, title, sequence, length } = record;
      const row = { id, title, sequence, length };
      const serialized = fastaTableColumns.map(c => escapeDelimitedValue(row[c.id], "\t")).join("\t");
      tableCharacters += serialized.length + 1;
      checkTableCharacters();
      tsv?.append("\n");
      tsv?.append(serialized);
      table.push(row);
    }
    if (wanted.has("sequenceRecords")) typed.push({ title: record.title, sequence: record.sequence, hadHeader: record.hadHeader });
    if (formatter) {
      formatter.startRecord(record.title);
      for (let start = 0; start < record.sequence.length; start += 65536) {
        formatter.appendSequence(record.sequence.slice(start, start + 65536));
        if (++chunks % 16 === 0) {
          checkFastaTableCancelled(context);
          await context.yieldIfNeeded?.();
        }
      }
      formatter.finishRecord();
    }
    if ((index + 1) % 128 === 0) {
      checkFastaTableCancelled(context);
      await context.yieldIfNeeded?.();
    }
  }
  const report = wanted.has("report") ? ["FASTA table converter", "", "Detected input: FASTA records", "Conversion: FASTA to table",
    `Records: ${records.length}`, `Total bases/residues: ${count}`].join("\n") : "";
  if (report.length > limit) throw new Error(`FASTA summary exceeds ${limit.toLocaleString("en-US")} characters.`);
  return { table, typed, fasta: fasta?.toString() ?? "", report, tsv: format === "table-tsv" ? tsv.toString() : "" };
}

export async function runFastaToTable(input, options = {}, context = {}) {
  context.reportProgress?.({ phase: "parsing-input", progress: 0.05 });
  checkFastaTableCancelled(context);
  await context.yieldIfNeeded?.();
  const format = Object.hasOwn(outputDetails, options.outputFormat) ? options.outputFormat : "table-tsv";
  const wanted = outputPlan(format, options.requestedOutputStreams);
  const source = await resolveFastaToTableSource(input, options, context);
  const checked = await validateFastaHeadings(source.input, context);
  const scan = await collectRecords(checked, options, wanted, context);
  checkFastaTableIndexRows(scan.records, source.fai);
  context.reportProgress?.({ phase: "building-output", progress: 0.85 });
  checkFastaTableCancelled(context);
  await context.yieldIfNeeded?.();
  const result = await makeSelectedOutputs(scan.records, scan.bases, wanted, format, options, context);
  const [filename, mimeType] = outputDetails[format];
  const alphabet = ["dna-rna", "protein"].includes(options.recordAlphabet) ? options.recordAlphabet : "";
  const output = format === "table-tsv" ? result.tsv : result[format];
  context.reportProgress?.({ phase: "finished", progress: 1 });
  return makeToolResult({
    output, download: { filename, mimeType }, warnings: [...source.warnings, ...scan.warnings],
    notes: [
      "IDs are the first whitespace-delimited term; Title keeps the full trimmed header. Sequence letters retain case and lose wrapping whitespace.",
      "A text checksum, when available, describes pasted text, not attached files.",
      ...(source.fai ? ["The whole file was read to preserve original titles. FAI entries were checked against IDs, order and lengths; a standard index can omit named empty records."] : [])
    ],
    optionsUsedIsComplete: true,
    optionsUsed: {
      sourceMode: source.mode, source: source.label,
      ...(source.fastaFile?.name ? { fastaFilename: source.fastaFile.name } : {}),
      ...(source.fai && options.faiFile?.name ? { indexFilename: options.faiFile.name } : {}),
      ...(source.mode === "bgzf" && options.gziFile?.name ? { gziFilename: options.gziFile.name } : {}),
      outputFormat: format, recordAlphabet: alphabet || "unspecified"
    },
    recordsProcessed: scan.records.length,
    basesProcessed: scan.bases,
    processedUnitLabel: "sequence character",
    streams: {
      ...(wanted.has("fasta") ? { fasta: makeTextStream(result.fasta, "text/x-fasta") } : {}),
      ...(wanted.has("report") ? { report: makeTextStream(result.report) } : {}),
      ...(wanted.has("table") ? { table: makeTableStream(fastaTableColumns, result.table, "fasta-table-converter") } : {}),
      ...(wanted.has("sequenceRecords") ? { sequenceRecords: {
        kind: "sequence-records", label: "FASTA sequence records", ...(alphabet ? { alphabet } : {}),
        schema: "fasta-table-converter", records: result.typed
      } } : {})
    }
  });
}
