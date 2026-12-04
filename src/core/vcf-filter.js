import { streamTextLineSegments } from "./compressed-text-reader.js";
import { exportDelimitedTable } from "./table.js";
import { classifyVcfVariant, genotypeEvidence, normalizeVcfExtractorRegion, vcfRecordEnd } from "./vcf-genotype-table.js";
import { effectiveToolLimit } from "./tool-limit-policy.js";

export const vcfFilterVariantColumns = [
  { id: "chrom", label: "Chrom", type: "string" },
  { id: "pos", label: "Pos", type: "number" },
  { id: "end", label: "End", type: "number" },
  { id: "id", label: "ID", type: "string" },
  { id: "ref", label: "Ref", type: "string" },
  { id: "alt", label: "Alt", type: "string" },
  { id: "qual", label: "Qual", type: "string" },
  { id: "filter", label: "Filter", type: "string" },
  { id: "variant_type", label: "Variant type", type: "string" },
  { id: "missing_genotype_rate", label: "Missing genotype rate", type: "number" },
  { id: "consequence", label: "Consequence", type: "string" },
  { id: "matching_samples", label: "Matching samples", type: "string" },
  { id: "info", label: "Info", type: "string" }
];

export const VCF_FILTER_DEFAULTS = Object.freeze({ minQual: 20, maxVariants: 10000, filterStatus: "pass", outputFormat: "filtered-vcf", vcfSourceMode: "paste-upload" });
export const VCF_FILTER_MAX_VARIANTS = 100000;
export const VCF_FILTER_LIMITS = Object.freeze({
  fileBytes: 100 * 1024 * 1024, decodedBytes: 100 * 1024 * 1024, textCharacters: 50_000_000,
  lineCharacters: 1_000_000, lines: 1_000_000, metadataLines: 50_000, indexedRecords: 200_000,
  samples: 10_000, sampleComparisons: 10_000_000, outputCharacters: 20_000_000, tableCells: 2_000_000
});

export function checkVcfFilterLimit(label, amount, limit) {
  if (amount > limit) {
    throw new Error(`${label} exceed the fixed VCF Filter limit of ${limit.toLocaleString("en-US")}. Choose a smaller source or region.`);
  }
}

export function checkVcfFilterCancelled(context = {}) {
  context.throwIfCancelled?.();
  if (context.signal?.aborted) throw new DOMException("VCF filtering cancelled.", "AbortError");
}

const FIXED_VCF_COLUMNS = ["#CHROM", "POS", "ID", "REF", "ALT", "QUAL", "FILTER", "INFO"];

const OUTPUT_FORMATS = new Set(["filtered-vcf", "variant-table", "report"]);
const FILTER_STATUSES = new Set(["any", "pass", "non-pass", "named"]);
const VARIANT_TYPES = new Set(["any", "snv", "mnv", "indel", "insertion", "deletion", "multiallelic", "symbolic", "no-alt", "spanning-deletion"]);
const ID_MODES = new Set(["any", "has-id", "missing-id"]);
const GENOTYPE_MODES = new Set(["any", "called", "variant", "heterozygous", "homozygous-alt", "missing"]);
const SITE_GENOTYPE_MODES = new Set(["any", "all-called", "any-missing", "all-hom-ref", "all-reference"]);
const SAMPLE_SELECTION_MODES = new Set(["all", "keep", "remove"]);
const CONSEQUENCE_FIELDS = new Set(["auto", "ANN", "CSQ"]);
const CONSEQUENCE_IMPACTS = new Set(["any", "HIGH", "MODERATE", "LOW", "MODIFIER"]);

const DEFAULT_ANN_FIELDS = [
  "Allele",
  "Annotation",
  "Annotation_Impact",
  "Gene_Name",
  "Gene_ID",
  "Feature_Type",
  "Feature_ID",
  "Transcript_BioType",
  "Rank",
  "HGVS.c",
  "HGVS.p"
];

const DEFAULT_CSQ_FIELDS = [
  "Allele",
  "Consequence",
  "IMPACT",
  "SYMBOL",
  "Gene",
  "Feature_type",
  "Feature",
  "BIOTYPE",
  "EXON",
  "INTRON",
  "HGVSc",
  "HGVSp",
  "Amino_acids"
];

function normalizeChoice(value, allowed, fallback) {
  return allowed.has(value) ? value : fallback;
}

function normalizeNumber(value, fallback = null) {
  const text = String(value ?? "").trim();
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text)) return fallback;
  const number = Number(text);
  return Number.isFinite(number) ? number : fallback;
}

function readThreshold(value, label, { fallback = null, min = 0, max = Infinity, integer = false } = {}) {
  if (value === undefined) return fallback;
  if (!String(value ?? "").trim()) return null;
  const number = normalizeNumber(value);
  if (number === null || number < min || number > max || (integer && !Number.isSafeInteger(number))) {
    const range = max === Infinity ? `at least ${min}` : `from ${min} to ${max}`;
    throw new Error(`${label} must be ${integer ? "a whole number" : "a number"} ${range}.`);
  }
  return number;
}

