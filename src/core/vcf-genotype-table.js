import { exportDelimitedTable } from "./table.js";
import { streamTextLineSegments } from "./compressed-text-reader.js";
import {
  checkVcfExtractorCancelled, checkVcfExtractorLimit, VCF_EXTRACTOR_LIMITS as LIMITS
} from "./vcf-extractor-limits.js";

export const vcfGenotypeTableColumns = [
  { id: "chrom", label: "Chrom", type: "string" },
  { id: "pos", label: "Pos", type: "number" },
  { id: "id", label: "ID", type: "string" },
  { id: "ref", label: "Ref", type: "string" },
  { id: "alt", label: "Alt", type: "string" },
  { id: "sample", label: "Sample", type: "string" },
  { id: "gt", label: "GT", type: "string" },
  { id: "gq", label: "GQ", type: "string" },
  { id: "dp", label: "DP", type: "string" },
  { id: "ad", label: "AD", type: "string" },
  { id: "format", label: "FORMAT", type: "string" },
  { id: "sample_values", label: "Sample values", type: "string" }
];

export const vcfMetadataColumns = [
  { id: "key", label: "Key", type: "string" },
  { id: "id", label: "ID", type: "string" },
  { id: "value", label: "Value", type: "string" },
  { id: "line", label: "Line", type: "string" }
];

export const vcfSampleColumns = [
  { id: "sample", label: "Sample", type: "string" },
  { id: "index", label: "Index", type: "number" }
];

export const vcfInfoTagColumns = [
  { id: "id", label: "ID", type: "string" },
  { id: "number", label: "Number", type: "string" },
  { id: "type", label: "Type", type: "string" },
  { id: "description", label: "Description", type: "string" },
  { id: "source", label: "Source", type: "string" },
  { id: "version", label: "Version", type: "string" },
  { id: "line", label: "Line", type: "string" }
];

export const vcfFormatFieldColumns = [
  { id: "id", label: "ID", type: "string" },
  { id: "number", label: "Number", type: "string" },
  { id: "type", label: "Type", type: "string" },
  { id: "description", label: "Description", type: "string" },
  { id: "line", label: "Line", type: "string" }
];

export const vcfFilterColumns = [
  { id: "id", label: "ID", type: "string" },
  { id: "description", label: "Description", type: "string" },
  { id: "line", label: "Line", type: "string" }
];

export const vcfContigColumns = [
  { id: "id", label: "Chromosome", type: "string" },
  { id: "length", label: "Length", type: "number" },
  { id: "assembly", label: "Assembly", type: "string" },
  { id: "species", label: "Species", type: "string" },
  { id: "taxonomy", label: "Taxonomy", type: "string" },
  { id: "line", label: "Line", type: "string" }
];

export const vcfVariantColumns = [
  { id: "chrom", label: "Chrom", type: "string" },
  { id: "pos", label: "Pos", type: "number" },
  { id: "id", label: "ID", type: "string" },
  { id: "ref", label: "Ref", type: "string" },
  { id: "alt", label: "Alt", type: "string" },
  { id: "qual", label: "Qual", type: "string" },
  { id: "filter", label: "Filter", type: "string" },
  { id: "info", label: "Info", type: "string" }
];

export const vcfSplitInfoBaseColumns = vcfVariantColumns;

const LARGE_REGION_WARNING_SPAN = 5_000_000;
export const VCF_VARIANT_RECORD_INDEX = Symbol("VCF record index");
const VCF_FIXED_HEADER = "#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO";

