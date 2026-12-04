import { binaryScale, isNumericStatisticsColumn, sumAndMean } from "./statistics-utils.js";
import { plotCategoryStyle, plotCategoryMarker, plotCategoryPatternDefs } from "./plot-category-style.js";
import { formatPlotNumber, normalizePlotColorScale, plotColorDomain, plotLegendColor, plotValueColor } from "./plot-color-scale.js";
import { isolateSvgStyles } from "./svg-style-scope.js";
import "../vendor/d3/d3.min.js";
import {
  HEATMAP_LEGEND_BAR_WIDTH,
  HEATMAP_LEGEND_GUTTER,
  HEATMAP_LEGEND_LABEL_GAP,
  escapeXml,
  heatmapLegendLayout,
  makeHeatmapPlotSpec,
  renderHeatmapLegendRamp,
  renderHeatmapPlotSvg
} from "./plot-renderer.js";
import {
  annotatePointCrowding,
  pointCrowdingFact,
  pointSamplingFact,
  sampleScatterExtrema,
  sampleStratifiedPoints
} from "./point-plot-inspection.js";
import {
  limitedPlotLabel,
  makePlotAxisLabel,
  makePublicationPlotStyle,
  publicationPlotCss,
  publicationSvgAttributes,
  SMS3_PLOT_THEME
} from "./publication-plot-style.js";
import { findColumn, findColumnByLabel, parseDelimitedTable, reproducibleColumnName } from "./table.js";

export const scatterPlotColumns = [
  { id: "label", label: "Label", type: "string" },
  { id: "x", label: "X", type: "number" },
  { id: "y", label: "Y", type: "number" },
  { id: "group", label: "Group", type: "string" }
];

export const histogramColumns = [
  { id: "bin_start", label: "Bin start", type: "number" },
  { id: "bin_end", label: "Bin end", type: "number" },
  { id: "count", label: "Count", type: "number" }
];

export const linePlotColumns = [
  { id: "label", label: "Label", type: "string" },
  { id: "x", label: "X", type: "number" },
  { id: "y", label: "Y", type: "number" },
  { id: "series", label: "Series", type: "string" }
];

export const barPlotColumns = [
  { id: "category", label: "Category", type: "string" },
  { id: "value", label: "Value", type: "number" },
  { id: "group", label: "Group", type: "string" }
];

export const boxPlotColumns = [
  { id: "group", label: "Group", type: "string" },
  { id: "count", label: "Count", type: "number" },
  { id: "min", label: "Min", type: "number" },
  { id: "q1", label: "Q1", type: "number" },
  { id: "median", label: "Median", type: "number" },
  { id: "q3", label: "Q3", type: "number" },
  { id: "max", label: "Max", type: "number" },
  { id: "whisker_low", label: "Whisker low", type: "number" },
  { id: "whisker_high", label: "Whisker high", type: "number" },
  { id: "outlier_count", label: "Outliers", type: "number" }
];

export const violinSummaryColumns = [
  { id: "group", label: "Group", type: "string" },
  { id: "count", label: "Count", type: "number" },
  { id: "min", label: "Min", type: "number" },
  { id: "q1", label: "Q1", type: "number" },
  { id: "median", label: "Median", type: "number" },
  { id: "mean", label: "Mean", type: "number" },
  { id: "q3", label: "Q3", type: "number" },
  { id: "max", label: "Max", type: "number" },
  { id: "bandwidth", label: "KDE bandwidth", type: "number" }
];

export const violinDensityColumns = [
  { id: "group", label: "Group", type: "string" },
  { id: "value", label: "Value", type: "number" },
  { id: "density", label: "Density", type: "number" },
  { id: "scaled_width", label: "Scaled width", type: "number" }
];

export const heatmapColumns = [
  { id: "x", label: "X", type: "string" },
  { id: "y", label: "Y", type: "string" },
  { id: "value", label: "Value", type: "number" },
  { id: "count", label: "Merged cells", type: "number" }
];

export const volcanoPlotColumns = [
  { id: "label", label: "Label", type: "string" },
  { id: "log2_fold_change", label: "log2 fold change", type: "number" },
  { id: "p_value", label: "p value", type: "number" },
  { id: "neg_log10_p", label: "-log10 p", type: "number" },
  { id: "class", label: "Class", type: "string" }
];

export const manhattanPlotColumns = [
  { id: "marker", label: "Marker", type: "string" },
  { id: "chromosome", label: "Chromosome", type: "string" },
  { id: "position", label: "Position", type: "number" },
  { id: "p_value", label: "p value", type: "number" },
  { id: "neg_log10_p", label: "-log10 p", type: "number" },
  { id: "plot_position", label: "Plot position", type: "number" },
  { id: "chromosome_center", label: "Chromosome label center", type: "number" },
  { id: "top_marker", label: "Top marker", type: "string" }
];

export const qqPlotColumns = [
  { id: "rank", label: "Rank", type: "number" },
  { id: "label", label: "Label", type: "string" },
  { id: "probability", label: "Plotting probability", type: "number" },
  { id: "theoretical_quantile", label: "Theoretical normal quantile", type: "number" },
  { id: "sample_quantile", label: "Sample quantile", type: "number" }
];

const COLORS = SMS3_PLOT_THEME.categorical;
export const HEATMAP_VISUAL_CELL_LIMIT = 900;
const HEATMAP_CATEGORY_LIMIT = 80;
const MAX_DENSE_SVG_POINTS = 20000;
const DEFAULT_SCATTER_POINT_LIMIT = 5000;
const DEFAULT_LINE_POINT_LIMIT = 10000;
const DEFAULT_BOX_DOT_LIMIT = 1000;
const DEFAULT_VIOLIN_DOT_LIMIT = 1000;
const DEFAULT_VIOLIN_GRID_POINTS = 80;
const DEFAULT_BAR_LIMIT = 300;
const DEFAULT_VOLCANO_POINT_LIMIT = 10000;
const DEFAULT_MANHATTAN_POINT_LIMIT = MAX_DENSE_SVG_POINTS;
const DEFAULT_QQ_POINT_LIMIT = 10000;
const MANHATTAN_DEFAULT_COLORS = SMS3_PLOT_THEME.chromosome;

export const GENERAL_PLOT_FOUNDATION = {
  name: "D3",
  packageName: "d3",
  version: "7.9.0",
  license: "ISC",
  browserAsset: "src/vendor/d3/d3.min.js"
};

function getD3() {
  return globalThis.d3 ?? null;
}

function asNumber(value) {
  const text = String(value ?? "").trim();
  if (text === "") return null;
  const number = Number(text);
  return Number.isFinite(number) ? number : null;
}

function firstNumericColumns(columns, count) {
  return columns.filter((column) => column.type === "number").slice(0, count);
}

function firstStringColumns(columns, count) {
  return columns.filter((column) => column.type !== "number").slice(0, count);
}

function extent(values) {
  const finite = values.filter((value) => Number.isFinite(value));
  if (finite.length === 0) return [0, 1];
  const d3Extent = getD3()?.extent?.(finite);
  let min = Number.isFinite(d3Extent?.[0]) ? d3Extent[0] : Math.min(...finite);
  let max = Number.isFinite(d3Extent?.[1]) ? d3Extent[1] : Math.max(...finite);
  const pad = min === max
    ? Math.max(0.55, Math.abs(min) * 0.05)
    : max * 0.05 - min * 0.05;
  return [Math.max(-Number.MAX_VALUE, min - pad), Math.min(Number.MAX_VALUE, max + pad)];
}

function hasAxisLimitValue(value) {
  return String(value ?? "").trim() !== "";
}

function parseAxisLimit(value) {
  if (!hasAxisLimitValue(value)) return { provided: false, value: null };
  const number = Number(String(value).trim());
  return Number.isFinite(number)
    ? { provided: true, value: number }
    : { provided: true, value: null };
}

function applyAxisLimits(domain, options = {}, axis = "y") {
  const warnings = options.warnings;
  const axisLabel = axis.toUpperCase();
  const startAtZero = axis === "y" && options.yStartAtZero === true;
  const autoDomain = [
    startAtZero ? Math.min(0, domain[0]) : domain[0],
    startAtZero ? Math.max(0, domain[1]) : domain[1]
  ];
  const minOption = parseAxisLimit(options[`${axis}Min`]);
  const maxOption = parseAxisLimit(options[`${axis}Max`]);
  if (minOption.provided && minOption.value === null) {
    warnings?.push(`${axisLabel} minimum was ignored because it is not a finite number.`);
  }
  if (maxOption.provided && maxOption.value === null) {
    warnings?.push(`${axisLabel} maximum was ignored because it is not a finite number.`);
  }
  let min = minOption.value ?? autoDomain[0];
  let max = maxOption.value ?? autoDomain[1];
  if (min >= max) {
    if (minOption.value !== null && maxOption.value !== null) {
      warnings?.push(`${axisLabel} axis limits were ignored because the minimum is not less than the maximum.`);
      return autoDomain;
    }
    const span = Math.max(1, Math.abs(min || max || 1) * 0.05);
    if (minOption.value !== null) {
      max = min + span;
    } else {
      min = max - span;
    }
  }
  return [min, max];
}

export function axisRenderOptions(options = {}, warnings) {
  return {
    xMin: options.xMin,
    xMax: options.xMax,
    yMin: options.yMin,
    yMax: options.yMax,
    yStartAtZero: options.yStartAtZero === true,
    publicationWidthMm: options.publicationWidthMm,
    showGridLines: options.showGridLines === true,
    showTitle: options.showTitle !== false,
    warnings
  };
}

