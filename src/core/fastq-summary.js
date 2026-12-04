import {
  makeCategoricalBarPlotSpec,
  makeLinePlotSpec
} from "./plot-renderer.js";
import { streamTextLineSegments } from "./compressed-text-reader.js";
import { exportDelimitedTable } from "./table.js";
import { DISABLED_TOOL_LIMIT_IDS_OPTION, effectiveToolLimit } from "./tool-limit-policy.js";

export const fastqSummaryColumns = [
  { id: "metric", label: "Metric", type: "string" },
  { id: "value", label: "Value", type: "string" },
  { id: "unit", label: "Unit", type: "string" },
  { id: "assessment", label: "Assessment", type: "string" }
];

export const fastqPerBaseQualityColumns = [
  { id: "position", label: "Position", type: "number" },
  { id: "read_count", label: "Read count", type: "number" },
  { id: "mean_quality", label: "Mean quality", type: "number" },
  { id: "q25_quality", label: "Q25 quality", type: "number" },
  { id: "median_quality", label: "Median quality", type: "number" },
  { id: "q75_quality", label: "Q75 quality", type: "number" },
  { id: "a_percent", label: "A %", type: "number" },
  { id: "c_percent", label: "C %", type: "number" },
  { id: "g_percent", label: "G %", type: "number" },
  { id: "t_u_percent", label: "T/U %", type: "number" },
  { id: "n_percent", label: "N %", type: "number" },
  { id: "other_percent", label: "Other %", type: "number" }
];

export const fastqDistributionColumns = [
  { id: "bin", label: "Bin", type: "string" },
  { id: "count", label: "Count", type: "number" },
  { id: "percent", label: "Percent", type: "number" }
];

export const defaultFastqSummaryLimits = Object.freeze({
  maxReads: 100000,
  maxInputCharacters: 50000000,
  maxPerBasePositions: 1000,
  maxDuplicateSequences: 50000
});

export const defaultFastqSummaryOptions = Object.freeze({ ...defaultFastqSummaryLimits, readLayout: "single", outputFormat: "report" });
export const fastqSummaryOptionBounds = Object.freeze({ maxReads: [1, 10000000], maxInputCharacters: [100, 2000000000], maxPerBasePositions: [1, 100000], maxDuplicateSequences: [0, 1000000] });
export const fastqSummaryOutputFormats = new Set(["report", "tsv", "per-base-quality-tsv", "length-distribution-tsv", "gc-distribution-tsv", "read-quality-distribution-tsv", "n-distribution-tsv", "quality-svg", "read-quality-svg", "base-composition-svg", "length-svg", "gc-svg", "n-distribution-svg"]);

export const FASTQ_SUMMARY_HARD_LIMITS = Object.freeze({
  maxSourceCharacters: 100_000_000,
  maxDecodedBytes: 100_000_000,
  maxReadLength: 1_000_000,
  maxTitleCharacters: 65_536,
  maxReads: 1_000_000,
  maxBases: 50_000_000,
  maxHistogramCells: 1_000_000,
  maxTrackedSequenceCharacters: 20_000_000,
  maxPlotRows: 5_000,
  maxOutputCharacters: 10_000_000
});

async function* fastqLines(chunks, context = {}) {
  let parts = [], length = 0, sourceCharacters = 0;
  async function* boundedChunks() {
    for await (const chunk of chunks) {
      context.throwIfCancelled?.();
      const text = String(chunk ?? "");
      sourceCharacters += text.length;
      if (sourceCharacters > FASTQ_SUMMARY_HARD_LIMITS.maxSourceCharacters) throw new Error(`FASTQ source exceeds the fixed ${FASTQ_SUMMARY_HARD_LIMITS.maxSourceCharacters.toLocaleString()} character limit per source.`);
      // Bound segmentation work even for a caller providing one large chunk.
      for (let offset = 0; offset < text.length; offset += 65_536) yield text.slice(offset, offset + 65_536);
    }
  }
  for await (const segment of streamTextLineSegments(boundedChunks(), { signal: context.signal, maxSegmentCharacters: 65_536 })) {
    length += segment.text.length;
    if (length > FASTQ_SUMMARY_HARD_LIMITS.maxReadLength) throw new Error(`FASTQ line exceeds the fixed ${FASTQ_SUMMARY_HARD_LIMITS.maxReadLength.toLocaleString()} character limit. Use shorter reads.`);
    parts.push(segment.text);
    if (segment.endOfLine) {
      yield parts.join("");
      parts = []; length = 0;
    }
  }
}

function clampInteger(value, fallback, min, max) {
  const parsed = value === null || value === undefined || String(value).trim() === "" ? NaN : Number(value);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, Math.floor(parsed)));
}

function looksLikeWorkerContext(value) {
  return Boolean(
    value &&
    typeof value === "object" &&
    (
      typeof value.reportProgress === "function" ||
      typeof value.throwIfCancelled === "function" ||
      typeof value.yieldIfNeeded === "function" ||
      value.signal
    )
  );
}

export function normalizeFastqSummaryOptions(options = {}) {
  const normalized = {
    readLayout: options.readLayout === "paired" ? "paired" : defaultFastqSummaryOptions.readLayout,
    outputFormat: fastqSummaryOutputFormats.has(options.outputFormat) ? options.outputFormat : defaultFastqSummaryOptions.outputFormat
  };
  for (const [id, bounds] of Object.entries(fastqSummaryOptionBounds)) {
    const value = clampInteger(options[id], defaultFastqSummaryOptions[id], ...bounds);
    normalized[id] = id === "maxPerBasePositions" ? value : effectiveToolLimit(options, id, value);
  }
  if (Array.isArray(options[DISABLED_TOOL_LIMIT_IDS_OPTION])) {
    normalized[DISABLED_TOOL_LIMIT_IDS_OPTION] = options[DISABLED_TOOL_LIMIT_IDS_OPTION];
  }
  return normalized;
}

