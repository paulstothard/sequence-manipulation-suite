import { streamTextFileChunks } from "../../core/compressed-text-reader.js";
import {
  VCF_FILTER_DEFAULTS,
  filterVcfChunks,
  VCF_FILTER_LIMITS,
  checkVcfFilterCancelled,
  checkVcfFilterLimit,
  normalizeVcfFilterRegion,
  vcfFilterVariantColumns
} from "../../core/vcf-filter.js";
import {
  hasIndexedVcfInputs,
  makeVcfTextFromIndexedRegion,
  readIndexedVcfRegion
} from "../../core/indexed-genomics/indexed-vcf-reader.js";
import { BCFTOOLS_VERSION } from "../../core/indexed-genomics/biowasm-hts.js";
import { makeTableStream, makeTextStream, makeToolResult } from "../../core/workflow.js";

const OUTPUT_FORMATS = new Set(["filtered-vcf", "variant-table", "report"]);
const FORMAT_BY_STREAM = new Map([["filteredVcf", "filtered-vcf"], ["table", "variant-table"], ["report", "report"]]);

function normalizeOutputFormat(value) {
  return OUTPUT_FORMATS.has(value) ? value : VCF_FILTER_DEFAULTS.outputFormat;
}

function normalizeSourceMode(value, options = {}) {
  if (value === "indexed-vcf" || value === "paste-upload") return value;
  return hasIndexedVcfInputs(options) ? "indexed-vcf" : VCF_FILTER_DEFAULTS.vcfSourceMode;
}

function outputForFormat(result, outputFormat) {
  if (outputFormat === "variant-table") {
    return result.table;
  }
  if (outputFormat === "report") {
    return result.report;
  }
  return result.filteredVcf;
}

function downloadForFormat(outputFormat) {
  if (outputFormat === "variant-table") {
    return {
      filename: "filtered-variants.tsv",
      mimeType: "text/tab-separated-values;charset=utf-8"
    };
  }
  if (outputFormat === "report") {
    return {
      filename: "vcf-filter-report.txt",
      mimeType: "text/plain;charset=utf-8"
    };
  }
  return {
    filename: "filtered.vcf",
    mimeType: "text/vcf;charset=utf-8"
  };
}

export async function runVcfFilter(input, options = {}, context = {}) {
  context.reportProgress?.({ phase: "preparing-vcf-filter", progress: 0.05 });
  checkVcfFilterCancelled(context);
  await context.yieldIfNeeded?.();

  const sourceMode = normalizeSourceMode(options.vcfSourceMode, options);
  const outputFormat = normalizeOutputFormat(options.outputFormat);
  const region = normalizeVcfFilterRegion(options);
  const requested = options.requestedOutputStreams ?? [];
  if (!Array.isArray(requested) || requested.some((id) => id !== "primary" && id !== "warnings" && !FORMAT_BY_STREAM.has(id))) {
    throw new Error("Invalid requested output streams for VCF Filter.");
  }
  const formats = new Set([outputFormat, ...requested.map((id) => FORMAT_BY_STREAM.get(id)).filter(Boolean)]);
  let effectiveInput = input;
  let indexedWarnings = [];
  let indexedEngineLabel = "";
  let indexedEngine = "";
  const scanFile = sourceMode !== "indexed-vcf" && options.vcfInputFile?.stream ? options.vcfInputFile : null;
  const checkedFile = sourceMode === "indexed-vcf" ? options.indexFile : scanFile;
  checkVcfFilterLimit("VCF scan or index file bytes", checkedFile?.size ?? 0, VCF_FILTER_LIMITS.fileBytes);

  if (sourceMode === "indexed-vcf") {
    if (!hasIndexedVcfInputs(options)) {
      throw new Error("Indexed VCF mode requires a bgzip-compressed VCF.GZ file and its matching TBI or CSI index.");
    }
    if (!String(options.chromosome ?? "").trim()) {
      throw new Error("Indexed VCF filtering requires a reference/chromosome value for the bounded region query.");
    }
    const indexedRegion = await readIndexedVcfRegion({ ...options, ...region, indexedVcfLimits: { records: VCF_FILTER_LIMITS.indexedRecords, textCharacters: VCF_FILTER_LIMITS.textCharacters } }, context);
    effectiveInput = makeVcfTextFromIndexedRegion(indexedRegion);
    indexedWarnings = indexedRegion.warnings ?? [];
    indexedEngineLabel = indexedRegion.engineLabel || indexedRegion.engine || "";
    indexedEngine = indexedRegion.engine;
  }

  const inputSource = sourceMode === "indexed-vcf" ? "indexed VCF region" : scanFile ? "uploaded VCF file" : "pasted VCF text";
  const filterOptions = {
    ...options,
    ...region,
    outputFormat,
    materializeFormats: [...formats],
    sourceEngineLabel: indexedEngine === "bcftools" ? `${indexedEngineLabel} (${BCFTOOLS_VERSION})` : indexedEngineLabel,
    inputSourceLabel: inputSource
  };
  const result = scanFile
    ? await filterVcfChunks(
        streamTextFileChunks(scanFile, {
          signal: context.signal,
          maxDecodedBytes: VCF_FILTER_LIMITS.decodedBytes,
          onProgress: (detail) => context.reportProgress?.({
            ...detail,
            phase: detail.phase === "decompressing-text" ? "decompressing-vcf" : "reading-vcf"
          })
        }),
        filterOptions,
        context
      )
    : await filterVcfChunks([effectiveInput], filterOptions, context);

  if (indexedWarnings.length > 0) {
    result.warnings.push(...indexedWarnings);
  }

  context.reportProgress?.({ phase: "building-output", progress: 0.8 });
  checkVcfFilterCancelled(context);
  await context.yieldIfNeeded?.();

  checkVcfFilterCancelled(context);
  const output = outputForFormat(result, outputFormat);
  const download = downloadForFormat(outputFormat);
  const streams = {
    ...(formats.has("filtered-vcf") ? { filteredVcf: makeTextStream(result.filteredVcf, "text/vcf") } : {}),
    ...(formats.has("variant-table") ? { table: makeTableStream(vcfFilterVariantColumns, result.rows, "vcf-filter") } : {}),
    ...(formats.has("report") ? { report: makeTextStream(result.report, "text/plain") } : {})
  };

  context.reportProgress?.({ phase: "finished", progress: 1 });
  return makeToolResult({
    output,
    download,
    warnings: result.warnings,
    notes: result.notes,
    recordsProcessed: result.keptVariants,
    streams,
    optionsUsedIsComplete: true,
    optionsUsed: {
      ...result.optionsUsed,
      outputFormat,
      inputSource,
      vcfSourceMode: sourceMode,
      ...(scanFile ? { vcfInputFile: scanFile } : {}),
      ...(sourceMode === "indexed-vcf" ? {
        indexedVcfFile: options.indexedVcfFile,
        indexFile: options.indexFile,
        sourceEngineLabel: filterOptions.sourceEngineLabel
      } : {})
    }
  });
}
