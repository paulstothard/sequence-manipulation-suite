import { READ_MAPPING_HARD_LIMITS } from "../../core/read-mapping-coverage-options.js";
import {
  MAX_VIEWER_ALIGNED_READ_BASES,
  defaultReadMappingCoverageOptions,
  readMappingCoverageOptionBounds,
  readMappingAlignmentColumns,
  readMappingCoverageColumns
} from "../../core/read-mapping-coverage.js";

export const readMappingCoverageMetadata = {
  id: "read-mapping-coverage",
  name: "Read Mapping Coverage",
  category: "High-Throughput Sequencing",
  tags: ["DNA", "RNA", "FASTA", "FASTQ", "alignment", "coordinates", "plot"],
  summary: "Map local DNA/RNA reads to reference sequences and summarize filtered alignment coverage.",
  whenToUse: "Inspect coverage gaps, uneven depth and mapped alignments on small local DNA/RNA references.",
  inputType: "Reference DNA/RNA sequence or FASTA records plus single-end or paired FASTQ/FASTQ.GZ reads; FASTA reads are accepted when qualities are unavailable",
  outputType: "Coverage plot, mapped read table, coverage table, coverage viewer, or summary report",
  splitInput: {
    separator: "---",
    panels: [
      {
        id: "reference",
        label: "Reference",
        dropLabel: "Drop one reference DNA/RNA sequence or FASTA records here",
        accept: ".txt,.fa,.fasta,.fna,.fa.gz,.fasta.gz,.fna.gz,.gz"
      },
      {
        id: "reads",
        label: "Reads",
        dropLabel: "Drop FASTQ or FASTQ.GZ reads here",
        description: "Use FASTQ/FASTQ.GZ for real read data. FASTA reads are accepted when qualities are unavailable.",
        accept: ".fa,.fasta,.fna,.fa.gz,.fasta.gz,.fna.gz,.fastq,.fq,.fastq.gz,.fq.gz,.gz,.txt"
      }
    ]
  },
  runInWorker: true,
  workerModule: "../tools/read-mapping-coverage/run.js",
  workerExport: "runReadMappingCoverage",
  workflow: {
    requestedOutputStreamsOption: "requestedReadMappingOutputs",
    inputs: [
      { id: "input", kind: "text", mediaType: "text/plain" },
      { id: "sequenceRecords", kind: "sequence-records", alphabet: "dna-rna" }
    ],
    outputs: [
      { id: "primary", kind: "text", mediaType: "image/svg+xml" },
      { id: "plot", kind: "text", mediaType: "image/svg+xml", outputFormat: "coverage-plot", label: "Coverage plot" },
      { id: "viewer", kind: "viewer", viewerType: "dna-sequence-viewer", outputFormat: "interactive-viewer", label: "Coverage viewer" },
      {
        id: "table",
        outputFormat: "alignment-table",
        kind: "table",
        schema: "read-mapping-alignments",
        label: "Mapped read table",
        columns: readMappingAlignmentColumns
      },
      {
        id: "coverageTable",
        outputFormat: "coverage-table",
        kind: "table",
        schema: "read-mapping-coverage",
        label: "Coverage table",
        columns: readMappingCoverageColumns
      },
      { id: "report", kind: "text", mediaType: "text/plain", outputFormat: "summary-report", label: "Summary report" },
      { id: "warnings", kind: "warnings" }
    ]
  },
  options: [
    {
      type: "group",
      id: "readSource",
      label: "Read source",
      options: [
        {
          id: "readLayout",
          type: "radio",
          placement: "input",
          presentation: "tabs",
          label: "Read layout",
          defaultValue: defaultReadMappingCoverageOptions.readLayout,
          choices: [
            { value: "single", label: "Single-end" },
            { value: "paired", label: "Paired-end" }
          ],
          help: "Paired-end mode accepts matching R1/R2 FASTQ or FASTQ.GZ read sets. FASTA reads are accepted when qualities are unavailable."
        }
      ]
    },
    {
      type: "group",
      label: "Mapping",
      options: [
        {
          id: "alignmentEngine",
          type: "radio",
          label: "Alignment method",
          defaultValue: defaultReadMappingCoverageOptions.alignmentEngine,
          choices: [
            { value: "minimap2", label: "Minimap2 read mapping" },
            { value: "exact", label: "Exact-match screen" }
          ],
          help: "Minimap2 is preferred for real read mapping. Select exact-match screening for simple deterministic checks."
        },
        {
          id: "minimap2Preset",
          type: "select",
          label: "Read type",
          defaultValue: defaultReadMappingCoverageOptions.minimap2Preset,
          choices: [
            { value: "sr", label: "Short reads" },
            { value: "map-ont", label: "Oxford Nanopore reads" },
            { value: "map-pb", label: "PacBio reads" },
            { value: "none", label: "Standard minimap2" }
          ],
          visibleWhen: { option: "alignmentEngine", value: "minimap2" },
          help: "Chooses the minimap2 preset used for mapping. Short reads, Oxford Nanopore reads, and PacBio reads tune minimap2 for those read types; Standard minimap2 runs without a read-type preset."
        },
        {
          id: "minMapq",
          type: "number",
          label: "Minimum MAPQ",
          defaultValue: defaultReadMappingCoverageOptions.minMapq,
          min: readMappingCoverageOptionBounds.minMapq.min,
          max: readMappingCoverageOptionBounds.minMapq.max,
          step: 1
        },
        {
          id: "minAlignedBases",
          type: "number",
          label: "Minimum aligned bases",
          defaultValue: defaultReadMappingCoverageOptions.minAlignedBases,
          min: readMappingCoverageOptionBounds.minAlignedBases.min,
          max: readMappingCoverageOptionBounds.minAlignedBases.max,
          step: 1
        }
      ]
    },
    {
      type: "group",
      label: "Coverage",
      visibleWhen: {
        option: "outputFormat",
        value: ["coverage-plot", "coverage-table", "interactive-viewer", "summary-report"]
      },
      options: [
        {
          id: "coverageWindowSize",
          type: "number",
          label: "Coverage window size",
          defaultValue: defaultReadMappingCoverageOptions.coverageWindowSize,
          min: readMappingCoverageOptionBounds.coverageWindowSize.min,
          max: readMappingCoverageOptionBounds.coverageWindowSize.max,
          step: 10,
          help: "Use 0 for automatic windowing. SMS3 chooses a window size that keeps the plot readable across all reference records."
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
          defaultValue: defaultReadMappingCoverageOptions.outputFormat,
          choices: [
            { showcase: "read-coverage-plot", value: "coverage-plot", label: "Coverage plot" },
            { showcase: false, value: "alignment-table", label: "Mapped read table" },
            { showcase: false, value: "coverage-table", label: "Coverage table" },
            { showcase: "coverage-viewer", value: "interactive-viewer", label: "Coverage viewer" },
            { showcase: false, value: "summary-report", label: "Summary report" }
          ]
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
        { type: "limit-value", label: "Source characters", value: READ_MAPPING_HARD_LIMITS.maxSourceCharacters, help: "Total reference/read input." },
        { type: "limit-value", label: "Reference bases (fixed ceiling)", value: READ_MAPPING_HARD_LIMITS.maxReferenceBases, help: "Applies when the configurable reference limit is disabled." },
        { type: "limit-value", label: "Reference records", value: READ_MAPPING_HARD_LIMITS.maxReferenceRecords, help: "Includes all supplied references." },
        { type: "limit-value", label: "Supplied reads (fixed ceiling)", value: READ_MAPPING_HARD_LIMITS.maxReads, help: "Across mates, including reads beyond the requested read cap." },
        { type: "limit-value", label: "Read sequence symbols", value: READ_MAPPING_HARD_LIMITS.maxReadBases, help: "Across supplied mates before cleanup and read capping." },
        { type: "limit-value", label: "Bases per read", value: READ_MAPPING_HARD_LIMITS.maxReadLength, help: "Applies to FASTA and FASTQ reads." },
        { type: "limit-value", label: "Exact-match search budget", value: READ_MAPPING_HARD_LIMITS.maxExactSearchBases, help: "Reference bases × processed reads × both strands; choose minimap2 for larger searches." },
        { type: "limit-value", label: "Native SAM characters", value: READ_MAPPING_HARD_LIMITS.maxSamCharacters, help: "Bounds the alignment text accepted from minimap2." },
        { type: "limit-value", label: "Aligned read bases in the interactive viewer", value: MAX_VIEWER_ALIGNED_READ_BASES,
          help: "The viewer shows up to this many aligned read bases; summary and table outputs retain their own stated limits." },
        {
          id: "maxReferenceBases",
          type: "number",
          label: "Maximum reference bases",
          defaultValue: defaultReadMappingCoverageOptions.maxReferenceBases,
          min: readMappingCoverageOptionBounds.maxReferenceBases.min,
          max: readMappingCoverageOptionBounds.maxReferenceBases.max,
          step: 1000
        },
        {
          id: "maxReads",
          type: "number",
          label: "Maximum reads",
          defaultValue: defaultReadMappingCoverageOptions.maxReads,
          min: readMappingCoverageOptionBounds.maxReads.min,
          max: readMappingCoverageOptionBounds.maxReads.max,
          step: 1000
        },
        {
          id: "maxReportedAlignments",
          type: "number",
          label: "Maximum mapped read rows",
          defaultValue: defaultReadMappingCoverageOptions.maxReportedAlignments,
          min: readMappingCoverageOptionBounds.maxReportedAlignments.min,
          max: readMappingCoverageOptionBounds.maxReportedAlignments.max,
          step: 1000
        },
        {
          id: "maxCoverageBins",
          type: "number",
          label: "Maximum coverage windows",
          defaultValue: defaultReadMappingCoverageOptions.maxCoverageBins,
          min: readMappingCoverageOptionBounds.maxCoverageBins.min,
          max: readMappingCoverageOptionBounds.maxCoverageBins.max,
          step: 100
        }
      ]
    },
    {
      id: "methodsAndCitations",
      type: "note",
      text: "Uses local minimap2 for read mapping. Select the exact-match screen for small deterministic checks."
    }
  ]
};
