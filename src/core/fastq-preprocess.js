import { createBioWasmCli, requireBioWasmRuntime } from "./biowasm-runner.js";
import { createFastqRecordParser, FASTQ_SUMMARY_HARD_LIMITS } from "./fastq-summary.js";
import { streamTextFileChunks, streamTextLineSegments } from "./compressed-text-reader.js";
import { exportDelimitedTable } from "./table.js";
import { DISABLED_TOOL_LIMIT_IDS_OPTION, effectiveToolLimit } from "./tool-limit-policy.js";

export const FASTP_VERSION = "0.20.1";
export const FASTP_TAIL_WINDOW_SIZE = 4;
export const FASTQ_TRIM_Q30_GOOD_PERCENT = 80;
export const fastqPreprocessInterpretation = Object.freeze({
  sourceContract: "Unwrapped four-line A/C/G/T/N DNA FASTQ; Phred+33 ASCII 33–126 (Q0–93). Sequence case is normalized; names and qualities are preserved.",
  tailMethod: "Trim the 3′ end using fastp’s four-base mean-quality rule, then remove terminal N bases. This window rule can retain individual low-quality bases or remove nearby higher-quality bases. Reads of four bases or fewer are discarded when tail trimming is enabled.",
  filterRule: "After trimming, discard reads with more than the selected whole percentage of bases below the cutoff, more than the selected N count, or length below the selected minimum.",
  pairedRule: "Paired inputs require corresponding names/order and equal counts. Keep both mates only when both pass; no orphan reads are exported. Counts and rejection categories include both mates.",
  rateDefinitions: "Q30 is bases with Phred score at least 30 divided by all bases. GC is G+C divided by all bases, including N in the denominator. Empty retained rates are unavailable. Tables retain count-derived Q30 and native GC JSON precision; report percentages are rounded to two decimals.",
  preprocessingScope: "Adapter trimming, poly-G trimming, read merging and overlap correction are disabled."
});

export const fastqPreprocessSummaryColumns = [
  { id: "metric", label: "Metric", type: "string" },
  { id: "value", label: "Value", type: "string" },
  { id: "unit", label: "Unit", type: "string" },
  { id: "assessment", label: "Assessment", type: "string" }
];

const OUTPUT_FORMATS = new Set(["fastq", "interleaved-fastq", "read1-fastq", "read2-fastq", "table", "report"]);
const READ_LAYOUTS = new Set(["single", "paired"]);
let fastpCliPromise = null;
let fastpRunCounter = 0;
let fastpRunQueue = Promise.resolve();

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export const defaultFastqPreprocessOptions = Object.freeze({
  readLayout: "single", qualityCutoff: 20, maxLowQualityPercent: 40, minimumLength: 30,
  maximumNCount: 5, trimTailLowQuality: true, outputFormat: "fastq",
  maxReads: 100000, maxInputBases: 100000000, maxInputBytes: 200000000
});
export const fastqPreprocessOptionBounds = Object.freeze({
  qualityCutoff: [2, 40], maxLowQualityPercent: [0, 100], minimumLength: [1, 10000], maximumNCount: [0, 50],
  maxReads: [1, 10000000], maxInputBases: [100, 2000000000], maxInputBytes: [100, 4000000000]
});
function numericOption(options, key, limit = false) {
  const raw = options[key];
  if (raw === undefined || raw === null || raw === "") return defaultFastqPreprocessOptions[key];
  const value = Number(raw);
  if (limit && value === Infinity) return Infinity;
  if (!Number.isFinite(value) || !Number.isInteger(value)) throw new Error(`${key} must be a finite whole number.`);
  const [min, max] = fastqPreprocessOptionBounds[key];
  if (limit) return clamp(value, min, max);
  if (value < min || value > max) throw new Error(`${key} must be between ${min} and ${max}.`);
  return value;
}

