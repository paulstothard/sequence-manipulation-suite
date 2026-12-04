import { localDateKey } from "./local-date.js";

const DEFAULT_NOTEBOOK_TITLE = "Untitled notes";
const DEFAULT_NOTEBOOK_FILE_STEM = "untitled-notes";

function isoDate(value) {
  const text = String(value ?? "").trim();
  if (text) return text;
  return localDateKey(new Date());
}

function normalizeMarkdownTableCell(value) {
  return String(value ?? "").trim();
}

function isMarkdownTableDividerCell(value) {
  return /^:?-{3,}:?$/.test(normalizeMarkdownTableCell(value));
}

function splitMarkdownTableRow(line) {
  const trimmed = String(line ?? "").trim();
  if (!trimmed.includes("|")) return [];
  const cells = [""];
  for (const part of trimmed.match(/\\[\s\S]|[^|\\]+|[|\\]/g) ?? []) {
    if (part === "|") cells.push("");
    else cells[cells.length - 1] += part;
  }
  if (cells[0] === "") cells.shift();
  if (cells.at(-1) === "") cells.pop();
  return cells.map(normalizeMarkdownTableCell);
}

function renderMarkdownTableRow(cells, widths, indent = "") {
  return `${indent}| ${cells.map((cell, index) => normalizeMarkdownTableCell(cell).padEnd(widths[index] ?? 3)).join(" | ")} |`;
}

export function formatMarkdownTableRows(headerCells, bodyRows = [], indent = "", alignments = []) {
  const header = Array.isArray(headerCells) ? headerCells.map(normalizeMarkdownTableCell) : [];
  const rows = Array.isArray(bodyRows) ? bodyRows : [];
  const columnCount = rows.reduce((max, row) => Math.max(max, row?.length ?? 0), Math.max(1, header.length));
  const normalizeRow = (row) => Array.from({ length: columnCount }, (_, index) => normalizeMarkdownTableCell(row?.[index]));
  const normalizedHeader = normalizeRow(header);
  const normalizedRows = rows.map(normalizeRow);
  const widths = normalizedHeader.map(cell => Math.max(3, cell.length));
  for (const row of normalizedRows) row.forEach((cell, i) => { widths[i] = Math.max(widths[i], cell.length); });
  const divider = widths.map((width, index) => {
    const marker = alignments[index] ?? "";
    const left = marker.startsWith(":") ? ":" : "";
    const right = marker.endsWith(":") ? ":" : "";
    return left + "-".repeat(Math.max(3, width - left.length - right.length)) + right;
  });
  return [
    renderMarkdownTableRow(normalizedHeader, widths, indent),
    renderMarkdownTableRow(divider, widths, indent),
    ...normalizedRows.map((row) => renderMarkdownTableRow(row, widths, indent))
  ].join("\n");
}

export function formatMarkdownTableBlock(block) {
  const lines = String(block ?? "").split(/\r?\n/);
  const tableLines = lines.filter((line) => line.trim());
  if (tableLines.length < 2 || !tableLines.every((line) => line.includes("|"))) {
    return String(block ?? "");
  }
  const indent = tableLines[0].match(/^\s*/)?.[0] ?? "";
  const parsedRows = tableLines.map(splitMarkdownTableRow).filter((row) => row.length > 0);
  if (parsedRows.length < 2) {
    return String(block ?? "");
  }
  const header = parsedRows[0];
  const hasDivider = parsedRows[1].every(isMarkdownTableDividerCell);
  return formatMarkdownTableRows(header, parsedRows.slice(hasDivider ? 2 : 1), indent, hasDivider ? parsedRows[1] : []);
}

function slugify(value) {
  return String(value ?? DEFAULT_NOTEBOOK_FILE_STEM)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || DEFAULT_NOTEBOOK_FILE_STEM;
}

export function notebookMarkdownForExport(source, options = {}) {
  if (!options.includeFrontMatter || /^---\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)(?:\r?\n|$)/.test(source)) return source;
  const title = String(options.title ?? "").trim() || DEFAULT_NOTEBOOK_TITLE;
  return ["---", `title: ${JSON.stringify(title)}`, `date: ${JSON.stringify(isoDate(options.date))}`, "---", source].join("\n");
}

export function buildMarkdownNotebook(input, options = {}) {
  const title = String(options.title ?? "").trim() || DEFAULT_NOTEBOOK_TITLE;
  const date = isoDate(options.date);
  const source = String(input ?? "");
  const body = source
    ? source
    : `# ${title}\n\nDate: ${date}\n\n`;
  const markdown = notebookMarkdownForExport(body, { ...options, title, date });
  const filename = `${slugify(options.fileName || title || DEFAULT_NOTEBOOK_FILE_STEM)}.md`;
  const report = [
    "Markdown notebook",
    `Filename: ${filename}`,
    source ? "Started from the Markdown already present in the input area." : "Started from a blank Markdown notebook."
  ].join("\n") + "\n";
  return {
    markdown,
    filename,
    report,
    warnings: []
  };
}