function checkCancelled(context, counter = 0, interval = 1024) {
  if (counter % interval === 0) {
    context?.throwIfCancelled?.();
  }
}

// Both text and streamed sources use the same four-line record validator.
export function createFastqRecordParser(sourceLabel = "FASTQ") {
  let pending = [];
  let lineNumber = 0;
  let recordNumber = 0;
  const fail = (message) => { throw new Error(`${sourceLabel} record ${recordNumber + 1}, line ${lineNumber}: ${message}`); };
  return {
    push(line) {
      lineNumber += 1;
      if (line.length > FASTQ_SUMMARY_HARD_LIMITS.maxReadLength) fail(`line exceeds the fixed ${FASTQ_SUMMARY_HARD_LIMITS.maxReadLength.toLocaleString()} character limit.`);
      if ((pending.length === 0 || pending.length === 2) && line.length > FASTQ_SUMMARY_HARD_LIMITS.maxTitleCharacters) fail(`title/separator exceeds the fixed ${FASTQ_SUMMARY_HARD_LIMITS.maxTitleCharacters.toLocaleString()} character limit.`);
      if (pending.length === 0 && line === "") return null;
      pending.push(line);
      if (pending.length === 1 && !line.startsWith("@")) fail("title must start with @. Expected unwrapped four-line FASTQ.");
      if (pending.length < 4) return null;
      const [title, sequence, plus, quality] = pending;
      if (!title.slice(1).trim()) fail("read title is empty.");
      if (!sequence.length) fail("sequence is empty; provide nonempty reads.");
      if (!/^[ACGTURYSWKMBDHVNX]+$/iu.test(sequence)) fail("sequence contains unsupported symbols; use IUPAC nucleotide letters (or X).");
      if (!plus.startsWith("+")) fail("separator must start with +. Expected unwrapped four-line FASTQ.");
      if (plus.length > 1 && plus.slice(1) !== title.slice(1)) fail("separator title differs from the read title.");
      if (sequence.length !== quality.length) fail(`sequence length (${sequence.length}) differs from quality length (${quality.length}).`);
      for (let index = 0; index < quality.length; index += 1) {
        const ascii = quality.charCodeAt(index);
        if (ascii < 33 || ascii > 126) fail(`quality at position ${index + 1} is outside Phred+33 ASCII 33–126.`);
      }
      pending = [];
      recordNumber += 1;
      return { title: title.slice(1), sequence, quality };
    },
    finish() {
      if (pending.length) fail(`incomplete record (${pending.length} of 4 lines). Expected unwrapped four-line FASTQ.`);
    }
  };
}

function parseFastq(input, options = {}, context = {}) {
  const normalized = normalizeFastqSummaryOptions(options);
  const text = String(input ?? "");
  if (text.length > FASTQ_SUMMARY_HARD_LIMITS.maxSourceCharacters) throw new Error(`FASTQ source exceeds the fixed ${FASTQ_SUMMARY_HARD_LIMITS.maxSourceCharacters.toLocaleString()} character limit per source.`);
  if (text.length > normalized.maxInputCharacters) {
    throw new Error(`FASTQ text is larger than the current ${normalized.maxInputCharacters.toLocaleString()} character browser-local summary limit. Use the FASTQ file input or lower the input size.`);
  }
  const parser = createFastqRecordParser();
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  if (lines.at(-1) === "") lines.pop();
  const records = [];
  const warnings = [];
  for (const line of lines) {
    checkCancelled(context, records.length, 1024);
    if (records.length >= normalized.maxReads && line !== "") {
      warnings.push(`Only the first ${normalized.maxReads.toLocaleString()} FASTQ record(s) were summarized.`);
      return { records, warnings };
    }
    const record = parser.push(line);
    if (record) records.push(record);
  }
  parser.finish();
  return { records, warnings };
}

function finiteNumber(value) {
  return Number.isFinite(value) ? value : "";
}

function quantile(sortedValues, probability) {
  if (sortedValues.length === 0) {
    return "";
  }
  if (sortedValues.length === 1) {
    return sortedValues[0];
  }
  const position = (sortedValues.length - 1) * probability;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  if (lower === upper) {
    return sortedValues[lower];
  }
  const weight = position - lower;
  return sortedValues[lower] * (1 - weight) + sortedValues[upper] * weight;
}

function median(values) {
  return quantile([...values].sort((left, right) => left - right), 0.5);
}

function baseCompositionForCounts(counts) {
  const total = counts.A + counts.C + counts.G + counts.TU + counts.N + counts.other;
  const percent = (value) => total > 0 ? finiteNumber((value / total) * 100) : 0;
  return {
    a_percent: percent(counts.A),
    c_percent: percent(counts.C),
    g_percent: percent(counts.G),
    t_u_percent: percent(counts.TU),
    n_percent: percent(counts.N),
    other_percent: percent(counts.other)
  };
}

function createPositionStats() {
  return {
    count: 0,
    qualitySum: 0,
    qualityCounts: new Map(),
    baseCounts: { A: 0, C: 0, G: 0, TU: 0, N: 0, other: 0 }
  };
}

