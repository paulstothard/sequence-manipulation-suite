import { plotCategoryMarker } from "./plot-category-style.js";
import { isolateSvgStyles } from "./svg-style-scope.js";
import "../vendor/d3/d3.min.js";
import { escapeXml } from "./plot-renderer.js";
import { applyAxisLimits } from "./plot-tools.js";
import { annotatePointCrowding, pointCrowdingFact } from "./point-plot-inspection.js";
import { binaryScale, isNumericStatisticsColumn, parseStatisticsNumber } from "./statistics-utils.js";
import { escapeDelimitedValue, findColumnByLabel, parseDelimitedTable } from "./table.js";
import { twoTailedPValue } from "./hypothesis-tests.js";
import {
  makePlotAxisLabel,
  makePublicationPlotStyle,
  publicationPlotCss,
  publicationSvgAttributes,
  SMS3_PLOT_THEME
} from "./publication-plot-style.js";

export const simpleLinearRegressionLegendLimit = 16;

export const simpleLinearRegressionDefaults = Object.freeze({
  delimiter: "auto", hasHeader: true, xColumn: "dose_uM", yColumn: "response",
  labelColumn: "sample_id", groupColumn: "condition", title: "Dose response linear regression",
  outputFormat: "plot-svg"
});

export function normalizeSimpleLinearRegressionOptions(options = {}) {
  const normalized = { ...simpleLinearRegressionDefaults };
  for (const [key, value] of Object.entries(options)) {
    if (value !== null && value !== undefined) normalized[key] = value;
  }
  if (!["result-tsv", "fit-tsv", "plot-svg", "report"].includes(normalized.outputFormat)) {
    normalized.outputFormat = simpleLinearRegressionDefaults.outputFormat;
  }
  return normalized;
}

export const simpleLinearRegressionColumns = [
  { id: "model", label: "Model", type: "string" },
  { id: "x_column", label: "X column", type: "string" },
  { id: "y_column", label: "Y column", type: "string" },
  { id: "n", label: "n", type: "number" },
  { id: "intercept", label: "Intercept", type: "number" },
  { id: "slope", label: "Slope", type: "number" },
  { id: "r", label: "Pearson r", type: "number" },
  { id: "r_squared", label: "R squared", type: "number" },
  { id: "residual_standard_error", label: "Residual standard error", type: "number" },
  { id: "df", label: "df", type: "number" },
  { id: "slope_t", label: "Slope t", type: "number" },
  { id: "slope_p_value", label: "Slope p value", type: "number" },
  { id: "interpretation", label: "Interpretation", type: "string" },
  { id: "suitability_notes", label: "Suitability notes", type: "string" }
];

export const simpleLinearRegressionFitColumns = [
  { id: "label", label: "Label", type: "string" },
  { id: "group", label: "Group", type: "string" },
  { id: "x", label: "X", type: "number" },
  { id: "y", label: "Y", type: "number" },
  { id: "fitted", label: "Fitted", type: "number" },
  { id: "residual", label: "Residual", type: "number" }
];

function getD3() {
  return globalThis.d3 ?? null;
}

function numericValue(value) {
  return Number.isFinite(value) ? value : "";
}

