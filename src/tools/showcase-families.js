// Stable scientific output families. Membership is declared beside each output choice.
// Labels name one output type regardless of how many tools produce it.
// Preferred tools choose a representative only; producer lists always come from metadata.
export const showcaseFamilies = Object.freeze({
  "aligned-sequence-viewer": { "label": "Aligned sequence viewer", "preferredToolId": "aligned-sequence-viewer" },
  "assembly-trace-map": {
    "label": "Assembly trace map"
  },
  "bar-plot": {
    "label": "Bar plot"
  },
  "base-composition-plot": {
    "label": "Base composition plot"
  },
  "box-plot": {
    "label": "Box plot"
  },
  "candidate-alignment": {
    "label": "Candidate alignment"
  },
  "chromatogram-plot": {
    "label": "Chromatogram plot"
  },
  "circular-dna-viewer": {
    "label": "Circular DNA sequence viewer",
    "preferredToolId": "circular-dna-sequence-viewer"
  },
  "circular-feature-map": {
    "label": "Circular feature map"
  },
  "circular-genome-comparison-plot": {
    "label": "Circular genome comparison plot"
  },
  "circular-genome-figure": {
    "label": "Circular genome figure",
    "preferredToolId": "circular-genome-figure"
  },
  "codon-base-probability-plot": {
    "label": "Codon base probability plot"
  },
  "codon-usage-plot": {
    "label": "Codon usage plot"
  },
  "colored-alignment": {
    "label": "Colored alignment",
    "preferredToolId": "multiple-align-dna-rna"
  },
  "compact-heat-map": {
    "label": "Compact heat map"
  },
  "comparison-plot": {
    "label": "Comparison plot"
  },
  "conservation-protein-structure-viewer": {
    "label": "Conservation protein structure viewer"
  },
  "correlation-heatmap": {
    "label": "Correlation heatmap"
  },
  "covariance-heatmap": {
    "label": "Covariance heatmap"
  },
  "coverage-viewer": {
    "label": "Coverage viewer"
  },
  "dna-gel": {
    "label": "Simulated DNA gel",
    "preferredToolId": "restriction-digest"
  },
  "editable-plate-map": {
    "label": "Editable plate map"
  },
  "editable-table-image": {
    "label": "Editable table image"
  },
  "editable-text-image": {
    "label": "Editable text image"
  },
  "expression-plot": {
    "label": "Expression plot"
  },
  "fragment-map": {
    "label": "Fragment map"
  },
  "heatmap-plot": {
    "label": "Heatmap plot"
  },
  "histogram-plot": {
    "label": "Histogram plot"
  },
  "image-annotator": {
    "label": "Image annotation"
  },
  "interactive-gene-viewer": {
    "label": "Interactive gene viewer"
  },
  "line-plot": {
    "label": "Line plot"
  },
  "linear-contamination-map": {
    "label": "Linear contamination map"
  },
  "linear-dna-viewer": {
    "label": "Linear DNA sequence viewer",
    "preferredToolId": "dna-sequence-viewer"
  },
  "linear-feature-map": {
    "label": "Linear feature map",
    "preferredToolId": "annotated-dna-record-extractor"
  },
  "linear-genome-comparison-plot": {
    "label": "Linear genome comparison plot"
  },
  "linear-genome-figure": {
    "label": "Linear genome figure",
    "preferredToolId": "linear-genome-figure"
  },
  "linear-guide-map": {
    "label": "Linear guide map"
  },
  "linear-motif-map": {
    "label": "Linear motif map"
  },
  "linear-pattern-map": {
    "label": "Linear pattern map"
  },
  "linear-protein-feature-map": {
    "label": "Linear protein feature map"
  },
  "linear-target-map": {
    "label": "Linear target map"
  },
  "linear-technical-sequence-map": {
    "label": "Linear technical-sequence map"
  },
  "loom-ribbon-genome-comparison-plot": {
    "label": "Loom ribbon genome comparison plot"
  },
  "manhattan-plot": {
    "label": "Manhattan plot"
  },
  "mapped-read-viewer": {
    "label": "Mapped read alignment viewer",
    "preferredToolId": "alignment-viewer"
  },
  "null-distribution-plot": {
    "label": "Null distribution plot"
  },
  "orf-explorer": {
    "label": "ORF explorer"
  },
  "orf-overview-plot": {
    "label": "ORF overview plot"
  },
  "outlier-plot": {
    "label": "Outlier plot"
  },
  "pca-plot": {
    "label": "PCA plot"
  },
  "peptide-map": {
    "label": "Peptide map"
  },
  "per-base-composition-plot": {
    "label": "Per-base composition plot"
  },
  "per-base-quality-plot": {
    "label": "Per-base quality plot"
  },
  "protein-hydropathy-plot": {
    "label": "Protein hydropathy plot"
  },
  "protein-sequence-figure": {
    "label": "Protein sequence figure"
  },
  "protein-sequence-viewer": {
    "label": "Protein sequence viewer",
    "preferredToolId": "protein-sequence-viewer"
  },
  "protein-structure-viewer": {
    "label": "Protein structure viewer"
  },
  "q-q-plot": {
    "label": "Q-Q plot"
  },
  "read-coverage-plot": {
    "label": "Read coverage plot"
  },
  "read-gc-plot": {
    "label": "Read GC plot"
  },
  "read-length-plot": {
    "label": "Read length plot"
  },
  "read-mean-quality-plot": {
    "label": "Read mean quality plot"
  },
  "read-n-distribution-plot": {
    "label": "Read N distribution plot"
  },
  "region-map": {
    "label": "Region map"
  },
  "regression-plot": {
    "label": "Regression plot"
  },
  "residual-plot": {
    "label": "Residual plot"
  },
  "restriction-site-map": {
    "label": "Restriction site map"
  },
  "sanger-coverage-plot": {
    "label": "Sanger coverage plot"
  },
  "sanger-trace-editor": {
    "label": "Sanger trace editor",
    "preferredToolId": "sanger-trace-viewer"
  },
  "sankey-plot": {
    "label": "Sankey plot"
  },
  "scatter-plot": {
    "label": "Scatter plot"
  },
  "sequence-dot-plot": {
    "label": "Sequence dot plot",
    "preferredToolId": "alignment-dot-plot-dna-rna"
  },
  "sequence-editor": {
    "label": "Sequence editor"
  },
  "sequence-extractor": {
    "label": "Interactive sequence extraction"
  },
  "sequence-identity-heatmap": {
    "label": "Sequence identity heatmap",
    "preferredToolId": "multiple-align-dna-rna"
  },
  "sequence-logo": {
    "label": "Sequence logo",
    "preferredToolId": "sequence-logo"
  },
  "single-line-site-map": {
    "label": "Single-line site map"
  },
  "spiral-genome-comparison-plot": {
    "label": "Spiral genome comparison plot"
  },
  "svg-editor": {
    "label": "Editable SVG figure"
  },
  "t-sne-plot": {
    "label": "t-SNE plot"
  },
  "trace-reference-alignment-map": {
    "label": "Trace/reference alignment map"
  },
  "tree-figure": {
    "label": "Phylogenetic tree figure",
    "preferredToolId": "phylogeny-builder"
  },
  "tree-viewer": {
    "label": "Interactive phylogenetic tree",
    "preferredToolId": "tree-viewer"
  },
  "upset-plot": {
    "label": "UpSet plot"
  },
  "variant-overview-map": {
    "label": "Variant overview map"
  },
  "variant-region-viewer": {
    "label": "Variant region viewer"
  },
  "variant-review-plot": {
    "label": "Variant review plot"
  },
  "venn-diagram": {
    "label": "Venn diagram"
  },
  "violin-plot": {
    "label": "Violin plot"
  },
  "volcano-plot": {
    "label": "Volcano plot"
  },
  "word-cloud-plot": {
    "label": "Word cloud plot"
  },
  "wrapped-linear-genome-comparison-plot": {
    "label": "Wrapped linear genome comparison plot"
  }
});
