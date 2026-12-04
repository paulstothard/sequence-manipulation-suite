export const FASTA_REGION_LIMITS = Object.freeze({
  sourceCharacters: 50000000,
  lineCharacters: 1000000,
  sourceLines: 1000000,
  rangeCharacters: 1000000,
  requestedRegions: 10000,
  requestedCharacters: 5000000,
  sidecarBytes: 20000000,
  outputCharacters: 20000000
});

export const FASTA_REGION_DEFAULTS = Object.freeze({
  maxBasesPerRegion: 1000000,
  recordAlphabet: "unspecified",
  outputFormat: "fasta"
});
