import { isolateSvgStyles } from "./svg-style-scope.js";
import "../vendor/d3/d3.min.js";
import { fRightTailPValue, twoTailedPValue } from "./hypothesis-tests.js";
import { escapeXml } from "./plot-renderer.js";
import {
  annotatePointCrowding,
  pointCrowdingFact,
  pointSamplingFact,
  sampleStratifiedPoints
} from "./point-plot-inspection.js";
import {
  makePublicationPlotStyle,
  publicationPlotCss,
  publicationSvgAttributes,
  SMS3_PLOT_THEME
} from "./publication-plot-style.js";
import { isNumericStatisticsColumn, parseStatisticsNumber } from "./statistics-utils.js";
import { distinctColumnLabels, escapeDelimitedValue, findColumnByLabel, parseColumnList, parseDelimitedTable } from "./table.js";

export const multipleLinearRegressionModelColumns = [
  { id: "model", label: "Model", type: "string" },
  { id: "response_column", label: "Response column", type: "string" },
  { id: "predictor_columns", label: "Predictor columns", type: "string" },
  { id: "n", label: "n", type: "number" },
  { id: "predictor_count", label: "Predictors", type: "number" },
  { id: "df_model", label: "df model", type: "number" },
  { id: "df_residual", label: "df residual", type: "number" },
  { id: "r_squared", label: "R squared", type: "number" },
  { id: "adjusted_r_squared", label: "Adjusted R squared", type: "number" },
  { id: "residual_standard_error", label: "Residual standard error", type: "number" },
  { id: "f_statistic", label: "F statistic", type: "number" },
  { id: "f_p_value", label: "F p value", type: "number" },
  { id: "interpretation", label: "Interpretation", type: "string" },
  { id: "suitability_notes", label: "Suitability notes", type: "string" }
];

export const multipleLinearRegressionCoefficientColumns = [
  { id: "term", label: "Term", type: "string" },
  { id: "estimate", label: "Estimate", type: "number" },
  { id: "standard_error", label: "Standard error", type: "number" },
  { id: "t_statistic", label: "t statistic", type: "number" },
  { id: "p_value", label: "p value", type: "number" },
  { id: "df", label: "df", type: "number" },
  { id: "interpretation", label: "Interpretation", type: "string" }
];

export const multipleLinearRegressionFitColumns = [
  { id: "row_index", label: "Source row", type: "number" },
  { id: "label", label: "Label", type: "string" },
  { id: "observed", label: "Observed", type: "number" },
  { id: "fitted", label: "Fitted", type: "number" },
  { id: "residual", label: "Residual", type: "number" }
];

function getD3() {
  return globalThis.d3 ?? null;
}

function round(value, digits = 6) {
  if (!Number.isFinite(value)) return "";
  return value !== 0 && Math.abs(value) < 10 ** -digits
    ? Number(value.toPrecision(digits)) : Number(value.toFixed(digits));
}

function finiteOrMissing(value) {
  return Number.isFinite(value) ? value : "";
}

function reportNumber(value, digits = 6) {
  return Number.isFinite(value) ? String(round(value, digits)) : "n/a";
}

