import { formatFastaRecord, parseSequenceInput } from "./fasta.js";

export const fastaHeaderRenameTableColumns = [
  { id: "record_number", label: "Record number", type: "number" },
  { id: "original_title", label: "Original title", type: "string" },
  { id: "new_title", label: "New title", type: "string" },
  { id: "length", label: "Length", type: "number" },
  { id: "changed", label: "Changed", type: "boolean" }
];

export const FASTA_HEADER_NUMBERING = Object.freeze({
  start: Object.freeze({ defaultValue: 1, min: 0, max: Number.MAX_SAFE_INTEGER, step: 1 }),
  width: Object.freeze({ defaultValue: 3, min: 1, max: 12, step: 1 })
});

function numericOption(value, { defaultValue, min, max }, label) {
  if (value == null || (typeof value === "string" && !value.trim())) return defaultValue;
  const number = ["number", "string"].includes(typeof value) ? Number(value) : NaN;
  if (!Number.isSafeInteger(number) || number < min || number > max) {
    throw new Error(`${label} must be a whole number from ${min} to ${max}.`);
  }
  return number;
}

function normalizeOptions(options = {}) {
  const useRegex = options.findMode === "regex" || options.useRegex === true;
  const numberMode = ["prefix", "suffix"].includes(options.numberMode) ? options.numberMode : "none";
  const { start, width } = FASTA_HEADER_NUMBERING;
  return {
    findText: String(options.findText ?? ""),
    replaceText: String(options.replaceText ?? ""),
    useRegex,
    regexFlags: String(options.regexFlags ?? "g").trim() || "g",
    prefix: String(options.prefix ?? ""),
    suffix: String(options.suffix ?? ""),
    safeIds: options.safeIds !== false,
    numberMode,
    numberStart: numberMode === "none" ? start.defaultValue : numericOption(options.numberStart, start, "First number"),
    numberWidth: numberMode === "none" ? width.defaultValue : numericOption(options.numberWidth, width, "Number width"),
    lineWidth: Math.max(10, Math.min(200, Number.parseInt(options.lineWidth, 10) || 60))
  };
}

function makeSafeId(title) {
  return String(title ?? "")
    .trim()
    .replace(/\s+/g, "_")
    .replace(/[^A-Za-z0-9_.:-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "") || "sequence";
}

function makeReplacer(options, warnings) {
  if (!options.findText) {
    return (value) => value;
  }
  if (!options.useRegex) {
    return (value) => value.split(options.findText).join(options.replaceText);
  }
  try {
    const pattern = new RegExp(options.findText, options.regexFlags);
    return (value) => value.replace(pattern, options.replaceText);
  } catch (error) {
    warnings.push(`Invalid regular expression "${options.findText}": ${error.message}`);
    return (value) => value;
  }
}

export function renameFastaHeaders(input, options = {}, wanted = null) {
  const normalized = normalizeOptions(options);
  const records = parseSequenceInput(input, "sequence", { strictHeaders: true });
  const warnings = [];
  const notes = [];

  if (records.length === 0) {
    return {
      records: [],
      renamedRecords: [],
      tableRows: [],
      fasta: "",
      report: "",
      warnings: ["No sequence input was provided."],
      notes,
      basesProcessed: 0,
      options: normalized
    };
  }
  if (!String(input ?? "").trim().startsWith(">")) {
    notes.push("Input format: one unheadered sequence record, named sequence.");
  }

  if (normalized.numberMode !== "none" && records.length - 1 > Number.MAX_SAFE_INTEGER - normalized.numberStart) {
    throw new Error("First number and record count exceed the maximum safe numbering value.");
  }
  const replaceTitle = makeReplacer(normalized, warnings);
  const renamedRecords = [];
  const tableRows = [];
  const titleCounts = new Map();
  const firstTokenTitles = normalized.safeIds ? null : new Map();
  const keepRecords = wanted === null || wanted.has("fasta") || wanted.has("sequenceRecords");
  const keepTable = wanted === null || wanted.has("table");
  let basesProcessed = 0;
  let changedCount = 0;

  records.forEach((record, index) => {
    basesProcessed += record.sequence.length;
    const number = String(normalized.numberStart + index).padStart(normalized.numberWidth, "0");
    let title = replaceTitle(record.title).trim();
    title = `${normalized.prefix}${title}${normalized.suffix}`;
    if (normalized.numberMode === "prefix") {
      title = `${number}_${title}`;
    } else if (normalized.numberMode === "suffix") {
      title = `${title}_${number}`;
    }
    if (normalized.safeIds) {
      title = makeSafeId(title);
    }
    if (!title.trim()) {
      throw new Error(`Record ${index + 1} has an empty header after renaming. Keep part of its title or add a prefix, suffix, or number.`);
    }
    if (titleCounts.has(title)) {
      titleCounts.set(title, titleCounts.get(title) + 1);
    } else {
      titleCounts.set(title, 1);
    }
    if (firstTokenTitles) {
      const id = title.trim().split(/\s+/, 1)[0];
      const group = firstTokenTitles.get(id);
      if (group) {
        group.count += 1;
        group.varied ||= group.first !== title;
      } else {
        firstTokenTitles.set(id, { count: 1, first: title, varied: false });
      }
    }
    const changed = title !== record.title;
    if (changed) changedCount += 1;
    if (keepRecords) renamedRecords.push({ title, sequence: record.sequence, hadHeader: true });
    if (keepTable) tableRows.push({
      record_number: index + 1,
      original_title: record.title,
      new_title: title,
      length: record.sequence.length,
      changed
    });
  });

  for (const [title, count] of titleCounts.entries()) {
    if (count > 1) {
      warnings.push(`Renamed title "${title}" appears ${count} times.`);
    }
  }

  for (const [id, group] of firstTokenTitles ?? []) {
    if (group.varied) warnings.push(`Renamed identifier "${id}" appears in ${group.count} headers with differing descriptions.`);
  }

  const report = (wanted === null || wanted.has("report")) ? [
    "FASTA header rename",
    "",
    `Records processed: ${records.length}`,
    `Sequence characters processed: ${basesProcessed}`,
    `Headers changed: ${changedCount}`,
    `Safe ID cleanup: ${normalized.safeIds ? "on" : "off"}`,
    `Numbering: ${normalized.numberMode}`
  ].join("\n") : "";
  const fasta = (wanted === null || wanted.has("fasta"))
    ? renamedRecords.map((record) => formatFastaRecord(record.title, record.sequence, normalized.lineWidth)).join("")
    : "";

  return {
    records,
    renamedRecords,
    tableRows,
    fasta,
    report,
    warnings,
    notes,
    basesProcessed,
    options: normalized
  };
}