function addBaseToPositionStats(stats, base) {
  const upper = base.toUpperCase();
  if (upper === "A") {
    stats.baseCounts.A += 1;
  } else if (upper === "C") {
    stats.baseCounts.C += 1;
  } else if (upper === "G") {
    stats.baseCounts.G += 1;
  } else if (upper === "T" || upper === "U") {
    stats.baseCounts.TU += 1;
  } else if (upper === "N") {
    stats.baseCounts.N += 1;
  } else {
    stats.baseCounts.other += 1;
  }
}

function valueAtQualityRank(qualityCounts, rank) {
  let seen = 0;
  const target = Math.max(0, rank);
  for (const [quality, count] of [...qualityCounts.entries()].sort((left, right) => left[0] - right[0])) {
    seen += count;
    if (target < seen) {
      return quality;
    }
  }
  return "";
}

function quantileFromQualityCounts(qualityCounts, total, probability) {
  if (total <= 0) {
    return "";
  }
  if (total === 1) {
    return valueAtQualityRank(qualityCounts, 0);
  }
  const position = (total - 1) * probability;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  const lowerValue = valueAtQualityRank(qualityCounts, lower);
  if (lower === upper) {
    return lowerValue;
  }
  const upperValue = valueAtQualityRank(qualityCounts, upper);
  const weight = position - lower;
  return lowerValue * (1 - weight) + upperValue * weight;
}

function makePerBaseQualityRowsFromPositionStats(positionStats) {
  return positionStats.map((stats, index) => ({
    position: index + 1,
    read_count: stats.count,
    mean_quality: stats.count > 0 ? finiteNumber(stats.qualitySum / stats.count) : 0,
    q25_quality: finiteNumber(quantileFromQualityCounts(stats.qualityCounts, stats.count, 0.25)),
    median_quality: finiteNumber(quantileFromQualityCounts(stats.qualityCounts, stats.count, 0.5)),
    q75_quality: finiteNumber(quantileFromQualityCounts(stats.qualityCounts, stats.count, 0.75)),
    ...baseCompositionForCounts(stats.baseCounts)
  }));
}

function makeLengthDistribution(lengths) {
  const counts = new Map();
  for (const length of lengths) {
    counts.set(String(length), (counts.get(String(length)) ?? 0) + 1);
  }
  const total = Math.max(1, lengths.length);
  return [...counts.entries()]
    .sort((left, right) => Number(left[0]) - Number(right[0]))
    .map(([bin, count]) => ({ bin, count, percent: finiteNumber((count / total) * 100) }));
}

function makeBinnedDistribution(values, { min = 0, max = 100, step = 10 } = {}) {
  if (!values.length) return [];
  const bins = [];
  for (let start = min; start < max; start += step) {
    const end = Math.min(max, start + step);
    bins.push({ start, end, label: end === max ? `${start}–${end}` : `${start}–<${end}`, count: 0 });
  }
  for (const value of values) {
    const bounded = Math.max(min, Math.min(max, value));
    const index = Math.min(bins.length - 1, Math.floor((bounded - min) / step));
    bins[index].count += 1;
  }
  const total = Math.max(1, values.length);
  return bins.map((bin) => ({
    bin: bin.label,
    count: bin.count,
    percent: finiteNumber((bin.count / total) * 100)
  }));
}

export const FASTQ_ASSESSMENT_THRESHOLDS = Object.freeze({
  meanQuality: { goodMin: 30, reviewMin: 20 },
  q30Percent: { goodMin: 80, reviewMin: 50 },
  duplicatePercent: { lowMax: 10, reviewMax: 30 },
  readsWithNPercent: { lowMax: 5, reviewMax: 20 }
});

export function fastqAssessmentDescription() {
  const t = FASTQ_ASSESSMENT_THRESHOLDS;
  return `Heuristic flags: mean Q good at ≥${t.meanQuality.goodMin}, review at ≥${t.meanQuality.reviewMin}; Q30% good at ≥${t.q30Percent.goodMin}, review at ≥${t.q30Percent.reviewMin}; duplicate% low at ≤${t.duplicatePercent.lowMax}, review at ≤${t.duplicatePercent.reviewMax}; reads-with-N% low at ≤${t.readsWithNPercent.lowMax}, review at ≤${t.readsWithNPercent.reviewMax}. Remaining values are low quality or high duplicate/N fractions. Interpret against the experiment and library design.`;
}

export const fastqSummaryInterpretation = Object.freeze({
  qualitySummary: "Phred+33; arithmetic base-weighted mean of Phred scores. Q20/Q30 count bases with scores at least 20/30.",
  gcDefinition: "Overall GC uses G+C / all sequence positions. Per-read GC uses G+C / A+C+G+T+U; reads without canonical bases have unavailable read GC and are omitted from that distribution/median.",
  ambiguityDefinition: "N statistics count N only. Other IUPAC ambiguity letters and X appear under Other in per-base composition.",
  quartileMethod: "Per-position quality quantiles use linear interpolation at rank (n−1)p among reads covering that position.",
  duplicateDefinition: "Exact nucleotide-letter sequence matches ignoring case, with U and T distinct. Duplicates count observations beyond the first; repeated-sequence counts require at least two observations and do not test enrichment. Paired reads are pooled individually."
});

