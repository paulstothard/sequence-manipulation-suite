import {
  extractVcfDataFromChunks,
  isVcfBreakendAllele,
  normalizeVcfExtractorMaxVariants,
  normalizeVcfExtractorRegion,
  vcfRecordEnd,
  VCF_VARIANT_RECORD_INDEX,
  makeVcfGenotypeTableTsv,
  vcfGenotypeTableColumns
} from "../../core/vcf-genotype-table.js";
import { VCF_EXTRACTOR_LIMITS as LIMITS, checkVcfExtractorCancelled, checkVcfExtractorLimit } from "../../core/vcf-extractor-limits.js";
import { BCFTOOLS_VERSION } from "../../core/indexed-genomics/biowasm-hts.js";
import { streamTextFileChunks } from "../../core/compressed-text-reader.js";
import { makeDnaViewerData, makeDnaViewerStream } from "../../core/dna-viewer-data.js";
import {
  hasIndexedVcfInputs,
  makeVcfTextFromIndexedRegion,
  readIndexedVcfRegion
} from "../../core/indexed-genomics/indexed-vcf-reader.js";
import { makeTableStream, makeTextStream, makeToolResult } from "../../core/workflow.js";
import { normalizeReferenceGenomeMode, readOptionalReferenceGenomeRegion } from "../../core/optional-reference-genome.js";

const OUTPUT_FORMATS = new Set(["tsv", "xlsx", "report", "interactive-viewer"]);
const SOURCE_MODES = new Set(["paste-upload", "indexed-vcf"]);
const INDEXED_REGION_DATA_TYPES = new Set(["genotypes", "region-variants", "region-split-info", "region-viewer"]);
export const VCF_GENOTYPE_VIEWER_MAX_REGION_SPAN = 1000000;
export const VCF_GENOTYPE_VIEWER_MAX_RECORDS = 12;

function normalizeOutputFormat(value, dataType = "") {
  if (dataType === "region-viewer") {
    return "interactive-viewer";
  }
  return OUTPUT_FORMATS.has(value) ? value : "tsv";
}

function normalizeSourceMode(value, options = {}) {
  if (SOURCE_MODES.has(value)) {
    return value;
  }
  return hasIndexedVcfInputs(options) ? "indexed-vcf" : "paste-upload";
}

function isInteractiveViewerFormat(value) {
  return value === "interactive-viewer";
}

function isRegionDataType(value) {
  return INDEXED_REGION_DATA_TYPES.has(value);
}

function variantKey(row) {
  return [row.chrom, row.pos, row.id, row.ref, row.alt].join("\u0001");
}

// VCF structural symbolic identifiers may include colon-separated subtypes.
const STRUCTURAL_VARIANT_TYPES = new Map([
  ["DEL", "deletion"], ["INS", "insertion"], ["DUP", "duplication"],
  ["INV", "inversion"], ["CNV", "copy-number variant"], ["BND", "breakend"]
]);

// A categorical palette: adapted from genome-loom's Okabe–Ito and Tol
// Bright schemes, with added shades for VCF's larger class set and Canvas
// light/dark contrast. Text labels remain the primary identification.
const VCF_FEATURE_COLORS = new Map([
  ["SNV", "#0072b2"], ["MNV", "#24889a"], ["insertion", "#008366"],
  ["deletion", "#d55e00"], ["indel", "#a16c00"], ["multi-allelic", "#8052bd"],
  ["duplication", "#667a22"], ["inversion", "#b3479b"], ["copy-number variant", "#95613d"],
  ["breakend", "#4b67ce"], ["spanning deletion", "#b14771"], ["no alternate allele", "#647384"],
  ["unspecified alternate allele", "#8a6790"], ["symbolic allele", "#657965"]
]);

