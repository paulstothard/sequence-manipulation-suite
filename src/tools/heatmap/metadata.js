import { HEATMAP_VISUAL_CELL_LIMIT, heatmapColumns } from "../../core/plot-tools.js";
import { makePublicationPlotGroup } from "../plot-axis-options.js";

export const heatmapMetadata = {
  id: "heatmap",
  name: "Heatmap",
  category: "Plots",
  tags: ["table", "CSV", "TSV", "Excel", "plot", "statistics"],
  summary: "Create a heatmap from two categorical columns and one numeric value column.",
  inputType: "CSV, TSV, or Excel table",
  outputType: "Heatmap plot or heatmap cell table",
  workflow: {
    inputs: [{ id: "input", kind: "text", mediaType: "text/plain" }, { id: "table", kind: "table" }],
    outputs: [
      { id: "primary", kind: "text", mediaType: "image/svg+xml" },
      { id: "cellTable", kind: "table", schema: "heatmap-cells", columns: heatmapColumns },
      { id: "warnings", kind: "warnings" }
    ]
  },
  runInWorker: true,
  workerModule: "../tools/heatmap/run.js",
  workerExport: "runHeatmap",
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
    makePublicationPlotGroup({ value: true, grid: false }),
    {
      type: "group",
      label: "Plot columns",
      options: [
        { id: "xColumn", type: "text", label: "X column", defaultValue: "sample_id", suggestionsFrom: "table-columns" },
        { id: "yColumn", type: "text", label: "Y column", defaultValue: "gene_id", suggestionsFrom: "table-columns" },
        { id: "valueColumn", type: "text", label: "Value column", defaultValue: "tpm", suggestionsFrom: "table-numeric-columns" },
        {
          id: "colorScale",
          type: "select",
          label: "Color scale",
          defaultValue: "cividis",
          choices: [
            { value: "cividis", label: "Cividis" },
            { value: "viridis", label: "Viridis" },
            { value: "blue", label: "Blue sequential" },
            { value: "blue-orange", label: "Blue-orange diverging (zero-centered)" }
          ]
        },
        {
          id: "categoryOrder",
          type: "select",
          label: "Category order",
          defaultValue: "input",
          choices: [
            { value: "input", label: "First appearance" },
            { value: "alphabetical", label: "Alphabetical" }
          ]
        },
        {
          id: "showMissingCells",
          type: "checkbox",
          label: "Show missing cells as blanks",
          defaultValue: true
        },
        { id: "title", type: "text", label: "Plot title", defaultValue: "", placeholder: "Automatic" }
      ]
    },
    {
      type: "group",
      label: "Output format",
      options: [
        { id: "outputFormat", type: "radio", label: "Format", defaultValue: "svg", choices: [
          { showcase: "heatmap-plot", value: "svg", label: "Heatmap plot" },
          { showcase: false, value: "cell-tsv", label: "Cell table" }
        ] }
      ]
    },
    {
      id: "advancedLimits", type: "group", label: "Limits", collapsible: true, collapsed: true,
      options: [
        { type: "limit-value", label: "Heatmap preview cells", value: HEATMAP_VISUAL_CELL_LIMIT, detail: "The plot is withheld above this cell count; the table retains analyzed values." },
        { type: "note", text: "If X categories × Y categories exceeds this value, the plot is not drawn; the cell table still contains the analyzed values." }
      ]
    }
  ]
};
