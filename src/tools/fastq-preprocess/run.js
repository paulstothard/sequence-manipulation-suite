import {
  fastqPreprocessSummaryColumns,
  FASTP_VERSION, FASTP_TAIL_WINDOW_SIZE, FASTQ_TRIM_Q30_GOOD_PERCENT, fastqPreprocessInterpretation,
  normalizeFastqPreprocessOptions,
  requestedFastqPreprocessOutputs,
  makeFastqPreprocessTable,
  preprocessFastq
} from "../../core/fastq-preprocess.js";
import { makeTableStream, makeTextStream, makeToolResult } from "../../core/workflow.js";

function selectedOutput(result, outputFormat) {
  if (outputFormat === "table") return makeFastqPreprocessTable(result.summaryRows);
  if (outputFormat === "report") return result.report;
  if (outputFormat === "read1-fastq") return result.read1Fastq;
  if (outputFormat === "read2-fastq") return result.read2Fastq;
  if (outputFormat === "interleaved-fastq") return result.interleavedFastq;
  return result.fastq;
}

function downloadMetadata(outputFormat) {
  if (outputFormat === "table") {
    return {
      filename: "fastq-trimming-summary.tsv",
      mimeType: "text/tab-separated-values;charset=utf-8"
    };
  }
  if (outputFormat === "report") {
    return {
      filename: "fastq-trimming-report.txt",
      mimeType: "text/plain;charset=utf-8"
    };
  }
  if (outputFormat === "read1-fastq") {
    return {
      filename: "trimmed_R1.fastq",
      mimeType: "text/x-fastq;charset=utf-8"
    };
  }
  if (outputFormat === "read2-fastq") {
    return {
      filename: "trimmed_R2.fastq",
      mimeType: "text/x-fastq;charset=utf-8"
    };
  }
  if (outputFormat === "interleaved-fastq") {
    return {
      filename: "trimmed_interleaved_pairs.fastq",
      mimeType: "text/x-fastq;charset=utf-8"
    };
  }
  return {
    filename: "trimmed-reads.fastq",
    mimeType: "text/x-fastq;charset=utf-8"
  };
}

function fastqOptionFile(option) {
  return option?.stream ? option : null;
}

function fastqOptionText(option) {
  return option?.stream ? "" : String(option?.text ?? "");
}

export async function runFastqPreprocess(input, options = {}, context = {}) {
  context.reportProgress?.({ phase: "starting", progress: 0.02 });
  context.throwIfCancelled?.();
  const normalized = normalizeFastqPreprocessOptions(options);
  const { readLayout: layout, outputFormat } = normalized;
  const source = layout === "paired"
    ? {
      read1File: fastqOptionFile(options.read1FastqFile),
      read2File: fastqOptionFile(options.read2FastqFile),
      read1Text: fastqOptionText(options.read1FastqFile),
      read2Text: fastqOptionText(options.read2FastqFile)
    }
    : options.fastqInputFile
      ? { file: options.fastqInputFile }
      : { text: input };
  const result = await preprocessFastq(source, normalized, context);
  const wanted = requestedFastqPreprocessOutputs(normalized);
  const streams = {};
  if (wanted.has("table")) streams.table = makeTableStream(fastqPreprocessSummaryColumns, result.summaryRows, "fastq-preprocess-summary");
  if (wanted.has("report")) streams.report = makeTextStream(result.report, "text/plain");
  if (wanted.has("fastq")) streams.fastq = makeTextStream(layout === "paired" ? result.interleavedFastq : result.fastq, "text/x-fastq");
  for (const id of ["read1Fastq", "read2Fastq", "interleavedFastq"]) if (wanted.has(id)) streams[id] = makeTextStream(result[id], "text/x-fastq");

  return makeToolResult({
    output: selectedOutput(result, outputFormat),
    download: downloadMetadata(outputFormat),
    warnings: result.warnings,
    notes: result.notes,
    recordsProcessed: result.recordsProcessed,
    basesProcessed: result.inputBases,
    streams,
    optionsUsed: {
      ...Object.fromEntries(Object.entries(result.options).filter(([key]) => key !== "requestedFastqPreprocessOutputs").map(([key, value]) => [key, value === Infinity ? "unlimited" : value])),
      ...Object.fromEntries(Object.entries(fastqPreprocessInterpretation).filter(([key]) => key !== "pairedRule" || layout === "paired")),
      tailMethod: result.options.trimTailLowQuality ? fastqPreprocessInterpretation.tailMethod : "Tail trimming disabled.",
      qualityEncoding: "Phred+33",
      engineVersion: FASTP_VERSION,
      tailWindowSize: result.options.trimTailLowQuality ? FASTP_TAIL_WINDOW_SIZE : "disabled",
      assessmentRules: `Q30 flags are heuristic: good at ≥${FASTQ_TRIM_Q30_GOOD_PERCENT}%; review below. Interpret in the experiment’s context.`,
      outputFormat,
      engine: result.engine,
      outputBases: result.outputBases,
      inputReads: result.inputReads,
      keptReads: result.outputReads,
      discardedReads: result.inputReads - result.outputReads
    }
  });
}
