import { pcaLoadingColumns, pcaScoreColumns, pcaVarianceColumns } from "../../core/pca-plot.js";
import { PCA_PLOT_OPTIONS } from "./options.js";

export const pcaPlotMetadata = {
  id: "pca-plot",
  name: "PCA Plot",
  category: "Plots",
  tags: ["table", "CSV", "TSV", "Excel", "plot", "statistics"],
  summary: "Calculate principal components from numeric table columns and draw a PC1/PC2 scatter plot.",
  inputType: "CSV, TSV, or Excel table",
  outputType: "PCA plot, score table, loading table, or report",
  workflow: {
    inputs: [
      { id: "input", kind: "text", mediaType: "text/plain" },
      { id: "table", kind: "table" }
    ],
    outputs: [
      { id: "primary", kind: "text", mediaType: "text/plain" },
      { id: "report", kind: "text", mediaType: "text/plain" },
      { id: "scoreTable", kind: "table", schema: "pca-scores", columns: pcaScoreColumns },
      { id: "loadingTable", kind: "table", schema: "pca-loadings", columns: pcaLoadingColumns },
      { id: "varianceTable", kind: "table", schema: "pca-variance", columns: pcaVarianceColumns },
      { id: "warnings", kind: "warnings" }
    ]
  },
  runInWorker: true,
  workerModule: "../tools/pca-plot/run.js",
  workerExport: "runPcaPlot",
  options: PCA_PLOT_OPTIONS,
  citations: [
    {
      text: "PCA is calculated by eigendecomposition of the covariance matrix after centering and optional scaling of complete numeric rows."
    }
  ]
};
