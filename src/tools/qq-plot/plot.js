import { parseDelimitedTable, findColumnByLabel } from "../../core/table.js";
import { binaryScale, isNumericStatisticsColumn, sumAndMean } from "../../core/statistics-utils.js";
import { inverseNormalCdf, axisRenderOptions, plotNumericExtent } from "../../core/plot-tools.js";
import { makePlotAxisLabel } from "../../core/publication-plot-style.js";
import { escapeXml } from "../../core/plot-renderer.js";
import { renderQqPlotSvg } from "./render.js";
import { QQ_LIMITS } from "./limits.js";
async function makeQqPlot(input, options, context = {}, explicit = {}) {
  if (typeof input !== "string") throw Error("Q-Q Plot requires a CSV or TSV table. Open a table file or provide a text/table workflow input.");
  if (input.length > QQ_LIMITS.sourceCharacters) throw Error(`Q-Q Plot accepts at most ${QQ_LIMITS.sourceCharacters.toLocaleString("en-US")} source characters. Split the table.`);
  const table = parseDelimitedTable(input, { delimiter: options.delimiter, hasHeader: options.hasHeader !== false, rowLimits: { maxRows: QQ_LIMITS.rows + 1, maxColumns: QQ_LIMITS.columns, maxCells: QQ_LIMITS.cells, maxWarnings: 100 } });
  if (table.rows.length > QQ_LIMITS.rows) throw Error(`Q-Q Plot accepts at most ${QQ_LIMITS.rows.toLocaleString("en-US")} data rows. Split the table.`);
  function select(id) {
    const requested = String(options[id] ?? "").trim(), col = findColumnByLabel(table.columns, requested);
    if (requested && explicit[id] && !col) throw Error(`${id === "valueColumn" ? "Value" : "Label"} column "${requested}" was not found. Choose an available column or leave it blank for automatic selection.`);
    return col;
  }
  const numeric = c => c.type === "number" || isNumericStatisticsColumn(table.rows, c.id);
  const valueColumn = select("valueColumn") ?? table.columns.find(numeric);
  const labelColumn = select("labelColumn") ?? table.columns.find(c => c !== valueColumn && !numeric(c));
  const warnings = [...table.warnings], values = [];
  let skipped = 0;
  for (let i = 0; i < table.rows.length; i++) {
    const row = table.rows[i], text = String(row[valueColumn?.id] ?? "").trim();
    const value = text && /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text) ? Number(text) : NaN;
    if (Number.isFinite(value)) values.push({ value, label: labelColumn ? String(row[labelColumn.id]) : `Row ${i + 1}`, index: i });
    else skipped++;
    if (i % 256 === 255) {
      context.throwIfCancelled?.();
      await context.yieldIfNeeded?.();
      context.throwIfCancelled?.();
    }
  }
  if (skipped) warnings.push(`Skipped ${skipped} row(s) without finite decimal numeric values for the selected Q-Q plot column.`);
  if (!values.length) warnings.push("No numeric values were available for the selected Q-Q plot column.");
  else if (values.length < 3) warnings.push("Fewer than 3 numeric values were available; the Q-Q plot is only a rough visual check.");
  values.sort((a, b) => a.value - b.value || a.label.localeCompare(b.label) || a.index - b.index);
  const rows = [];
  for (let i = 0; i < values.length; i++) {
    const probability = (i + 0.5) / values.length;
    rows.push({ rank: i + 1, label: values[i].label, probability, theoretical_quantile: inverseNormalCdf(probability), sample_quantile: values[i].value });
    if (i % 256 === 255) {
      context.throwIfCancelled?.();
      await context.yieldIfNeeded?.();
      context.throwIfCancelled?.();
    }
  }
  let svg, axisLimits;
  if (options.outputFormat === "svg") {
    if (!rows.length) svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 120" role="img" aria-label="Q-Q plot"><rect width="900" height="120" fill="white"/><text x="24" y="40" fill="black">${escapeXml(warnings.at(-1))}</text></svg>`;
    else {
      const samples = values.map(row => row.value);
      const unit = binaryScale(samples);
      const origin = samples[0] / unit;
      const deltas = samples.map(value => value / unit - origin);
      const center = sumAndMean(deltas).mean;
      const sdScaled = samples.length > 1
        ? Math.sqrt(deltas.reduce((sum, d) => sum + (d - center) ** 2, 0) / (samples.length - 1)) : 0;
      const reference = {
        mean: sumAndMean(samples).mean, sd: sdScaled * unit,
        unit, origin, center, sdScaled,
        xDomain: plotNumericExtent(rows.map(row => row.theoretical_quantile)),
        yExtent: [samples[0], samples.at(-1)]
      };
      const count = Math.min(rows.length, options.maxPointsDrawn);
      const drawn = count === rows.length ? rows : Array.from({ length: count }, (_, i) => rows[Math.round(i * (rows.length - 1) / (count - 1))]);
      if (drawn.length < rows.length) warnings.push(`Q-Q plot displays ${drawn.length} quantile-spaced points from ${rows.length} usable values. The quantile table includes every value.`);
      svg = renderQqPlotSvg(drawn, { reference, onDomains: domains => { axisLimits = domains; }, title: options.title || "Normal Q-Q plot", xLabel: makePlotAxisLabel("Theoretical normal quantile", options.xAxisLabel, options.xAxisUnit), yLabel: makePlotAxisLabel(valueColumn.label, options.yAxisLabel, options.yAxisUnit), valueLabel: valueColumn.label, totalPointCount: rows.length, sampleMethod: "quantile-spaced", ...axisRenderOptions(options, warnings) });
    }
  }
  const columnName = col => col ? (findColumnByLabel(table.columns, col.label) === col ? col.label : col.id) : "";
  return { table, rows, warnings, svg, axisLimits, valueColumn: columnName(valueColumn), labelColumn: columnName(labelColumn) };
}
export {
  makeQqPlot
};
