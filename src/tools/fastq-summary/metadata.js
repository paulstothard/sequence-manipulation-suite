import {
  FASTQ_SUMMARY_HARD_LIMITS,
  defaultFastqSummaryOptions,
  fastqSummaryOptionBounds,
  fastqDistributionColumns,
  fastqPerBaseQualityColumns,
  fastqSummaryColumns
} from "../../core/fastq-summary.js";

export const fastqSummaryMetadata = {
  id: "fastq-summary",
  name: "FASTQ QC Report",
  category: "High-Throughput Sequencing",
  tags: ["DNA", "FASTQ", "plot", "statistics"],
  summary: "Summarize FASTQ read lengths, Phred+33 quality, base composition and exact repeated sequences in reports, tables and QC plots.",
  whenToUse: "Review single-end or paired FASTQ read quality and composition before or after trimming and filtering.",
  inputType: "Single-end FASTQ text/file or paired FASTQ files",
  outputType: "FASTQ summary report, tables, or QC plots",
  fileInput: {
    accept: ".fastq,.fq,.fastq.gz,.fq.gz,.gz,.txt",
    dropLabel: "Drop FASTQ or FASTQ.GZ here",
    directFileOption: "fastqInputFile"
  },
  workflow: {
    requestedOutputStreamsOption: "requestedFastqOutputs",
    inputs: [{ id: "input", kind: "text", mediaType: "text/plain" }],
    outputs: [
      { id: "primary", kind: "text", mediaType: "text/plain" },
      { id: "report", outputFormat: "report", kind: "text", mediaType: "text/plain" },
      { id: "table", outputFormat: "tsv", kind: "table", schema: "fastq-summary", columns: fastqSummaryColumns },
      { id: "perBaseQuality", outputFormat: "per-base-quality-tsv", kind: "table", schema: "fastq-per-base-quality", columns: fastqPerBaseQualityColumns },
      { id: "lengthDistribution", outputFormat: "length-distribution-tsv", kind: "table", schema: "fastq-length-distribution", columns: fastqDistributionColumns },
      { id: "gcDistribution", outputFormat: "gc-distribution-tsv", kind: "table", schema: "fastq-gc-distribution", columns: fastqDistributionColumns },
      { id: "readQualityDistribution", outputFormat: "read-quality-distribution-tsv", kind: "table", schema: "fastq-read-quality-distribution", columns: fastqDistributionColumns },
      { id: "nDistribution", outputFormat: "n-distribution-tsv", kind: "table", schema: "fastq-n-distribution", columns: fastqDistributionColumns },
      { id: "plot", outputFormat: "quality-svg", kind: "text", mediaType: "image/svg+xml" },
      { id: "warnings", kind: "warnings" }
    ]
  },
  runInWorker: true,
  workerModule: "../tools/fastq-summary/run.js",
  workerExport: "runFastqSummary",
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
          defaultValue: defaultFastqSummaryOptions.readLayout,
          choices: [
            { value: "single", label: "Single-end" },
            { value: "paired", label: "Paired-end" }
          ],
          help: "Paired-end mode validates matching R1/R2 names and counts, then pools individual reads for QC. Duplicate checks compare individual sequences across both mates."
        }
      ]
    },
    {
      id: "read1FastqFile",
      type: "file",
      placement: "input",
      label: "Read 1 FASTQ file",
      accept: ".fastq,.fq,.fastq.gz,.fq.gz,.gz,.txt",
      defaultValue: null,
      dropLabel: "Drop R1 FASTQ here",
      pasteArea: true,
      pasteName: "reads_R1.fastq",
      pastePlaceholder: "Paste R1 FASTQ reads here",
      pasteRows: 8,
      example: `@qc_pair_1/1
ACGTACGTACGTACGT
+
IIIIIIIIIIIIIIII
@qc_pair_2/1
TTTTCCCCAAAAGGGG
+
HHHHHHHHHHHHHHHH`,
      visibleWhen: { option: "readLayout", value: "paired" },
      help: "First mate FASTQ or FASTQ.GZ file."
    },
    {
      id: "read2FastqFile",
      type: "file",
      placement: "input",
      label: "Read 2 FASTQ file",
      accept: ".fastq,.fq,.fastq.gz,.fq.gz,.gz,.txt",
      defaultValue: null,
      dropLabel: "Drop R2 FASTQ here",
      pasteArea: true,
      pasteName: "reads_R2.fastq",
      pastePlaceholder: "Paste R2 FASTQ reads here",
      pasteRows: 8,
      example: `@qc_pair_1/2
TGCATGCATGCATGCA
+
IIIIIIIIIIIIIIII
@qc_pair_2/2
GGGGAAAACCCCTTTT
+
FFFFFFFFFFFFFFFF`,
      visibleWhen: { option: "readLayout", value: "paired" },
      help: "Second mate FASTQ or FASTQ.GZ file."
    },
    {
      type: "group",
      label: "Output format",
      options: [
        {
          id: "outputFormat",
          type: "radio",
          label: "Output format",
          defaultValue: defaultFastqSummaryOptions.outputFormat,
          choices: [
            { showcase: false, value: "report", label: "Summary report" },
            { showcase: false, value: "tsv", label: "Summary table", resultView: { kind: "table", streamId: "table" } },
            { showcase: false, value: "per-base-quality-tsv", label: "Per-base quality table", resultView: { kind: "table", streamId: "perBaseQuality" } },
            { showcase: false, value: "length-distribution-tsv", label: "Read length distribution table", resultView: { kind: "table", streamId: "lengthDistribution" } },
            { showcase: false, value: "gc-distribution-tsv", label: "Read GC distribution table", resultView: { kind: "table", streamId: "gcDistribution" } },
            { showcase: false, value: "read-quality-distribution-tsv", label: "Read mean quality distribution table", resultView: { kind: "table", streamId: "readQualityDistribution" } },
            { showcase: false, value: "n-distribution-tsv", label: "Read N distribution table", resultView: { kind: "table", streamId: "nDistribution" } },
            { showcase: "per-base-quality-plot", value: "quality-svg", label: "Per-base quality plot" },
            { showcase: "read-mean-quality-plot", value: "read-quality-svg", label: "Read mean quality plot" },
            { showcase: "per-base-composition-plot", value: "base-composition-svg", label: "Per-base composition plot" },
            { showcase: "read-length-plot", value: "length-svg", label: "Read length plot" },
            { showcase: "read-gc-plot", value: "gc-svg", label: "Read GC plot" },
            { showcase: "read-n-distribution-plot", value: "n-distribution-svg", label: "Read N distribution plot" }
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
        {
          id: "maxReads",
          type: "number",
          label: "Maximum reads",
          defaultValue: defaultFastqSummaryOptions.maxReads,
          min: fastqSummaryOptionBounds.maxReads[0],
          max: fastqSummaryOptionBounds.maxReads[1],
          help: "Stops after this many individual reads. Paired mode retains complete pairs, rounding an odd ceiling down."
        },
        {
          id: "maxInputCharacters",
          type: "number",
          label: "Maximum pasted characters",
          defaultValue: defaultFastqSummaryOptions.maxInputCharacters,
          min: fastqSummaryOptionBounds.maxInputCharacters[0],
          max: fastqSummaryOptionBounds.maxInputCharacters[1],
          help: "Applies to pasted FASTQ text. Use the FASTQ file control for chunked worker-side reading."
        },
        {
          id: "maxPerBasePositions",
          type: "number",
          label: "Maximum per-base positions",
          defaultValue: defaultFastqSummaryOptions.maxPerBasePositions,
          min: fastqSummaryOptionBounds.maxPerBasePositions[0],
          max: fastqSummaryOptionBounds.maxPerBasePositions[1],
          help: "Per-base quality and composition tables/plots are capped at this read position. Overall read-length and quality summaries still use the processed reads."
        },
        {
          id: "maxDuplicateSequences",
          type: "number",
          label: "Maximum unique sequences tracked",
          defaultValue: defaultFastqSummaryOptions.maxDuplicateSequences,
          min: fastqSummaryOptionBounds.maxDuplicateSequences[0],
          max: fastqSummaryOptionBounds.maxDuplicateSequences[1],
          help: "Caps exact duplicate and overrepresented-read tracking."
        },
        {
          id: "fastqFixedSafetyLimits",
          type: "note",
          text: `Fixed run ceilings: ${FASTQ_SUMMARY_HARD_LIMITS.maxDecodedBytes.toLocaleString("en-US")} bytes per file and decoded source; ${FASTQ_SUMMARY_HARD_LIMITS.maxSourceCharacters.toLocaleString("en-US")} characters per source; ${FASTQ_SUMMARY_HARD_LIMITS.maxReadLength.toLocaleString("en-US")} bases per read; ${FASTQ_SUMMARY_HARD_LIMITS.maxReads.toLocaleString("en-US")} processed reads and ${FASTQ_SUMMARY_HARD_LIMITS.maxBases.toLocaleString("en-US")} processed bases. Plots accept ${FASTQ_SUMMARY_HARD_LIMITS.maxPlotRows.toLocaleString("en-US")} rows. Duplicate tracking also has a ${FASTQ_SUMMARY_HARD_LIMITS.maxTrackedSequenceCharacters.toLocaleString("en-US")} letter budget; incomplete counts are lower bounds. Extended per-base summaries stop above ${FASTQ_SUMMARY_HARD_LIMITS.maxHistogramCells.toLocaleString("en-US")} quality histogram cells. Output is limited to ${FASTQ_SUMMARY_HARD_LIMITS.maxOutputCharacters.toLocaleString("en-US")} characters.`
        }
      ]
    },
    {
      id: "methodNote",
      type: "note",
      text: "Accepts nonempty, unwrapped four-line FASTQ reads with IUPAC nucleotide letters or X and matching sequence/quality lengths. Quality scores are interpreted as Phred+33 (ASCII 33–126); older quality encodings must be converted first. Reports, tables and plots describe the processed read set; paired summaries pool individual mates."
    }
  ]
};
