import { samSummaryRunNotes } from './interpretation.js';
import { normalizeReferenceGenomeMode } from '../../core/optional-reference-genome.js';
import { SAM_HARD_LIMITS, checkSamFileSize, checkSamCancelled } from "../../core/sam-summary-limits.js";
import { normalizeSamSummaryOptions, requestedSamOutputs, samOutputFormatByStream } from "../../core/sam-summary-options.js";
import {
  analyzeSamChunks,
  makeSamTableTsv,
  renderSamRegionSvg,
  samAlignmentColumns,
  samCoverageColumns,
  samFlagColumns,
  samReferenceColumns
} from "../../core/sam-bam-summary.js";
import { streamTextFileChunks } from "../../core/compressed-text-reader.js";
import {
  hasIndexedBamInputs,
  readIndexedBamRegion
} from "../../core/indexed-genomics/indexed-bam-reader.js";
import { makeDnaViewerStream } from "../../core/dna-viewer-data.js";
import { makeSamViewerData } from "../../core/alignment-viewer-data.js";
import { makeTableStream, makeTextStream, makeToolResult } from "../../core/workflow.js";

export async function runSamBamSummaryRegionViewer(input, options = {}, context = {}) {
  context.reportProgress?.({ phase: "parsing-input", progress: 0.02 });
  checkSamCancelled(context);
  await context.yieldIfNeeded?.();

  options = normalizeSamSummaryOptions(options);
  const wanted = requestedSamOutputs(options);
  options.samOutputPlan = [...wanted];
  const outputFormat = options.outputFormat;
  const sourceMode = options.dataSourceMode;
  if (sourceMode === "indexed-bam" && !hasIndexedBamInputs(options)) {
    throw new Error("Indexed BAM mode requires a BAM file and its matching BAI or CSI index.");
  }
  if (sourceMode === "sam-text") checkSamFileSize(options.samInputFile);
  let effectiveInput = input;
  let indexedBamWarnings = [];
  let indexedBamNotes = [];
  let indexedBamEngineLabel = "";
  const useIndexedBam = sourceMode === "indexed-bam";
  if (useIndexedBam) {
    const indexedRegion = await readIndexedBamRegion(options, context);
    effectiveInput = indexedRegion.samText;
    indexedBamWarnings = indexedRegion.warnings;
    indexedBamNotes = indexedRegion.notes ?? [];
    indexedBamEngineLabel = indexedRegion.engineLabel || indexedRegion.engine || "";
  }
  const result = !useIndexedBam && options.samInputFile?.stream
    ? await analyzeSamChunks(
        streamTextFileChunks(options.samInputFile, {
          signal: context.signal, maxDecodedBytes: SAM_HARD_LIMITS.decodedBytes,
          onProgress: (detail) => context.reportProgress?.({
            ...detail,
            phase: detail.phase === "decompressing-text" ? "decompressing-sam" : "reading-sam"
          })
        }),
        options,
        context
      )
    : await analyzeSamChunks([effectiveInput], options, context);
  if (indexedBamWarnings.length > 0) {
    result.warnings.push(...indexedBamWarnings);
  }
  if (useIndexedBam) {
    result.report = [
      result.report,
      "",
      "Indexed BAM query:",
      `- Region: ${options.chromosome}:${options.regionStart}-${options.regionEnd} (1-based inclusive)`,
      indexedBamEngineLabel ? `- Reader: ${indexedBamEngineLabel}` : "",
      ...[...indexedBamNotes, ...indexedBamWarnings].map((note) => `- ${note}`)
    ].filter(Boolean).join("\n");
  }

  context.reportProgress?.({ phase: "building-output", progress: 0.75 });
  checkSamCancelled(context);
  await context.yieldIfNeeded?.();

  const alignmentRows = result.regionRows;
  const viewer = wanted.has("viewer") ? await makeSamViewerData(result, options, result.warnings, context) : null;
  const notes = [...samSummaryRunNotes(wanted, useIndexedBam), ...indexedBamNotes];
  if (wanted.has("report")) result.report += "\n\nInterpretation:\n" + notes.map(note => `- ${note}`).join("\n");
  const builders = {
    report: () => result.report,
    "coverage-tsv": () => makeSamTableTsv(samCoverageColumns, result.coverageRows),
    "alignment-tsv": () => makeSamTableTsv(samAlignmentColumns, alignmentRows),
    "reference-tsv": () => makeSamTableTsv(samReferenceColumns, result.referenceRows),
    "flag-tsv": () => makeSamTableTsv(samFlagColumns, result.flagRows),
    "region-svg": () => renderSamRegionSvg(result, options),
    "interactive-viewer": () => JSON.stringify(viewer, null, 2)
  };
  const outputs = Object.fromEntries([...wanted].map(id => {
    const format = samOutputFormatByStream[id];
    return [format, builders[format]()];
  }));
  const filenames = {
    report: "sam-bam-summary-region-viewer.txt",
    "coverage-tsv": "sam-bam-coverage-statistics.tsv",
    "alignment-tsv": "sam-alignments.tsv",
    "reference-tsv": "sam-references.tsv",
    "flag-tsv": "sam-flags.tsv",
    "region-svg": "sam-region-map.svg",
    "interactive-viewer": "sam-bam-alignment-viewer.json"
  };
  const mimeTypes = {
    report: "text/plain;charset=utf-8",
    "coverage-tsv": "text/tab-separated-values;charset=utf-8",
    "alignment-tsv": "text/tab-separated-values;charset=utf-8",
    "reference-tsv": "text/tab-separated-values;charset=utf-8",
    "flag-tsv": "text/tab-separated-values;charset=utf-8",
    "region-svg": "image/svg+xml;charset=utf-8",
    "interactive-viewer": "application/json;charset=utf-8"
  };

  context.reportProgress?.({ phase: "finished", progress: 1 });



  const regionOutput = ["alignments", "regionSvg", "viewer"].some(id => wanted.has(id));
  const referenceMode = wanted.has("viewer") ? normalizeReferenceGenomeMode(options.referenceGenomeMode) : "none";
  return makeToolResult({
    output: outputs[outputFormat],
    download: {
      filename: filenames[outputFormat],
      mimeType: mimeTypes[outputFormat]
    },
    warnings: result.warnings,
    notes,
    optionsUsedIsComplete: true,
    optionsUsed: {
      dataSourceMode: sourceMode, outputFormat,
      scope: useIndexedBam ? "indexed BAM interval" : regionOutput ? "SAM input with selected region output" : "whole SAM input",
      ...(options.samRegionRequired ? { chromosome: result.region.reference, regionStart: result.region.start, regionEnd: result.region.end } : {}),
      ...(regionOutput ? {maxAlignments: options.maxAlignments} : {}),
      referenceGenomeMode: referenceMode,
      ...(wanted.has("viewer") ? { referenceSequence: viewer?.records?.[0]?.hideSequenceInterpretationControls === false ? "available" : "unavailable; hidden placeholders" } : {}),
      ...(["indexed", "bgzf"].includes(referenceMode) ? {referenceIndexFilename: options.referenceGenomeFaiFile?.name ?? ""} : {}),
      ...(referenceMode === "bgzf" ? {referenceGziFilename: options.referenceGenomeGziFile?.name ?? ""} : {}),
      referenceFilename: ["loaded", "indexed", "bgzf", "flatfile", "gff3-fasta", "gtf-fasta", "bed-fasta"].includes(referenceMode) ? options.referenceGenomeFastaFile?.name ?? "" : "",
      samFilename: !useIndexedBam ? options.samInputFile?.name ?? "" : "", bamFilename: useIndexedBam ? options.indexedBamFile?.name ?? "" : "", indexFilename: useIndexedBam ? options.bamIndexFile?.name ?? "" : "",
      method: "SAM CIGAR aligned-base coverage", reader: useIndexedBam ? indexedBamEngineLabel : "SMS3 SAM parser", coordinateSystem: "1-based inclusive"
    },
    recordsProcessed: result.alignmentLines,
    basesProcessed: result.alignmentLines,
    processedUnitLabel: "alignment",
    streams: {
      ...(wanted.has("report") ? { report: makeTextStream(result.report, "text/plain") } : {}),
      ...(wanted.has("alignments")
        ? { alignments: makeTableStream(samAlignmentColumns, alignmentRows, "sam-alignments") }
        : {}),
      ...(wanted.has("coverage")
        ? { coverage: makeTableStream(samCoverageColumns, result.coverageRows, "sam-coverage") }
        : {}),
      ...(wanted.has("references")
        ? { references: makeTableStream(samReferenceColumns, result.referenceRows, "sam-references") }
        : {}),
      ...(wanted.has("flags")
        ? { flags: makeTableStream(samFlagColumns, result.flagRows, "sam-flags") }
        : {}),
      ...(wanted.has("regionSvg") ? { regionSvg: makeTextStream(outputs["region-svg"], "image/svg+xml") } : {}),
      ...(viewer ? { viewer: makeDnaViewerStream(viewer) } : {})
    },
    visual: outputFormat === "region-svg"
      ? { svg: outputs["region-svg"], pngDownload: true }
      : outputFormat === "interactive-viewer"
        ? { viewer }
        : undefined
  });
}