function parseStructuredValue(value) {
  if (!value.startsWith("<") || !value.endsWith(">")) {
    return {};
  }
  const body = value.slice(1, -1);
  const fields = Object.create(null);
  let key = "";
  let field = "";
  let inKey = true;
  let inQuotes = false;
  let escaped = false;
  const commit = () => {
    if (!key) {
      return;
    }
    const trimmed = field.trim();
    fields[key.trim()] = trimmed.startsWith('"') && trimmed.endsWith('"')
      ? trimmed.slice(1, -1).replace(/\\(["\\])/g, "$1")
      : trimmed;
    key = "";
    field = "";
    inKey = true;
  };
  for (let index = 0; index < body.length; index += 1) {
    const character = body[index];
    if (escaped) {
      field += character;
      escaped = false;
      continue;
    }
    if (inQuotes && character === "\\") {
      field += character;
      escaped = true;
      continue;
    }
    if (character === '"') {
      inQuotes = !inQuotes;
      field += character;
      continue;
    }
    if (!inQuotes && inKey && character === "=") {
      inKey = false;
      continue;
    }
    if (!inQuotes && !inKey && character === ",") {
      commit();
      continue;
    }
    if (inKey) {
      key += character;
    } else {
      field += character;
    }
  }
  commit();
  return fields;
}

function parseMetadataLine(line) {
  const body = line.slice(2);
  const equals = body.indexOf("=");
  if (equals < 0) {
    return { key: body, id: "", value: "", line };
  }
  const key = body.slice(0, equals);
  const value = body.slice(equals + 1);
  return {
    key,
    id: "",
    value,
    line
  };
}

function extractDataType(options) {
  return [
    "metadata",
    "info-tags",
    "format-fields",
    "filters",
    "contigs",
    "samples",
    "variants",
    "split-info-variants",
    "genotypes",
    "region-variants",
    "region-split-info",
    "region-viewer"
  ].includes(options.dataType) ? options.dataType : "info-tags";
}

function normalizeChromosome(value) {
  return String(value ?? "").trim();
}

export const VCF_EXTRACTOR_DEFAULT_MAX_VARIANTS = 500;
export const VCF_EXTRACTOR_MAX_VARIANTS = 10_000;

function positiveInteger(value, label, fallback = null) {
  const text = String(value ?? "").trim();
  if (!text) return fallback;
  const number = /^[+]?\d+(?:\.\d*)?(?:e[+-]?\d+)?$/i.test(text) ? Number(text) : NaN;
  if (!Number.isSafeInteger(number) || number < 1) {
    throw new Error(`${label} must be a positive integer.`);
  }
  return number;
}

export function normalizeVcfExtractorRegion(options = {}) {
  return {
    chromosome: normalizeChromosome(options.chromosome),
    regionStart: positiveInteger(options.regionStart, "Start position"),
    regionEnd: positiveInteger(options.regionEnd, "End position")
  };
}

export function normalizeVcfExtractorMaxVariants(value) {
  return Math.min(VCF_EXTRACTOR_MAX_VARIANTS, positiveInteger(
    value, "Maximum variants to display", VCF_EXTRACTOR_DEFAULT_MAX_VARIANTS
  ));
}

function hasRegionFilter(options) {
  return Boolean(
    options.chromosome || options.regionStart !== null || options.regionEnd !== null
  );
}

function selectedRegionText(options) {
  return hasRegionFilter(options)
    ? `${options.chromosome || "all chromosomes"}:${options.regionStart ?? "start"}-${options.regionEnd ?? "end"} (1-based inclusive)`
    : "not applied";
}

// Record overlap includes the REF anchor and a valid INFO/END span. Breakends
// refer only to their local locus, never the interval to their remote mate.
// VCF specification: https://samtools.github.io/hts-specs/VCFv4.5.pdf
export function isVcfBreakendAllele(allele) {
  return /[\[\]]/.test(allele) || (allele.length > 1 && (allele.startsWith(".") || allele.endsWith(".")));
}

export function genotypeEvidence(gt, alternateCount) {
  const text = String(gt ?? "");
  if (!/^[|/]?(?:\.|[0-9]+)(?:[|/](?:\.|[0-9]+))*$/.test(text)) {
    return { missing: true, alleles: [] };
  }
  const tokens = text.replace(/^[|/]/, "").split(/[|/]/);
  const alleles = tokens.filter((allele) => allele !== ".").map(Number);
  if (alleles.some((allele) => !Number.isSafeInteger(allele) || allele > alternateCount)) {
    return { missing: true, alleles: [] };
  }
  return { missing: alleles.length !== tokens.length, alleles };
}

export function classifyVcfVariant(record) {
  const alts = String(record.alt ?? ".").split(",").filter(Boolean);
  if (alts.length > 1) {
    return "multiallelic";
  }
  const alt = alts[0] ?? "";
  if (!alt || alt === ".") return "no-alt";
  if (alt === "*") return "spanning-deletion";
  if (alt.startsWith("<") || isVcfBreakendAllele(alt)) {
    return "symbolic";
  }
  if (record.ref.length === 1 && alt.length === 1) {
    return "snv";
  }
  if (record.ref.length > 1 && alt.length === record.ref.length) {
    return "mnv";
  }
  if (alt.length > record.ref.length) {
    return "insertion";
  }
  if (alt.length < record.ref.length) {
    return "deletion";
  }
  return "indel";
}

export function vcfRecordEnd(row) {
  const pos = Number(row.pos);
  const refEnd = pos + Math.max(1, String(row.ref ?? "").length) - 1;
  if (String(row.alt ?? "").split(",").some(isVcfBreakendAllele)) return refEnd;
  const endText = parseVcfInfoField(row.info).END;
  const end = /^\d+$/.test(String(endText ?? "")) ? Number(endText) : NaN;
  return Number.isSafeInteger(end) && end >= pos ? Math.max(refEnd, end) : refEnd;
}

function rowInSelectedRegion(row, options) {
  const { chromosome: selectedChrom, regionStart: start, regionEnd: end } = options;
  const pos = Number(row.pos);
  if (start !== null && end !== null && start > end) {
    return false;
  }
  if (selectedChrom && row.chrom !== selectedChrom) {
    return false;
  }
  if (start !== null && vcfRecordEnd(row) < start) {
    return false;
  }
  if (end !== null && pos > end) {
    return false;
  }
  return true;
}

function sanitizeInfoColumnId(tag, usedIds) {
  const base = `info_${String(tag ?? "")
    .trim()
    .replace(/[^A-Za-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "") || "field"}`;
  let id = base;
  let suffix = 2;
  while (usedIds.has(id)) {
    id = `${base}_${suffix}`;
    suffix += 1;
  }
  usedIds.add(id);
  return id;
}

function parseVcfInfoField(info) {
  const text = String(info ?? "");
  if (!text || text === ".") {
    return Object.create(null);
  }
  const values = Object.create(null);
  for (const part of text.split(";")) {
    if (!part) continue;
    const equals = part.indexOf("=");
    if (equals < 0) {
      values[part] = "true";
      continue;
    }
    const key = part.slice(0, equals);
    if (!key) continue;
    const value = part.slice(equals + 1);
    values[key] = value === "." ? "" : value;
  }
  return values;
}

function registerInfoTag(state, tag) {
  if (!tag) return;
  state.infoTagOrder.add(tag);
  checkVcfExtractorLimit("Split-INFO columns", state.infoTagOrder.size, LIMITS.splitInfoColumns);
}

function chargeRetainedCharacters(state, characters) {
  state.retainedCharacters += characters;
  checkVcfExtractorLimit("Retained VCF characters", state.retainedCharacters, LIMITS.retainedCharacters);
}

function makeSplitInfoVariantRow(variantRow, infoValues, columnsByTag) {
  const row = { ...variantRow };
  for (const [tag, columnId] of columnsByTag.entries()) {
    row[columnId] = infoValues[tag] ?? "";
  }
  return row;
}

function parseSelectedSamples(value) {
  return new Set(
    String(value ?? "")
      .split(/[,\n\r\t]+/)
      .map((item) => item.trim())
      .filter(Boolean)
  );
}

function addVcfSelectionWarnings(state, options) {
  const { chromosome: selectedChrom, regionStart: start, regionEnd: end } = options;
  const regionDataType = state.regionSelection || state.projectViewer;
  if (regionDataType && start !== null && end !== null && start > end) {
    state.warnings.push("Region start is greater than region end; no region rows were selected.");
  }
  if (regionDataType && start !== null && end !== null && end - start + 1 > LARGE_REGION_WARNING_SPAN) {
    state.warnings.push(`Requested region spans ${(end - start + 1).toLocaleString()} bp; paste/upload mode must scan the supplied VCF and large regions can produce large outputs.`);
  }
  if (regionDataType && selectedChrom && state.contigRows.length > 0 && !state.contigRows.some((row) => row.id === selectedChrom)) {
    const examples = state.contigRows.slice(0, 6).map((row) => row.id).join(", ");
    state.warnings.push(`Requested contig "${selectedChrom}" was not found in the VCF header. Header contigs include: ${examples}.`);
  }
  if (state.dataType === "genotypes" && state.samples.length === 0) {
    state.warnings.push("No samples were detected in the VCF header, so genotype rows cannot be produced.");
  }
  if (state.dataType === "genotypes") {
    const selectedSamples = state.selectedSamples;
    const missingSamples = [...selectedSamples].filter((sample) => !state.samples.includes(sample));
    if (missingSamples.length > 0) {
      state.warnings.push(`Selected sample(s) not found in the VCF header: ${missingSamples.slice(0, 6).join(", ")}.`);
    }
  }
  if (regionDataType && selectedChrom && state.contigRows.length === 0 && state.observedChromosomes.size > 0) {
    const observedChroms = [...state.observedChromosomes];
    if (!observedChroms.includes(selectedChrom)) {
      state.warnings.push(`Requested contig "${selectedChrom}" was not found in the scanned variant records. Observed contigs include: ${observedChroms.slice(0, 6).join(", ")}.`);
    }
  }
}

function createVcfExtractionState(options = {}) {
  const dataType = extractDataType(options);
  return {
    dataType,
    retainsRows: options.materializeRows !== false,
    projectViewer: options.projectViewer === true,
    regionSelection: ["genotypes", "region-variants", "region-split-info", "region-viewer"].includes(dataType),
    variantSelection: ["variants", "split-info-variants", "region-variants", "region-split-info", "region-viewer"].includes(dataType),
    splitInfo: ["split-info-variants", "region-split-info"].includes(dataType),
    selectedSamples: dataType === "genotypes" ? parseSelectedSamples(options.sampleNames) : new Set(),
    selectedSampleIndexes: [],
    observedChromosomes: new Set(),
    scannedVariants: 0,
    matchedVariants: 0,
    matchedSampleRows: 0,
    keptSampleRows: 0,
    viewerMatchedVariants: 0,
    viewerProjectionRows: [],
    genotypeRows: [],
    retainedCharacters: 0,
    shortDataLines: 0,
    invalidPositions: 0,
    firstInvalidPositionLine: null,
    invalidSampleRecords: 0,
    firstInvalidSampleLine: null,
    hasColumnHeader: false,
    warnings: [],
    metadataRows: [],
    infoRows: [],
    formatRows: [],
    filterRows: [],
    contigRows: [],
    variantRows: [],
    variantInfoValues: [],
    infoTagOrder: new Set(),
    samples: []
  };
}

function processVcfLine(state, line, options, lineNumber) {
  checkVcfExtractorLimit("VCF input lines", lineNumber, LIMITS.lines);
  checkVcfExtractorLimit("Characters per VCF line", line.length, LIMITS.lineCharacters);
  if (!line) return;
  if (line.startsWith("##")) {
    checkVcfExtractorLimit("VCF metadata lines", state.metadataRows.length + 1, LIMITS.metadataLines);
    const metadata = parseMetadataLine(line);
    const fields = parseStructuredValue(metadata.value);
    metadata.id = fields.ID ?? "";
    state.metadataRows.push(metadata);
    if (metadata.key === "INFO") {
      state.infoRows.push({
        id: fields.ID ?? metadata.id,
        number: fields.Number ?? "",
        type: fields.Type ?? "",
        description: fields.Description ?? "",
        source: fields.Source ?? "",
        version: fields.Version ?? "",
        line
      });
      const infoId = fields.ID ?? metadata.id;
      if (state.splitInfo && state.retainsRows) registerInfoTag(state, infoId);
    } else if (metadata.key === "FORMAT") {
      state.formatRows.push({
        id: fields.ID ?? metadata.id,
        number: fields.Number ?? "",
        type: fields.Type ?? "",
        description: fields.Description ?? "",
        line
      });
    } else if (metadata.key === "FILTER") {
      state.filterRows.push({
        id: fields.ID ?? metadata.id,
        description: fields.Description ?? "",
        line
      });
    } else if (metadata.key === "contig") {
      state.contigRows.push({
        id: fields.ID ?? metadata.id,
        length: fields.length ? Number(fields.length) : "",
        assembly: fields.assembly ?? "",
        species: fields.species ?? "",
        taxonomy: fields.taxonomy ?? "",
        line
      });
    }
    return;
  }
  if (line.startsWith("#CHROM")) {
    const headerFields = line.split("\t");
    if (state.hasColumnHeader || headerFields.slice(0, 8).join("\t") !== VCF_FIXED_HEADER ||
      (headerFields.length !== 8 && (headerFields[8] !== "FORMAT" || headerFields.length < 10))) {
      throw new Error(`Invalid or duplicate VCF #CHROM column header at line ${lineNumber}.`);
    }
    state.samples = headerFields.slice(9);
    checkVcfExtractorLimit("VCF samples", state.samples.length, LIMITS.samples);
    if (state.samples.some((name) => !name.trim()) || new Set(state.samples).size !== state.samples.length) {
      throw new Error(`VCF sample names at line ${lineNumber} must be nonempty and unique.`);
    }
    state.selectedSampleIndexes = state.samples.flatMap((name, index) =>
      !state.selectedSamples.size || state.selectedSamples.has(name) ? [index] : []
    );
    state.hasColumnHeader = true;
    return;
  }
  if (line.startsWith("#")) {
    return;
  }
  const fields = line.split("\t");
  if (fields.length < 8) {
    state.shortDataLines += 1;
    return;
  }
  // POS 0 and reference length + 1 may denote telomeres (VCF 4.5 §1.6.1).
  const pos = /^\d+$/.test(fields[1]) ? Number(fields[1]) : NaN;
  if (!Number.isSafeInteger(pos)) {
    state.invalidPositions += 1;
    state.firstInvalidPositionLine ??= lineNumber;
    return;
  }
  state.scannedVariants += 1;
  if (state.regionSelection || state.projectViewer) state.observedChromosomes.add(fields[0]);
  if (!state.variantSelection && state.dataType !== "genotypes" && !state.projectViewer) return;
  const infoValues = state.splitInfo && state.retainsRows ? parseVcfInfoField(fields[7]) : null;
  if (infoValues) for (const tag of Object.keys(infoValues)) registerInfoTag(state, tag);
  const variantRow = {
    chrom: fields[0],
    pos,
    id: fields[2],
    ref: fields[3],
    alt: fields[4],
    qual: fields[5],
    filter: fields[6],
    info: fields[7]
  };
  const inRegion = (state.regionSelection || state.projectViewer) ? rowInSelectedRegion(variantRow, options) : true;
  if (state.projectViewer && inRegion && ++state.viewerMatchedVariants <= options.maxVariants) {
    chargeRetainedCharacters(state, fields.slice(0, 8).join("\t").length);
    state.viewerProjectionRows.push(variantRow);
  }
  if (state.regionSelection && !inRegion) return;
  if (state.variantSelection) {
    state.matchedVariants += 1;
    if (state.retainsRows && state.matchedVariants <= options.maxVariants) {
      chargeRetainedCharacters(state, fields.slice(0, 8).join("\t").length);
      state.variantRows.push(variantRow);
      if (infoValues) state.variantInfoValues.push(infoValues);
    }
    return;
  }
  if (state.dataType !== "genotypes") return;
  const formatKeys = fields[8]?.split(":") ?? [];
  if (state.samples.length === 0 || fields.length !== state.samples.length + 9 ||
    formatKeys.some((key) => !key || key === ".") || new Set(formatKeys).size !== formatKeys.length) {
    state.invalidSampleRecords += 1;
    state.firstInvalidSampleLine ??= lineNumber;
    return;
  }
  const sampleCount = state.selectedSampleIndexes.length;
  if (!sampleCount) return;
  state.matchedVariants += 1;
  state.matchedSampleRows += sampleCount;
  if (state.matchedVariants > options.maxVariants) return;
  state.keptSampleRows += sampleCount;
  if (!state.retainsRows) return;
  checkVcfExtractorLimit("VCF genotype table cells",
    (state.genotypeRows.length + sampleCount) * vcfGenotypeTableColumns.length, LIMITS.tableCells);
  const fixedCharacters = fields.slice(0, 9).join("\t").length;
  for (const sampleIndex of state.selectedSampleIndexes) {
    const sampleField = fields[sampleIndex + 9];
    chargeRetainedCharacters(state, fixedCharacters + state.samples[sampleIndex].length + 2 * sampleField.length);
    const values = sampleField.split(":");
    const valueByKey = Object.fromEntries(formatKeys.map((key, index) => {
      const value = values[index] ?? "";
      return [key, key === "GT" ? value : (value === "." ? "" : value)];
    }));
    const genotypeRow = {
      chrom: fields[0],
      pos,
      id: fields[2],
      ref: fields[3],
      alt: fields[4],
      info: fields[7],
      sample: state.samples[sampleIndex],
      gt: valueByKey.GT ?? "",
      gq: valueByKey.GQ ?? "",
      dp: valueByKey.DP ?? "",
      ad: valueByKey.AD ?? "",
      format: fields[8],
      sample_values: sampleField
    };
    Object.defineProperties(genotypeRow, {
      [VCF_VARIANT_RECORD_INDEX]: { value: state.scannedVariants },
      qual: { value: fields[5] },
      filter: { value: fields[6] }
    });
    state.genotypeRows.push(genotypeRow);
  }
}

function finalizeVcfExtractionState(state, options = {}) {
  if (state.shortDataLines) {
    state.warnings.push(`Skipped ${state.shortDataLines.toLocaleString("en-US")} VCF data lines with fewer than 8 fixed fields.`);
  }
  if (state.invalidPositions) {
    state.warnings.push(
      `Skipped ${state.invalidPositions.toLocaleString("en-US")} VCF records with invalid POS values; first at line ${state.firstInvalidPositionLine.toLocaleString("en-US")}. POS must be a non-negative safe integer written in decimal digits.`
    );
  }
  if (state.invalidSampleRecords) {
    state.warnings.push(
      `Skipped genotype extraction for ${state.invalidSampleRecords.toLocaleString("en-US")} VCF records with missing or inconsistent FORMAT/sample columns; first at line ${state.firstInvalidSampleLine.toLocaleString("en-US")}.`
    );
  }
  addVcfSelectionWarnings(state, options);
  const sampleRows = state.retainsRows && state.dataType === "samples"
    ? state.samples.map((sample, index) => ({ sample, index: index + 1 }))
    : [];
  const maxVariants = options.maxVariants;
  const resultVariants = Math.min(maxVariants, state.matchedVariants);
  if (state.matchedVariants > maxVariants) {
    state.warnings.push(
      `The maximum variants setting kept ${maxVariants.toLocaleString("en-US")} records; ${(state.matchedVariants - maxVariants).toLocaleString("en-US")} additional matching variant records were omitted.`
    );
  }
  if (state.viewerMatchedVariants > maxVariants) {
    state.warnings.push(`The variant viewer kept ${maxVariants.toLocaleString("en-US")} records; ${(state.viewerMatchedVariants - maxVariants).toLocaleString("en-US")} additional matching viewer records were omitted.`);
  }
  const infoColumnUsedIds = new Set(vcfSplitInfoBaseColumns.map((column) => column.id));
  const infoColumnsByTag = new Map([...state.infoTagOrder].map((tag) => [tag, sanitizeInfoColumnId(tag, infoColumnUsedIds)]));
  const splitInfoColumns = [
    ...vcfSplitInfoBaseColumns,
    ...[...state.infoTagOrder].map((tag) => ({
      id: infoColumnsByTag.get(tag),
      label: `INFO ${tag}`,
      type: "string"
    }))
  ];
  if (state.splitInfo) {
    checkVcfExtractorLimit("Split-INFO table cells",
      state.variantRows.length * splitInfoColumns.length, LIMITS.tableCells);
  }
  const variantRows = state.splitInfo
    ? state.variantRows.map((row, index) => makeSplitInfoVariantRow(row, state.variantInfoValues[index] ?? {}, infoColumnsByTag))
    : state.variantRows;
  const metadataRowsByType = {
    metadata: state.metadataRows,
    "info-tags": state.infoRows,
    "format-fields": state.formatRows,
    filters: state.filterRows,
    contigs: state.contigRows
  };
  const selectedRows = !state.retainsRows ? [] : state.variantSelection ? variantRows
    : state.dataType === "genotypes" ? state.genotypeRows
    : state.dataType === "samples" ? sampleRows
    : metadataRowsByType[state.dataType] ?? [];
  const selectedRowCount = state.variantSelection ? resultVariants
    : state.dataType === "genotypes" ? state.keptSampleRows
    : state.dataType === "samples" ? state.samples.length
    : metadataRowsByType[state.dataType]?.length ?? 0;
  const columnsByType = {
    metadata: vcfMetadataColumns,
    "info-tags": vcfInfoTagColumns,
    "format-fields": vcfFormatFieldColumns,
    filters: vcfFilterColumns,
    contigs: vcfContigColumns,
    samples: vcfSampleColumns,
    variants: vcfVariantColumns,
    "split-info-variants": splitInfoColumns,
    genotypes: vcfGenotypeTableColumns,
    "region-variants": vcfVariantColumns,
    "region-split-info": splitInfoColumns,
    "region-viewer": vcfVariantColumns
  };
  const columns = columnsByType[state.dataType] ?? vcfMetadataColumns;
  const regionText = state.regionSelection
    ? selectedRegionText(options)
    : "not applied";
  const report = [
    "VCF extractor",
    "",
    `Metadata lines: ${state.metadataRows.length}`,
    `INFO tag definitions: ${state.infoRows.length}`,
    `FORMAT field definitions: ${state.formatRows.length}`,
    `FILTER definitions: ${state.filterRows.length}`,
    `Contigs/chromosomes: ${state.contigRows.length}`,
    `Samples: ${state.samples.length}`,
    `Variant records scanned: ${state.scannedVariants}`,
    ...(state.variantSelection || state.dataType === "genotypes" ? [`Matching variant records: ${state.matchedVariants}`] : []),
    ...(state.dataType === "genotypes" ? [`Matching sample rows: ${state.matchedSampleRows}`] : []),
    `Selected data: ${state.dataType}`,
    `Selected region: ${regionText}`,
    "Overlap scope: local record span including the REF anchor and valid INFO/END; breakend mate loci and uncertainty intervals are not included.",
    `Result rows: ${selectedRowCount}`
  ].join("\n");
  return {
    rows: selectedRows, selectedRowCount, viewerProjectionRows: state.viewerProjectionRows,
    contigLengths: new Map(state.contigRows.filter(row => Number.isSafeInteger(row.length) && row.length > 0)
      .map(row => [row.id, row.length])),
    report, warnings: state.warnings, columns, dataType: state.dataType
  };
}

function extractionOptions(options) {
  return {
    ...options, ...normalizeVcfExtractorRegion(options),
    maxVariants: normalizeVcfExtractorMaxVariants(options.maxVariants)
  };
}

export function extractVcfData(input, options = {}, context = {}) {
  options = extractionOptions(options);
  const state = createVcfExtractionState(options);
  const text = String(input ?? "");
  checkVcfExtractorLimit("Decoded VCF characters", text.length, LIMITS.textCharacters);
  let start = 0;
  let lineIndex = 0;
  for (const newline of text.matchAll(/\r\n?|\n/g)) {
    if (lineIndex % 1000 === 0) checkVcfExtractorCancelled(context);
    processVcfLine(state, text.slice(start, newline.index), options, ++lineIndex);
    start = newline.index + newline[0].length;
  }
  if (start < text.length) processVcfLine(state, text.slice(start), options, ++lineIndex);
  checkVcfExtractorCancelled(context);
  return finalizeVcfExtractionState(state, options);
}

async function* boundedVcfChunks(chunks, context) {
  let characters = 0;
  for await (const raw of chunks) {
    const text = String(raw ?? "");
    characters += text.length;
    checkVcfExtractorLimit("Decoded VCF characters", characters, LIMITS.textCharacters);
    for (let offset = 0; offset < text.length; offset += 65_536) {
      checkVcfExtractorCancelled(context);
      if (offset > 0) await context.yieldIfNeeded?.();
      yield text.slice(offset, offset + 65_536);
    }
  }
}

export async function extractVcfDataFromChunks(chunks, options = {}, context = {}) {
  options = extractionOptions(options);
  const state = createVcfExtractionState(options);
  let lineIndex = 0;
  for await (const { text, endOfLine } of streamTextLineSegments(boundedVcfChunks(chunks, context), {
    signal: context.signal, maxSegmentCharacters: LIMITS.lineCharacters + 1
  })) {
    if (!endOfLine) checkVcfExtractorLimit("Characters per VCF line", text.length, LIMITS.lineCharacters);
    if (lineIndex % 1000 === 0) {
      checkVcfExtractorCancelled(context);
      context.reportProgress?.({ phase: "parsing-vcf", linesProcessed: lineIndex });
      await context.yieldIfNeeded?.();
    }
    processVcfLine(state, text, options, ++lineIndex);
  }
  checkVcfExtractorCancelled(context);
  return finalizeVcfExtractionState(state, options);
}

export function extractVcfGenotypeTable(input) {
  return extractVcfData(input, { dataType: "genotypes" });
}

export function makeVcfGenotypeTableTsv(rows, columns = vcfGenotypeTableColumns) {
  return exportDelimitedTable(columns.map((column) => ({ ...column, label: column.id })), rows, "\t");
}
