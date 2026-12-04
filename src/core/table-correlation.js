import { distinctColumnLabels, exportDelimitedTable, findColumnByLabel, parseColumnList, parseDelimitedTable } from "./table.js";
import { renderHeatmapSvg } from "./plot-tools.js";
import { isNumericStatisticsColumn, parseStatisticsNumber } from "./statistics-utils.js";

export const tableCorrelationColumns = [
  { id: "row_column", label: "Row column", type: "string" },
  { id: "column", label: "Column", type: "string" },
  { id: "n", label: "Paired n", type: "number" },
  { id: "correlation", label: "Pearson r", type: "number" },
  { id: "spearman", label: "Spearman rho", type: "number" },
  { id: "kendall", label: "Kendall tau-b", type: "number" },
  { id: "covariance", label: "Sample covariance", type: "number" }
];

function asNumber(value) {
  return parseStatisticsNumber(value);
}

function round(value, digits = 6) {
  return Number.isFinite(value) ? Number(value.toFixed(digits)) : "";
}

function finiteOrMissing(value) {
  return Number.isFinite(value) ? value : "";
}

function centeredValues(values) {
  const magnitude = values.reduce((max, value) => Math.max(max, Math.abs(value)), 0);
  const exponent = magnitude ? Math.min(1023, Math.floor(Math.log2(magnitude))) : 0;
  const scale = 2 ** exponent;
  // Translate before taking the mean to preserve variation around a large offset.
  const origin = values[0] / scale;
  const offsets = values.map(value => value / scale - origin);
  const mean = offsets.reduce((sum, value) => sum + value, 0) / offsets.length;
  return { values: offsets.map(value => value - mean), exponent };
}

function pairedMoments(xValues, yValues) {
  if (xValues.length < 2) return { correlation: NaN, covariance: NaN };
  const x = centeredValues(xValues);
  const y = centeredValues(yValues);
  let xx = 0, yy = 0, xy = 0;
  for (let i = 0; i < xValues.length; i++) {
    xx += x.values[i] ** 2;
    yy += y.values[i] ** 2;
    xy += x.values[i] * y.values[i];
  }
  const denominator = Math.sqrt(xx * yy);
  const exponent = x.exponent + y.exponent;
  const first = Math.max(-1022, Math.min(1023, exponent));
  const covariance = (xy / (xValues.length - 1)) * (2 ** first) * (2 ** (exponent - first));
  return {
    correlation: denominator ? Math.max(-1, Math.min(1, xy / denominator)) : NaN,
    covariance: covariance === 0 && xy !== 0 ? NaN : covariance
  };
}

function averageRanks(values) {
  // Spearman's rho is Pearson correlation on ranks; tied values receive average ranks.
  // See Spearman C. 1904. The proof and measurement of association between two things.
  const sorted = values.map((value, index) => ({ value, index }))
    .sort((left, right) => left.value - right.value || left.index - right.index);
  const ranks = Array(values.length).fill(0);
  let index = 0;
  while (index < sorted.length) {
    let end = index + 1;
    while (end < sorted.length && sorted[end].value === sorted[index].value) {
      end += 1;
    }
    const averageRank = (index + 1 + end) / 2;
    for (let offset = index; offset < end; offset += 1) {
      ranks[sorted[offset].index] = averageRank;
    }
    index = end;
  }
  return ranks;
}

function spearmanCorrelation(xValues, yValues) {
  if (xValues.length < 2 || yValues.length < 2 || xValues.length !== yValues.length) return Number.NaN;
  return pairedMoments(averageRanks(xValues), averageRanks(yValues)).correlation;
}

function kendallTauB(xValues, yValues) {
  // Kendall tau-b corrects for ties in either variable by separating concordant,
  // discordant, x-only tie, and y-only tie pairs. See Kendall MG. 1938.
  if (xValues.length < 2 || yValues.length < 2 || xValues.length !== yValues.length) return Number.NaN;
  let concordant = 0;
  let discordant = 0;
  let xOnlyTies = 0;
  let yOnlyTies = 0;
  for (let i = 0; i < xValues.length - 1; i += 1) {
    for (let j = i + 1; j < xValues.length; j += 1) {
      const xCompare = Math.sign(xValues[i] - xValues[j]);
      const yCompare = Math.sign(yValues[i] - yValues[j]);
      if (xCompare === 0 && yCompare === 0) continue;
      if (xCompare === 0) {
        xOnlyTies += 1;
      } else if (yCompare === 0) {
        yOnlyTies += 1;
      } else if (xCompare === yCompare) {
        concordant += 1;
      } else {
        discordant += 1;
      }
    }
  }
  const denominator = Math.sqrt((concordant + discordant + xOnlyTies) * (concordant + discordant + yOnlyTies));
  return denominator > 0 ? (concordant - discordant) / denominator : Number.NaN;
}

