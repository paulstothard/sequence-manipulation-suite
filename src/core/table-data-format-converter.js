import { buildTableFromRows, detectDelimiter, exportDelimitedTable, parseDelimitedTable } from "./table.js";

export { exportDelimitedTable as tableToDelimited } from "./table.js";

function escapeMarkdownCell(value) {
  return String(value ?? "")
    .replaceAll("\\", "\\\\")
    .replaceAll("|", "\\|")
    .replace(/\r\n?|\n/g, "<br>");
}

export function tableToMarkdown(columns, rows) {
  if (!columns.length) {
    return "";
  }
  const header = `| ${columns.map((column) => escapeMarkdownCell(column.label)).join(" | ")} |`;
  const separator = `| ${columns.map(() => "---").join(" | ")} |`;
  const body = rows.map((row) =>
    `| ${columns.map((column) => escapeMarkdownCell(row[column.id])).join(" | ")} |`
  );
  return [header, separator, ...body].join("\n");
}

function inferInputFormat(input, options = {}) {
  if (options.inputFormat && options.inputFormat !== "auto") {
    return options.inputFormat;
  }
  const trimmed = String(input ?? "").trim();
  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    return "json";
  }
  const delimiter = detectDelimiter(input).delimiterId;
  return delimiter === "comma" ? "csv" : "tsv";
}

function stringifyJsonCell(value) {
  if (value === null || value === undefined) {
    return "";
  }
  if (typeof value === "object") {
    return JSON.stringify(value);
  }
  return String(value);
}

function normalizeJsonTableShape(parsed, warnings, notes) {
  if (Array.isArray(parsed)) {
    return parsed;
  }
  if (parsed && typeof parsed === "object") {
    const rowKeys = ["rows", "data", "records", "items"].filter(key => Array.isArray(parsed[key]));
    if (rowKeys.length > 1) warnings.push(`Multiple JSON row arrays found (${rowKeys.join(", ")}); only "${rowKeys[0]}" was used.`);
    for (const key of rowKeys) {
      if (Array.isArray(parsed[key])) {
        notes.push(`Table rows: JSON object property "${key}".`);
        return parsed[key];
      }
    }
    notes.push("Input format: JSON object, used as a one-row table.");
    return [parsed];
  }
  warnings.push("Interpreted top-level JSON scalar as a one-row, one-column table.");
  return [{ value: parsed }];
}

export function parseJsonTableInput(input) {
  const warnings = [];
  const notes = [];
  const parsed = JSON.parse(String(input ?? ""));
  const array = normalizeJsonTableShape(parsed, warnings, notes);
  const convertedTypes = new Set();
  function cell(value) {
    if (value !== undefined && typeof value !== "string") {
      convertedTypes.add(value === null ? "null" : Array.isArray(value) ? "array" : typeof value);
    }
    return stringifyJsonCell(value);
  }

  let table;
  if (array.every(Array.isArray)) {
    const width = array.reduce((max, row) => Math.max(max, row.length), 1);
    notes.push("Input format: JSON array of arrays; generated column names, with every array retained as a data row.");
    table = buildTableFromRows(array.map(row =>
      Array.from({ length: width }, (_, index) => cell(row[index]))
    ), { hasHeader: false });
  } else {
    const objects = array.map(item => item && typeof item === "object" && !Array.isArray(item) ? item : { value: item });
    const keys = [...new Set(objects.flatMap(Object.keys))];
    const rows = objects.map(row => keys.map(key => cell(Object.hasOwn(row, key) ? row[key] : undefined)));
    table = buildTableFromRows([keys, ...rows], { hasHeader: true });
  }
  if (convertedTypes.size) {
    const details = [];
    if (convertedTypes.has("number") || convertedTypes.has("boolean")) details.push("numbers and booleans become text");
    if (convertedTypes.has("null")) details.push("null becomes a blank cell");
    if (convertedTypes.has("array") || convertedTypes.has("object")) details.push("nested values become JSON text");
    warnings.push(`JSON type conversion: ${details.join("; ")}.`);
  }
  return { ...table, notes, warnings: [...warnings, ...table.warnings] };
}

export function tableToJson(columns, rows) {
  const labels = columns.map(column => column.label);
  const useIds = new Set(labels).size !== labels.length;
  return JSON.stringify(rows.map(row => Object.fromEntries(columns.map(column =>
    [useIds ? column.id : column.label, row[column.id] ?? ""]
  ))), null, 2);
}

export function convertTableDataFormat(input, options = {}) {
  const warnings = [];
  const notes = [];
  const inputFormat = inferInputFormat(input, options);
  let columns = [];
  let rows = [];
  if (inputFormat === "json") {
    try {
      const table = parseJsonTableInput(input);
      columns = table.columns;
      rows = table.rows;
      notes.push(...table.notes);
      warnings.push(...table.warnings);
    } catch (error) {
      return { inputFormat, columns: [], rows: [], warnings: [`Could not parse JSON input: ${error.message}`], outputs: {} };
    }
  } else {
    const table = parseDelimitedTable(input, {
      delimiter: inputFormat === "csv" ? "comma" : inputFormat === "tsv" ? "tab" : options.delimiter ?? "auto",
      hasHeader: options.hasHeader !== false
    });
    columns = table.columns;
    rows = table.rows;
    warnings.push(...table.warnings);
  }
  const outputs = {
    tsv: exportDelimitedTable(columns, rows, "\t"),
    csv: exportDelimitedTable(columns, rows, ","),
    markdown: tableToMarkdown(columns, rows),
    json: tableToJson(columns, rows)
  };
  const report = [
    "Table/data format converter",
    `Input format interpreted as: ${inputFormat}`,
    `Rows: ${rows.length}`,
    `Columns: ${columns.length}`,
    "XLSX input and export are handled by the bundled ExcelJS browser library. XLSX files loaded through the app shell are converted to tabular text before this worker runs. YAML remains a planned library-backed format; SMS3 does not implement custom spreadsheet parsers."
  ].join("\n") + "\n";
  return { inputFormat, columns, rows, warnings, notes, outputs, report };
}
