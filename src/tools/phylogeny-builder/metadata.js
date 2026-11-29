import { fastTreeMethodNote, fastTreeOutputChoice } from "../multiple-sequence-alignment/fasttree-output.js";
import { treeDocumentContract } from "../../core/tree-document-stream.js";
import {
  MULTIPLE_ALIGNMENT_ENGINES,
  MAX_MSA_SEQUENCES,
  multipleAlignmentDefaultLimits
} from "../../core/multiple-sequence-alignment.js";
import { pairwiseAlignmentDefaultLimits } from "../../core/pairwise-alignment.js";
import {
  PHYLOGENY_OUTPUT_FORMATS,
  PHYLOGENY_DEFAULTS,
  PHYLOGENY_STREAM_FORMATS,
  PHYLOGENY_SEQUENCE_TYPES,
  phylogenyDistanceTableColumns
} from "../../core/phylogeny-builder.js";
import { geneticCodes } from "../../core/genetic-code.js";

export const phylogenyBuilderMetadata = {
  id: "phylogeny-builder",
  name: "Phylogeny Builder",
  category: "Sequence Alignment & Assembly",
  tags: ["DNA", "RNA", "protein", "FASTA", "alignment", "phylogeny", "plot"],
  summary: "Align DNA/RNA, protein or coding sequences and infer a neighbor-joining or approximate maximum-likelihood tree.",
  whenToUse: "Compare a set of homologous sequences with an alignment, pairwise distance table and editable phylogenetic tree.",
  inputType: "DNA/RNA, protein, or coding DNA/RNA FASTA records",
  outputType: "Tree Viewer, phylogeny tree plot, tree report, distance table, aligned FASTA, or alignment report",
  fileInput: {
    accept: ".txt,.fa,.fasta,.fna,.faa",
    dropLabel: "Drop DNA/RNA or protein FASTA records here"
  },
  workflow: {
    requestedOutputStreamsOption: "requestedPhylogenyOutputs",
    inputs: [
      { id: "input", kind: "text", mediaType: "text/plain" },
      { id: "sequenceRecords", kind: "sequence-records", minRecords: 2 }
    ],
    outputs: [
      { ...treeDocumentContract, outputFormat: PHYLOGENY_STREAM_FORMATS.treeDocument },
      { ...treeDocumentContract, id: "fastTree", label: "FastTree tree", outputFormat: PHYLOGENY_STREAM_FORMATS.fastTree },
      { id: "newick", kind: "text", mediaType: "text/x-newick", label: "Newick tree", outputFormat: PHYLOGENY_STREAM_FORMATS.newick },
      { id: "primary", kind: "text", mediaType: "image/svg+xml" },
      { id: "plot", kind: "text", mediaType: "image/svg+xml", label: "Phylogeny tree plot", outputFormat: PHYLOGENY_STREAM_FORMATS.plot },
      { id: "tree", kind: "text", mediaType: "text/plain", label: "Tree report", outputFormat: PHYLOGENY_STREAM_FORMATS.tree },
      {
        id: "distanceTable",
        kind: "table",
        schema: "phylogeny-distance-table",
        label: "Distance table",
        outputFormat: PHYLOGENY_STREAM_FORMATS.distanceTable,
        columns: phylogenyDistanceTableColumns
      },
      { id: "alignedFasta", kind: "text", mediaType: "text/x-fasta", label: "Aligned FASTA", outputFormat: PHYLOGENY_STREAM_FORMATS.alignedFasta },
      { id: "alignmentReport", kind: "text", mediaType: "text/plain", label: "Alignment report", outputFormat: PHYLOGENY_STREAM_FORMATS.alignmentReport },
      { id: "warnings", kind: "warnings" }
    ]
  },
  runInWorker: true,
  workerModule: "../tools/phylogeny-builder/run.js",
  workerExport: "runPhylogenyBuilder",
  options: [
    {
      id: "sequenceSetup",
      type: "group",
      label: "Sequences",
      options: [
        {
          id: "sequenceType",
          type: "radio",
          label: "Sequence type",
          defaultValue: PHYLOGENY_DEFAULTS.sequenceType,
          choices: [
            { value: PHYLOGENY_SEQUENCE_TYPES.dnaRna, label: "DNA/RNA" },
            { value: PHYLOGENY_SEQUENCE_TYPES.protein, label: "Protein" },
            { value: PHYLOGENY_SEQUENCE_TYPES.codingDna, label: "Coding DNA/RNA" }
          ],
          help: "Coding DNA/RNA is read from the first cleaned base, translated, aligned in protein space and projected back to codons. Distances use the projected nucleotides. Supply homologous regions in the same orientation; existing gaps are removed before realignment."
        },
        {
          id: "geneticCode",
          type: "select",
          label: "Genetic code",
          defaultValue: PHYLOGENY_DEFAULTS.geneticCode,
          choices: geneticCodes.map((code) => ({ value: code.id, label: `${code.id}. ${code.name}` })),
          visibleWhen: { option: "sequenceType", value: PHYLOGENY_SEQUENCE_TYPES.codingDna },
          help: "Used for coding DNA/RNA translation. Incomplete trailing codons are excluded; ambiguous and stop codons are scored as X during protein alignment."
        }
      ]
    },
    {
      id: "alignmentSetup",
      type: "group",
      label: "Alignment",
      options: [
        {
          id: "alignmentEngine",
          type: "radio",
          label: "Alignment engine",
          defaultValue: PHYLOGENY_DEFAULTS.alignmentEngine,
          choices: [
            { value: MULTIPLE_ALIGNMENT_ENGINES.muscle, label: "MUSCLE" },
            { value: MULTIPLE_ALIGNMENT_ENGINES.sms3, label: "SMS3 progressive" }
          ],
          help: "MUSCLE runs locally with its nucleotide or protein model selected explicitly. SMS3 progressive uses center-star global affine alignments, IUPAC-overlap nucleotide scores or BLOSUM62 protein scores. Engine choice can change gap placement."
        }
      ]
    },
    {
      type: "group",
      label: "Output format",
      options: [
        {
          id: "outputFormat",
          type: "radio",
          label: "Output format",
          defaultValue: PHYLOGENY_DEFAULTS.outputFormat,
          choices: [
            { showcase: "tree-viewer", value: PHYLOGENY_OUTPUT_FORMATS.treeViewer, label: "Tree Viewer (neighbor joining)" },
            fastTreeOutputChoice,
            { showcase: "tree-figure", value: PHYLOGENY_OUTPUT_FORMATS.treePlot, label: "Phylogeny tree plot" },
            { showcase: false, value: PHYLOGENY_OUTPUT_FORMATS.treeReport, label: "Tree report" },
            { showcase: false, value: PHYLOGENY_OUTPUT_FORMATS.distanceTable, label: "Distance table" },
            { showcase: false, value: PHYLOGENY_OUTPUT_FORMATS.alignedFasta, label: "Aligned FASTA" },
            { showcase: false, value: PHYLOGENY_OUTPUT_FORMATS.alignmentReport, label: "Alignment report" }
          ],
          help: "p-distance is unequal literal symbols divided by compared columns, excluding a column when either sequence has a gap. U/T and different ambiguity symbols count as mismatches. Tree Viewer starts unrooted; the static plot is midpoint-rooted for display."
        }
      ]
    },
    {
      id: "advancedLimits",
      type: "group",
      label: "Limits",
      collapsible: true,
      collapsed: true,
      options: [
        { id: "maxAlignmentRecords", type: "limit-value", label: "Maximum input records", value: MAX_MSA_SEQUENCES },
        {
          id: "maxTotalSymbols",
          type: "number",
          label: "Maximum alignment input symbols",
          defaultValue: multipleAlignmentDefaultLimits.maxTotalSymbols,
          min: 1000,
          max: 1000000,
          step: 1000,
          help: "Cap on the summed cleaned sequence length before alignment."
        },
        {
          id: "maxAlignmentCells",
          type: "number",
          label: "Maximum pairwise alignment cells",
          defaultValue: pairwiseAlignmentDefaultLimits.maxAlignmentCells,
          min: 1000,
          max: pairwiseAlignmentDefaultLimits.maxAlignmentCells * 10,
          step: 100000,
          visibleWhen: { option: "alignmentEngine", value: MULTIPLE_ALIGNMENT_ENGINES.sms3 },
          help: "SMS3 progressive mode uses pairwise dynamic-programming alignments internally; this cap applies to each pairwise matrix."
        }
      ]
    },
    fastTreeMethodNote,
    {
      id: "methodsAndCitations",
      type: "note",
      text: "References:\n\nMUSCLE v5: Edgar 2022.\n\nSMS3 progressive alignment: Needleman and Wunsch 1970; Gotoh 1982; Feng and Doolittle 1987.\n\nNeighbor joining: Saitou and Nei 1987. The inferred tree is unrooted, uses uncorrected p-distances and has no bootstrap support estimates. Negative inferred branches are set to zero; tree path lengths can then differ from the distance table."
    }
  ]
};
