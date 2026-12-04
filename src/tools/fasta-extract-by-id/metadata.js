import { fastaExtractByIdColumns, FASTA_ID_LIMITS } from "../../core/fasta-extract-by-id.js";
import { INDEXED_FASTA_BUNDLE_NOTE } from "../fasta-input-policy.js";
import { makeFastaSourceInputOptions } from "../fasta-source-options.js";

export const fastaExtractByIdMetadata = {
  id: "fasta-extract-by-id",
  name: "FASTA Extract By ID List",
  category: "FASTA",
  tags: ["DNA", "RNA", "protein", "FASTA", "search"],
  summary: "Keep or remove FASTA records using a separate pasted ID/title list, with optional output in ID-list order.",
  whenToUse: "Use a list of IDs or titles to select records from a FASTA file. Choose an indexed source for exact first-word lookups, or paste/upload for full-title matching or removal.",
  inputType: "FASTA records and ID list",
  outputType: "Extracted FASTA, match table, or report",
  splitInput: {
    separator: "---",
    panels: [
      {
        id: "fasta",
        label: "FASTA source",
        description: "Paste FASTA records or choose a FASTA source above. Indexed sources support exact first-word ID lookup from prepared FASTA+FAI or BGZF FASTA+FAI+GZI bundles.",
        dropLabel: "Drop FASTA or FASTA.GZ here",
        accept: ".fa,.fasta,.fna,.faa,.fa.gz,.fasta.gz,.fna.gz,.faa.gz,.gz,.txt",
        placeholder: "Paste FASTA records here."
      },
      {
        id: "ids",
        label: "ID/title list",
        description: "Enter one ID or title per line, or paste a CSV/TSV list. Header columns named ID, accession, query, or title are recognized.",
        dropLabel: "Drop plain-text, CSV, or TSV ID/title list here",
        accept: ".txt,.csv,.tsv,.tab",
        maxUploadBytes: FASTA_ID_LIMITS.queryFileBytes,
        placeholder: "Paste one ID, accession, or title per line."
      }
    ]
  },
  workflow: {
    requestedOutputStreamsOption: "requestedOutputStreams",
    inputs: [{ id: "input", kind: "text", mediaType: "text/plain" }],
    outputs: [
      { id: "primary", kind: "text", mediaType: "text/plain" },
      { id: "fasta", kind: "text", mediaType: "text/x-fasta" },
      { id: "report", kind: "text", mediaType: "text/plain" },
      { id: "table", kind: "table", outputFormat: "table-tsv", schema: "fasta-extract-by-id", columns: fastaExtractByIdColumns },
      { id: "sequenceRecords", kind: "sequence-records", label: "Extracted FASTA records", schema: "fasta-extract-by-id" },
      { id: "warnings", kind: "warnings" }
    ]
  },
  runInWorker: true,
  workerModule: "../tools/fasta-extract-by-id/run.js",
  workerExport: "runFastaExtractById",
  options: [
    ...makeFastaSourceInputOptions({ includeStreamedFile: true }),
    {
      id: "action",
      type: "radio",
      dependsOn: "sourceMode",
      label: "Action",
      defaultValue: "keep",
      choices: [
        { value: "keep", label: "Keep matching records", always: true },
        { value: "remove", label: "Remove matching records", dependsOnValue: "loaded" }
      ]
    },
    {
      id: "outputOrder",
      type: "radio",
      label: "Output order",
      defaultValue: "input",
      visibleWhen: { option: "action", value: "keep" },
      choices: [
        { value: "input", label: "FASTA order" },
        { value: "id-list", label: "ID-list order" }
      ],
      help: "ID-list order is only meaningful when keeping matching records. It can duplicate records if the same ID appears more than once in the list."
    },
    {
      id: "matchMode",
      type: "radio",
      dependsOn: "sourceMode",
      label: "Match mode",
      defaultValue: "id-exact",
      choices: [
        { value: "id-exact", label: "Match first FASTA title word", always: true },
        { value: "title-exact", label: "Match full FASTA title", dependsOnValue: "loaded" },
        { value: "title-contains", label: "Title contains ID/list item", dependsOnValue: "loaded" }
      ],
      help: "The first title word is the text after > up to the first whitespace. Use the full-title or contains modes when your list contains longer headers or partial title text."
    },
    { id: "caseSensitive", type: "checkbox", label: "Case-sensitive matching", defaultValue: true },
    {
      id: "queryFormat",
      type: "select",
      label: "ID-list format",
      defaultValue: "auto",
      help: "Auto recognizes delimited lists. In title modes, unheaded lines are treated as literal titles, including commas. Choose CSV or TSV for an unheaded table, or Plain list to force one literal item per line.",
      choices: [
        { value: "auto", label: "Auto" },
        { value: "plain", label: "Plain list (one per line)" },
        { value: "csv", label: "CSV" },
        { value: "tsv", label: "TSV" }
      ]
    },
    {
      type: "group",
      label: "Output format",
      options: [
        {
          id: "recordAlphabet",
          type: "select",
          label: "Record alphabet",
          defaultValue: "unspecified",
          help: "Sets typed sequence-record metadata for workflows or Workspace. It does not guess the molecule or change any FASTA sequence.",
          choices: [
            { value: "unspecified", label: "Unspecified" },
            { value: "dna-rna", label: "DNA/RNA" },
            { value: "protein", label: "Protein" }
          ]
        },
        {
          id: "outputFormat",
          type: "radio",
          label: "Output format",
          defaultValue: "fasta",
          choices: [
            { showcase: false, value: "fasta", label: "FASTA" },
            { showcase: false, value: "table-tsv", label: "Match table" },
            { showcase: false, value: "report", label: "Summary report" }
          ]
        }
      ]
    },
    {
      id: "fastaIdMatchingLimits",
      type: "group",
      label: "Limits",
      collapsible: true,
      collapsed: true,
      options: [
        { id: "idScanFile", type: "limit-value", label: "Uploaded FASTA scan file bytes", value: FASTA_ID_LIMITS.scanFileBytes },
        { id: "idScanDecoded", type: "limit-value", label: "Decoded FASTA scan bytes", value: FASTA_ID_LIMITS.scanDecodedBytes },
        { id: "idScanSequence", type: "limit-value", label: "FASTA sequence characters scanned", value: FASTA_ID_LIMITS.scanSequenceCharacters },
        { id: "idScanRecords", type: "limit-value", label: "FASTA records scanned", value: FASTA_ID_LIMITS.scanRecords },
        { id: "idScanHeader", type: "limit-value", label: "FASTA characters per title", value: FASTA_ID_LIMITS.scanTitleCharacters },
        { id: "idScanHeaders", type: "limit-value", label: "Total FASTA title characters", value: FASTA_ID_LIMITS.scanTotalTitleCharacters },
        { id: "idListFile", type: "limit-value", label: "Uploaded ID-list file and decoded bytes", value: FASTA_ID_LIMITS.queryFileBytes },
        { id: "idListCharacters", type: "limit-value", label: "ID-list text characters", value: FASTA_ID_LIMITS.queryCharacters },
        { id: "idListItems", type: "limit-value", label: "ID-list items", value: FASTA_ID_LIMITS.queries },
        { id: "idMatchRows", type: "limit-value", label: "Matched or missing rows", value: FASTA_ID_LIMITS.matchRows },
        { id: "idSubstringChecks", type: "limit-value", label: "Title substring comparisons", value: FASTA_ID_LIMITS.substringChecks },
        { id: "idIndexBytes", type: "limit-value", label: "FAI/GZI bytes per index", value: FASTA_ID_LIMITS.indexBytes },
        { id: "idIndexRecords", type: "limit-value", label: "Records in a FASTA index", value: FASTA_ID_LIMITS.indexRecords },
        { id: "idIndexReads", type: "limit-value", label: "Distinct indexed records retrieved", value: FASTA_ID_LIMITS.indexedReads },
        { id: "idIndexSequence", type: "limit-value", label: "Indexed sequence characters retrieved", value: FASTA_ID_LIMITS.indexedCharacters },
        { id: "idOutputCharacters", type: "limit-value", label: "Characters per materialized output", value: FASTA_ID_LIMITS.outputCharacters },
        { id: "idOutputRecords", type: "limit-value", label: "Materialized FASTA records", value: FASTA_ID_LIMITS.outputRecords }
      ]
    },
    {
      id: "compressedInputNote",
      type: "note",
      text: `Paste/upload mode scans loaded FASTA records. Indexed mode supports keep workflows with exact first-title-word IDs. ${INDEXED_FASTA_BUNDLE_NOTE}`
    }
  ]
};