function mean(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function rowsToTsv(columns, rows) {
  return [
    columns.map((column) => escapeDelimitedValue(column.id, "\t")).join("\t"),
    ...rows.map((row) => columns.map((column) => escapeDelimitedValue(row[column.id], "\t")).join("\t"))
  ].join("\n");
}

export function multipleLinearRegressionModelRowsToTsv(rows) {
  return rowsToTsv(multipleLinearRegressionModelColumns, rows);
}

export function multipleLinearRegressionCoefficientRowsToTsv(rows) {
  return rowsToTsv(multipleLinearRegressionCoefficientColumns, rows);
}

export function multipleLinearRegressionFitRowsToTsv(rows) {
  return rowsToTsv(multipleLinearRegressionFitColumns, rows);
}

function dot(left, right) {
  return left.reduce((sum, value, i) => sum + value * right[i], 0);
}

function solveUnitUpper(matrix, rhs) {
  const result = rhs.slice();
  for (let i = result.length - 1; i >= 0; i--) {
    for (let j = i + 1; j < result.length; j++) result[i] -= matrix[i][j] * result[j];
  }
  return result;
}

function unitExponent(values) {
  const maximum = values.reduce((largest, value) => Math.max(largest, Math.abs(value)), 0);
  return maximum ? Math.min(1023, Math.floor(Math.log2(maximum))) : 0;
}

function restoreUnits(value, exponent) {
  // Keep each factor representable, even for opposite extreme units.
  while (exponent < -1022 || exponent > 1023) {
    const part = Math.max(-1022, Math.min(1023, exponent));
    value *= 2 ** part;
    exponent -= part;
  }
  return value * 2 ** exponent;
}

function fitOls(design, response) {
  // Center and scale predictors before solving: a change of units or origin
  // must not change rank. Transform coefficients and covariance back afterward.
  const width = design[0].length;
  const centers = [0, ...Array.from({length: width - 1}, (_, j) => mean(design.map(row => row[j + 1])))];
  const scales = centers.map((center, j) => j === 0 ? 1 : design.reduce((max, row) => Math.max(max, Math.abs(row[j] - center)), 0));
  if (scales.some(scale => !(scale > 0) || !Number.isFinite(scale))) return null;
  const normalized = design.map(row => row.map((value, j) => (value - centers[j]) / scales[j]));
  const responseCenter = mean(response);
  const fit = fitNormalizedOls(normalized, response.map(value => value - responseCenter));
  if (!fit) return null;
  const transform = Array.from({length: width}, (_, i) => Array.from({length: width}, (_, j) =>
    i === 0 ? (j === 0 ? 1 : -centers[j] / scales[j]) : (i === j ? 1 / scales[j] : 0)));
  const coefficients = transform.map(row => row.reduce((sum, value, j) => sum + value * fit.coefficients[j], 0));
  coefficients[0] += responseCenter;
  const errorFactors = transform.map(row => Math.hypot(...fit.errorBasis.map(column => dot(row, column))));
  const fitted = fit.fitted.map(value => responseCenter + value);
  return { coefficients, errorFactors, fitted };
}

function fitNormalizedOls(design, response) {
  // Reorthogonalized QR with unnormalized basis vectors. Forming X'X would
  // square the condition number and can reject distinct predictors as singular.
  const width = design[0].length;
  const basis = [];
  const normSquared = [];
  const upper = Array.from({length: width}, () => Array(width).fill(0));
  const rankTolerance = Number.EPSILON * Math.max(design.length, width);
  for (let j = 0; j < width; j++) {
    const column = design.map(row => row[j]);
    const originalNorm = Math.sqrt(dot(column, column));
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < j; i++) {
        const projection = dot(basis[i], column) / normSquared[i];
        upper[i][j] += projection;
        for (let k = 0; k < column.length; k++) column[k] -= projection * basis[i][k];
      }
    }
    const squared = dot(column, column);
    if (Math.sqrt(squared) <= rankTolerance * originalNorm) return null;
    basis.push(column);
    normSquared.push(squared);
  }
  const projections = basis.map((column, j) => dot(column, response) / normSquared[j]);
  const coefficients = solveUnitUpper(upper, projections);
  const fitted = response.map((_, i) => basis.reduce((sum, column, j) => sum + column[i] * projections[j], 0));
  const errorBasis = normSquared.map((squared, j) => {
    const rhs = Array(width).fill(0);
    rhs[j] = 1 / Math.sqrt(squared);
    return solveUnitUpper(upper, rhs);
  });
  return { coefficients, fitted, errorBasis };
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

function makeTicks(min, max, count = 5) {
  const d3 = getD3();
  if (d3?.scaleLinear) {
    const ticks = d3.scaleLinear().domain([min, max]).nice(count).ticks(count);
    if (ticks.length > 0) {
      return ticks;
    }
  }
  return Array.from({ length: count }, (_, index) => min + ((max - min) * index) / (count - 1));
}

export function renderMultipleRegressionResidualSvg(...args) {
  return isolateSvgStyles(renderMultipleRegressionResidualSvgUnscoped(...args));
}