function pairedValues(rows, xColumn, yColumn) {
  const x = [];
  const y = [];
  for (const row of rows) {
    const xValue = asNumber(row[xColumn.id]);
    const yValue = asNumber(row[yColumn.id]);
    if (xValue === null || yValue === null) continue;
    x.push(xValue);
    y.push(yValue);
  }
  return { x, y };
}

export function calculateTableCorrelationMatrix(input, options = {}) {
  const table = parseDelimitedTable(input, {
    delimiter: options.delimiter ?? "auto",
    hasHeader: options.hasHeader !== false
  });
  const requestedColumns = parseColumnList(options.numericColumns);
  const columns = requestedColumns.length > 0
    ? requestedColumns.map((name) => findColumnByLabel(table.columns, name)).filter(Boolean)
    : table.columns.filter((column) => isNumericStatisticsColumn(table.rows, column.id));
  const warnings = [...table.warnings];
  if (requestedColumns.length > 0 && columns.length !== requestedColumns.length) {
    warnings.push("One or more requested numeric columns could not be found.");
  }
  if (columns.length < 2) {
    warnings.push("At least two numeric columns are required for pairwise statistics.");
  }
  for (const column of columns) {
    const values = table.rows.map((row) => asNumber(row[column.id])).filter((value) => value !== null);
    const missing = table.rows.length - values.length;
    if (missing > 0) {
      warnings.push(`${column.label}: skipped ${missing} missing or nonnumeric value(s) in pairwise calculations.`);
    }
    if (values.length >= 2 && values.every(value => value === values[0])) {
      warnings.push(`${column.label}: zero variance; correlations involving this column are reported as n/a when the statistic is undefined.`);
    }
  }

  const labeledColumns = distinctColumnLabels(columns);
  const rows = [];
  for (const rowColumn of labeledColumns) {
    for (const column of labeledColumns) {
      const { x, y } = pairedValues(table.rows, rowColumn, column);
      const { covariance, correlation } = pairedMoments(x, y);
      rows.push({
        row_column: rowColumn.label,
        column: column.label,
        n: x.length,
        correlation: finiteOrMissing(correlation),
        spearman: finiteOrMissing(spearmanCorrelation(x, y)),
        kendall: finiteOrMissing(kendallTauB(x, y)),
        covariance: finiteOrMissing(covariance)
      });
    }
  }
  if (rows.some(row => row.n >= 2 && row.covariance === "")) {
    warnings.push("Sample covariance outside the numeric range is reported as n/a.");
  }
  return { table, columns, rows, warnings };
}

export function makeCorrelationReport(result) {
  return [
    "Correlation / covariance matrix",
    `Numeric columns compared: ${result.columns.length}`,
    `Pairwise comparisons: ${result.rows.length}`,
    "Method: Pearson r, Spearman rho, Kendall tau-b, and sample covariance use pairwise-complete numeric observations for each column pair. Spearman uses average ranks for ties; Kendall uses the tau-b tie correction.",
    "",
    ...result.rows
      .filter((row) => row.row_column !== row.column)
      .slice(0, 12)
      .map((row) => `${row.row_column} vs ${row.column}: n=${row.n}, Pearson r=${Number.isFinite(row.correlation) ? round(row.correlation) : "n/a"}, Spearman rho=${Number.isFinite(row.spearman) ? round(row.spearman) : "n/a"}, Kendall tau-b=${Number.isFinite(row.kendall) ? round(row.kendall) : "n/a"}, covariance=${Number.isFinite(row.covariance) ? round(row.covariance) : "n/a"}`)
  ].join("\n").trimEnd() + "\n";
}

export function makeCorrelationHeatmap(result, options = {}) {
  const metric = ["covariance", "spearman", "kendall"].includes(options.metric) ? options.metric : "correlation";
  const metricLabels = {
    correlation: "Pearson r",
    spearman: "Spearman rho",
    kendall: "Kendall tau-b",
    covariance: "Sample covariance"
  };
  const valueLabel = metricLabels[metric];
  const defaultTitle = metric === "covariance" ? "Covariance heatmap" : `${valueLabel} heatmap`;
  const isCorrelationMetric = metric !== "covariance";
  return renderHeatmapSvg(
    result.rows.map((row) => ({
      x: row.column,
      y: row.row_column,
      value: row[metric] === "" ? Number.NaN : row[metric],
      count: row.n
    })),
    {
      title: options.title || defaultTitle,
      xLabel: "Column",
      yLabel: "Column",
      valueLabel,
      countLabel: "paired n",
      colorDomain: isCorrelationMetric ? [-1, 1] : undefined,
      colorScale: "blue-orange"
    }
  );
}

export function correlationRowsToTsv(rows) {
  return exportDelimitedTable(tableCorrelationColumns.map(column => ({ ...column, label: column.id })), rows);
}
