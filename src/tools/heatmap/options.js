import { heatmapMetadata } from "./metadata.js";

function declaredDefaults(options) {
  return Object.fromEntries(options.flatMap((option) => option.type === "group"
    ? Object.entries(declaredDefaults(option.options ?? []))
    : Object.hasOwn(option, "defaultValue") ? [[option.id, option.defaultValue]] : []));
}

export const HEATMAP_DEFAULT_OPTIONS = Object.freeze(declaredDefaults(heatmapMetadata.options));

export function normalizeHeatmapOptions(options = {}) {
  return {
    ...HEATMAP_DEFAULT_OPTIONS,
    ...Object.fromEntries(Object.entries(options ?? {}).filter(([, value]) => value !== undefined))
  };
}
