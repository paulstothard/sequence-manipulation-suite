import {
  FASTQ_SUMMARY_HARD_LIMITS,
  normalizeFastqSummaryOptions,
  fastqAssessmentDescription,
  fastqSummaryInterpretation,
  fastqDistributionColumns,
  fastqPerBaseQualityColumns,
  fastqSummaryColumns,
  makeFastqDistributionTsv,
  makeFastqNDistributionPlotSpec,
  makeFastqBaseCompositionPlotSpec,
  makeFastqGcPlotSpec,
  makeFastqLengthPlotSpec,
  makeFastqPerBaseQualityTsv,
  makeFastqQualityPlotSpec,
  makeFastqReadQualityDistributionPlotSpec,
  makeFastqSummaryTsv,
  summarizeFastqChunks,
  summarizePairedFastqChunks
} from "../../core/fastq-summary.js";
import { streamTextFileChunks } from "../../core/compressed-text-reader.js";
import {
  makePlaceholderSvg,
  makeObservablePlotConfig,
  renderCategoricalBarPlotSvg,
  renderLinePlotSvg
} from "../../core/plot-renderer.js";
import { makeTableStream, makeTextStream, makeToolResult } from "../../core/workflow.js";

function fastqFileChunks(file, context, phasePrefix = "fastq") {
  if (file.size > FASTQ_SUMMARY_HARD_LIMITS.maxDecodedBytes) throw new Error(`FASTQ file exceeds the fixed ${FASTQ_SUMMARY_HARD_LIMITS.maxDecodedBytes.toLocaleString()} byte source-file limit.`);
  return streamTextFileChunks(file, {
    signal: context.signal,
    maxDecodedBytes: FASTQ_SUMMARY_HARD_LIMITS.maxDecodedBytes,
    onProgress: (detail) => context.reportProgress?.({
      ...detail,
      phase: detail.phase === "decompressing-text" ? `decompressing-${phasePrefix}` : `reading-${phasePrefix}`
    })
  });
}

function fastqSourceChunks(source, options, context, phasePrefix = "fastq") {
  if (source?.stream) {
    return fastqFileChunks(source, context, phasePrefix);
  }
  const text = String(source?.text ?? "");
  if (text.length > options.maxInputCharacters) throw new Error(`FASTQ text exceeds the current ${options.maxInputCharacters.toLocaleString()} pasted-character limit.`);
  return [text];
}

function hasFastqSource(source) {
  return Boolean(source?.stream || typeof source?.text === "string");
}

function makePlotForFormat(result, outputFormat) {
  if (outputFormat.endsWith("-svg") && result.recordCount === 0) return { spec: null, svg: makePlaceholderSvg("FASTQ QC", ["No reads were supplied or retained. Quality, composition and length statistics are unavailable."]) };
  if (outputFormat === "gc-svg" && result.gcEligibleReadCount === 0) return { spec: null, svg: makePlaceholderSvg("FASTQ read GC distribution", ["No reads have a defined GC percentage. Read GC requires A/C/G/T/U bases."]) };
  const plotRows = outputFormat === "length-svg" ? result.lengthDistributionRows : outputFormat === "quality-svg" || outputFormat === "base-composition-svg" ? result.perBaseQualityRows : [];
  if (plotRows.length > FASTQ_SUMMARY_HARD_LIMITS.maxPlotRows) throw new Error(`FASTQ plot exceeds the fixed ${FASTQ_SUMMARY_HARD_LIMITS.maxPlotRows.toLocaleString()} row limit. Choose a table output or summarize fewer positions/read lengths.`);
  if (outputFormat === "quality-svg") {
    const spec = makeFastqQualityPlotSpec(result);
    return { spec, svg: renderLinePlotSvg(spec) };
  }
  if (outputFormat === "length-svg") {
    const spec = makeFastqLengthPlotSpec(result);
    return { spec, svg: renderCategoricalBarPlotSvg(spec) };
  }
  if (outputFormat === "gc-svg") {
    const spec = makeFastqGcPlotSpec(result);
    return { spec, svg: renderCategoricalBarPlotSvg(spec) };
  }
  if (outputFormat === "read-quality-svg") {
    const spec = makeFastqReadQualityDistributionPlotSpec(result);
    return { spec, svg: renderCategoricalBarPlotSvg(spec) };
  }
  if (outputFormat === "base-composition-svg") {
    const spec = makeFastqBaseCompositionPlotSpec(result);
    return { spec, svg: renderLinePlotSvg(spec) };
  }
  if (outputFormat === "n-distribution-svg") {
    const spec = makeFastqNDistributionPlotSpec(result);
    return { spec, svg: renderCategoricalBarPlotSvg(spec) };
  }
  return { spec: null, svg: "" };
}

