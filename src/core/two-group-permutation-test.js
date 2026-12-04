import { isolateSvgStyles } from "./svg-style-scope.js";
import { resolveRandom, randomInteger } from "./random-sequence.js";
import { exportDelimitedTable, findColumn, parseDelimitedTable } from "./table.js";
import { escapeXml } from "./plot-renderer.js";
import { binaryScale, chooseTwoStatisticsGroups, explicitStatisticsColumn, isNumericStatisticsColumn, parseStatisticsNumber, sumAndMean } from "./statistics-utils.js";
import { effectiveToolLimit } from "./tool-limit-policy.js";
import {
  makePublicationPlotStyle,
  publicationPlotCss,
  publicationSvgAttributes,
  SMS3_PLOT_THEME
} from "./publication-plot-style.js";

export const permutationTestResultColumns = [
  { id: "test", label: "Test", type: "string" },
  { id: "value_column", label: "Value column", type: "string" },
  { id: "group_column", label: "Group column", type: "string" },
  { id: "group_a", label: "Group A", type: "string" },
  { id: "group_b", label: "Group B", type: "string" },
  { id: "n_a", label: "n A", type: "number" },
  { id: "n_b", label: "n B", type: "number" },
  { id: "statistic_name", label: "Statistic", type: "string" },
  { id: "observed_statistic", label: "Observed statistic", type: "number" },
  { id: "permutations", label: "Permutations", type: "number" },
  { id: "p_value", label: "p value", type: "number" },
  { id: "method", label: "Method", type: "string" },
  { id: "seed", label: "Seed", type: "string" },
  { id: "interpretation", label: "Interpretation", type: "string" }
];

export const permutationNullDistributionColumns = [
  { id: "permutation", label: "Permutation", type: "number" },
  { id: "statistic", label: "Statistic", type: "number" }
];

