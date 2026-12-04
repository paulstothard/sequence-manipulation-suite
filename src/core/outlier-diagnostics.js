import { isolateSvgStyles } from "./svg-style-scope.js";
import "../vendor/d3/d3.min.js";
import { escapeXml } from "./plot-renderer.js";
import { annotatePointCrowding, pointCrowdingFact } from "./point-plot-inspection.js";
import { exportDelimitedTable, findColumnByLabel, parseDelimitedTable } from "./table.js";
import { applyAxisLimits } from "./plot-tools.js";
import {
  makePlotAxisLabel,
  makePublicationPlotStyle,
  publicationPlotCss,
  publicationSvgAttributes,
  SMS3_PLOT_THEME
} from "./publication-plot-style.js";
import {
  explicitStatisticsColumn,
  isNumericStatisticsColumn,
  parseStatisticsNumber
} from "./statistics-utils.js";

export const outlierDiagnosticsColumns = [
  { id: "label", label: "Label", type: "string" },
  { id: "group", label: "Group", type: "string" },
  { id: "value", label: "Value", type: "number" },
  { id: "z_score", label: "Z-score", type: "number" },
  { id: "modified_z_score", label: "Modified Z-score", type: "number" },
  { id: "lower_fence", label: "Lower IQR fence", type: "number" },
  { id: "upper_fence", label: "Upper IQR fence", type: "number" },
  { id: "iqr_outlier", label: "IQR outlier", type: "string" },
  { id: "z_outlier", label: "Z-score outlier", type: "string" },
  { id: "modified_z_outlier", label: "Modified Z outlier", type: "string" },
  { id: "methods_flagged", label: "Methods flagged", type: "string" }
];

export const outlierGroupSummaryColumns = [
  { id: "group", label: "Group", type: "string" },
  { id: "count", label: "Count", type: "number" },
  { id: "missing", label: "Missing", type: "number" },
  { id: "mean", label: "Mean", type: "number" },
  { id: "sd", label: "SD", type: "number" },
  { id: "median", label: "Median", type: "number" },
  { id: "mad", label: "MAD", type: "number" },
  { id: "q1", label: "Q1", type: "number" },
  { id: "q3", label: "Q3", type: "number" },
  { id: "iqr", label: "IQR", type: "number" },
  { id: "lower_fence", label: "Lower IQR fence", type: "number" },
  { id: "upper_fence", label: "Upper IQR fence", type: "number" },
  { id: "iqr_outliers", label: "IQR outliers", type: "number" },
  { id: "z_outliers", label: "Z-score outliers", type: "number" },
  { id: "modified_z_outliers", label: "Modified Z outliers", type: "number" },
  { id: "any_outliers", label: "Any-method outliers", type: "number" }
];

const COLORS = SMS3_PLOT_THEME.categorical;

function getD3() {
  return globalThis.d3 ?? null;
}

function numericValue(value) {
  return Number.isFinite(value) ? value : "";
}

