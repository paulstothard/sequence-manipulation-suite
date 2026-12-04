import { makeSamLimitOptions } from "../../core/sam-summary-limits.js";
import { MAX_VIEWER_REGION_SPAN, SAM_VIEWER_BASE_LIMIT } from "../../core/alignment-viewer-data.js";
import { samSummaryDefaults, SAM_MAX_REGION_ALIGNMENTS } from "../../core/sam-summary-options.js";
import {
  SAM_REGION_MAP_LANES,
  samAlignmentColumns,
  samCoverageColumns,
  samFlagColumns,
  samReferenceColumns
} from "../../core/sam-bam-summary.js";
import { makeOptionalReferenceGenomeOptionGroup } from "../reference-genome-options.js";

export const samBamSummaryRegionViewerMetadata = {
  id: "sam-bam-summary-region-viewer",
  name: "SAM/BAM Summary And Region Viewer",
  category: "High-Throughput Sequencing",
  tags: ["DNA", "RNA", "table", "SAM", "BAM", "alignment", "coordinates", "map", "statistics"],
  summary: "Summarize SAM/SAM.GZ alignment records or query local BAM with BAI/CSI for aligned-base coverage, region tables, maps and a mapped read alignment viewer.",
  whenToUse: "Inspect alignment flags and coverage in a supplied SAM file, or examine reads overlapping a reference interval in indexed BAM.",
  citations: [{ text: "SAM/BAM format specification (SAMv1). https://samtools.github.io/hts-specs/SAMv1.pdf" }],
  inputType: "SAM text, SAM.GZ, or local indexed BAM plus BAI/CSI",
  outputType: "SAM report, coverage table, alignment tables, region map, or mapped read alignment viewer",
  workflow: {
    requestedOutputStreamsOption: "requestedSamOutputs",
    inputs: [{ id: "input", kind: "text", mediaType: "text/plain" }],
    outputs: [
      { id: "primary", kind: "text", mediaType: "text/plain" },
      { id: "report", label: "Summary report", outputFormat: "report", kind: "text", mediaType: "text/plain" },
      { id: "alignments", label: "Region alignment table", outputFormat: "alignment-tsv", kind: "table", schema: "sam-alignments", columns: samAlignmentColumns },
      { id: "references", label: "Reference summary table", outputFormat: "reference-tsv", kind: "table", schema: "sam-references", columns: samReferenceColumns },
      { id: "flags", label: "Flag count table", outputFormat: "flag-tsv", kind: "table", schema: "sam-flags", columns: samFlagColumns },
      { id: "coverage", label: "Coverage statistics table", outputFormat: "coverage-tsv", kind: "table", schema: "sam-coverage", columns: samCoverageColumns },
      { id: "regionSvg", label: "Region map", outputFormat: "region-svg", kind: "text", mediaType: "image/svg+xml" },
      { id: "viewer", label: "Mapped read alignment viewer", outputFormat: "interactive-viewer", kind: "viewer", viewerType: "dna-sequence-viewer" },
      { id: "warnings", kind: "warnings" }
    ]
  },
  runInWorker: true,
  workerModule: "../tools/sam-bam-summary-region-viewer/run.js",
  workerExport: "runSamBamSummaryRegionViewer",
  options: [
    {
      type: "group",
      id: "dataSource",
      label: "Data source",
      options: [
        {
          id: "dataSourceMode",
          type: "radio",
          label: "Input mode",
          defaultValue: samSummaryDefaults.dataSourceMode,
          choices: [
            { value: "sam-text", label: "SAM / SAM.GZ text file" },
            { value: "indexed-bam", label: "Indexed BAM region file" }
          ],
          help: "Use SAM mode for pasted or uploaded text alignments. Use indexed BAM mode for a local BAM file plus its BAI or CSI index."
        }
      ]
    },
    {
      id: "samInputFile",
      type: "file",
      placement: "input",
      label: "SAM / SAM.GZ file",
      accept: ".sam,.sam.gz,.gz",
      defaultValue: null,
      dropLabel: "Drop SAM or SAM.GZ here",
      visibleWhen: { option: "dataSourceMode", value: "sam-text" },
      help: "Use a local SAM or gzip-compressed SAM file instead of pasting text for larger scans."
    },
    {
      id: "indexedBamFile",
      type: "file",
      placement: "input",
      label: "BAM file",
      accept: ".bam",
      defaultValue: null,
      dropLabel: "Drop BAM file here",
      visibleWhen: { option: "dataSourceMode", value: "indexed-bam" },
      help: "Local BAM file for an indexed browser-local region query."
    },
    {
      id: "bamIndexFile",
      type: "file",
      placement: "input",
      label: "BAI or CSI index",
      accept: ".bai,.csi",
      defaultValue: null,
      dropLabel: "Drop matching BAI or CSI index here",
      visibleWhen: { option: "dataSourceMode", value: "indexed-bam" },
      help: "Matching .bai or .csi index created for the selected BAM file."
    },
    {
      type: "group",
      id: "regionToInspect",
      label: "Region to inspect",
      help: "Required for indexed BAM queries and SAM region tables, maps and viewers. Whole-SAM coverage uses declared reference lengths or observed aligned spans.",
      visibleWhen: { option: "outputFormat", value: ["coverage-tsv", "alignment-tsv", "region-svg", "interactive-viewer"] },
      options: [
        {
          id: "chromosome",
          type: "text",
          label: "Reference / chromosome",
          defaultValue: samSummaryDefaults.chromosome,
          suggestionsFrom: "sam-bam-references",
          help: "Reference name exactly as it appears in the SAM RNAME field or BAM header."
        },
        {
          id: "regionStart",
          type: "number",
          label: "Start position",
          defaultValue: samSummaryDefaults.regionStart,
          min: 1,
          step: 1
        },
        {
          id: "regionEnd",
          type: "number",
          label: "End position",
          defaultValue: samSummaryDefaults.regionEnd,
          min: 1,
          step: 1
        }
      ]
    },
    { ...makeOptionalReferenceGenomeOptionGroup(), visibleWhen: {option: "outputFormat", value: "interactive-viewer"} },
    {
      type: "group",
      label: "Output format",
      options: [
        {
          id: "outputFormat",
          type: "radio",
          label: "Output type",
          dependsOn: "dataSourceMode",
          defaultValue: samSummaryDefaults.outputFormat,
          choices: [
            { showcase: false, value: "report", label: "Whole-file summary", dependsOnValue: "sam-text" },
            { showcase: false, value: "coverage-tsv", label: "Coverage statistics table", always: true },
            { showcase: false, value: "alignment-tsv", label: "Region alignment table", always: true },
            { showcase: "region-map", value: "region-svg", label: "Region map", always: true },
            { showcase: "mapped-read-viewer", value: "interactive-viewer", label: "Mapped read alignment viewer", always: true }
          ]
        }
      ]
    },
    {
      type: "group", id: "advancedLimits", label: "Limits", collapsible: true, collapsed: true,
      options: [
        ...makeSamLimitOptions(),
        { id: "maxAlignments", type: "number", label: "Maximum alignments to show", defaultValue: samSummaryDefaults.maxAlignments,
          min: 1, max: SAM_MAX_REGION_ALIGNMENTS, step: 25,
          visibleWhen: {option: "outputFormat", value: ["alignment-tsv", "region-svg", "interactive-viewer"]},
          help: "Caps region table rows and viewer items. Whole-SAM counts and aligned-base depth retain all scanned alignments." },
        { id: "samRegionMapLanes", type: "limit-value", label: "Region-map overlapping read lanes", value: SAM_REGION_MAP_LANES,
          help: "Applies to the static region map. Additional overlapping glyphs are disclosed as omitted; depth retains all scanned alignments." },
        { id: "samViewerSpan", type: "limit-value", label: "Interactive viewer region", value: `${MAX_VIEWER_REGION_SPAN.toLocaleString("en-US")} bp`,
          help: "A larger selected span skips the interactive viewer; choose a narrower region." },
        { id: "samViewerBaseOverlays", type: "limit-value", label: "Viewer read-base overlays", value: SAM_VIEWER_BASE_LIMIT,
          help: "Total aligned/deletion positions retained for read-letter overlays. Limited overlays are disclosed; CIGAR spans and coverage are retained." }
      ]
    },
    {
      id: "samBamScopeNote",
      type: "note",
      text: "Paste/upload mode scans supplied SAM/SAM.GZ alignments; indexed BAM mode reads only the selected region from BAM plus BAI/CSI."
    }
  ]
};
