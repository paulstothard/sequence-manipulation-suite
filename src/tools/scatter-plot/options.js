import { scatterPlotMetadata } from "./metadata.js";

function declaredDefaults(options) {
  return Object.fromEntries(options.flatMap(option => option.type === "group"
    ? Object.entries(declaredDefaults(option.options ?? []))
    : Object.hasOwn(option, "defaultValue") ? [[option.id, option.defaultValue]] : []));
}

export const SCATTER_PLOT_DEFAULT_OPTIONS = Object.freeze(declaredDefaults(scatterPlotMetadata.options));

export function normalizeScatterPlotOptions(options = {}) {
  return {
    ...SCATTER_PLOT_DEFAULT_OPTIONS,
    ...Object.fromEntries(Object.entries(options ?? {}).filter(([, value]) => value !== undefined))
  };
}
