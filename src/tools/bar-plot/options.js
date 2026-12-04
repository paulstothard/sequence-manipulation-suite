import { barPlotMetadata } from "./metadata.js";

function declaredDefaults(options) {
  return Object.fromEntries(options.flatMap((option) => option.type === "group"
    ? Object.entries(declaredDefaults(option.options ?? []))
    : Object.hasOwn(option, "defaultValue") ? [[option.id, option.defaultValue]] : []));
}

export const BAR_PLOT_DEFAULT_OPTIONS = Object.freeze(declaredDefaults(barPlotMetadata.options));

export function normalizeBarPlotOptions(options = {}) {
  return {
    ...BAR_PLOT_DEFAULT_OPTIONS,
    ...Object.fromEntries(Object.entries(options ?? {}).filter(([, value]) => value !== undefined))
  };
}