export function normalizeFastqPreprocessOptions(options = {}) {
  const readLayout = READ_LAYOUTS.has(options.readLayout) ? options.readLayout : defaultFastqPreprocessOptions.readLayout;
  const defaultOutputFormat = readLayout === "paired" ? "interleaved-fastq" : defaultFastqPreprocessOptions.outputFormat;
  const rawOutputFormat = String(options.outputFormat ?? defaultOutputFormat);
  let outputFormat = OUTPUT_FORMATS.has(rawOutputFormat) ? rawOutputFormat : defaultOutputFormat;
  if (readLayout === "paired" && outputFormat === "fastq") {
    outputFormat = "interleaved-fastq";
  }
  if (readLayout === "single" && ["interleaved-fastq", "read1-fastq", "read2-fastq"].includes(outputFormat)) {
    outputFormat = "fastq";
  }
  const normalized = {
    readLayout,
    qualityCutoff: numericOption(options, "qualityCutoff"),
    maxLowQualityPercent: numericOption(options, "maxLowQualityPercent"),
    minimumLength: numericOption(options, "minimumLength"),
    maximumNCount: numericOption(options, "maximumNCount"),
    trimTailLowQuality: options.trimTailLowQuality !== false,
    outputFormat,
    maxReads: effectiveToolLimit(options, "maxReads", numericOption(options, "maxReads", true)),
    maxInputBases: effectiveToolLimit(options, "maxInputBases", numericOption(options, "maxInputBases", true)),
    maxInputBytes: effectiveToolLimit(options, "maxInputBytes", numericOption(options, "maxInputBytes", true)),
  };
  if (Array.isArray(options.requestedFastqPreprocessOutputs)) normalized.requestedFastqPreprocessOutputs = options.requestedFastqPreprocessOutputs;
  if (normalized.trimTailLowQuality && normalized.qualityCutoff > 30) throw new Error("Tail trimming in fastp 0.20.1 requires Quality cutoff at most Q30. Choose Q2–30 or turn off tail trimming to filter at Q31–40.");
  if (Array.isArray(options[DISABLED_TOOL_LIMIT_IDS_OPTION])) {
    normalized[DISABLED_TOOL_LIMIT_IDS_OPTION] = options[DISABLED_TOOL_LIMIT_IDS_OPTION];
  }
  return normalized;
}

export function requestedFastqPreprocessOutputs(options) {
  const wanted = new Set(options.requestedFastqPreprocessOutputs ?? []);
  wanted.add({ "fastq": "fastq", "interleaved-fastq": "interleavedFastq", "read1-fastq": "read1Fastq", "read2-fastq": "read2Fastq", table: "table", report: "report" }[options.outputFormat]);
  if (options.readLayout === "paired" && wanted.has("fastq")) wanted.add("interleavedFastq");
  if (options.outputFormat === "interleaved-fastq") wanted.add("fastq");
  return wanted;
}

function checkCancelled(context, counter = 0, interval = 1024) {
  if (counter % interval === 0) {
    context?.throwIfCancelled?.();
  }
}

export function parseFastqRecords(input, options = {}, context = {}) {
  const normalized = normalizeFastqPreprocessOptions(options);
  const lines = String(input ?? "").replace(/\r\n?/g, "\n").split("\n").filter((line) => line.length > 0);
  const records = [];
  const warnings = [];

  if (lines.length === 0) {
    throw new Error("FASTQ Quality Trimmer requires FASTQ records or a FASTQ file.");
  }
  if (lines.length % 4 !== 0) {
    warnings.push(`FASTQ input has ${lines.length.toLocaleString()} non-empty line(s), which is not divisible by 4.`);
  }

  for (let index = 0; index + 3 < lines.length; index += 4) {
    checkCancelled(context, records.length, 512);
    if (records.length >= normalized.maxReads) {
      warnings.push(`Only the first ${normalized.maxReads.toLocaleString()} FASTQ record(s) were processed.`);
      break;
    }
    const recordNumber = records.length + 1;
    const titleLine = lines[index];
    const sequence = lines[index + 1] ?? "";
    const separator = lines[index + 2] ?? "";
    const quality = lines[index + 3] ?? "";

    if (!titleLine.startsWith("@")) {
      warnings.push(`Record ${recordNumber} title line does not start with @.`);
    }
    if (!separator.startsWith("+")) {
      warnings.push(`Record ${recordNumber} separator line does not start with +.`);
    }
    if (sequence.length !== quality.length) {
      warnings.push(`Record ${recordNumber} sequence length (${sequence.length}) differs from quality length (${quality.length}); paired bases and qualities were clipped to the shorter length.`);
    }

    const usableLength = Math.min(sequence.length, quality.length);
    records.push({
      title: titleLine.replace(/^@/u, "") || `read_${recordNumber}`,
      sequence: sequence.slice(0, usableLength),
      quality: quality.slice(0, usableLength)
    });
  }

  return { records, warnings };
}

