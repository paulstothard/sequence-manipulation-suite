import { FASTA_LENGTH_FILTER_DEFAULTS, fastaLengthFilterTableColumns } from "../../core/fasta-length-filter.js";
import { STREAMED_FASTA_SCAN_NOTE } from "../fasta-input-policy.js";
import { makeFastaSourceInputOptions } from "../fasta-source-options.js";

export const fastaLengthFilterMetadata = {
  id: "fasta-length-filter",
  name: "FASTA Filter / Select",
  category: "FASTA",
  tags: ["DNA", "RNA", "protein", "FASTA"],
  summary: "Select FASTA records by length, title text, sequence text, GC percent, or ambiguous-character count, then optionally sort, trim terminal poly-A/T tails, or join selected records.",
  whenToUse: "Select records from a FASTA file using length or text criteria, then inspect or export the selected or non-selected records. Use GC and ambiguous-character criteria for nucleotide data.",
  inputType: "FASTA records or one plain sequence",
  outputType: "Selected FASTA, non-selected FASTA, report, table",
  workflow: {
    requestedOutputStreamsOption: "requestedOutputStreams",
    inputs: [
      { id: "input", kind: "text", mediaType: "text/plain" },
      { id: "sequenceRecords", outputFormat: "filtered-fasta", kind: "sequence-records" }
    ],
    outputs: [
      { id: "primary", kind: "text", mediaType: "text/plain" },
      { id: "filteredFasta", outputFormat: "filtered-fasta", kind: "text", mediaType: "text/x-fasta" },
      { id: "removedFasta", outputFormat: "removed-fasta", kind: "text", mediaType: "text/x-fasta" },
      { id: "report", outputFormat: "report", kind: "text", mediaType: "text/plain" },
      { id: "table", outputFormat: "tsv", kind: "table", schema: "fasta-length-filter", columns: fastaLengthFilterTableColumns },
      { id: "sequenceRecords", kind: "sequence-records" },
      { id: "warnings", kind: "warnings" }
    ]
  },
  runInWorker: true,
  workerModule: "../tools/fasta-length-filter/run.js",
  workerExport: "runFastaLengthFilter",
  options: [
    ...makeFastaSourceInputOptions({ includeStreamedFile: true }),
    {
      id: "minLength",
      type: "number",
      label: "Minimum length",
      defaultValue: FASTA_LENGTH_FILTER_DEFAULTS.minLength,
      min: 0,
      step: 1
    },
    {
      id: "maxLength",
      type: "number",
      label: "Maximum length",
      defaultValue: FASTA_LENGTH_FILTER_DEFAULTS.maxLength,
      min: 0,
      step: 1,
      help: "Use 0 to apply no maximum length. Leave blank to use the default."
    },
    {
      id: "titleContains",
      type: "text",
      label: "Title contains",
      defaultValue: FASTA_LENGTH_FILTER_DEFAULTS.titleContains,
      help: "Optional case-insensitive text that must appear in the FASTA title."
    },
    {
      id: "sequenceContains",
      type: "text",
      label: "Sequence contains",
      defaultValue: FASTA_LENGTH_FILTER_DEFAULTS.sequenceContains,
      help: "Optional ungapped sequence text that must appear in the record sequence."
    },
    {
      id: "minGcPercent",
      type: "text",
      label: "Minimum GC %",
      defaultValue: FASTA_LENGTH_FILTER_DEFAULTS.minGcPercent,
      help: "GC percentage uses A/C/G/T/U bases as the denominator. Leave blank to ignore."
    },
    {
      id: "maxGcPercent",
      type: "text",
      label: "Maximum GC %",
      defaultValue: FASTA_LENGTH_FILTER_DEFAULTS.maxGcPercent,
      help: "GC percentage uses A/C/G/T/U bases as the denominator. Leave blank to ignore."
    },
    {
      id: "maxAmbiguousCount",
      type: "text",
      label: "Maximum ambiguous characters",
      defaultValue: FASTA_LENGTH_FILTER_DEFAULTS.maxAmbiguousCount,
      help: "Optional criterion counting characters outside A/C/G/T/U."
    },
    {
      id: "selectionAction",
      type: "radio",
      label: "Action for matching records",
      defaultValue: FASTA_LENGTH_FILTER_DEFAULTS.selectionAction,
      help: "The selected FASTA output contains the records produced by this action. The non-selected FASTA output is available separately for audit or recovery.",
      choices: [
        { value: "keep", label: "Keep matching records" },
        { value: "remove", label: "Remove matching records" }
      ]
    },
    {
      id: "sortMode",
      type: "select",
      label: "Sort selected records",
      defaultValue: FASTA_LENGTH_FILTER_DEFAULTS.sortMode,
      choices: [
        { value: "input", label: "Keep input order" },
        { value: "length-asc", label: "Length, shortest first" },
        { value: "length-desc", label: "Length, longest first" },
        { value: "title-asc", label: "Title, A to Z" },
        { value: "title-desc", label: "Title, Z to A" },
        { value: "gc-asc", label: "GC %, low to high" },
        { value: "gc-desc", label: "GC %, high to low" },
        { value: "ambiguous-asc", label: "Ambiguous count, low to high" },
        { value: "ambiguous-desc", label: "Ambiguous count, high to low" }
      ]
    },
    {
      type: "group",
      label: "Selected-record cleanup",
      options: [
        {
          id: "trimTerminalPolyAt",
          type: "checkbox",
          label: "Trim terminal poly-A/T tails",
          defaultValue: FASTA_LENGTH_FILTER_DEFAULTS.trimTerminalPolyAt,
          help: "Removes only long terminal A runs at the 3' end and T/U runs at the 5' end of selected records."
        },
        {
          id: "polyAtMinLength",
          type: "number",
          label: "Minimum A/T run",
          defaultValue: FASTA_LENGTH_FILTER_DEFAULTS.polyAtMinLength,
          min: 1,
          max: 1000,
          step: 1,
          visibleWhen: { option: "trimTerminalPolyAt", value: true }
        },
        {
          id: "joinSelectedRecords",
          type: "checkbox",
          label: "Join selected records into one FASTA record",
          defaultValue: FASTA_LENGTH_FILTER_DEFAULTS.joinSelectedRecords,
          help: "Concatenates the selected records after filtering, sorting, and optional tail trimming. Useful for aggregate CDS/codon-use summaries."
        },
        {
          id: "joinedTitle",
          type: "text",
          label: "Joined FASTA title",
          defaultValue: FASTA_LENGTH_FILTER_DEFAULTS.joinedTitle,
          visibleWhen: { option: "joinSelectedRecords", value: true }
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
          label: "Format",
          defaultValue: FASTA_LENGTH_FILTER_DEFAULTS.outputFormat,
          choices: [
            { showcase: false, value: "filtered-fasta", label: "Selected records FASTA" },
            { showcase: false, value: "removed-fasta", label: "Non-selected records FASTA" },
            { showcase: false, value: "report", label: "Summary report" },
            { showcase: false, value: "tsv", label: "Decision table" }
          ]
        }
      ]
    },
    {
      id: "compressedInputNote",
      type: "note",
      text: STREAMED_FASTA_SCAN_NOTE
    },
    {
      type: "group",
      label: "Limits",
      collapsible: true,
      collapsed: true,
      options: [
        {
          id: "streamingLimitsNote",
          type: "note",
          text: "These ceilings apply to accepted records, source files and generated outputs. Report and table runs retain sequence text only when a FASTA or sequence-record output is requested."
        }
      ]
    }
  ]
};