function assessmentForMetric(metric, value) {
  if (metric === "mean_phred_quality") {
    return value >= FASTQ_ASSESSMENT_THRESHOLDS.meanQuality.goodMin ? "good" : value >= FASTQ_ASSESSMENT_THRESHOLDS.meanQuality.reviewMin ? "review" : "low";
  }
  if (metric === "q30_bases_percent") {
    return value >= FASTQ_ASSESSMENT_THRESHOLDS.q30Percent.goodMin ? "good" : value >= FASTQ_ASSESSMENT_THRESHOLDS.q30Percent.reviewMin ? "review" : "low";
  }
  if (metric === "duplicate_reads_percent") {
    return value <= FASTQ_ASSESSMENT_THRESHOLDS.duplicatePercent.lowMax ? "low" : value <= FASTQ_ASSESSMENT_THRESHOLDS.duplicatePercent.reviewMax ? "review" : "high";
  }
  if (metric === "reads_with_n_percent") {
    return value <= FASTQ_ASSESSMENT_THRESHOLDS.readsWithNPercent.lowMax ? "low" : value <= FASTQ_ASSESSMENT_THRESHOLDS.readsWithNPercent.reviewMax ? "review" : "high";
  }
  return "";
}

function makeSummaryRows({
  readCount,
  totalBases,
  lengths,
  gc,
  n,
  qualitySum,
  qualityCount,
  q20Bases,
  q30Bases,
  readMeanQualities,
  readGcPercents,
  readNPercentages,
  readsWithN,
  duplicateReads,
  overrepresentedSequences,
  minAscii,
  maxAscii,
  duplicateTrackingStatus
}) {
  const rows = [];
  const add = (metric, value, unit = "", assessment = value === "" ? "" : assessmentForMetric(metric, Number(value))) => {
    rows.push({ metric, value, unit, assessment });
  };
  add("read_count", readCount, "reads");
  add("total_bases", totalBases, "bases");
  add("min_read_length", lengths[0] ?? "", "bases");
  add("mean_read_length", readCount > 0 ? finiteNumber(totalBases / readCount) : "", "bases");
  add("median_read_length", finiteNumber(quantile(lengths, 0.5)), "bases");
  add("max_read_length", lengths[lengths.length - 1] ?? "", "bases");
  add("gc_percent", totalBases > 0 ? finiteNumber((gc / totalBases) * 100) : "", "%");
  add("median_read_gc_percent", finiteNumber(median(readGcPercents)), "%");
  add("reads_with_defined_gc", readGcPercents.length, "reads");
  add("n_count", n, "bases");
  add("reads_with_n_percent", readCount > 0 ? finiteNumber((readsWithN / readCount) * 100) : "", "%");
  add("median_read_n_percent", finiteNumber(median(readNPercentages)), "%");
  add("mean_phred_quality", qualityCount > 0 ? finiteNumber(qualitySum / qualityCount) : "", "Phred+33");
  add("median_read_mean_quality", finiteNumber(median(readMeanQualities)), "Phred+33");
  add("q20_bases_percent", qualityCount > 0 ? finiteNumber((q20Bases / qualityCount) * 100) : "", "%");
  add("q30_bases_percent", qualityCount > 0 ? finiteNumber((q30Bases / qualityCount) * 100) : "", "%");
  const duplicateAssessment = duplicateTrackingStatus === "partial" ? "lower bound; tracking incomplete" : duplicateTrackingStatus === "disabled" ? "not tracked" : "";
  add("duplicate_reads", duplicateTrackingStatus === "disabled" ? "" : duplicateReads, "reads", duplicateAssessment);
  const duplicatePercent = readCount > 0 ? finiteNumber((duplicateReads / readCount) * 100) : "";
  add("duplicate_reads_percent", duplicateTrackingStatus === "disabled" ? "" : duplicatePercent, "%", duplicateAssessment || (duplicatePercent === "" ? "" : assessmentForMetric("duplicate_reads_percent", duplicatePercent)));
  add("overrepresented_sequence_count", duplicateTrackingStatus === "disabled" ? "" : overrepresentedSequences.length, "sequences", duplicateAssessment || "sequences observed more than once");
  add("duplicate_tracking_status", duplicateTrackingStatus);
  add("quality_encoding_assumption", "Phred+33", "", "assumed from standard Sanger/Illumina 1.8+ FASTQ");
  add("quality_ascii_range", qualityCount > 0 ? `${minAscii}-${maxAscii}` : "", "ASCII");
  return rows;
}

function makeReport(result) {
  if (result.recordCount === 0) return "FASTQ summary / analysis\n\nReads: 0\nTotal bases: 0\nNo reads were supplied or retained. Length, quality and composition statistics are unavailable.";
  const byMetric = Object.fromEntries(result.rows.map((row) => [row.metric, row]));
  const lines = [
    "FASTQ summary / analysis",
    "",
    `Reads: ${byMetric.read_count.value}`,
    `Total bases: ${byMetric.total_bases.value}`,
    `Read length: ${byMetric.min_read_length.value}-${byMetric.max_read_length.value} bases; mean ${byMetric.mean_read_length.value}`,
    `GC: ${byMetric.gc_percent.value}%`,
    `Mean Phred quality: ${byMetric.mean_phred_quality.value} (${byMetric.mean_phred_quality.assessment})`,
    `Q30 bases: ${byMetric.q30_bases_percent.value}% (${byMetric.q30_bases_percent.assessment})`,
    `Reads containing N: ${byMetric.reads_with_n_percent.value}%`,
    `Duplicate reads: ${byMetric.duplicate_tracking_status.value === "disabled" ? "not tracked" : `${byMetric.duplicate_tracking_status.value === "partial" ? "at least " : ""}${byMetric.duplicate_reads_percent.value}%${byMetric.duplicate_tracking_status.value === "partial" ? " (tracking incomplete)" : ""}`}`,
    "",
    "Assessment notes:",
    ...Object.values(fastqSummaryInterpretation).map((note) => `- ${note}`),
    `- ${fastqAssessmentDescription()}`
  ];
  if (result.overrepresentedSequences.length > 0) {
    lines.push("");
    lines.push("Most frequent sequences:");
    for (const item of result.overrepresentedSequences.slice(0, 5)) {
      lines.push(`- ${item.count} reads (${item.percent}%): ${item.sequence.slice(0, 60)}${item.sequence.length > 60 ? "..." : ""}`);
    }
  }
  if (result.warnings.length) lines.push("", "Scope and limits:", ...result.warnings.map((warning) => `- ${warning}`));
  return lines.join("\n");
}

