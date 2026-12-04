import { manhattanPlotMetadata } from './metadata.js';
function defaults(options) {
  return Object.fromEntries(options.flatMap(option => option.options
    ? Object.entries(defaults(option.options))
    : option.defaultValue === undefined ? [] : [[option.id, option.defaultValue]]));
}
export const MANHATTAN_PLOT_DEFAULT_OPTIONS = Object.freeze(defaults(manhattanPlotMetadata.options));
export function normalizeManhattanPlotOptions(options = {}) {
  const normalized = { ...MANHATTAN_PLOT_DEFAULT_OPTIONS, ...Object.fromEntries(Object.entries(options).filter(([, value]) => value !== undefined)) };
  normalized.plotChromosomes = [...new Set(String(normalized.plotChromosomes ?? '').split(/[\n,;]+/u).map(value => value.trim()).filter(Boolean))].join('\n');
  return normalized;
}
