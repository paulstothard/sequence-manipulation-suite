import { formatFastaRecord, parseSequenceInput } from "./fasta.js";
import { escapeDelimitedValue, exportDelimitedTable, findColumn, parseDelimitedTable } from "./table.js";

export const TABLE_TO_FASTA_DEFAULTS = Object.freeze({
  delimiter: "auto",
  hasHeader: true,
  titleColumn: "",
  sequenceColumn: "",
  recordAlphabet: "unspecified",
  lineWidth: 60,
  outputFormat: "fasta"
});

export const TABLE_TO_FASTA_LIMITS = Object.freeze({
  inputCharacters: 25 * 1024 * 1024,
  inputRows: 50_000,
  inputColumns: 1_000,
  inputCells: 250_000,
  outputCharacters: 25 * 1024 * 1024,
  maxDetailedWarnings: 100
});

const tableDelimiters = new Set(["auto", "tab", "comma", "semicolon", "pipe"]);

function resolveTableToFastaSettings(options) {
  const width = Number(options.lineWidth ?? TABLE_TO_FASTA_DEFAULTS.lineWidth);
  return {
    delimiter: tableDelimiters.has(options.delimiter) ? options.delimiter : TABLE_TO_FASTA_DEFAULTS.delimiter,
    hasHeader: options.hasHeader !== false,
    titleColumn: String(options.titleColumn ?? TABLE_TO_FASTA_DEFAULTS.titleColumn).trim(),
    sequenceColumn: String(options.sequenceColumn ?? TABLE_TO_FASTA_DEFAULTS.sequenceColumn).trim(),
    recordAlphabet: ["dna-rna", "protein"].includes(options.recordAlphabet) ? options.recordAlphabet : TABLE_TO_FASTA_DEFAULTS.recordAlphabet,
    lineWidth: Number.isSafeInteger(width) && width > 0 ? width : TABLE_TO_FASTA_DEFAULTS.lineWidth
  };
}

export const fastaTableColumns = [
  { id: "id", label: "ID", type: "string" },
  { id: "title", label: "Title", type: "string" },
  { id: "sequence", label: "Sequence", type: "string" },
  { id: "length", label: "Length", type: "number" }
];

function recordId(record) {
  return String(record.title ?? "").trim().split(/\s+/)[0] ?? "";
}

function detectMode(input, requestedMode) {
  if (requestedMode === "fasta-to-table" || requestedMode === "table-to-fasta") {
    return requestedMode;
  }
  return String(input ?? "").trimStart().startsWith(">") ? "fasta-to-table" : "table-to-fasta";
}

function findFirstColumn(columns, names) {
  for (const name of names) {
    const column = findColumn(columns, name);
    if (column) {
      return column;
    }
  }
  return null;
}

function tableToSequenceRecords(rows, titleColumnId, sequenceColumnId, warnings) {
  const recordsByRow = [];
  let emptySequenceRows = 0;
  let sequenceWhitespaceRemoved = 0;
  let multilineTitleRows = 0;
  const multilineTitleExamples = [];
  for (const [index, row] of rows.entries()) {
    const originalSequence = String(row[sequenceColumnId] ?? "");
    const sequence = originalSequence.replace(/\s+/g, "");
    sequenceWhitespaceRemoved += originalSequence.length - sequence.length;
    if (!sequence) {
      emptySequenceRows += 1;
      continue;
    }
    const originalTitle = String(row[titleColumnId] ?? "");
    if (/[\r\n]/.test(originalTitle)) {
      multilineTitleRows += 1;
      if (multilineTitleExamples.length < 5) multilineTitleExamples.push(index + 1);
    }
    recordsByRow.push({
      index,
      record: { title: originalTitle.replace(/[\r\n]+/g, " ").trim(), sequence }
    });
  }
  // Reserve IDs from the whole input before assigning names to blank cells.
  // Supplied titles and their order are preserved, including literal duplicates.
  const reservedIds = new Set(recordsByRow.filter(({ record }) => record.title).map(({ record }) => recordId(record)));
  let assignedTitles = 0;
  for (const { index, record } of recordsByRow) {
    if (record.title) continue;
    const base = `record_${index + 1}`;
    let id = base;
    for (let suffix = 2; reservedIds.has(id); suffix += 1) id = `${base}_${suffix}`;
    reservedIds.add(id);
    record.title = id;
    assignedTitles += 1;
  }
  if (multilineTitleRows) {
    const rows = multilineTitleExamples.join(", ") + (multilineTitleRows > multilineTitleExamples.length ? ", …" : "");
    warnings.push(`Replaced line breaks with spaces in ${multilineTitleRows} FASTA title(s) (data row(s) ${rows}).`);
  }
  if (assignedTitles === 1) warnings.push("Generated a FASTA title for 1 row with a blank title cell.");
  else if (assignedTitles > 1) warnings.push(`Generated FASTA titles for ${assignedTitles} rows with blank title cells.`);
  if (emptySequenceRows === 1) warnings.push("Skipped 1 row with an empty sequence cell.");
  else if (emptySequenceRows > 1) warnings.push(`Skipped ${emptySequenceRows} rows with empty sequence cells.`);
  return { records: recordsByRow.map(({ record }) => record), emptySequenceRows, sequenceWhitespaceRemoved };
}

