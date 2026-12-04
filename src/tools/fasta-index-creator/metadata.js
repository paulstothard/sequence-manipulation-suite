import { fastaFaiIndexColumns, FASTA_INDEX_HARD_LIMITS } from "../../core/fasta-index-creator.js";
import { INDEXED_FASTA_BUNDLE_NOTE } from "../fasta-input-policy.js";

export const fastaIndexCreatorMetadata = {
  id: "fasta-index-creator",
  name: "FASTA Index Creator",
  category: "FASTA",
  tags: ["DNA", "RNA", "protein", "FASTA", "validation", "coordinates"],
  summary: "Create a .fai index for an uncompressed FASTA file so it can be used by indexed FASTA region tools.",
  whenToUse: "Make a byte-accurate companion index for an uncompressed FASTA file before extracting regions.",
  inputType: "Uncompressed FASTA file or pasted FASTA text",
  outputType: "FASTA index, index table, or summary report",
  fileInput: {
    dropLabel: "Drop uncompressed FASTA records here",
    accept: ".fa,.fasta,.fna,.ffn,.faa,.txt",
    directFileOption: "fastaInputFile"
  },
  workflow: {
    requestedOutputStreamsOption: "requestedFastaIndexOutputs",
    inputs: [{ id: "input", kind: "text", mediaType: "text/plain" }],
    outputs: [
      { id: "primary", kind: "text", mediaType: "text/plain" },
      { id: "fai", outputFormat: "fai", kind: "text", mediaType: "text/plain" },
      { id: "report", outputFormat: "report", kind: "text", mediaType: "text/plain" },
      { id: "table", outputFormat: "table", kind: "table", schema: "fasta-fai-index", columns: fastaFaiIndexColumns },
      { id: "warnings", kind: "warnings" }
    ]
  },
  runInWorker: true,
  workerModule: "../tools/fasta-index-creator/run.js",
  workerExport: "runFastaIndexCreator",
  options: [
    {
      type: "group",
      label: "Output format",
      options: [
        {
          id: "outputFormat",
          type: "radio",
          label: "Output format",
          defaultValue: "fai",
          choices: [
            { showcase: false, value: "fai", label: "FASTA index" },
            { showcase: false, value: "table", label: "Index table", resultView: { kind: "table", streamId: "table" } },
            { showcase: false, value: "report", label: "Summary report" }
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
          id: "maxInputCharacters",
          type: "number",
          label: "Maximum input bytes",
          defaultValue: 50000000,
          min: 100,
          max: FASTA_INDEX_HARD_LIMITS.maxInputBytes,
          help: "Rejects a FASTA file or UTF-8 text above this byte limit."
        },
        {
          type: "limit-value",
          label: "Fixed FASTA limits",
          value: `64 MiB and ${FASTA_INDEX_HARD_LIMITS.maxRecords.toLocaleString("en-US")} records`,
          detail: "Always enforced, even when the input-byte check is disabled."
        }
      ]
    },
    {
      id: "indexedFastaNote",
      type: "note",
      text: `Select the existing FASTA file to index its exact bytes, including line endings. For pasted text, download the matching FASTA together with the index. ${INDEXED_FASTA_BUNDLE_NOTE}`
    }
  ]
};
