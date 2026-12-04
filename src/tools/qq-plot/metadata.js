import { QQ_LIMITS } from './limits.js';
import { qqPlotColumns } from "../../core/plot-tools.js";
import { makeAxisLimitsGroup, makePublicationPlotGroup } from "../plot-axis-options.js";

export const qqPlotMetadata = {
  id: "qq-plot",
  name: "Q-Q Plot",
  category: "Plots",
  tags: ["table", "CSV", "TSV", "Excel", "plot", "statistics"],
  summary: "Compare a numeric column against standard normal quantiles with a downloadable quantile table.",
  whenToUse: "Check how a numeric column departs from a normal distribution.",
  inputType: "CSV, TSV, or Excel table",
  outputType: "Q-Q plot or quantile table",
  workflow: {
    inputs: [{ id: "input", kind: "text", mediaType: "text/plain" }, { id: "table", kind: "table" }],
    outputs: [
      { id: "primary", kind: "text", label: "Selected output", advanced: false },
      { id: "quantileTable", kind: "table", label: "Quantile table", outputFormat: "quantile-tsv", schema: "qq-plot-quantiles", columns: qqPlotColumns },
      { id: "warnings", kind: "warnings" }
    ]
  },
  runInWorker: true,
  workerModule: "../tools/qq-plot/run.js",
  workerExport: "runQqPlot",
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
      label: "Q-Q plot",
      options: [
        { id: "valueColumn", type: "text", label: "Value column", defaultValue: "normalized_expression", suggestionsFrom: "table-numeric-columns", help: "Leave blank to select the first numeric column. Named columns must exist." },
        { id: "labelColumn", type: "text", label: "Label column", defaultValue: "sample_id", suggestionsFrom: "table-columns", help: "Leave blank for the first text column or row numbers. Labels are retained literally." },
        { id: "title", type: "text", label: "Plot title", defaultValue: "Normal Q-Q plot" }
      ]
    },
    makeAxisLimitsGroup({ x: true, y: true }),
    makePublicationPlotGroup(),
    {
      type: "group",
      label: "Output format",
      options: [
        { id: "outputFormat", type: "radio", label: "Format", defaultValue: "svg", choices: [
          { showcase: "q-q-plot", value: "svg", label: "Q-Q plot" },
          { showcase: false, value: "quantile-tsv", label: "Quantile table" }
        ] }
      ]
    },
    {
      id: "advancedLimits",
      type: "group",
      label: "Limits",
      collapsible: true,
      collapsed: true,
      options: [
        { type: "limit-value", label: "Source characters", value: QQ_LIMITS.sourceCharacters },
        { type: "limit-value", label: "Data rows", value: QQ_LIMITS.rows },
        { type: "limit-value", label: "Columns", value: QQ_LIMITS.columns },
        { type: "limit-value", label: "Table cells", value: QQ_LIMITS.cells },
        {
          id: "maxPointsDrawn", type: "number", label: "Max plotted points",
          defaultValue: QQ_LIMITS.defaultPlotted, min: QQ_LIMITS.minPlotted, max: QQ_LIMITS.maxPlotted, step: 100,
          help: "Larger plots draw evenly spaced sorted ranks including both tails. Quantile tables retain every usable value."
        }
      ]
    },
    { type: "note", text: "Standard normal theoretical quantiles use (rank − 0.5) / n. The reference line uses the mean and sample standard deviation of all usable values." }
  ]
};