function createFastqAccumulator(options = {}) {
  const normalized = normalizeFastqSummaryOptions(options);
  return {
    options: normalized,
    requestedOutputs: new Set(options.requestedFastqOutputs ?? []),
    readCount: 0,
    lengths: [],
    totalBases: 0,
    gc: 0,
    n: 0,
    qualitySum: 0,
    qualityCount: 0,
    q20Bases: 0,
    q30Bases: 0,
    minAscii: Number.POSITIVE_INFINITY,
    maxAscii: Number.NEGATIVE_INFINITY,
    readsWithN: 0,
    readMeanQualities: [],
    readGcPercents: [],
    readNPercentages: [],
    sequenceCounts: new Map(),
    positionStats: [],
    perBaseLimitExceeded: false,
    duplicateTrackingLimitExceeded: false,
    trackedSequenceCharacters: 0,
    histogramCells: 0
  };
}

function addFastqRecordToAccumulator(accumulator, record, context = {}) {
  checkCancelled(context, accumulator.readCount, 512);
  if (accumulator.readCount >= FASTQ_SUMMARY_HARD_LIMITS.maxReads) throw new Error(`FASTQ QC exceeds the fixed ${FASTQ_SUMMARY_HARD_LIMITS.maxReads.toLocaleString()} processed-read limit.`);
  if (accumulator.totalBases + record.sequence.length > FASTQ_SUMMARY_HARD_LIMITS.maxBases) throw new Error(`FASTQ QC exceeds the fixed ${FASTQ_SUMMARY_HARD_LIMITS.maxBases.toLocaleString()} processed-base limit.`);
  accumulator.readCount += 1;
  accumulator.lengths.push(record.sequence.length);
  accumulator.totalBases += record.sequence.length;

  let readGc = 0;
  let readAcgtu = 0;
  let readN = 0;
  let readQualitySum = 0;
  let readQualityCount = 0;
  let hasN = false;
  for (const base of record.sequence.toUpperCase()) {
    if (base === "G" || base === "C") {
      accumulator.gc += 1;
      readGc += 1;
    }
    if (/[ACGTU]/.test(base)) {
      readAcgtu += 1;
    }
    if (base === "N") {
      accumulator.n += 1;
      readN += 1;
      hasN = true;
    }
  }
  if (hasN) {
    accumulator.readsWithN += 1;
  }
  if (readAcgtu > 0) accumulator.readGcPercents.push((readGc / readAcgtu) * 100);
  accumulator.readNPercentages.push(record.sequence.length > 0 ? (readN / record.sequence.length) * 100 : 0);
  const duplicateKey = record.sequence.toUpperCase();
  if (
    accumulator.sequenceCounts.has(duplicateKey) ||
    (accumulator.sequenceCounts.size < accumulator.options.maxDuplicateSequences && accumulator.trackedSequenceCharacters + duplicateKey.length <= FASTQ_SUMMARY_HARD_LIMITS.maxTrackedSequenceCharacters)
  ) {
    if (!accumulator.sequenceCounts.has(duplicateKey)) accumulator.trackedSequenceCharacters += duplicateKey.length;
    accumulator.sequenceCounts.set(duplicateKey, (accumulator.sequenceCounts.get(duplicateKey) ?? 0) + 1);
  } else {
    accumulator.duplicateTrackingLimitExceeded = true;
  }
  for (let index = 0; index < record.quality.length; index += 1) {
    const character = record.quality[index];
    const ascii = character.charCodeAt(0);
    const score = ascii - 33;
    accumulator.minAscii = Math.min(accumulator.minAscii, ascii);
    accumulator.maxAscii = Math.max(accumulator.maxAscii, ascii);
    accumulator.qualitySum += score;
    accumulator.qualityCount += 1;
    readQualitySum += score;
    readQualityCount += 1;
    if (score >= 20) {
      accumulator.q20Bases += 1;
    }
    if (score >= 30) {
      accumulator.q30Bases += 1;
    }
    if (index < record.sequence.length && index < accumulator.options.maxPerBasePositions) {
      while (accumulator.positionStats.length <= index) {
        accumulator.positionStats.push(createPositionStats());
      }
      const stats = accumulator.positionStats[index];
      stats.count += 1;
      stats.qualitySum += score;
      if (!stats.qualityCounts.has(score) && ++accumulator.histogramCells > FASTQ_SUMMARY_HARD_LIMITS.maxHistogramCells) throw new Error(`FASTQ per-base quality exceeds the fixed ${FASTQ_SUMMARY_HARD_LIMITS.maxHistogramCells.toLocaleString()} histogram-cell limit. Reduce per-base positions or summarize fewer reads.`);
      stats.qualityCounts.set(score, (stats.qualityCounts.get(score) ?? 0) + 1);
      addBaseToPositionStats(stats, record.sequence[index]);
    } else if (index >= accumulator.options.maxPerBasePositions) {
      accumulator.perBaseLimitExceeded = true;
    }
  }
  accumulator.readMeanQualities.push(readQualityCount > 0 ? readQualitySum / readQualityCount : 0);
}

