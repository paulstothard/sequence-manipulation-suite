import { fastaTableColumns, TABLE_TO_FASTA_DEFAULTS, TABLE_TO_FASTA_LIMITS } from "../../core/fasta-table-converter.js";
import { makeFastaSourceInputOptions } from "../fasta-source-options.js";
import { FASTA_TABLE_SOURCE_LIMITS } from "./fasta-to-table-source.js";

const sharedOutputs = [
  { id: "primary", kind: "text", mediaType: "text/plain" },
  { id: "fasta", kind: "text", mediaType: "text/x-fasta" },
  { id: "report", kind: "text", mediaType: "text/plain" },
  { id: "table", kind: "table", schema: "fasta-table-converter", columns: fastaTableColumns },
  { id: "sequenceRecords", kind: "sequence-records", alphabet: "dna-rna", schema: "fasta-table-converter" },
  { id: "warnings", kind: "warnings" }
];

const fastaToTableOutputs = sharedOutputs.map(output => output.id === "sequenceRecords"
  ? { id: "sequenceRecords", kind: "sequence-records", label: "FASTA sequence records", schema: output.schema }
  : output.id === "table" ? { ...output, outputFormat: "table-tsv" } : output);

export const fastaToTableMetadata = {
  id: "fasta-to-table",
  name: "FASTA To Table",
  category: "FASTA",
  tags: ["DNA", "RNA", "protein", "table", "FASTA", "CSV", "TSV", "format conversion"],
  summary: "Convert FASTA record titles, IDs, sequences, and lengths into a copyable table.",
  whenToUse: "Turn FASTA records into table rows for filtering, spreadsheet work or other table tools.",
  inputType: "FASTA records",
  outputType: "Table or summary report",
  fileInput: {
    dropLabel: "Drop FASTA records here",
    accept: ".fa,.fasta,.fna,.faa,.fa.gz,.fasta.gz,.fna.gz,.faa.gz,.gz,.txt"
  },
  workflow: {
    inputs: [{ id: "input", kind: "text", mediaType: "text/plain" }],
    requestedOutputStreamsOption: "requestedOutputStreams",
    outputs: fastaToTableOutputs
  },
  runInWorker: true,
  workerModule: "../tools/fasta-table-converter/run.js",
  workerExport: "runFastaToTable",
  options: [
    ...makeFastaSourceInputOptions({ includeStreamedFile: true }),
    {
      id: "recordAlphabet",
      type: "select",
      label: "Record alphabet",
      defaultValue: "unspecified",
      choices: [
        { value: "unspecified", label: "Unspecified" },
        { value: "dna-rna", label: "DNA/RNA" },
        { value: "protein", label: "Protein" }
      ],
      help: "Annotate the sequence-record output for workflows or Workspace without guessing or changing any sequence characters."
    },
    {
      type: "group",
      label: "Output format",
      options: [
        {
          id: "outputFormat",
          type: "radio",
          label: "Format",
          defaultValue: "table-tsv",
          choices: [
            { showcase: false, value: "table-tsv", label: "Record table" },
            { showcase: false, value: "report", label: "Summary report" }
          ]
        }
      ]
    },
    {
      id: "fastaToTableBudgets", type: "group", label: "Limits", collapsible: true, collapsed: true,
      options: [
        { id: "fastaToTableFile", type: "limit-value", label: "FASTA source file bytes", value: FASTA_TABLE_SOURCE_LIMITS.fileBytes },
        { id: "fastaToTableDecoded", type: "limit-value", label: "Decoded FASTA bytes", value: FASTA_TABLE_SOURCE_LIMITS.decodedBytes },
        { id: "fastaToTableIndex", type: "limit-value", label: "FAI/GZI bytes per file", value: FASTA_TABLE_SOURCE_LIMITS.indexBytes },
        { id: "fastaToTableRecords", type: "limit-value", label: "Records", value: FASTA_TABLE_SOURCE_LIMITS.records },
        { id: "fastaToTableSequence", type: "limit-value", label: "Sequence characters", value: FASTA_TABLE_SOURCE_LIMITS.sequenceCharacters },
        { id: "fastaToTableTitle", type: "limit-value", label: "Characters per title", value: FASTA_TABLE_SOURCE_LIMITS.titleCharacters },
        { id: "fastaToTableTitles", type: "limit-value", label: "Total title characters", value: FASTA_TABLE_SOURCE_LIMITS.totalTitleCharacters },
        { id: "fastaToTableOutput", type: "limit-value", label: "Characters per materialized result", value: FASTA_TABLE_SOURCE_LIMITS.outputCharacters }
      ]
    },
    {
      id: "compressedInputNote",
      type: "note",
      text: "Paste/upload reads FASTA or ordinary FASTA.GZ. Indexed tabs read the whole FASTA file to preserve full titles. The FAI is checked against names, order and lengths; BGZF also checks supplied GZI block offsets. This is not random-access extraction."
    }
  ]
};

