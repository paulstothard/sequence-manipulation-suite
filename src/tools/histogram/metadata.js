import { HISTOGRAM_LIMITS } from './limits.js';
import { HISTOGRAM_BIN_LIMIT, histogramColumns } from "../../core/plot-tools.js";
import { makeAxisLimitsGroup, makePublicationPlotGroup } from "../plot-axis-options.js";

export const histogramMetadata = {
  id: "histogram",
  name: "Histogram",
  category: "Plots",
  tags: ["table", "CSV", "TSV", "Excel", "plot", "statistics"],
  summary: "Create a histogram for a numeric table column with a downloadable bin table.",
  inputType: "CSV, TSV, or Excel table",
  outputType: "Histogram plot or bin table",
  workflow: {
    inputs: [{ id: "input", kind: "text", mediaType: "text/plain" }],
    outputs: [
      { id: "primary", kind: "text", mediaType: "image/svg+xml" },
      { id: "binTable", kind: "table", schema: "histogram-bins", columns: histogramColumns },
      { id: "warnings", kind: "warnings" }
    ]
  },
  runInWorker: true,
  workerModule: "../tools/histogram/run.js",
  workerExport: "runHistogram",
  options: [
    {
      type: "group",
      label: "Input",
      options: [
        { id: "delimiter", type: "select", label: "Delimiter", defaultValue: "auto", choices: [
          { value: "auto", label: "Auto detect" },
          { value: "tab", label: "Tab" },
          { value: "comma", label: "Comma" },
          { value: "semicolon", label: "Semicolon" },
          { value: "pipe", label: "Pipe" }
        ] },
        { id: "hasHeader", type: "checkbox", label: "First row contains column names", defaultValue: true }
      ]
    },
    {
      type: "group",
      label: "Histogram",
      options: [
        { id: "valueColumn", help: "Select one finite decimal numeric column. Leave blank to select the first numeric column. Empty and nonnumeric cells are skipped with a warning. Bar heights are counts.", type: "text", label: "Value column", defaultValue: "read_length", suggestionsFrom: "table-numeric-columns" },
        {
          id: "binMode",
          type: "select",
          label: "Bin selection",
          defaultValue: "auto",
          choices: [
            { value: "auto", label: "Auto" },
            { value: "manual", label: "Manual" }
          ],
          help: "Auto uses the Freedman-Diaconis rule for positive interquartile range, with a Sturges fallback for tied data and one bin for constant data."
        },
        {
          id: "binCount",
          type: "number",
          label: "Bins",
          defaultValue: 12,
          min: 1,
          max: 80,
          step: 1,
          visibleWhen: { option: "binMode", value: "manual" },
          help: "Equal-width bins span the observed numeric range. Each bin includes its lower edge and excludes its upper edge; the final bin includes the maximum. Constant data use a padded range."
        },
        { id: "title", type: "text", label: "Plot title", defaultValue: "", placeholder: "Automatic" }
      ]
    },
    makeAxisLimitsGroup({ x: true, y: true }),
    makePublicationPlotGroup(),
    {
      type: "group",
      label: "Output format",
      options: [
        { id: "outputFormat", type: "radio", label: "Format", defaultValue: "svg", choices: [
          { showcase: "histogram-plot", value: "svg", label: "Histogram plot" },
          { showcase: false, value: "bin-tsv", label: "Bin table" }
        ] }
      ]
    },
    {
      id: "advancedLimits", type: "group", label: "Limits", collapsible: true, collapsed: true,
      options: [
        { type: "limit-value", label: "Histogram bins", value: HISTOGRAM_BIN_LIMIT, detail: "Applies to automatic and manual bin counts." },
        { type: "limit-value", label: "Source characters", value: HISTOGRAM_LIMITS.sourceCharacters },
        { type: "limit-value", label: "Data rows", value: HISTOGRAM_LIMITS.rows },
        { type: "limit-value", label: "Columns", value: HISTOGRAM_LIMITS.columns },
        { type: "limit-value", label: "Table cells", value: HISTOGRAM_LIMITS.cells },
        { type: "note", text: "These fixed ceilings apply to each run. Split larger tables into smaller files." }
      ]
    }
  ]
};
