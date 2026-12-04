import { createBioWasmCli, requireBioWasmRuntime } from "./biowasm-runner.js";
import { axisRenderOptions, renderScatterSvg, stratifiedRowsForSvg } from "./plot-tools.js";
import { makePlotAxisLabel } from "./publication-plot-style.js";
import { binaryScale, isNumericStatisticsColumn, parseStatisticsNumber, sumAndMean } from "./statistics-utils.js";
import { exportDelimitedTable, findColumnByLabel, parseColumnList, parseDelimitedTable } from "./table.js";
import { effectiveToolLimit } from "./tool-limit-policy.js";

export const tsneEmbeddingColumns = [
  { id: "label", label: "Label", type: "string" },
  { id: "group", label: "Group", type: "string" },
  { id: "tsne_1", label: "t-SNE 1", type: "number" },
  { id: "tsne_2", label: "t-SNE 2", type: "number" },
  { id: "iteration", label: "Iteration", type: "number" },
  { id: "kl_divergence", label: "KL divergence", type: "number" }
];

const BIOWASM_BHTSNE_VERSION = "2016.08.22";
const MAX_ITER_MIN = 50;
const MAX_ITER_DEFAULT = 500;
const MAX_ITER_MAX = 2000;
const MAX_ROWS_DEFAULT = 500;
const MAX_ROWS_MAX = 2000;
const MAX_COLUMNS_DEFAULT = 100;
const MAX_COLUMNS_MAX = 500;

function clampInteger(value, fallback, min, max) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed));
}

function clampNumber(value, fallback, min, max) {
  const parsed = Number.parseFloat(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed));
}

function cleanTsvField(value) {
  return String(value ?? "").replace(/[\t\r\n]+/g, " ").trim();
}

function generatedSeed() {
  const max = 2147483646;
  const crypto = globalThis.crypto;
  if (crypto?.getRandomValues) {
    const values = new Uint32Array(1);
    crypto.getRandomValues(values);
    return (values[0] % max) + 1;
  }
  return Math.floor(Math.random() * max) + 1;
}

function normalizeSeed(value, warnings) {
  const text = String(value ?? "").trim();
  if (text === "") {
    const seed = generatedSeed();
    return seed;
  }
  const parsed = Number.parseInt(text, 10);
  if (!Number.isFinite(parsed)) {
    const seed = generatedSeed();
    warnings.push(`Ignored invalid random seed "${text}" and used generated random seed ${seed}.`);
    return seed;
  }
  return Math.max(0, Math.min(2147483646, parsed));
}

function normalizePerplexity(value, rowCount, warnings) {
  const requested = clampNumber(value, 3, 1, 100);
  const max = Math.max(1, Math.floor((rowCount - 1) / 3));
  if (requested > max) {
    warnings.push(`Reduced perplexity from ${requested} to ${max} because Barnes-Hut t-SNE requires about three neighbors per perplexity unit for ${rowCount} rows.`);
    return max;
  }
  return requested;
}