// Shared streamed validation for single sources and paired lockstep iteration.
async function* validatedFastqPreprocessRecords(source, context, label, limits) {
  const chunks = source?.file
    ? streamTextFileChunks(source.file, { signal: context.signal, maxDecodedBytes: limits.maxInputBytes ?? Infinity })
    : [String(source?.text ?? "")];
  const parser = createFastqRecordParser(label);
  let line = "", records = 0, bases = 0, basesAtYield = 0;
  for await (const segment of streamTextLineSegments(chunks, { signal: context.signal, maxSegmentCharacters: 65536 })) {
    context.throwIfCancelled?.();
    line += segment.text;
    if (line.length > FASTQ_SUMMARY_HARD_LIMITS.maxReadLength) throw new Error(`${label} line exceeds the fixed ${FASTQ_SUMMARY_HARD_LIMITS.maxReadLength.toLocaleString()} character limit.`);
    if (!segment.endOfLine) { await context.yieldIfNeeded?.(); continue; }
    const record = parser.push(line);
    line = "";
    if (!record) continue;
    if (!/^[ACGTN]+$/iu.test(record.sequence)) throw new Error(`${label} record ${records + 1}: fastp quality trimming supports A/C/G/T/N DNA reads. Other ambiguity letters and RNA U are unsupported.`);
    records += 1;
    bases += record.sequence.length;
    yield record;
    if (records % 500 === 0 || bases - basesAtYield >= 65536) {
      context.reportProgress?.({ phase: "validating-fastq", recordsProcessed: records });
      await context.yieldIfNeeded?.();
      context.throwIfCancelled?.();
      basesAtYield = bases;
    }
  }
  parser.finish();
}

function checkPreflightLimits(records, bases, limits) {
  if (records > (limits.maxReads ?? Infinity)) throw new Error("FASTQ input exceeds the current maximum reads limit (individual reads across both mates). Reduce input or change the Limits enforcement setting.");
  if (bases > (limits.maxInputBases ?? Infinity)) throw new Error("FASTQ input exceeds the current maximum input bases limit (across both mates). Reduce input or change the Limits enforcement setting.");
}

function createFastqSourceCollector(enabled) {
  const parts = [], pending = [];
  let characters = 0, normalizedBases = 0;
  const flush = () => { if (pending.length) parts.push(new Blob(pending)); pending.length = 0; characters = 0; };
  return {
    append(record) {
      if (!enabled) return;
      const sequence = record.sequence.toUpperCase();
      for (let index = 0; index < sequence.length; index += 1) if (record.sequence[index] !== sequence[index]) normalizedBases += 1;
      const text = `@${record.title}\n${sequence}\n+\n${record.quality}\n`;
      pending.push(text); characters += text.length;
      if (characters >= 65536) flush();
    },
    finish() { flush(); return { blob: new Blob(parts, { type: "text/plain" }), normalizedBases }; }
  };
}

export async function validateFastqPreprocessSource(source, context = {}, label = "FASTQ", limits = {}) {
  let records = 0, bases = 0;
  const collector = createFastqSourceCollector(limits.materialize);
  for await (const record of validatedFastqPreprocessRecords(source, context, label, limits)) {
    records += 1;
    bases += record.sequence.length;
    checkPreflightLimits(records, bases, limits);
    collector.append(record);
  }
  if (!records) throw new Error(`${label} requires nonempty FASTQ records.`);
  return { records, bases, ...(limits.materialize ? { source: collector.finish() } : {}) };
}

