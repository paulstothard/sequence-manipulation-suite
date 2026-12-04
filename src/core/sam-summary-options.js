export const SAM_MAX_REGION_ALIGNMENTS = 1000;
export const samAnalysisDefaults = Object.freeze({ chromosome: '', regionStart: null, regionEnd: null, maxAlignments: 200 });
export const samSummaryDefaults = Object.freeze({ ...samAnalysisDefaults, chromosome: 'NC_001422.1', regionStart: 3920, regionEnd: 4130, dataSourceMode: 'sam-text', outputFormat: 'report' });
export const SAM_OUTPUT_FORMATS = Object.freeze(['report','coverage-tsv','alignment-tsv','reference-tsv','flag-tsv','region-svg','interactive-viewer']);
function integer(value, fallback, label, max = 2147483647) {
  if (value === undefined || value === null || value === '') return fallback;
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 1 || number > max) throw new Error(`${label} must be an integer from 1 to ${max.toLocaleString('en-US')}.`);
  return number;
}
export function normalizeSamAnalysisOptions(options = {}, defaults = samAnalysisDefaults) {
  const normalized = {
    ...options,
    chromosome: String(options.chromosome ?? defaults.chromosome).trim(),
    regionStart: integer(options.regionStart, defaults.regionStart, 'Region start'),
    regionEnd: integer(options.regionEnd, defaults.regionEnd, 'Region end'),
    maxAlignments: integer(options.maxAlignments, defaults.maxAlignments, 'Maximum alignments', SAM_MAX_REGION_ALIGNMENTS)
  };
  if (normalized.regionStart && normalized.regionEnd && normalized.regionStart > normalized.regionEnd) throw new Error('Region start must be at or before region end.');
  if (!options.dataSourceMode && options.indexedBamFile && options.bamIndexFile) normalized.dataSourceMode = 'indexed-bam';
  return normalized;
}
export function normalizeSamSummaryOptions(options = {}) {
  const outputFormat = options.outputFormat ?? samSummaryDefaults.outputFormat;
  if (!SAM_OUTPUT_FORMATS.includes(outputFormat)) throw new Error('Unsupported SAM/BAM output type.');
  const dataSourceMode = options.dataSourceMode ?? (options.indexedBamFile && options.bamIndexFile ? 'indexed-bam' : samSummaryDefaults.dataSourceMode);
  if (!['sam-text','indexed-bam'].includes(dataSourceMode)) throw new Error('Unsupported SAM/BAM input mode.');
  const requested = requestedSamOutputs({...options, outputFormat});
  const regionOutput = ['alignments','regionSvg','viewer'].some(id => requested.has(id));
  const regionRequired = dataSourceMode === 'indexed-bam' || regionOutput;
  const normalized = normalizeSamAnalysisOptions({
    ...options, dataSourceMode,
    ...(!regionRequired ? {chromosome:'',regionStart:null,regionEnd:null} : {}),
    ...(!regionOutput ? {maxAlignments:samAnalysisDefaults.maxAlignments} : {})
  }, regionRequired ? samSummaryDefaults : samAnalysisDefaults);
  return {...normalized, outputFormat, dataSourceMode, samRegionRequired:regionRequired, includeSamRegionPreview:regionOutput};
}

export function requireSamRegionPosition(value, label) {
  const number = integer(value, null, `Indexed BAM ${label}`);
  if (number === null) throw new Error(`Indexed BAM queries require a positive 1-based ${label}.`);
  return number;
}

export const samOutputFormatByStream = Object.freeze({report:'report', coverage:'coverage-tsv', alignments:'alignment-tsv', references:'reference-tsv', flags:'flag-tsv', regionSvg:'region-svg', viewer:'interactive-viewer'});
export function requestedSamOutputs(options) {
  const wanted = new Set((Array.isArray(options.requestedSamOutputs) ? options.requestedSamOutputs : []).filter(id => Object.hasOwn(samOutputFormatByStream, id)));
  wanted.add(Object.keys(samOutputFormatByStream).find(id => samOutputFormatByStream[id] === options.outputFormat));
  return wanted;
}