function mean(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function extent(values) {
  const finite = values.filter((value) => Number.isFinite(value));
  if (finite.length === 0) return [0, 1];
  const d3Extent = getD3()?.extent?.(finite);
  let min = Number.isFinite(d3Extent?.[0]) ? d3Extent[0] : Math.min(...finite);
  let max = Number.isFinite(d3Extent?.[1]) ? d3Extent[1] : Math.max(...finite);
  if (min === max) {
    min -= 0.5;
    max += 0.5;
  }
  const pad = (max - min) * 0.05;
  return [min - pad, max + pad];
}

function scale(value, domainMin, domainMax, rangeMin, rangeMax) {
  const d3 = getD3();
  if (d3?.scaleLinear) {
    return d3.scaleLinear().domain([domainMin, domainMax]).range([rangeMin, rangeMax])(value);
  }
  return rangeMin + ((value - domainMin) / (domainMax - domainMin)) * (rangeMax - rangeMin);
}

function niceNumber(value) {
  if (!Number.isFinite(value)) return "";
  const abs = Math.abs(value);
  if (abs >= 1000 || (abs > 0 && abs < 0.01)) return value.toExponential(2);
  return Number(value.toFixed(3)).toString();
}

function makeAxisTicks(min, max, count = 5) {
  const d3 = getD3();
  if (d3?.scaleLinear) {
    const ticks = d3.scaleLinear().domain([min, max]).nice(count).ticks(count);
    if (ticks.length > 0) {
      return ticks;
    }
  }
  return Array.from({ length: count }, (_, index) => min + ((max - min) * index) / (count - 1));
}

function makeTickFormatter(min, max, count = 5) {
  const d3 = getD3();
  return d3?.scaleLinear
    ? d3.scaleLinear().domain([min, max]).tickFormat(count, "~g")
    : (value) => String(value);
}

function rowsToTsv(columns, rows) {
  return [
    columns.map((column) => escapeDelimitedValue(column.id, "\t")).join("\t"),
    ...rows.map((row) => columns.map((column) => escapeDelimitedValue(row[column.id], "\t")).join("\t"))
  ].join("\n");
}

export function simpleLinearRegressionRowsToTsv(rows) {
  return rowsToTsv(simpleLinearRegressionColumns, rows);
}

export function simpleLinearRegressionFitRowsToTsv(rows) {
  return rowsToTsv(simpleLinearRegressionFitColumns, rows);
}

function renderRegressionSvg(result, options = {}) {
  return options.outputFormat === "plot-svg" ? isolateSvgStyles(renderRegressionSvgUnscoped(result, options)) : "";
}

function renderRegressionSvgUnscoped(result, options = {}) {
  const rows = result.fitRows ?? [];
  if (rows.length === 0) {
    const emptyStyle = makePublicationPlotStyle(900, 360);
    return [
      `<svg xmlns="http://www.w3.org/2000/svg" ${publicationSvgAttributes(emptyStyle)} viewBox="0 0 900 360" role="img" aria-label="Simple linear regression" data-plot-foundation="d3-regression-svg" data-plot-renderer="sms3-d3" data-sms3-publication-theme="default" data-grid-lines="hidden">`,
      `<style>${publicationPlotCss(emptyStyle)}</style>`,
      `<rect width="900" height="360" fill="${SMS3_PLOT_THEME.surface}"/>`,
      '<text class="title" x="34" y="42">Simple linear regression</text>',
      '<text class="note" x="34" y="88">No regression model was fitted. See warnings for details.</text>',
      "</svg>"
    ].join("");
  }
  const width = 920;
  const height = 560;
  const style = makePublicationPlotStyle(width, height);
  const showLegend = result.groupColumn !== null;
  const margin = { top: 70, right: showLegend ? 150 : 36, bottom: 74, left: 86 };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const [xMin, xMax] = applyAxisLimits(extent(rows.map((row) => row.x)), { ...options, warnings: result.warnings }, "x");
  const predicted = [xMin, xMax].map(result.predict);
  const [yMin, yMax] = applyAxisLimits(extent([...rows.map((row) => row.y), ...predicted]), { ...options, warnings: result.warnings }, "y");
  const xTicks = makeAxisTicks(xMin, xMax).filter((tick) => tick >= xMin && tick <= xMax);
  const yTicks = makeAxisTicks(yMin, yMax).filter((tick) => tick >= yMin && tick <= yMax);
  const xTickFormat = makeTickFormatter(xMin, xMax);
  const yTickFormat = makeTickFormatter(yMin, yMax);
  const groups = [...new Set(rows.map((row) => row.group || "Data"))];
  if (showLegend && groups.length > simpleLinearRegressionLegendLimit) {
    result.warnings?.push(`The legend shows the first ${simpleLinearRegressionLegendLimit} of ${groups.length} groups; ${groups.length - simpleLinearRegressionLegendLimit} additional group(s) are omitted from the legend.`);
  }
  const line = {
    x1: scale(xMin, xMin, xMax, 0, plotWidth),
    y1: scale(predicted[0], yMin, yMax, plotHeight, 0),
    x2: scale(xMax, xMin, xMax, 0, plotWidth),
    y2: scale(predicted[1], yMin, yMax, plotHeight, 0)
  };
  const visibleRows = rows.filter((row) => row.x >= xMin && row.x <= xMax && row.y >= yMin && row.y <= yMax);
  const hiddenPointCount = rows.length - visibleRows.length;
  const pointRows = annotatePointCrowding(visibleRows.map((row) => ({
    ...row,
    plotX: scale(row.x, xMin, xMax, 0, plotWidth),
    plotY: scale(row.y, yMin, yMax, plotHeight, 0)
  })), { getX: (row) => row.plotX, getY: (row) => row.plotY });
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" ${publicationSvgAttributes(style)} viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(options.title || "Simple linear regression")}" data-plot-foundation="d3-regression-svg" data-plot-renderer="sms3-d3" data-sms3-publication-theme="default" data-grid-lines="hidden" data-regression-x-min="${xMin}" data-regression-x-max="${xMax}" data-regression-y-min="${yMin}" data-regression-y-max="${yMax}" data-regression-hidden-count="${hiddenPointCount}">`,
    "<style>",
    publicationPlotCss(style),
    "</style>",
    `<rect width="${width}" height="${height}" fill="${SMS3_PLOT_THEME.surface}"/>`,
    `<text class="title" x="34" y="34">${escapeXml(options.title || "Simple linear regression")}</text>`,
    ...(hiddenPointCount > 0 ? [`<text class="note" x="34" y="55">${hiddenPointCount} observations outside the display range; complete values remain in the fitted table.</text>`] : []),
    `<defs><clipPath id="regression-data-clip"><rect x="0" y="0" width="${plotWidth}" height="${plotHeight}"/></clipPath></defs>`,
    `<g transform="translate(${margin.left} ${margin.top})">`,
    ...xTicks.map((tick) => {
      const x = scale(tick, xMin, xMax, 0, plotWidth);
      return `<line class="axis-tick" x1="${x}" x2="${x}" y1="${plotHeight}" y2="${plotHeight + style.tickLength}"/><text class="tick" x="${x}" y="${plotHeight + style.tickLength + style.bodyFontSize + 4}" text-anchor="middle">${escapeXml(xTickFormat(tick))}</text>`;
    }),
    ...yTicks.map((tick) => {
      const y = scale(tick, yMin, yMax, plotHeight, 0);
      return `<line class="axis-tick" x1="${-style.tickLength}" x2="0" y1="${y}" y2="${y}"/><text class="tick" x="${-style.tickLength - 6}" y="${y + style.bodyFontSize * 0.34}" text-anchor="end">${escapeXml(yTickFormat(tick))}</text>`;
    }),
    `<line class="axis" x1="0" x2="${plotWidth}" y1="${plotHeight}" y2="${plotHeight}"/>`,
    `<line class="axis" x1="0" x2="0" y1="0" y2="${plotHeight}"/>`,
    `<g clip-path="url(#regression-data-clip)">`,
    `<line data-regression-line="true" x1="${line.x1.toFixed(2)}" y1="${line.y1.toFixed(2)}" x2="${line.x2.toFixed(2)}" y2="${line.y2.toFixed(2)}" stroke="${SMS3_PLOT_THEME.outline}" stroke-width="${style.dataStrokeWidth}"/>`,
    ...pointRows.map((row) => {
      const details = [`${row.label}: x=${row.x}, y=${row.y}`, `fitted=${row.fitted}`, `residual=${row.residual}`, `group=${row.group}`];
      const crowdingFact = pointCrowdingFact(row);
      if (crowdingFact) details.push(crowdingFact);
      return plotCategoryMarker(groups.indexOf(row.group || "Data"), { x: row.plotX, y: row.plotY, radius: 4.6, attributes: 'data-sms3-nearest-point="true" fill-opacity="0.8"', title: details.join("; ") });
    }),
    "</g>",
    "</g>",
    `<text class="label" x="${width / 2}" y="${height - 18}" text-anchor="middle">${escapeXml(makePlotAxisLabel(result.xColumn?.label ?? "X"))}</text>`,
    `<text class="label" transform="translate(18 ${height / 2}) rotate(-90)" text-anchor="middle">${escapeXml(makePlotAxisLabel(result.yColumn?.label ?? "Y"))}</text>`,
    `<text class="legend" x="34" y="${height - 44}">y = ${escapeXml(niceNumber(result.intercept))} + ${escapeXml(niceNumber(result.slope))}x; R^2 = ${escapeXml(niceNumber(result.rSquared))}</text>`
  ];
  if (showLegend) {
    parts.push(...groups.slice(0, simpleLinearRegressionLegendLimit).map((group, index) => {
      const y = 76 + index * 20;
      const maxCharacters = Math.max(4, Math.floor(100 / style.bodyFontSize));
      const characters = Array.from(group);
      const label = characters.length > maxCharacters ? characters.slice(0, maxCharacters - 1).join("") + "…" : group;
      return `${plotCategoryMarker(index, { x: width - 123, y: y - 5, radius: 5, title: group })}<text class="legend" x="${width - 112}" y="${y}">${escapeXml(label)}<title>${escapeXml(group)}</title></text>`;
    }));
  }
  parts.push("</svg>");
  return parts.join("");
}

export function calculateSimpleLinearRegression(input, options = {}) {
  const requestedX = String(options.xColumn ?? "").trim();
  const requestedY = String(options.yColumn ?? "").trim();
  const requestedLabel = options.labelColumn;
  const requestedGroup = options.groupColumn;
  options = normalizeSimpleLinearRegressionOptions(options);
  const table = parseDelimitedTable(input, {
    delimiter: options.delimiter ?? "auto",
    hasHeader: options.hasHeader !== false
  });
  const warnings = [...table.warnings];
  const numericColumns = table.columns.filter((column) => isNumericStatisticsColumn(table.rows, column.id));
  const xColumn = requestedX ? findColumnByLabel(table.columns, requestedX) :
    findColumnByLabel(table.columns, simpleLinearRegressionDefaults.xColumn) ?? numericColumns[0];
  const yColumn = requestedY ? findColumnByLabel(table.columns, requestedY) :
    findColumnByLabel(table.columns, simpleLinearRegressionDefaults.yColumn) ?? numericColumns.find((column) => column.id !== xColumn?.id);
  const labelColumn = findColumnByLabel(table.columns, options.labelColumn) ?? (requestedLabel === undefined ? table.columns[0] : null);
  const groupColumn = findColumnByLabel(table.columns, options.groupColumn) ?? null;
  if (requestedLabel && !labelColumn) warnings.push(`Point label column "${requestedLabel}" was not found. Points are labeled by source row.`);
  if (requestedGroup && !groupColumn) warnings.push(`Color-by column "${requestedGroup}" was not found. Points are shown as one group.`);
  if (!xColumn || !yColumn) {
    warnings.push((requestedX && !xColumn) || (requestedY && !yColumn)
      ? "A selected regression column was not found. Check the predictor and response column names."
      : "Two numeric columns are required for simple linear regression.");
    return { table, rows: [], fitRows: [], warnings, report: makeSimpleLinearRegressionReport({ rows: [], fitRows: [], warnings }), svg: renderRegressionSvg({ fitRows: [] }, options) };
  }

  let skipped = 0;
  const fitRows = [];
  for (let index = 0; index < table.rows.length; index += 1) {
    const row = table.rows[index];
    const x = parseStatisticsNumber(row[xColumn.id]);
    const y = parseStatisticsNumber(row[yColumn.id]);
    if (x === null || y === null) {
      skipped += 1;
      continue;
    }
    fitRows.push({
      label: String(row[labelColumn?.id] ?? `Row ${index + 1}`),
      group: groupColumn ? String(row[groupColumn.id] ?? "") : "Data",
      x,
      y,
      fitted: "",
      residual: ""
    });
  }
  if (skipped > 0) {
    warnings.push(`Skipped ${skipped} row(s) without numeric values for both selected regression columns.`);
  }
  if (fitRows.length < 3) {
    warnings.push("At least three complete x/y pairs are required to calculate slope p values and residual standard error.");
    return { table, xColumn, yColumn, groupColumn, rows: [], fitRows, warnings, report: makeSimpleLinearRegressionReport({ rows: [], fitRows, warnings }), svg: renderRegressionSvg({ fitRows: [], xColumn, yColumn, groupColumn }, options) };
  }

  const xValues = fitRows.map((row) => row.x);
  const yValues = fitRows.map((row) => row.y);
  // Remove the origin before averaging. Fit in binary-scaled coordinates so
  // squaring a representable measurement cannot erase the variation in its units.
  const centered = values => {
    const unit = binaryScale(values), origin = values[0] / unit;
    const offsets = values.map(value => value / unit - origin);
    const offset = mean(offsets);
    return { unit, origin, offset, deviations: offsets.map(value => value - offset) };
  };
  const x = centered(xValues), y = centered(yValues);
  const xMean = (x.origin + x.offset) * x.unit, yMean = (y.origin + y.offset) * y.unit;
  const sxx = x.deviations.reduce((sum, v) => sum + v*v, 0);
  const syy = y.deviations.reduce((sum, v) => sum + v*v, 0);
  const sxy = x.deviations.reduce((sum, v, i) => sum + v*y.deviations[i], 0);
  if (sxx === 0) {
    warnings.push("The selected x column has zero variance; a regression slope cannot be calculated.");
    return { table, xColumn, yColumn, groupColumn, rows: [], fitRows, warnings, report: makeSimpleLinearRegressionReport({ rows: [], fitRows, warnings }), svg: renderRegressionSvg({ fitRows: [], xColumn, yColumn, groupColumn }, options) };
  }
  const scaledSlope = sxy / sxx;
  const unitRatio = y.unit / x.unit;
  const slope = Number.isFinite(unitRatio) && unitRatio > 0
    ? scaledSlope * unitRatio : scaledSlope * y.unit / x.unit;
  const predict = value => (y.origin + (y.offset + scaledSlope * ((value / x.unit - x.origin) - x.offset))) * y.unit;
  const intercept = predict(0);
  let sse = 0;
  for (const [i, row] of fitRows.entries()) {
    const residual = y.deviations[i] - scaledSlope * x.deviations[i];
    row.fitted = numericValue(predict(row.x));
    row.residual = numericValue(residual * y.unit);
    sse += residual ** 2;
  }
  const df = fitRows.length - 2;
  const scaledError = Math.sqrt(sse / df);
  const residualStandardError = scaledError * y.unit;
  const slopeSe = scaledError / Math.sqrt(sxx);
  const slopeT = slopeSe > 0 ? scaledSlope / slopeSe : scaledSlope !== 0 ? Math.sign(scaledSlope) * Infinity : NaN;
  const slopePValue = Number.isNaN(slopeT) ? Number.NaN : Number.isFinite(slopeT) ? twoTailedPValue(slopeT, df) : 0;
  if (!Number.isFinite(slope) || (scaledSlope !== 0 && slope === 0)) warnings.push("The slope is outside the numeric range in the selected units.");
  if (slopePValue === 0) warnings.push(slopeSe === 0 ? "Perfect fit: zero residual variance gives an infinite slope t limit." : "The positive slope tail is below the representable range.");
  if (Number.isNaN(slopeT)) warnings.push("Slope inference is undefined: both the slope and its standard error are zero (constant response).");
  const r = syy > 0 ? sxy / Math.sqrt(sxx * syy) : Number.NaN;
  const rSquared = syy > 0 ? 1 - sse / syy : Number.NaN;
  const suitabilityNotes = [
    fitRows.length < 8 ? "Small sample size; inspect residuals and outliers before relying on the p value." : "",
    "The fitted line assumes independent observations, an approximately linear relationship, and roughly constant residual variance."
  ].filter(Boolean).join(" ");
  if (fitRows.length < 8) warnings.push("Small regression sample size; inspect residuals and outliers.");
  const interpretation = Number.isNaN(slopePValue)
    ? "Slope significance is unavailable for a constant response with zero residual variance."
    : slopePValue < 0.05
    ? "The slope p value is below 0.05 for the selected x and y columns."
    : "The slope p value is not below 0.05 for the selected x and y columns.";
  const row = {
    model: "Simple linear regression",
    x_column: xColumn.label,
    y_column: yColumn.label,
    n: fitRows.length,
    intercept: numericValue(intercept),
    slope: scaledSlope !== 0 && slope === 0 ? "" : numericValue(slope),
    r: numericValue(r),
    r_squared: numericValue(rSquared),
    residual_standard_error: numericValue(residualStandardError),
    df,
    slope_t: numericValue(slopeT),
    slope_p_value: numericValue(slopePValue),
    interpretation,
    suitability_notes: suitabilityNotes
  };
  const result = {
    table,
    xColumn,
    yColumn,
    groupColumn,
    rows: [row],
    fitRows,
    warnings,
    intercept,
    slope,
    xMean,
    yMean,
    r,
    rSquared,
    report: "",
    svg: ""
  };
  result.report = makeSimpleLinearRegressionReport(result);
  result.svg = renderRegressionSvg({ ...result, predict }, options);
  return result;
}

export function makeSimpleLinearRegressionReport(result) {
  const row = result.rows?.[0];
  if (!row) {
    return [
      "Simple linear regression",
      "No model was fitted.",
      ...(result.warnings ?? [])
    ].join("\n").trimEnd() + "\n";
  }
  return [
    "Simple linear regression",
    `Model: ${row.y_column} = ${row.intercept} + ${row.slope} * ${row.x_column}`,
    `Rows used: ${row.n}`,
    `R squared: ${row.r_squared}`,
    `Slope t(${row.df}) = ${row.slope_t === "" ? "n/a" : row.slope_t}, two-sided p = ${row.slope_p_value === "" ? "n/a" : row.slope_p_value}`,
    ...(result.warnings ?? []),
    row.interpretation,
    `Suitability notes: ${row.suitability_notes}`,
    "Method note: coefficients are ordinary least squares; the p value tests whether the slope differs from zero under standard simple-regression assumptions."
  ].join("\n") + "\n";
}
