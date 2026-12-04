import { histogramMetadata } from './metadata.js';
function defaults(options) {
  return Object.fromEntries(options.flatMap(o => o.type === 'group' ? Object.entries(defaults(o.options ?? [])) : Object.hasOwn(o,'defaultValue') ? [[o.id,o.defaultValue]] : []));
}
export const HISTOGRAM_DEFAULT_OPTIONS = Object.freeze(defaults(histogramMetadata.options));
export function normalizeHistogramOptions(options = {}) {
  const result = {...HISTOGRAM_DEFAULT_OPTIONS,...Object.fromEntries(Object.entries(options ?? {}).filter(([,v]) => v !== undefined))};
  if (!['auto','manual'].includes(result.binMode)) throw new Error('Choose Auto or Manual bin selection.');
  if (!['svg','bin-tsv'].includes(result.outputFormat)) throw new Error('Choose Histogram plot or Bin table output.');
  return result;
}
