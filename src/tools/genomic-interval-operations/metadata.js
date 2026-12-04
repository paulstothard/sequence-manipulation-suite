import { GENOMIC_INTERVAL_EXECUTION_LIMITS as executionLimits } from "../../core/genomic-interval-execution.js";
import { GENOMIC_INTERVAL_DEFAULTS as defaults, GENOMIC_INTERVAL_NUMERIC_RULES as numericRules } from "../../core/genomic-interval-options.js";
import { genomicIntervalOperationColumns } from "../../core/genomic-interval-operations.js";

export const genomicIntervalOperationsMetadata = {
  id: "genomic-interval-operations",
  name: "BED/GFF/VCF Interval Operations",
  category: "High-Throughput Sequencing",
  tags: ["DNA", "RNA", "BED", "GFF", "GTF", "VCF", "annotation", "coordinates"],
  summary: "Intersect, subtract, merge or find nearest genomic intervals from BED, GFF/GTF and VCF records.",
  whenToUse: "Compare peaks, variant records or annotated features against targets, masks or neighboring intervals.",
  inputType: "Two BED, GFF/GTF, or VCF interval sets",
  outputType: "Interval comparison table, BED intervals, or summary report",
  splitInput: {
    separator: "---",
    panels: [
      {
        id: "query",
        label: "Intervals to analyze",
        dropLabel: "Drop BED, GFF/GTF, or VCF intervals to analyze here",
        accept: ".bed,.gff,.gff3,.gtf,.vcf,.txt",
        placeholder: "Paste variants, peaks, windows, or intervals to analyze here."
      },
      {
        id: "reference",
        label: "Features or intervals to compare",
        dropLabel: "Drop BED, GFF/GTF, or VCF features or intervals here",
        accept: ".bed,.gff,.gff3,.gtf,.vcf,.txt",
        placeholder: "Paste genes, features, masks, variants, or intervals here. Merge only uses the intervals to analyze."
      }
    ]
  },
  workflow: {
    inputs: [{ id: "input", kind: "text", mediaType: "text/plain" }],
    outputs: [
      { id: "primary", kind: "text", mediaType: "text/plain" },
      {
        id: "table",
        kind: "table",
        schema: "genomic-interval-operations",
        label: "Interval table",
        columns: genomicIntervalOperationColumns
      },
      { id: "bed", kind: "text", mediaType: "text/plain", label: "BED intervals" },
      { id: "report", kind: "text", mediaType: "text/plain", label: "Summary report" },
      { id: "warnings", kind: "warnings" }
    ]
  },
  runInWorker: true,
  workerModule: "../tools/genomic-interval-operations/run.js",
  workerExport: "runGenomicIntervalOperations",
  options: [
    {
      type: "group",
      label: "Question",
      options: [
        {
          id: "operation",
          type: "radio",
          label: "Question to answer",
          defaultValue: defaults.operation,
          choices: [
            { value: "intersect", label: "Which analyzed intervals overlap the compare set?" },
            { value: "subtract", label: "What remains after removing the compare set?" },
            { value: "merge", label: "Which analyzed intervals merge together?" },
            { value: "nearest", label: "What is the nearest compare interval for each analyzed interval?" }
          ],
          help: "Intersect, subtract, and nearest compare the intervals to analyze against the compare set. Merge combines nearby intervals from the analyze set and ignores the compare set."
        }
      ]
    },
    {
      type: "group",
      label: "Computation",
      options: [
        {
          id: "intervalEngine",
          type: "radio",
          label: "Computation engine",
          defaultValue: defaults.intervalEngine,
          choices: [
            { value: "bedtools", label: "bedtools-compatible engine" },
            { value: "sms3", label: "SMS3 interval engine" }
          ],
          help: "Browser runs use the bundled local bedtools runtime for the bedtools-compatible engine. Select SMS3 interval engine for simpler deterministic small checks."
        }
      ]
    },
    {
      type: "group",
      label: "File formats",
      options: [
        {
          id: "queryFormat",
          type: "select",
          label: "Analyze-set format",
          defaultValue: defaults.queryFormat,
          choices: [
            { value: "auto", label: "Auto detect" },
            { value: "bed", label: "BED" },
            { value: "gff", label: "GFF3" },
            { value: "gtf", label: "GTF" },
            { value: "vcf", label: "VCF" }
          ]
        },
        {
          id: "referenceFormat",
          type: "select",
          label: "Compare-set format",
          defaultValue: defaults.referenceFormat,
          choices: [
            { value: "auto", label: "Auto detect" },
            { value: "bed", label: "BED" },
            { value: "gff", label: "GFF3" },
            { value: "gtf", label: "GTF" },
            { value: "vcf", label: "VCF" }
          ],
          help: "Reference intervals are ignored for merge operations."
        }
      ]
    },
    {
      type: "group",
      label: "Overlap and merge rules",
      options: [
        {
          id: "minOverlapBp",
          type: "number",
          label: "Minimum overlap (bp)",
          defaultValue: defaults.minOverlapBp,
          min: numericRules.minOverlapBp.min,
          max: numericRules.minOverlapBp.max,
          step: 1,
          visibleWhen: { option: "operation", value: "intersect" }
        },
        {
          id: "minReciprocalOverlapPercent",
          type: "number",
          label: "Minimum reciprocal overlap %",
          defaultValue: defaults.minReciprocalOverlapPercent,
          min: numericRules.minReciprocalOverlapPercent.min,
          max: numericRules.minReciprocalOverlapPercent.max,
          step: 1,
          visibleWhen: { option: "operation", value: "intersect" }
        },
        {
          id: "mergeGapBp",
          type: "number",
          label: "Merge gap (bp)",
          defaultValue: defaults.mergeGapBp,
          min: numericRules.mergeGapBp.min,
          max: numericRules.mergeGapBp.max,
          step: 1,
          visibleWhen: { option: "operation", value: "merge" }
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
          defaultValue: defaults.outputFormat,
          choices: [
            { showcase: false, value: "interval-table", label: "Interval comparison table" },
            { showcase: false, value: "bed", label: "BED interval output" },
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
        { id: "intervalExecutionCeilings", type: "note", text: `Fixed execution ceilings: ${executionLimits.inputCharacters.toLocaleString()} input characters, ${executionLimits.intervalsPerSet.toLocaleString()} intervals per set, ${executionLimits.sms3Comparisons.toLocaleString()} same-record SMS3 comparisons, ${executionLimits.nativeOverlapPairs.toLocaleString()} raw bedtools intersect/subtract pairs, ${executionLimits.materializedRows.toLocaleString()} materialized rows and ${executionLimits.outputCharacters.toLocaleString()} estimated output characters, including native command output. Reduce or partition larger sets; these ceilings remain when adjustable limits are disabled.` },
        {
          id: "maxQueryIntervals",
          type: "number",
          label: "Maximum query intervals",
          defaultValue: defaults.maxQueryIntervals,
          min: numericRules.maxQueryIntervals.min,
          max: numericRules.maxQueryIntervals.max,
          step: 1000
        },
        {
          id: "maxReferenceIntervals",
          type: "number",
          label: "Maximum reference intervals",
          defaultValue: defaults.maxReferenceIntervals,
          min: numericRules.maxReferenceIntervals.min,
          max: numericRules.maxReferenceIntervals.max,
          step: 1000
        },
        {
          id: "maxOutputRows",
          type: "number",
          label: "Maximum output rows",
          defaultValue: defaults.maxOutputRows,
          min: numericRules.maxOutputRows.min,
          max: numericRules.maxOutputRows.max,
          step: 1000
        },
        {
          id: "maxInputCharacters",
          type: "number",
          label: "Maximum input characters",
          defaultValue: defaults.maxInputCharacters,
          min: numericRules.maxInputCharacters.min,
          max: numericRules.maxInputCharacters.max,
          step: 100000
        }
      ]
    },
    {
      id: "methodsAndCitations",
      type: "note",
      text: "Compare whole, non-empty spans without strand filtering or BED block splitting. BED coordinates are 0-based half-open; tables use 1-based inclusive coordinates. VCF spans include the REF anchor and valid END; breakends use only their local locus. Intersect reports complete analyze spans for each qualifying pair."
    }
  ]
};
