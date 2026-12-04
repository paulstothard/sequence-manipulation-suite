import { effectiveToolLimit } from './tool-limit-policy.js';

export const SEQUENCE_LOGO_LIMITS = Object.freeze({ inputCells: 5_000_000, bootstrapObservations: 25_000_000, visibleColumns: 500 });
export const SEQUENCE_LOGO_DEFAULTS = Object.freeze({
  inputFormat: 'alignment', alphabet: 'auto', ambiguousPolicy: 'exclude', sequenceWeighting: 'none',
  correction: 'none', uncertainty: 'none', bootstrapReplicates: 500, confidenceLevel: 0.95,
  randomSeed: '', firstPosition: 1, title: '', outputFormat: 'interactive-logo'
});
export const SEQUENCE_LOGO_RANGES = Object.freeze({
  bootstrapReplicates: Object.freeze([0,2000]), confidenceLevel: Object.freeze([0.5,0.999]),
  firstPosition: Object.freeze([-1_000_000_000,1_000_000_000])
});
const choices = {
  inputFormat: ['auto','alignment','counts','frequencies'], alphabet: ['auto','dna','rna','protein'],
  ambiguousPolicy: ['exclude','fractional'], sequenceWeighting: ['none','henikoff'],
  correction: ['none','schneider'], uncertainty: ['none','bootstrap'], outputFormat: ['interactive-logo','column-table']
};
function numeric(value, fallback) {
  if(value == null || typeof value === 'boolean' || String(value).trim() === '') return fallback;
  const number=Number(value); return Number.isFinite(number)?number:fallback;
}
export function normalizeSequenceLogoOptions(raw = {}) {
  const options={...SEQUENCE_LOGO_DEFAULTS};
  for(const [key, values] of Object.entries(choices)) {
    const value=String(raw[key] ?? options[key]).toLowerCase();
    if(values.includes(value))options[key]=value;
  }
  for(const [key,[min,max]] of Object.entries(SEQUENCE_LOGO_RANGES)) {
    let value=numeric(raw[key],options[key]);
    if(key !== 'confidenceLevel')value=Math.trunc(value);
    options[key]=Math.max(min,Math.min(max,value));
  }
  for(const key of ['randomSeed','title'])options[key]=String(raw[key] ?? options[key]).trim();
  // Low-level callers can request resampling directly by supplying replicates;
  // an explicit uncertainty choice always controls whether it runs.
  if(raw.uncertainty == null && raw.bootstrapReplicates != null && numeric(raw.bootstrapReplicates,0)>0) options.uncertainty='bootstrap';
  if(options.uncertainty !== 'bootstrap')options.bootstrapReplicates=0;
  options.disabledToolLimitIds=Array.isArray(raw.disabledToolLimitIds)
    ? [...new Set(raw.disabledToolLimitIds.filter(id=>['logoInputCells','logoBootstrapObservations'].includes(id)))] : [];
  options.maxInputCells=effectiveToolLimit(options,'logoInputCells',SEQUENCE_LOGO_LIMITS.inputCells);
  options.maxBootstrapObservations=effectiveToolLimit(options,'logoBootstrapObservations',SEQUENCE_LOGO_LIMITS.bootstrapObservations);
  return options;
}