export function prepareTsneInput(input, options = {}) {
  const table = parseDelimitedTable(input, {
    delimiter: options.delimiter ?? "auto",
    hasHeader: options.hasHeader !== false
  });
  const warnings = [...table.warnings];
  const requested = parseColumnList(options.numericColumns);
  let columns = requested.length > 0
    ? requested.map((name) => findColumnByLabel(table.columns, name)).filter(Boolean)
    : table.columns.filter((column) => isNumericStatisticsColumn(table.rows, column.id));
  if (requested.length > 0 && columns.length !== requested.length) {
    warnings.push("One or more requested numeric columns could not be found.");
  }

  const maxNumericColumns = effectiveToolLimit(options, "maxNumericColumns", clampInteger(options.maxNumericColumns, MAX_COLUMNS_DEFAULT, 2, MAX_COLUMNS_MAX));
  if (columns.length > maxNumericColumns) {
    warnings.push(`Using the first ${maxNumericColumns.toLocaleString()} selected numeric column(s); increase Maximum numeric columns to include more.`);
    columns = columns.slice(0, maxNumericColumns);
  }

  const labelColumn = findColumnByLabel(table.columns, options.labelColumn) ?? table.columns[0] ?? null;
  const groupColumn = findColumnByLabel(table.columns, options.groupColumn);
  const scaleColumns = options.scaleColumns !== false;
  const completeRows = [];
  let skipped = 0;
  for (let rowIndex = 0; rowIndex < table.rows.length; rowIndex += 1) {
    const row = table.rows[rowIndex];
    const values = columns.map((column) => parseStatisticsNumber(row[column.id]));
    if (values.some((value) => value === null)) {
      skipped += 1;
      continue;
    }
    completeRows.push({
      label: String(row[labelColumn?.id] || `Row ${rowIndex + 1}`),
      group: groupColumn ? String(row[groupColumn.id] ?? "") : "Data",
      values
    });
  }
  if (skipped > 0) {
    warnings.push(`Skipped ${skipped} row(s) with missing or nonnumeric selected t-SNE values.`);
  }

  const maxRows = effectiveToolLimit(options, "maxRows", clampInteger(options.maxRows, MAX_ROWS_DEFAULT, 4, MAX_ROWS_MAX));
  const limitedRows = completeRows.slice(0, maxRows);
  if (completeRows.length > limitedRows.length) {
    warnings.push(`Using only the first ${limitedRows.length.toLocaleString()} complete row(s). Filter the input table if you need a different subset.`);
  }
  if (columns.length < 2 || limitedRows.length < 4) {
    warnings.push("t-SNE requires at least two numeric columns and four complete rows.");
    return { table, columns, rows: [], warnings, sndText: "" };
  }

  const usableIndexes = columns.map((column, index) => {
    const values = limitedRows.map(row => row.values[index]);
    const unit = binaryScale(values);
    const origin = (values.reduce((a, b) => Math.min(a, b)) / unit + values.reduce((a, b) => Math.max(a, b)) / unit) / 2;
    const deltas = values.map(value => value / unit - origin);
    const center = sumAndMean(deltas).mean;
    const radius = deltas.reduce((max, value) => Math.max(max, Math.abs(value - center)), 0);
    const sd = radius && radius * Math.sqrt(deltas.reduce((sum, value) => sum + ((value - center) / radius) ** 2, 0) / (values.length - 1));
    return { column, index, unit, origin, center, sd };
  }).filter(item => item.sd > 0 || !scaleColumns);
  const dropped = columns.length - usableIndexes.length;
  if (dropped > 0) {
    warnings.push(`Dropped ${dropped} zero-variance numeric column(s) before t-SNE.`);
  }
  const usableColumns = usableIndexes.map((item) => item.column);
  if (usableColumns.length < 2) {
    warnings.push("At least two nonconstant numeric columns are required after filtering.");
    return { table, columns: usableColumns, rows: [], warnings, sndText: "" };
  }

  const preparedRows = limitedRows.map((row) => ({
    label: row.label,
    group: row.group,
    values: usableIndexes.map((item) => {
      const centered = (row.values[item.index] / item.unit - item.origin) - item.center;
      if (scaleColumns) return centered / item.sd;
      const value = centered * item.unit;
      if (!Number.isFinite(value)) throw new Error("Centered t-SNE measurements exceed the numerical range. Enable column scaling or rescale the input.");
      return value;
    })
  }));
  const header = ["#sample", ...usableColumns.map((column) => cleanTsvField(column.label))].join("\t");
  const maxMagnitude = preparedRows.reduce((max, row) => row.values.reduce((m, value) => Math.max(m, Math.abs(value)), max), 0);
  if (maxMagnitude === 0) {
    warnings.push("All centered t-SNE observations are identical. Provide varying measurements.");
    return { table, columns: usableColumns, rows: [], warnings, sndText: "", scaleColumns };
  }
  // The engine normalizes the whole matrix. A common divisor
  // preserves relative distances for centered-only data across measurement units.
  const inputUnit = scaleColumns ? 1 : maxMagnitude;
  const sndText = [
    header,
    ...preparedRows.map((row) => [cleanTsvField(row.label) || "row", ...row.values.map((value) => String(value / inputUnit))].join("\t"))
  ].join("\n") + "\n";
  return { table, columns: usableColumns, rows: preparedRows, warnings, sndText, scaleColumns };
}

function parseStdoutRows(stdout, fallbackRows) {
  const lines = String(stdout ?? "").trim().split(/\r?\n/).filter(Boolean);
  return lines.map((line, index) => {
    const [label = fallbackRows[index]?.label ?? `Row ${index + 1}`, x = "", y = ""] = line.split("\t");
    return {
      label,
      x: Number.parseFloat(x),
      y: Number.parseFloat(y)
    };
  });
}

function latestResultMessage(messages) {
  return [...messages].reverse().find((message) => message && Number.isFinite(message.iter) && message.data?.length);
}