function mean(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function sampleSd(values, valueMean = mean(values)) {
  if (values.length < 2) return Number.NaN;
  return Math.sqrt(values.reduce((sum, value) => sum + (value - valueMean) ** 2, 0) / (values.length - 1));
}

function quantile(sorted, probability) {
  if (sorted.length === 0) return Number.NaN;
  if (sorted.length === 1) return sorted[0];
  const index = (sorted.length - 1) * probability;
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  if (lower === upper) return sorted[lower];
  const weight = index - lower;
  return sorted[lower] < 0 && sorted[upper] > 0
    ? sorted[lower] * (1 - weight) + sorted[upper] * weight
    : sorted[lower] + (sorted[upper] - sorted[lower]) * weight;
}

function groupColor(group, groups) {
  return COLORS[Math.max(0, groups.indexOf(group)) % COLORS.length];
}

function asYesNo(value) {
  return value ? "yes" : "no";
}

function outlierThreshold(value, fallback) {
  if (value === null || value === undefined || String(value).trim() === "") return fallback;
  const number = Number(value);
  return Math.max(0, Number.isNaN(number) ? fallback : number);
}

function tableRowsToTsv(columns, rows) {
  return exportDelimitedTable(columns.map((column) => ({ ...column, label: column.id })), rows, "\t");
}

export function outlierRowsToTsv(columns, rows) {
  return tableRowsToTsv(columns, rows);
}

export function calculateOutlierDiagnostics(input, options = {}) {
  const table = parseDelimitedTable(input, {
    delimiter: options.delimiter ?? "auto",
    hasHeader: options.hasHeader !== false
  });
  const numericColumns = table.columns.filter((column) => isNumericStatisticsColumn(table.rows, column.id));
  const valueColumn = explicitStatisticsColumn(table.columns, options.valueColumn, "Value") ?? numericColumns[0];
  const groupColumn = typeof options.groupColumn === "string" && options.groupColumn.trim() === ""
    ? undefined
    : explicitStatisticsColumn(table.columns, options.groupColumn, "Group") ??
    findColumnByLabel(table.columns, "condition") ??
    findColumnByLabel(table.columns, "treatment") ??
    findColumnByLabel(table.columns, "group");
  const labelColumn =
    explicitStatisticsColumn(table.columns, options.labelColumn, "Label") ??
    findColumnByLabel(table.columns, "sample_id") ??
    findColumnByLabel(table.columns, "sample") ??
    table.columns[0];
  const iqrMultiplier = outlierThreshold(options.iqrMultiplier, 1.5);
  const zCutoff = outlierThreshold(options.zCutoff, 3);
  const modifiedZCutoff = outlierThreshold(options.modifiedZCutoff, 3.5);
  const warnings = [...table.warnings];
  if (!valueColumn) {
    warnings.push("A numeric value column is required for outlier diagnostics.");
    return { table, rows: [], summaries: [], warnings, valueColumn: null, groupColumn, labelColumn };
  }

  const grouped = new Map();
  let missing = 0;
  for (const [rowIndex, row] of table.rows.entries()) {
    const label = String(row[labelColumn?.id] ?? `Row ${rowIndex + 1}`).trim() || `Row ${rowIndex + 1}`;
    const group = groupColumn ? String(row[groupColumn.id] ?? "").trim() || "(blank)" : "All rows";
    const rawValue = row[valueColumn.id];
    const value = parseStatisticsNumber(rawValue);
    if (value === null) {
      missing += 1;
      if (!grouped.has(group)) grouped.set(group, { values: [], missing: 0, entries: [] });
      grouped.get(group).missing += 1;
      continue;
    }
    if (!grouped.has(group)) grouped.set(group, { values: [], missing: 0, entries: [] });
    const groupData = grouped.get(group);
    groupData.values.push(value);
    groupData.entries.push({ label, group, value, rowIndex });
  }
  if (missing > 0) {
    warnings.push(`Skipped ${missing} row(s) with missing or nonnumeric values in "${valueColumn.label}".`);
  }
  if (grouped.size === 0 || [...grouped.values()].every((group) => group.values.length === 0)) {
    warnings.push(`No numeric values were available in "${valueColumn.label}".`);
  }

  const rows = [];
  const summaries = [];
  for (const [group, groupData] of grouped.entries()) {
    const sorted = groupData.values.slice().sort((a, b) => a - b);
    if (sorted.length === 0) {
      summaries.push({
        group,
        count: 0,
        missing: groupData.missing,
        mean: "",
        sd: "",
        median: "",
        mad: "",
        q1: "",
        q3: "",
        iqr: "",
        lower_fence: "",
        upper_fence: "",
        iqr_outliers: 0,
        z_outliers: 0,
        modified_z_outliers: 0,
        any_outliers: 0
      });
      continue;
    }
    const maximum = Math.max(Math.abs(sorted[0]), Math.abs(sorted.at(-1)));
    const scale = maximum ? 2 ** Math.min(1023, Math.floor(Math.log2(maximum))) : 1;
    const scaledValues = sorted.map(value => value / scale);
    const scaledMean = mean(scaledValues);
    const scaledSd = sampleSd(scaledValues, scaledMean);
    const valueMean = scaledMean * scale;
    const sd = scaledSd * scale;
    const median = quantile(sorted, 0.5);
    const absoluteDeviations = sorted.map((value) => Math.abs(value - median)).sort((a, b) => a - b);
    const mad = quantile(absoluteDeviations, 0.5);
    const q1 = quantile(sorted, 0.25);
    const q3 = quantile(sorted, 0.75);
    const iqr = q3 - q1;
    const lowerFence = q1 - iqrMultiplier * iqr;
    const upperFence = q3 + iqrMultiplier * iqr;
    let iqrOutliers = 0;
    let zOutliers = 0;
    let modifiedZOutliers = 0;
    let anyOutliers = 0;
    if (sorted.length < 3) {
      warnings.push(`${group}: fewer than 3 numeric values; outlier diagnostics are shown but may not be reliable.`);
    }
    if (!Number.isFinite(scaledSd) || scaledSd === 0) {
      warnings.push(`${group}: zero or undefined sample SD; z-score outlier flags are reported as no for this group.`);
    }
    if (!Number.isFinite(mad) || mad === 0) {
      warnings.push(`${group}: zero or undefined MAD; modified Z-score outlier flags are reported as no for this group.`);
    }
    for (const entry of groupData.entries) {
      const zScore = scaledSd > 0 ? (entry.value / scale - scaledMean) / scaledSd : Number.NaN;
      // Iglewicz and Hoaglin's modified Z-score uses 0.6745 * (x - median) / MAD.
      const modifiedZScore = mad > 0 ? 0.6745 * (entry.value - median) / mad : Number.NaN;
      const iqrOutlier = entry.value < lowerFence || entry.value > upperFence;
      const zOutlier = Number.isFinite(zScore) && Math.abs(zScore) >= zCutoff;
      const modifiedZOutlier = Number.isFinite(modifiedZScore) && Math.abs(modifiedZScore) >= modifiedZCutoff;
      const flagged = [
        iqrOutlier ? "IQR" : "",
        zOutlier ? "z-score" : "",
        modifiedZOutlier ? "modified-z" : ""
      ].filter(Boolean);
      iqrOutliers += iqrOutlier ? 1 : 0;
      zOutliers += zOutlier ? 1 : 0;
      modifiedZOutliers += modifiedZOutlier ? 1 : 0;
      anyOutliers += flagged.length > 0 ? 1 : 0;
      rows.push({
        label: entry.label,
        group,
        value: numericValue(entry.value),
        z_score: numericValue(zScore),
        modified_z_score: numericValue(modifiedZScore),
        lower_fence: numericValue(lowerFence),
        upper_fence: numericValue(upperFence),
        iqr_outlier: asYesNo(iqrOutlier),
        z_outlier: asYesNo(zOutlier),
        modified_z_outlier: asYesNo(modifiedZOutlier),
        methods_flagged: flagged.join(",")
      });
    }
    summaries.push({
      group,
      count: sorted.length,
      missing: groupData.missing,
      mean: numericValue(valueMean),
      sd: numericValue(sd),
      median: numericValue(median),
      mad: numericValue(mad),
      q1: numericValue(q1),
      q3: numericValue(q3),
      iqr: numericValue(iqr),
      lower_fence: numericValue(lowerFence),
      upper_fence: numericValue(upperFence),
      iqr_outliers: iqrOutliers,
      z_outliers: zOutliers,
      modified_z_outliers: modifiedZOutliers,
      any_outliers: anyOutliers
    });
  }
  return {
    table,
    rows,
    summaries,
    warnings,
    valueColumn,
    groupColumn,
    labelColumn,
    options: { iqrMultiplier, zCutoff, modifiedZCutoff }
  };
}

export function makeOutlierDiagnosticsReport(result) {
  const valueLabel = result.valueColumn?.label ?? "selected value";
  return [
    "Outlier diagnostics",
    `Value column: ${valueLabel}`,
    `Groups analyzed: ${result.summaries.length}`,
    `Rows with numeric values: ${result.rows.length}`,
    `Method: IQR fences use Q1 - ${result.options?.iqrMultiplier ?? 1.5} * IQR and Q3 + ${result.options?.iqrMultiplier ?? 1.5} * IQR; z-score uses sample SD; modified Z-score uses 0.6745 * (x - median) / MAD.`,
    "",
    ...result.summaries.map((row) => `${row.group}: n=${row.count}, median=${row.median === "" ? "n/a" : row.median}, IQR outliers=${row.iqr_outliers}, z-score outliers=${row.z_outliers}, modified-Z outliers=${row.modified_z_outliers}, any=${row.any_outliers}`)
  ].join("\n").trimEnd() + "\n";
}

function niceNumber(value) {
  if (!Number.isFinite(value)) return "";
  const abs = Math.abs(value);
  if (abs >= 1000 || (abs > 0 && abs < 0.01)) return value.toExponential(2);
  return Number(value.toFixed(3)).toString();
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
  const pad = (max - min) * 0.08;
  return [min - pad, max + pad];
}

function scale(value, domainMin, domainMax, rangeMin, rangeMax) {
  const d3 = getD3();
  if (d3?.scaleLinear) {
    return d3.scaleLinear().domain([domainMin, domainMax]).range([rangeMin, rangeMax])(value);
  }
  return rangeMin + ((value - domainMin) / (domainMax - domainMin)) * (rangeMax - rangeMin);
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

function jitterOffset(seedText, limit) {
  let hash = 0;
  for (let index = 0; index < seedText.length; index += 1) {
    hash = (hash * 33 + seedText.charCodeAt(index)) >>> 0;
  }
  return ((hash % 1000) / 999 - 0.5) * 2 * limit;
}

export function renderOutlierDiagnosticsSvg(...args) {
  return isolateSvgStyles(renderOutlierDiagnosticsSvgUnscoped(...args));
}

function renderOutlierDiagnosticsSvgUnscoped(result, options = {}) {
  if (result.rows.length === 0) {
    const emptyStyle = makePublicationPlotStyle(760, 160);
    return [
      `<svg xmlns="http://www.w3.org/2000/svg" ${publicationSvgAttributes(emptyStyle)} viewBox="0 0 760 160" role="img" aria-label="Outlier diagnostics" data-plot-foundation="d3-outlier-plot-svg" data-plot-renderer="sms3-d3" data-sms3-publication-theme="default" data-grid-lines="hidden">`,
      `<style>${publicationPlotCss(emptyStyle)}</style>`,
      `<rect width="760" height="160" fill="${SMS3_PLOT_THEME.surface}"/>`,
      `<text class="title" x="28" y="42">Outlier diagnostics</text>`,
      `<text class="note" x="28" y="78">No numeric outlier data were available.</text>`,
      "</svg>"
    ].join("");
  }
  const width = 940;
  const height = 600;
  const style = makePublicationPlotStyle(width, height);
  const margin = { top: 76, right: 140, bottom: 96, left: 86 };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const groups = result.summaries.map((row) => row.group);
  const values = result.rows.map((row) => row.value).filter((value) => Number.isFinite(value));
  const [yMin, yMax] = applyAxisLimits(extent([
    ...values,
    ...result.summaries.flatMap((summary) => [summary.lower_fence, summary.upper_fence])
  ]), { ...options, warnings: result.warnings }, "y");
  const yTicks = makeAxisTicks(yMin, yMax).filter((tick) => tick >= yMin && tick <= yMax);
  const groupWidth = plotWidth / Math.max(1, groups.length);
  const title = options.title || "Outlier diagnostics";
  const yLabel = result.valueColumn?.label ?? "Value";
  const visibleRows = result.rows.filter((row) => row.value >= yMin && row.value <= yMax);
  const hiddenPointCount = result.rows.length - visibleRows.length;
  const pointRows = annotatePointCrowding(visibleRows.map((row) => {
    const groupIndex = groups.indexOf(row.group);
    const centerX = groupIndex * groupWidth + groupWidth / 2;
    return {
      ...row,
      plotX: centerX + jitterOffset(`${row.group}:${row.label}:${row.value}`, Math.min(32, groupWidth * 0.18)),
      plotY: scale(row.value, yMin, yMax, plotHeight, 0)
    };
  }), { getX: (row) => row.plotX, getY: (row) => row.plotY, getValue: (row) => row.value });
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" ${publicationSvgAttributes(style)} viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(title)}" data-plot-foundation="d3-outlier-plot-svg" data-plot-renderer="sms3-d3" data-sms3-publication-theme="default" data-grid-lines="hidden" data-outlier-y-min="${yMin}" data-outlier-y-max="${yMax}" data-outlier-hidden-count="${hiddenPointCount}">`,
    "<style>",
    publicationPlotCss(style),
    "</style>",
    `<rect width="${width}" height="${height}" fill="${SMS3_PLOT_THEME.surface}"/>`,
    `<text class="title" x="34" y="34">${escapeXml(title)}</text>`,
    ...(hiddenPointCount > 0 ? [`<text class="note" x="34" y="57">${hiddenPointCount} observations outside the display range; complete values remain in the tables.</text>`] : []),
    `<defs><clipPath id="outlier-data-clip"><rect x="0" y="0" width="${plotWidth}" height="${plotHeight}"/></clipPath></defs>`,
    `<g transform="translate(${margin.left} ${margin.top})">`,
    ...yTicks.map((tick) => {
      const y = scale(tick, yMin, yMax, plotHeight, 0);
      return `<line class="axis-tick" x1="${-style.tickLength}" x2="0" y1="${y}" y2="${y}"/><text class="tick" x="${-style.tickLength - 6}" y="${y + style.bodyFontSize * 0.34}" text-anchor="end">${escapeXml(niceNumber(tick))}</text>`;
    }),
    `<line class="axis" x1="0" x2="${plotWidth}" y1="${plotHeight}" y2="${plotHeight}"/>`,
    `<line class="axis" x1="0" x2="0" y1="0" y2="${plotHeight}"/>`,
    ...result.summaries.map((summary, index) => {
      const centerX = index * groupWidth + groupWidth / 2;
      const color = groupColor(summary.group, groups);
      const q1 = scale(summary.q1, yMin, yMax, plotHeight, 0);
      const q3 = scale(summary.q3, yMin, yMax, plotHeight, 0);
      const lower = scale(summary.lower_fence, yMin, yMax, plotHeight, 0);
      const upper = scale(summary.upper_fence, yMin, yMax, plotHeight, 0);
      const median = scale(summary.median, yMin, yMax, plotHeight, 0);
      const boxWidth = Math.min(62, groupWidth * 0.36);
      const label = summary.group.length > 14 ? `${summary.group.slice(0, 13)}...` : summary.group;
      const labelY = plotHeight + style.tickLength + style.bodyFontSize + 4;
      const estimatedLabelWidth = label.length * style.bodyFontSize * 0.58;
      const rotateLabel = estimatedLabelWidth > Math.max(36, groupWidth - 20);
      const labelTransform = rotateLabel
        ? ` transform="rotate(-28 ${centerX} ${labelY})"`
        : "";
      return [
        ...(summary.count > 0 ? [
        `<g clip-path="url(#outlier-data-clip)">`,
        `<line x1="${centerX}" x2="${centerX}" y1="${upper}" y2="${lower}" stroke="${color}" stroke-width="1.4" stroke-dasharray="4 4" stroke-opacity="0.7"><title>${escapeXml(`${summary.group} IQR fences`)}</title></line>`,
        `<rect x="${centerX - boxWidth / 2}" y="${Math.min(q1, q3)}" width="${boxWidth}" height="${Math.max(1, Math.abs(q3 - q1))}" fill="${color}" fill-opacity="0.14" stroke="${color}" stroke-width="1.2"/>`,
        `<line x1="${centerX - boxWidth / 2}" x2="${centerX + boxWidth / 2}" y1="${median}" y2="${median}" stroke="${color}" stroke-width="2.2"/>`,
        "</g>",
        ] : []),
        `<line class="axis-tick" x1="${centerX}" x2="${centerX}" y1="${plotHeight}" y2="${plotHeight + style.tickLength}"/>`,
        `<text class="tick" x="${centerX}" y="${labelY}" text-anchor="middle"${labelTransform}>${escapeXml(label)}<title>${escapeXml(summary.group)}${summary.count === 0 ? " (no numeric values)" : ""}</title></text>`
      ].join("");
    }),
    `<g clip-path="url(#outlier-data-clip)">`,
    ...pointRows.map((row) => {
      const flagged = row.methods_flagged !== "";
      const color = flagged ? SMS3_PLOT_THEME.categorical[1] : SMS3_PLOT_THEME.reference;
      const details = [`${row.label}: ${row.value}${flagged ? ` flagged by ${row.methods_flagged}` : ""}`];
      const crowdingFact = pointCrowdingFact(row, { noun: "displayed measurements" });
      if (crowdingFact) details.push(crowdingFact);
      return `<circle data-sms3-nearest-point="true" cx="${row.plotX.toFixed(2)}" cy="${row.plotY.toFixed(2)}" r="${flagged ? 5.2 : 3.4}" fill="${color}" fill-opacity="${flagged ? "0.88" : "0.5"}" stroke="${SMS3_PLOT_THEME.surface}" stroke-width="0.9"><title>${escapeXml(details.join("; "))}</title></circle>`;
    }),
    "</g>",
    "</g>",
    `<text class="label" x="${width / 2}" y="${height - 18}" text-anchor="middle">${escapeXml(makePlotAxisLabel(result.groupColumn?.label ?? "Group"))}</text>`,
    `<text class="label" transform="translate(18 ${height / 2}) rotate(-90)" text-anchor="middle">${escapeXml(makePlotAxisLabel(yLabel))}</text>`,
    `<circle cx="${width - 118}" cy="82" r="4.2" fill="${SMS3_PLOT_THEME.reference}" fill-opacity="0.5"/><text class="legend" x="${width - 106}" y="86">not flagged</text>`,
    `<circle cx="${width - 118}" cy="108" r="5.2" fill="${SMS3_PLOT_THEME.categorical[1]}" fill-opacity="0.88"/><text class="legend" x="${width - 106}" y="112">flagged</text>`,
    `<rect x="${width - 124}" y="130" width="12" height="12" fill="${SMS3_PLOT_THEME.categorical[0]}" fill-opacity="0.14" stroke="${SMS3_PLOT_THEME.categorical[0]}"/><text class="legend" x="${width - 106}" y="141">IQR band</text>`,
    "</svg>"
  ];
  return parts.join("");
}
