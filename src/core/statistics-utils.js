import { findColumnByLabel } from "./table.js";

export function explicitStatisticsColumn(columns, requested, role) {
  if (!String(requested ?? "").trim()) return null;
  const column = findColumnByLabel(columns, requested);
  if (!column) throw new Error(`${role} column "${requested}" was not found. Choose an available column or leave the field blank for automatic selection.`);
  return column;
}

export const STATISTICS_MISSING_VALUE_TOKENS = new Set(["", "NA", "N/A", "na", "n/a", "null", "NULL", "-"]);

export function normalizeStatisticsCell(value) {
  return String(value ?? "").trim();
}

export function isStatisticsMissingValue(value) {
  return STATISTICS_MISSING_VALUE_TOKENS.has(normalizeStatisticsCell(value));
}

export function parseStatisticsNumber(value) {
  if (isStatisticsMissingValue(value)) {
    return null;
  }
  const numeric = Number(normalizeStatisticsCell(value));
  return Number.isFinite(numeric) ? numeric : null;
}

export function isNumericStatisticsColumn(rows, columnId) {
  let numericCount = 0;
  for (const row of rows) {
    const text = normalizeStatisticsCell(row[columnId]);
    if (isStatisticsMissingValue(text)) {
      continue;
    }
    const numeric = Number(text);
    if (!Number.isFinite(numeric)) {
      return false;
    }
    numericCount += 1;
  }
  return numericCount > 0;
}

export function countMissingOrNonnumeric(rows, columnId) {
  let missing = 0;
  let nonnumeric = 0;
  for (const row of rows) {
    const text = normalizeStatisticsCell(row[columnId]);
    if (isStatisticsMissingValue(text)) {
      missing += 1;
      continue;
    }
    if (!Number.isFinite(Number(text))) {
      nonnumeric += 1;
    }
  }
  return { missing, nonnumeric };
}

export function binaryScale(values) {
  const largest = values.reduce((max, value) => Math.max(max, Math.abs(value)), 0);
  return largest ? 2 ** Math.min(1023, Math.floor(Math.log2(largest))) : 1;
}

export function chooseTwoStatisticsGroups(groups, options = {}) {
  const names = [...groups.keys()];
  for (const [requested, label] of [[options.groupA, "Group A"], [options.groupB, "Group B"]]) {
    if (requested && !groups.has(requested)) {
      throw new Error(`${label} "${requested}" was not found among groups with numeric observations.`);
    }
  }
  if (options.groupA && options.groupA === options.groupB) {
    throw new Error("Group A and Group B must be different groups.");
  }
  const groupA = options.groupA || names.find(name => name !== options.groupB);
  const groupB = options.groupB || names.find(name => name !== groupA);
  return { groupA, groupB };
}

function compensatedSum(values) {
  let sum = 0;
  let correction = 0;
  for (const value of values) {
    const next = sum + value;
    correction += Math.abs(sum) >= Math.abs(value) ? (sum - next) + value : (value - next) + sum;
    sum = next;
  }
  return sum + correction;
}

export function sumAndMean(values) {
  if (!values.length) return { total: "", mean: "" };
  const sum = compensatedSum(values);
  if (Number.isFinite(sum)) return { total: sum, mean: sum / values.length };
  const unit = binaryScale(values);
  const scaledSum = compensatedSum(values.map(value => value / unit));
  return { total: scaledSum * unit, mean: (scaledSum / values.length) * unit };
}