const tableToFastaOutputFormats = { fasta: "fasta", report: "report", table: "table-tsv", sequenceRecords: "fasta" };
const tableToFastaOutputs = sharedOutputs.map((output) => {
  if (output.id === "sequenceRecords") {
    return { id: output.id, kind: output.kind, label: "FASTA sequence records", schema: output.schema, outputFormat: "fasta" };
  }
  const outputFormat = tableToFastaOutputFormats[output.id];
  return outputFormat ? { ...output, outputFormat } : output;
});

export const tableToFastaMetadata = {
  id: "table-to-fasta",
  name: "Table To FASTA",
  category: "FASTA",
  tags: ["DNA", "RNA", "protein", "table", "FASTA", "CSV", "TSV", "Excel", "format conversion"],
  summary: "Build FASTA records from title and sequence columns in a CSV, TSV, Excel, or plain-text table.",
  whenToUse: "Export sequence data stored in table columns as FASTA records.",
  inputType: "CSV, TSV, Excel, or plain-text table",
  outputType: "FASTA, table, or summary report",
  fileInput: {
    dropLabel: "Drop CSV, TSV, Excel workbook, or plain-text table here",
    accept: ".csv,.tsv,.tab,.xlsx,.txt"
  },
  workflow: {
    requestedOutputStreamsOption: "requestedOutputStreams",
    inputs: [
      { id: "input", kind: "text", mediaType: "text/plain" },
      { id: "table", kind: "table" }
    ],
    outputs: tableToFastaOutputs
  },
  runInWorker: true,
  workerModule: "../tools/fasta-table-converter/run.js",
  workerExport: "runTableToFasta",
  options: [
    {
      id: "delimiter",
      type: "select",
      label: "Table delimiter",
      defaultValue: TABLE_TO_FASTA_DEFAULTS.delimiter,
      choices: [
        { value: "auto", label: "Auto detect" },
        { value: "tab", label: "Tab" },
        { value: "comma", label: "Comma" },
        { value: "semicolon", label: "Semicolon" },
        { value: "pipe", label: "Pipe" }
      ],
      help: "Choose the delimiter for plain-text tables, or leave auto detect for common CSV and TSV inputs."
    },
    { id: "hasHeader", type: "checkbox", label: "First table row contains column names", defaultValue: TABLE_TO_FASTA_DEFAULTS.hasHeader },
    {
      id: "titleColumn",
      type: "text",
      label: "Title column override",
      defaultValue: TABLE_TO_FASTA_DEFAULTS.titleColumn,
      help: "Leave blank to auto-detect columns such as title, name, id, record_id, sequence_id, or accession. Without headers, enter a positional name such as Column 1."
    },
    {
      id: "sequenceColumn",
      type: "text",
      label: "Sequence column override",
      defaultValue: TABLE_TO_FASTA_DEFAULTS.sequenceColumn,
      help: "Leave blank to auto-detect columns such as sequence, seq, dna, rna, protein, bases, or residues. Without headers, enter a positional name such as Column 2."
    },
    {
      id: "recordAlphabet",
      type: "select",
      label: "Record alphabet",
      defaultValue: TABLE_TO_FASTA_DEFAULTS.recordAlphabet,
      choices: [
        { value: "unspecified", label: "Unspecified" },
        { value: "dna-rna", label: "DNA/RNA" },
        { value: "protein", label: "Protein" }
      ],
      help: "Choose a record type to save to Workspace or label workflow output. This does not change or validate the sequence text."
    },
    {
      type: "group",
      label: "Output format",
      options: [
        {
          id: "outputFormat",
          type: "radio",
          label: "Format",
          defaultValue: TABLE_TO_FASTA_DEFAULTS.outputFormat,
          choices: [
            { showcase: false, value: "fasta", label: "FASTA" },
            { showcase: false, value: "table-tsv", label: "Parsed table" },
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
        { id: "tableFastaTextLimit", type: "limit-value", label: "Conversion input text", value: `${TABLE_TO_FASTA_LIMITS.inputCharacters.toLocaleString("en-US")} characters`, detail: "Applies to pasted, loaded, and workflow table text." },
        { id: "tableFastaRowsLimit", type: "limit-value", label: "Conversion rows", value: `${TABLE_TO_FASTA_LIMITS.inputRows.toLocaleString("en-US")} data rows`, detail: "The header, if enabled, is counted separately." },
        { id: "tableFastaColumnsLimit", type: "limit-value", label: "Conversion columns", value: TABLE_TO_FASTA_LIMITS.inputColumns },
        { id: "tableFastaCellsLimit", type: "limit-value", label: "Conversion table shape", value: `${TABLE_TO_FASTA_LIMITS.inputCells.toLocaleString("en-US")} cells`, detail: "Widest row × total rows, including any header." },
        { id: "tableFastaOutputLimit", type: "limit-value", label: "Converted text export", value: `${TABLE_TO_FASTA_LIMITS.outputCharacters.toLocaleString("en-US")} characters per export`, detail: "Applies to each FASTA or TSV result, including requested workflow branches." }
      ]
    },
    {
      id: "tableInputNote",
      type: "note",
      text: "Use FASTA To Table when the input starts as FASTA records. This table tool reads browser-loaded CSV, TSV, plain-text, or Excel worksheet data."
    }
  ]
};

export const fastaTableConverterMetadata = fastaToTableMetadata;