function normalizeMaxVariants(value) {
  return readThreshold(value, "Maximum variants to keep", {
    fallback: VCF_FILTER_DEFAULTS.maxVariants, min: 1, max: VCF_FILTER_MAX_VARIANTS, integer: true
  }) ?? VCF_FILTER_DEFAULTS.maxVariants;
}

function parseList(value) {
  return String(value ?? "")
    .split(/[,\s]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function makeOptions(options = {}) {
  return {
    ...normalizeVcfFilterRegion(options),
    filterStatus: normalizeChoice(options.filterStatus, FILTER_STATUSES, VCF_FILTER_DEFAULTS.filterStatus),
    filterNames: new Set(parseList(options.filterNames)),
    minQual: readThreshold(options.minQual, "Minimum QUAL", { fallback: VCF_FILTER_DEFAULTS.minQual }),
    variantType: normalizeChoice(options.variantType, VARIANT_TYPES, "any"),
    idMode: normalizeChoice(options.idMode, ID_MODES, "any"),
    infoFilters: parseInfoFilters(options.infoFilters),
    consequenceField: normalizeChoice(String(options.consequenceField ?? "auto"), CONSEQUENCE_FIELDS, "auto"),
    consequenceImpact: normalizeChoice(String(options.consequenceImpact ?? "any").toUpperCase(), CONSEQUENCE_IMPACTS, "any"),
    consequenceTerms: parseList(options.consequenceTerms).map((value) => value.toLowerCase()),
    consequenceGenes: parseList(options.consequenceGenes).map((value) => value.toLowerCase()),
    consequenceTranscripts: parseList(options.consequenceTranscripts).map((value) => value.toLowerCase()),
    aminoAcidChanges: parseList(options.aminoAcidChanges).map((value) => value.toLowerCase()),
    sampleSelectionMode: normalizeChoice(options.sampleSelectionMode, SAMPLE_SELECTION_MODES, "all"),
    sampleSelectionNames: new Set(parseList(options.sampleSelectionNames)),
    sampleNames: new Set(parseList(options.sampleNames)),
    genotypeMode: normalizeChoice(options.genotypeMode, GENOTYPE_MODES, "any"),
    siteGenotypeMode: normalizeChoice(options.siteGenotypeMode, SITE_GENOTYPE_MODES, "any"),
    maxMissingGenotypeRate: readThreshold(options.maxMissingGenotypeRate, "Maximum missing genotype rate", { max: 1 }),
    minSampleDepth: readThreshold(options.minSampleDepth, "Minimum sample DP", { integer: true }),
    minSampleGq: readThreshold(options.minSampleGq, "Minimum sample GQ"),
    maxVariants: effectiveToolLimit(options, "maxVariants", normalizeMaxVariants(options.maxVariants)),
    outputFormat: normalizeChoice(options.outputFormat, OUTPUT_FORMATS, VCF_FILTER_DEFAULTS.outputFormat),
    inputSourceLabel: String(options.inputSourceLabel ?? "pasted VCF text"),
    sourceEngineLabel: String(options.sourceEngineLabel ?? "").trim()
  };
}

export function normalizeVcfFilterRegion(options = {}) {
  const region = normalizeVcfExtractorRegion(options);
  if (region.regionStart !== null && region.regionEnd !== null && region.regionStart > region.regionEnd) {
    throw new Error("Start position cannot exceed end position.");
  }
  return region;
}

function createState(options = {}) {
  const normalized = makeOptions(options);
  const warnings = [];
  const formats = options.materializeFormats ?? [...OUTPUT_FORMATS];
  if (!Array.isArray(formats) || formats.some((format) => !OUTPUT_FORMATS.has(format))) {
    throw new Error("Invalid VCF Filter output plan.");
  }
  return {
    options: normalized,
    infoGroups: groupInfoFilters(normalized.infoFilters),
    formats: new Set(formats),
    warnings,
    headerLines: [],
    metadataLines: 0,
    outputCharacters: 0,
    sampleComparisons: 0,
    evaluatedSampleIndexes: [],
    columnHeader: "",
    sawFileformat: false,
    expectedFields: 0,
    samples: [],
    outputSampleIndexes: [],
    outputSamples: [],
    missingSampleSelectionNames: [],
    missingGenotypeSampleNames: [],
    consequenceFormats: new Map(),
    keptLines: [],
    rows: [],
    inputVariants: 0,
    keptVariants: 0,
    malformedLines: 0,
    omittedAfterLimit: 0
  };
}

function parseInfoFilters(value) {
  return String(value ?? "")
    .split(/[;\n\r]+/)
    .map((item) => item.trim())
    .filter(Boolean)
    .map((expression) => {
      const match = expression.match(/^([A-Za-z0-9_.-]+)\s*(<=|>=|!=|==|=|<|>)\s*(.+)$/);
      if (!match || !match[3].trim()) {
        throw new Error(`Invalid INFO filter expression "${expression}". Use forms like DP>=20 or AF<0.05.`);
      }
      const value = match[3].trim().replace(/^"|"$/g, "");
      const operator = match[2] === "==" ? "=" : match[2];
      if (operator !== "=" && operator !== "!=" && normalizeNumber(value) === null) {
        throw new Error(`INFO filter "${expression}" requires a numeric value.`);
      }
      return { raw: expression, key: match[1], operator, value };
    });
}

function parseInfo(infoText = "") {
  const values = new Map();
  for (const item of String(infoText).split(";")) {
    if (!item || item === ".") {
      continue;
    }
    const equals = item.indexOf("=");
    if (equals === -1) {
      values.set(item, true);
    } else {
      values.set(item.slice(0, equals), item.slice(equals + 1).split(","));
    }
  }
  return values;
}

function parseInfoHeaderFormat(line) {
  const idMatch = line.match(/^##INFO=<ID=([^,>]+)/);
  if (!idMatch) {
    return null;
  }
  const descriptionMatch = line.match(/Description="([^"]*)"/);
  const description = descriptionMatch?.[1] ?? "";
  const formatMatch = description.match(/(?:Format|fields?)\s*:\s*([^"]+)$/i);
  if (!formatMatch) {
    return null;
  }
  const fields = formatMatch[1]
    .replace(/[. ]+$/g, "")
    .split("|")
    .map((field) => field.trim())
    .filter(Boolean);
  return fields.length > 0 ? { id: idMatch[1], fields } : null;
}

function compareInfoValue(actual, operator, expected) {
  if (actual === true) return operator === "=" && ["true", "1", ""].includes(String(expected).toLowerCase());
  const a = normalizeNumber(actual);
  const b = normalizeNumber(expected);
  if (a !== null && b !== null) {
    if (operator === "<") return a < b;
    if (operator === "<=") return a <= b;
    if (operator === ">") return a > b;
    if (operator === ">=") return a >= b;
    if (operator === "=") return a === b;
  }
  return operator === "=" && String(actual) === expected;
}

function groupInfoFilters(filters) {
  const groups = new Map();
  for (const filter of filters) {
    if (!groups.has(filter.key)) groups.set(filter.key, []);
    groups.get(filter.key).push(filter);
  }
  return groups;
}

function parseVariantLine(line, expectedFields) {
  const fields = line.split("\t");
  if (fields.length !== expectedFields || fields.some((field) => field === "")) {
    return null;
  }
  const pos = /^\d+$/.test(fields[1]) ? Number(fields[1]) : NaN;
  if (!Number.isSafeInteger(pos) || pos <= 0 || !Number.isSafeInteger(pos + Math.max(1, fields[3].length) - 1)) {
    return null;
  }
  const ref = fields[3] ?? "";
  const alt = fields[4] ?? ".";
  const info = fields[7] ?? ".";
  return {
    line,
    fields,
    chrom: fields[0],
    pos,
    end: vcfRecordEnd({ pos, ref, alt, info }),
    id: fields[2] ?? ".",
    ref,
    alt,
    alternateCount: fields[4] === "." ? 0 : fields[4].split(",").length,
    qual: fields[5] ?? ".",
    filter: fields[6] ?? ".",
    info,
    format: fields[8] ?? "",
    sampleFields: fields.slice(9)
  };
}

function variantTypeMatches(record, requestedType) {
  if (requestedType === "any") {
    return true;
  }
  const type = classifyVcfVariant(record);
  if (requestedType === "indel") {
    return type === "insertion" || type === "deletion" || type === "indel";
  }
  return type === requestedType;
}

function recordOverlapsRegion(record, options) {
  if (options.chromosome && record.chrom !== options.chromosome) {
    return false;
  }
  if (options.regionStart !== null && record.end < options.regionStart) {
    return false;
  }
  if (options.regionEnd !== null && record.pos > options.regionEnd) {
    return false;
  }
  return true;
}

function filterStatusMatches(record, options) {
  const value = record.filter || ".";
  const passes = value === "PASS" || value === ".";
  if (options.filterStatus === "any") {
    return true;
  }
  if (options.filterStatus === "pass") {
    return passes;
  }
  if (options.filterStatus === "non-pass") {
    return !passes;
  }
  const names = value.split(";").filter(Boolean);
  return names.some((name) => options.filterNames.has(name));
}

function idModeMatches(record, idMode) {
  const hasId = Boolean(record.id && record.id !== ".");
  if (idMode === "has-id") return hasId;
  if (idMode === "missing-id") return !hasId;
  return true;
}

function infoMatches(record, groups) {
  if (groups.size === 0) return true;
  const info = parseInfo(record.info);
  for (const [key, filters] of groups) {
    if (!info.has(key)) return false;
    const raw = info.get(key);
    const values = Array.isArray(raw) ? raw.filter((value) => value !== "." && value !== "") : [raw];
    if (values.length === 0) return false;
    const exclusions = filters.filter(({ operator }) => operator === "!=");
    if (exclusions.some(({ value }) => values.some((item) => compareInfoValue(item, "=", value)))) return false;
    const includes = filters.filter(({ operator }) => operator !== "!=");
    if (!values.some((item) => includes.every(({ operator, value }) => compareInfoValue(item, operator, value)))) return false;
  }
  return true;
}

function fieldValue(annotation, names) {
  for (const name of names) {
    const value = annotation[name];
    if (value !== undefined && value !== "") {
      return String(value);
    }
  }
  return "";
}

function splitConsequenceValues(value) {
  return String(value ?? "")
    .split(/[&,+]/)
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
}

function makeConsequenceAnnotations(record, state) {
  const { options } = state;
  const info = parseInfo(record.info);
  const candidateFields = options.consequenceField === "auto" ? ["ANN", "CSQ"] : [options.consequenceField];
  const annotations = [];
  for (const field of candidateFields) {
    if (!info.has(field)) {
      continue;
    }
    const format = state.consequenceFormats.get(field)
      ?? (field === "ANN" ? DEFAULT_ANN_FIELDS : DEFAULT_CSQ_FIELDS);
    for (const entry of info.get(field)) {
      const parts = String(entry ?? "").split("|");
      const annotation = {};
      format.forEach((name, index) => {
        annotation[name] = parts[index] ?? "";
      });
      annotations.push({ field, annotation, raw: String(entry ?? "") });
    }
  }
  return annotations;
}

function consequenceFiltersAreActive(options) {
  return options.consequenceImpact !== "any"
    || options.consequenceTerms.length > 0
    || options.consequenceGenes.length > 0
    || options.consequenceTranscripts.length > 0
    || options.aminoAcidChanges.length > 0;
}

function consequenceMatches(record, state) {
  const { options } = state;
  if (!consequenceFiltersAreActive(options)) {
    return { matches: true, summary: "" };
  }
  const annotations = makeConsequenceAnnotations(record, state);
  for (const item of annotations) {
    const annotation = item.annotation;
    const impact = fieldValue(annotation, ["Annotation_Impact", "IMPACT"]).toUpperCase();
    if (options.consequenceImpact !== "any" && impact !== options.consequenceImpact) {
      continue;
    }
    const terms = splitConsequenceValues(fieldValue(annotation, ["Annotation", "Consequence"]));
    if (options.consequenceTerms.length > 0 && !options.consequenceTerms.some((term) => terms.includes(term))) {
      continue;
    }
    const geneValues = [
      fieldValue(annotation, ["Gene_Name", "SYMBOL"]),
      fieldValue(annotation, ["Gene_ID", "Gene"])
    ].map((value) => value.toLowerCase()).filter(Boolean);
    if (options.consequenceGenes.length > 0 && !options.consequenceGenes.some((gene) => geneValues.includes(gene))) {
      continue;
    }
    const transcriptValues = [
      fieldValue(annotation, ["Feature_ID", "Feature"])
    ].map((value) => value.toLowerCase()).filter(Boolean);
    if (
      options.consequenceTranscripts.length > 0 &&
      !options.consequenceTranscripts.some((transcript) => transcriptValues.includes(transcript))
    ) {
      continue;
    }
    const aaValues = [
      fieldValue(annotation, ["HGVS.p", "HGVSp"]),
      fieldValue(annotation, ["Amino_acids"])
    ].map((value) => value.toLowerCase()).filter(Boolean);
    if (
      options.aminoAcidChanges.length > 0 &&
      !options.aminoAcidChanges.some((change) => aaValues.some((value) => value.includes(change)))
    ) {
      continue;
    }
    return {
      matches: true,
      summary: [
        fieldValue(annotation, ["Annotation", "Consequence"]),
        impact,
        fieldValue(annotation, ["Gene_Name", "SYMBOL"]),
        fieldValue(annotation, ["Feature_ID", "Feature"]),
        fieldValue(annotation, ["HGVS.p", "HGVSp"])
      ].filter(Boolean).join("|")
    };
  }
  return { matches: false, summary: "" };
}

function parseSample(formatKeys, sampleField) {
  const values = String(sampleField ?? "").split(":");
  const sample = {};
  formatKeys.forEach((key, index) => {
    sample[key] = values[index] ?? "";
  });
  return sample;
}

function genotypeModeMatches(evidence, mode) {
  if (mode === "any") return true;
  const { missing, alleles } = evidence;
  if (mode === "missing") return missing;
  if (mode === "variant") return alleles.some((allele) => allele > 0);
  if (missing) return false;
  if (mode === "called") return true;
  const distinct = new Set(alleles);
  if (mode === "heterozygous") return distinct.size > 1;
  if (mode === "homozygous-alt") return alleles.length >= 2 && distinct.size === 1 && alleles[0] > 0;
  return true;
}

function sampleCriteriaMatch(record, state) {
  const { options, samples } = state;
  if (
    options.genotypeMode === "any" &&
    options.siteGenotypeMode === "any" &&
    options.maxMissingGenotypeRate === null &&
    options.minSampleDepth === null &&
    options.minSampleGq === null &&
    options.sampleNames.size === 0
  ) {
    return { matches: true, matchingSamples: "" };
  }
  if (!record.format || record.sampleFields.length === 0) {
    return { matches: false, matchingSamples: "" };
  }
  const formatKeys = record.format.split(":");
  const candidateIndexes = getGenotypeSampleIndexes(state);
  if (candidateIndexes.length === 0) {
    return { matches: false, matchingSamples: "" };
  }
  const siteStats = genotypeSiteStats(record, formatKeys, candidateIndexes, state);
  if (!siteGenotypeMatches(siteStats, options)) {
    return { matches: false, matchingSamples: "" };
  }
  chargeSampleComparisons(state, candidateIndexes.length);
  const matchingSamples = [];
  for (const index of candidateIndexes) {
    const sampleField = record.sampleFields[index];
    const sampleName = samples[index] ?? `sample_${index + 1}`;
    const sample = parseSample(formatKeys, sampleField);
    if (!genotypeModeMatches(genotypeEvidence(sample.GT, record.alternateCount), options.genotypeMode)) {
      continue;
    }
    const dp = normalizeNumber(sample.DP, null);
    const gq = normalizeNumber(sample.GQ, null);
    if (options.minSampleDepth !== null && (dp === null || dp < options.minSampleDepth)) {
      continue;
    }
    if (options.minSampleGq !== null && (gq === null || gq < options.minSampleGq)) {
      continue;
    }
    matchingSamples.push(sampleName);
  }
  return { matches: matchingSamples.length > 0, matchingSamples: matchingSamples.join(",") };
}

function getGenotypeSampleIndexes(state) {
  return state.evaluatedSampleIndexes;
}

function chargeSampleComparisons(state, count) {
  state.sampleComparisons += count;
  checkVcfFilterLimit("Evaluated sample comparisons", state.sampleComparisons, VCF_FILTER_LIMITS.sampleComparisons);
}

function genotypeSiteStats(record, formatKeys, sampleIndexes, state) {
  chargeSampleComparisons(state, sampleIndexes.length);
  let missing = 0;
  let called = 0;
  let reference = 0;
  let homRef = 0;
  for (const index of sampleIndexes) {
    const sample = parseSample(formatKeys, record.sampleFields[index]);
    const { missing: incomplete, alleles } = genotypeEvidence(sample.GT, record.alternateCount);
    if (incomplete) {
      missing += 1;
      continue;
    }
    called += 1;
    if (alleles.every((allele) => allele === 0)) {
      reference += 1;
      if (alleles.length >= 2) homRef += 1;
    }
  }
  return {
    total: sampleIndexes.length,
    missing,
    called,
    reference,
    homRef,
    missingRate: sampleIndexes.length > 0 ? missing / sampleIndexes.length : null
  };
}

function siteGenotypeMatches(stats, options) {
  if (stats.total === 0) {
    return false;
  }
  if (options.maxMissingGenotypeRate !== null && (stats.missingRate === null || stats.missingRate > options.maxMissingGenotypeRate)) {
    return false;
  }
  if (options.siteGenotypeMode === "all-called") {
    return stats.missing === 0;
  }
  if (options.siteGenotypeMode === "any-missing") {
    return stats.missing > 0;
  }
  if (options.siteGenotypeMode === "all-hom-ref") {
    return stats.homRef === stats.total;
  }
  if (options.siteGenotypeMode === "all-reference") {
    return stats.reference === stats.total;
  }
  return true;
}

function missingGenotypeRate(record, state) {
  if (!record.format || record.sampleFields.length === 0) {
    return "";
  }
  const indexes = getGenotypeSampleIndexes(state);
  if (indexes.length === 0) {
    return "";
  }
  const stats = genotypeSiteStats(record, record.format.split(":"), indexes, state);
  return stats.missingRate ?? "";
}

function configureOutputSamples(state) {
  const allIndexes = state.samples.map((_, index) => index);
  const { sampleSelectionMode, sampleSelectionNames } = state.options;
  if (sampleSelectionMode === "all" || sampleSelectionNames.size === 0) {
    state.outputSampleIndexes = allIndexes;
    state.outputSamples = [...state.samples];
  } else if (sampleSelectionMode === "keep") {
    state.outputSampleIndexes = allIndexes.filter((index) => sampleSelectionNames.has(state.samples[index]));
    state.outputSamples = state.outputSampleIndexes.map((index) => state.samples[index]);
  } else {
    state.outputSampleIndexes = allIndexes.filter((index) => !sampleSelectionNames.has(state.samples[index]));
    state.outputSamples = state.outputSampleIndexes.map((index) => state.samples[index]);
  }
  state.evaluatedSampleIndexes = state.options.sampleNames.size === 0 ? state.outputSampleIndexes
    : state.outputSampleIndexes.filter((index) => state.options.sampleNames.has(state.samples[index]));
  state.missingSampleSelectionNames = [...sampleSelectionNames].filter((sample) => !state.samples.includes(sample));
  state.missingGenotypeSampleNames = [...state.options.sampleNames].filter((sample) => !state.samples.includes(sample));
}

function projectedColumnHeader(state) {
  if (!state.columnHeader) {
    return "";
  }
  const fixed = state.columnHeader.split("\t").slice(0, 8);
  if (state.outputSamples.length === 0) {
    return fixed.join("\t");
  }
  return [...fixed, "FORMAT", ...state.outputSamples].join("\t");
}

function projectedRecordLine(record, state) {
  const fixed = record.fields.slice(0, 8);
  if (state.outputSamples.length === 0) {
    return fixed.join("\t");
  }
  return [
    ...fixed,
    record.format || ".",
    ...state.outputSampleIndexes.map((index) => record.sampleFields[index] ?? ".")
  ].join("\t");
}

function recordPasses(record, state) {
  const { options } = state;
  if (!recordOverlapsRegion(record, options)) return { passes: false, matchingSamples: "" };
  if (!filterStatusMatches(record, options)) return { passes: false, matchingSamples: "" };
  if (options.minQual !== null) {
    const qual = normalizeNumber(record.qual, null);
    if (qual === null || qual < options.minQual) return { passes: false, matchingSamples: "" };
  }
  if (!variantTypeMatches(record, options.variantType)) return { passes: false, matchingSamples: "" };
  if (!idModeMatches(record, options.idMode)) return { passes: false, matchingSamples: "" };
  if (!infoMatches(record, state.infoGroups)) return { passes: false, matchingSamples: "" };
  const consequenceMatch = consequenceMatches(record, state);
  if (!consequenceMatch.matches) return { passes: false, matchingSamples: "" };
  const sampleMatch = sampleCriteriaMatch(record, state);
  return { passes: sampleMatch.matches, matchingSamples: sampleMatch.matchingSamples, consequence: consequenceMatch.summary };
}

function addOutputCharacters(state, additional) {
  state.outputCharacters += additional;
  checkVcfFilterLimit("Materialized VCF Filter output characters", state.outputCharacters, VCF_FILTER_LIMITS.outputCharacters);
}

function addKeptRecord(record, result, state) {
  if (state.keptVariants >= state.options.maxVariants) {
    state.omittedAfterLimit += 1;
    return;
  }
  state.keptVariants += 1;
  if (state.formats.has("filtered-vcf")) {
    const line = projectedRecordLine(record, state);
    addOutputCharacters(state, line.length + 1);
    state.keptLines.push(line);
  }
  if (!state.formats.has("variant-table")) return;
  checkVcfFilterLimit("VCF table cells", (state.rows.length + 1) * vcfFilterVariantColumns.length, VCF_FILTER_LIMITS.tableCells);
  const tableRow = {
    chrom: record.chrom,
    pos: record.pos,
    end: record.end,
    id: record.id,
    ref: record.ref,
    alt: record.alt,
    qual: record.qual,
    filter: record.filter,
    variant_type: classifyVcfVariant(record),
    missing_genotype_rate: missingGenotypeRate(record, state),
    consequence: result.consequence ?? "",
    matching_samples: result.matchingSamples ?? "",
    info: record.info
  };
  const tableRowText = Object.values(tableRow).reduce((total, value) => {
    const text = String(value ?? "");
    return total + (text.includes('"') ? text.length + (text.match(/"/g)?.length ?? 0) + 2 : text.length) + 1;
  }, 0);
  addOutputCharacters(state, tableRowText);
  state.rows.push(tableRow);
}

function processVcfLine(line, state) {
  if (!line) {
    return;
  }
  if (!state.sawFileformat) {
    if (!/^##fileformat=VCFv4\.\d+$/.test(line)) throw new Error("VCF must begin with a ##fileformat=VCFv4.x line.");
    state.sawFileformat = true;
  }
  if (line.startsWith("##")) {
    if (state.columnHeader) throw new Error("VCF metadata lines must precede the #CHROM header.");
    checkVcfFilterLimit("VCF metadata lines", ++state.metadataLines, VCF_FILTER_LIMITS.metadataLines);
    if (state.formats.has("filtered-vcf")) {
      addOutputCharacters(state, line.length + 1);
      state.headerLines.push(line);
    }
    const infoFormat = parseInfoHeaderFormat(line);
    if (infoFormat) state.consequenceFormats.set(infoFormat.id, infoFormat.fields);
    return;
  }
  if (line.startsWith("#CHROM")) {
    const header = line.split("\t");
    if (state.columnHeader || !FIXED_VCF_COLUMNS.every((name, i) => header[i] === name)
      || (header.length > 8 && (header[8] !== "FORMAT" || header.length < 10))) {
      throw new Error("VCF needs one valid #CHROM header with the fixed columns and FORMAT before any samples.");
    }
    checkVcfFilterLimit("VCF header samples", Math.max(0, header.length - 9), VCF_FILTER_LIMITS.samples);
    state.samples = header.slice(9);
    if (state.samples.some((name) => !name.trim()) || new Set(state.samples).size !== state.samples.length) {
      throw new Error("VCF #CHROM header contains an empty or duplicate sample name.");
    }
    state.columnHeader = line;
    state.expectedFields = header.length;
    configureOutputSamples(state);
    if (state.formats.has("filtered-vcf")) addOutputCharacters(state, projectedColumnHeader(state).length + 1);
    return;
  }
  if (!state.columnHeader) throw new Error("VCF #CHROM header must precede variant data.");
  const record = parseVariantLine(line, state.expectedFields);
  if (!record) {
    state.malformedLines += 1;
    return;
  }
  state.inputVariants += 1;
  const result = recordPasses(record, state);
  if (result.passes) {
    addKeptRecord(record, result, state);
  }
}

function filterDescription(options) {
  return [
    options.chromosome ? `Region chromosome: ${options.chromosome}` : "",
    options.regionStart !== null ? `Region start: ${options.regionStart}` : "",
    options.regionEnd !== null ? `Region end: ${options.regionEnd}` : "",
    `FILTER status: ${options.filterStatus}${options.filterStatus === "named" ? ` (${[...options.filterNames].join(", ") || "none"})` : ""}`,
    options.minQual !== null ? `Minimum QUAL: ${options.minQual}` : "",
    `Variant type: ${options.variantType}`,
    `ID mode: ${options.idMode}`,
    options.infoFilters.length > 0 ? `INFO filters: ${options.infoFilters.map((filter) => filter.raw).join("; ")}` : "",
    consequenceFiltersAreActive(options) ? `Consequence field: ${options.consequenceField}` : "",
    options.consequenceImpact !== "any" ? `Consequence impact: ${options.consequenceImpact}` : "",
    options.consequenceTerms.length > 0 ? `Consequence terms: ${options.consequenceTerms.join(", ")}` : "",
    options.consequenceGenes.length > 0 ? `Consequence genes: ${options.consequenceGenes.join(", ")}` : "",
    options.consequenceTranscripts.length > 0 ? `Consequence transcripts: ${options.consequenceTranscripts.join(", ")}` : "",
    options.aminoAcidChanges.length > 0 ? `Amino-acid changes: ${options.aminoAcidChanges.join(", ")}` : "",
    options.sampleSelectionMode !== "all" ? `Sample output: ${options.sampleSelectionMode} ${[...options.sampleSelectionNames].join(", ") || "none"}` : "",
    options.sampleNames.size > 0 ? `Genotype filter samples: ${[...options.sampleNames].join(", ")}` : "",
    options.maxMissingGenotypeRate !== null ? `Maximum missing genotype rate: ${options.maxMissingGenotypeRate}` : "",
    `Site genotype mode: ${options.siteGenotypeMode}`,
    `Genotype mode: ${options.genotypeMode}`,
    options.minSampleDepth !== null ? `Minimum sample DP: ${options.minSampleDepth}` : "",
    options.minSampleGq !== null ? `Minimum sample GQ: ${options.minSampleGq}` : ""
  ].filter(Boolean);
}

const VCF_FILTER_METHOD_NOTES = [
  "Region overlap is 1-based inclusive. It includes the REF span and a valid INFO/END, but not a breakend mate's locus.",
  "Filters keep or omit entire records. Consequence predicates must match one annotation, and genotype predicates use the evaluated output sample set. A partial GT counts as missing; any known alternate allele can still meet the alternate-evidence rule.",
  "Missing-genotype rate is the fraction of evaluated samples with an absent, incomplete or invalid GT. Sample projection does not recalculate INFO."
];

function completedFilterOptions(options) {
  const active = {
    ...options, maxVariants: Number.isFinite(options.maxVariants) ? options.maxVariants : "disabled",
    minQual: options.minQual ?? "disabled",
    filterNames: options.filterStatus === "named" ? [...options.filterNames] : "",
    infoFilters: options.infoFilters.map(({ raw }) => raw).join("; "),
    sampleSelectionNames: options.sampleSelectionMode === "all" ? "" : [...options.sampleSelectionNames],
    sampleNames: [...options.sampleNames]
  };
  delete active.sourceEngineLabel;
  delete active.inputSourceLabel;
  if (!consequenceFiltersAreActive(options)) {
    delete active.consequenceField;
    delete active.consequenceImpact;
  }
  return Object.fromEntries(Object.entries(active).filter(([, value]) =>
    value !== "" && value !== null && !(Array.isArray(value) && value.length === 0)));
}

function finalizeState(state) {
  if (!state.columnHeader) {
    throw new Error("No #CHROM header line was found in the VCF.");
  }
  if (state.malformedLines > 0) {
    state.warnings.push(`Skipped ${state.malformedLines.toLocaleString()} malformed VCF data line(s).`);
  }
  if (state.omittedAfterLimit > 0) {
    state.warnings.push(`Kept variants were capped at ${state.options.maxVariants.toLocaleString()}; ${state.omittedAfterLimit.toLocaleString()} additional matching variant(s) were omitted.`);
  }
  if (state.missingSampleSelectionNames.length > 0) {
    state.warnings.push(`Sample keep/remove name(s) not found in the VCF header: ${state.missingSampleSelectionNames.slice(0, 6).join(", ")}.`);
  }
  if (state.missingGenotypeSampleNames.length > 0) {
    state.warnings.push(`Genotype filter sample name(s) not found in the VCF header: ${state.missingGenotypeSampleNames.slice(0, 6).join(", ")}.`);
  }
  const infoProjectionWarning = "Sample columns were removed. INFO annotations are unchanged (including input-population AC, AN and AF if present).";
  if (state.outputSamples.length < state.samples.length) {
    state.warnings.push(infoProjectionWarning);
  }
  const filteredVcf = state.formats.has("filtered-vcf") ? [
    ...state.headerLines,
    projectedColumnHeader(state),
    ...state.keptLines
  ].filter(Boolean).join("\n") + "\n" : "";
  const table = state.formats.has("variant-table") ? exportDelimitedTable(vcfFilterVariantColumns.map((column) => ({ ...column, label: column.id })), state.rows, "\t") : "";
  const report = state.formats.has("report") ? [
    "VCF filter",
    "",
    `Input source: ${state.options.inputSourceLabel}`,
    `Input variant records: ${state.inputVariants}`,
    `Malformed VCF data lines skipped: ${state.malformedLines}`,
    `Kept variant records: ${state.keptVariants}`,
    `Removed variant records: ${Math.max(0, state.inputVariants - state.keptVariants - state.omittedAfterLimit)}`,
    `Matching variants omitted by limit: ${state.omittedAfterLimit}`,
    `Samples in input header: ${state.samples.length}`,
    `Output samples: ${state.outputSamples.length}`,
    `Evaluated genotype samples: ${getGenotypeSampleIndexes(state).length}`,
    state.outputSamples.length < state.samples.length ? infoProjectionWarning : "",
    state.options.sourceEngineLabel ? `Indexed source reader: ${state.options.sourceEngineLabel}` : "",
    "",
    "Filters:",
    ...filterDescription(state.options).map((line) => `- ${line}`),
    ...VCF_FILTER_METHOD_NOTES
  ].filter((line) => line !== "").join("\n") : "";
  checkVcfFilterLimit("Materialized VCF Filter output characters", filteredVcf.length + table.length + report.length, VCF_FILTER_LIMITS.outputCharacters);
  return {
    filteredVcf,
    table,
    rows: state.rows,
    report,
    warnings: [...new Set(state.warnings)],
    inputVariants: state.inputVariants,
    keptVariants: state.keptVariants,
    outputFormat: state.options.outputFormat,
    optionsUsed: completedFilterOptions(state.options),
    notes: VCF_FILTER_METHOD_NOTES
  };
}

export function filterVcfText(input, options = {}, context = {}) {
  checkVcfFilterCancelled(context);
  const state = createState(options);
  const source = String(input ?? "");
  checkVcfFilterLimit("Decoded VCF characters", source.length, VCF_FILTER_LIMITS.textCharacters);
  let start = 0;
  let lineIndex = 0;
  function accept(lineEnd) {
    checkVcfFilterLimit("VCF lines", ++lineIndex, VCF_FILTER_LIMITS.lines);
    checkVcfFilterLimit("Characters per VCF line", lineEnd - start, VCF_FILTER_LIMITS.lineCharacters);
    if (lineIndex % 1000 === 0) checkVcfFilterCancelled(context);
    processVcfLine(source.slice(start, lineEnd), state);
  }
  for (const newline of source.matchAll(/\r\n?|\n/g)) {
    accept(newline.index);
    start = newline.index + newline[0].length;
  }
  if (start < source.length) accept(source.length);
  checkVcfFilterCancelled(context);
  return finalizeState(state);
}

async function* boundedChunks(chunks, context) {
  let characters = 0;
  for await (const chunk of chunks) {
    const text = String(chunk ?? "");
    checkVcfFilterLimit("Decoded VCF characters", characters += text.length, VCF_FILTER_LIMITS.textCharacters);
    for (let offset = 0; offset < text.length; offset += 65_536) {
      checkVcfFilterCancelled(context);
      if (offset > 0) await context.yieldIfNeeded?.();
      yield text.slice(offset, offset + 65_536);
    }
  }
}

export async function filterVcfChunks(chunks, options = {}, context = {}) {
  checkVcfFilterCancelled(context);
  const state = createState(options);
  let index = 0;
  for await (const { text, endOfLine } of streamTextLineSegments(boundedChunks(chunks, context), {
    maxSegmentCharacters: VCF_FILTER_LIMITS.lineCharacters + 1,
    signal: context.signal
  })) {
    if (!endOfLine) checkVcfFilterLimit("Characters per VCF line", text.length, VCF_FILTER_LIMITS.lineCharacters);
    checkVcfFilterLimit("VCF lines", index + 1, VCF_FILTER_LIMITS.lines);
    if (index % 1000 === 0) {
      checkVcfFilterCancelled(context);
      context.reportProgress?.({ phase: "filtering-vcf", linesProcessed: index });
      await context.yieldIfNeeded?.();
      checkVcfFilterCancelled(context);
    }
    processVcfLine(text, state);
    index += 1;
  }
  checkVcfFilterCancelled(context);
  return finalizeState(state);
}