function scale(value, domainMin, domainMax, rangeMin, rangeMax) {
  if (!Number.isFinite(domainMax - domainMin) && Number.isFinite(domainMin) && Number.isFinite(domainMax)) {
    return scale(value / 2, domainMin / 2, domainMax / 2, rangeMin, rangeMax);
  }
  const d3 = getD3();
  if (d3?.scaleLinear) {
    return d3.scaleLinear().domain([domainMin, domainMax]).range([rangeMin, rangeMax])(value);
  }
  return rangeMin + ((value - domainMin) / (domainMax - domainMin)) * (rangeMax - rangeMin);
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function niceNumber(value) {
  if (!Number.isFinite(value)) return "";
  const abs = Math.abs(value);
  if (abs >= 1000 || (abs > 0 && abs < 0.01)) return value.toExponential(2);
  return Number(value.toFixed(3)).toString();
}

function makeAxisTicks(min, max, count = 5) {
  if (!Number.isFinite(max - min) && Number.isFinite(min) && Number.isFinite(max)) {
    return makeAxisTicks(min / 2, max / 2, count).map(tick => tick * 2);
  }
  const d3 = getD3();
  if (d3?.ticks) {
    const ticks = d3.ticks(min, max, count);
    if (ticks.length > 0) {
      return ticks;
    }
  }
  if (d3?.scaleLinear) {
    const ticks = d3.scaleLinear().domain([min, max]).ticks(count);
    if (ticks.length > 0) {
      return ticks;
    }
  }
  return Array.from({ length: count }, (_, index) => min + ((max - min) * index) / (count - 1));
}

function makeCountAxisTicks(max) {
  if (max <= 10) {
    return Array.from({ length: Math.floor(max) + 1 }, (_, index) => index);
  }
  return makeAxisTicks(0, max);
}

export const HISTOGRAM_BIN_LIMIT = 80;
function clampBinCount(value) {
  return Math.max(1, Math.min(HISTOGRAM_BIN_LIMIT, Math.round(value) || 1));
}

function autoHistogramBinCount(values, min, max) {
  const finite = values.filter(Number.isFinite).sort((left, right) => left - right);
  if (finite.length <= 1 || min === max) {
    return 1;
  }
  const d3 = getD3();
  const d3Freedman = d3?.thresholdFreedmanDiaconis?.(finite, min, max);
  if (Number.isFinite(d3Freedman) && d3Freedman > 0) {
    return clampBinCount(d3Freedman);
  }
  const q1 = quantile(finite, 0.25);
  const q3 = quantile(finite, 0.75);
  const iqr = q3 - q1;
  if (Number.isFinite(iqr) && iqr > 0) {
    const binWidth = (2 * iqr) / Math.cbrt(finite.length);
    if (Number.isFinite(binWidth) && binWidth > 0) {
      return clampBinCount(Math.ceil((max - min) / binWidth));
    }
  }
  const d3Sturges = d3?.thresholdSturges?.(finite);
  if (Number.isFinite(d3Sturges) && d3Sturges > 0) {
    return clampBinCount(d3Sturges);
  }
  return clampBinCount(Math.ceil(Math.log2(finite.length) + 1));
}

function histogramBinCount(values, min, max, options = {}) {
  const binCountText = String(options.binCount ?? "").trim().toLowerCase();
  const shouldAuto = options.binMode === "auto" || binCountText === "auto" || binCountText === "";
  if (shouldAuto) {
    return autoHistogramBinCount(values, min, max);
  }
  return clampBinCount(Number.parseInt(options.binCount, 10) || 12);
}

function round(value, digits = 6) {
  return Number.isFinite(value) ? Number(value.toFixed(digits)) : "";
}

function quantile(sortedValues, probability) {
  if (sortedValues.length === 0) return Number.NaN;
  if (sortedValues.length === 1) return sortedValues[0];
  const index = (sortedValues.length - 1) * probability;
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  if (lower === upper) return sortedValues[lower];
  const weight = index - lower;
  const step = sortedValues[upper] - sortedValues[lower];
  return Number.isFinite(step) ? sortedValues[lower] + step * weight
    : sortedValues[lower] * (1 - weight) + sortedValues[upper] * weight;
}

function sampleStandardDeviation(values) {
  if (values.length < 2) return 0;
  const valueMean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const variance = values.reduce((sum, value) => sum + (value - valueMean) ** 2, 0) / (values.length - 1);
  return Math.sqrt(variance);
}

function defaultBandwidth(sorted, domainMin, domainMax) {
  const unit = binaryScale(sorted);
  const values = sorted.map(value => value / unit);
  const sd = sampleStandardDeviation(values);
  const iqr = quantile(values, 0.75) - quantile(values, 0.25);
  const robustScale = iqr > 0 ? Math.min(sd, iqr / 1.34) : sd;
  if (robustScale > 0) return (0.9 * robustScale * values.length ** (-1 / 5)) * unit;
  const divisor = values.length === 1 ? 12 : 8;
  return (domainMax / divisor - domainMin / divisor) || 1;
}

function gaussianKernelDensity(values, grid, bandwidth) {
  if (!(bandwidth > 0) || !Number.isFinite(bandwidth)) throw new Error("Violin bandwidth cannot be represented. Rescale the measurements.");
  return grid.map(value => {
    const total = values.reduce((sum, observed) => {
      const delta = value - observed;
      const z = Number.isFinite(delta) ? delta / bandwidth : value / bandwidth - observed / bandwidth;
      return sum + Math.exp(-0.5 * z * z);
    }, 0);
    const density = (total / values.length / Math.sqrt(2 * Math.PI)) / bandwidth;
    if (!Number.isFinite(density)) throw new Error("Violin density exceeds the numerical range. Increase the bandwidth or rescale the measurements.");
    return { value, density };
  });
}

function orderValues(values, mode = "input") {
  const unique = [...new Set(values)];
  if (mode === "alphabetical") {
    return unique.sort((left, right) => String(left).localeCompare(String(right), undefined, { numeric: true }));
  }
  return unique;
}

function parsePositiveInteger(value, fallback, min, max) {
  const parsed = Number.parseInt(value, 10);
  const numeric = Number.isFinite(parsed) ? parsed : fallback;
  return Math.max(min, Math.min(max, numeric));
}

function limitedRowsForSvg(rows, limit, warnings, label) {
  if (rows.length <= limit) {
    return rows;
  }
  warnings.push(`${label} SVG draws the first ${limit.toLocaleString()} row(s); the table output contains all ${rows.length.toLocaleString()} parsed row(s).`);
  return rows.slice(0, limit);
}

export function stratifiedRowsForSvg(rows, limit, warnings, label, getGroup = (row) => row.group ?? "Data", preserveEndpoints = false) {
  if (rows.length <= limit) return rows;
  const sampled = sampleStratifiedPoints(rows, limit, { getGroup, preserveEndpoints });
  warnings.push(`${label} SVG draws a deterministic group-stratified sample of ${sampled.length.toLocaleString()} point(s); the table output contains all ${rows.length.toLocaleString()} parsed row(s).`);
  return sampled;
}

function evenlyLimitedRowsForSvg(rows, limit, warnings, label) {
  if (rows.length <= limit) {
    return rows;
  }
  warnings.push(`${label} SVG draws ${limit.toLocaleString()} evenly sampled point(s); the table output contains all ${rows.length.toLocaleString()} parsed row(s).`);
  if (limit <= 1) return rows.slice(0, 1);
  const sampled = [];
  for (let index = 0; index < limit; index += 1) {
    sampled.push(rows[Math.round((index * (rows.length - 1)) / (limit - 1))]);
  }
  return sampled;
}

function limitedManhattanRowsForSvg(rows, limit, warnings) {
  if (rows.length <= limit) {
    return rows;
  }
  warnings.push(`Manhattan plot SVG draws a deterministic chromosome-stratified sample of ${limit.toLocaleString()} point(s), plus top-marker labels when enabled; the point table contains all ${rows.length.toLocaleString()} parsed row(s).`);
  const sampled = sampleStratifiedPoints(rows, limit, { getGroup: (row) => row.chromosome });
  const selected = new Set(sampled);
  for (const row of rows) {
    if (row.top_marker === "yes") selected.add(row);
  }
  // Coincident points are still distinct supplied observations.
  return rows.filter(row => selected.has(row));
}

function chromosomeSortKey(value) {
  const chromosome = String(value ?? "").trim();
  const match = /^(?:chr)?(\d+|x|y|mt)$/iu.exec(chromosome);
  if (!match) {
    return [4, chromosome.toLowerCase()];
  }
  const identifier = match[1].toUpperCase();
  if (/^\d+$/u.test(identifier)) {
    return [0, Number(identifier)];
  }
  if (identifier === "X") return [1, 23];
  if (identifier === "Y") return [2, 24];
  return [3, 25];
}

function compareChromosomes(left, right) {
  const leftKey = chromosomeSortKey(left);
  const rightKey = chromosomeSortKey(right);
  if (leftKey[0] !== rightKey[0]) return leftKey[0] - rightKey[0];
  if (typeof leftKey[1] === "number" && typeof rightKey[1] === "number") {
    return leftKey[1] - rightKey[1];
  }
  return String(leftKey[1]).localeCompare(String(rightKey[1]), undefined, { numeric: true });
}

function parseTextList(value) {
  return String(value ?? "")
    .split(/[\n,;]+/u)
    .map((item) => item.trim())
    .filter(Boolean);
}

function parseColorList(value, fallback = MANHATTAN_DEFAULT_COLORS) {
  const colors = parseTextList(value)
    .filter((color) => /^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/iu.test(color) || /^[a-z]+$/iu.test(color));
  return colors.length > 0 ? colors : fallback;
}

function parseSignificanceLines(value, warnings = []) {
  const text = String(value ?? "").trim();
  if (!text) return [];
  return text.split(/[;\n]+/u).map((part) => part.trim()).filter(Boolean).map((part) => {
    const pieces = part.split(/[:,]/u).map((piece) => piece.trim()).filter(Boolean);
    const threshold = Number(pieces[0]);
    if (!Number.isFinite(threshold)) {
      warnings.push(`Ignored significance line "${part}" because the threshold is not numeric.`);
      return null;
    }
    return {
      threshold,
      color: pieces[1] || SMS3_PLOT_THEME.significance
    };
  }).filter(Boolean);
}

function parseManhattanThresholdOption(value, fallback, label, color, warnings = []) {
  const candidate = value === undefined || value === null || value === "" ? fallback : Number(value);
  if (!Number.isFinite(candidate)) {
    warnings.push(`Ignored ${label} threshold because it is not numeric.`);
    return null;
  }
  if (candidate <= 0) {
    return null;
  }
  return { threshold: candidate, color };
}

function manhattanSignificanceLines(options, warnings = []) {
  if (options.significanceLines !== undefined) {
    return parseSignificanceLines(options.significanceLines, warnings);
  }
  return [
    parseManhattanThresholdOption(options.suggestiveThreshold, 5, "suggestive", SMS3_PLOT_THEME.significance, warnings),
    parseManhattanThresholdOption(options.genomeWideThreshold, 7.3, "genome-wide", SMS3_PLOT_THEME.significanceSecondary, warnings)
  ].filter(Boolean);
}

export function inverseNormalCdf(probability) {
  const p = Number(probability);
  if (!(p > 0 && p < 1)) {
    return Number.NaN;
  }
  // Rational approximation by Peter J. Acklam, used here only to place
  // deterministic standard-normal reference quantiles for Q-Q plots.
  const a = [
    -3.969683028665376e+01,
    2.209460984245205e+02,
    -2.759285104469687e+02,
    1.383577518672690e+02,
    -3.066479806614716e+01,
    2.506628277459239e+00
  ];
  const b = [
    -5.447609879822406e+01,
    1.615858368580409e+02,
    -1.556989798598866e+02,
    6.680131188771972e+01,
    -1.328068155288572e+01
  ];
  const c = [
    -7.784894002430293e-03,
    -3.223964580411365e-01,
    -2.400758277161838e+00,
    -2.549732539343734e+00,
    4.374664141464968e+00,
    2.938163982698783e+00
  ];
  const d = [
    7.784695709041462e-03,
    3.224671290700398e-01,
    2.445134137142996e+00,
    3.754408661907416e+00
  ];
  const low = 0.02425;
  const high = 1 - low;
  if (p < low) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p > high) {
    const q = Math.sqrt(-2 * Math.log(1 - p));
    return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  const q = p - 0.5;
  const r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q /
    (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

export function makeScatterPlot(input, options = {}) {
  const renderFigure = options.outputFormat !== "point-tsv";
  const table = parseDelimitedTable(input, {
    delimiter: options.delimiter ?? "auto",
    hasHeader: options.hasHeader !== false
  });
  const numeric = table.columns.filter(column => column.type === "number" || isNumericStatisticsColumn(table.rows, column.id));
  const xColumn = findColumnByLabel(table.columns, options.xColumn) ?? numeric[0];
  const yColumn = findColumnByLabel(table.columns, options.yColumn) ?? numeric.find((column) => column.id !== xColumn?.id);
  const groupColumn = findColumnByLabel(table.columns, options.groupColumn);
  const labelColumn = findColumnByLabel(table.columns, options.labelColumn) ?? table.columns[0];
  const roles = Object.fromEntries(Object.entries({ xColumn, yColumn, groupColumn, labelColumn })
    .map(([id, column]) => [id, reproducibleColumnName(table.columns, column)]));
  const warnings = [...table.warnings];
  if (!xColumn || !yColumn) {
    warnings.push("Two numeric columns are required for a scatter plot.");
    return { table, roles, rows: [], warnings, svg: renderFigure ? renderEmptyPlot("Scatter plot", warnings) : undefined };
  }
  let skipped = 0;
  const rows = table.rows.map((row, index) => ({
    label: String(row[labelColumn?.id] ?? `Row ${index + 1}`),
    x: asNumber(row[xColumn.id]),
    y: asNumber(row[yColumn.id]),
    group: groupColumn ? String(row[groupColumn.id] ?? "") : "Data"
  })).filter((row) => {
    const keep = row.x !== null && row.y !== null;
    if (!keep) skipped += 1;
    return keep;
  });
  if (skipped > 0) {
    warnings.push(`Skipped ${skipped} row(s) without numeric values for both selected scatter axes.`);
  }
  if (rows.length === 0) {
    warnings.push("No rows had numeric values for both selected axes.");
  }
  const limit = parsePositiveInteger(options.maxPointsDrawn, DEFAULT_SCATTER_POINT_LIMIT, 100, MAX_DENSE_SVG_POINTS);
  const svgRows = renderFigure ? sampleScatterExtrema(rows, limit, ["x", "y"]) : [];
  if (renderFigure && rows.length > limit) {
    warnings.push(`Scatter plot SVG draws a deterministic group-stratified sample of ${limit.toLocaleString()} points including both axes' extrema. The point table contains all ${rows.length.toLocaleString()} parsed rows.`);
  }
  return {
    table,
    rows,
    roles,
    warnings,
    svg: renderFigure ? renderScatterSvg(svgRows, {
      title: options.title || "Scatter plot",
      xLabel: makePlotAxisLabel(xColumn.label, options.xAxisLabel, options.xAxisUnit),
      yLabel: makePlotAxisLabel(yColumn.label, options.yAxisLabel, options.yAxisUnit),
      showLegend: groupColumn !== null,
      totalPointCount: rows.length,
      sampleMethod: "group-stratified",
      ...axisRenderOptions(options, warnings)
    }) : undefined
  };
}

export function makeVolcanoPlot(input, options = {}) {
  const table = parseDelimitedTable(input, {
    delimiter: options.delimiter ?? "auto",
    hasHeader: options.hasHeader !== false
  });
  const numeric = table.columns.filter(c => c.type === "number" || isNumericStatisticsColumn(table.rows, c.id));
  const foldChangeColumn =
    findColumnByLabel(table.columns, options.foldChangeColumn) ??
    findColumnByLabel(table.columns, "log2_fold_change") ??
    findColumnByLabel(table.columns, "log2fc") ??
    numeric[0];
  const pValueColumn =
    findColumnByLabel(table.columns, options.pValueColumn) ??
    findColumnByLabel(table.columns, "adjusted_p_value") ??
    findColumnByLabel(table.columns, "padj") ??
    findColumnByLabel(table.columns, "p_value") ??
    numeric.find((column) => column.id !== foldChangeColumn?.id);
  const labelColumn =
    findColumnByLabel(table.columns, options.labelColumn) ??
    findColumnByLabel(table.columns, "gene_id") ??
    findColumnByLabel(table.columns, "gene") ??
    table.columns[0];
  const warnings = [...table.warnings];
  if (!foldChangeColumn || !pValueColumn) {
    warnings.push("A log2 fold-change column and a p-value column are required for a volcano plot.");
    return { table, rows: [], warnings, svg: renderEmptyPlot("Volcano plot", warnings) };
  }
  const foldChangeCutoff = Math.max(0, asNumber(options.foldChangeCutoff) ?? 1);
  const pValueCutoff = Math.min(1, Math.max(Number(options.pValueCutoff) || 0.05, Number.MIN_VALUE));
  let skipped = 0;
  const rows = table.rows.map((row, index) => {
    const log2FoldChange = asNumber(row[foldChangeColumn.id]);
    const pValue = asNumber(row[pValueColumn.id]);
    const label = String(row[labelColumn?.id] ?? `Row ${index + 1}`).trim() || `Row ${index + 1}`;
    if (log2FoldChange === null || pValue === null || pValue <= 0 || pValue > 1) {
      skipped += 1;
      return null;
    }
    const significant = pValue <= pValueCutoff && Math.abs(log2FoldChange) >= foldChangeCutoff;
    const direction = log2FoldChange > 0 ? "up" : log2FoldChange < 0 ? "down" : "not significant";
    return {
      label,
      log2_fold_change: log2FoldChange,
      p_value: pValue,
      neg_log10_p: -Math.log10(pValue),
      class: significant ? direction : "not significant"
    };
  }).filter(Boolean);
  if (skipped > 0) {
    warnings.push(`Skipped ${skipped} row(s) without valid numeric log2 fold change and p value in (0, 1].`);
  }
  if (rows.length === 0) {
    warnings.push("No rows had valid values for the selected volcano plot columns.");
  }
  const svgRows = stratifiedRowsForSvg(
    rows,
    parsePositiveInteger(options.maxPointsDrawn, DEFAULT_VOLCANO_POINT_LIMIT, 100, MAX_DENSE_SVG_POINTS),
    warnings,
    "Volcano plot",
    (row) => row.class
  );
  return {
    table,
    rows,
    warnings,
    roles: { foldChangeColumn: reproducibleColumnName(table.columns, foldChangeColumn), pValueColumn: reproducibleColumnName(table.columns, pValueColumn), labelColumn: reproducibleColumnName(table.columns, labelColumn) },
    svg: renderVolcanoSvg(svgRows, {
      domainRows: rows,
      title: options.title || "Volcano plot",
      xLabel: makePlotAxisLabel(foldChangeColumn.label, options.xAxisLabel, options.xAxisUnit),
      yLabel: makePlotAxisLabel(`−log10(${pValueColumn.label})`, options.yAxisLabel, options.yAxisUnit),
      foldChangeCutoff,
      pValueCutoff,
      totalPointCount: rows.length,
      sampleMethod: "significance-class-stratified",
      ...axisRenderOptions(options, warnings)
    })
  };
}

function parseManhattanPosition(value) {
  const text = String(value ?? "").trim();
  const number = Number(text);
  if (!Number.isSafeInteger(number) || number < 0) return null;
  const match = /^[+-]?(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(text);
  if (!match || !(match[1] || match[2])) return null;
  const fraction = match[2] ?? "";
  const decimalPlaces = fraction.length - Number(match[3] ?? 0);
  const digits = match[1] + fraction;
  return decimalPlaces > 0 && /[1-9]/.test(digits.slice(-decimalPlaces)) ? null : number;
}

export function makeManhattanPlot(input, options = {}) {
  const table = parseDelimitedTable(input, {
    delimiter: options.delimiter ?? "auto",
    hasHeader: options.hasHeader !== false
  });
  const chromosomeColumn =
    findColumnByLabel(table.columns, options.chromosomeColumn) ??
    findColumnByLabel(table.columns, "CHR") ??
    findColumnByLabel(table.columns, "chromosome") ??
    findColumnByLabel(table.columns, "chrom");
  const pValueColumn =
    findColumnByLabel(table.columns, options.pValueColumn) ??
    findColumnByLabel(table.columns, "P") ??
    findColumnByLabel(table.columns, "p_value") ??
    findColumnByLabel(table.columns, "pvalue");
  const markerColumn =
    findColumnByLabel(table.columns, options.markerColumn) ??
    findColumnByLabel(table.columns, "SNP") ??
    findColumnByLabel(table.columns, "marker") ??
    findColumnByLabel(table.columns, "id") ??
    table.columns[0];
  const requestedPosition = String(options.positionColumn ?? "BP").trim();
  const positionColumn = requestedPosition
    ? (findColumnByLabel(table.columns, requestedPosition) ?? (options.positionColumn === undefined ? (findColumnByLabel(table.columns, "position") ?? findColumnByLabel(table.columns, "pos")) : null))
    : null;
  const selected = { chromosomeColumn, pValueColumn, markerColumn, positionColumn };
  const warnings = [...table.warnings];
  if (!chromosomeColumn || !pValueColumn || !markerColumn) {
    warnings.push("Chromosome, p-value, and marker columns are required for a Manhattan plot.");
    return { table, selected, rows: [], warnings, svg: renderEmptyPlot("Manhattan plot", warnings) };
  }
  if (requestedPosition && !positionColumn) {
    warnings.push(`Position column "${requestedPosition}" was not found; sequential positions were assigned within each chromosome.`);
  }

  const chromosomeFilter = parseTextList(options.plotChromosomes);
  const chromosomeFilterSet = chromosomeFilter.length > 0 ? new Set(chromosomeFilter.map(String)) : null;
  let skipped = 0;
  const rawRows = table.rows.map((row, index) => {
    const chromosome = String(row[chromosomeColumn.id] ?? "").trim();
    const pValue = asNumber(row[pValueColumn.id]);
    const position = positionColumn ? parseManhattanPosition(row[positionColumn.id]) : null;
    const marker = String(row[markerColumn.id] ?? `Row ${index + 1}`).trim() || `Row ${index + 1}`;
    if (!chromosome || pValue === null || pValue <= 0 || pValue > 1) {
      skipped += 1;
      return null;
    }
    if (positionColumn && position === null) {
      skipped += 1;
      return null;
    }
    return {
      marker,
      chromosome,
      inputPosition: position,
      pValue,
      inputIndex: index
    };
  }).filter(Boolean).filter((row) => !chromosomeFilterSet || chromosomeFilterSet.has(row.chromosome));

  if (skipped > 0) {
    warnings.push(`Skipped ${skipped} row(s) without a chromosome, a p value in (0, 1], or a valid integer position from 0 to 9007199254740991 when a position column was used.`);
  }
  if (chromosomeFilterSet && rawRows.length === 0) {
    warnings.push("No rows remained after applying the chromosome filter.");
  }
  if (rawRows.length === 0) {
    warnings.push("No rows had valid values for the selected Manhattan plot columns.");
  }

  const chromosomeOrder = chromosomeFilter.length > 0
    ? chromosomeFilter
    : [...new Set(rawRows.map((row) => row.chromosome))].sort(compareChromosomes);
  const orderRank = new Map(chromosomeOrder.map((chromosome, index) => [chromosome, index]));
  const withinChromosomeCount = new Map();
  const rowsWithPositions = rawRows.map((row) => {
    const next = (withinChromosomeCount.get(row.chromosome) ?? 0) + 1;
    withinChromosomeCount.set(row.chromosome, next);
    return {
      ...row,
      position: positionColumn ? row.inputPosition : next
    };
  }).sort((left, right) =>
    (orderRank.get(left.chromosome) ?? Number.MAX_SAFE_INTEGER) - (orderRank.get(right.chromosome) ?? Number.MAX_SAFE_INTEGER) ||
    left.position - right.position ||
    left.inputIndex - right.inputIndex
  );

  const chromosomeLengths = new Map();
  for (const row of rowsWithPositions) {
    chromosomeLengths.set(row.chromosome, Math.max(chromosomeLengths.get(row.chromosome) ?? 1, row.position));
  }
  const chromosomeOffsets = new Map();
  let cumulativePosition = 0;
  for (const chromosome of chromosomeOrder) {
    const length = chromosomeLengths.get(chromosome);
    if (!length) continue;
    chromosomeOffsets.set(chromosome, cumulativePosition);
    cumulativePosition += length;
    if (!Number.isSafeInteger(cumulativePosition)) {
      throw new Error("Combined positions exceed the exact integer range. Filter the categories or use sequential positions.");
    }
  }

  const chromosomeStats = new Map();
  const rows = rowsWithPositions.map((row, index) => {
    const chromosomeLength = chromosomeLengths.get(row.chromosome) ?? 1;
    const chromosomeOffset = chromosomeOffsets.get(row.chromosome) ?? 0;
    const plotPosition = chromosomeOffset + row.position;
    const chromosomeCenter = chromosomeOffset + chromosomeLength / 2;
    const stats = chromosomeStats.get(row.chromosome) ?? {
      first: index,
      last: index,
      startPlot: chromosomeOffset,
      endPlot: chromosomeOffset + chromosomeLength,
      centerPlot: chromosomeCenter,
      maxRow: null
    };
    stats.last = index;
    const negLog = -Math.log10(Math.max(row.pValue, Number.MIN_VALUE));
    const tableRow = {
      marker: row.marker,
      chromosome: row.chromosome,
      position: row.position,
      p_value: row.pValue,
      neg_log10_p: row.pValue === 1 ? 0 : negLog,
      plot_position: round(plotPosition),
      chromosome_center: 0,
      top_marker: "no"
    };
    if (!stats.maxRow || tableRow.p_value < stats.maxRow.p_value) {
      stats.maxRow = tableRow;
    }
    chromosomeStats.set(row.chromosome, stats);
    return tableRow;
  });

  for (const stats of chromosomeStats.values()) {
    for (let index = stats.first; index <= stats.last; index += 1) {
      rows[index].chromosome_center = round(stats.centerPlot);
    }
    if (options.labelTopMarkers === true && stats.maxRow) {
      stats.maxRow.top_marker = "yes";
    }
  }

  const svgRows = limitedManhattanRowsForSvg(
    rows,
    parsePositiveInteger(options.maxPointsDrawn, DEFAULT_MANHATTAN_POINT_LIMIT, 1000, MAX_DENSE_SVG_POINTS),
    warnings
  );
  const significanceLines = manhattanSignificanceLines(options, warnings);
  return {
    table,
    selected,
    rows,
    warnings,
    svg: renderManhattanSvg(svgRows, {
      title: options.title || (chromosomeColumn.label === "CHR" && markerColumn.label === "SNP" && pValueColumn.label === "P"
        ? "Genome-wide marker associations" : "Manhattan Plot"),
      xLabel: makePlotAxisLabel(options.xLabel || "Chromosome", options.xAxisLabel, options.xAxisUnit),
      yLabel: makePlotAxisLabel(options.yLabel || "−log10(p-value)", options.yAxisLabel, options.yAxisUnit),
      width: parsePositiveInteger(options.plotWidth, 1100, 640, 2400),
      height: parsePositiveInteger(options.plotHeight, 620, 420, 1600),
      pointRadius: Math.max(1, Math.min(12, Number(options.pointSize) || 4)),
      colors: parseColorList(options.colors),
      chromosomeStats,
      chromosomeOrder,
      significanceLines,
      labelTopMarkers: options.labelTopMarkers === true,
      totalPointCount: rows.length,
      sampleMethod: "chromosome-stratified",
      ...axisRenderOptions(options, warnings)
    })
  };
}

export function makeQqPlot(input, options = {}) {
  const table = parseDelimitedTable(input, {
    delimiter: options.delimiter ?? "auto",
    hasHeader: options.hasHeader !== false
  });
  const numeric = firstNumericColumns(table.columns, 1);
  const valueColumn = findColumn(table.columns, options.valueColumn) ?? numeric[0];
  const labelColumn =
    findColumn(table.columns, options.labelColumn) ??
    findColumn(table.columns, "sample_id") ??
    findColumn(table.columns, "read_id") ??
    findColumn(table.columns, "id") ??
    table.columns[0];
  const warnings = [...table.warnings];
  if (!valueColumn) {
    warnings.push("A numeric value column is required for a Q-Q plot.");
    return { table, rows: [], warnings, svg: renderEmptyPlot("Q-Q plot", warnings) };
  }
  let skipped = 0;
  const values = table.rows.map((row, index) => {
    const value = asNumber(row[valueColumn.id]);
    if (value === null) {
      skipped += 1;
      return null;
    }
    const label = String(row[labelColumn?.id] ?? `Row ${index + 1}`).trim() || `Row ${index + 1}`;
    return { label, value };
  }).filter(Boolean)
    .sort((left, right) => left.value - right.value || String(left.label).localeCompare(String(right.label)));

  if (skipped > 0) {
    warnings.push(`Skipped ${skipped} row(s) without numeric values for the selected Q-Q plot column.`);
  }
  if (values.length === 0) {
    warnings.push("No numeric values were available for the selected Q-Q plot column.");
  } else if (values.length < 3) {
    warnings.push("Fewer than 3 numeric values were available; the Q-Q plot is only a rough visual check.");
  }

  const rows = values.map((row, index) => {
    const probability = (index + 0.5) / values.length;
    return {
      rank: index + 1,
      label: row.label,
      probability: round(probability, 8),
      theoretical_quantile: round(inverseNormalCdf(probability)),
      sample_quantile: round(row.value)
    };
  });
  const svgRows = evenlyLimitedRowsForSvg(
    rows,
    parsePositiveInteger(options.maxPointsDrawn, DEFAULT_QQ_POINT_LIMIT, 100, MAX_DENSE_SVG_POINTS),
    warnings,
    "Q-Q plot"
  );
  return {
    table,
    rows,
    warnings,
    svg: renderQqPlotSvg(svgRows, {
      title: options.title || "Normal Q-Q plot",
      xLabel: makePlotAxisLabel("Theoretical normal quantile", options.xAxisLabel, options.xAxisUnit),
      yLabel: makePlotAxisLabel(valueColumn.label, options.yAxisLabel, options.yAxisUnit),
      valueLabel: valueColumn.label,
      totalPointCount: rows.length,
      sampleMethod: "quantile-spaced",
      ...axisRenderOptions(options, warnings)
    })
  };
}

export function makeLinePlot(input, options = {}) {
  const table = parseDelimitedTable(input, {
    delimiter: options.delimiter ?? "auto",
    hasHeader: options.hasHeader !== false
  });
  const named = name => findColumnByLabel(table.columns, name);
  const numeric = table.columns.filter(column => column.type === "number" || isNumericStatisticsColumn(table.rows, column.id));
  const chosenY = named(options.yColumn);
  const xColumn = named(options.xColumn) ?? numeric.find(column => column !== chosenY);
  const yColumn = chosenY ?? numeric.find(column => column !== xColumn);
  const seriesColumn = options.seriesColumn === "" ? null :
    named(options.seriesColumn) ?? named("condition") ?? named("treatment") ?? named("group");
  const labelColumn = options.labelColumn === "" ? null : named(options.labelColumn) ?? table.columns[0];
  const selected = { xColumn, yColumn, seriesColumn, labelColumn };
  const warnings = [...table.warnings];
  if (!xColumn || !yColumn) {
    warnings.push("Two numeric columns are required for a line plot.");
    return { table, selected, rows: [], warnings, svg: renderEmptyPlot("Line plot", warnings) };
  }
  const ordered = table.rows.map((row, index) => ({
    label: String(row[labelColumn?.id] ?? `Row ${index + 1}`),
    x: asNumber(row[xColumn.id]),
    y: asNumber(row[yColumn.id]),
    series: seriesColumn ? String(row[seriesColumn.id] ?? "") : "Data"
  })).filter(row => row.x !== null)
    .sort((a, b) => a.series.localeCompare(b.series) || a.x - b.x);
  const rows = [];
  const segments = new Map();
  const segmentFor = new Map();
  for (const point of ordered) {
    const segment = segments.get(point.series) ?? 0;
    if (point.y === null) {
      segments.set(point.series, segment + 1);
    } else {
      rows.push(point);
      segmentFor.set(point, segment);
    }
  }
  const skipped = table.rows.length - rows.length;
  if (skipped > 0) {
    warnings.push(`Skipped ${skipped} row(s) without numeric values for both selected line-plot axes.`);
  }
  if (rows.length === 0) {
    warnings.push("No rows had numeric values for both selected axes.");
  }
  const svgRows = stratifiedRowsForSvg(
    rows,
    parsePositiveInteger(options.maxPointsDrawn, DEFAULT_LINE_POINT_LIMIT, 100, MAX_DENSE_SVG_POINTS),
    warnings,
    "Line plot",
    row => JSON.stringify([row.series, segmentFor.get(row)]), true
  );
  return {
    table,
    selected,
    rows,
    warnings,
    svg: renderLineSvg(svgRows.map(point => ({ ...point, segment: segmentFor.get(point) })), {
      title: options.title || (xColumn.label === "time_hr" && yColumn.label === "mean_tpm" ? "Expression time course" : "Line plot"),
      xLabel: makePlotAxisLabel(xColumn.label, options.xAxisLabel, options.xAxisUnit),
      yLabel: makePlotAxisLabel(yColumn.label, options.yAxisLabel, options.yAxisUnit),
      showLegend: Boolean(seriesColumn),
      xDomain: extent(rows.map(row => row.x)),
      yDomain: extent(rows.map(row => row.y)),
      totalPointCount: rows.length,
      sampleMethod: "series-stratified",
      ...axisRenderOptions(options, warnings)
    })
  };
}

export function makeBarPlot(input, options = {}) {
  const table = parseDelimitedTable(input, {
    delimiter: options.delimiter ?? "auto",
    hasHeader: options.hasHeader !== false
  });
  const stringColumns = firstStringColumns(table.columns, 2);
  const numeric = firstNumericColumns(table.columns, 1);
  const categoryColumn = findColumnByLabel(table.columns, options.categoryColumn) ?? findColumnByLabel(table.columns, "gene_id") ?? stringColumns[0] ?? table.columns[0];
  const valueColumn = findColumnByLabel(table.columns, options.valueColumn) ?? numeric[0];
  const groupColumn = options.groupColumn === "" ? null :
    findColumnByLabel(table.columns, options.groupColumn) ??
    findColumnByLabel(table.columns, "condition") ??
    findColumnByLabel(table.columns, "treatment") ??
    findColumnByLabel(table.columns, "group") ??
    (stringColumns[1]?.id !== categoryColumn?.id ? stringColumns[1] : null);
  const warnings = [...table.warnings];
  if (!categoryColumn || !valueColumn) {
    warnings.push("A category column and a numeric value column are required for a bar plot.");
    return { table, rows: [], warnings, svg: renderEmptyPlot("Bar plot", warnings) };
  }
  let skipped = 0;
  const rows = table.rows.map((row) => ({
    category: String(row[categoryColumn.id] ?? "").trim() || "(blank)",
    value: asNumber(row[valueColumn.id]),
    group: groupColumn ? String(row[groupColumn.id] ?? "").trim() || "Data" : "Data"
  })).filter((row) => {
    const keep = row.value !== null;
    if (!keep) skipped += 1;
    return keep;
  });
  if (skipped > 0) {
    warnings.push(`Skipped ${skipped} row(s) without numeric values for the selected bar value column.`);
  }
  if (rows.length === 0) {
    warnings.push("No rows had numeric values for the selected value column.");
  }
  const svgRows = limitedRowsForSvg(
    rows,
    parsePositiveInteger(options.maxBarsDrawn, DEFAULT_BAR_LIMIT, 10, 2000),
    warnings,
    "Bar plot"
  );
  const defaultTitle = categoryColumn.label === "gene_id" && valueColumn.label === "mean_tpm" && groupColumn?.label === "condition"
    ? "Expression by gene and condition" : "Bar plot";
  return {
    table,
    rows,
    warnings,
    svg: renderBarSvg(svgRows, {
      title: options.title || defaultTitle,
      xLabel: makePlotAxisLabel(categoryColumn.label, options.xAxisLabel, options.xAxisUnit),
      yLabel: makePlotAxisLabel(valueColumn.label, options.yAxisLabel, options.yAxisUnit),
      showLegend: groupColumn !== null,
      ...axisRenderOptions(options, warnings)
    })
  };
}

export function makeBoxPlot(input, options = {}) {
  const table = parseDelimitedTable(input, {
    delimiter: options.delimiter ?? "auto",
    hasHeader: options.hasHeader !== false
  });
  const numeric = firstNumericColumns(table.columns, 1);
  const stringColumns = firstStringColumns(table.columns, 1);
  const valueColumn = findColumnByLabel(table.columns, options.valueColumn) ?? numeric[0];
  const groupColumn = options.groupColumn === "" ? null :
    findColumnByLabel(table.columns, options.groupColumn) ??
    findColumnByLabel(table.columns, "treatment") ??
    findColumnByLabel(table.columns, "condition") ??
    findColumnByLabel(table.columns, "group") ??
    stringColumns.find(column => column !== valueColumn);
  const warnings = [...table.warnings];
  if (!valueColumn) {
    warnings.push("A numeric value column is required for a box plot.");
    return { table, rows: [], outliers: [], warnings, svg: renderEmptyPlot("Box plot", warnings) };
  }
  const grouped = new Map();
  const labels = new Set(groupColumn ? table.rows.map(row => String(row[groupColumn.id] ?? "").trim()) : []);
  let blankLabel = "(blank)";
  while (labels.has(blankLabel)) blankLabel = "(" + blankLabel + ")";

  let skipped = 0;
  for (const row of table.rows) {
    const group = groupColumn ? String(row[groupColumn.id] ?? "").trim() || blankLabel : "All rows";
    const value = asNumber(row[valueColumn.id]);
    if (value === null) {
      skipped += 1;
      continue;
    }
    if (!grouped.has(group)) grouped.set(group, []);
    grouped.get(group).push(value);
  }
  const rows = [];
  const outliers = [];
  const points = [];
  for (const [group, values] of grouped.entries()) {
    const sorted = values.slice().sort((a, b) => a - b);
    const q1 = quantile(sorted, 0.25);
    const median = quantile(sorted, 0.5);
    const q3 = quantile(sorted, 0.75);
    const iqr = q3 - q1;
    const lowerFence = q1 - 1.5 * iqr;
    const upperFence = q3 + 1.5 * iqr;
    const inlierValues = sorted.filter((value) => value >= lowerFence && value <= upperFence);
    const groupOutliers = sorted.filter((value) => value < lowerFence || value > upperFence);
    for (const value of groupOutliers) outliers.push({ group, value });
    values.forEach((value, i) => points.push({ group, value, index: i + 1 }));
    rows.push({
      group,
      count: sorted.length,
      min: sorted[0],
      q1: q1,
      median: median,
      q3: q3,
      max: sorted[sorted.length - 1],
      whisker_low: inlierValues[0] ?? sorted[0],
      whisker_high: inlierValues[inlierValues.length - 1] ?? sorted[sorted.length - 1],
      outlier_count: groupOutliers.length
    });
  }
  if (rows.length === 0) {
    warnings.push("No numeric values were available for the selected box plot column.");
  }
  if (skipped > 0) {
    warnings.push(`Skipped ${skipped} row(s) without numeric values for the selected box plot column.`);
  }
  const dotLimit = parsePositiveInteger(options.maxDotsDrawn, DEFAULT_BOX_DOT_LIMIT, 0, 10000);
  const plottedPoints = dotLimit === 0 ? [] : sampleStratifiedPoints(points, dotLimit);
  if (points.length > plottedPoints.length) {
    warnings.push(`Box plot SVG draws a deterministic group-stratified sample of ${plottedPoints.length.toLocaleString()} individual measurement dot(s); quartiles and the table use all ${points.length.toLocaleString()} numeric value(s).`);
  }
  const defaultTitle = valueColumn.label === "rin" && groupColumn?.label === "treatment"
    ? "RNA integrity by treatment" : "Box plot";
  return {
    table,
    rows,
    outliers,
    points,
    warnings,
    svg: renderBoxSvg(rows, outliers, {
      title: options.title || defaultTitle,
      xLabel: makePlotAxisLabel(groupColumn?.label ?? "Group", options.xAxisLabel, options.xAxisUnit),
      yLabel: makePlotAxisLabel(valueColumn.label, options.yAxisLabel, options.yAxisUnit),
      points: plottedPoints,
      totalPointCount: points.length,
      ...axisRenderOptions(options, warnings)
    })
  };
}

export function makeViolinPlot(input, options = {}) {
  const table = parseDelimitedTable(input, {
    delimiter: options.delimiter ?? "auto",
    hasHeader: options.hasHeader !== false
  });
  const numeric = table.columns.filter(c => c.type === "number" || isNumericStatisticsColumn(table.rows, c.id));
  const stringColumns = firstStringColumns(table.columns, 1);
  const valueColumn = findColumnByLabel(table.columns, options.valueColumn) ?? numeric[0];
  const groupColumn = options.groupColumn === "" ? null :
    findColumnByLabel(table.columns, options.groupColumn) ??
    findColumnByLabel(table.columns, "treatment") ??
    findColumnByLabel(table.columns, "condition") ??
    findColumnByLabel(table.columns, "group") ??
    stringColumns.find(column => column !== valueColumn);
  const warnings = [...table.warnings];
  if (!valueColumn) {
    warnings.push("A numeric value column is required for a violin plot.");
    return {
      table,
      summaries: [],
      densityRows: [],
      points: [],
      warnings,
      svg: renderEmptyPlot("Violin plot", warnings)
    };
  }
  const grouped = new Map();
  const labels = new Set(groupColumn ? table.rows.map(row => String(row[groupColumn.id] ?? "").trim()) : []);
  let blankLabel = "(blank)";
  while (labels.has(blankLabel)) blankLabel = "(" + blankLabel + ")";
  const points = [];
  const pointLabelColumn = table.columns.find((column) =>
    column.id !== valueColumn.id
      && column.id !== groupColumn?.id
      && /(^|_)(sample|specimen|subject|record|id|name|label)($|_)/i.test(column.id)
  ) ?? table.columns.find((column) =>
    column.id !== valueColumn.id && column.id !== groupColumn?.id && column.type !== "number"
  );
  let skipped = 0;
  for (const [rowIndex, row] of table.rows.entries()) {
    const group = groupColumn ? String(row[groupColumn.id] ?? "").trim() || blankLabel : "All rows";
    const value = asNumber(row[valueColumn.id]);
    if (value === null) {
      skipped += 1;
      continue;
    }
    const values = grouped.get(group) ?? [];
    values.push(value);
    grouped.set(group, values);
    const pointLabel = pointLabelColumn ? String(row[pointLabelColumn.id] ?? "").trim() : "";
    points.push({
      group,
      value,
      index: values.length,
      sourceRow: rowIndex + 1,
      pointLabel,
      pointLabelName: pointLabelColumn?.label ?? ""
    });
  }
  const allValues = [...grouped.values()].flat();
  if (allValues.length === 0) {
    warnings.push("No numeric values were available for the selected violin plot column.");
  }
  if (skipped > 0) {
    warnings.push(`Skipped ${skipped} row(s) without numeric values for the selected violin plot column.`);
  }
  if ([...grouped.values()].some((values) => values.length > 0 && values.length < 3)) {
    warnings.push("One or more groups have fewer than 3 numeric values; density shape is shown only as a rough guide.");
  }
  const [domainMin, domainMax] = extent(allValues);
  const gridPoints = parsePositiveInteger(options.gridPoints, DEFAULT_VIOLIN_GRID_POINTS, 24, 200);
  const grid = Array.from({ length: gridPoints }, (_, index) => quantile([domainMin, domainMax], index / (gridPoints - 1)));
  const fixedBandwidth = Number(options.bandwidth);
  const hasFixedBandwidth = Number.isFinite(fixedBandwidth) && fixedBandwidth > 0;
  const summaries = [];
  const rawDensityRows = [];
  for (const [group, values] of grouped.entries()) {
    const sorted = values.slice().sort((a, b) => a - b);
    if (sorted.length === 0) continue;
    const bandwidth = hasFixedBandwidth ? fixedBandwidth : defaultBandwidth(sorted, domainMin, domainMax);
    const q1 = quantile(sorted, 0.25);
    const median = quantile(sorted, 0.5);
    const q3 = quantile(sorted, 0.75);
    summaries.push({
      group,
      count: sorted.length,
      min: sorted[0],
      q1: q1,
      median: median,
      mean: sumAndMean(sorted).mean,
      q3: q3,
      max: sorted[sorted.length - 1],
      bandwidth: bandwidth
    });
    rawDensityRows.push(...gaussianKernelDensity(sorted, grid, bandwidth).map((row) => ({
      group,
      value: row.value,
      density: row.density
    })));
  }
  const maxDensity = rawDensityRows.reduce((max, row) => Math.max(max, row.density), 0);
  const densityRows = rawDensityRows.map((row) => ({
    group: row.group,
    value: row.value,
    density: row.density,
    scaled_width: maxDensity > 0 ? row.density / maxDensity : 0
  }));
  const dotLimit = parsePositiveInteger(options.maxDotsDrawn, DEFAULT_VIOLIN_DOT_LIMIT, 0, 10000);
  const plottedPoints = sampleStratifiedPoints(points, dotLimit);
  if (points.length > plottedPoints.length) {
    warnings.push(`Violin plot SVG draws ${plottedPoints.length.toLocaleString()} individual measurement dot(s), selected as a deterministic group-stratified sample; density and summary tables use all ${points.length.toLocaleString()} numeric value(s).`);
  }
  return {
    table,
    roles: { valueColumn: reproducibleColumnName(table.columns, valueColumn), groupColumn: reproducibleColumnName(table.columns, groupColumn) },
    summaries,
    densityRows,
    points,
    warnings,
    svg: renderViolinSvg(summaries, densityRows, {
      title: options.title || (valueColumn.label === "expression" && groupColumn?.label === "condition" ? "Expression distribution by condition" : "Violin plot"),
      xLabel: makePlotAxisLabel(groupColumn?.label ?? "Group", options.xAxisLabel, options.xAxisUnit),
      yLabel: makePlotAxisLabel(valueColumn.label, options.yAxisLabel, options.yAxisUnit),
      points: plottedPoints,
      totalPointCount: points.length,
      ...axisRenderOptions(options, warnings)
    })
  };
}

export function makeHeatmapPlot(input, options = {}) {
  const table = parseDelimitedTable(input, {
    delimiter: options.delimiter ?? "auto",
    hasHeader: options.hasHeader !== false
  });
  const stringColumns = firstStringColumns(table.columns, 2);
  const numeric = firstNumericColumns(table.columns, 1);
  const xColumn = findColumnByLabel(table.columns, options.xColumn) ?? findColumnByLabel(table.columns, "sample_id") ?? stringColumns[0] ?? table.columns[0];
  const yColumn = findColumnByLabel(table.columns, options.yColumn) ?? findColumnByLabel(table.columns, "gene_id") ?? stringColumns.find((column) => column.id !== xColumn?.id) ?? table.columns.find((column) => column.id !== xColumn?.id);
  const valueColumn = findColumnByLabel(table.columns, options.valueColumn) ?? findColumnByLabel(table.columns, "tpm") ?? numeric[0];
  const warnings = [...table.warnings];
  if (!xColumn || !yColumn || !valueColumn) {
    warnings.push("X, Y, and numeric value columns are required for a heatmap.");
    return { table, rows: [], warnings, svg: renderEmptyPlot("Heatmap", warnings) };
  }
  const merged = new Map();
  const inputX = new Set(), inputY = new Set();
  let skipped = 0;
  for (const row of table.rows) {
    const x = String(row[xColumn.id] ?? "").trim() || "(blank)";
    const y = String(row[yColumn.id] ?? "").trim() || "(blank)";
    inputX.add(x);
    inputY.add(y);
    const value = asNumber(row[valueColumn.id]);
    if (value === null) {
      skipped += 1;
      continue;
    }
    const key = JSON.stringify([x, y]);
    const current = merged.get(key) ?? { x, y, values: [] };
    current.values.push(value);
    merged.set(key, current);
  }
  const rows = [...merged.values()].map((row) => ({
    x: row.x,
    y: row.y,
    value: sumAndMean(row.values).mean,
    count: row.values.length
  }));
  if (rows.some((row) => row.count > 1)) {
    warnings.push("Duplicate X/Y cells were averaged for the heatmap.");
  }
  if (skipped > 0) {
    warnings.push(`Skipped ${skipped} row(s) without numeric values for the selected heatmap value column.`);
  }
  if (rows.length === 0) {
    warnings.push("No numeric heatmap values were available for the selected columns.");
  }
  const categoryOrder = options.categoryOrder === "alphabetical" ? "alphabetical" : "input";
  // Preserve categories whose measurements are all unavailable, so a missing
  // condition/target stays visible instead of silently disappearing.
  const xValues = orderValues(inputX, categoryOrder);
  const yValues = orderValues(inputY, categoryOrder);
  const visualCellCount = xValues.length * yValues.length;
  if (xValues.length > HEATMAP_CATEGORY_LIMIT || yValues.length > HEATMAP_CATEGORY_LIMIT) {
    warnings.push(`Heatmap has ${xValues.length} X categories and ${yValues.length} Y categories; category labels may be hard to read.`);
  }
  if (visualCellCount > HEATMAP_VISUAL_CELL_LIMIT) {
    warnings.push(`Heatmap visual output is not drawn because ${visualCellCount.toLocaleString()} possible cells exceed the ${HEATMAP_VISUAL_CELL_LIMIT.toLocaleString()}-cell visual preview limit. Use the Cell TSV output for the full table.`);
    return {
      table,
      rows,
      warnings,
      plotSpec: null,
      svg: renderEmptyPlot(options.title || "Heatmap", warnings)
    };
  }
  const rowByCell = new Map(rows.map((row) => [JSON.stringify([row.x, row.y]), row]));
  const missingCells = [];
  if (options.showMissingCells !== false) {
    for (const y of yValues) {
      for (const x of xValues) {
        if (!rowByCell.has(JSON.stringify([x, y]))) {
          missingCells.push({ x, y, title: `${y} / ${x}: missing` });
        }
      }
    }
    if (missingCells.length > 0) {
      warnings.push(`${missingCells.length.toLocaleString()} missing X/Y cell combination(s) are shown as pale blank cells in the SVG.`);
    }
  }
  const values = rows.map((row) => row.value).filter((value) => Number.isFinite(value));
  const valueDomain = values.length > 0 ? [Math.min(...values), Math.max(...values)] : [0, 1];
  const defaultTitle = xColumn.label === "sample_id" && yColumn.label === "gene_id" && valueColumn.label === "tpm"
    ? "Expression heatmap" : "Heatmap";
  const plotSpec = makeHeatmapPlotSpec({
    title: options.title || defaultTitle,
    xLabel: makePlotAxisLabel(xColumn.label, options.xAxisLabel, options.xAxisUnit),
    yLabel: makePlotAxisLabel(yColumn.label, options.yAxisLabel, options.yAxisUnit),
    valueLabel: makePlotAxisLabel(valueColumn.label, options.valueAxisLabel, options.valueAxisUnit),
    publicationWidthMm: options.publicationWidthMm,
    showTitle: options.showTitle !== false,
    colorScheme: normalizePlotColorScale(options.colorScale),
    xCategories: xValues.map((value) => ({ id: value, label: value })),
    yCategories: yValues.map((value) => ({ id: value, label: value })),
    cells: rows.map((row) => ({
      x: row.x,
      y: row.y,
      value: row.value,
      displayValue: formatPlotNumber(row.value),
      title: `${row.y} / ${row.x}: ${row.value}`
    })),
    missingCells,
    showMissingCells: options.showMissingCells !== false,
    valueDomain
  });
  return {
    table,
    rows,
    warnings,
    plotSpec,
    svg: renderHeatmapPlotSvg(plotSpec)
  };
}

export function makeHistogramPlot(input, options = {}) {
  const table = parseDelimitedTable(input, {
    delimiter: options.delimiter ?? "auto",
    hasHeader: options.hasHeader !== false
  });
  const numeric = firstNumericColumns(table.columns, 1);
  const valueColumn = findColumn(table.columns, options.valueColumn) ?? numeric[0];
  const warnings = [...table.warnings];
  if (!valueColumn) {
    warnings.push("A numeric column is required for a histogram.");
    return { table, rows: [], sourceRows: [], warnings, svg: renderEmptyPlot("Histogram", warnings) };
  }
  let skipped = 0;
  const values = table.rows.map((row) => asNumber(row[valueColumn.id])).filter((value) => {
    const keep = value !== null;
    if (!keep) skipped += 1;
    return keep;
  });
  if (skipped > 0) {
    warnings.push(`Skipped ${skipped} row(s) without numeric values for the selected histogram column.`);
  }
  if (values.length === 0) {
    warnings.push("No numeric values were available for the selected histogram column.");
  }
  let min = values.length > 0 ? Math.min(...values) : 0;
  let max = values.length > 0 ? Math.max(...values) : 1;
  if (min === max) {
    min -= 0.5;
    max += 0.5;
  }
  const binCount = histogramBinCount(values, min, max, options);
  const width = (max - min) / binCount || 1;
  const rows = Array.from({ length: binCount }, (_, index) => ({
    bin_start: min + index * width,
    bin_end: min + (index + 1) * width,
    count: 0
  }));
  for (const value of values) {
    const index = Math.min(binCount - 1, Math.max(0, Math.floor((value - min) / width)));
    rows[index].count += 1;
  }
  return {
    table,
    rows: rows.map((row) => ({
      bin_start: Number(row.bin_start.toFixed(6)),
      bin_end: Number(row.bin_end.toFixed(6)),
      count: row.count
    })),
    sourceRows: values.map((value, index) => ({ label: `Value ${index + 1}`, value })),
    warnings,
    svg: renderHistogramSvg(rows, {
      title: options.title || "Histogram",
      xLabel: makePlotAxisLabel(valueColumn.label, options.xAxisLabel, options.xAxisUnit),
      yLabel: makePlotAxisLabel("Count", options.yAxisLabel, options.yAxisUnit),
      ...axisRenderOptions(options, warnings)
    })
  };
}

function renderEmptyPlot(title, warnings, options = {}) {
  const lines = warnings.length > 0 ? warnings : ["No plot data were available."];
  const width = 760;
  const height = 160;
  const style = makePublicationPlotStyle(width, height, options);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" ${publicationSvgAttributes(style)} viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(title)}" data-plot-foundation="d3" data-plot-renderer="sms3-d3" data-sms3-publication-theme="default">`,
    `<rect width="${width}" height="${height}" fill="${SMS3_PLOT_THEME.surface}"/>`,
    `<text x="28" y="36" font-family="${style.fontFamily}" font-size="${style.titleFontSize}" font-weight="600" fill="${SMS3_PLOT_THEME.text}">${escapeXml(title)}</text>`,
    ...lines.map((line, index) => `<text x="28" y="${68 + index * 20}" font-family="${style.fontFamily}" font-size="${style.bodyFontSize}" fill="${SMS3_PLOT_THEME.textMuted}">${escapeXml(line)}</text>`),
    "</svg>"
  ].join("");
}

function wrapPlotText(text, width, maxCharacters = Math.max(52, Math.floor((width - 120) / 8))) {
  const words = String(text ?? "").split(/\s+/u).filter(Boolean);
  const lines = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length > maxCharacters && current) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current) {
    lines.push(current);
  }
  return lines;
}

function plotTextWidthEstimate(text, fontSize = 11) {
  return String(text ?? "").length * fontSize * 0.58;
}

function plotHeaderLayout(width, subtitle = "", options = {}) {
  const style = makePublicationPlotStyle(width, width, options);
  const titleY = Math.max(34, style.titleFontSize + 22);
  const subtitleFirstY = style.showTitle ? titleY + style.bodyFontSize + 12 : Math.max(28, style.bodyFontSize + 18);
  const textLineHeight = Math.max(15, style.bodyFontSize * 1.35);
  const headerGap = Math.max(34, style.axisLabelFontSize * 2.8);
  const subtitleLines = subtitle ? wrapPlotText(subtitle, width) : [];
  const lastHeaderBaseline = subtitleLines.length > 0
    ? subtitleFirstY + (subtitleLines.length - 1) * textLineHeight
    : style.showTitle ? titleY : 0;
  return {
    subtitleLines,
    plotTop: lastHeaderBaseline + headerGap,
    style,
    titleY,
    subtitleFirstY,
    textLineHeight
  };
}

function applyPlotHeaderLayout({ width, height, margin, subtitle = "", publicationWidthMm, showTitle }) {
  const { plotTop } = plotHeaderLayout(width, subtitle, { publicationWidthMm, showTitle });
  const top = Math.max(margin.top, plotTop);
  return {
    height: height + Math.max(0, top - margin.top),
    margin: { ...margin, top }
  };
}

function renderBaseSvg(...args) {
  return isolateSvgStyles(renderBaseSvgUnscoped(...args));
}

function renderBaseSvgUnscoped({ title, width = 900, height = 560, axisLabelHeight = height, xLabel, yLabel, plot, subtitle = "", notes = [], inspectionHighlight = "", plotKind = "", publicationWidthMm, showTitle = true, showGridLines = false }) {
  const header = plotHeaderLayout(width, subtitle, { publicationWidthMm, showTitle });
  const { subtitleLines, style, titleY, subtitleFirstY, textLineHeight } = header;
  style.heightMm = Number((style.widthMm * height / width).toFixed(3));
  const noteLines = notes.flatMap((note) => wrapPlotText(note, width));
  const scope = '[data-plot-renderer="sms3-d3"]';
  const inspectionHighlightAttribute = inspectionHighlight
    ? ` data-sms3-inspection-highlight="${escapeXml(inspectionHighlight)}"`
    : "";
  const plotKindAttribute = plotKind ? ` data-sms3-plot-kind="${escapeXml(plotKind)}"` : "";
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" ${publicationSvgAttributes(style)} viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(title)}" data-plot-foundation="d3" data-plot-renderer="sms3-d3" data-sms3-publication-theme="default" data-grid-lines="${showGridLines ? "shown" : "hidden"}"${inspectionHighlightAttribute}${plotKindAttribute}>`,
    "<style>",
    publicationPlotCss(style, { scope }),
    "</style>",
    `<rect width="${width}" height="${height}" fill="${SMS3_PLOT_THEME.surface}"/>`,
    ...(style.showTitle ? [`<text class="title" x="34" y="${titleY}" aria-label="${escapeXml(title)}">${escapeXml(limitedPlotLabel(title, width - 68, style.titleFontSize))}</text>`] : []),
    ...subtitleLines.map((line, index) => `<text class="legend" x="34" y="${subtitleFirstY + index * textLineHeight}" data-plot-subtitle="true">${escapeXml(line)}</text>`),
    plot,
    ...noteLines.map((line, index) => `<text class="legend" x="34" y="${height - 48 + index * 14}">${escapeXml(line)}</text>`),
    `<text class="label" x="${width / 2}" y="${axisLabelHeight - Math.max(14, style.axisLabelFontSize * 0.8)}" text-anchor="middle" aria-label="${escapeXml(xLabel)}">${escapeXml(limitedPlotLabel(xLabel, width - 86, style.axisLabelFontSize))}</text>`,
    `<text class="label" transform="translate(${Math.max(16, style.axisLabelFontSize * 1.15)} ${axisLabelHeight / 2}) rotate(-90)" text-anchor="middle" aria-label="${escapeXml(yLabel)}">${escapeXml(limitedPlotLabel(yLabel, axisLabelHeight - 96, style.axisLabelFontSize))}</text>`,
    "</svg>"
  ].join("");
}

function renderNumericXTick({ x, plotHeight, label, style }) {
  const grid = style.showGridLines
    ? `<line class="grid" x1="${x}" x2="${x}" y1="0" y2="${plotHeight}"/>`
    : "";
  const labelY = plotHeight + style.tickLength + style.bodyFontSize + 4;
  return `${grid}<line class="axis-tick" x1="${x}" x2="${x}" y1="${plotHeight}" y2="${plotHeight + style.tickLength}"/><text class="tick" x="${x}" y="${labelY}" text-anchor="middle">${escapeXml(label)}</text>`;
}

function renderNumericYTick({ y, plotWidth, label, style }) {
  const grid = style.showGridLines
    ? `<line class="grid" x1="0" x2="${plotWidth}" y1="${y}" y2="${y}"/>`
    : "";
  return `${grid}<line class="axis-tick" x1="0" x2="${-style.tickLength}" y1="${y}" y2="${y}"/><text class="tick" x="${-style.tickLength - 6}" y="${y + style.bodyFontSize * 0.34}" text-anchor="end">${escapeXml(label)}</text>`;
}

const ANGLED_X_TICK_GAP = 28;

function categoryTickStride(labels, spacing, fontSize) {
  const longest = labels.reduce((max, label) => Math.max(max, Math.min(16, String(label).length)), 1);
  return Math.max(1, Math.ceil((longest * fontSize * 0.8 + 8) / spacing));
}

function renderAngledCategoryTick({ x, plotHeight, label, title, angle = -28 }) {
  const y = plotHeight + ANGLED_X_TICK_GAP;
  return `<text class="tick x-category-tick" data-axis-label="x" x="${x}" y="${y}" text-anchor="middle" transform="rotate(${angle} ${x} ${y})">${escapeXml(label)}<title>${escapeXml(title ?? label)}</title></text>`;
}

// Scatter-like plots share this presentational domain handling. Keep raw table
// values unchanged and avoid an infinite subtraction for opposing finite ends.
function scatterDomain(rows, key, options) {
  let min = Infinity, max = -Infinity;
  for (const row of rows) {
    min = Math.min(min, row[key]);
    max = Math.max(max, row[key]);
  }
  if (min === max) {
    const delta = Math.abs(min) > 1 ? Math.abs(min) * 0.05 : 0.5;
    min = Math.max(-Number.MAX_VALUE, min - delta);
    max = Math.min(Number.MAX_VALUE, max + delta);
  }
  const span = max - min;
  const pad = Number.isFinite(span) ? span * 0.05 : max * 0.05 - min * 0.05;
  const auto = [Math.max(-Number.MAX_VALUE, min - pad), Math.min(Number.MAX_VALUE, max + pad)];
  const chosen = applyAxisLimits(auto, options, key);
  if (chosen.every(Number.isFinite) && chosen[0] < chosen[1]) return chosen;
  options.warnings?.push(`${key.toUpperCase()} axis limit could not be extended within finite values; used automatic limits.`);
  return auto;
}

function scatterScale(value, min, max, from, to) {
  const span = max - min;
  if (Number.isFinite(span)) return scale(value, min, max, from, to);
  const unit = Math.max(Math.abs(min), Math.abs(max));
  const fraction = (value / unit - min / unit) / (max / unit - min / unit);
  return from + (to - from) * fraction;
}

function scatterTicks(min, max) {
  const span = max - min;
  const ticks = Number.isFinite(span) && span >= 1e-290
    ? makeAxisTicks(min, max)
    : Array.from({ length: 5 }, (_, i) => min * (1 - i / 4) + max * (i / 4));
  return [...new Set(ticks.filter(tick => Number.isFinite(tick) && tick >= min && tick <= max))];
}

function wrappedLegendText(label, x, legendFont, lineHeight) {
  const chars = Array.from(label.replace(/\s+/gu, " "));
  const perLine = Math.max(4, Math.floor(104 / (legendFont * 0.9)));
  const maxChars = perLine * 4;
  const short = chars.length > maxChars;
  const display = short ? [...chars.slice(0, maxChars - 1), "…"] : chars;
  const lines = [];
  for (let start = 0; start < display.length; start += perLine) lines.push(display.slice(start, start + perLine).join(""));
  // Preserve literal text for short entries, including embedded tabs and newlines.
  const text = lines.length <= 1 ? escapeXml(label) : lines.map((line, i) => `<tspan x="${x}" dy="${i ? lineHeight : 0}">${escapeXml(line)}</tspan>`).join("");
  return { text, lines };
}

export function renderScatterSvg(rows, options = {}) {
  if (rows.length === 0) return renderEmptyPlot(options.title || "Scatter plot", ["No scatter plot data were available."], options);
  const width = 900;
  const style = makePublicationPlotStyle(width, 560, options);
  const layout = applyPlotHeaderLayout({
    width,
    height: 560,
    margin: { top: 68, right: options.showLegend ? 150 : 34, bottom: 70, left: 78 },
    publicationWidthMm: options.publicationWidthMm,
    showTitle: options.showTitle
  });
  const { height, margin } = layout;
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const [xMin, xMax] = scatterDomain(rows, "x", options);
  const [yMin, yMax] = scatterDomain(rows, "y", options);
  const groups = [...new Set(rows.map((row) => row.group ?? "Data"))];
  const groupIndexes = new Map(groups.map((group, index) => [group, index]));
  let blankLabel = "(Blank group)";
  for (let suffix = 2; groupIndexes.has(blankLabel); suffix++) blankLabel = `(Blank group ${suffix})`;
  const groupLabel = group => group === "" ? blankLabel : group;
  const xTicks = scatterTicks(xMin, xMax);
  const yTicks = scatterTicks(yMin, yMax);
  const visibleRows = rows.filter(row => row.x >= xMin && row.x <= xMax && row.y >= yMin && row.y <= yMax);
  const pointRows = annotatePointCrowding(visibleRows.map((row) => ({
    ...row,
    plotX: scatterScale(row.x, xMin, xMax, 0, plotWidth),
    plotY: scatterScale(row.y, yMin, yMax, plotHeight, 0)
  })), { getX: (row) => row.plotX, getY: (row) => row.plotY });
  if (rows.length > visibleRows.length) options.warnings?.push(`Display limits exclude ${rows.length - visibleRows.length} plotted point(s); numeric tables retain them.`);
  const sampleFact = pointSamplingFact({
    displayed: rows.length,
    total: options.totalPointCount,
    method: options.sampleMethod || "group-stratified",
    concise: true
  });
  const clipId = `scatter-clip-${Math.round(plotWidth)}-${Math.round(plotHeight)}`;
  const parts = [
    `<g transform="translate(${margin.left} ${margin.top})">`,
    ...xTicks.map((tick) => {
      const x = scatterScale(tick, xMin, xMax, 0, plotWidth);
      return renderNumericXTick({ x, plotHeight, label: niceNumber(tick), style });
    }),
    ...yTicks.map((tick) => {
      const y = scatterScale(tick, yMin, yMax, plotHeight, 0);
      return renderNumericYTick({ y, plotWidth, label: niceNumber(tick), style });
    }),
    `<line class="axis" x1="0" x2="${plotWidth}" y1="${plotHeight}" y2="${plotHeight}"/>`,
    `<line class="axis" x1="0" x2="0" y1="0" y2="${plotHeight}"/>`,
    `<defs><clipPath id="${clipId}"><rect width="${plotWidth}" height="${plotHeight}"/></clipPath></defs><g clip-path="url(#${clipId})" fill-opacity="0.78">`,
    ...pointRows.map((row) => {
      const x = row.plotX;
      const y = row.plotY;
      const facts = [
        String(row.label || "Point"),
        `${options.xLabel || "x"}: ${row.x}`,
        `${options.yLabel || "y"}: ${row.y}`
      ];
      if (options.showLegend) facts.push(`group: ${groupLabel(row.group ?? "Data")}`);
      const crowdingFact = pointCrowdingFact(row);
      if (crowdingFact) facts.push(crowdingFact);
      if (sampleFact) facts.push(sampleFact);
      return plotCategoryMarker(groupIndexes.get(row.group ?? "Data"), { x, y, attributes: 'data-sms3-nearest-point="true"', compactCircle: Boolean(sampleFact), title: facts.join("; ") });
    }),
    "</g></g>"
  ];
  let legendBottom = 0;
  if (options.showLegend) {
    const shownGroups = groups.slice(0, 96);
    const legendFont = style.bodyFontSize;
    const lineHeight = Math.ceil(legendFont * 1.3);
    let y = margin.top + lineHeight;
    for (const [index, group] of shownGroups.entries()) {
      const label = groupLabel(group);
      const x = width - 112;
      const { text, lines } = wrappedLegendText(label, x, legendFont, lineHeight);
      parts.push(`<g data-scatter-legend="true"><title>${escapeXml(label)}</title>${plotCategoryMarker(index, { x: width - 123, y: y - 5, radius: 5 })}<text class="legend" x="${x}" y="${y}">${text}</text></g>`);
      y += Math.max(20, lineHeight * Math.max(1, lines.length) + 4);
    }
    if (shownGroups.length < groups.length) {
      const omitted = groups.length - shownGroups.length;
      options.warnings?.push(`The figure key omits ${omitted} group(s); point details and the results table retain their exact identities.`);
      parts.push(`<text x="${width - 145}" y="${y}" font-size="${legendFont}" fill="${SMS3_PLOT_THEME.text}">+${omitted} groups</text>`);
      y += lineHeight;
    }
    if (groups.length > SMS3_PLOT_THEME.categorical.length * 6) options.warnings?.push("Some groups share marker styles; inspect point labels or use the results table to distinguish them.");
    legendBottom = y + lineHeight;
  }
  return renderBaseSvg({
    title: options.title,
    width,
    height: Math.max(height, legendBottom),
    axisLabelHeight: height,
    xLabel: options.xLabel,
    yLabel: options.yLabel,
    publicationWidthMm: options.publicationWidthMm,
    showTitle: options.showTitle,
    showGridLines: options.showGridLines,
    plot: parts.join("")
  });
}

export function renderVolcanoSvg(rows, options = {}) {
  if (rows.length === 0) return renderEmptyPlot(options.title || "Volcano plot", ["No volcano plot data were available."], options);
  const width = 940;
  const style = makePublicationPlotStyle(width, 600, options);
  const layout = applyPlotHeaderLayout({
    width,
    height: 600,
    margin: { top: 72, right: 164, bottom: 78, left: 86 },
    publicationWidthMm: options.publicationWidthMm,
    showTitle: options.showTitle
  });
  const { height, margin } = layout;
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const domainRows = options.domainRows ?? rows;
  const maxAbsX = domainRows.reduce((max, row) => Math.max(max, Math.abs(row.log2_fold_change)), 1);
  const foldChangeThreshold = Math.max(0, asNumber(options.foldChangeCutoff) ?? 1);
  const xExtent = Math.max(Math.min(Number.MAX_VALUE, maxAbsX * 1.08), foldChangeThreshold * 1.12);
  const [xMin, xMax] = applyAxisLimits([-xExtent, xExtent], options, "x");
  const [yMinRaw, yMax] = extent(domainRows.map((row) => row.neg_log10_p));
  const pValueThreshold = options.pValueCutoff ?? 0.05;
  const thresholdY = -Math.log10(pValueThreshold);
  const [yMin, yUpper] = applyAxisLimits([Math.min(0, yMinRaw), Math.max(yMax, thresholdY)], options, "y");
  const xTicks = scatterTicks(xMin, xMax);
  const yTicks = scatterTicks(yMin, yUpper);
  const colorByClass = {
    up: SMS3_PLOT_THEME.direction.positive,
    down: SMS3_PLOT_THEME.direction.negative,
    "not significant": SMS3_PLOT_THEME.direction.neutral
  };
  const pointRadius = 4.2;
  const pointOpacity = 0.78;
  const classLabels = ["up", "down", "not significant"];
  const withinX = x => x >= xMin && x <= xMax;
  const withinY = y => y >= yMin && y <= yUpper;
  const visibleRows = rows.filter(row => withinX(row.log2_fold_change) && withinY(row.neg_log10_p));
  if (visibleRows.length < rows.length) options.warnings?.push("Display limits clip volcano points; the table retains all valid rows.");
  const pointRows = annotatePointCrowding(visibleRows.map((row) => ({
    ...row,
    plotX: scatterScale(row.log2_fold_change, xMin, xMax, 0, plotWidth),
    plotY: scatterScale(row.neg_log10_p, yMin, yUpper, plotHeight, 0)
  })), { getX: (row) => row.plotX, getY: (row) => row.plotY });
  const sampleFact = pointSamplingFact({
    displayed: rows.length,
    total: options.totalPointCount,
    method: options.sampleMethod || "significance-class-stratified"
  });
  const parts = [
    `<g transform="translate(${margin.left} ${margin.top})">`,
    ...xTicks.map((tick) => {
      const x = scatterScale(tick, xMin, xMax, 0, plotWidth);
      return renderNumericXTick({ x, plotHeight, label: niceNumber(tick), style });
    }),
    ...yTicks.map((tick) => {
      const y = scatterScale(tick, yMin, yUpper, plotHeight, 0);
      return renderNumericYTick({ y, plotWidth, label: niceNumber(tick), style });
    }),
    `<line class="axis" x1="0" x2="${plotWidth}" y1="${plotHeight}" y2="${plotHeight}"/>`,
    withinX(0) ? `<line x1="${scatterScale(0, xMin, xMax, 0, plotWidth)}" x2="${scatterScale(0, xMin, xMax, 0, plotWidth)}" y1="0" y2="${plotHeight}" stroke="${SMS3_PLOT_THEME.reference}" stroke-width="${style.axisStrokeWidth}" stroke-opacity="0.7"/>` : "",
    `<line class="axis" x1="0" x2="0" y1="0" y2="${plotHeight}"/>`,
    ...[...new Set([-foldChangeThreshold, foldChangeThreshold])].filter(withinX).map((cutoff) => {
      const x = scatterScale(cutoff, xMin, xMax, 0, plotWidth);
      return `<g><line x1="${x}" x2="${x}" y1="0" y2="${plotHeight}" stroke="${SMS3_PLOT_THEME.significance}" stroke-width="${style.axisStrokeWidth}" stroke-dasharray="5 5"><title>${escapeXml(`log2 fold-change threshold ${niceNumber(cutoff)}`)}</title></line><text x="${x + (cutoff < 0 ? -6 : 6)}" y="-10" text-anchor="${cutoff < 0 ? "end" : "start"}" font-size="${style.bodyFontSize}" fill="${SMS3_PLOT_THEME.text}">log₂FC ${cutoff === 0 ? "=" : cutoff < 0 ? "≤" : "≥"} ${escapeXml(niceNumber(cutoff))}</text></g>`;
    }),
    withinY(thresholdY) ? `<g><line x1="0" x2="${plotWidth}" y1="${scatterScale(thresholdY, yMin, yUpper, plotHeight, 0)}" y2="${scatterScale(thresholdY, yMin, yUpper, plotHeight, 0)}" stroke="${SMS3_PLOT_THEME.significance}" stroke-width="${style.axisStrokeWidth}" stroke-dasharray="5 5"><title>${escapeXml(`p-value threshold ${niceNumber(pValueThreshold)}`)}</title></line><text x="${plotWidth - 4}" y="${scatterScale(thresholdY, yMin, yUpper, plotHeight, 0) - 7}" text-anchor="end" font-size="${style.bodyFontSize}" fill="${SMS3_PLOT_THEME.text}">p ≤ ${escapeXml(niceNumber(pValueThreshold))}</text></g>` : "",
    `<defs><clipPath id="volcano-data-clip"><rect width="${plotWidth}" height="${plotHeight}"/></clipPath></defs><g clip-path="url(#volcano-data-clip)">`,
    ...pointRows.map((row) => {
      const x = row.plotX;
      const y = row.plotY;
      const color = colorByClass[row.class] ?? colorByClass["not significant"];
      const details = [`${row.label}: log2FC=${row.log2_fold_change}, p=${row.p_value}, ${row.class}`];
      const crowdingFact = pointCrowdingFact(row);
      if (crowdingFact) details.push(crowdingFact);
      if (sampleFact) details.push(sampleFact);
      return `<circle data-volcano-point="true" data-sms3-nearest-point="true" cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${pointRadius}" fill="${color}" fill-opacity="${pointOpacity}"><title>${escapeXml(details.join("; "))}</title></circle>`;
    }),
    "</g></g>",
    ...classLabels.map((label, index) => {
      const y = margin.top + 8 + index * 22;
      return `<circle cx="${width - 136}" cy="${y}" r="${pointRadius}" fill="${colorByClass[label]}" fill-opacity="${pointOpacity}"/><text class="legend" x="${width - 124}" y="${y + 4}">${escapeXml(label)}</text>`;
    })
  ];
  return renderBaseSvg({
    title: options.title,
    width,
    height,
    xLabel: options.xLabel,
    yLabel: options.yLabel,
    publicationWidthMm: options.publicationWidthMm,
    showTitle: options.showTitle,
    showGridLines: options.showGridLines,
    plot: parts.join("")
  });
}

export function renderManhattanSvg(rows, options = {}) {
  if (rows.length === 0) return renderEmptyPlot(options.title || "Manhattan Plot", ["No Manhattan plot data were available."], options);
  const width = options.width ?? 1100;
  const heightOption = options.height ?? 620;
  const style = makePublicationPlotStyle(width, heightOption, options);
  const chromosomeOrder = options.chromosomeOrder ?? [...new Set(rows.map((row) => row.chromosome))];
  const chromosomeStats = options.chromosomeStats ?? new Map();
  const showLabels = options.labelTopMarkers === true;
  const layout = applyPlotHeaderLayout({
    width,
    height: heightOption,
    margin: { top: showLabels ? 98 : 76, right: 34, bottom: chromosomeOrder.length > 18 ? 96 : 76, left: 86 },
    publicationWidthMm: options.publicationWidthMm,
    showTitle: options.showTitle
  });
  let { height } = layout;
  const { margin } = layout;
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const maxPlotPosition = Math.max(
    1,
    ...[...chromosomeStats.values()].map((stats) => stats.endPlot ?? stats.last + 1),
    ...rows.map((row) => row.plot_position)
  );
  const maxObserved = Math.max(1, ...rows.map((row) => row.neg_log10_p));
  const maxThreshold = Math.max(0, ...(options.significanceLines ?? []).map((line) => line.threshold));
  const [yMin, yMax] = applyAxisLimits([0, Math.max(maxObserved, maxThreshold) + 0.6], options, "y");
  const yTicks = Number.isFinite(yMax - yMin) && yMax - yMin >= 1e-290
    ? makeAxisTicks(yMin, yMax, 6).filter(tick => Number.isFinite(tick) && tick >= yMin && tick <= yMax)
    : scatterTicks(yMin, yMax);
  const colorByChromosome = new Map(chromosomeOrder.map((chromosome, index) => [
    chromosome,
    options.colors[index % options.colors.length]
  ]));
  const xForPlotPosition = (position) => scale(position, 0, maxPlotPosition, 0, plotWidth);
  const yForValue = (value) => scatterScale(value, yMin, yMax, plotHeight, 0);
  const pointRadius = options.pointRadius ?? 4;
  const labelLanes = [];
  const labelLineHeight = Math.ceil(style.bodyFontSize * 1.3);
  const chromosomeLabelGeometry = chromosomeOrder.flatMap(chromosome => {
    const stats = chromosomeStats.get(chromosome);
    if (!stats) return [];
    const label = String(chromosome);
    const chars = Array.from(label);
    const text = chars.length > 20 ? chars.slice(0, 19).join("") + "…" : label;
    const textWidth = Math.max(10, Array.from(text).length * style.bodyFontSize * 0.85);
    const center = xForPlotPosition(stats.centerPlot ?? (stats.first + stats.last + 2) / 2);
    const labelX = clamp(center, textWidth / 2 + 3, plotWidth - textWidth / 2 - 3);
    let lane = labelLanes.findIndex(end => end + 7 <= labelX - textWidth / 2);
    if (lane < 0 && labelLanes.length < 4) lane = labelLanes.length;
    if (lane >= 0) labelLanes[lane] = labelX + textWidth / 2;
    return [{ label, text, center, labelX, lane }];
  });
  height += Math.max(0, labelLanes.length - 1) * labelLineHeight;
  const visibleRows = rows.filter(row => row.neg_log10_p >= yMin && row.neg_log10_p <= yMax);
  if (visibleRows.length < rows.length) options.warnings?.push(`Display limits exclude ${rows.length - visibleRows.length} plotted point(s); the results table retains them.`);
  if (chromosomeLabelGeometry.some(item => item.lane < 0)) options.warnings?.push("Some horizontal-axis labels are shown on their tick details only because the axis is dense.");
  const pointRows = annotatePointCrowding(visibleRows.map((row) => ({
    ...row,
    plotX: xForPlotPosition(row.plot_position),
    plotY: yForValue(row.neg_log10_p)
  })), { getX: (row) => row.plotX, getY: (row) => row.plotY });
  const sampleFact = pointSamplingFact({
    displayed: rows.length,
    total: options.totalPointCount,
    method: options.sampleMethod || "chromosome-stratified"
  });
  const parts = [
    `<g transform="translate(${margin.left} ${margin.top})">`,
    ...yTicks.map((tick) => {
      const y = yForValue(tick);
      return renderNumericYTick({ y, plotWidth, label: niceNumber(tick), style });
    }),
    ...chromosomeLabelGeometry.map(({label, text, center, labelX, lane}) => {
      const labelY = plotHeight + Math.max(24, labelLineHeight) + Math.max(0, lane) * labelLineHeight;
      const tick = `<line class="axis-tick" x1="${center.toFixed(2)}" x2="${center.toFixed(2)}" y1="${plotHeight}" y2="${plotHeight + style.tickLength}"><title>${escapeXml(label)}</title></line>`;
      return lane < 0 ? tick : `${tick}<text class="tick" x="${labelX.toFixed(2)}" y="${labelY}" text-anchor="middle">${escapeXml(text)}<title>${escapeXml(label)}</title></text>`;
    }),
    `<line class="axis" x1="0" x2="${plotWidth}" y1="${plotHeight}" y2="${plotHeight}"/>`,
    `<line class="axis" x1="0" x2="0" y1="0" y2="${plotHeight}"/>`,
    `<defs><clipPath id="manhattan-clip-${Math.round(plotWidth)}-${Math.round(plotHeight)}"><rect width="${plotWidth}" height="${plotHeight}"/></clipPath></defs><g clip-path="url(#manhattan-clip-${Math.round(plotWidth)}-${Math.round(plotHeight)})">`,
    ...(options.significanceLines ?? []).filter(line => line.threshold >= yMin && line.threshold <= yMax).map(line => {
      const y = yForValue(line.threshold);
      return `<line x1="0" x2="${plotWidth}" y1="${y.toFixed(2)}" y2="${y.toFixed(2)}" stroke="${escapeXml(line.color)}" stroke-width="${style.axisStrokeWidth}" stroke-dasharray="6 5"><title>${escapeXml(`Threshold ${line.threshold}`)}</title></line>`;
    }),
    ...pointRows.map((row) => {
      const x = row.plotX;
      const y = row.plotY;
      const color = colorByChromosome.get(row.chromosome) ?? SMS3_PLOT_THEME.selection;
      const stroke = row.top_marker === "yes" ? SMS3_PLOT_THEME.text : "none";
      const strokeWidth = row.top_marker === "yes" ? "0.8" : "0";
      const details = [`${row.marker}; ${row.chromosome}:${row.position}; p=${row.p_value}; -log10(p)=${row.neg_log10_p}`];
      const crowdingFact = pointCrowdingFact(row);
      if (crowdingFact) details.push(crowdingFact);
      if (sampleFact) details.push(sampleFact);
      return `<circle data-sms3-nearest-point="true" cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${pointRadius}" fill="${color}" fill-opacity="0.9" stroke="${stroke}" stroke-width="${strokeWidth}"><title>${escapeXml(details.join("; "))}</title></circle>`;
    }),
    "</g>",
    ...visibleRows.filter((row) => row.top_marker === "yes").map((row) => {
      const x = xForPlotPosition(row.plot_position);
      const y = Math.max(14, yForValue(row.neg_log10_p) - pointRadius - 6);
      const label = String(row.marker).length > 24 ? `${String(row.marker).slice(0, 23)}...` : String(row.marker);
      return `<text class="legend" x="${x.toFixed(2)}" y="${y.toFixed(2)}" text-anchor="start" transform="rotate(-70 ${x.toFixed(2)} ${y.toFixed(2)})">${escapeXml(label)}<title>${escapeXml(row.marker)}</title></text>`;
    }),
    "</g>"
  ];
  return renderBaseSvg({
    title: options.title,
    width,
    height,
    xLabel: options.xLabel,
    yLabel: options.yLabel,
    publicationWidthMm: options.publicationWidthMm,
    showTitle: options.showTitle,
    showGridLines: options.showGridLines,
    plot: parts.join("")
  });
}

export function renderQqPlotSvg(rows, options = {}) {
  if (rows.length === 0) return renderEmptyPlot(options.title || "Q-Q plot", ["No Q-Q plot data were available."], options);
  const width = 900;
  const style = makePublicationPlotStyle(width, 560, options);
  const subtitle = "Reference line: sample mean + sample SD x theoretical normal quantile.";
  const layout = applyPlotHeaderLayout({
    width,
    height: 560,
    margin: { top: 82, right: 46, bottom: 76, left: 86 },
    subtitle,
    publicationWidthMm: options.publicationWidthMm,
    showTitle: options.showTitle
  });
  const { height, margin } = layout;
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const theoretical = rows.map((row) => row.theoretical_quantile).filter((value) => Number.isFinite(value));
  const observed = rows.map((row) => row.sample_quantile).filter((value) => Number.isFinite(value));
  const [xMin, xMax] = applyAxisLimits(extent(theoretical), options, "x");
  const mean = observed.reduce((sum, value) => sum + value, 0) / observed.length;
  const sd = sampleStandardDeviation(observed);
  const lineValues = sd > 0 ? [mean + sd * xMin, mean + sd * xMax] : [mean, mean];
  const [yMin, yMax] = applyAxisLimits(extent([...observed, ...lineValues]), options, "y");
  const xTicks = makeAxisTicks(xMin, xMax);
  const yTicks = makeAxisTicks(yMin, yMax);
  const refStartY = scale(lineValues[0], yMin, yMax, plotHeight, 0);
  const refEndY = scale(lineValues[1], yMin, yMax, plotHeight, 0);
  const pointRows = annotatePointCrowding(rows.map((row) => ({
    ...row,
    plotX: scale(row.theoretical_quantile, xMin, xMax, 0, plotWidth),
    plotY: scale(row.sample_quantile, yMin, yMax, plotHeight, 0)
  })), { getX: (row) => row.plotX, getY: (row) => row.plotY });
  const sampleFact = pointSamplingFact({
    displayed: pointRows.length,
    total: options.totalPointCount,
    method: options.sampleMethod || "quantile-spaced"
  });
  const parts = [
    `<g transform="translate(${margin.left} ${margin.top})">`,
    ...xTicks.map((tick) => {
      const x = scale(tick, xMin, xMax, 0, plotWidth);
      return renderNumericXTick({ x, plotHeight, label: niceNumber(tick), style });
    }),
    ...yTicks.map((tick) => {
      const y = scale(tick, yMin, yMax, plotHeight, 0);
      return renderNumericYTick({ y, plotWidth, label: niceNumber(tick), style });
    }),
    `<line class="axis" x1="0" x2="${plotWidth}" y1="${plotHeight}" y2="${plotHeight}"/>`,
    `<line class="axis" x1="0" x2="0" y1="0" y2="${plotHeight}"/>`,
    `<line x1="0" x2="${plotWidth}" y1="${refStartY.toFixed(2)}" y2="${refEndY.toFixed(2)}" stroke="${SMS3_PLOT_THEME.reference}" stroke-width="${style.dataStrokeWidth}" stroke-dasharray="6 5"><title>${escapeXml("Reference line based on sample mean and sample standard deviation")}</title></line>`,
    ...pointRows.map((row) => {
      const details = [`${row.label}: normal=${row.theoretical_quantile}, ${options.valueLabel || "value"}=${row.sample_quantile}`];
      const crowdingFact = pointCrowdingFact(row);
      if (crowdingFact) details.push(crowdingFact);
      if (sampleFact) details.push(sampleFact);
      return `<circle data-sms3-nearest-point="true" cx="${row.plotX.toFixed(2)}" cy="${row.plotY.toFixed(2)}" r="4.2" fill="${SMS3_PLOT_THEME.selection}" fill-opacity="0.76" stroke="${SMS3_PLOT_THEME.surface}" stroke-width="0.8"><title>${escapeXml(details.join("; "))}</title></circle>`;
    }),
    "</g>"
  ];
  return renderBaseSvg({
    title: options.title,
    width,
    height,
    xLabel: options.xLabel,
    yLabel: options.yLabel,
    subtitle,
    publicationWidthMm: options.publicationWidthMm,
    showTitle: options.showTitle,
    showGridLines: options.showGridLines,
    plot: parts.join("")
  });
}

export function renderHistogramSvg(rows, options = {}) {
  const width = 900;
  const style = makePublicationPlotStyle(width, 520, options);
  const layout = applyPlotHeaderLayout({
    width,
    height: 520,
    margin: { top: 68, right: 34, bottom: 78, left: 78 },
    publicationWidthMm: options.publicationWidthMm,
    showTitle: options.showTitle
  });
  const { height, margin } = layout;
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const [xMin, xMax] = applyAxisLimits([
    Math.min(...rows.map((row) => row.bin_start)),
    Math.max(...rows.map((row) => row.bin_end))
  ], options, "x");
  const [yMin, yMax] = applyAxisLimits([0, Math.max(...rows.map((row) => row.count), 1)], options, "y");
  const xTicks = makeAxisTicks(xMin, xMax);
  const yTicks = yMin === 0 ? makeCountAxisTicks(yMax) : makeAxisTicks(yMin, yMax);
  const distinguishTicks = new Set(xTicks.map(niceNumber)).size < xTicks.length;
  const barGap = rows.length > 30 ? 1 : 2;
  const parts = [
    `<g transform="translate(${margin.left} ${margin.top})">`,
    ...xTicks.map((tick) => {
      const x = scale(tick, xMin, xMax, 0, plotWidth);
      return renderNumericXTick({ x, plotHeight, label: distinguishTicks ? String(tick) : niceNumber(tick), style });
    }),
    ...yTicks.map((tick) => {
      const y = scale(tick, yMin, yMax, plotHeight, 0);
      return renderNumericYTick({ y, plotWidth, label: niceNumber(tick), style });
    }),
    `<line class="axis" x1="0" x2="${plotWidth}" y1="${plotHeight}" y2="${plotHeight}"/>`,
    `<line class="axis" x1="0" x2="0" y1="0" y2="${plotHeight}"/>`,
    ...rows.map((row) => {
      if (row.bin_end <= xMin || row.bin_start >= xMax || row.count < yMin || yMax < 0) return "";
      const x1 = scale(Math.max(row.bin_start, xMin), xMin, xMax, 0, plotWidth);
      const x2 = scale(Math.min(row.bin_end, xMax), xMin, xMax, 0, plotWidth);
      const y = scale(clamp(row.count, yMin, yMax), yMin, yMax, plotHeight, 0);
      const zeroY = scale(clamp(0, yMin, yMax), yMin, yMax, plotHeight, 0);
      const gap = Math.min(barGap, (x2 - x1) / 2);
      const barWidth = x2 - x1 - gap;
      return `<rect class="histogram-bin" data-sms3-inspection-highlight="shade" x="${(x1 + gap / 2).toFixed(2)}" y="${Math.min(y, zeroY).toFixed(2)}" width="${barWidth.toFixed(2)}" height="${Math.abs(zeroY - y).toFixed(2)}" fill="${SMS3_PLOT_THEME.selection}" fill-opacity="0.78"><title>${escapeXml(`${row.bin_start} to ${row.bin_end}: ${row.count}`)}</title></rect>`;
    }),
    "</g>"
  ];
  return renderBaseSvg({
    title: options.title,
    width,
    height,
    xLabel: options.xLabel,
    yLabel: options.yLabel,
    publicationWidthMm: options.publicationWidthMm,
    showTitle: options.showTitle,
    showGridLines: options.showGridLines,
    plot: parts.join("")
  });
}

export function renderLineSvg(rows, options = {}) {
  if (rows.length === 0) return renderEmptyPlot(options.title || "Line plot", ["No line plot data were available."], options);
  const width = 900;
  const style = makePublicationPlotStyle(width, 560, options);
  const layout = applyPlotHeaderLayout({
    width,
    height: 560,
    margin: { top: 68, right: options.showLegend ? 150 : 34, bottom: 70, left: 78 },
    publicationWidthMm: options.publicationWidthMm,
    showTitle: options.showTitle
  });
  const { height, margin } = layout;
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const [xMin, xMax] = applyAxisLimits(options.xDomain ?? extent(rows.map((row) => row.x)), options, "x");
  const [yMin, yMax] = applyAxisLimits(options.yDomain ?? extent(rows.map((row) => row.y)), options, "y");
  const xTicks = makeAxisTicks(xMin, xMax);
  const yTicks = makeAxisTicks(yMin, yMax);
  const pointRows = annotatePointCrowding(rows.map((row) => ({
    ...row,
    plotX: scale(row.x, xMin, xMax, 0, plotWidth),
    plotY: scale(row.y, yMin, yMax, plotHeight, 0)
  })), { getX: (row) => row.plotX, getY: (row) => row.plotY });
  const bySeries = getD3().group(pointRows, row => row.series ?? "Data");
  const groups = [...bySeries.keys()];
  const groupedRows = [...bySeries.values()].map(points => points.sort((a, b) => a.x - b.x));
  const sampleFact = pointSamplingFact({
    displayed: pointRows.length,
    total: options.totalPointCount,
    method: options.sampleMethod || "series-stratified"
  });
  const clipId = `line-clip-${Math.round(plotWidth)}-${Math.round(plotHeight)}`;
  const parts = [
    `<g transform="translate(${margin.left} ${margin.top})">`,
    ...xTicks.map((tick) => {
      const x = scale(tick, xMin, xMax, 0, plotWidth);
      return renderNumericXTick({ x, plotHeight, label: niceNumber(tick), style });
    }),
    ...yTicks.map((tick) => {
      const y = scale(tick, yMin, yMax, plotHeight, 0);
      return renderNumericYTick({ y, plotWidth, label: niceNumber(tick), style });
    }),
    `<line class="axis" x1="0" x2="${plotWidth}" y1="${plotHeight}" y2="${plotHeight}"/>`,
    `<line class="axis" x1="0" x2="0" y1="0" y2="${plotHeight}"/>`,
    `<defs><clipPath id="${clipId}"><rect width="${plotWidth}" height="${plotHeight}"/></clipPath></defs><g clip-path="url(#${clipId})">`,
    ...groupedRows.map((seriesRows, index) => {
      const { color, dash } = plotCategoryStyle(index);
      const path = seriesRows.map((row, i) => {
        const move = i === 0 || row.segment !== seriesRows[i - 1].segment;
        return `${move ? "M" : "L"}${row.plotX.toFixed(3)},${row.plotY.toFixed(3)}`;
      }).join(" ");
      const points = seriesRows.filter(row => row.x >= xMin && row.x <= xMax && row.y >= yMin && row.y <= yMax).map((row) => {
        const details = [`${row.label}: ${row.x}, ${row.y}`];
        const crowdingFact = pointCrowdingFact(row);
        if (crowdingFact) details.push(crowdingFact);
        if (sampleFact) details.push(sampleFact);
        return plotCategoryMarker(index, { x: row.plotX, y: row.plotY, radius: 3.2, attributes: 'data-sms3-nearest-point="true"', title: details.join("; ") });
      }).join("");
      return `<path d="${path}" fill="none" stroke="${color}" stroke-width="${style.dataStrokeWidth}"${dash ? ` stroke-dasharray="${dash}"` : ""} stroke-linejoin="round" stroke-linecap="round"/>${points}`;
    }),
    "</g></g>"
  ];
  let legendBottom = 0;
  if (options.showLegend) {
    const shown = groups.slice(0, 96);
    const lineHeight = Math.ceil(style.bodyFontSize * 1.3);
    let y = margin.top + lineHeight;
    for (const [index, group] of shown.entries()) {
      const label = group || "(blank)";
      const x = width - 112;
      const { text, lines } = wrappedLegendText(label, x, style.bodyFontSize, lineHeight);
      const { color, dash } = plotCategoryStyle(index);
      parts.push(`<g data-line-legend="true"><title>${escapeXml(label)}</title><line x1="${x - 23}" x2="${x - 8}" y1="${y - 4}" y2="${y - 4}" stroke="${color}" stroke-width="3"${dash ? ` stroke-dasharray="${dash}"` : ""}/><text class="legend" x="${x}" y="${y}">${text}</text></g>`);
      y += Math.max(20, lineHeight * Math.max(1, lines.length) + 4);
    }
    if (shown.length < groups.length) {
      const omitted = groups.length - shown.length;
      options.warnings?.push(`The line figure key omits ${omitted} series. The point table retains their identities.`);
      parts.push(`<text class="legend" x="${width - 145}" y="${y}">+${omitted} series</text>`);
    }
    legendBottom = y + lineHeight;
  }
  return renderBaseSvg({
    title: options.title,
    width,
    height: Math.max(height, legendBottom),
    axisLabelHeight: height,
    xLabel: options.xLabel,
    yLabel: options.yLabel,
    publicationWidthMm: options.publicationWidthMm,
    showTitle: options.showTitle,
    showGridLines: options.showGridLines,
    plot: parts.join("")
  });
}

export function renderBarSvg(rows, options = {}) {
  if (rows.length === 0) return renderEmptyPlot(options.title || "Bar plot", ["No bar plot data were available."], options);
  const width = 940;
  const style = makePublicationPlotStyle(width, 560, options);
  const layout = applyPlotHeaderLayout({
    width,
    height: 560,
    margin: { top: 68, right: options.showLegend ? 150 : 34, bottom: 96, left: 78 },
    publicationWidthMm: options.publicationWidthMm,
    showTitle: options.showTitle
  });
  const { height, margin } = layout;
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const categories = [...new Set(rows.map((row) => row.category))];
  const groups = [...new Set(rows.map((row) => row.group || "Data"))];
  const minValue = Math.min(0, ...rows.map(row => row.value));
  const maxValue = Math.max(0, ...rows.map(row => row.value));
  const [yMin, yMax] = applyAxisLimits([minValue, minValue === maxValue ? 1 : maxValue], options, "y");
  const yTicks = scatterTicks(yMin, yMax);
  const toY = value => scatterScale(clamp(value, yMin, yMax), yMin, yMax, plotHeight, 0);
  const zeroY = toY(0);
  const clipped = rows.filter(row => row.value < yMin || row.value > yMax).length;
  if (clipped) options.warnings?.push(`Display limits clip ${clipped} bar value(s); the result table retains their original values.`);
  const categoryWidth = plotWidth / Math.max(1, categories.length);
  const tickStride = categoryTickStride(categories, categoryWidth, style.bodyFontSize);
  const groupWidth = categoryWidth * 0.78;
  const seriesWidth = groupWidth / groups.length;
  const keys = rows.map(row => JSON.stringify([row.category, row.group || "Data"]));
  const multiplicity = new Map();
  const used = new Map();
  for (const key of keys) multiplicity.set(key, (multiplicity.get(key) ?? 0) + 1);
  if (multiplicity.size < rows.length) options.warnings?.push("Repeated category and group combinations are drawn side by side in input order.");
  const parts = [
    plotCategoryPatternDefs(groups.length),
    `<g transform="translate(${margin.left} ${margin.top})">`,
    ...yTicks.map((tick) => {
      const y = toY(tick);
      return renderNumericYTick({ y, plotWidth, label: niceNumber(tick), style });
    }),
    `<line class="axis" x1="0" x2="${plotWidth}" y1="${zeroY}" y2="${zeroY}"/>`,
    `<line class="axis" x1="0" x2="0" y1="0" y2="${plotHeight}"/>`,
    ...categories.map((category, categoryIndex) => {
      if (categoryIndex % tickStride) return "";
      const x = categoryIndex * categoryWidth + categoryWidth / 2;
      const label = category.length > 14 ? `${category.slice(0, 13)}...` : category;
      return renderAngledCategoryTick({ x, plotHeight, label, title: category });
    }),
    ...rows.map((row, index) => {
      const categoryIndex = categories.indexOf(row.category);
      const groupIndex = groups.indexOf(row.group || "Data");
      const key = keys[index];
      const barWidth = seriesWidth / multiplicity.get(key);
      const ordinal = used.get(key) ?? 0;
      used.set(key, ordinal + 1);
      const x = categoryIndex * categoryWidth + (categoryWidth - groupWidth) / 2 + groupIndex * seriesWidth + ordinal * barWidth;
      const y = toY(row.value);
      const color = plotCategoryStyle(groupIndex).fill;
      return `<rect class="category-value-bar" data-sms3-inspection-highlight="shade" x="${x.toFixed(2)}" y="${Math.min(y, zeroY).toFixed(2)}" width="${(barWidth - Math.min(2, barWidth * 0.1)).toFixed(4)}" height="${Math.abs(zeroY - y).toFixed(2)}" fill="${color}" fill-opacity="0.82"><title>${escapeXml(`${row.category}${row.group ? ` / ${row.group}` : ""}: ${row.value}`)}</title></rect>`;
    }),
    "</g>"
  ];
  let legendBottom = 0;
  if (options.showLegend) {
    const lineHeight = Math.ceil(style.bodyFontSize * 1.3);
    const x = width - 112;
    let y = margin.top + lineHeight;
    const shown = groups.slice(0, 96);
    for (const [index, group] of shown.entries()) {
      const {text, lines} = wrappedLegendText(group, x, style.bodyFontSize, lineHeight);
      parts.push(`<g data-bar-legend="true"><title>${escapeXml(group)}</title><rect x="${x - 16}" y="${y - 10}" width="10" height="10" fill="${plotCategoryStyle(index).fill}"/><text class="legend" x="${x}" y="${y}">${text}</text></g>`);
      y += Math.max(20, lineHeight * Math.max(1, lines.length) + 4);
    }
    if (shown.length < groups.length) {
      const omitted = groups.length - shown.length;
      options.warnings?.push(`The bar legend omits ${omitted} groups. Inspect bar labels or the result table for full identities.`);
      parts.push(`<text class="legend" x="${width - 145}" y="${y}">+${omitted} groups</text>`);
    }
    legendBottom = y + lineHeight;
  }
  return renderBaseSvg({
    title: options.title,
    width,
    height: Math.max(height, legendBottom),
    axisLabelHeight: height,
    xLabel: options.xLabel,
    yLabel: options.yLabel,
    publicationWidthMm: options.publicationWidthMm,
    showTitle: options.showTitle,
    showGridLines: options.showGridLines,
    plot: parts.join("")
  });
}

export function renderBoxSvg(rows, outliers = [], options = {}) {
  if (rows.length === 0) return renderEmptyPlot(options.title || "Box plot", ["No box plot data were available."], options);
  const width = 900;
  const style = makePublicationPlotStyle(width, 560, options);
  const layout = applyPlotHeaderLayout({
    width,
    height: 560,
    margin: { top: 68, right: 34, bottom: 94, left: 78 },
    publicationWidthMm: options.publicationWidthMm,
    showTitle: options.showTitle
  });
  const { height, margin } = layout;
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const bounds = rows.flatMap(row => [{y:row.min}, {y:row.max}]);
  const [yMin, yMax] = scatterDomain(bounds, "y", options);
  const yTicks = scatterTicks(yMin, yMax);
  const groupWidth = plotWidth / Math.max(1, rows.length);
  const clipId = `box-clip-${Math.round(plotWidth)}-${Math.round(plotHeight)}`;
  const visible = value => value >= yMin && value <= yMax;
  const toY = value => clamp(scatterScale(value, yMin, yMax, plotHeight, 0), -plotHeight, 2 * plotHeight);
  if (rows.some(row => !visible(row.min) || !visible(row.max))) options.warnings?.push("Display limits clip box-plot measurements; summaries retain all observations.");
  const tickStride = categoryTickStride(rows.map(row => row.group), groupWidth, style.bodyFontSize);
  const boxWidth = Math.min(56, groupWidth * 0.48);
  const points = options.points ?? [];
  const pointJitter = Math.min(24, boxWidth * 0.42, groupWidth * 0.18);
  const jitterOffset = (point) => {
    const seed = `${point.group}:${point.index}:${point.value}`;
    let hash = 0;
    for (let index = 0; index < seed.length; index += 1) {
      hash = (hash * 31 + seed.charCodeAt(index)) >>> 0;
    }
    return ((hash % 1000) / 999 - 0.5) * 2 * pointJitter;
  };
  const pointRows = annotatePointCrowding(points.flatMap((point) => {
    const index = rows.findIndex((row) => row.group === point.group);
    if (index < 0 || !visible(point.value)) return [];
    return [{
      ...point,
      plotX: index * groupWidth + groupWidth / 2 + jitterOffset(point),
      plotY: scatterScale(point.value, yMin, yMax, plotHeight, 0)
    }];
  }), {
    getX: (point) => point.plotX,
    getY: (point) => point.plotY,
    getValue: (point) => point.value
  });
  const sampleFact = pointSamplingFact({
    displayed: pointRows.length,
    total: options.totalPointCount,
    noun: "measurement dots",
    method: "group-stratified"
  });
  const parts = [
    `<g transform="translate(${margin.left} ${margin.top})">`,
    ...yTicks.map((tick) => {
      const y = scatterScale(tick, yMin, yMax, plotHeight, 0);
      return renderNumericYTick({ y, plotWidth, label: niceNumber(tick), style });
    }),
    `<line class="axis" x1="0" x2="${plotWidth}" y1="${plotHeight}" y2="${plotHeight}"/>`,
    `<line class="axis" x1="0" x2="0" y1="0" y2="${plotHeight}"/>`,
    ...rows.map((row, index) => {
      if (index % tickStride) return "";
      const x = (index + 0.5) * groupWidth;
      const label = row.group.length > 14 ? row.group.slice(0, 13) + "..." : row.group;
      return renderAngledCategoryTick({ x, plotHeight, label, title: row.group });
    }),
    `<defs><clipPath id="${clipId}"><rect width="${plotWidth}" height="${plotHeight}"/></clipPath></defs><g clip-path="url(#${clipId})">`,
    ...rows.map((row, index) => {
      const x = index * groupWidth + groupWidth / 2;
      const q1 = toY(row.q1);
      const q3 = toY(row.q3);
      const median = toY(row.median);
      const whiskerLow = toY(row.whisker_low);
      const whiskerHigh = toY(row.whisker_high);
      return [
        `<line x1="${x}" x2="${x}" y1="${whiskerHigh}" y2="${whiskerLow}" stroke="${SMS3_PLOT_THEME.axis}" stroke-width="${style.axisStrokeWidth}"/>`,
        `<line x1="${x - boxWidth / 3}" x2="${x + boxWidth / 3}" y1="${whiskerHigh}" y2="${whiskerHigh}" stroke="${SMS3_PLOT_THEME.axis}" stroke-width="${style.axisStrokeWidth}"/>`,
        `<line x1="${x - boxWidth / 3}" x2="${x + boxWidth / 3}" y1="${whiskerLow}" y2="${whiskerLow}" stroke="${SMS3_PLOT_THEME.axis}" stroke-width="${style.axisStrokeWidth}"/>`,
        `<rect class="box-summary" data-sms3-inspection-highlight="shade" x="${x - boxWidth / 2}" y="${Math.min(q1, q3)}" width="${boxWidth}" height="${Math.max(1, Math.abs(q3 - q1))}" fill="${SMS3_PLOT_THEME.selection}" fill-opacity="0.22" stroke="${SMS3_PLOT_THEME.selection}" stroke-width="${style.axisStrokeWidth}"><title>${escapeXml(`${row.group}: n=${row.count}, median=${row.median}`)}</title></rect>`,
        `<line x1="${x - boxWidth / 2}" x2="${x + boxWidth / 2}" y1="${median}" y2="${median}" stroke="${SMS3_PLOT_THEME.selection}" stroke-width="${style.dataStrokeWidth}"/>`
      ].join("");
    }),
    ...pointRows.map((point) => {
      const details = [`${point.group} measurement ${point.index}: ${point.value}`];
      const crowdingFact = pointCrowdingFact(point, { noun: "displayed measurement dots" });
      if (crowdingFact) details.push(crowdingFact);
      if (sampleFact) details.push(sampleFact);
      return `<circle class="box-measurement" data-sms3-inspection-highlight="shade" data-sms3-nearest-point="true" cx="${point.plotX.toFixed(2)}" cy="${point.plotY.toFixed(2)}" r="2.5" fill="${SMS3_PLOT_THEME.outline}" fill-opacity="0.42" stroke="${SMS3_PLOT_THEME.surface}" stroke-opacity="0.75" stroke-width="0.8"><title>${escapeXml(details.join("; "))}</title></circle>`;
    }),
    ...outliers.map((outlier) => {
      const index = rows.findIndex((row) => row.group === outlier.group);
      if (index < 0 || !visible(outlier.value)) return "";
      const x = index * groupWidth + groupWidth / 2;
      const y = scatterScale(outlier.value, yMin, yMax, plotHeight, 0);
      return `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="2.8" fill="${SMS3_PLOT_THEME.direction.positive}" fill-opacity="0.78"><title>${escapeXml(`${outlier.group} outlier: ${outlier.value}`)}</title></circle>`;
    }),
    "</g></g>"
  ];
  return renderBaseSvg({
    title: options.title,
    width,
    height,
    xLabel: options.xLabel,
    yLabel: options.yLabel,
    publicationWidthMm: options.publicationWidthMm,
    showTitle: options.showTitle,
    showGridLines: options.showGridLines,
    plot: parts.join("")
  });
}

export function renderViolinSvg(summaryRows, densityRows = [], options = {}) {
  if (summaryRows.length === 0) return renderEmptyPlot(options.title || "Violin plot", ["No violin plot data were available."], options);
  const width = 940;
  const style = makePublicationPlotStyle(width, 600, options);
  const points = options.points ?? [];
  const totalPointCount = Math.max(points.length, Number(options.totalPointCount) || 0);
  const dotDescription = totalPointCount > points.length
    ? `dots show a group-stratified sample of ${points.length.toLocaleString()} of ${totalPointCount.toLocaleString()} measurements.`
    : "dots show individual measurements.";
  const subtitle = `Width shows kernel density; vertical bar shows IQR; horizontal mark shows median; ${dotDescription}`;
  const layout = applyPlotHeaderLayout({
    width,
    height: 600,
    margin: { top: 86, right: 36, bottom: 104, left: 86 },
    subtitle,
    publicationWidthMm: options.publicationWidthMm,
    showTitle: options.showTitle
  });
  const { height, margin } = layout;
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const values = [
    ...summaryRows.flatMap((row) => [row.min, row.max]),
    ...densityRows.map((row) => row.value)
  ].filter((value) => Number.isFinite(value));
  const [yMin, yMax] = applyAxisLimits(extent(values), options, "y");
  const yTicks = scatterTicks(yMin, yMax);
  const clipId = "violin-data-clip";
  const visible = value => value >= yMin && value <= yMax;
  const toY = value => clamp(scatterScale(value, yMin, yMax, plotHeight, 0), -plotHeight, 2 * plotHeight);
  if (summaryRows.some(row => !visible(row.min) || !visible(row.max))) options.warnings?.push("Display limits clip violin measurements; summaries retain all observations.");
  const groupWidth = plotWidth / Math.max(1, summaryRows.length);
  const maxHalfWidth = Math.min(70, groupWidth * 0.36);
  const densityByGroup = new Map();
  for (const row of densityRows) {
    densityByGroup.set(row.group, [...(densityByGroup.get(row.group) ?? []), row]);
  }
  const jitterOffset = (point, limit) => {
    const seed = `${point.group}:${point.index}:${point.value}`;
    let hash = 0;
    for (let index = 0; index < seed.length; index += 1) {
      hash = (hash * 33 + seed.charCodeAt(index)) >>> 0;
    }
    return ((hash % 1000) / 999 - 0.5) * 2 * limit;
  };
  const summaryIndexByGroup = new Map(summaryRows.map((row, index) => [row.group, index]));
  const pointGeometry = annotatePointCrowding(points.flatMap((point) => {
    const index = summaryIndexByGroup.get(point.group);
    if (!Number.isInteger(index) || !visible(point.value)) return [];
    const centerX = index * groupWidth + groupWidth / 2;
    return [{
      ...point,
      x: centerX + jitterOffset(point, Math.min(24, maxHalfWidth * 0.38)),
      y: toY(point.value)
    }];
  }), {
    getX: (point) => point.x,
    getY: (point) => point.y,
    getValue: (point) => point.value
  });
  const parts = [
    `<g transform="translate(${margin.left} ${margin.top})">`,
    `<defs><clipPath id="${clipId}"><rect width="${plotWidth}" height="${plotHeight}"/></clipPath></defs>`,
    ...yTicks.map((tick) => {
      const y = toY(tick);
      return renderNumericYTick({ y, plotWidth, label: niceNumber(tick), style });
    }),
    `<line class="axis" x1="0" x2="${plotWidth}" y1="${plotHeight}" y2="${plotHeight}"/>`,
    `<line class="axis" x1="0" x2="0" y1="0" y2="${plotHeight}"/>`,
    ...summaryRows.map((row, index) => {
      const centerX = index * groupWidth + groupWidth / 2;
      const color = COLORS[index % COLORS.length];
      const density = (densityByGroup.get(row.group) ?? [])
        .slice()
        .sort((left, right) => left.value - right.value);
      // Omit sub-pixel tails without connecting separate modes across an empty interval.
      const peakWidth = Math.max(0, ...density.map(point => point.scaled_width * maxHalfWidth));
      const threshold = Math.min(0.6, peakWidth * 0.012);
      const paths = [];
      let left = [], right = [];
      const finishLobe = () => {
        if (left.length) paths.push(`M${left.join(" L")} L${right.reverse().join(" L")} Z`);
        left = [];
        right = [];
      };
      for (const [i, point] of density.entries()) {
        const halfWidth = point.scaled_width * maxHalfWidth;
        const y = toY(point.value);
        if (halfWidth <= threshold) {
          if (left.length) {
            left.push(`${centerX},${y}`);
            finishLobe();
          }
          continue;
        }
        if (!left.length && i > 0) left.push(`${centerX},${toY(density[i - 1].value)}`);
        left.push(`${centerX - halfWidth},${y}`);
        right.push(`${centerX + halfWidth},${y}`);
      }
      finishLobe();
      const path = paths.join(" ");
      const q1 = toY(row.q1);
      const q3 = toY(row.q3);
      const median = toY(row.median);
      const mean = toY(row.mean);
      const label = row.group.length > 14 ? `${row.group.slice(0, 13)}...` : row.group;
      return [
        `<g clip-path="url(#${clipId})">`,
        path ? `<path class="violin-density" d="${path}" fill="${color}" fill-opacity="0.22" stroke="${color}" stroke-width="1.6" stroke-linejoin="round"><title>${escapeXml(`${row.group}: n=${row.count}, median=${row.median}, bandwidth=${row.bandwidth}`)}</title></path>` : "",
        `<line x1="${centerX}" x2="${centerX}" y1="${q3}" y2="${q1}" stroke="${color}" stroke-width="7" stroke-linecap="round" stroke-opacity="0.72"/>`,
        `<line x1="${centerX - maxHalfWidth * 0.42}" x2="${centerX + maxHalfWidth * 0.42}" y1="${median}" y2="${median}" stroke="${SMS3_PLOT_THEME.outline}" stroke-width="${style.dataStrokeWidth}" stroke-linecap="round"/>`,
        `<path d="M${centerX},${mean - 5} L${centerX + 5},${mean} L${centerX},${mean + 5} L${centerX - 5},${mean} Z" fill="${SMS3_PLOT_THEME.surface}" stroke="${color}" stroke-width="${style.axisStrokeWidth}"><title>${escapeXml(`${row.group} mean: ${row.mean}`)}</title></path>`,
        "</g>",
        renderAngledCategoryTick({ x: centerX, plotHeight, label, title: row.group })
      ].join("");
    }),
    `<g clip-path="url(#${clipId})">`,
    ...pointGeometry.map((point) => {
      const nearby = point.inspectionCrowding;
      const details = [`${point.group} measurement ${point.index}: ${point.value}`];
      if (point.pointLabel) details.push(`${point.pointLabelName || "Label"}: ${point.pointLabel}`);
      if (Number.isInteger(point.sourceRow)) details.push(`input data row ${point.sourceRow}`);
      if (nearby?.count > 1) {
        const nearbyValues = nearby.min === nearby.max
          ? `value ${niceNumber(nearby.min)}`
          : `values ${niceNumber(nearby.min)}–${niceNumber(nearby.max)}`;
        details.push(`nearest of ${nearby.count.toLocaleString()} displayed dots in this dense area; nearby ${nearbyValues}`);
      }
      if (totalPointCount > points.length) {
        details.push(`displayed dots are a group-stratified sample of ${points.length.toLocaleString()} of ${totalPointCount.toLocaleString()} measurements`);
      }
      return `<circle data-sms3-nearest-point="true" cx="${point.x.toFixed(2)}" cy="${point.y.toFixed(2)}" r="2.4" fill="${SMS3_PLOT_THEME.outline}" fill-opacity="0.42" stroke="${SMS3_PLOT_THEME.surface}" stroke-opacity="0.75" stroke-width="0.8"><title>${escapeXml(details.join("; "))}</title></circle>`;
    }),
    "</g></g>"
  ];
  return renderBaseSvg({
    title: options.title,
    width,
    height,
    xLabel: options.xLabel,
    yLabel: options.yLabel,
    subtitle,
    publicationWidthMm: options.publicationWidthMm,
    showTitle: options.showTitle,
    showGridLines: options.showGridLines,
    plot: parts.join("")
  });
}

export function renderHeatmapSvg(rows, options = {}) {
  if (rows.length === 0) return renderEmptyPlot(options.title || "Heatmap", ["No heatmap data were available."], options);
  const xValues = [...new Set(rows.map((row) => row.x))];
  const yValues = [...new Set(rows.map((row) => row.y))];
  const maxXLabelWidth = Math.max(...xValues.map((value) => plotTextWidthEstimate(value, 11)), 40);
  const maxYLabelWidth = Math.max(...yValues.map((value) => plotTextWidthEstimate(value, 11)), 48);
  const values = rows.map((row) => row.value).filter((value) => Number.isFinite(value));
  const colorScale = normalizePlotColorScale(options.colorScale);
  const [min, max] = plotColorDomain(options.colorDomain ?? [Math.min(...values), Math.max(...values)], colorScale);
  const marginLeft = Math.min(260, Math.max(148, Math.ceil(maxYLabelWidth + 46)));
  const marginBottom = Math.min(150, Math.max(104, Math.ceil(maxXLabelWidth * 0.64 + 58)));
  const rawLegendTitle = String(options.valueLabel || "Value");
  const legendTitle = rawLegendTitle.length > 18
    ? `${rawLegendTitle.slice(0, 17)}...`
    : rawLegendTitle;
  const legendBarWidth = HEATMAP_LEGEND_BAR_WIDTH;
  const legendLabelGap = HEATMAP_LEGEND_LABEL_GAP;
  const legendLabelWidth = Math.max(plotTextWidthEstimate(niceNumber(min), 11), plotTextWidthEstimate(niceNumber(max), 11), 24);
  const legendTitleWidth = Math.max(plotTextWidthEstimate(legendTitle, 12), legendBarWidth + legendLabelGap + legendLabelWidth);
  const legendGutter = HEATMAP_LEGEND_GUTTER;
  const marginRight = Math.max(160, Math.ceil(legendGutter + legendTitleWidth + 16));
  const width = 920;
  const layout = applyPlotHeaderLayout({
    width,
    height: 600,
    margin: { top: 68, right: marginRight, bottom: marginBottom, left: marginLeft },
    publicationWidthMm: options.publicationWidthMm,
    showTitle: options.showTitle
  });
  const { height, margin } = layout;
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const cellWidth = plotWidth / Math.max(1, xValues.length);
  const cellHeight = plotHeight / Math.max(1, yValues.length);
  const legendLayout = heatmapLegendLayout({
    matrixX: margin.left,
    matrixY: margin.top,
    matrixWidth: plotWidth,
    matrixHeight: plotHeight
  });
  const legendHeight = legendLayout.height;
  const legendX = legendLayout.x;
  const rowByCell = new Map(rows.map((row) => [`${row.x}\u0000${row.y}`, row]));
  const parts = [
    `<g transform="translate(${margin.left} ${margin.top})">`,
    `<rect data-heatmap-matrix="true" x="0" y="0" width="${plotWidth}" height="${plotHeight}" fill="${SMS3_PLOT_THEME.surfaceMuted}" stroke="${SMS3_PLOT_THEME.missingOutline}"/>`,
    ...yValues.flatMap((yValue, yIndex) => xValues.map((xValue, xIndex) => {
      const row = rowByCell.get(`${xValue}\u0000${yValue}`);
      const x = xIndex * cellWidth;
      const y = yIndex * cellHeight;
      const color = row ? plotValueColor(row.value, [min, max], colorScale) : SMS3_PLOT_THEME.missing;
      const valueText = Number.isFinite(row?.value) ? niceNumber(row.value) : "n/a";
      const countText = row && options.countLabel ? `, ${options.countLabel}=${row.count}` : "";
      const title = row ? `${row.x} / ${row.y}: ${valueText}${countText}` : `${xValue} / ${yValue}: missing`;
      return `<rect data-sms3-inspection-highlight="shade" x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${Math.max(1, cellWidth).toFixed(2)}" height="${Math.max(1, cellHeight).toFixed(2)}" fill="${color}" stroke="${SMS3_PLOT_THEME.surface}" stroke-width="1"><title>${escapeXml(title)}</title></rect>`;
    })),
    ...xValues.map((value, index) => {
      const x = index * cellWidth + cellWidth / 2;
      const label = value.length > 14 ? `${value.slice(0, 13)}...` : value;
      return renderAngledCategoryTick({ x, plotHeight, label, title: value, angle: -34 });
    }),
    ...yValues.map((value, index) => {
      const y = index * cellHeight + cellHeight / 2 + 4;
      const label = value.length > 18 ? `${value.slice(0, 17)}...` : value;
      return `<text class="tick" x="-10" y="${y}" text-anchor="end">${escapeXml(label)}<title>${escapeXml(value)}</title></text>`;
    }),
    `<line class="axis" x1="0" x2="${plotWidth}" y1="${plotHeight}" y2="${plotHeight}"/>`,
    `<line class="axis" x1="0" x2="0" y1="0" y2="${plotHeight}"/>`,
    "</g>",
    `<g data-heatmap-legend="true" transform="translate(${legendX.toFixed(2)} ${legendLayout.y.toFixed(2)})">`,
    renderHeatmapLegendRamp({
      x: 0,
      y: 0,
      width: legendBarWidth,
      height: legendHeight,
      colorAt: (fraction) => plotLegendColor(fraction, [min, max], colorScale)
    }),
    `<text class="legend" data-heatmap-legend-title="true" x="0" y="-18" text-anchor="start">${escapeXml(legendTitle)}</text>`,
    `<text class="tick" data-heatmap-legend-label="max" x="${legendBarWidth + legendLabelGap}" y="0" dominant-baseline="middle">${escapeXml(niceNumber(max))}</text>`,
    ...(colorScale === "blue-orange" ? [`<text class="tick" data-heatmap-legend-label="zero" x="${legendBarWidth + legendLabelGap}" y="${legendHeight / 2}" dominant-baseline="middle">0</text>`] : []),
    `<text class="tick" data-heatmap-legend-label="min" x="${legendBarWidth + legendLabelGap}" y="${legendHeight}" dominant-baseline="middle">${escapeXml(niceNumber(min))}</text>`,
    "</g>"
  ];
  return renderBaseSvg({
    title: options.title,
    width,
    height,
    xLabel: options.xLabel,
    yLabel: options.yLabel,
    plotKind: "heatmap",
    publicationWidthMm: options.publicationWidthMm,
    showTitle: options.showTitle,
    plot: parts.join("")
  });
}

export function plotRowsToTsv(columns, rows) {
  return [
    columns.map((column) => column.id).join("\t"),
    ...rows.map((row) => columns.map((column) => String(row[column.id] ?? "").replace(/\t/g, " ")).join("\t"))
  ].join("\n");
}

// Reuse the existing numeric-axis rules in sequence profile plots.
export { extent as plotNumericExtent, applyAxisLimits };