function finalizeFastqSummary(accumulator, warnings, records = []) {
  if (accumulator.minAscii < 33 || accumulator.maxAscii > 126) {
    warnings.push("Invalid FASTQ quality alphabet: Phred+33 requires ASCII 33–126. Quality summaries from this input are not reliable.");
  }
  if (accumulator.perBaseLimitExceeded) {
    warnings.push(
      `Per-base quality and composition rows were limited to the first ${accumulator.options.maxPerBasePositions.toLocaleString()} base position(s).`
    );
  }
  if (accumulator.duplicateTrackingLimitExceeded) {
    warnings.push(
      `Duplicate and overrepresented sequence tracking was limited to ${accumulator.sequenceCounts.size.toLocaleString()} unique read sequence(s) within the configured count and fixed ${FASTQ_SUMMARY_HARD_LIMITS.maxTrackedSequenceCharacters.toLocaleString()} tracked-letter budget; duplicate metrics are lower bounds.`
    );
  }
  const lengths = [...accumulator.lengths].sort((left, right) => left - right);
  const readCount = accumulator.readCount;

  const overrepresentedSequences = [...accumulator.sequenceCounts.entries()]
    .filter(([, count]) => count > 1)
    .map(([sequence, count]) => ({
      sequence,
      count,
      percent: readCount > 0 ? finiteNumber((count / readCount) * 100) : 0
    }))
    .sort((left, right) => right.count - left.count || left.sequence.localeCompare(right.sequence));
  const duplicateReads = overrepresentedSequences.reduce((sum, item) => sum + item.count - 1, 0);
  const perBaseQualityRows = makePerBaseQualityRowsFromPositionStats(accumulator.positionStats);
  const lengthDistributionRows = makeLengthDistribution(lengths);
  const gcDistributionRows = makeBinnedDistribution(accumulator.readGcPercents, { min: 0, max: 100, step: 10 });
  const qualityMax = Math.max(50, Math.min(93, Math.ceil(accumulator.readMeanQualities.reduce((max, value) => Math.max(max, value), 0) / 5) * 5));
  const readQualityDistributionRows = makeBinnedDistribution(accumulator.readMeanQualities, { min: 0, max: qualityMax, step: 5 });
  const nDistributionRows = makeBinnedDistribution(accumulator.readNPercentages, { min: 0, max: 100, step: 10 });

  const rows = makeSummaryRows({
    readCount,
    totalBases: accumulator.totalBases,
    lengths,
    gc: accumulator.gc,
    n: accumulator.n,
    qualitySum: accumulator.qualitySum,
    qualityCount: accumulator.qualityCount,
    q20Bases: accumulator.q20Bases,
    q30Bases: accumulator.q30Bases,
    readMeanQualities: accumulator.readMeanQualities,
    readGcPercents: accumulator.readGcPercents,
    readNPercentages: accumulator.readNPercentages,
    readsWithN: accumulator.readsWithN,
    duplicateReads,
    overrepresentedSequences,
    minAscii: Number.isFinite(accumulator.minAscii) ? accumulator.minAscii : "",
    maxAscii: Number.isFinite(accumulator.maxAscii) ? accumulator.maxAscii : "",
    duplicateTrackingStatus: accumulator.options.maxDuplicateSequences === 0 ? "disabled" : accumulator.duplicateTrackingLimitExceeded ? "partial" : "complete"
  });
  const result = {
    records,
    recordCount: readCount,
    totalBases: accumulator.totalBases,
    rows,
    perBaseQualityRows,
    lengthDistributionRows,
    gcDistributionRows,
    gcEligibleReadCount: accumulator.readGcPercents.length,
    readQualityDistributionRows,
    nDistributionRows,
    overrepresentedSequences,
    report: "",
    warnings
  };
  if (accumulator.options.outputFormat === "report" || accumulator.requestedOutputs.has("report")) result.report = makeReport(result);
  return result;
}

export function summarizeFastq(input, optionsOrContext = {}, maybeContext = {}) {
  const options = looksLikeWorkerContext(optionsOrContext) ? {} : optionsOrContext;
  const context = looksLikeWorkerContext(optionsOrContext) ? optionsOrContext : maybeContext;
  const parsed = parseFastq(input, options, context);
  const accumulator = createFastqAccumulator(options);
  for (const record of parsed.records) {
    addFastqRecordToAccumulator(accumulator, record, context);
  }
  return finalizeFastqSummary(accumulator, parsed.warnings, parsed.records);
}