function classifyVariant(row) {
  const ref = String(row.ref ?? "");
  const alts = String(row.alt ?? "").split(",");
  if (alts.length > 1) return "multi-allelic";
  const alt = alts[0] ?? "";
  if (!alt || alt === ".") return "no alternate allele";
  if (alt === "*") return "spanning deletion";
  if (isVcfBreakendAllele(alt)) return "breakend";
  const symbolic = alt.match(/^<([^:>]+)(?::[^>]+)?>$/)?.[1];
  if (symbolic === "NON_REF" || symbolic === "*") return "unspecified alternate allele";
  if (symbolic) return STRUCTURAL_VARIANT_TYPES.get(symbolic) ?? "symbolic allele";
  if (ref.length === 1 && alt.length === 1) return "SNV";
  if (ref.length === alt.length) return "MNV";
  if (ref.length < alt.length) return "insertion";
  if (ref.length > alt.length) return "deletion";
  return "indel";
}

function makeVariantLabel(row) {
  const id = row.id && row.id !== "." ? row.id : `${row.chrom}:${row.pos}`;
  return `${id} ${row.ref}>${row.alt}`;
}

function makeVariantViewerRows(result, warnings) {
  if (result.dataType !== "genotypes") {
    return result.rows.map((row) => ({
      ...row,
      sampleGenotypes: ""
    }));
  }

  const grouped = new Map();
  for (const row of result.rows) {
    const key = row[VCF_VARIANT_RECORD_INDEX] ?? variantKey(row);
    if (!grouped.has(key)) {
      grouped.set(key, {
        chrom: row.chrom,
        pos: row.pos,
        id: row.id,
        ref: row.ref,
        alt: row.alt,
        info: row.info,
        qual: row.qual,
        filter: row.filter,
        sampleGenotypes: [],
        omittedSamples: 0
      });
    }
    const variant = grouped.get(key);
    if (variant.sampleGenotypes.length >= LIMITS.viewerSamplesPerVariant) {
      variant.omittedSamples += 1;
      continue;
    }
    const parts = [
      `${row.sample || "sample"}=${row.gt || "."}`,
      row.dp ? `DP ${row.dp}` : "",
      row.gq ? `GQ ${row.gq}` : ""
    ].filter(Boolean);
    variant.sampleGenotypes.push(parts.join(" "));
  }

  const rows = Array.from(grouped.values());
  if (rows.some(row => row.omittedSamples > 0)) {
    warnings.push(`Variant viewer shows the first ${LIMITS.viewerSamplesPerVariant} sample rows per variant. Use the genotype table for the selected sample set.`);
  }
  return rows.map(({ sampleGenotypes, omittedSamples, ...row }) => ({
    ...row,
    sampleGenotypes: [...sampleGenotypes, ...(omittedSamples ? [`${omittedSamples} more sample rows omitted`] : [])].join("; ")
  }));
}

function differsFromSuppliedReference(row, start, end, sequence) {
  const pos = Number(row.pos);
  const ref = String(row.ref ?? "").toUpperCase();
  for (let i = Math.max(0, start - pos); i < Math.min(ref.length, end - pos + 1); i += 1) {
    const actual = sequence[pos + i - start];
    if ("ACGT".includes(ref[i]) && "ACGT".includes(actual) && ref[i] !== actual) return true;
  }
  return false;
}

