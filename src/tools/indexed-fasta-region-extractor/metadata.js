import { FASTA_REGION_DEFAULTS as D, FASTA_REGION_LIMITS as L } from "./limits.js";
import { indexedFastaRegionColumns } from "../../core/indexed-genomics/indexed-fasta-reader.js";
import { INDEXED_FASTA_BUNDLE_NOTE } from "../fasta-input-policy.js";
import { makeFastaSourceInputOptions } from "../fasta-source-options.js";

export const indexedFastaRegionExtractorMetadata = {
  id: "indexed-fasta-region-extractor",
  name: "FASTA Region Extractor",
  category: "FASTA",
  tags: ["DNA", "RNA", "protein", "FASTA", "coordinates", "format conversion", "map"],
  summary: "Extract coordinate ranges from pasted/uploaded FASTA records, uncompressed indexed FASTA, or BGZF indexed FASTA.",
  whenToUse: "Retrieve named coordinate slices while preserving source positions in a table and original sequence characters in FASTA.",
  inputType: "FASTA records, FASTA+FAI, or BGZF FASTA+FAI+GZI",
  outputType: "Extracted FASTA, region table, region viewer, or report",
  workflow: {
    requestedOutputStreamsOption: "requestedOutputStreams",
    inputs: [{ id: "input", kind: "text", mediaType: "text/plain" }],
    outputs: [
      { id: "primary", kind: "text", mediaType: "text/plain" },
      { id: "viewer", outputFormat: "interactive-viewer", kind: "viewer", viewerType: "dna-sequence-viewer" },
      { id: "report", outputFormat: "report", kind: "text", mediaType: "text/plain" },
      { id: "regionTable", outputFormat: "table-tsv", kind: "table", schema: "indexed-fasta-regions", columns: indexedFastaRegionColumns },
      { id: "sequenceRecords", outputFormat: "fasta", kind: "sequence-records", label: "Extracted FASTA regions", schema: "indexed-fasta-regions" },
      { id: "warnings", kind: "warnings" }
    ]
  },
  runInWorker: true,
  workerModule: "../tools/indexed-fasta-region-extractor/run.js",
  workerExport: "runIndexedFastaRegionExtractor",
  options: [
    ...makeFastaSourceInputOptions(),
    {
      id: "rangeText",
      type: "textarea",
      label: "Regions",
      rows: 5,
      defaultValue: "chr1:5-24 demo_chr1_region\nchr2\t3\t18\tsecond_region",
      help: "Enter one region per line as seqid:start-end or tab-separated seqid, start, end, optional title. Coordinates are 1-based inclusive. For pasted FASTA, seqid matches the first FASTA title word or a title without spaces."
    },
    {
      type: "group",
      label: "Output format",
      options: [
        {
          id: "recordAlphabet", type: "select", label: "Record alphabet", defaultValue: D.recordAlphabet,
          help: "Sets workflow record metadata and viewer interpretation without changing the extracted letters. For protein viewing, choose Protein. Unspecified records keep the DNA/RNA base layout with strand and translation controls hidden.",
          choices: [
            { value: "unspecified", label: "Unspecified" },
            { value: "dna-rna", label: "DNA/RNA" },
            { value: "protein", label: "Protein" }
          ]
        },
        {
          id: "outputFormat",
          type: "select",
          label: "Output format",
          defaultValue: D.outputFormat,
          choices: [
            { showcase: false, value: "fasta", label: "Extracted FASTA" },
            { showcase: false, value: "table-tsv", label: "Region table" },
            { showcase: "linear-dna-viewer", value: "interactive-viewer", label: "Region viewer" },
            { showcase: false, value: "report", label: "Summary report" }
          ]
        }
      ]
    },
    {
      type: "group",
      id: "limits",
      label: "Limits",
      collapsible: true,
      collapsed: true,
      options: [
        {
          id: "maxBasesPerRegion",
          type: "number",
          label: "Maximum bases per region",
          defaultValue: D.maxBasesPerRegion,
          min: 1,
          step: 1000,
          help: "Indexed regions longer than this cap are skipped with a warning before SMS3 reads sequence from the FASTA bundle."
        },
        { id: "regionSourceCharacters", type: "limit-value", label: "Loaded source characters", value: L.sourceCharacters },
        { id: "regionLineCharacters", type: "limit-value", label: "Characters per source line", value: L.lineCharacters },
        { id: "regionSourceLines", type: "limit-value", label: "Loaded source lines", value: L.sourceLines },
        { id: "regionRequestCharacters", type: "limit-value", label: "Region request characters", value: L.rangeCharacters },
        { id: "regionRequestCount", type: "limit-value", label: "Requests per run", value: L.requestedRegions },
        { id: "regionTotalCharacters", type: "limit-value", label: "Total requested span", value: L.requestedCharacters, help: "Sum of valid positive request lengths, including repeated requests and before record lookup." },
        { id: "regionSidecarBytes", type: "limit-value", label: "Bytes per index sidecar", value: L.sidecarBytes },
        { id: "regionOutputCharacters", type: "limit-value", label: "Characters per output", value: L.outputCharacters }
      ]
    },
    {
      id: "indexedFastaNote",
      type: "note",
      text: `Paste/upload mode scans loaded FASTA records. ${INDEXED_FASTA_BUNDLE_NOTE}`
    }
  ]
};