export async function summarizeFastqChunks(chunks, optionsOrContext = {}, maybeContext = {}) {
  const options = looksLikeWorkerContext(optionsOrContext) ? {} : optionsOrContext;
  const context = looksLikeWorkerContext(optionsOrContext) ? optionsOrContext : maybeContext;
  const normalized = normalizeFastqSummaryOptions(options);
  const accumulator = createFastqAccumulator(options);
  const warnings = [];
  const parser = createFastqRecordParser();
  let basesAtYield = 0;
  for await (const rawLine of fastqLines(chunks, context)) {
    const line = String(rawLine ?? "");
    if (accumulator.readCount >= normalized.maxReads && line !== "") {
      warnings.push(`Only the first ${normalized.maxReads.toLocaleString()} FASTQ record(s) were summarized.`);
      return finalizeFastqSummary(accumulator, warnings, []);
    }
    const record = parser.push(line);
    if (!record) continue;
    addFastqRecordToAccumulator(accumulator, record, context);
    if (accumulator.readCount % 1000 === 0 || accumulator.totalBases - basesAtYield >= 65_536) {
      context.reportProgress?.({ phase: "summarizing-fastq", recordsProcessed: accumulator.readCount });
      await context.yieldIfNeeded?.();
      context.throwIfCancelled?.();
      basesAtYield = accumulator.totalBases;
    }
  }
  parser.finish();
  return finalizeFastqSummary(accumulator, warnings, []);
}

async function* fastqRecordStream(chunks, context, label) {
  const parser = createFastqRecordParser(label);
  for await (const line of fastqLines(chunks, context)) {
    context.throwIfCancelled?.();
    const record = parser.push(line);
    if (record) yield record;
  }
  parser.finish();
}

function mateIdentity(title) {
  const [name, mateField] = title.split(/\s+/u);
  const suffix = name.match(/\/([12])$/u);
  return { key: name.replace(/\/[12]$/u, ""), mate: suffix?.[1] ?? mateField?.match(/^([12]):/u)?.[1] };
}

export async function summarizePairedFastqChunks(read1Chunks, read2Chunks, options = {}, context = {}) {
  const normalized = normalizeFastqSummaryOptions(options);
  const maxPairs = Math.floor(normalized.maxReads / 2);
  if (maxPairs < 1) throw new Error("Paired FASTQ QC requires Maximum reads of at least 2 to summarize a complete pair.");
  const accumulator = createFastqAccumulator(options);
  const warnings = [];
  const left = fastqRecordStream(read1Chunks, context, "R1 FASTQ")[Symbol.asyncIterator]();
  const right = fastqRecordStream(read2Chunks, context, "R2 FASTQ")[Symbol.asyncIterator]();
  let pairs = 0, basesAtYield = 0;
  try {
    while (true) {
      const [r1, r2] = await Promise.all([left.next(), right.next()]);
      if (r1.done && r2.done) break;
      if (pairs >= maxPairs) {
        warnings.push(`Only the first ${maxPairs.toLocaleString()} complete FASTQ pair(s) (${(pairs * 2).toLocaleString()} reads) were summarized.`);
        break;
      }
      if (r1.done || r2.done) throw new Error(`Paired FASTQ inputs have different numbers of records at pair ${pairs + 1}.`);
      const a = mateIdentity(r1.value.title), b = mateIdentity(r2.value.title);
      if (a.key !== b.key || (a.mate && a.mate !== "1") || (b.mate && b.mate !== "2")) {
        throw new Error(`FASTQ pair ${pairs + 1} has mismatched mate names or order: ${r1.value.title} / ${r2.value.title}.`);
      }
      addFastqRecordToAccumulator(accumulator, r1.value, context);
      addFastqRecordToAccumulator(accumulator, r2.value, context);
      pairs += 1;
      if (pairs % 500 === 0 || accumulator.totalBases - basesAtYield >= 65_536) {
        context.reportProgress?.({ phase: "summarizing-fastq", recordsProcessed: pairs * 2 });
        await context.yieldIfNeeded?.();
        context.throwIfCancelled?.();
        basesAtYield = accumulator.totalBases;
      }
    }
  } finally {
    await Promise.all([left.return?.(), right.return?.()]);
  }
  const result = finalizeFastqSummary(accumulator, warnings);
  result.pairCount = pairs;
  result.report = result.report.replace(/^FASTQ summary \/ analysis/u, "FASTQ paired-end summary / analysis");
  return result;
}

export function makeFastqSummaryTsv(rows) {
  return exportDelimitedTable(fastqSummaryColumns.map((column) => ({ ...column, label: column.id })), rows, "\t");
}

export function makeFastqPerBaseQualityTsv(rows) {
  return exportDelimitedTable(fastqPerBaseQualityColumns.map((column) => ({ ...column, label: column.id })), rows, "\t");
}

export function makeFastqDistributionTsv(rows) {
  return exportDelimitedTable(fastqDistributionColumns.map((column) => ({ ...column, label: column.id })), rows, "\t");
}