async function makeVcfViewerData(result, options, warnings, context = {}) {
  const rows = makeVariantViewerRows(result, warnings)
    .filter((row) => row.chrom && Number.isFinite(Number(row.pos)));
  const { chromosome: selectedChromosome, regionStart, regionEnd } = options;
  const rowsByChrom = new Map();
  let outside = 0;
  let mismatches = 0;
  let firstMismatch = "";

  for (const row of rows) {
    const declaredLength = result.contigLengths?.get(row.chrom);
    if (row.pos < 1 || (declaredLength && row.pos > declaredLength)) {
      outside += 1;
      continue;
    }
    if (!rowsByChrom.has(row.chrom)) rowsByChrom.set(row.chrom, []);
    rowsByChrom.get(row.chrom).push(row);
  }

  const records = [];
  for (const [chrom, chromRows] of rowsByChrom) {
    checkVcfExtractorCancelled(context);
    if (records.length >= VCF_GENOTYPE_VIEWER_MAX_RECORDS) {
      warnings.push(`Variant viewer was limited to ${VCF_GENOTYPE_VIEWER_MAX_RECORDS} contigs/chromosomes. Use the table for the full set.`);
      break;
    }
    const positions = chromRows.map((row) => Number(row.pos)).filter(Number.isFinite);
    const start = selectedChromosome === chrom && regionStart !== null
      ? regionStart
      : Math.min(...positions);
    const requestedEnd = selectedChromosome === chrom && regionEnd !== null
      ? regionEnd
      : Math.max(...chromRows.map(vcfRecordEnd));
    const declaredLength = result.contigLengths?.get(chrom);
    const end = Math.min(requestedEnd, declaredLength ?? Number.MAX_SAFE_INTEGER);
    const span = end - start + 1;
    if (!Number.isFinite(span) || span <= 0) {
      continue;
    }
    if (span > VCF_GENOTYPE_VIEWER_MAX_REGION_SPAN) {
      warnings.push(
        `Skipped ${chrom} in the variant viewer because the displayed span would be ${span.toLocaleString()} bp. Select a smaller genotype region or use the table output.`
      );
      continue;
    }
    const referenceRegion = await readOptionalReferenceGenomeRegion(options, {
      seqid: chrom,
      start,
      end,
      label: `${chrom}:${start}-${end}`
    }, context);
    checkVcfExtractorCancelled(context);
    const referenceSequence = String(referenceRegion?.sequence ?? "").toUpperCase();
    if (referenceRegion?.warnings?.length) {
      warnings.push(...referenceRegion.warnings);
    }
    const hasReferenceSequence = referenceSequence.length === span;
    if (referenceSequence && !hasReferenceSequence) {
      warnings.push(`Reference genome sequence for ${chrom}:${start}-${end} was ${referenceSequence.length.toLocaleString()} bp; expected ${span.toLocaleString()} bp, so placeholder bases were used in the variant viewer.`);
    }

    const items = chromRows
      .map((row) => {
        const pos = Number(row.pos);
        const refLength = vcfRecordEnd(row) - pos + 1;
        const localStart = pos - start + 1;
        const localEnd = localStart + refLength - 1;
        if (localEnd < 1 || localStart > span) return null;
        if (hasReferenceSequence && differsFromSuppliedReference(row, start, end, referenceSequence)) {
          mismatches += 1;
          firstMismatch ||= `${chrom}:${pos}`;
        }
        const type = classifyVariant(row);
        return {
          start: Math.max(1, localStart),
          end: Math.min(span, localEnd),
          length: refLength,
          label: makeVariantLabel(row),
          name: makeVariantLabel(row),
          type,
          color: VCF_FEATURE_COLORS.get(type),
          genomicPosition: pos,
          genomicCoordinates: `${chrom}:${pos}-${pos + refLength - 1}`,
          variantId: row.id && row.id !== "." ? row.id : "",
          refAllele: row.ref,
          altAllele: row.alt,
          filter: row.filter,
          qual: row.qual,
          info: row.info,
          sampleGenotypes: row.sampleGenotypes
        };
      })
      .filter(Boolean)
      .sort((left, right) => left.start - right.start || left.end - right.end);

    if (items.length === 0) {
      continue;
    }
    records.push({
      id: `vcf-${chrom}-${start}-${end}`,
      title: `${chrom}:${start}-${end} VCF variants`,
      sequence: hasReferenceSequence ? referenceSequence : "N".repeat(span),
      length: span,
      topology: "linear",
      windowRelativeCoordinates: true,
      referenceSequenceUnavailable: !hasReferenceSequence,
      hideSequenceInterpretationControls: !hasReferenceSequence,
      showSecondStrandDefault: false,
      showForwardTranslationsDefault: false,
      showReverseTranslationsDefault: false,
      tracks: [
        {
          id: "vcf-variants",
          type: "features",
          label: "Variant sites",
          axisLabel: "Variants",
          layout: "stacked-intervals",
          featureOpacity: 0.78,
          focusOnSelect: true,
          focusFlankBp: 150,
          items
        }
      ]
    });
  }

  if (outside) {
    warnings.push(`The viewer omitted ${outside} VCF records anchored outside the displayed reference bases; the table can retain their source coordinates.`);
  }
  if (mismatches) {
    warnings.push(`${mismatches} displayed VCF record(s) have REF evidence that disagrees with the supplied reference at comparable bases; first record ${firstMismatch}. The original VCF and supplied sequence are unchanged.`);
  }
  if (records.length > 0) {
    if (!records.some((record) => !record.hideSequenceInterpretationControls)) {
      warnings.push("Variant viewer uses placeholder N bases because VCF input does not contain the reference sequence. Provide a reference genome in Options to show real bases; variant selection details show true genomic coordinates and alleles.");
    }
  }

  return makeDnaViewerData(records, {
    title: "VCF variant viewer",
    layout: "linear"
  });
}