function mateIdentity(title) {
  const [name, field] = title.split(/\s+/u);
  const suffix = name.match(/\/([12])$/u)?.[1];
  const casava = field?.match(/^([12]):/u)?.[1];
  return { key: name.replace(/\/[12]$/u, ""), declarations: [suffix, casava].filter(Boolean) };
}

export async function validatePairedFastqPreprocessSources(read1, read2, limits = {}, context = {}) {
  const left = validatedFastqPreprocessRecords(read1, context, "R1 FASTQ", limits);
  const right = validatedFastqPreprocessRecords(read2, context, "R2 FASTQ", limits);
  const collector1 = createFastqSourceCollector(limits.materialize), collector2 = createFastqSourceCollector(limits.materialize);
  let records = 0, bases = 0;
  try {
    while (true) {
      const [a, b] = await Promise.all([left.next(), right.next()]);
      if (a.done && b.done) break;
      const pair = records / 2 + 1;
      if (a.done || b.done) throw new Error(`Paired FASTQ inputs have different numbers of records at pair ${pair}.`);
      const r1 = mateIdentity(a.value.title), r2 = mateIdentity(b.value.title);
      if (r1.key !== r2.key || r1.declarations.some(mate => mate !== "1") || r2.declarations.some(mate => mate !== "2")) throw new Error(`FASTQ pair ${pair} has mismatched mate names or order. Supply corresponding R1/R2 records in the same order.`);
      records += 2;
      bases += a.value.sequence.length + b.value.sequence.length;
      checkPreflightLimits(records, bases, limits);
      collector1.append(a.value); collector2.append(b.value);
    }
  } finally {
    await Promise.all([left.return(), right.return()]);
  }
  if (!records) throw new Error("Paired FASTQ requires nonempty FASTQ records in both sources.");
  return { records, bases, ...(limits.materialize ? { read1: collector1.finish(), read2: collector2.finish() } : {}) };
}

export async function getFastpCli() {
  if (!fastpCliPromise) {
    fastpCliPromise = createBioWasmCli({
      tool: "fastp",
      program: "fastp",
      version: FASTP_VERSION,
      assetPath: "../vendor/biowasm/fastp/0.20.1"
    }).catch((error) => {
      fastpCliPromise = null;
      throw error;
    });
  }
  return fastpCliPromise;
}

function nextFastpRunId() {
  fastpRunCounter += 1;
  return `sms3_fastp_${Date.now()}_${fastpRunCounter}`;
}

export function buildFastpArgs(options, inputPath, outputPath, jsonPath, htmlPath, input2Path = "", output2Path = "") {
  const normalized = normalizeFastqPreprocessOptions(options);
  const args = [
    "-i", inputPath,
    "-o", outputPath,
    ...(normalized.readLayout === "paired" ? ["-I", input2Path, "-O", output2Path] : []),
    "-j", jsonPath,
    "-h", htmlPath,
    "-q", String(normalized.qualityCutoff),
    "-u", String(normalized.maxLowQualityPercent),
    "-n", String(normalized.maximumNCount),
    "-l", String(normalized.minimumLength),
    "-A", "-G"
  ];
  if (normalized.trimTailLowQuality) {
    args.push("--cut_tail", "--cut_tail_window_size", String(FASTP_TAIL_WINDOW_SIZE), "--cut_tail_mean_quality", String(normalized.qualityCutoff));
  }
  return args;
}

function fastqRecordsFromText(text) {
  const lines = String(text ?? "").replace(/\r\n?/g, "\n").split("\n");
  if (lines.at(-1) === "") {
    lines.pop();
  }
  const records = [];
  for (let index = 0; index + 3 < lines.length; index += 4) {
    records.push(lines.slice(index, index + 4).join("\n"));
  }
  return records;
}