export function makeFastqQualityPlotSpec(result) {
  return makeLinePlotSpec({
    title: "FASTQ per-base quality",
    xLabel: "Base position",
    yLabel: "Phred quality",
    yDomain: [0, result.perBaseQualityRows.reduce((max, row) => Math.max(max, row.q25_quality, row.q75_quality, row.median_quality, row.mean_quality), 40)],
    showLegend: true,
    pointMarkers: result.perBaseQualityRows.length === 1 ? "show" : "hide",
    bands: [
      {
        id: "iqr",
        label: "Q25-Q75",
        color: "#99f6e4",
        opacity: 0.5,
        points: result.perBaseQualityRows.map((row) => ({
          x: row.position,
          y0: row.q25_quality,
          y1: row.q75_quality,
          title: `Position ${row.position}: Q25 ${row.q25_quality}, Q75 ${row.q75_quality}`
        }))
      }
    ],
    series: [
      {
        id: "q25",
        label: "Q25",
        color: "#64748b",
        strokeWidth: 2.4,
        strokeDasharray: "5 4",
        points: result.perBaseQualityRows.map((row) => ({ x: row.position, y: row.q25_quality }))
      },
      {
        id: "q75",
        label: "Q75",
        color: "#0f766e",
        strokeWidth: 2.4,
        strokeDasharray: "5 4",
        points: result.perBaseQualityRows.map((row) => ({ x: row.position, y: row.q75_quality }))
      },
      {
        id: "median",
        label: "Median",
        color: "#f59e0b",
        strokeWidth: 2.2,
        points: result.perBaseQualityRows.map((row) => ({
          x: row.position,
          y: row.median_quality,
          title: `Position ${row.position}: median Q ${row.median_quality}`
        }))
      },
      {
        id: "mean",
        label: "Mean",
        color: "#2563eb",
        strokeWidth: 2.6,
        points: result.perBaseQualityRows.map((row) => ({
          x: row.position,
          y: row.mean_quality,
          title: `Position ${row.position}: mean Q ${row.mean_quality}`
        }))
      }
    ],
    notes: ["Quality scores are interpreted as Phred+33. The shaded band spans Q25 to Q75 at each base position."]
  });
}

export function makeFastqLengthPlotSpec(result) {
  return makeCategoricalBarPlotSpec({
    title: "FASTQ read length distribution",
    xLabel: "Read length",
    yLabel: "Reads",
    showLegend: false,
    xTickLabelMode: "horizontal",
    barWidthMode: "histogram",
    barFillOpacity: 0.86,
    categories: result.lengthDistributionRows.map((row) => ({ id: row.bin, label: row.bin })),
    series: [{ id: "reads", label: "Reads", color: "#2563eb" }],
    bars: result.lengthDistributionRows.map((row) => ({
      category: row.bin,
      series: "reads",
      value: row.count,
      title: `${row.bin} bases: ${row.count} reads`
    }))
  });
}

export function makeFastqGcPlotSpec(result) {
  return makeCategoricalBarPlotSpec({
    title: "FASTQ read GC distribution",
    xLabel: "Read GC %",
    yLabel: "Reads with defined GC",
    notes: ["Read GC uses G+C divided by A+C+G+T+U; reads with no canonical bases have unavailable GC and are omitted. Percentages use eligible reads."],
    showLegend: false,
    xTickLabelMode: "horizontal",
    barWidthMode: "histogram",
    barFillOpacity: 0.86,
    categories: result.gcDistributionRows.map((row) => ({ id: row.bin, label: row.bin })),
    series: [{ id: "reads", label: "Reads", color: "#0f766e" }],
    bars: result.gcDistributionRows.map((row) => ({
      category: row.bin,
      series: "reads",
      value: row.count,
      title: `${row.bin}% GC: ${row.count} reads`
    }))
  });
}

export function makeFastqReadQualityDistributionPlotSpec(result) {
  return makeCategoricalBarPlotSpec({
    title: "FASTQ per-read mean quality distribution",
    xLabel: "Mean Phred quality",
    yLabel: "Reads",
    showLegend: false,
    xTickLabelMode: "auto",
    barWidthMode: "histogram",
    barFillOpacity: 0.86,
    categories: result.readQualityDistributionRows.map((row) => ({ id: row.bin, label: row.bin })),
    series: [{ id: "reads", label: "Reads", color: "#7c3aed" }],
    bars: result.readQualityDistributionRows.map((row) => ({
      category: row.bin,
      series: "reads",
      value: row.count,
      title: `Mean Q ${row.bin}: ${row.count} reads`
    }))
  });
}

export function makeFastqBaseCompositionPlotSpec(result) {
  const baseSeries = [
    ["a_percent", "A", "#2ca25f"],
    ["c_percent", "C", "#2563eb"],
    ["g_percent", "G", "#f59e0b"],
    ["t_u_percent", "T/U", "#dc2626"],
    ["n_percent", "N", "#64748b"],
    ["other_percent", "Other", "#7c3aed"]
  ];
  return makeLinePlotSpec({
    title: "FASTQ per-base composition",
    xLabel: "Base position",
    yLabel: "Reads at position (%)",
    yDomain: [0, 100],
    showLegend: true,
    pointMarkers: result.perBaseQualityRows.length === 1 ? "show" : "hide",
    series: baseSeries.map(([field, label, color]) => ({
      id: field,
      label,
      color,
      points: result.perBaseQualityRows.map((row) => ({
        x: row.position,
        y: row[field],
        title: `Position ${row.position}: ${label} ${row[field]}%`
      }))
    })),
    notes: ["Percentages are calculated from reads covering each base position."]
  });
}

export function makeFastqNDistributionPlotSpec(result) {
  return makeCategoricalBarPlotSpec({
    title: "FASTQ read N distribution",
    xLabel: "N bases per read (%)",
    yLabel: "Reads",
    showLegend: false,
    xTickLabelMode: "horizontal",
    barWidthMode: "histogram",
    barFillOpacity: 0.86,
    categories: result.nDistributionRows.map((row) => ({ id: row.bin, label: row.bin })),
    series: [{ id: "reads", label: "Reads", color: "#64748b" }],
    bars: result.nDistributionRows.map((row) => ({
      category: row.bin,
      series: "reads",
      value: row.count,
      title: `${row.bin}% N: ${row.count} reads`
    }))
  });
}
