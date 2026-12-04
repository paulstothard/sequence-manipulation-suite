import { linePlotColumns } from "../../core/plot-tools.js";
import { makeAxisLimitsGroup, makePublicationPlotGroup } from "../plot-axis-options.js";

export const linePlotMetadata = {
  id: "line-plot",
  name: "Line Plot",
  category: "Plots",
  tags: ["table", "CSV", "TSV", "Excel", "plot"],
  summary: "Create a line plot from numeric x and y table columns, optionally split into series.",
  whenToUse: "Compare numeric measurements across ordered x values, using separate series when a grouping column is available.",
  inputType: "CSV, TSV, or Excel table",
  outputType: "Line plot or plotted-point table",
  workflow: {
    inputs: [{ id: "input", kind: "text", mediaType: "text/plain" }],
    outputs: [
      { id: "primary", kind: "text", mediaType: "image/svg+xml" },
      { id: "pointTable", kind: "table", schema: "line-points", columns: linePlotColumns },
      { id: "warnings", kind: "warnings" }
    ]
  },
  runInWorker: true,
  workerModule: "../tools/line-plot/run.js",
  workerExport: "runLinePlot",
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
        { id: "xColumn", type: "text", label: "X column", defaultValue: "time_hr", help: "Numeric values. Lines follow ascending x values within each series; equal x values retain their input order.", suggestionsFrom: "table-numeric-columns" },
        { id: "yColumn", excludeSuggestedColumnsFrom: ["xColumn"], type: "text", label: "Y column", defaultValue: "mean_tpm", help: "Numeric values. Rows without finite x and y values are omitted and reported in warnings.", suggestionsFrom: "table-numeric-columns" },
        { id: "seriesColumn", optionalColumn: true, excludeSuggestedColumnsFrom: ["xColumn","yColumn","labelColumn"], type: "text", label: "Series", defaultValue: "condition", suggestionsFrom: "table-columns" },
        { id: "labelColumn", optionalColumn: true, excludeSuggestedColumnsFrom: ["xColumn","yColumn","seriesColumn"], type: "text", label: "Point labels", defaultValue: "sample_id", suggestionsFrom: "table-columns" },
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
          { showcase: "line-plot", value: "svg", label: "Line plot" },
          { showcase: false, value: "point-tsv", label: "Point table" }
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
          id: "maxPointsDrawn",
          type: "number",
          label: "Maximum plotted points",
          defaultValue: 10000,
          min: 100,
          max: 20000,
          step: 100,
          help: "The point table still contains all parsed points; only the plot is capped."
        }
      ]
    }
  ]
};
