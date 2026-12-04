import { tsneEmbeddingColumns } from "../../core/tsne-plot.js";
import { makeAxisLimitsGroup, makePublicationPlotGroup } from "../plot-axis-options.js";

export const tsnePlotExample = `sample_id,condition,gene_A,gene_B,gene_C,gene_D,gene_E,gene_F
SRR2584863,control,18.4,5.2,44.1,3.1,21.4,6.2
SRR2584864,control,19.7,4.8,41.9,3.4,22.1,6.0
SRR2584869,control,18.9,5.0,43.2,3.2,21.9,6.4
SRR2584875,control,19.1,5.1,42.8,3.0,21.7,6.1
SRR2584865,heat_shock,31.2,6.1,60.5,82.2,24.6,8.9
SRR2584866,heat_shock,29.4,5.7,58.6,79.5,24.1,8.1
SRR2584870,heat_shock,32.6,6.4,63.1,88.4,25.0,9.3
SRR2584876,heat_shock,30.7,6.0,59.9,84.6,24.8,8.7
SRR2584867,recovery,23.6,5.9,49.8,22.4,23.2,7.3
SRR2584868,recovery,24.1,6.0,50.5,20.7,23.6,7.0
SRR2584871,recovery,22.8,5.6,48.7,18.9,22.8,7.2
SRR2584877,recovery,24.5,6.2,51.0,21.5,23.9,7.4
SRR2584872,stress_variant,34.8,4.9,55.1,64.0,30.2,5.5
SRR2584873,stress_variant,35.4,5.1,56.7,66.8,31.0,5.7
SRR2584874,stress_variant,33.9,4.7,54.9,61.5,29.7,5.4
SRR2584878,stress_variant,36.1,5.0,57.4,68.2,31.4,5.9`;

export const tsnePlotMetadata = {
  id: "tsne-plot",
  name: "t-SNE Plot",
  category: "Plots",
  tags: ["table", "CSV", "TSV", "Excel", "plot", "statistics"],
  summary: "Run Barnes-Hut t-SNE on numeric table columns and draw a two-dimensional embedding.",
  whenToUse: "Reduce multiple numeric measurements per sample to two dimensions to explore patterns and outliers.",
  inputType: "CSV, TSV, or Excel table",
  outputType: "t-SNE plot, embedding table, or summary report",
  runtime: {
    browserBioWasm: { required: true, tool: "bhtsne" }
  },
  fileInput: {
    accept: ".csv,.tsv,.tab,.xlsx,.txt",
    dropLabel: "Drop CSV, TSV, Excel workbook, or plain-text table here"
  },
  workflow: {
    inputs: [
      { id: "input", kind: "text", mediaType: "text/plain" },
      { id: "table", kind: "table" }
    ],
    outputs: [
      { id: "primary", kind: "text", label: "Selected figure, report or embedding table" },
      { id: "report", kind: "text", mediaType: "text/plain", label: "Summary report" },
      { id: "embeddingTable", kind: "table", schema: "tsne-embedding", columns: tsneEmbeddingColumns, label: "Embedding table" },
      { id: "warnings", kind: "warnings" }
    ]
  },
  runInWorker: true,
  workerModule: "../tools/tsne-plot/run.js",
  workerExport: "runTsnePlot",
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
      label: "t-SNE setup",
      options: [
        {
          id: "numericColumns",
          type: "text",
          label: "Numeric columns",
          defaultValue: "gene_A,gene_B,gene_C,gene_D,gene_E,gene_F",
          suggestionsFrom: "table-numeric-columns",
          help: "Comma-separated numeric columns to include. Leave blank to use all numeric columns."
        },
        { id: "labelColumn", type: "text", label: "Point labels", defaultValue: "sample_id", suggestionsFrom: "table-columns" },
        { id: "groupColumn", type: "text", label: "Color by", defaultValue: "condition", suggestionsFrom: "table-columns" },
        {
          id: "scaleColumns",
          type: "checkbox",
          label: "Center and scale columns",
          defaultValue: true,
          help: "Scaling gives each selected variable equal variance before t-SNE, which is usually appropriate when columns use different units or ranges."
        },
        {
          id: "perplexity",
          type: "number",
          label: "Perplexity",
          defaultValue: 3,
          min: 1,
          max: 100,
          step: 1,
          help: "Smaller examples need smaller perplexity; SMS3 reduces values that are too large for the row count."
        },
        {
          id: "theta",
          type: "number",
          label: "Approximation theta",
          defaultValue: 0.5,
          min: 0,
          max: 1,
          step: 0.05
        },
        {
          id: "maxIterations",
          type: "number",
          label: "Iterations",
          defaultValue: 500,
          min: 50,
          max: 2000,
          step: 50
        },
        {
          id: "seed",
          type: "text",
          label: "Random seed",
          defaultValue: "",
          help: "Leave blank to generate a seed for this run; set a number to reproduce the layout."
        }
      ]
    },
    {
      type: "group",
      label: "Plot",
      options: [
        { id: "title", type: "text", label: "Title", defaultValue: "", placeholder: "Automatic" }
      ]
    },
    makeAxisLimitsGroup({ x: true, y: true }),
    makePublicationPlotGroup(),
    {
      type: "group",
      label: "Output format",
      options: [
        { id: "outputFormat", type: "radio", label: "Format", defaultValue: "svg", choices: [
          { showcase: "t-sne-plot", value: "svg", label: "t-SNE plot" },
          { showcase: false, value: "embedding-table", label: "Embedding table" },
          { showcase: false, value: "report", label: "Summary report" }
        ] }
      ]
    },
    {
      type: "group",
      id: "limits",
      label: "Limits",
      collapsible: true,
      collapsed: true,
      options: [
        { id: "maxRows", type: "number", label: "Maximum rows", defaultValue: 500, min: 4, max: 2000, step: 10 },
        { id: "maxNumericColumns", type: "number", label: "Maximum numeric columns", defaultValue: 100, min: 2, max: 500, step: 10 },
        {
          id: "maxPointsDrawn",
          type: "number",
          label: "Maximum plotted points",
          defaultValue: 5000,
          min: 100,
          max: 20000,
          step: 100,
          help: "The embedding table still contains all embedded rows; only the plot is capped."
        }
      ]
    }
  ],
  citations: [
    {
      text: "Barnes-Hut t-SNE uses the BioWasm bhtsne 2016.08.22 runtime, based on van der Maaten and Hinton 2008 and van der Maaten 2014."
    }
  ]
};