function asNumber(value) {
  return parseStatisticsNumber(value);
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function statistic(valuesA, valuesB, statisticName) {
  if (statisticName === "median-difference") {
    return median(valuesA) - median(valuesB);
  }
  return sumAndMean(valuesA).mean - sumAndMean(valuesB).mean;
}

function numericGroups(table, valueColumn, groupColumn) {
  const groups = new Map();
  let skipped = 0;
  for (const row of table.rows) {
    const group = String(row[groupColumn.id] ?? "").trim();
    const value = asNumber(row[valueColumn.id]);
    if (!group || value === null) {
      skipped += 1;
      continue;
    }
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(value);
  }
  return { groups, skipped };
}

function combinationCount(n, k) {
  if (k < 0 || k > n) return 0;
  const effective = Math.min(k, n - k);
  let result = 1;
  for (let index = 1; index <= effective; index += 1) {
    result = (result * (n - effective + index)) / index;
    if (result > Number.MAX_SAFE_INTEGER) return Number.POSITIVE_INFINITY;
  }
  return Math.round(result);
}

function* combinations(n, k) {
  const indexes = Array.from({ length: k }, (_, i) => i);
  while (true) {
    yield indexes;
    let i = k - 1;
    while (i >= 0 && indexes[i] === n - k + i) i -= 1;
    if (i < 0) return;
    indexes[i] += 1;
    for (let j = i + 1; j < k; j += 1) indexes[j] = indexes[j - 1] + 1;
  }
}

function splitByIndexes(values, indexes, groupSize) {
  const selected = new Set(indexes);
  const left = [];
  const right = [];
  for (let index = 0; index < values.length; index += 1) {
    (selected.has(index) && left.length < groupSize ? left : right).push(values[index]);
  }
  return [left, right];
}

function shuffledIndexes(count, selectedCount, random) {
  const indexes = Array.from({ length: count }, (_, index) => index);
  for (let index = indexes.length - 1; index > 0; index -= 1) {
    const swap = randomInteger(random, index + 1);
    [indexes[index], indexes[swap]] = [indexes[swap], indexes[index]];
  }
  return indexes.slice(0, selectedCount);
}

function round(value, digits = 6) {
  if (!Number.isFinite(value)) return "";
  const rounded = Number(value.toFixed(digits));
  return rounded === 0 && value !== 0 ? Number(value.toPrecision(digits)) : rounded;
}

function niceCountStep(maxCount, targetTickCount = 4) {
  const roughStep = Math.max(1, maxCount / targetTickCount);
  const magnitude = 10 ** Math.floor(Math.log10(roughStep));
  const normalized = roughStep / magnitude;
  const factor = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return factor * magnitude;
}

function countAxis(maxCount) {
  const upper = Math.max(1, Math.ceil(maxCount));
  const step = niceCountStep(upper);
  const niceUpper = Math.ceil(upper / step) * step;
  const ticks = [];
  for (let value = 0; value <= niceUpper; value += step) {
    ticks.push(value);
  }
  return { upper: niceUpper, ticks };
}

function makeHistogram(...args) {
  return isolateSvgStyles(makeHistogramUnscoped(...args));
}

function makeHistogramUnscoped(values, observed, unit = 1, title = "Permutation null distribution") {
  const width = 760;
  const height = 450;
  const margin = { top: 94, right: 34, bottom: 66, left: 78 };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const finite = values.filter(Number.isFinite);
  if (finite.length === 0) {
    const emptyStyle = makePublicationPlotStyle(width, height);
    return `<svg xmlns="http://www.w3.org/2000/svg" ${publicationSvgAttributes(emptyStyle)} viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(title)}" data-sms3-publication-theme="default" data-grid-lines="hidden"><style>${publicationPlotCss(emptyStyle)}</style><rect width="${width}" height="${height}" fill="${SMS3_PLOT_THEME.surface}"/><text class="title" x="24" y="40">${escapeXml(title)}</text><text class="note" x="24" y="80">No permutation values were available.</text></svg>`;
  }
  const style = makePublicationPlotStyle(width, height);
  let rawMin = finite.reduce((min, value) => Math.min(min, value), observed);
  let rawMax = finite.reduce((max, value) => Math.max(max, value), observed);
  let min = rawMin;
  let max = rawMax;
  if (min === max) {
    min -= 0.5;
    max += 0.5;
    rawMin = min;
    rawMax = max;
  }
  const domainPadding = (max - min) * 0.05;
  min -= domainPadding;
  max += domainPadding;
  const binCount = Math.max(8, Math.min(40, Math.ceil(Math.sqrt(finite.length))));
  const binWidth = (max - min) / binCount || 1;
  const bins = Array.from({ length: binCount }, (_, index) => ({
    start: min + index * binWidth,
    end: min + (index + 1) * binWidth,
    count: 0
  }));
  for (const value of finite) {
    const binIndex = Math.max(0, Math.min(binCount - 1, Math.floor((value - min) / binWidth)));
    bins[binIndex].count += 1;
  }
  const maxCount = Math.max(1, ...bins.map((bin) => bin.count));
  const yAxis = countAxis(maxCount);
  const x = (value) => margin.left + ((value - min) / (max - min)) * plotWidth;
  const y = (count) => margin.top + plotHeight - (count / yAxis.upper) * plotHeight;
  const observedX = x(observed);
  const bars = bins.map((bin) => {
    const x1 = x(bin.start);
    const x2 = x(bin.end);
    const barY = y(bin.count);
    return `<rect class="permutation-histogram-bar" data-sms3-inspection-highlight="shade" x="${x1.toFixed(2)}" y="${barY.toFixed(2)}" width="${Math.max(1, x2 - x1 - 1).toFixed(2)}" height="${(margin.top + plotHeight - barY).toFixed(2)}" fill="${SMS3_PLOT_THEME.categorical[4]}"><title>${escapeXml(`${round(bin.start * unit, 4)} to ${round(bin.end * unit, 4)}: ${bin.count} permuted statistic${bin.count === 1 ? "" : "s"}`)}</title></rect>`;
  }).join("");
  const ticks = Array.from({ length: 5 }, (_, index) => rawMin + ((rawMax - rawMin) * index) / 4);
  const tickMarks = ticks.map((tick) => {
    const tickX = x(tick);
    return `<line class="axis-tick" x1="${tickX.toFixed(2)}" y1="${margin.top + plotHeight}" x2="${tickX.toFixed(2)}" y2="${margin.top + plotHeight + style.tickLength}"/><text class="tick" x="${tickX.toFixed(2)}" y="${margin.top + plotHeight + style.tickLength + style.bodyFontSize + 4}" text-anchor="middle">${escapeXml(round(tick * unit, 3))}</text>`;
  }).join("");
  const yTickMarks = yAxis.ticks.map((tick) => {
    const tickY = y(tick);
    return `<line class="axis-tick" x1="${margin.left - style.tickLength}" y1="${tickY.toFixed(2)}" x2="${margin.left}" y2="${tickY.toFixed(2)}"/><text class="tick" data-y-axis-tick="true" x="${margin.left - style.tickLength - 6}" y="${(tickY + style.bodyFontSize * 0.34).toFixed(2)}" text-anchor="end">${tick}</text>`;
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" ${publicationSvgAttributes(style)} viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(title)}" data-plot-renderer="sms3" data-sms3-plot-kind="permutation-histogram" data-sms3-publication-theme="default" data-grid-lines="hidden">
  <style>${publicationPlotCss(style)}.observed{stroke:${SMS3_PLOT_THEME.categorical[1]};fill:${SMS3_PLOT_THEME.categorical[1]}}</style>
  <rect width="${width}" height="${height}" fill="${SMS3_PLOT_THEME.surface}"/>
  <text class="title" x="24" y="32">${escapeXml(title)}</text>
  <text class="note" x="24" y="52">Bars show permuted statistics; the orange marker shows the observed statistic.</text>
  ${yTickMarks}
  <line class="axis" x1="${margin.left}" y1="${margin.top + plotHeight}" x2="${margin.left + plotWidth}" y2="${margin.top + plotHeight}"/>
  <line class="axis" x1="${margin.left}" y1="${margin.top}" x2="${margin.left}" y2="${margin.top + plotHeight}"/>
  ${bars}
  <line class="observed" data-observed-statistic-marker="true" x1="${observedX.toFixed(2)}" y1="${margin.top}" x2="${observedX.toFixed(2)}" y2="${margin.top + plotHeight}" stroke-width="${style.dataStrokeWidth}"><title>${escapeXml(`Observed statistic: ${round(observed * unit, 6)}`)}</title></line>
  <text class="tick observed" x="${observedX.toFixed(2)}" y="${margin.top - 8}" text-anchor="middle">observed</text>
  ${tickMarks}
  <text class="label" x="${margin.left + plotWidth / 2}" y="${height - 16}" text-anchor="middle">Permuted statistic</text>
  <text class="label" x="18" y="${margin.top + plotHeight / 2}" transform="rotate(-90 18 ${margin.top + plotHeight / 2})" text-anchor="middle">Count</text>
</svg>`;
}

function makeReport(result) {
  if (!result.resultRow) {
    return [
      "Two-group permutation test",
      "No permutation test result was calculated.",
      ...result.warnings.map((warning) => `Warning: ${warning}`)
    ].join("\n") + "\n";
  }
  const row = result.resultRow;
  return [
    "Two-group permutation test",
    `Value column: ${row.value_column}`,
    `Group column: ${row.group_column}`,
    `Groups: ${row.group_a} (n=${row.n_a}) vs ${row.group_b} (n=${row.n_b})`,
    `Statistic: ${row.statistic_name}`,
    `Observed statistic: ${round(row.observed_statistic)}`,
    `Permutations: ${row.permutations}`,
    `P value: ${row.p_value}`,
    `Method: ${row.method}`,
    `Seed: ${row.seed}`,
    `Interpretation: ${row.interpretation}`,
    ...result.warnings.map((warning) => `Warning: ${warning}`)
  ].join("\n") + "\n";
}

export function runTwoGroupPermutationTest(input, options = {}, context = {}) {
  const warnings = [];
  const table = parseDelimitedTable(input, {
    delimiter: options.delimiter ?? "auto",
    hasHeader: options.hasHeader !== false
  });
  warnings.push(...table.warnings);
  const valueColumn =
    explicitStatisticsColumn(table.columns, options.valueColumn, "Value") ??
    findColumn(table.columns, "value") ??
    table.columns.find((column) => isNumericStatisticsColumn(table.rows, column.id));
  const groupColumn =
    explicitStatisticsColumn(table.columns, options.groupColumn, "Group") ??
    findColumn(table.columns, "group") ??
    findColumn(table.columns, "treatment") ??
    table.columns.find((column) => column.id !== valueColumn?.id && column.type !== "number");
  if (!valueColumn || !groupColumn) {
    warnings.push("A numeric value column and a group column are required.");
    return { table, warnings, resultRows: [], nullRows: [], report: makeReport({ warnings }), svg: makeHistogram([], 0) };
  }
  const grouped = numericGroups(table, valueColumn, groupColumn);
  if (grouped.skipped > 0) {
    warnings.push(`Skipped ${grouped.skipped} row(s) with missing group labels or nonnumeric values.`);
  }
  const { groupA, groupB } = chooseTwoStatisticsGroups(grouped.groups, options);
  const valuesA = grouped.groups.get(groupA) ?? [];
  const valuesB = grouped.groups.get(groupB) ?? [];
  if (valuesA.length < 1 || valuesB.length < 1) {
    warnings.push("Two groups with at least one numeric observation each are required.");
    return { table, warnings, resultRows: [], nullRows: [], report: makeReport({ warnings }), svg: makeHistogram([], 0) };
  }
  const statisticName = options.statistic === "median-difference" ? "median difference" : "mean difference";
  const statisticId = options.statistic === "median-difference" ? "median-difference" : "mean-difference";
  // A common change of origin and units preserves all label permutations.
  const raw = [...valuesA, ...valuesB];
  const unit = binaryScale(raw);
  let min = Infinity;
  let max = -Infinity;
  for (const value of raw) {
    min = Math.min(min, value);
    max = Math.max(max, value);
  }
  const origin = (min > 0 ? min : max < 0 ? max : 0) / unit;
  const combined = raw.map(value => value / unit - origin);
  const observed = statistic(combined.slice(0, valuesA.length), combined.slice(valuesA.length), statisticId);
  const groupSize = valuesA.length;
  const possible = combinationCount(combined.length, groupSize);
  const maxExact = effectiveToolLimit(options, "maxExactPermutations", Math.max(1, Number.parseInt(options.maxExactPermutations ?? 10000, 10) || 10000));
  const requestedIterations = Math.max(1, Math.min(100000, Number.parseInt(options.iterations ?? 5000, 10) || 5000));
  const useExact = possible <= maxExact;
  const { seed, random } = resolveRandom(options);
  const nullValues = [];
  if (useExact) {
    let index = 0;
    for (const selected of combinations(combined.length, groupSize)) {
      const [left, right] = splitByIndexes(combined, selected, groupSize);
      nullValues.push(statistic(left, right, statisticId));
      index += 1;
      if ((index & 255) === 0) {
        context.throwIfCancelled?.();
      }
    }
  } else {
    for (let index = 0; index < requestedIterations; index += 1) {
      const selected = shuffledIndexes(combined.length, groupSize, random);
      const [left, right] = splitByIndexes(combined, selected, groupSize);
      nullValues.push(statistic(left, right, statisticId));
      if ((index & 511) === 0) {
        context.throwIfCancelled?.();
      }
    }
  }
  const restoreUnits = value => {
    const restored = value * unit;
    if (!Number.isFinite(restored) || (restored === 0 && value !== 0)) {
      throw new Error("A permutation statistic is outside the representable numeric range. Rescale the measurements and run the test again.");
    }
    return restored;
  };
  const observedInUnits = restoreUnits(observed);
  const nullInUnits = nullValues.map(restoreUnits);
  const observedMagnitude = Math.abs(observed);
  // Include numerical ties without imposing an absolute tolerance in the input's units.
  const cutoff = observedMagnitude - observedMagnitude * (8 * Number.EPSILON);
  const extreme = nullValues.filter((value) => Math.abs(value) >= cutoff).length;
  const pValue = useExact ? extreme / nullValues.length : (extreme + 1) / (nullValues.length + 1);
  const method = useExact ? "exact enumeration" : "seeded random permutation";
  const resultRow = {
    test: "Two-group permutation test",
    value_column: valueColumn.label,
    group_column: groupColumn.label,
    group_a: groupA,
    group_b: groupB,
    n_a: valuesA.length,
    n_b: valuesB.length,
    statistic_name: statisticName,
    observed_statistic: observedInUnits,
    permutations: nullValues.length,
    p_value: round(pValue),
    method,
    seed: useExact ? "" : seed,
    interpretation: pValue < 0.05
      ? "The permutation p value is below 0.05 for the selected groups."
      : "The permutation p value is not below 0.05 for the selected groups."
  };
  const nullRows = nullInUnits.map((value, index) => ({
    permutation: index + 1,
    statistic: value
  }));
  const result = {
    table,
    warnings,
    resultRow,
    resultRows: [resultRow],
    nullRows,
    report: "",
    svg: makeHistogram(nullValues, observed, unit)
  };
  result.report = makeReport(result);
  return result;
}

export function rowsToTsv(columns, rows) {
  return exportDelimitedTable(columns.map(column => ({ ...column, label: column.id })), rows, "\t");
}