function ensureExportLength(length, maxCharacters, kind) {
  if (length > maxCharacters) {
    throw new Error(`${kind} exceeds ${maxCharacters.toLocaleString("en-US")} characters. Choose Summary report or split the source table.`);
  }
}

export function formatTableFastaRecords(records, lineWidth, maxCharacters) {
  let length = 0;
  const chunks = [];
  for (const { title, sequence } of records) {
    length += title.length + 2 + sequence.length + Math.ceil(sequence.length / lineWidth);
    ensureExportLength(length, maxCharacters, "Converted FASTA");
    chunks.push(formatFastaRecord(title, sequence, lineWidth));
  }
  return chunks.join("");
}

export function convertFastaTable(input, options = {}, outputPlan = {}) {
  const mode = detectMode(input, options.mode);
  const warnings = [];
  let tableRows = [];
  let fasta = "";
  let sequenceRecords = [];
  let emptySequenceRows = 0;
  let sequenceWhitespaceRemoved = 0;
  let tableSettings;

  if (mode === "fasta-to-table") {
    sequenceRecords = parseSequenceInput(input, "sequence");
    tableRows = sequenceRecords.map((record) => ({
      id: recordId(record),
      title: record.title,
      sequence: record.sequence,
      length: record.sequence.length
    }));
    fasta = sequenceRecords.map((record) => formatFastaRecord(record.title, record.sequence, options.lineWidth ?? 60)).join("");
  } else {
    const settings = resolveTableToFastaSettings(options);
    const text = String(input ?? "");
    const limits = TABLE_TO_FASTA_LIMITS;
    if (text.length > limits.inputCharacters) {
      throw new Error(`Table text exceeds ${limits.inputCharacters.toLocaleString("en-US")} characters. Split the source table into smaller files.`);
    }
    const parsed = parseDelimitedTable(text, {
      ...settings,
      rowLimits: {
        maxRows: limits.inputRows + (settings.hasHeader ? 1 : 0),
        maxColumns: limits.inputColumns,
        maxCells: limits.inputCells,
        maxWarnings: limits.maxDetailedWarnings
      }
    });
    warnings.push(...parsed.warnings);
    const { titleColumn: requestedTitleColumn, sequenceColumn: requestedSequenceColumn } = settings;
    const titleColumn = requestedTitleColumn
      ? findColumn(parsed.columns, requestedTitleColumn)
      : findFirstColumn(parsed.columns, ["title", "header", "name", "id", "record", "record_id", "sequence_id", "accession"]);
    const sequenceColumn = requestedSequenceColumn
      ? findColumn(parsed.columns, requestedSequenceColumn)
      : findFirstColumn(parsed.columns, ["sequence", "seq", "dna", "rna", "protein", "bases", "residues"]);
    if (!titleColumn) {
      warnings.push(requestedTitleColumn
        ? `Title column "${requestedTitleColumn}" was not found.`
        : settings.hasHeader
          ? "No title column was detected. Expected a column such as title, name, id, record_id, sequence_id, or accession."
          : 'Set Title column override to the positional name, such as "Column 1", for a table without headers.');
    }
    if (!sequenceColumn) {
      warnings.push(requestedSequenceColumn
        ? `Sequence column "${requestedSequenceColumn}" was not found.`
        : settings.hasHeader
          ? "No sequence column was detected. Expected a column such as sequence, seq, dna, rna, protein, bases, or residues."
          : 'Set Sequence column override to the positional name, such as "Column 2", for a table without headers.');
    }
    if (titleColumn && sequenceColumn) {
      ({ records: sequenceRecords, emptySequenceRows, sequenceWhitespaceRemoved } = tableToSequenceRecords(parsed.rows, titleColumn.id, sequenceColumn.id, warnings));
    }
    tableSettings = {
      ...settings,
      resolvedDelimiter: parsed.delimiterId,
      resolvedTitleColumn: titleColumn?.id ?? "not found",
      resolvedSequenceColumn: sequenceColumn?.id ?? "not found",
      inputRows: parsed.rows.length
    };
    if (outputPlan.fasta !== false) {
      fasta = formatTableFastaRecords(sequenceRecords, settings.lineWidth, TABLE_TO_FASTA_LIMITS.outputCharacters);
    }
    if (outputPlan.table !== false) {
      tableRows = sequenceRecords.map((record) => ({
        id: recordId(record),
        title: record.title,
        sequence: record.sequence,
        length: record.sequence.length
      }));
    }
  }

  const totalSequenceCharacters = sequenceRecords.reduce((sum, record) => sum + record.sequence.length, 0);
  const report = mode === "table-to-fasta" && outputPlan.report === false ? "" : [
    "FASTA table converter",
    "",
    `Detected input: ${mode === "fasta-to-table" ? "FASTA records" : "table"}`,
    `Conversion: ${mode === "fasta-to-table" ? "FASTA to table" : "table to FASTA"}`,
    `Records: ${sequenceRecords.length}`,
    ...(tableSettings ? [
      `Table delimiter: ${tableSettings.resolvedDelimiter}`,
      `Rows read: ${tableSettings.inputRows}`,
      `Rows skipped with an empty sequence: ${emptySequenceRows}`,
      `Sequence whitespace characters removed: ${sequenceWhitespaceRemoved}`,
      `Total sequence characters: ${totalSequenceCharacters}`
    ] : [`Total bases/residues: ${totalSequenceCharacters}`])
  ].join("\n");
  return { mode, tableRows, fasta, sequenceRecords, report, warnings, totalSequenceCharacters, sequenceWhitespaceRemoved, tableSettings };
}

