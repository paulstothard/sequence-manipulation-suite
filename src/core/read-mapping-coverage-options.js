import { effectiveToolLimit, normalizeDisabledToolLimitIds } from './tool-limit-policy.js';

export const READ_MAPPING_HARD_LIMITS = Object.freeze({
  maxSourceCharacters: 50_000_000,
  maxReferenceBases: 20_000_000,
  maxReferenceRecords: 2_000,
  maxReadBases: 20_000_000,
  maxReads: 200_000,
  maxReadLength: 1_000_000,
  maxExactSearchBases: 100_000_000,
  maxSamCharacters: 100_000_000
});


export const readMappingCoverageOptionBounds = Object.freeze({
  minMapq: Object.freeze({ defaultValue: 0, min: 0, max: 255 }),
  minAlignedBases: Object.freeze({ defaultValue: 20, min: 1, max: 1_000_000 }),
  coverageWindowSize: Object.freeze({ defaultValue: 0, min: 0, max: 10_000_000 }),
  maxReferenceBases: Object.freeze({ defaultValue: 5_000_000, min: 100, max: 500_000_000 }),
  maxReads: Object.freeze({ defaultValue: 100_000, min: 1, max: 10_000_000 }),
  maxReportedAlignments: Object.freeze({ defaultValue: 10_000, min: 1, max: 1_000_000 }),
  maxCoverageBins: Object.freeze({ defaultValue: 800, min: 10, max: 100_000 })
});
const choices = {
  alignmentEngine: ['minimap2', 'exact'], readLayout: ['single', 'paired'],
  minimap2Preset: ['sr', 'none', 'map-ont', 'map-pb'],
  outputFormat: ['coverage-plot', 'alignment-table', 'coverage-table', 'summary-report', 'interactive-viewer']
};
export const defaultReadMappingCoverageOptions = Object.freeze({
  ...Object.fromEntries(Object.entries(choices).map(([key, values]) => [key, values[0]])),
  ...Object.fromEntries(Object.entries(readMappingCoverageOptionBounds).map(([key, rule]) => [key, rule.defaultValue]))
});
export function normalizeReadMappingCoverageOptions(options = {}) {
  const normalized = { ...defaultReadMappingCoverageOptions };
  for (const [key, values] of Object.entries(choices)) if (values.includes(options[key])) normalized[key] = options[key];
  for (const [key, rule] of Object.entries(readMappingCoverageOptionBounds)) {
    const raw = options[key];
    const value = raw === undefined || raw === null || raw === '' ? NaN : Number(raw);
    normalized[key] = Number.isFinite(value) ? Math.min(rule.max, Math.max(rule.min, Math.trunc(value))) : rule.defaultValue;
  }
  normalized.disabledToolLimitIds = normalizeDisabledToolLimitIds('read-mapping-coverage', options.disabledToolLimitIds);
  for (const key of ['maxReferenceBases', 'maxReads', 'maxReportedAlignments']) normalized[key] = effectiveToolLimit(normalized, key, normalized[key]);
  if (Array.isArray(options.requestedReadMappingOutputs)) normalized.requestedReadMappingOutputs = options.requestedReadMappingOutputs.filter(id => ['plot', 'table', 'coverageTable', 'report', 'viewer'].includes(id));
  return normalized;
}

export function requestedReadMappingOutputs(options) {
  const wanted = new Set(options.requestedReadMappingOutputs ?? []);
  wanted.add({ 'coverage-plot': 'plot', 'alignment-table': 'table', 'coverage-table': 'coverageTable', 'summary-report': 'report', 'interactive-viewer': 'viewer' }[options.outputFormat]);
  return wanted;
}

export const EXACT_SCREEN_MAPQ = 60;
export function readMappingInterpretationNotes(options, engine) {
  const wanted = requestedReadMappingOutputs(options);
  const notes = [
    'Mapping uppercases nucleotide input and converts RNA U to DNA T. FASTQ requires unwrapped four-line records with matching sequence/quality lengths and printable Phred+33 quality characters.',
    options.alignmentEngine === 'exact'
      ? `The exact-match screen retains the first full-length literal match in reference order, checking forward sequence before reverse complement. IUPAC symbols match literally. Its MAPQ ${EXACT_SCREEN_MAPQ} is a fixed screening score.`
      : `${engine} runs locally with the ${options.minimap2Preset === 'none' ? 'standard settings' : `${options.minimap2Preset} preset`} and ${options.readLayout === 'paired' ? 'paired fragment' : 'single-read'} mode. These presets use unspliced mapping. Secondary alignments are disabled; supplementary alignments are retained.`,
    'References use their supplied linear span, including references annotated as circular. Coordinates are 1-based inclusive. Alignment Start/End include reference-consuming deletions and skips; minimum aligned bases counts M, = and X operations.'
  ];
  if ([...wanted].some(id => ['plot', 'coverageTable', 'report', 'viewer'].includes(id))) notes.push('Coverage depth counts M, = and X reference positions after inclusive MAPQ and aligned-length filters. Insertions, deletions, skips and clipped bases contribute no depth. Overlapping mates and retained supplementary alignments contribute separately. Window depth is the mean across all positions, including uncovered positions.');
  if (wanted.has('table') || wanted.has('viewer')) notes.push((options.alignmentEngine === 'exact' ? 'Edit distance in the exact screen is literal-symbol distance.' : 'Edit distance is SAM NM as reported by minimap2: substitutions plus inserted/deleted bases.') + ' Gap-inclusive identity is (M + = + X + I + D − edit distance) / (M + = + X + I + D) × 100; clips and skips are excluded.');
  if (options.readLayout === 'paired' && options.alignmentEngine === 'exact') notes.push('The exact screen flags mates on the same reference as proper under its screening rule; fragment orientation and insert size are not inferred.');
  if (wanted.has('viewer')) notes.push('Viewer mismatch overlays count displayed A/C/G/T read letters that differ literally from reference letters; insertions, deletion/skip placeholders and ambiguous read letters are excluded. Viewer reads follow the mapped-row limit. Limited read/base details leave mismatch counts unavailable while coverage depth retains all eligible alignments.');
  if (wanted.has('report')) notes.push('Read counts are unique processed reads; mapped alignment rows may include supplementary segments. Row limits leave coverage and post-filter counts unchanged. Summary depth and percentages are rounded for display.');
  return notes;
}
