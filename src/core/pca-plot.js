import { normalizePcaPlotOptions, PCA_PLOT_DEFAULT_OPTIONS } from "../tools/pca-plot/options.js";
import { axisRenderOptions, renderScatterSvg } from "./plot-tools.js";
import { sampleScatterExtrema } from "./point-plot-inspection.js";
import { makePlotAxisLabel } from "./publication-plot-style.js";
import { binaryScale, isNumericStatisticsColumn, parseStatisticsNumber, sumAndMean } from "./statistics-utils.js";
import { escapeDelimitedValue, exportDelimitedTable, findColumnByLabel, parseColumnList, parseDelimitedTable } from "./table.js";

export const pcaScoreColumns = [
  { id: "label", label: "Label", type: "string" },
  { id: "group", label: "Group", type: "string" },
  { id: "pc1", label: "PC1 score", type: "number" },
  { id: "pc2", label: "PC2 score", type: "number" }
];

export const pcaLoadingColumns = [
  { id: "variable", label: "Variable", type: "string" },
  { id: "pc1_loading", label: "PC1 loading", type: "number" },
  { id: "pc2_loading", label: "PC2 loading", type: "number" }
];

export const pcaVarianceColumns = [
  { id: "component", label: "Component", type: "string" },
  { id: "eigenvalue", label: "Eigenvalue", type: "number" },
  { id: "variance_percent", label: "Variance percent", type: "number" }
];

function round(value, digits = 6) {
  return Number.isFinite(value) ? Number(value !== 0 && Math.abs(value) < 10 ** -digits ? value.toPrecision(digits) : value.toFixed(digits)) : "";
}

function sampleSd(values, valueMean) {
  if (values.length < 2) return Number.NaN;
  const scale = values.reduce((max, value) => Math.max(max, Math.abs(value - valueMean)), 0);
  if (scale === 0) return 0;
  return scale * Math.sqrt(values.reduce((sum, value) => sum + ((value - valueMean) / scale) ** 2, 0) / (values.length - 1));
}

function identity(size) {
  return Array.from({ length: size }, (_, rowIndex) =>
    Array.from({ length: size }, (__, columnIndex) => (rowIndex === columnIndex ? 1 : 0))
  );
}

function jacobiEigenDecomposition(matrix) {
  const size = matrix.length;
  if (matrix.some(row => row.some(value => !Number.isFinite(value)))) throw new Error("PCA covariance exceeds the finite numerical range; rescale the input.");
  const scale = matrix.reduce((max, row) => row.reduce((m, value) => Math.max(m, Math.abs(value)), max), 0);
  const normalized = matrix.map(row => row.map(value => scale > 0 ? value / scale : 0));
  const working = normalized.map(row => row.slice());
  const vectors = identity(size);
  const tolerance = 32 * Number.EPSILON * Math.max(1, size);
  const maxSweeps = 100 * size * size; // Individual maximum-pivot rotations, not sweeps.
  let converged = false;

  for (let sweep = 0; sweep < maxSweeps; sweep += 1) {
    let p = 0;
    let q = 1;
    let maxOffDiagonal = 0;
    for (let row = 0; row < size; row += 1) {
      for (let column = row + 1; column < size; column += 1) {
        const value = Math.abs(working[row][column]);
        if (value > maxOffDiagonal) {
          maxOffDiagonal = value;
          p = row;
          q = column;
        }
      }
    }
    if (maxOffDiagonal <= tolerance) { converged = true; break; }

    const app = working[p][p];
    const aqq = working[q][q];
    const apq = working[p][q];
    const angle = 0.5 * Math.atan2(2 * apq, aqq - app);
    const c = Math.cos(angle);
    const s = Math.sin(angle);

    for (let row = 0; row < size; row += 1) {
      if (row === p || row === q) continue;
      const aip = working[row][p];
      const aiq = working[row][q];
      working[row][p] = c * aip - s * aiq;
      working[p][row] = working[row][p];
      working[row][q] = s * aip + c * aiq;
      working[q][row] = working[row][q];
    }

    working[p][p] = c * c * app - 2 * s * c * apq + s * s * aqq;
    working[q][q] = s * s * app + 2 * s * c * apq + c * c * aqq;
    working[p][q] = 0;
    working[q][p] = 0;

    for (let row = 0; row < size; row += 1) {
      const vip = vectors[row][p];
      const viq = vectors[row][q];
      vectors[row][p] = c * vip - s * viq;
      vectors[row][q] = s * vip + c * viq;
    }
  }

  if (!converged) throw new Error("PCA eigensolver did not converge; no component results were returned.");
  const norm = Math.max(1, ...normalized.map(row => row.reduce((sum, value) => sum + Math.abs(value), 0)));
  return Array.from({ length: size }, (_, index) => {
    const value = Math.max(0, working[index][index]);
    const vector = vectors.map(row => row[index]);
    const residual = Math.hypot(...normalized.map((row, i) => row.reduce((sum, entry, j) => sum + entry * vector[j], 0) - value * vector[i]));
    if (residual > norm * 1e-10 || !Number.isFinite(residual)) throw new Error("PCA eigenvector residual check failed; no component results were returned.");
    return {value: value * scale, vector};
  }).sort((left, right) => right.value - left.value);
}