function tsvCellLength(value) {
  const text = String(value ?? "");
  if (!/[\t\r\n"]/.test(text)) return text.length;
  let count = text.length + 2;
  for (let index = text.indexOf('"'); index >= 0; index = text.indexOf('"', index + 1)) count += 1;
  return count;
}

export function makeFastaTableTsv(rows, { useColumnIds = false, maxCharacters = Infinity, materialize = true } = {}) {
  const columns = useColumnIds ? fastaTableColumns.map((column) => ({ ...column, label: column.id })) : fastaTableColumns;
  if (maxCharacters === Infinity && materialize) return exportDelimitedTable(columns, rows, "\t");

  const heading = columns.map((column) => escapeDelimitedValue(column.label, "\t")).join("\t");
  let length = heading.length;
  ensureExportLength(length, maxCharacters, "Converted TSV");
  const lines = materialize ? [heading] : null;
  for (const row of rows) {
    // Include the preceding newline, separators, and all quote escaping even
    // when the workflow only requests the structured table as a secondary stream.
    length += columns.length + columns.reduce((sum, { id }) => sum + tsvCellLength(row[id]), 0);
    ensureExportLength(length, maxCharacters, "Converted TSV");
    if (lines) lines.push(columns.map(({ id }) => escapeDelimitedValue(row[id], "\t")).join("\t"));
  }
  return lines?.join("\n") ?? "";
}
