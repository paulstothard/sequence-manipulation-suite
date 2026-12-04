import {
  regressionDefaultRoles,
  multipleLinearRegressionCoefficientColumns,
  multipleLinearRegressionFitColumns,
  multipleLinearRegressionModelColumns
} from "../../core/multiple-linear-regression.js";

export const multipleLinearRegressionMetadata = {
  id: "multiple-linear-regression",
  name: "Multiple Linear Regression",
  category: "Statistics",
  inputRecordUnit: "row",
  tags: ["table", "CSV", "TSV", "Excel", "plot", "statistics"],
  summary: "Fit an ordinary least-squares model for one numeric response and multiple numeric predictors.",
  inputType: "CSV, TSV, or Excel table",
  outputType: "Coefficient table, model summary table, fitted/residual table, residual plot, or report",
  workflow: {
    inputs: [
      { id: "input", kind: "text", mediaType: "text/plain" },
      { id: "table", kind: "table" }
    ],
    outputs: [
      { id: "primary", kind: "text", mediaType: "text/plain" },
      { id: "report", kind: "text", mediaType: "text/plain" },
      { id: "modelTable", kind: "table", schema: "multiple-linear-regression-model", columns: multipleLinearRegressionModelColumns },
      { id: "coefficientTable", kind: "table", schema: "multiple-linear-regression-coefficients", columns: multipleLinearRegressionCoefficientColumns },
      { id: "fitTable", kind: "table", schema: "multiple-linear-regression-fit", columns: multipleLinearRegressionFitColumns },
      { id: "warnings", kind: "warnings" }
    ]
  },
  runInWorker: true,
  workerModule: "../tools/multiple-linear-regression/run.js",
  workerExport: "runMultipleLinearRegressionTool",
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
      label: "Model setup",
      options: [
        {
          id: "responseColumn",
          type: "text",
          label: "Response column",
          defaultValue: regressionDefaultRoles.responseColumn,
          suggestionsFrom: "table-numeric-columns",
          help: "The numeric outcome to model. Blank, NA, N/A, null, and - values are excluded row-wise before fitting."
        },
        {
          id: "predictorColumns",
          type: "text",
          label: "Predictor columns",
          defaultValue: regressionDefaultRoles.predictorColumns,
          suggestionsFrom: "table-numeric-columns",
          help: "Enter one or more numeric predictor columns separated by commas. The browser tool refuses more than 12 predictors."
        },
        {
          id: "labelColumn",
          type: "text",
          label: "Row labels",
          defaultValue: regressionDefaultRoles.labelColumn,
          suggestionsFrom: "table-columns",
          help: "Labels are used in fitted/residual output and residual-plot tooltips."
        }
      ]
    },
    {
      type: "group",
      label: "Plot",
      options: [
        { id: "title", type: "text", label: "Title", defaultValue: "Library yield multiple regression" }
      ]
    },
    {
      type: "group",
      label: "Output format",
      options: [
        { id: "outputFormat", type: "radio", label: "Format", defaultValue: "coefficient-tsv", choices: [
          { showcase: false, value: "coefficient-tsv", label: "Coefficient table", resultView: { kind: "table", streamId: "coefficientTable" } },
          { showcase: false, value: "model-tsv", label: "Model summary table", resultView: { kind: "table", streamId: "modelTable" } },
          { showcase: false, value: "fit-tsv", label: "Fitted/residual table", resultView: { kind: "table", streamId: "fitTable" } },
          { showcase: "residual-plot", value: "residual-plot-svg", label: "Residual plot" },
          { showcase: false, value: "report", label: "Summary report" }
        ] }
      ]
    },
    {
      id: "advancedLimits", type: "group", label: "Limits", collapsible: true, collapsed: true,
      options: [
        { type: "limit-value", label: "Predictors selected automatically", value: "first 6 numeric columns other than the response" },
        { type: "limit-value", label: "Predictors selected by name", value: "12 columns", detail: "More than 12 predictors prevents a fitted model." },
        { type: "note", text: "Leave Predictor columns blank to use the first six eligible numeric columns. A request for more than 12 predictors produces a warning and no fitted model." }
      ]
    }
  ],
  citations: [
    {
      text: "Multiple linear regression uses ordinary least squares with an intercept; coefficient p values use t tests and the overall model p value uses the F distribution."
    }
  ]
};
