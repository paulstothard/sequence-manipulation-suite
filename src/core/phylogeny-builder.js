import { exportDelimitedTable } from "./table.js";
import { MUSCLE_RUNTIME } from "../vendor/biowasm/muscle-runtime.js";
import { MSA_DEFAULTS, normalizeMultipleAlignmentOptions } from "./multiple-alignment-options.js";
import {
  MULTIPLE_ALIGNMENT_ENGINES,
  alignMultipleCodingDna,
  alignMultipleSequences,
  buildNeighborJoiningTree,
  makeMultipleAlignmentReport,
  makeMultipleAlignmentTreeReport,
  multipleAlignmentDistanceTableColumns
} from "./multiple-sequence-alignment.js";

export const PHYLOGENY_SEQUENCE_TYPES = {
  dnaRna: "dna-rna",
  protein: "protein",
  codingDna: "coding-dna"
};

export const PHYLOGENY_OUTPUT_FORMATS = {
  treeViewer: "tree-viewer",
  fastTree: "fasttree-tree",
  treePlot: "tree-plot",
  treeReport: "tree-report",
  distanceTable: "distance-table",
  alignedFasta: "aligned-fasta",
  alignmentReport: "alignment-report"
};

export const PHYLOGENY_STREAM_FORMATS = Object.freeze({
  treeDocument: PHYLOGENY_OUTPUT_FORMATS.treeViewer,
  fastTree: PHYLOGENY_OUTPUT_FORMATS.fastTree,
  plot: PHYLOGENY_OUTPUT_FORMATS.treePlot,
  tree: PHYLOGENY_OUTPUT_FORMATS.treeReport,
  distanceTable: PHYLOGENY_OUTPUT_FORMATS.distanceTable,
  alignedFasta: PHYLOGENY_OUTPUT_FORMATS.alignedFasta,
  alignmentReport: PHYLOGENY_OUTPUT_FORMATS.alignmentReport,
  newick: "newick"
});

export const phylogenyDistanceTableColumns = multipleAlignmentDistanceTableColumns;

export const PHYLOGENY_DEFAULTS = Object.freeze({
  ...MSA_DEFAULTS,
  sequenceType: PHYLOGENY_SEQUENCE_TYPES.dnaRna,
  outputFormat: PHYLOGENY_OUTPUT_FORMATS.treePlot
});

export function normalizePhylogenyOptions(options = {}) {
  const sequenceType = Object.values(PHYLOGENY_SEQUENCE_TYPES).includes(options.sequenceType)
    ? options.sequenceType
    : PHYLOGENY_DEFAULTS.sequenceType;
  const outputFormat = Object.values(PHYLOGENY_STREAM_FORMATS).includes(options.outputFormat)
    ? options.outputFormat
    : PHYLOGENY_DEFAULTS.outputFormat;
  return {
    ...normalizeMultipleAlignmentOptions({ ...options, outputFormat: undefined }, sequenceType),
    sequenceType,
    outputFormat,
    materializeAlignmentRows: false,
    requestedPhylogenyOutputs: Array.isArray(options.requestedPhylogenyOutputs)
      ? [...new Set(options.requestedPhylogenyOutputs.filter(id => Object.hasOwn(PHYLOGENY_STREAM_FORMATS, id)))] : []
  };
}

export async function alignPhylogenyInput(input, rawOptions = {}, context = {}) {
  const options = normalizePhylogenyOptions(rawOptions);
  if (options.sequenceType === PHYLOGENY_SEQUENCE_TYPES.codingDna) {
    return alignMultipleCodingDna(input, options, context);
  }
  return alignMultipleSequences(input, {
    ...options,
    alphabet: options.sequenceType === PHYLOGENY_SEQUENCE_TYPES.protein ? "protein" : "dna-rna"
  }, context);
}

export function makePhylogenyDistanceTsv(distanceRows) {
  return exportDelimitedTable(phylogenyDistanceTableColumns.map(column => ({ ...column, label: column.id })), distanceRows);
}

export function makePhylogenySummaryReport(prepared, tree = {}) {
  if (!prepared?.alignment) {
    return "";
  }
  const { alignment } = prepared;
  const newick = tree.newick ?? buildNeighborJoiningTree(alignment);
  const treeReport = makeMultipleAlignmentTreeReport(alignment, { ...tree, newick });
  const alignmentReport = makeMultipleAlignmentReport(prepared);
  const alphabetLabel = alignment.alphabet === PHYLOGENY_SEQUENCE_TYPES.codingDna
    ? "coding DNA/RNA"
    : alignment.alphabet === PHYLOGENY_SEQUENCE_TYPES.protein
      ? "protein"
      : "DNA/RNA";
  return [
    "Phylogeny builder report",
    "",
    `Sequences: ${alignment.titles.length}`,
    `Input type: ${alphabetLabel}`,
    `Alignment engine: ${alignment.engine === MULTIPLE_ALIGNMENT_ENGINES.muscle ? `MUSCLE ${alignment.engineVersion || MUSCLE_RUNTIME.versionLabel}` : "SMS3 progressive"}`,
    `Tree method: neighbor joining from alignment-derived p-distance values`,
    ...(alignment.alphabet === PHYLOGENY_SEQUENCE_TYPES.codingDna
      ? [`Genetic code: ${alignment.geneticCode.id}. ${alignment.geneticCode.name}`]
      : []),
    "",
    "Newick:",
    newick,
    "",
    "Alignment summary:",
    alignmentReport,
    "",
    "Tree details:",
    treeReport
  ].join("\n");
}