function interleaveFastqText(read1Text, read2Text) {
  const read1Records = fastqRecordsFromText(read1Text);
  const read2Records = fastqRecordsFromText(read2Text);
  if (read1Records.length !== read2Records.length) throw new Error("fastp returned unequal mate output counts.");
  const pairCount = read1Records.length;
  const interleaved = [];
  for (let index = 0; index < pairCount; index += 1) {
    interleaved.push(read1Records[index], read2Records[index]);
  }
  return interleaved.join("\n") + (interleaved.length > 0 ? "\n" : "");
}

function fastpError(stderr) {
  const message = String(stderr ?? "").trim();
  if (!message) return "";
  if (
    /^error\b|^error:/imu.test(message) ||
    /(?:failed|fail) to (?:open|load|read|write|create|parse|initialize)|could not|not found|no such file|invalid input|abort|segmentation/iu.test(message)
  ) {
    return `fastp reported an error: ${message}`;
  }
  return "";
}

export function validateFastpSummary(json, expected, paired = false) {
  const before = json?.summary?.before_filtering, after = json?.summary?.after_filtering;
  const fail = message => { throw new Error(`fastp did not produce a valid completed result: ${message}`); };
  if (!before || !after || !json.filtering_result) fail("missing summary/filtering report.");
  for (const [label, stats] of [["input", before], ["output", after]]) {
    for (const key of ["total_reads", "total_bases"]) if (!Number.isSafeInteger(stats[key]) || stats[key] < 0) fail(`invalid ${label} ${key}.`);
    if (!Number.isSafeInteger(stats.q30_bases) || stats.q30_bases < 0 || stats.q30_bases > stats.total_bases) fail(`invalid ${label} q30_bases.`);
    if (paired && stats.total_reads % 2) fail(`incomplete ${label} read pair.`);
    if (stats.total_bases > 0) for (const key of ["q30_rate", "gc_content"]) if (!Number.isFinite(stats[key]) || stats[key] < 0 || stats[key] > 1) fail(`invalid ${label} ${key}.`);
  }
  if (before.total_reads !== expected.records || before.total_bases !== expected.bases) fail("input counts disagree with validated FASTQ.");
  if (after.total_reads > before.total_reads || after.total_bases > before.total_bases) fail("output exceeds input counts.");
  if (json.filtering_result.passed_filter_reads !== after.total_reads) fail("retained-read counts disagree.");
  return json;
}

export async function validateFastpFastqOutput(value, expectedReads, context = {}, expectedBases = null) {
  if (typeof value !== "string") throw new Error("fastp did not produce the selected FASTQ file. Retry the run.");
  if (expectedReads === 0) {
    if (value !== "") throw new Error("fastp FASTQ output disagrees with zero retained reads.");
    return value;
  }
  const counts = await validateFastqPreprocessSource({ text: value }, context, "fastp output");
  if (counts.records !== expectedReads || expectedBases !== null && counts.bases !== expectedBases) throw new Error("fastp FASTQ output counts disagree with its completed report.");
  return value;
}

