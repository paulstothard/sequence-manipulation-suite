import { makeAxisLimitsGroup, makePublicationPlotGroup } from "../plot-axis-options.js";

export const PCA_PLOT_OPTIONS = [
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
      label: "PCA setup",
      options: [
        {
          id: "numericColumns",
          type: "text",
          label: "Numeric columns",
          defaultValue: "gene_A,gene_B,gene_C,gene_D,gene_E",
          suggestionsFrom: "table-numeric-columns",
          help: "Comma-separated numeric columns to include. Leave blank to use all numeric columns."
        },
        { id: "labelColumn", optionalColumn: true, help: "Clear to use input row numbers.", type: "text", label: "Point labels", defaultValue: "sample_id", suggestionsFrom: "table-columns" },
        { id: "groupColumn", optionalColumn: true, help: "Clear to draw all observations as one group.", type: "text", label: "Color by", defaultValue: "condition", suggestionsFrom: "table-columns" },
        {
          id: "scaleColumns",
          type: "checkbox",
          label: "Center and scale columns",
          defaultValue: true,
          help: "Scaling gives each selected variable equal variance before PCA, which is usually appropriate when columns use different units or ranges."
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
          { showcase: "pca-plot", value: "svg", label: "PCA plot" },
          { showcase: false, value: "scores-tsv", resultView: { kind: "table", streamId: "scoreTable" }, label: "Scores table" },
          { showcase: false, value: "loadings-tsv", resultView: { kind: "table", streamId: "loadingTable" }, label: "Loadings table" },
          { showcase: false, value: "variance-tsv", resultView: { kind: "table", streamId: "varianceTable" }, label: "Variance table" },
          { showcase: false, value: "report", label: "Summary report" }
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
        { id: "maxPointsDrawn", type: "number", label: "Maximum points drawn", defaultValue: 5000, min: 100, max: 20000, step: 100 }
      ]
    }
  ];

function declaredDefaults(options) {
  return Object.fromEntries(options.flatMap(option => option.type === "group"
    ? Object.entries(declaredDefaults(option.options ?? []))
    : Object.hasOwn(option, "defaultValue") ? [[option.id, option.defaultValue]] : []));
}

export const PCA_PLOT_DEFAULT_OPTIONS = Object.freeze(declaredDefaults(PCA_PLOT_OPTIONS));

export function normalizePcaPlotOptions(options = {}) {
  return { ...PCA_PLOT_DEFAULT_OPTIONS, ...Object.fromEntries(Object.entries(options ?? {}).filter(([, value]) => value !== undefined)) };
}
