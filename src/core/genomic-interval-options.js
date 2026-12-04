import { effectiveToolLimit } from './tool-limit-policy.js';

export const GENOMIC_INTERVAL_DEFAULTS = Object.freeze({
  intervalEngine: 'bedtools', queryFormat: 'auto', referenceFormat: 'auto', operation: 'intersect',
  minOverlapBp: 1, minReciprocalOverlapPercent: 0, mergeGapBp: 0, outputFormat: 'interval-table',
  maxQueryIntervals: 100_000, maxReferenceIntervals: 100_000, maxOutputRows: 50_000, maxInputCharacters: 20_000_000
});
export const GENOMIC_INTERVAL_NUMERIC_RULES = Object.freeze({
  minOverlapBp: { min: 1, max: 1_000_000_000, integer: true },
  minReciprocalOverlapPercent: { min: 0, max: 100, integer: false },
  mergeGapBp: { min: 0, max: 1_000_000_000, integer: true },
  maxQueryIntervals: { min: 1, max: 10_000_000, integer: true },
  maxReferenceIntervals: { min: 1, max: 10_000_000, integer: true },
  maxOutputRows: { min: 1, max: 5_000_000, integer: true },
  maxInputCharacters: { min: 1000, max: 2_000_000_000, integer: true }
});
const choices = {
  intervalEngine: ['bedtools','sms3'], queryFormat: ['auto','bed','gff','gtf','vcf'],
  referenceFormat: ['auto','bed','gff','gtf','vcf'], operation: ['intersect','subtract','merge','nearest'],
  outputFormat: ['interval-table','summary-report','bed']
};
export function normalizeGenomicIntervalOptions(options = {}) {
  const result = { ...GENOMIC_INTERVAL_DEFAULTS };
  for (const key of Object.keys(result)) {
    const raw = options[key];
    if (raw == null || (typeof raw === 'string' && !raw.trim())) continue;
    if (choices[key]) {
      if (!choices[key].includes(raw)) throw new Error(`Invalid ${key} option.`);
      result[key] = raw;
    } else {
      const value = Number(raw), rule = GENOMIC_INTERVAL_NUMERIC_RULES[key];
      if (typeof raw === 'boolean' || !Number.isFinite(value) || (rule.integer && !Number.isSafeInteger(value)) || value < rule.min || value > rule.max) {
        throw new Error(`Invalid ${key}: enter ${rule.integer ? 'an integer' : 'a number'} from ${rule.min} to ${rule.max}.`);
      }
      result[key] = value;
    }
  }
  for (const key of ['maxQueryIntervals','maxReferenceIntervals','maxOutputRows','maxInputCharacters']) result[key] = effectiveToolLimit(options,key,result[key]);
  return result;
}