export function rowsFromFastpJson(json, options, engineLabel, command) {
  const before = json?.summary?.before_filtering ?? {};
  const after = json?.summary?.after_filtering ?? {};
  const filtering = json?.filtering_result ?? {};
  const inputReads = Number(before.total_reads ?? 0);
  const outputReads = Number(after.total_reads ?? filtering.passed_filter_reads ?? 0);
  const inputBases = Number(before.total_bases ?? 0);
  const outputBases = Number(after.total_bases ?? 0);
  const discardedReads = Math.max(0, inputReads - outputReads);
  const beforeQ30 = inputBases ? before.q30_bases / inputBases * 100 : NaN;
  const afterQ30 = outputBases ? after.q30_bases / outputBases * 100 : NaN;
  const beforeGc = Number(before.gc_content ?? 0) * 100;
  const afterGc = outputBases ? Number(after.gc_content) * 100 : NaN;
  const roundNumber = (value, digits = 3) => Number.isFinite(value) ? Number(value.toFixed(digits)) : "";

  const wanted = requestedFastqPreprocessOutputs(options);
  const summaryRows = wanted.has("table") ? [
    { metric: "engine", value: engineLabel, unit: "", assessment: "local" },
    { metric: "read_layout", value: options.readLayout === "paired" ? "paired-end" : "single-end", unit: "", assessment: "" },
    { metric: "input_reads", value: inputReads, unit: "reads", assessment: "" },
    { metric: "kept_reads", value: outputReads, unit: "reads", assessment: discardedReads === 0 ? "all kept" : "filtered" },
    { metric: "discarded_reads", value: discardedReads, unit: "reads", assessment: discardedReads === 0 ? "none" : "review" },
    { metric: "input_bases", value: inputBases, unit: "bases", assessment: "" },
    { metric: "output_bases", value: outputBases, unit: "bases", assessment: "" },
    { metric: "q30_before", value: (Number.isFinite(beforeQ30) ? beforeQ30 : ""), unit: "%", assessment: beforeQ30 >= FASTQ_TRIM_Q30_GOOD_PERCENT ? "good" : "review" },
    { metric: "q30_after", value: (Number.isFinite(afterQ30) ? afterQ30 : ""), unit: "%", assessment: !outputBases ? "unavailable" : afterQ30 >= FASTQ_TRIM_Q30_GOOD_PERCENT ? "good" : "review" },
    { metric: "gc_before", value: (Number.isFinite(beforeGc) ? beforeGc : ""), unit: "%", assessment: "" },
    { metric: "gc_after", value: (Number.isFinite(afterGc) ? afterGc : ""), unit: "%", assessment: !outputBases ? "unavailable" : "" },
    { metric: "too_short_reads", value: Number(filtering.too_short_reads ?? 0), unit: "reads", assessment: "" },
    { metric: "too_many_n_reads", value: Number(filtering.too_many_N_reads ?? filtering.too_many_n_reads ?? 0), unit: "reads", assessment: "" },
    { metric: "low_quality_reads", value: Number(filtering.low_quality_reads ?? 0), unit: "reads", assessment: "" },
    { metric: "quality_cutoff", value: options.qualityCutoff, unit: "Phred", assessment: "" },
    { metric: "maximum_low_quality_percent", value: options.maxLowQualityPercent, unit: "%", assessment: "" },
    { metric: "minimum_length", value: options.minimumLength, unit: "bases", assessment: "" },
    { metric: "maximum_n_count", value: options.maximumNCount, unit: "bases", assessment: "" }
  ] : [];

  const report = wanted.has("report") ? [
    options.readLayout === "paired" ? "FASTQ paired-end quality trimming report" : "FASTQ quality trimming report",
    "",
    `Engine: ${engineLabel}`,
    `Command: ${command}`,
    `Input reads: ${inputReads.toLocaleString()}`,
    `Kept reads: ${outputReads.toLocaleString()}`,
    `Discarded reads: ${discardedReads.toLocaleString()}`,
    `Input bases: ${inputBases.toLocaleString()}`,
    `Output bases: ${outputBases.toLocaleString()}`,
    `Q30 before: ${roundNumber(beforeQ30, 2)}%`,
    `Q30 after: ${outputBases ? roundNumber(afterQ30, 2) + "%" : "unavailable (no retained bases)"}`,
    `GC before: ${roundNumber(beforeGc, 2)}%`,
    `GC after: ${outputBases ? roundNumber(afterGc, 2) + "%" : "unavailable (no retained bases)"}`,
    "",
    "Settings",
    `Quality cutoff: Q${options.qualityCutoff}`,
    `Maximum low-quality bases: ${options.maxLowQualityPercent}%`,
    `Minimum retained length: ${options.minimumLength} bases`,
    `Maximum N bases per read: ${options.maximumNCount}`,
    `Trim low-quality tail: ${options.trimTailLowQuality ? "yes" : "no"}`,
    "",
    "Filter counts",
    `Too short: ${Number(filtering.too_short_reads ?? 0).toLocaleString()}`,
    `Too many N bases: ${Number(filtering.too_many_N_reads ?? filtering.too_many_n_reads ?? 0).toLocaleString()}`,
    `Low quality: ${Number(filtering.low_quality_reads ?? 0).toLocaleString()}`,
    "", "Interpretation",
    fastqPreprocessInterpretation.sourceContract,
    ...(options.trimTailLowQuality ? [fastqPreprocessInterpretation.tailMethod] : []),
    fastqPreprocessInterpretation.filterRule,
    ...(options.readLayout === "paired" ? [fastqPreprocessInterpretation.pairedRule] : []),
    fastqPreprocessInterpretation.rateDefinitions,
    fastqPreprocessInterpretation.preprocessingScope,
    `Q30 table flags are heuristic: good at ≥${FASTQ_TRIM_Q30_GOOD_PERCENT}%; review below this threshold. Interpret in the experiment’s context.`
  ].join("\n") : "";

  return { summaryRows, report, inputBases, outputBases, inputReads, outputReads };
}

