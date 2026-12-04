import { barPlotColumns } from "../../core/plot-tools.js";
import { makeAxisLimitsGroup, makePublicationPlotGroup } from "../plot-axis-options.js";

export const barPlotMetadata = {
  id: "bar-plot",
  name: "Bar Plot",
  category: "Plots",
  tags: ["table", "CSV", "TSV", "Excel", "plot"],
  summary: "Create grouped or ungrouped bar plots from category and numeric value columns.",
  inputType: "CSV, TSV, or Excel table",
  outputType: "Bar plot or plotted-bar table",
  workflow: {
    inputs: [{ id: "input", kind: "text", mediaType: "text/plain" }],
    outputs: [
      { id: "primary", kind: "text", mediaType: "image/svg+xml" },
      { id: "barTable", kind: "table", schema: "bar-values", columns: barPlotColumns },
      { id: "warnings", kind: "warnings" }
    ]
  },
  runInWorker: true,
  workerModule: "../tools/bar-plot/run.js",
  workerExport: "runBarPlot",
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
      label: "Plot columns",
      options: [
        { id: "categoryColumn", type: "text", label: "Category column", defaultValue: "gene_id", suggestionsFrom: "table-columns" },
        { id: "valueColumn", type: "text", label: "Value column", defaultValue: "mean_tpm", suggestionsFrom: "table-numeric-columns" },
        { id: "groupColumn", excludeSuggestedColumnsFrom: ["categoryColumn","valueColumn"], optionalColumn: true, type: "text", label: "Group bars by", defaultValue: "condition", suggestionsFrom: "table-columns", help: "Optional grouping column. The default infers grouping from the source; tables with no grouping column use one series." },
        { id: "title", type: "text", label: "Plot title", defaultValue: "", placeholder: "Automatic" }
      ]
    },
    makeAxisLimitsGroup({ x: false, y: true }),
    makePublicationPlotGroup(),
    {
      type: "group",
      label: "Output format",
      options: [
        { id: "outputFormat", type: "radio", label: "Format", defaultValue: "svg", choices: [
          { showcase: "bar-plot", value: "svg", label: "Bar plot" },
          { showcase: false, value: "bar-tsv", label: "Bar table" }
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
        {
          id: "maxBarsDrawn",
          type: "number",
          label: "Maximum plotted bars",
          defaultValue: 300,
          min: 10,
          max: 2000,
          step: 10,
          help: "The bar table still contains all parsed bars; only the plot is capped."
        }
      ]
    }
  ]
};