export async function runFastqSummary(input, rawOptions = {}, context = {}) {
  const normalized = normalizeFastqSummaryOptions(rawOptions);
  const options = { ...rawOptions, ...normalized };
  context.reportProgress?.({ phase: "parsing-input", progress: 0.05 });
  context.throwIfCancelled?.();
  await context.yieldIfNeeded?.();

  const layout = options.readLayout;
  let result;
  if (layout === "paired") {
    if (!hasFastqSource(options.read1FastqFile) || !hasFastqSource(options.read2FastqFile)) {
      throw new Error("FASTQ QC Report paired-end mode requires both Read 1 and Read 2 FASTQ inputs.");
    }
    result = await summarizePairedFastqChunks(
      fastqSourceChunks(options.read1FastqFile, options, context, "r1-fastq"),
      fastqSourceChunks(options.read2FastqFile, options, context, "r2-fastq"),
      options, context
    );
  } else {
    const source = hasFastqSource(options.fastqInputFile) ? options.fastqInputFile : { text: String(input ?? "") };
    result = await summarizeFastqChunks(fastqSourceChunks(source, options, context), options, context);
  }

  context.reportProgress?.({ phase: "building-output", progress: 0.75 });
  context.throwIfCancelled?.();
  await context.yieldIfNeeded?.();

  const outputFormat = options.outputFormat;
  const tableOutputs = {
    tsv: ["table", fastqSummaryColumns, result.rows, "fastq-summary", makeFastqSummaryTsv],
    "per-base-quality-tsv": ["perBaseQuality", fastqPerBaseQualityColumns, result.perBaseQualityRows, "fastq-per-base-quality", makeFastqPerBaseQualityTsv],
    "length-distribution-tsv": ["lengthDistribution", fastqDistributionColumns, result.lengthDistributionRows, "fastq-length-distribution", makeFastqDistributionTsv],
    "gc-distribution-tsv": ["gcDistribution", fastqDistributionColumns, result.gcDistributionRows, "fastq-gc-distribution", makeFastqDistributionTsv],
    "read-quality-distribution-tsv": ["readQualityDistribution", fastqDistributionColumns, result.readQualityDistributionRows, "fastq-read-quality-distribution", makeFastqDistributionTsv],
    "n-distribution-tsv": ["nDistribution", fastqDistributionColumns, result.nDistributionRows, "fastq-n-distribution", makeFastqDistributionTsv]
  };
  const selectedTable = tableOutputs[outputFormat];
  const requested = new Set(rawOptions.requestedFastqOutputs ?? []);
  const plot = makePlotForFormat(result, outputFormat.endsWith("-svg") ? outputFormat : requested.has("plot") ? "quality-svg" : outputFormat);
  const streams = {};
  if (outputFormat === "report" || requested.has("report")) streams.report = makeTextStream(result.report);
  for (const entry of Object.values(tableOutputs)) {
    const [id, columns, rows, schema] = entry;
    if (selectedTable === entry || requested.has(id)) streams[id] = makeTableStream(columns, rows, schema);
  }
  if (plot.svg) streams.plot = makeTextStream(plot.svg, "image/svg+xml");
  const output = selectedTable ? selectedTable[4](selectedTable[2]) : outputFormat === "report" ? result.report : plot.svg;
  if (output.length > FASTQ_SUMMARY_HARD_LIMITS.maxOutputCharacters) throw new Error(`FASTQ output exceeds the fixed ${FASTQ_SUMMARY_HARD_LIMITS.maxOutputCharacters.toLocaleString()} character limit. Summarize fewer positions/read lengths.`);
  const isSvgOutput = outputFormat.endsWith("-svg");
  const isTsvOutput = outputFormat.endsWith("-tsv") || outputFormat === "tsv";

  context.reportProgress?.({ phase: "finished", progress: 1 });

  return makeToolResult({
    output,
    download: {
      filename: outputFormat === "report"
        ? "fastq-summary.txt"
        : isSvgOutput
          ? "fastq-summary-plot.svg"
          : outputFormat === "per-base-quality-tsv"
            ? "fastq-per-base-quality.tsv"
            : outputFormat === "length-distribution-tsv"
              ? "fastq-read-length-distribution.tsv"
              : outputFormat === "gc-distribution-tsv"
                ? "fastq-read-gc-distribution.tsv"
                : outputFormat === "read-quality-distribution-tsv"
                  ? "fastq-read-quality-distribution.tsv"
                  : outputFormat === "n-distribution-tsv"
                    ? "fastq-read-n-distribution.tsv"
                    : "fastq-summary.tsv",
      mimeType: isSvgOutput
        ? "image/svg+xml;charset=utf-8"
        : isTsvOutput
          ? "text/tab-separated-values;charset=utf-8"
          : "text/plain;charset=utf-8"
    },
    warnings: result.warnings,
    notes: result.gcEligibleReadCount < result.recordCount ? [`Read GC is unavailable for ${result.recordCount - result.gcEligibleReadCount} read(s) without A/C/G/T/U; the read-GC distribution uses ${result.gcEligibleReadCount} eligible read(s).`] : [],
    optionsUsed: {
      ...Object.fromEntries(Object.entries(normalized).map(([key, value]) => [key, value === Infinity ? "unlimited" : value])),
      ...fastqSummaryInterpretation,
      qualityEncoding: "Phred+33",
      assessmentRules: fastqAssessmentDescription(),
      summaryScope: result.warnings.find((warning) => /Only the first/u.test(warning)) ?? "All supplied reads were summarized.",
      readGcEligibleReads: result.gcEligibleReadCount,
      readGcUnavailableReads: result.recordCount - result.gcEligibleReadCount,
      fixedSafetyLimits: FASTQ_SUMMARY_HARD_LIMITS
    },
    recordsProcessed: result.recordCount ?? result.records.length,
    basesProcessed: result.totalBases ?? result.records.reduce((sum, record) => sum + record.sequence.length, 0),
    streams,
    visual: isSvgOutput
      ? {
          svg: plot.svg,
          renderer: "observable-plot",
          plotSpec: plot.spec,
          observablePlotConfig: plot.spec ? makeObservablePlotConfig(plot.spec) : undefined,
          pngDownload: true
        }
      : undefined
  });
}