function renderMultipleRegressionResidualSvgUnscoped(result, options = {}) {
  const rows = result.fitRows ?? [];
  const width = 900;
  const height = 480;
  const margin = { top: 70, right: 34, bottom: 68, left: 84 };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const title = options.title || "Multiple linear regression residuals";
  if (rows.length === 0) {
    const emptyStyle = makePublicationPlotStyle(width, 300);
    return [
      `<svg xmlns="http://www.w3.org/2000/svg" ${publicationSvgAttributes(emptyStyle)} viewBox="0 0 ${width} 300" role="img" aria-label="${escapeXml(title)}" data-plot-foundation="d3-residual-plot-svg" data-plot-renderer="sms3-d3" data-sms3-publication-theme="default" data-grid-lines="hidden">`,
      `<style>${publicationPlotCss(emptyStyle)}</style>`,
      `<rect width="900" height="300" fill="${SMS3_PLOT_THEME.surface}"/>`,
      `<text class="title" x="34" y="42">${escapeXml(title)}</text>`,
      '<text class="note" x="34" y="86">No fitted residuals were available.</text>',
      "</svg>"
    ].join("");
  }
  const style = makePublicationPlotStyle(width, height);
  const [xMin, xMax] = extent(rows.map((row) => row.fitted));
  const [rawYMin, rawYMax] = extent(rows.map((row) => row.residual));
  const residualMagnitude = Math.max(Math.abs(rawYMin), Math.abs(rawYMax));
  const yMaxAbs = residualMagnitude > 0 ? residualMagnitude : 1;
  const yMin = -yMaxAbs * 1.08;
  const yMax = yMaxAbs * 1.08;
  const xTicks = makeTicks(xMin, xMax).filter((tick) => tick >= xMin && tick <= xMax);
  const yTicks = makeTicks(yMin, yMax).filter((tick) => tick >= yMin && tick <= yMax);
  const zeroY = scale(0, yMin, yMax, plotHeight, 0);
  const maxPoints = Number.isFinite(Number(options.maxPlotPoints)) ? Math.max(0, Number(options.maxPlotPoints)) : 500;
  const drawnRows = sampleStratifiedPoints(rows, maxPoints);
  const omitted = rows.length - drawnRows.length;
  const pointRows = annotatePointCrowding(drawnRows.map((row) => ({
    ...row,
    plotX: scale(row.fitted, xMin, xMax, 0, plotWidth),
    plotY: scale(row.residual, yMin, yMax, plotHeight, 0)
  })), { getX: (row) => row.plotX, getY: (row) => row.plotY });
  const sampleFact = pointSamplingFact({ displayed: pointRows.length, total: rows.length });
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" ${publicationSvgAttributes(style)} viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(title)}" data-plot-foundation="d3-residual-plot-svg" data-plot-renderer="sms3-d3" data-sms3-publication-theme="default" data-grid-lines="hidden">`,
    "<style>",
    publicationPlotCss(style),
    `.zero{stroke:${SMS3_PLOT_THEME.reference};stroke-width:${style.axisStrokeWidth};stroke-dasharray:5 4}`,
    "</style>",
    `<rect width="${width}" height="${height}" fill="${SMS3_PLOT_THEME.surface}"/>`,
    `<text class="title" x="34" y="34">${escapeXml(title)}</text>`,
    `<text class="note" x="34" y="56">Residuals versus fitted values; ${escapeXml(String(rows.length))} complete row(s) fitted${omitted > 0 ? `, ${omitted} point(s) omitted from SVG` : ""}.</text>`,
    `<g transform="translate(${margin.left} ${margin.top})">`,
    ...xTicks.map((tick) => {
      const x = scale(tick, xMin, xMax, 0, plotWidth);
      return `<line class="axis-tick" x1="${x}" x2="${x}" y1="${plotHeight}" y2="${plotHeight + style.tickLength}"/><text class="tick" x="${x}" y="${plotHeight + style.tickLength + style.bodyFontSize + 4}" text-anchor="middle">${escapeXml(niceNumber(tick))}</text>`;
    }),
    ...yTicks.map((tick) => {
      const y = scale(tick, yMin, yMax, plotHeight, 0);
      return `<line class="axis-tick" x1="${-style.tickLength}" x2="0" y1="${y}" y2="${y}"/><text class="tick" x="${-style.tickLength - 6}" y="${y + style.bodyFontSize * 0.34}" text-anchor="end">${escapeXml(niceNumber(tick))}</text>`;
    }),
    `<line class="zero" x1="0" x2="${plotWidth}" y1="${zeroY}" y2="${zeroY}"/>`,
    `<line class="axis" x1="0" x2="${plotWidth}" y1="${plotHeight}" y2="${plotHeight}"/>`,
    `<line class="axis" x1="0" x2="0" y1="0" y2="${plotHeight}"/>`,
    ...pointRows.map((row) => {
      const details = [`${row.label}: observed=${row.observed}, fitted=${row.fitted}, residual=${row.residual}`];
      const crowdingFact = pointCrowdingFact(row);
      if (crowdingFact) details.push(crowdingFact);
      if (sampleFact) details.push(sampleFact);
      return `<circle data-sms3-nearest-point="true" cx="${row.plotX.toFixed(2)}" cy="${row.plotY.toFixed(2)}" r="4" fill="${SMS3_PLOT_THEME.categorical[0]}" fill-opacity="0.72"><title>${escapeXml(details.join("; "))}</title></circle>`;
    }),
    "</g>",
    `<text class="label" x="${width / 2}" y="${height - 18}" text-anchor="middle">Fitted value</text>`,
    `<text class="label" transform="translate(18 ${height / 2}) rotate(-90)" text-anchor="middle">Residual</text>`,
    "</svg>"
  ].join("");
}

export const regressionDefaultRoles = {
  responseColumn: "yield_ng",
  predictorColumns: "input_ng,fragment_kb,gc_percent",
  labelColumn: "sample_id"
};

function selectedColumn(columns, name, role) {
  if (!String(name ?? "").trim()) return null;
  const column = findColumnByLabel(columns, name);
  if (!column) throw new Error(`${role} column "${name}" was not found. Choose an available column or leave the field blank for automatic selection.`);
  return column;
}

export function calculateMultipleLinearRegression(input, options = {}) {
  const table = parseDelimitedTable(input, {
    delimiter: options.delimiter ?? "auto",
    hasHeader: options.hasHeader !== false
  });
  const warnings = [...table.warnings];
  const numericColumns = table.columns.filter(column => isNumericStatisticsColumn(table.rows, column.id));
  const preferred = (key) => options[key] == null ? findColumnByLabel(table.columns, regressionDefaultRoles[key]) : null;
  const responseColumn = selectedColumn(table.columns, options.responseColumn, "Response")
    ?? preferred("responseColumn") ?? findColumnByLabel(table.columns, "response") ?? numericColumns.at(-1);
  const labelColumn = selectedColumn(table.columns, options.labelColumn, "Label") ?? preferred("labelColumn") ?? table.columns[0];
  const presetPredictors = parseColumnList(regressionDefaultRoles.predictorColumns);
  const usePreset = options.predictorColumns == null && presetPredictors.every(name => findColumnByLabel(table.columns, name));
  const requestedPredictors = usePreset ? presetPredictors : parseColumnList(options.predictorColumns);
  const rawPredictorColumns = requestedPredictors.length
    ? requestedPredictors.map(name => selectedColumn(table.columns, name, "Predictor"))
    : numericColumns.filter(column => column.id !== responseColumn?.id).slice(0, 6);
  const uniquePredictors = [];
  const seenPredictorIds = new Set();
  for (const column of rawPredictorColumns) {
    if (column.id === responseColumn?.id) {
      warnings.push(`Ignored predictor "${column.label}" because it is also the response column.`);
      continue;
    }
    if (seenPredictorIds.has(column.id)) {
      warnings.push(`Ignored duplicate predictor column "${column.label}".`);
      continue;
    }
    seenPredictorIds.add(column.id);
    uniquePredictors.push(column);
  }
  const predictorColumns = distinctColumnLabels(uniquePredictors);
  if (!responseColumn || predictorColumns.length === 0) {
    warnings.push("A numeric response column and at least one numeric predictor column are required.");
    return { table, rows: [], coefficientRows: [], fitRows: [], warnings, report: makeMultipleLinearRegressionReport({ rows: [], coefficientRows: [], fitRows: [], warnings }), svg: options.outputFormat === "residual-plot-svg" ? renderMultipleRegressionResidualSvg({ fitRows: [] }, options) : "" };
  }
  if (predictorColumns.length > 12) {
    warnings.push("At most 12 predictor columns are supported in the browser tool.");
    return { table, rows: [], coefficientRows: [], fitRows: [], warnings, report: makeMultipleLinearRegressionReport({ rows: [], coefficientRows: [], fitRows: [], warnings }), svg: options.outputFormat === "residual-plot-svg" ? renderMultipleRegressionResidualSvg({ fitRows: [] }, options) : "" };
  }

  const design = [];
  const response = [];
  const labels = [];
  const sourceRowIndexes = [];
  let skipped = 0;
  for (let index = 0; index < table.rows.length; index += 1) {
    const row = table.rows[index];
    const y = parseStatisticsNumber(row[responseColumn.id]);
    const predictors = predictorColumns.map((column) => parseStatisticsNumber(row[column.id]));
    if (y === null || predictors.some((value) => value === null)) {
      skipped += 1;
      continue;
    }
    design.push([1, ...predictors]);
    response.push(y);
    labels.push(String(row[labelColumn?.id] ?? `Row ${index + 1}`));
    sourceRowIndexes.push(index + 1);
  }
  if (skipped > 0) {
    warnings.push(`Skipped ${skipped} row(s) without complete numeric values for the selected response and predictors.`);
  }
  const parameterCount = predictorColumns.length + 1;
  const dfResidual = response.length - parameterCount;
  if (dfResidual <= 0) {
    warnings.push(`At least ${parameterCount + 1} complete rows are required for ${predictorColumns.length} predictor(s).`);
    return { table, rows: [], coefficientRows: [], fitRows: [], warnings, report: makeMultipleLinearRegressionReport({ rows: [], coefficientRows: [], fitRows: [], warnings }), svg: options.outputFormat === "residual-plot-svg" ? renderMultipleRegressionResidualSvg({ fitRows: [] }, options) : "" };
  }

  // Fit and form sums of squares in scaled units. Physical units are restored
  // only for dimensional results; t, F and R² are invariant to these scales.
  const xExponents = design[0].map((_, j) => unitExponent(design.map(row => row[j])));
  const xUnits = xExponents.map(exponent => 2 ** exponent);
  const yExponent = unitExponent(response);
  const yUnit = 2 ** yExponent;
  const scaledResponse = response.map(value => value / yUnit);
  const fit = fitOls(design.map(row => row.map((value, j) => value / xUnits[j])), scaledResponse);
  if (!fit) {
    warnings.push("The selected predictor columns are collinear or otherwise singular; remove redundant predictors and try again.");
    return { table, rows: [], coefficientRows: [], fitRows: [], warnings, report: makeMultipleLinearRegressionReport({ rows: [], coefficientRows: [], fitRows: [], warnings }), svg: options.outputFormat === "residual-plot-svg" ? renderMultipleRegressionResidualSvg({ fitRows: [] }, options) : "" };
  }

  const fittedExact = fit.fitted;
  const residualExact = scaledResponse.map((value, index) => value - fittedExact[index]);
  const yMean = mean(scaledResponse);
  const sse = residualExact.reduce((sum, value) => sum + value ** 2, 0);
  const tss = scaledResponse.reduce((sum, value) => sum + (value - yMean) ** 2, 0);
  const mse = sse / dfResidual;
  const residualStandardError = Math.sqrt(mse);
  const rSquared = tss > 0 ? 1 - sse / tss : Number.NaN;
  const adjustedRSquared = Number.isFinite(rSquared)
    ? 1 - (1 - rSquared) * ((response.length - 1) / dfResidual)
    : Number.NaN;
  const dfModel = predictorColumns.length;
  const ssr = fittedExact.reduce((sum, value) => sum + (value - yMean) ** 2, 0);
  const fStatistic = dfModel > 0 && mse > 0 ? (ssr / dfModel) / mse : Number.NaN;
  const fPValue = Number.isFinite(fStatistic) ? Math.min(1, Math.max(0, fRightTailPValue(fStatistic, dfModel, dfResidual))) : "";
  const coefficientRows = fit.coefficients.map((estimate, index) => {
    const se = residualStandardError * fit.errorFactors[index];
    const tStatistic = se > 0 ? estimate / se : Number.NaN;
    const pValue = Number.isFinite(tStatistic) ? twoTailedPValue(tStatistic, dfResidual) : "";
    const significant = typeof pValue === "number" && Number.isFinite(pValue) && pValue < 0.05;
    return {
      term: index === 0 ? "Intercept" : predictorColumns[index - 1].label,
      estimate: finiteOrMissing(restoreUnits(estimate, yExponent - xExponents[index])),
      standard_error: finiteOrMissing(restoreUnits(se, yExponent - xExponents[index])),
      t_statistic: finiteOrMissing(tStatistic),
      p_value: finiteOrMissing(pValue),
      df: dfResidual,
      interpretation: !Number.isFinite(pValue) ? "Term p value could not be calculated." : significant ? "Term p value is below 0.05." : "Term p value is not below 0.05."
    };
  });
  const fitRows = response.map((observed, index) => ({
    row_index: sourceRowIndexes[index],
    label: labels[index],
    observed: finiteOrMissing(observed),
    fitted: finiteOrMissing(fittedExact[index] * yUnit),
    residual: finiteOrMissing(residualExact[index] * yUnit)
  }));
  if (coefficientRows.some(row => row.estimate === "" || row.standard_error === "") ||
      fitRows.some(row => row.fitted === "" || row.residual === "") || !Number.isFinite(residualStandardError * yUnit)) {
    warnings.push("Some regression results exceed the numeric range in the selected units.");
  }
  const suitabilityNotes = [
    response.length < 12 ? "Small sample size for a multi-predictor model; inspect residuals and overfitting risk." : "",
    predictorColumns.length > 6 ? "Many predictors can make interpretation unstable without enough rows." : "",
    "OLS assumes independent observations, approximately linear additive predictor effects, and roughly constant residual variance."
  ].filter(Boolean).join(" ");
  if (response.length < 12) warnings.push("Small sample size for a multi-predictor model; inspect residuals and overfitting risk.");
  const modelSignificant = typeof fPValue === "number" && Number.isFinite(fPValue) && fPValue < 0.05;
  const interpretation = !Number.isFinite(fPValue)
    ? "The overall model F-test p value could not be calculated."
    : modelSignificant
    ? "The overall model F-test p value is below 0.05."
    : "The overall model F-test p value is not below 0.05.";
  const rows = [{
    model: "Multiple linear regression",
    response_column: responseColumn.label,
    predictor_columns: predictorColumns.map((column) => column.label).join("; "),
    n: response.length,
    predictor_count: predictorColumns.length,
    df_model: dfModel,
    df_residual: dfResidual,
    r_squared: finiteOrMissing(rSquared),
    adjusted_r_squared: finiteOrMissing(adjustedRSquared),
    residual_standard_error: finiteOrMissing(residualStandardError * yUnit),
    f_statistic: finiteOrMissing(fStatistic),
    f_p_value: finiteOrMissing(fPValue),
    interpretation,
    suitability_notes: suitabilityNotes
  }];
  const result = {
    table,
    responseColumn,
    predictorColumns,
    rows,
    coefficientRows,
    fitRows,
    warnings
  };
  return {
    ...result,
    report: makeMultipleLinearRegressionReport(result),
    svg: options.outputFormat === "residual-plot-svg" ? renderMultipleRegressionResidualSvg({ ...result, fitRows }, options) : ""
  };
}

export function makeMultipleLinearRegressionReport(result) {
  const model = result.rows?.[0];
  if (!model) {
    return [
      "Multiple linear regression",
      "No model was fitted.",
      ...(result.warnings ?? []).map((warning) => `Warning: ${warning}`)
    ].join("\n").trimEnd() + "\n";
  }
  return [
    "Multiple linear regression",
    `Response column: ${model.response_column}`,
    `Predictor columns: ${model.predictor_columns}`,
    `Complete rows: ${model.n}`,
    `R squared: ${reportNumber(model.r_squared)}`,
    `Adjusted R squared: ${reportNumber(model.adjusted_r_squared)}`,
    `Residual standard error: ${reportNumber(model.residual_standard_error)} on ${model.df_residual} df`,
    `Overall F(${model.df_model}, ${model.df_residual}) = ${reportNumber(model.f_statistic)}, p = ${reportNumber(model.f_p_value, 8)}`,
    model.interpretation,
    `Suitability notes: ${model.suitability_notes}`,
    "Method note: ordinary least squares is fit with an intercept. Rows with missing or nonnumeric selected values are excluded before fitting."
  ].join("\n") + "\n";
}