function indexedRegionReaderDetail(engineLabel) {
  if (engineLabel.startsWith("bcftools")) return ` with BCFtools ${BCFTOOLS_VERSION} via local BioWasm`;
  return engineLabel && engineLabel !== "none" ? ` with ${engineLabel}` : "";
}

export async function runVcfGenotypeTable(input, options = {}, context = {}) {
  context.reportProgress?.({ phase: "parsing-input", progress: 0.05 });
  checkVcfExtractorCancelled(context);
  await context.yieldIfNeeded?.();

  options = {
    ...options, ...normalizeVcfExtractorRegion(options),
    maxVariants: normalizeVcfExtractorMaxVariants(options.maxVariants)
  };
  let effectiveInput = input;
  let indexedWarnings = [];
  let indexedEngineLabel = "";
  let indexedQuery = null;
  const sourceMode = normalizeSourceMode(options.vcfSourceMode, options);
  const useIndexedVcf = sourceMode === "indexed-vcf";
  const dataType = options.dataType ?? (useIndexedVcf ? "region-variants" : "info-tags");
  const scanFile = useIndexedVcf ? null : options.vcfInputFile?.stream ? options.vcfInputFile : null;
  if (sourceMode === "indexed-vcf" && !hasIndexedVcfInputs(options)) {
    throw new Error("Indexed VCF mode requires a bgzip-compressed VCF.GZ file and its matching TBI or CSI index.");
  }
  if (useIndexedVcf && !isRegionDataType(dataType)) {
    throw new Error("Indexed VCF mode is for bounded region tasks. Choose variants in region, sample genotypes in region, or the variant region viewer output.");
  }
  checkVcfExtractorLimit("VCF scan or index file bytes",
    (useIndexedVcf ? options.indexFile : scanFile)?.size ?? 0, LIMITS.scanFileBytes);
  if (useIndexedVcf) {
    const indexedRegion = await readIndexedVcfRegion({
      ...options,
      indexedVcfLimits: { records: LIMITS.indexedRecords, textCharacters: LIMITS.textCharacters }
    }, context);
    effectiveInput = makeVcfTextFromIndexedRegion(indexedRegion);
    indexedWarnings = indexedRegion.warnings;
    indexedEngineLabel = indexedRegion.engineLabel || indexedRegion.engine || "";
    indexedQuery = indexedRegion.query;
    if (!effectiveInput.trim()) {
      indexedWarnings = [
        ...indexedWarnings,
        "Indexed VCF query returned no header or variant lines for the requested region."
      ];
    }
  }

  const outputFormat = normalizeOutputFormat(options.outputFormat, dataType);
  const requested = options.requestedOutputStreams ?? [];
  const validStreams = ["primary", "warnings", "report", "table", "viewer"];
  if (!Array.isArray(requested) || requested.some((id) => !validStreams.includes(id))) {
    throw new Error("Invalid requested output streams for VCF Extractor.");
  }
  const wanted = new Set(requested);
  if (outputFormat === "report") wanted.add("report");
  if (outputFormat === "tsv" || outputFormat === "xlsx") wanted.add("table");
  if (isInteractiveViewerFormat(outputFormat)) wanted.add("viewer");
  const viewerCompatibleDataTypes = ["variants", "genotypes", "region-variants", "region-viewer"];
  const projectViewer = wanted.has("viewer") && !viewerCompatibleDataTypes.includes(dataType);
  const materializeRows = wanted.has("table") || (wanted.has("viewer") && !projectViewer);
  const effectiveOptions = { ...options, dataType, materializeRows, projectViewer };
  const result = scanFile
    ? await extractVcfDataFromChunks(
        streamTextFileChunks(scanFile, {
          signal: context.signal,
          maxDecodedBytes: LIMITS.decodedBytes,
          onProgress: (detail) => context.reportProgress?.({
            ...detail,
            phase: detail.phase === "decompressing-text" ? "decompressing-vcf" : "reading-vcf"
          })
        }),
        effectiveOptions,
        context
      )
    : await extractVcfDataFromChunks([effectiveInput], effectiveOptions, context);
  if (indexedWarnings.length > 0) {
    result.warnings.push(...indexedWarnings);
  }
  if (useIndexedVcf) {
    result.report = [
      result.report,
      "",
      "Indexed VCF query:",
      indexedEngineLabel ? `- Reader: ${indexedEngineLabel}` : "",
      ...indexedWarnings.map((warning) => `- ${warning}`)
    ].filter(Boolean).join("\n");
  }

  context.reportProgress?.({ phase: "building-output", progress: 0.75 });
  checkVcfExtractorCancelled(context);
  await context.yieldIfNeeded?.();

  const columns = result.columns ?? vcfGenotypeTableColumns;
  const viewer = wanted.has("viewer")
    ? await makeVcfViewerData(projectViewer ? { rows: result.viewerProjectionRows, dataType: "region-variants", contigLengths: result.contigLengths } : result,
        effectiveOptions, result.warnings, context)
    : null;
  const referenceMode = viewer ? normalizeReferenceGenomeMode(options.referenceGenomeMode) : "none";
  const keptReferenceRecords = viewer?.records.filter(record => !record.hideSequenceInterpretationControls).length ?? 0;
  const notes = [
    useIndexedVcf
      ? `Indexed mode examines only the requested region${indexedRegionReaderDetail(indexedEngineLabel)}; counts are not whole-file totals.`
      : "Paste/upload mode scans the supplied VCF; a result cap limits retained variant records, not the scan.",
    ...(isRegionDataType(result.dataType) || projectViewer ? [
      "Region coordinates are 1-based and inclusive. Selection uses local REF/INFO END overlap, including the anchor, not remote breakend mates or uncertainty intervals."
    ] : []),
    ...(["variants", "split-info-variants", "region-variants", "region-split-info", "region-viewer", "genotypes"].includes(result.dataType) ? [
      "Extracts existing VCF values as supplied; INFO values such as AC and AF are not recalculated from selected samples."
    ] : []),
    ...(result.dataType === "genotypes" ? [
      "One row per selected sample per retained record, in header order. GT retains allele indexes and phase/missing markers; Sample values preserves the original field. Missing named DP, GQ and AD cells are blank."
    ] : []),
    ...(result.dataType.includes("split-info") ? [
      "Split INFO keeps the source INFO field, renders a present flag as true, and leaves absent or missing tag cells blank."
    ] : []),
    ...(viewer ? [
      `Viewer coordinates within each displayed sequence start at 1; selection details retain source coordinates. Supplied reference bases were used for ${keptReferenceRecords} of ${viewer.records.length} displayed sequences.`,
      "Without reference bases, the viewer uses N placeholders. With a reference it checks comparable displayed A/C/G/T alleles; this does not validate the complete VCF or its reference build."
    ] : [])
  ];
  if (wanted.has("report") || outputFormat === "xlsx") {
    result.report += ["", "", "Interpretation:", ...notes.map(note => `- ${note}`)].join("\n");
  }
  const output = outputFormat === "tsv"
    ? makeVcfGenotypeTableTsv(result.rows, columns)
    : isInteractiveViewerFormat(outputFormat)
      ? JSON.stringify(viewer, null, 2)
      : result.report;

  checkVcfExtractorLimit("Materialized VCF output characters", output.length, LIMITS.retainedCharacters);
  checkVcfExtractorCancelled(context);
  context.reportProgress?.({ phase: "finished", progress: 1 });

  return makeToolResult({
    output,
    download: {
      filename: outputFormat === "report"
        ? "vcf-extractor.txt"
        : outputFormat === "xlsx"
          ? `vcf-${result.dataType ?? "data"}.xlsx`
        : isInteractiveViewerFormat(outputFormat)
          ? "vcf-variant-viewer.json"
          : `vcf-${result.dataType ?? "data"}.tsv`,
      mimeType: outputFormat === "report"
        ? "text/plain;charset=utf-8"
        : outputFormat === "xlsx"
          ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        : isInteractiveViewerFormat(outputFormat)
          ? "application/json;charset=utf-8"
          : "text/tab-separated-values;charset=utf-8"
    },
    warnings: result.warnings,
    notes,
    optionsUsedIsComplete: true,
    optionsUsed: {
      vcfSourceMode: sourceMode,
      source: useIndexedVcf ? "indexed VCF region" : scanFile ? "VCF scan file" : "pasted VCF text",
      ...(scanFile ? { vcfFilename: scanFile.name || "(unnamed file)" } : {}),
      ...(useIndexedVcf ? {
        indexedVcfFilename: options.indexedVcfFile.name,
        indexFilename: options.indexFile.name,
        reader: indexedEngineLabel || "none"
      } : {}),
      dataType: result.dataType,
      outputFormat,
      ...(isRegionDataType(result.dataType) || projectViewer ? {
        chromosome: indexedQuery?.chromosome ?? options.chromosome,
        regionStart: indexedQuery?.start1 ?? options.regionStart,
        regionEnd: indexedQuery?.end1 ?? options.regionEnd
      } : {}),
      ...(isRegionDataType(result.dataType) || projectViewer || ["variants", "split-info-variants"].includes(result.dataType)
        ? { maxVariants: options.maxVariants } : {}),
      ...(result.dataType === "genotypes" ? { sampleNames: String(options.sampleNames ?? "").trim() } : {}),
      ...(viewer ? {
        referenceGenomeMode: referenceMode,
        referenceSequencesUsed: keptReferenceRecords,
        ...(referenceMode !== "none" && options.referenceGenomeFastaFile?.name
          ? { referenceFilename: options.referenceGenomeFastaFile.name } : {}),
        ...(["indexed", "bgzf"].includes(referenceMode) && options.referenceGenomeFaiFile?.name
          ? { referenceIndexFilename: options.referenceGenomeFaiFile.name } : {}),
        ...(referenceMode === "bgzf" && options.referenceGenomeGziFile?.name
          ? { referenceGziFilename: options.referenceGenomeGziFile.name } : {})
      } : {})
    },
    recordsProcessed: isInteractiveViewerFormat(outputFormat)
      ? (viewer?.records ?? []).reduce((sum, record) => sum + (record.tracks?.[0]?.items?.length ?? 0), 0)
      : result.selectedRowCount,
    streams: {
      ...(wanted.has("report") ? { report: makeTextStream(result.report, "text/plain") } : {}),
      ...(wanted.has("table") ? { table: makeTableStream(columns, result.rows, "vcf-extractor") } : {}),
      ...(viewer ? { viewer: makeDnaViewerStream(viewer) } : {})
    },
    visual: isInteractiveViewerFormat(outputFormat) && viewer ? { viewer } : undefined
  });
}