async function cleanupFastpFiles(cli, paths) {
  for (const path of paths) if (await cli.ls(path)) await cli.fs.unlink(path);
  // Aioli keeps every mounted Blob in files. Clear it before rebuilding WORKERFS.
  cli.files = [];
  await cli.mount([]);
}

async function runFastp(source, options, context = {}) {
  const paired = options.readLayout === "paired";
  const sourceFile = paired ? source?.read1File : source?.file;
  const sourceFile2 = paired ? source?.read2File : null;
  const sourceText = paired ? String(source?.read1Text ?? "") : String(source?.text ?? "");
  const sourceText2 = paired ? String(source?.read2Text ?? "") : "";
  const hasSource1 = Boolean(sourceFile || sourceText.trim());
  const hasSource2 = Boolean(sourceFile2 || sourceText2.trim());
  if (sourceFile && Number(sourceFile.size ?? 0) > options.maxInputBytes) {
    throw new Error(`FASTQ file is larger than the current ${options.maxInputBytes.toLocaleString()} byte browser-local processing limit.`);
  }
  if (sourceFile2 && Number(sourceFile2.size ?? 0) > options.maxInputBytes) {
    throw new Error(`FASTQ Read 2 file is larger than the current ${options.maxInputBytes.toLocaleString()} byte browser-local processing limit.`);
  }
  if (paired && (!hasSource1 || !hasSource2)) {
    throw new Error("FASTQ Quality Trimmer paired-end mode requires both Read 1 and Read 2 FASTQ inputs.");
  }
  if (!sourceFile && new Blob([sourceText]).size > options.maxInputBytes) {
    throw new Error(`FASTQ text is larger than the current ${options.maxInputBytes.toLocaleString()} byte browser-local processing limit.`);
  }
  if (paired && !sourceFile2 && new Blob([sourceText2]).size > options.maxInputBytes) {
    throw new Error(`FASTQ Read 2 text is larger than the current ${options.maxInputBytes.toLocaleString()} byte browser-local processing limit.`);
  }
  requireBioWasmRuntime("FASTQ Quality Trimmer");
  const limits = { ...options, materialize: true };
  const preflight = paired
    ? await validatePairedFastqPreprocessSources({ file: sourceFile, text: sourceText }, { file: sourceFile2, text: sourceText2 }, limits, context)
    : await validateFastqPreprocessSource({ file: sourceFile, text: sourceText }, context, "FASTQ", limits);
  const cli = await getFastpCli();
  const runId = nextFastpRunId();
  const inputName = `${runId}_R1.fastq`, inputName2 = `${runId}_R2.fastq`;
  const outputPath = `/shared/data/${runId}_trimmed.fastq`;
  const output2Path = `/shared/data/${runId}_trimmed_R2.fastq`;
  const jsonPath = `/shared/data/${runId}_fastp.json`;
  const htmlPath = `/shared/data/${runId}_fastp.html`;
  const sourceData = paired ? preflight.read1.blob : preflight.source.blob;
  const normalizedBases = paired ? preflight.read1.normalizedBases + preflight.read2.normalizedBases : preflight.source.normalizedBases;

  context.reportProgress?.({ phase: "mounting-fastq", progress: 0.08 });
  const mounts = [{ name: inputName, data: sourceData }];
  if (paired) {
    mounts.push({ name: inputName2, data: preflight.read2.blob });
  }
  const paths = [outputPath, output2Path, jsonPath, htmlPath, `/shared/data/${inputName}`, `/shared/data/${inputName2}`];
  try {
    const mountedPaths = await cli.mount(mounts);
    const inputPath = mountedPaths[0];
    const input2Path = mountedPaths[1] ?? "";
    context.throwIfCancelled?.();

    const args = buildFastpArgs(options, inputPath, outputPath, jsonPath, htmlPath, input2Path, output2Path);
    const command = `fastp ${args.map((arg) => arg.startsWith("/shared/") ? arg.replace(/^\/shared\/data\//u, "") : arg).join(" ")}`.replace(/\s+/gu, " ").trim();
    context.reportProgress?.({ phase: "running-fastp", progress: 0.42 });
    const result = await cli.exec("fastp", args);
    context.throwIfCancelled?.();
    const error = fastpError(result?.stderr);
    if (error) {
      throw new Error(error);
    }

    const jsonText = await cli.cat(jsonPath);
    if (typeof jsonText !== "string") throw new Error("fastp did not produce its JSON report. Retry the run.");
    let json;
    try { json = JSON.parse(jsonText); } catch { throw new Error("fastp produced an unreadable JSON report. Retry the run."); }
    validateFastpSummary(json, preflight, paired);
    const engineLabel = `fastp ${FASTP_VERSION}`;
    const summarized = rowsFromFastpJson(json, options, engineLabel, command);
    let fastq = "";
    let read1Fastq = "";
    let read2Fastq = "";
    let interleavedFastq = "";
    const wanted = requestedFastqPreprocessOutputs(options);
    if (!paired && wanted.has("fastq")) {
      context.reportProgress?.({ phase: "reading-trimmed-fastq", progress: 0.82 });
      fastq = await validateFastpFastqOutput(await cli.cat(outputPath), summarized.outputReads, context, summarized.outputBases);
    }
    if (paired && (wanted.has("read1Fastq") || wanted.has("interleavedFastq"))) read1Fastq = await validateFastpFastqOutput(await cli.cat(outputPath), summarized.outputReads / 2, context);
    if (paired && (wanted.has("read2Fastq") || wanted.has("interleavedFastq"))) read2Fastq = await validateFastpFastqOutput(await cli.cat(output2Path), summarized.outputReads / 2, context);
    if (paired && wanted.has("interleavedFastq")) interleavedFastq = interleaveFastqText(read1Fastq, read2Fastq);
    return {
      ...summarized,
      fastq,
      read1Fastq,
      read2Fastq,
      interleavedFastq,
      engine: "fastp",
      engineLabel,
      command,
      options,
      warnings: [],
      notes: normalizedBases ? [`Normalized ${normalizedBases.toLocaleString()} lowercase sequence letter(s) to uppercase for case-independent filtering.`] : [],
      recordsProcessed: summarized.inputReads
    };
  } finally {
    await cleanupFastpFiles(cli, paths);
  }
}

export async function preprocessFastq(source, rawOptions = {}, context = {}) {
  const options = normalizeFastqPreprocessOptions(rawOptions);
  const normalizedSource = typeof source === "string" ? { text: source } : source;
  const previous = fastpRunQueue;
  let release;
  fastpRunQueue = new Promise(resolve => { release = resolve; });
  await previous;
  try { context.throwIfCancelled?.(); return await runFastp(normalizedSource, options, context); }
  finally { release(); }
}

export function makeFastqPreprocessTable(summaryRows) {
  return exportDelimitedTable(fastqPreprocessSummaryColumns.map(column => ({ ...column, label: column.id })), summaryRows);
}
