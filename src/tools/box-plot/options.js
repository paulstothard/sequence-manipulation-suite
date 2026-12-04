import { boxPlotMetadata } from "./metadata.js";

function declaredDefaults(options) {
  return Object.fromEntries(options.flatMap((option) => option.type === "group"
    ? Object.entries(declaredDefaults(option.options ?? []))
    : Object.hasOwn(option, "defaultValue") ? [[option.id, option.defaultValue]] : []));
}

export const BOX_PLOT_DEFAULT_OPTIONS = Object.freeze(declaredDefaults(boxPlotMetadata.options));

export function normalizeBoxPlotOptions(options = {}) {
  return {
    ...BOX_PLOT_DEFAULT_OPTIONS,
    ...Object.fromEntries(Object.entries(options ?? {}).filter(([, value]) => value !== undefined))
  };
}
