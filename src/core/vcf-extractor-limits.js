export const VCF_EXTRACTOR_LIMITS = Object.freeze({
  scanFileBytes: 100 * 1024 * 1024,
  decodedBytes: 100 * 1024 * 1024,
  textCharacters: 50_000_000,
  lineCharacters: 1_000_000,
  lines: 1_000_000,
  metadataLines: 50_000,
  indexedRecords: 200_000,
  samples: 10_000,
  viewerSamplesPerVariant: 40,
  splitInfoColumns: 512,
  tableCells: 2_000_000,
  retainedCharacters: 20_000_000
});

export class VcfExtractorLimitError extends Error {
  constructor(label, limit) {
    super(`${label} exceed the fixed VCF Extractor limit of ${limit.toLocaleString("en-US")}. Use a smaller source or select fewer variants or samples.`);
    this.name = "VcfExtractorLimitError";
  }
}

export function checkVcfExtractorLimit(label, value, limit) {
  if (value > limit) throw new VcfExtractorLimitError(label, limit);
}

export function checkVcfExtractorCancelled(context = {}) {
  context.throwIfCancelled?.();
  if (context.signal?.aborted) throw new DOMException("VCF extraction cancelled.", "AbortError");
}

export function makeVcfExtractorLimitOptions() {
  const row = (id, label, value, help) => ({ id, type: "limit-value", label, value, help });
  const limits = VCF_EXTRACTOR_LIMITS;
  return [
    row("vcfExtractorFileBytes", "VCF scan file / index file", `${limits.scanFileBytes / 1048576} MiB each`,
      "Applies to VCF/VCF.GZ opened for a full scan and the TBI/CSI index, not to the indexed data file itself."),
    row("vcfExtractorInputText", "Decoded VCF", `${limits.textCharacters / 1e6} million characters · uploaded scans ${limits.decodedBytes / 1048576} MiB decoded`),
    row("vcfExtractorInputLines", "VCF lines", `${limits.lines.toLocaleString("en-US")} total · ${limits.lineCharacters.toLocaleString("en-US")} characters per line`),
    row("vcfExtractorMetadata", "VCF metadata lines / samples", `${limits.metadataLines.toLocaleString("en-US")} metadata lines · ${limits.samples.toLocaleString("en-US")} samples`),
    row("vcfExtractorIndexedRecords", "Indexed VCF records", limits.indexedRecords,
      "Larger queries are rejected; select a smaller region. Indexed output also obeys the decoded VCF character limit."),
    row("vcfExtractorInfoColumns", "Split-INFO columns", limits.splitInfoColumns, "Applies to declared and observed INFO tags combined."),
    row("vcfExtractorViewerSamples", "Viewer sample details per variant", limits.viewerSamplesPerVariant,
      "The inspector shows the first selected sample rows; use the genotype table for the selected sample set."),
    row("vcfExtractorResultSize", "VCF materialized result", `${limits.tableCells / 1e6} million table cells · ${limits.retainedCharacters / 1e6} million retained characters`)
  ];
}
