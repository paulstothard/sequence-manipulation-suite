import {
  gffGtfFeatureColumns,
  extractGffGtfFeatures
} from "../../core/gff-gtf-feature-extractor.js";
import { observeGffGtfArchiveCounts, GFF_GTF_ARCHIVE_COUNT_BASIS } from "./archival-observation.js";
import { formatGffGtfPresentationTable } from './presentation.js';
import { makeTableStream, makeTextStream, makeToolResult } from "../../core/workflow.js";

const OUTPUT_FORMATS = new Set([
  "feature-table",
  "transcript-fasta",
  "cds-fasta",
  "protein-fasta",
  "gff3",
  "report"
]);

function normalizeOutputFormat(value) {
  return OUTPUT_FORMATS.has(value) ? value : "feature-table";
}

function selectedOutput(result, outputFormat, tableText, reportText) {
  if (outputFormat === "transcript-fasta") return result.transcriptFasta;
  if (outputFormat === "cds-fasta") return result.cdsFasta;
  if (outputFormat === "protein-fasta") return result.proteinFasta;
  if (outputFormat === "gff3") return result.gff3;
  if (outputFormat === "report") return reportText;
  return tableText;
}

function downloadMetadata(outputFormat) {
  if (outputFormat === "transcript-fasta") {
    return { filename: "gff-gtf-transcripts.fasta", mimeType: "text/plain;charset=utf-8" };
  }
  if (outputFormat === "cds-fasta") {
    return { filename: "gff-gtf-cds.fasta", mimeType: "text/plain;charset=utf-8" };
  }
  if (outputFormat === "protein-fasta") {
    return { filename: "gff-gtf-proteins.fasta", mimeType: "text/plain;charset=utf-8" };
  }
  if (outputFormat === "gff3") {
    return { filename: "normalized-features.gff3", mimeType: "text/plain;charset=utf-8" };
  }
  if (outputFormat === "report") {
    return { filename: "gff-gtf-feature-extractor-report.txt", mimeType: "text/plain;charset=utf-8" };
  }
  return { filename: "gff-gtf-feature-table.tsv", mimeType: "text/tab-separated-values;charset=utf-8" };
}

export async function runGffGtfFeatureExtractor(input, options = {}, context = {}) {
  context.reportProgress?.({ phase: "starting", progress: 0.02 });
  context.throwIfCancelled?.();
  const outputFormat = normalizeOutputFormat(options.outputFormat);
  const result = await extractGffGtfFeatures(input, { ...options, outputFormat }, context);
  const tableText = formatGffGtfPresentationTable(result.featureRows);
  const archive = observeGffGtfArchiveCounts(result.featureRows.length, result.gff3);
  const reportText = result.report + "\n\n" + [
    "Archival metadata observations",
    `Feature table parsed rows: ${archive.featureTableRows.toLocaleString()}`,
    `Normalized GFF3 data rows: ${archive.normalizedGff3Rows.toLocaleString()}`,
    GFF_GTF_ARCHIVE_COUNT_BASIS
  ].join("\n");
  const streams = {
    table: makeTableStream(gffGtfFeatureColumns, result.featureRows, "gff-gtf-features"),
    transcriptFasta: makeTextStream(result.transcriptFasta, "text/plain", { format: "fasta", alphabet: "dna-rna" }),
    cdsFasta: makeTextStream(result.cdsFasta, "text/plain", { format: "fasta", alphabet: "dna-rna" }),
    proteinFasta: makeTextStream(result.proteinFasta, "text/plain", { format: "fasta", alphabet: "protein" }),
    gff3: makeTextStream(result.gff3, "text/plain"),
    report: makeTextStream(reportText, "text/plain")
  };

  return makeToolResult({
    output: selectedOutput(result, outputFormat, tableText, reportText),
    sequenceSearch: ["transcript-fasta", "cds-fasta", "protein-fasta"].includes(outputFormat)
      ? { format: "fasta", alphabet: outputFormat === "protein-fasta" ? "protein" : "dna-rna" }
      : undefined,
    download: downloadMetadata(outputFormat),
    warnings: [...result.warnings, ...archive.warnings],
    recordsProcessed: result.recordsProcessed,
    basesProcessed: result.basesProcessed,
    streams,
    optionsUsed: {
      ...result.options,
      outputFormat,
      inputFormat: result.format,
      engine: result.engine,
      features: result.featureRows.length,
      transcripts: result.transcripts.length,
      featureTableRows: archive.featureTableRows,
      normalizedGff3Rows: archive.normalizedGff3Rows,
      tableBytes: new TextEncoder().encode(tableText).length
    }
  });
}
