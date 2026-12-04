export const proteinArchiveOutputOption = {
  id: "outputFormat",
  type: "radio",
  label: "Output format",
  defaultValue: "features-tsv",
  choices: [
    { showcase: false, value: "features-tsv", label: "Feature table" },
    { showcase: "protein-sequence-figure", value: "protein-sequence-figure", label: "Protein sequence figure" },
    { showcase: "linear-protein-feature-map", value: "linear-svg-map", label: "Linear protein feature map" },
    { showcase: "protein-sequence-viewer", value: "interactive-viewer", label: "Protein sequence viewer" },
    { showcase: false, value: "protein-fasta", label: "Whole protein FASTA" },
    { showcase: false, value: "selected-feature-fasta", label: "Feature FASTA" },
    { showcase: false, value: "text-map", label: "Feature text map" },
    { showcase: false, value: "report", label: "Summary report" }
  ]
};

export function normalizeProteinArchiveOutput(value) {
  const requested = value ?? proteinArchiveOutputOption.defaultValue;
  if (!proteinArchiveOutputOption.choices.some((choice) => choice.value === requested)) {
    throw new Error("Choose a supported output format for Annotated Protein Record Extractor.");
  }
  return requested;
}

const proteinStreamFormats = Object.freeze({
  primary: null, warnings: null, table: "features-tsv", featuresTsv: "features-tsv",
  report: "report", textMap: "text-map", overview: "linear-svg-map",
  viewer: "interactive-viewer", proteinFigure: "protein-sequence-figure",
  proteinRecords: "protein-fasta", proteinFasta: "protein-fasta",
  selectedFeatureFasta: "selected-feature-fasta"
});

export function planProteinArchiveOutputs(format, requested = []) {
  if (!Array.isArray(requested) || requested.some(id => !Object.hasOwn(proteinStreamFormats, id))) {
    throw new Error("Invalid requested protein archive output streams.");
  }
  return new Set([format, ...requested.map(id => proteinStreamFormats[id] ?? format)]);
}
