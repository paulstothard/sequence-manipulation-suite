import { effectiveToolLimit } from './tool-limit-policy.js';

export const CONSENSUS_LIMITS = { characters: 20_000_000, variants: 50000, bases: 5_000_000, outputBases: 10_000_000, samples: 2000, contigs: 2000, idLength: 200, phaseBlocks: 200, outputRecords: 4000, tableCharacters: 20_000_000, samplePreviewBytes: 2_000_000 };
export const CONSENSUS_DEFAULTS = Object.freeze({sample:'',chromosome:'',regionStart:'',regionEnd:'',sequenceMode:'consensus',phasePolicy:'continuous',missingPolicy:'error',filterPolicy:'pass-or-unfiltered',unsupportedPolicy:'error',outputFormat:'fasta',consensusRefMode:'loaded',consensusVcfMode:'loaded',maxVariants:CONSENSUS_LIMITS.variants});
export const CONSENSUS_STREAM_FORMATS = Object.freeze({fasta:'fasta',sequenceRecords:'fasta',viewer:'viewer',audit:'audit',coordinates:'coordinates',map:'map',report:'report'});
export function consensusSettings(options = {}) {
  const choice = (key, allowed) => {
    const value = options[key] ?? CONSENSUS_DEFAULTS[key];
    if (!allowed.includes(value)) throw new Error(`Invalid ${key}: ${value}`);
    return value;
  };
  const integer = (key, fallback, max) => {
    const value = options[key] === '' || options[key] == null ? fallback : Number(options[key]);
    if (!Number.isSafeInteger(value) || value < 1 || value > max) throw new Error(`${key} must be an integer from 1 to ${max}.`);
    return value;
  };
  const maxIdentifierLength=effectiveToolLimit(options, 'maxIdentifierLength', CONSENSUS_LIMITS.idLength);
  const chromosome = String(options.chromosome ?? CONSENSUS_DEFAULTS.chromosome).trim();
  if(chromosome.length>maxIdentifierLength) throw new Error(`Reference / chromosome ID exceeds the maximum ${maxIdentifierLength.toLocaleString('en-US')} characters.`);
  const start = integer('regionStart', 1, Number.MAX_SAFE_INTEGER);
  const end = options.regionEnd === '' || options.regionEnd == null ? null : integer('regionEnd', 1, Number.MAX_SAFE_INTEGER);
  if (end !== null && end < start) throw new Error('Region end must be at or after region start.');
  if (!chromosome && (start !== 1 || end !== null)) throw new Error('Choose a reference / chromosome when specifying a region.');
  const outputFormat=choice('outputFormat', ['fasta','viewer','audit','coordinates','map','report']);
  const requestedOutputStreams=options.requestedOutputStreams??[];
  if(!Array.isArray(requestedOutputStreams)||requestedOutputStreams.some(id=>!['primary','warnings',...Object.keys(CONSENSUS_STREAM_FORMATS)].includes(id))) throw new Error('Invalid requested output streams for Variant Consensus Builder.');
  const outputFormats=[...new Set([outputFormat,...requestedOutputStreams.map(id=>CONSENSUS_STREAM_FORMATS[id]).filter(Boolean)])];
  return { sample: String(options.sample ?? CONSENSUS_DEFAULTS.sample).trim(), chromosome, start, end,
    mode: choice('sequenceMode', ['consensus','haplotype1','haplotype2','both']),
    phasePolicy: choice('phasePolicy', ['continuous','blocks']),
    missing: choice('missingPolicy', ['error','mask','reference']),
    filter: choice('filterPolicy', ['pass','pass-or-unfiltered','all']),
    unsupported: choice('unsupportedPolicy', ['error','skip']),
    outputFormat,outputFormats,requestedOutputStreams:[...new Set(requestedOutputStreams)],
    maxVariants: effectiveToolLimit(options, 'maxVariants', integer('maxVariants', CONSENSUS_LIMITS.variants, CONSENSUS_LIMITS.variants)),
    maxInputCharacters: effectiveToolLimit(options, 'maxInputCharacters', CONSENSUS_LIMITS.characters),
    maxReferenceBases: effectiveToolLimit(options, 'maxReferenceBases', CONSENSUS_LIMITS.bases),
    maxOutputBases: effectiveToolLimit(options, 'maxOutputBases', CONSENSUS_LIMITS.outputBases),
    maxSamples: effectiveToolLimit(options, 'maxSamplesAndContigs', CONSENSUS_LIMITS.samples),
    maxContigs: effectiveToolLimit(options, 'maxSamplesAndContigs', CONSENSUS_LIMITS.contigs),
    maxIdentifierLength,
    maxPhaseBlocks: effectiveToolLimit(options, 'maxPhaseBlocks', CONSENSUS_LIMITS.phaseBlocks),
    maxOutputRecords: effectiveToolLimit(options, 'maxOutputRecords', CONSENSUS_LIMITS.outputRecords),
    maxTableCharacters: effectiveToolLimit(options, 'maxTableCharacters', CONSENSUS_LIMITS.tableCharacters) };
}
