import { describeConverterRun, converterObservationWarnings } from "./presentation.js";
import {
  bedColumns,
  convertBiologicalRecord,
  gff3Columns,
  makeBiologicalRecordOutput
} from "../../core/biological-record-format-converter.js";
import { flatfileFeatureColumns } from "../../core/flatfile-records.js";
import { exportDelimitedTable } from "../../core/table.js";
import { makeDnaViewerStream } from "../../core/dna-viewer-data.js";
import { makeTableStream, makeTextStream, makeToolResult } from "../../core/workflow.js";

const OUTPUT_FORMATS = new Set([
  "whole-fasta",
  "cds-fasta",
  "protein-fasta",
  "feature-tsv",
  "gff3",
  "gff3-bundle",
  "gff3-fasta",
  "genbank",
  "embl",
  "ddbj",
  "bed",
  "bed-bundle",
  "bed-fasta",
  "viewer-json",
  "parsed-json",
  "report"
]);

const MIME_TYPES = {
  "whole-fasta": "text/x-fasta;charset=utf-8",
  "cds-fasta": "text/x-fasta;charset=utf-8",
  "protein-fasta": "text/x-fasta;charset=utf-8",
  "feature-tsv": "text/tab-separated-values;charset=utf-8",
  gff3: "text/plain;charset=utf-8",
  "gff3-bundle": "text/plain;charset=utf-8",
  "gff3-fasta": "text/plain;charset=utf-8",
  genbank: "text/plain;charset=utf-8",
  embl: "text/plain;charset=utf-8",
  ddbj: "text/plain;charset=utf-8",
  bed: "text/plain;charset=utf-8",
  "bed-bundle": "text/plain;charset=utf-8",
  "bed-fasta": "text/plain;charset=utf-8",
  "viewer-json": "application/json;charset=utf-8",
  "parsed-json": "application/json;charset=utf-8",
  report: "text/plain;charset=utf-8"
};

const EXTENSIONS = {
  "whole-fasta": "fasta",
  "cds-fasta": "fasta",
  "protein-fasta": "fasta",
  "feature-tsv": "tsv",
  gff3: "gff3",
  "gff3-bundle": "gff3",
  "gff3-fasta": "gff3",
  genbank: "gb",
  embl: "embl",
  ddbj: "ddbj",
  bed: "bed",
  "bed-bundle": "txt",
  "bed-fasta": "txt",
  "viewer-json": "json",
  "parsed-json": "json",
  report: "txt"
};

function warningsForSelectedFormat(outputFormat, records) {
  if (["gff3", "gff3-bundle", "gff3-fasta", "bed", "bed-bundle", "bed-fasta"].includes(outputFormat)) {
    return [
      "GFF3/BED exports are interval-oriented exchange formats and may not preserve every flatfile qualifier, fuzzy-location detail, or protein-feature semantic."
    ];
  }
  if (["genbank", "embl", "ddbj"].includes(outputFormat)) {
    return [
      "Reconstructed flatfile exports are practical exchange files but cannot recreate all original source metadata, references, fuzzy-location notation, dates, or unsupported qualifiers."
    ];
  }
  if (["whole-fasta", "cds-fasta", "protein-fasta"].includes(outputFormat) && records.some(record => record.features?.length)) {
    return [
      "FASTA exports do not retain all original titles, feature tables or qualifiers. Keep the source archive for complete metadata and provenance."
    ];
  }
  return [];
}

export async function runBiologicalRecordFormatConverter(input, options = {}, context = {}) {
  context.reportProgress?.({ phase: "parsing-records", progress: 0.1 });
  context.throwIfCancelled?.();
  await context.yieldIfNeeded?.();

  const outputFormat = OUTPUT_FORMATS.has(options.outputFormat) ? options.outputFormat : "feature-tsv";
  const result = convertBiologicalRecord(input, options);
  const output = outputFormat === "feature-tsv"
    ? exportDelimitedTable(flatfileFeatureColumns.map(({ id }) => ({ id, label: id })), result.featureRows, "\t")
    : makeBiologicalRecordOutput(result, outputFormat);
  const recordAlphabets = new Set(result.records.map((record) => record.molecule === "protein" ? "protein" : "dna-rna"));
  const outputAlphabet = recordAlphabets.size === 1 ? [...recordAlphabets][0] : "sequence";
  const sequenceSearch = ["whole-fasta", "cds-fasta", "protein-fasta"].includes(outputFormat)
    ? { format: "fasta", alphabet: outputFormat === "protein-fasta" ? "protein" : "dna-rna" }
    : ["genbank", "embl", "ddbj", "gff3-bundle", "gff3-fasta", "bed-bundle", "bed-fasta"].includes(outputFormat)
      ? { format: "flatfile", alphabet: outputAlphabet }
      : undefined;

  const presentation = describeConverterRun(options, outputFormat, result);
  const observations = converterObservationWarnings(outputFormat, result, output);
  context.reportProgress?.({ phase: "finished", progress: 1 });
  return makeToolResult({
    output,
    sequenceSearch,
    download: {
      filename: `biological-record-converter.${EXTENSIONS[outputFormat]}`,
      mimeType: MIME_TYPES[outputFormat]
    },
    ...presentation,
    warnings: [...result.warnings, ...warningsForSelectedFormat(outputFormat, result.records),
      ...observations],
    recordsProcessed: result.records.length,
    basesProcessed: result.records.reduce((sum, record) => sum + (record.sequence?.length ?? 0), 0),
    streams: {
      report: makeTextStream(result.report, "text/plain"),
      featureTable: makeTableStream(flatfileFeatureColumns, result.featureRows, "flatfile-features"),
      gff3Table: makeTableStream(gff3Columns, result.gff3Rows, "gff3-like"),
      bedTable: makeTableStream(bedColumns, result.bedRows, "bed-like"),
      viewer: makeDnaViewerStream(result.viewer)
    },
    visual: outputFormat === "viewer-json" ? { viewer: result.viewer } : undefined
  });
}
