import { FASTQ_TRIM_Q30_GOOD_PERCENT, fastqPreprocessInterpretation, fastqPreprocessSummaryColumns, defaultFastqPreprocessOptions, fastqPreprocessOptionBounds } from "../../core/fastq-preprocess.js";
import { FASTQ_SUMMARY_HARD_LIMITS } from "../../core/fastq-summary.js";

export const fastqPreprocessMetadata = {
  id: "fastq-preprocess",
  name: "FASTQ Quality Trimmer",
  category: "High-Throughput Sequencing",
  tags: ["DNA", "FASTQ", "cleaning"],
  summary: "Trim Phred+33 FASTQ read tails and filter A/C/G/T/N DNA reads by quality, length and N count.",
  whenToUse: "Prepare single-end or matching paired FASTQ reads for downstream analysis with explicit quality and length filters.",
  inputType: "Single-end FASTQ text/file or paired FASTQ files",
  outputType: "Trimmed FASTQ, paired FASTQ, summary table, or trimming report",
  runtime: {
    browserBioWasm: { required: true, tool: "fastp" }
  },
  fileInput: {
    accept: ".fastq,.fq,.fastq.gz,.fq.gz,.gz,.txt",
    dropLabel: "Drop FASTQ or FASTQ.GZ here",
    directFileOption: "fastqInputFile"
  },
  workflow: {
    requestedOutputStreamsOption: "requestedFastqPreprocessOutputs",
    inputs: [{ id: "input", kind: "text", mediaType: "text/plain" }],
    outputs: [
      { id: "primary", kind: "text", mediaType: "text/plain" },
      { id: "fastq", outputFormat: "fastq", kind: "text", mediaType: "text/x-fastq", label: "Trimmed reads" },
      { id: "read1Fastq", outputFormat: "read1-fastq", kind: "text", mediaType: "text/x-fastq", label: "Trimmed R1 reads" },
      { id: "read2Fastq", outputFormat: "read2-fastq", kind: "text", mediaType: "text/x-fastq", label: "Trimmed R2 reads" },
      { id: "interleavedFastq", outputFormat: "interleaved-fastq", kind: "text", mediaType: "text/x-fastq", label: "Interleaved trimmed read pairs" },
      { id: "table", outputFormat: "table", kind: "table", schema: "fastq-preprocess-summary", columns: fastqPreprocessSummaryColumns, label: "Summary table" },
      { id: "report", outputFormat: "report", kind: "text", mediaType: "text/plain", label: "Summary report" },
      { id: "warnings", kind: "warnings" }
    ]
  },
  runInWorker: true,
  workerModule: "../tools/fastq-preprocess/run.js",
  workerExport: "runFastqPreprocess",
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
          defaultValue: defaultFastqPreprocessOptions.readLayout,
          choices: [
            { value: "single", label: "Single-end" },
            { value: "paired", label: "Paired-end" }
          ],
          help: "Paired-end mode requires matching names/order and equal record counts. A failing mate discards the whole pair; no orphan reads are exported."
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
      example: `@trim_pair_1/1
ACGTACGTACGTACGTACGTACGTACGTACGT
+
IIIIIIIIIIIIIIIIIIIIIIIIIIIIIIII
@trim_pair_2/1
TTTTCCCCAAAAGGGGTTTTCCCCAAAAGGGG
+
IIIIIIIIIIIIIIIIIIIIIIIIIIII!!!!`,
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
      example: `@trim_pair_1/2
TGCATGCATGCATGCATGCATGCATGCATGCA
+
IIIIIIIIIIIIIIIIIIIIIIIIIIIIIIII
@trim_pair_2/2
GGGGAAAACCCCTTTTGGGGAAAACCCCTTTT
+
IIIIIIIIIIIIIIIIIIIIIIIIIIII!!!!`,
      visibleWhen: { option: "readLayout", value: "paired" },
      help: "Second mate FASTQ or FASTQ.GZ file."
    },
    {
      type: "group",
      label: "Read trimming and filters",
      options: [
        {
          id: "qualityCutoff",
          type: "number",
          label: "Quality cutoff",
          defaultValue: defaultFastqPreprocessOptions.qualityCutoff,
          min: fastqPreprocessOptionBounds.qualityCutoff[0],
          max: fastqPreprocessOptionBounds.qualityCutoff[1],
          help: "Phred+33 bases below this score count as low quality. Tail trimming requires Q2–30; filtering with tail trimming off supports Q2–40."
        },
        {
          id: "maxLowQualityPercent",
          type: "number",
          label: "Maximum low-quality bases %",
          defaultValue: defaultFastqPreprocessOptions.maxLowQualityPercent,
          min: fastqPreprocessOptionBounds.maxLowQualityPercent[0],
          max: fastqPreprocessOptionBounds.maxLowQualityPercent[1],
          step: 1,
          help: "Whole percent. Discard reads when more than this percentage of retained bases are below the quality cutoff."
        },
        {
          id: "minimumLength",
          type: "number",
          label: "Minimum retained length",
          defaultValue: defaultFastqPreprocessOptions.minimumLength,
          min: fastqPreprocessOptionBounds.minimumLength[0],
          max: fastqPreprocessOptionBounds.minimumLength[1]
        },
        {
          id: "maximumNCount",
          type: "number",
          label: "Maximum N bases per read",
          defaultValue: defaultFastqPreprocessOptions.maximumNCount,
          min: fastqPreprocessOptionBounds.maximumNCount[0],
          max: fastqPreprocessOptionBounds.maximumNCount[1]
        },
        {
          id: "trimTailLowQuality",
          type: "checkbox",
          label: "Trim low-quality read tails",
          help: fastqPreprocessInterpretation.tailMethod,
          defaultValue: defaultFastqPreprocessOptions.trimTailLowQuality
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
          dependsOn: "readLayout",
          defaultValue: defaultFastqPreprocessOptions.outputFormat,
          choices: [
            { showcase: false, value: "fastq", label: "Trimmed FASTQ", dependsOnValue: "single" },
            { showcase: false, value: "interleaved-fastq", label: "Interleaved paired FASTQ", dependsOnValue: "paired" },
            { showcase: false, value: "read1-fastq", label: "Read 1 trimmed FASTQ", dependsOnValue: "paired" },
            { showcase: false, value: "read2-fastq", label: "Read 2 trimmed FASTQ", dependsOnValue: "paired" },
            { showcase: false, value: "report", label: "Trimming report", always: true },
            { showcase: false, value: "table", label: "Summary table", always: true, resultView: { kind: "table", streamId: "table" } }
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
          help: "Reject inputs exceeding this total number of individual reads across both mates.",
          defaultValue: defaultFastqPreprocessOptions.maxReads,
          min: fastqPreprocessOptionBounds.maxReads[0],
          max: fastqPreprocessOptionBounds.maxReads[1]
        },
        {
          id: "maxInputBases",
          type: "number",
          label: "Maximum input bases",
          help: "Reject inputs exceeding this total number of sequence bases across both mates.",
          defaultValue: defaultFastqPreprocessOptions.maxInputBases,
          min: fastqPreprocessOptionBounds.maxInputBases[0],
          max: fastqPreprocessOptionBounds.maxInputBases[1]
        },
        {
          id: "maxInputBytes",
          type: "number",
          label: "Maximum source bytes",
          defaultValue: defaultFastqPreprocessOptions.maxInputBytes,
          min: fastqPreprocessOptionBounds.maxInputBytes[0],
          max: fastqPreprocessOptionBounds.maxInputBytes[1],
          help: "Reject each pasted or uploaded source above this byte limit, including decompressed FASTQ bytes. Use command-line tools for larger jobs."
        },
        { id: "fastqRecordBounds", type: "note", text: `Fixed record bounds: each line at most ${FASTQ_SUMMARY_HARD_LIMITS.maxReadLength.toLocaleString()} characters; title/separator at most ${FASTQ_SUMMARY_HARD_LIMITS.maxTitleCharacters.toLocaleString()}. Unwrapped four-line FASTQ is required.` }
      ]
    },
    {
      id: "methodsAndCitations",
      type: "note",
      text: `Phred+33, unwrapped A/C/G/T/N DNA FASTQ. Sequence case is normalized. ${fastqPreprocessInterpretation.preprocessingScope} Q30 table flags are heuristic: good at ≥${FASTQ_TRIM_Q30_GOOD_PERCENT}%, review below.`
    }
  ]
};
