import { FASTA_RECORD_SOURCE_LIMITS } from "../../core/fasta-record-source.js";
import { fastaValidationTableColumns, FASTA_SUMMARIZER_LIMITS } from "../../core/fasta-validator.js";
import { STREAMED_FASTA_SCAN_NOTE } from "../fasta-input-policy.js";
import { makeFastaSourceInputOptions } from "../fasta-source-options.js";

export const fastaValidatorNormalizerMetadata = {
  id: "fasta-validator-normalizer",
  name: "FASTA Summarizer",
  category: "FASTA",
  tags: ["DNA", "RNA", "protein", "FASTA", "validation", "format conversion", "statistics"],
  summary: "Count FASTA records, identify duplicate titles or sequences, and report formatting issues.",
  whenToUse: "Review FASTA record counts, title/sequence duplicates and formatting, or export records with standardized line wrapping.",
  inputType: "FASTA records",
  outputType: "Summary report, normalized FASTA, table",
  workflow: {
    requestedOutputStreamsOption: "requestedOutputStreams",
    inputs: [{ id: "input", kind: "text", mediaType: "text/plain" }],
    outputs: [
      { id: "primary", kind: "text", mediaType: "text/plain" },
      { id: "report", kind: "text", mediaType: "text/plain", outputFormat: "report" },
      { id: "fasta", kind: "text", mediaType: "text/x-fasta", outputFormat: "fasta" },
      {
        id: "table",
        outputFormat: "tsv",
        kind: "table",
        schema: "fasta-validation",
        columns: fastaValidationTableColumns
      },
      { id: "warnings", kind: "warnings" }
    ]
  },
  runInWorker: true,
  workerModule: "../tools/fasta-validator-normalizer/run.js",
  workerExport: "runFastaValidatorNormalizer",
  options: [
    ...makeFastaSourceInputOptions({ includeStreamedFile: true }),
    {
      id: "checkReverseComplement",
      type: "checkbox",
      label: "Check for reverse-complement duplicates",
      defaultValue: false,
      help: "Also flags records whose sequence is the reverse complement of another FASTA record. Useful for DNA/RNA record QC."
    },
    {
      type: "group",
      label: "Output format",
      options: [
        {
          id: "outputFormat",
          type: "radio",
          label: "Format",
          defaultValue: "report",
          choices: [
            { showcase: false, value: "report", label: "Summary report" },
            { showcase: false, value: "fasta", label: "Normalized FASTA" },
            { showcase: false, value: "tsv", label: "Record table" }
          ]
        }
      ]
    },
    {
      id: "scopeNote",
      type: "note",
      text: `This tool summarizes FASTA structure and duplicates. ${STREAMED_FASTA_SCAN_NOTE}`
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
          text: `Source budgets: ${FASTA_RECORD_SOURCE_LIMITS.maxSourceBytes / (1024 * 1024)} MiB source files, ${FASTA_RECORD_SOURCE_LIMITS.maxDecodedBytes / (1024 * 1024)} MiB decoded text, ${FASTA_RECORD_SOURCE_LIMITS.maxRecords.toLocaleString("en-US")} records and ${FASTA_RECORD_SOURCE_LIMITS.maxAcceptedBases.toLocaleString("en-US")} sequence characters. Headers: ${FASTA_RECORD_SOURCE_LIMITS.maxHeaderCharacters.toLocaleString("en-US")} characters each and ${FASTA_RECORD_SOURCE_LIMITS.maxTotalHeaderCharacters.toLocaleString("en-US")} total. FAI/GZI sidecars: ${FASTA_RECORD_SOURCE_LIMITS.maxIndexBytes / (1024 * 1024)} MiB each. Selected materialized output: ${FASTA_SUMMARIZER_LIMITS.maxMaterializedOutputCharacters.toLocaleString("en-US")} characters. Reverse-complement duplicate check: ${FASTA_SUMMARIZER_LIMITS.maxReverseComplementBases.toLocaleString("en-US")} retained sequence characters.`
        }
      ]
    }
  ]
};
