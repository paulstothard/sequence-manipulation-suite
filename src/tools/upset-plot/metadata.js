import { listOverlapColumns } from "../../core/list-overlap.js";
import { makePublicationPlotGroup } from "../plot-axis-options.js";

export const upsetPlotMetadata = {
  id: "upset-plot",
  name: "UpSet Plot",
  category: "Plots",
  tags: ["table", "text", "plot", "search"],
  summary: "Compare two or more pasted lists as an UpSet plot, with exact overlap tables and item-list outputs.",
  inputType: "Two or more text lists",
  outputType: "UpSet plot, comparison report, item list, or table",
  splitInput: {
    separator: "---",
    itemLists: true,
    allowAdd: true,
    minPanels: 2,
    removeLastLabel: "Remove last list",
    addLabel: "Add list",
    panels: [
      { id: "a", label: "List A", dropLabel: "Drop List A plain-text, CSV, or TSV items here", accept: ".txt,.csv,.tsv,.tab" },
      { id: "b", label: "List B", dropLabel: "Drop List B plain-text, CSV, or TSV items here", accept: ".txt,.csv,.tsv,.tab" },
      { id: "c", label: "List C", dropLabel: "Drop List C plain-text, CSV, or TSV items here", accept: ".txt,.csv,.tsv,.tab" }
    ]
  },
  workflow: {
    inputs: [{ id: "input", kind: "text", mediaType: "text/plain" }],
    outputs: [
      { id: "primary", kind: "text", label: "Selected figure, table, report or item list" },
      { id: "report", kind: "text", mediaType: "text/plain" },
      { id: "upset", kind: "text", mediaType: "image/svg+xml", label: "UpSet plot" },
      { id: "sharedItems", kind: "text", mediaType: "text/plain", label: "Shared items" },
      { id: "uniqueItems", kind: "text", mediaType: "text/plain", label: "Unique-to-one-list items" },
      { id: "table", kind: "table", schema: "list-overlap", columns: listOverlapColumns },
      { id: "warnings", kind: "warnings" }
    ]
  },
  runInWorker: true,
  workerModule: "../tools/upset-plot/run.js",
  workerExport: "runUpsetPlot",
  options: [
    {
      type: "group",
      label: "Comparison",
      help: "List membership is treated as set presence/absence, while duplicate counts are retained in the table.",
      options: [
        { id: "trimItems", type: "checkbox", label: "Trim item whitespace", defaultValue: true },
        { id: "caseSensitive", type: "checkbox", label: "Case-sensitive comparison", defaultValue: false },
        { id: "ignoreCommentLines", type: "checkbox", label: "Ignore comment lines starting with #", defaultValue: true }
      ]
    },
    makePublicationPlotGroup({ x: false, y: false, grid: false }),
    {
      type: "group",
      label: "Output format",
      help: "Shared items are present in every list. Unique items are present in exactly one list. The comparison TSV contains exact item-level membership and duplicate counts.",
      options: [
        {
          id: "scaleMode",
          type: "select",
          label: "Bar scale",
          defaultValue: "auto",
          choices: [
            { value: "auto", label: "Auto" },
            { value: "linear", label: "Linear counts" },
            { value: "log", label: "Log10 counts" }
          ],
          help: "Auto uses a linear scale for compact count ranges and log10(count + 1) scaling when positive counts span 100-fold or more. Labels always show raw counts."
        },
        {
          id: "outputFormat",
          type: "radio",
          label: "Format",
          defaultValue: "upset-svg",
          choices: [
            { showcase: "upset-plot", value: "upset-svg", label: "UpSet plot" },
            { showcase: false, value: "table-tsv", label: "Comparison table" },
            { showcase: false, value: "shared", label: "Shared by all item list" },
            { showcase: false, value: "unique-one", label: "Unique to one list item list" },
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
        { id: "maxIntersections", type: "number", label: "Maximum plotted intersections", defaultValue: 24, min: 1, max: 80, step: 1 }
      ]
    }
  ]
};