export async function runTsneEmbedding(input, options = {}, context = {}) {
  requireBioWasmRuntime("t-SNE Plot bhtsne embedding");
  const prepared = prepareTsneInput(input, options);
  const warnings = [...prepared.warnings];
  if (!prepared.sndText) {
    return {
      ...prepared,
      embeddingRows: [],
      report: makeTsneReport({ ...prepared, embeddingRows: [], warnings }),
      svg: renderScatterSvg([], { title: options.title || "t-SNE plot" }),
      runOptions: {}
    };
  }

  const seed = normalizeSeed(options.seed, warnings);
  const maxIterations = clampInteger(options.maxIterations, MAX_ITER_DEFAULT, MAX_ITER_MIN, MAX_ITER_MAX);
  const perplexity = normalizePerplexity(options.perplexity, prepared.rows.length, warnings);
  const theta = clampNumber(options.theta, 0.5, 0, 1);
  const reportEvery = Math.min(50, Math.max(1, maxIterations));
  const messages = [];
  const cli = await createBioWasmCli({
    tool: "bhtsne",
    program: "bhtsne",
    version: BIOWASM_BHTSNE_VERSION,
    assetPath: "../vendor/biowasm/bhtsne/2016.08.22",
    callback: (value) => {
      messages.push(value);
      if (Number.isFinite(value?.iter)) {
        context.reportProgress?.({
          phase: "fitting-tsne",
          progress: Math.min(0.95, 0.2 + (value.iter / Math.max(1, maxIterations)) * 0.75),
          message: `t-SNE iteration ${value.iter}`
        });
      }
    }
  });

  context.throwIfCancelled?.();
  const [inputPath] = await cli.mount([{
    name: "input.snd",
    data: new Blob([prepared.sndText], { type: "text/tab-separated-values;charset=utf-8" })
  }]);
  const exec = await cli.exec("bhtsne", [
    "-d", "2",
    "-e", String(theta),
    "-p", String(perplexity),
    "-s", String(seed),
    "-n", String(maxIterations),
    "-r", String(reportEvery),
    inputPath
  ]);
  context.throwIfCancelled?.();

  const latest = latestResultMessage(messages);
  const stdoutRows = parseStdoutRows(exec.stdout, prepared.rows);
  const embeddingRows = prepared.rows.map((row, index) => {
    const callbackX = latest?.data?.[index * 2];
    const callbackY = latest?.data?.[index * 2 + 1];
    const stdout = stdoutRows[index];
    return {
      label: row.label,
      group: row.group,
      tsne_1: Number.isFinite(callbackX) ? callbackX : stdout?.x,
      tsne_2: Number.isFinite(callbackY) ? callbackY : stdout?.y,
      iteration: latest?.iter ?? "",
      kl_divergence: Number.isFinite(latest?.error) ? latest.error : ""
    };
  }).filter((row) => Number.isFinite(row.tsne_1) && Number.isFinite(row.tsne_2));

  if (embeddingRows.length !== prepared.rows.length) {
    warnings.push("BioWasm bhtsne returned fewer embedded rows than expected.");
  }
  if (exec.stderr && /Perplexity too large|No data available|Usage:/i.test(exec.stderr)) {
    warnings.push(cleanTsvField(exec.stderr));
  }

  const pointLimit = clampInteger(options.maxPointsDrawn, 5000, 100, 20000);
  const plottedRows = stratifiedRowsForSvg(embeddingRows, pointLimit, warnings, "t-SNE", (row) => row.group);
  const svgRows = plottedRows.map((row) => ({
    label: row.label,
    group: row.group,
    x: Number(row.tsne_1),
    y: Number(row.tsne_2)
  }));

  const runOptions = { seed, maxIterations, perplexity, theta, version: BIOWASM_BHTSNE_VERSION };
  const report = makeTsneReport({
    ...prepared,
    warnings,
    embeddingRows,
    runOptions
  });
  const svg = renderScatterSvg(svgRows, {
    title: options.title || "t-SNE plot",
    xLabel: makePlotAxisLabel("t-SNE 1", options.xAxisLabel, options.xAxisUnit),
    yLabel: makePlotAxisLabel("t-SNE 2", options.yAxisLabel, options.yAxisUnit),
    showLegend: prepared.rows.some((row) => row.group !== "Data"),
    totalPointCount: embeddingRows.length,
    sampleMethod: "group-stratified",
    ...axisRenderOptions(options, warnings)
  });
  return { ...prepared, warnings, embeddingRows, report, svg, runOptions, stderr: exec.stderr };
}

export function tsneEmbeddingToTsv(rows) {
  return exportDelimitedTable(tsneEmbeddingColumns.map(column => ({ ...column, label: column.id })), rows, "\t");
}

export function makeTsneReport(result) {
  const runOptions = result.runOptions ?? {};
  return [
    "t-SNE plot",
    `Rows used: ${result.embeddingRows?.length ?? 0}`,
    `Variables used: ${result.columns?.map((column) => column.label).join(", ") || "none"}`,
    `Column scaling: ${result.scaleColumns === false ? "centered only" : "centered and scaled to sample standard deviation"}`,
    `Perplexity: ${runOptions.perplexity ?? "n/a"}`,
    `Approximation theta: ${runOptions.theta ?? "n/a"}`,
    `Iterations: ${runOptions.maxIterations ?? "n/a"}`,
    `Random seed: ${runOptions.seed ?? "n/a"}`,
    `Engine: bhtsne ${runOptions.version ?? BIOWASM_BHTSNE_VERSION} via vendored BioWasm/Aioli`,
    "Method note: rows are embedded with Barnes-Hut t-SNE after complete-row filtering and optional column scaling.",
    "",
    "References:",
    "",
    "t-SNE: van der Maaten and Hinton 2008.",
    "Barnes-Hut t-SNE: van der Maaten 2014.",
    "BioWasm/Aioli browser runtime."
  ].join("\n").trimEnd() + "\n";
}