function orientEigenvector(vector) {
  let maxIndex = 0;
  for (let index = 1; index < vector.length; index += 1) {
    if (Math.abs(vector[index]) > Math.abs(vector[maxIndex])) {
      maxIndex = index;
    }
  }
  return vector[maxIndex] < 0 ? vector.map((value) => -value) : vector.slice();
}

function covarianceMatrix(centeredRows) {
  const rowCount = centeredRows.length;
  const columnCount = centeredRows[0]?.length ?? 0;
  return Array.from({ length: columnCount }, (_, row) =>
    Array.from({ length: columnCount }, (_, column) => {
      let total = 0;
      for (const values of centeredRows) {
        total += values[row] * values[column];
      }
      const denominator = Math.max(1, rowCount - 1);
      if (Number.isFinite(total)) return total / denominator;
      // The sum before division may overflow even when the covariance fits.
      let aScale = 0, bScale = 0;
      for (const values of centeredRows) {
        aScale = Math.max(aScale, Math.abs(values[row]));
        bScale = Math.max(bScale, Math.abs(values[column]));
      }
      if (aScale === 0 || bScale === 0) return 0;
      let normalizedSum = 0;
      for (const values of centeredRows) {
        normalizedSum += (values[row] / aScale) * (values[column] / bScale);
      }
      const factor = normalizedSum / denominator;
      const big = Math.max(aScale, bScale), small = Math.min(aScale, bScale);
      return Math.abs(factor) <= 1 ? (factor * big) * small : (factor * small) * big;
    })
  );
}

function rowsToTsv(columns, rows) {
  return exportDelimitedTable(columns.map(column => ({ ...column, label: column.id })), rows, "\t");
}

export function pcaScoresToTsv(rows) {
  return rowsToTsv(pcaScoreColumns, rows);
}

export function pcaLoadingsToTsv(rows) {
  return rowsToTsv(pcaLoadingColumns, rows);
}

export function pcaVarianceToTsv(rows) {
  return rowsToTsv(pcaVarianceColumns, rows);
}

export function makePcaPlot(input, options = {}) {
  const requestedOptions = options;
  options = normalizePcaPlotOptions(options);
  const table = parseDelimitedTable(input, {
    delimiter: options.delimiter ?? "auto",
    hasHeader: options.hasHeader !== false
  });
  const warnings = [...table.warnings];
  const resolveColumn = name => findColumnByLabel(table.columns, name);
  const requestedNames = parseColumnList(options.numericColumns);
  const useAuto = requestedOptions.numericColumns === undefined && !requestedNames.every(resolveColumn);
  const requested = useAuto ? [] : requestedNames;
  let columns = requested.length > 0
    ? requested.map((name) => resolveColumn(name)).filter(Boolean)
    : table.columns.filter((column) => isNumericStatisticsColumn(table.rows, column.id));
  if (requested.length > 0 && columns.length !== requested.length) {
    throw new Error("One or more requested numeric columns could not be found.");
  }
  if (new Set(columns.map(column => column.id)).size !== columns.length) throw new Error("PCA requires distinct numeric columns; a column was selected more than once.");
  for (const id of ["labelColumn", "groupColumn"]) {
    if (String(requestedOptions[id] ?? "").trim() && !resolveColumn(options[id])) throw new Error(`PCA column "${options[id]}" was not found.`);
  }
  const labelColumn = options.labelColumn === "" ? null : resolveColumn(options.labelColumn) ?? table.columns[0];
  const groupColumn = resolveColumn(options.groupColumn);
  const scaleColumns = options.scaleColumns !== false;
  const columnName = col => col ? (resolveColumn(col.label) === col ? col.label : col.id) : "";
  const title = options.title || (columns.map(col => col.label).join(",") === PCA_PLOT_DEFAULT_OPTIONS.numericColumns
    ? "RNA expression PCA" : "PCA plot");
  const effectiveOptions = () => ({ ...options,
    numericColumns: columns.map(col => escapeDelimitedValue(columnName(col), ",")).join(","),
    labelColumn: columnName(labelColumn), groupColumn: columnName(groupColumn) });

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
      label: String(row[labelColumn?.id] ?? `Row ${rowIndex + 1}`),
      group: groupColumn ? String(row[groupColumn.id] ?? "") : "Data",
      values
    });
  }
  if (skipped > 0) {
    warnings.push(`Skipped ${skipped} row(s) with missing or nonnumeric selected PCA values.`);
  }
  if (columns.length < 2 || completeRows.length < 2) {
    warnings.push("PCA requires at least two numeric columns and two complete rows.");
    return { table, rows: [], loadingRows: [], varianceRows: [], warnings, optionsUsed: effectiveOptions(), report: makePcaReport({ columns, rows: [], varianceRows: [], warnings, scaleColumns }), svg: renderScatterSvg([], { title, ...axisRenderOptions(options, warnings) }) };
  }

  const columnValues = columns.map((column, columnIndex) => completeRows.map((row) => row.values[columnIndex]));
  // Subtract an observed origin in power-of-two scaled units before estimating
  // the mean. A large common offset and an overflowing raw sum then cancel safely.
  const usableIndexes = columnValues.map((values, index) => {
    const unit = binaryScale(values);
    const origin = values[0] / unit;
    const deltas = values.map(value => value / unit - origin);
    const center = sumAndMean(deltas).mean;
    const sd = sampleSd(deltas, center);
    return { column: columns[index], index, unit, origin, center, sd };
  }).filter(item => item.sd > 0);
  const dropped = columns.length - usableIndexes.length;
  if (dropped > 0) {
    warnings.push(`Dropped ${dropped} zero-variance numeric column(s) before PCA.`);
  }
  columns = usableIndexes.map((item) => item.column);
  if (columns.length < 2) {
    warnings.push("At least two nonconstant numeric columns are required after filtering.");
    return { table, rows: [], loadingRows: [], varianceRows: [], warnings, optionsUsed: effectiveOptions(), report: makePcaReport({ columns, rows: [], varianceRows: [], warnings, scaleColumns }), svg: renderScatterSvg([], { title, ...axisRenderOptions(options, warnings) }) };
  }

  const centeredRows = completeRows.map((row) => usableIndexes.map((item) => {
    const centered = (row.values[item.index] / item.unit - item.origin) - item.center;
    return scaleColumns ? centered / item.sd : centered * item.unit;
  }));
  const covariance = covarianceMatrix(centeredRows);
  if (covariance.some((row, index) => row[index] === 0)) throw new Error("PCA covariance is below the finite numerical range; rescale the input or enable column scaling.");
  const eigenPairs = jacobiEigenDecomposition(covariance);
  if (!eigenPairs.some(pair => pair.value > 0)) throw new Error("PCA covariance is below the finite numerical range; rescale the input or enable column scaling.");
  const pc1 = orientEigenvector(eigenPairs[0].vector);
  const pc2 = orientEigenvector(eigenPairs[1].vector);
  if (eigenPairs.some(pair => !Number.isFinite(pair.value))) throw new Error("PCA eigenvalue exceeds the finite numerical range; rescale the input or enable column scaling.");
  const varianceScale = eigenPairs[0].value;
  const totalRelativeVariance = eigenPairs.reduce((sum, pair) => sum + pair.value / varianceScale, 0);
  const scoreRows = completeRows.map((row, rowIndex) => {
    const centered = centeredRows[rowIndex];
    return {
      label: row.label,
      group: row.group,
      pc1: centered.reduce((sum, value, index) => sum + value * pc1[index], 0),
      pc2: centered.reduce((sum, value, index) => sum + value * pc2[index], 0)
    };
  });
  const loadingRows = columns.map((column, index) => ({
    variable: columns.filter(other => other.label === column.label).length > 1 ? column.id : column.label,
    pc1_loading: pc1[index],
    pc2_loading: pc2[index]
  }));
  const varianceRows = eigenPairs.slice(0, Math.min(6, eigenPairs.length)).map((pair, index) => ({
    component: `PC${index + 1}`,
    eigenvalue: pair.value,
    variance_percent: (pair.value / varianceScale) / totalRelativeVariance * 100
  }));
  const pc1Percent = round(varianceRows[0]?.variance_percent || 0, 3);
  const pc2Percent = round(varianceRows[1]?.variance_percent || 0, 3);
  const pointLimit = Math.max(100, Math.min(20000, Number.parseInt(options.maxPointsDrawn, 10) || 5000));
  let plottedRows = scoreRows;
  if (scoreRows.length > pointLimit) {
    plottedRows = sampleScatterExtrema(scoreRows, pointLimit, ["pc1", "pc2"]);
    warnings.push(`PCA SVG draws a group-stratified sample of ${pointLimit.toLocaleString()} points including both score axes' extrema. The table contains all ${scoreRows.length.toLocaleString()} observations.`);
  }
  const svgRows = plottedRows.map((row) => ({
    label: row.label,
    x: row.pc1,
    y: row.pc2,
    group: row.group
  }));
  return {
    table,
    rows: scoreRows,
    loadingRows,
    varianceRows,
    columns,
    optionsUsed: effectiveOptions(),
    warnings,
    report: makePcaReport({ columns, rows: scoreRows, varianceRows, warnings, scaleColumns }),
    svg: renderScatterSvg(svgRows, {
      title,
      xLabel: makePlotAxisLabel(`PC1 (${pc1Percent}%)`, options.xAxisLabel, options.xAxisUnit),
      yLabel: makePlotAxisLabel(`PC2 (${pc2Percent}%)`, options.yAxisLabel, options.yAxisUnit),
      showLegend: groupColumn !== null,
      totalPointCount: scoreRows.length,
      sampleMethod: "group-stratified",
      ...axisRenderOptions(options, warnings)
    })
  };
}

export function makePcaReport(result) {
  return [
    "PCA plot",
    `Rows used: ${result.rows?.length ?? 0}`,
    `Variables used: ${result.columns?.map((column) => column.label).join(", ") || "none"}`,
    `Column scaling: ${result.scaleColumns === false ? "centered only" : "centered and scaled to sample standard deviation"}`,
    "Explained variance:",
    ...((result.varianceRows ?? []).slice(0, 4).map((row) => `${row.component}: ${round(row.variance_percent, 3)}%`)),
    "Method note: PCA is calculated from the covariance matrix of complete rows after centering and optional column scaling."
  ].join("\n").trimEnd() + "\n";
}
