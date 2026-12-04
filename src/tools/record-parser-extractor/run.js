import { formatFastaRecord } from "../../core/fasta.js";
import { parseBiologicalRecordInput } from "../../core/biological-record-format-converter.js";
import {
  extractLocationSequence,
  flatfileFeatureColumns,
  flatfileRecordsToFeatureRows,
  flatfileRecordsToSequenceRecords
} from "../../core/flatfile-records.js";
import { renderSequenceMap } from "../../core/sequence-map-renderer.js";
import { renderTextAnnotationMapFromItems } from "../../core/text-annotation-map.js";
import { makeDnaViewerData, makeDnaViewerStream } from "../../core/dna-viewer-data.js";
import {
  makeGenomeFigureDataFromFlatfileRecords,
  makeGenomeFigureStream
} from "../../core/genome-figure-data.js";
import { makeProteinViewerData, makeProteinViewerStream } from "../../core/protein-viewer-data.js";
import {
  makeProteinSequenceFigureData,
  makeProteinSequenceFigureStream
} from "../../core/protein-sequence-figure-data.js";
import { exportDelimitedTable } from "../../core/table.js";
import { makeTableStream, makeTextStream, makeToolResult } from "../../core/workflow.js";
import { makeProteinArchiveFeatureRows, proteinArchiveFeatureColumns, proteinArchiveFeatureRowsToTsv } from "./protein-archive-table.js";
import {
  firstProteinArchiveLabel, makeProteinArchiveAppearance, proteinArchiveDistinctColorCount
} from "./protein-archive-appearance.js";
import { normalizeProteinArchiveOutput, planProteinArchiveOutputs, proteinArchiveOutputOption } from "./protein-archive-options.js";
import { inspectProteinArchiveSource } from "./protein-archive-framing.js";
import { inspectDnaArchiveSource } from "./dna-archive-framing.js";
import { dnaArchiveFeatureColumns, makeDnaArchiveFeatureRows } from "./dna-archive-table.js";
import { diagnoseDnaArchiveRecords } from "./dna-archive-validation.js";
import { normalizeDnaArchiveOptions } from "./dna-archive-options.js";
import { attachProteinArchiveProvenance, proteinArchiveViewerRecordId } from "./protein-archive-provenance.js";

const featureTsvColumns = flatfileFeatureColumns.map(({ id }) => ({ id, label: id }));

function checkCancellation(context) {
  context.signal?.throwIfAborted();
  context.throwIfCancelled?.();
}

function recordsToFasta(records, lineWidth = 60) {
  return records.map((record) => formatFastaRecord(record.title, record.sequence, lineWidth)).join("\n");
}

function parseFeatureFilter(value) {
  return new Set(
    String(value ?? "")
      .split(",")
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean)
  );
}

function parseFeatureCoordinate(value, label) {
  if (value == null || (typeof value === "string" && !value.trim())) return null;
  const text = typeof value === "string" ? value.trim() : String(value);
  const number = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text) ? Number(text) : NaN;
  if ((typeof value !== "number" && typeof value !== "string") || !Number.isSafeInteger(number) || number < 1) {
    throw new Error(`Feature range ${label} must be a positive whole number.`);
  }
  return number;
}

function checkFeatureRange(options) {
  const start = parseFeatureCoordinate(options.coordinateStart, "start");
  const end = parseFeatureCoordinate(options.coordinateEnd, "end");
  if (start !== null && end !== null && start > end) {
    throw new Error("Feature range start must not exceed feature range end.");
  }
  return { start, end };
}

function getQualifierValues(feature, name) {
  if (!name || name === "any") {
    return Object.values(feature.qualifiers ?? {}).flat();
  }
  return feature.qualifiers?.[name] ?? [];
}

function featureSearchText(feature) {
  return [
    feature.feature,
    feature.location,
    feature.gene,
    feature.locus_tag,
    feature.product,
    feature.protein_id,
    feature.qualifiers?.note,
    feature.qualifiers?.function,
    feature.qualifiers?.bound_moiety,
    ...Object.values(feature.qualifiers ?? {}).flat()
  ].flat().join(" ").toLowerCase();
}

function overlapsRange(feature, start, end) {
  if (start === null && end === null) {
    return true;
  }
  if (!feature.parsedLocation?.supported) {
    return false;
  }
  const queryStart = start ?? Number.NEGATIVE_INFINITY;
  const queryEnd = end ?? Number.POSITIVE_INFINITY;
  return feature.parsedLocation.ranges.some((range) =>
    Math.max(range.start, queryStart) <= Math.min(range.end, queryEnd)
  );
}

function featureMatchesFilters(feature, options, range) {
  const requested = parseFeatureFilter(options.featureFilter);
  if (requested.size > 0 && !requested.has(String(feature.feature ?? "").toLowerCase())) {
    return false;
  }
  const strand = options.strandFilter === "+" || options.strandFilter === "-" ? options.strandFilter : "all";
  if (strand !== "all" && feature.parsedLocation?.strand !== strand) {
    return false;
  }
  if (!overlapsRange(feature, range.start, range.end)) {
    return false;
  }
  const qualifierName = String(options.qualifierName ?? "").trim();
  const qualifierValue = String(options.qualifierValue ?? "").trim().toLowerCase();
  if (qualifierName && !getQualifierValues(feature, qualifierName).length) {
    return false;
  }
  if (qualifierValue) {
    const values = getQualifierValues(feature, qualifierName || "any")
      .map((value) => String(value).toLowerCase());
    if (!values.some((value) => value.includes(qualifierValue))) {
      return false;
    }
  }
  const text = String(options.featureText ?? "").trim().toLowerCase();
  if (text && !featureSearchText(feature).includes(text)) {
    return false;
  }
  return true;
}

function filterRecordFeatures(records, options, range) {
  return records.map((record) => ({
    ...record,
    features: record.features.filter((feature) => featureMatchesFilters(feature, options, range))
  }));
}

function makeReport(records, featureRows, allFeatureCount, wholeRecords, cdsRecords, proteinRecords, contextRecordCount = 0, recordClass = "all") {
  const formats = [...new Set(records.map((record) => record.format))].join(", ") || "none";
  if (recordClass === "protein") {
    return [
      "Annotated protein record extractor",
      `Protein records parsed: ${records.length}`,
      `Formats: ${formats}`,
      `Features parsed: ${allFeatureCount}`,
      `Features reported after filters: ${featureRows.length}`,
      `Protein sequences available: ${proteinRecords.length}`,
      `Protein records without sequence: ${records.length - proteinRecords.length}`,
      `Residues processed: ${proteinRecords.reduce((count, record) => count + record.sequence.length, 0)}`,
      ""
    ].join("\n");
  }
  const title = recordClass === "dna" ? "Annotated DNA record extractor" : "Record parser / extractor";
  return [
    title,
    `Records parsed: ${records.length}`,
    `Formats: ${formats}`,
    `Features parsed: ${allFeatureCount}`,
    `Features reported after filters: ${featureRows.length}`,
    `Whole DNA/RNA sequences: ${wholeRecords.length}`,
    `CDS DNA/RNA sequences: ${cdsRecords.length}`,
    `Protein sequences: ${proteinRecords.length}`,
    `Context sequences generated: ${contextRecordCount}`
  ].join("\n") + "\n";
}

function makeFeatureLabel(feature) {
  if (feature.gene) {
    return `${feature.feature} ${feature.gene}`;
  }
  if (feature.locus_tag) {
    return `${feature.feature} ${feature.locus_tag}`;
  }
  return feature.feature;
}

function shortQualifier(value, maxLength = 22) {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text.length > maxLength ? `${text.slice(0, maxLength - 1)}...` : text;
}

function informativeQualifier(value, maxLength = 22) {
  const stop = new Set(["DNA", "RNA", "protein", "putative", "hypothetical", "fragment", "partial"]);
  const words = String(value ?? "")
    .replace(/[;,]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean)
    .filter((word) => !stop.has(word));
  return shortQualifier(words.join(" ") || value, maxLength);
}

function getFeatureLabel(feature) {
  const identifier = feature.gene || feature.locus_tag;
  if (feature.product) {
    return identifier
      ? `${feature.feature} ${shortQualifier(identifier, 12)} ${informativeQualifier(feature.product, 22)}`
      : `${feature.feature} ${informativeQualifier(feature.product)}`;
  }
  if (feature.note) {
    return identifier
      ? `${feature.feature} ${shortQualifier(identifier, 12)} ${shortQualifier(feature.note, 22)}`
      : `${feature.feature} ${shortQualifier(feature.note)}`;
  }
  if (feature.bound_moiety) {
    return identifier
      ? `${feature.feature} ${shortQualifier(identifier, 12)} ${shortQualifier(feature.bound_moiety, 22)}`
      : `${feature.feature} ${shortQualifier(feature.bound_moiety)}`;
  }
  if (feature.gene) {
    return `${feature.feature} ${shortQualifier(feature.gene, 18)}`;
  }
  if (feature.locus_tag) {
    return `${feature.feature} ${shortQualifier(feature.locus_tag, 18)}`;
  }
  if (feature.parsedLocation?.start && feature.parsedLocation?.end) {
    return `${feature.feature} ${feature.parsedLocation.start}-${feature.parsedLocation.end}`;
  }
  return feature.feature;
}

function getFeatureClass(featureKey) {
  const key = String(featureKey ?? "").toLowerCase();
  if (key === "cds" || key === "mrna" || key === "exon") {
    return "coding";
  }
  if (key === "gene") {
    return "gene";
  }
  if (key === "source") {
    return "source";
  }
  if (key.includes("regulatory") || key.includes("promoter") || key.includes("terminator") || key === "misc_binding") {
    return "regulatory";
  }
  if (key.includes("repeat")) {
    return "repeat";
  }
  if (key === "variation" || key === "variant") {
    return "variant";
  }
  return "other";
}

function isSvgMapFormat(format) {
  return format === "linear-svg-map" || format === "circular-svg-map";
}

function isGenomeFigureFormat(format) {
  return format === "linear-genome-figure" || format === "circular-genome-figure";
}

function isProteinSequenceFigureFormat(format) {
  return format === "protein-sequence-figure";
}

function mapLayoutForFormat(format) {
  return format === "circular-svg-map" ? "circular" : "linear";
}

function genomeFigureLayoutForFormat(format) {
  return format === "linear-genome-figure" ? "linear" : "circular";
}

function proteinFeatureDisplay(feature) {
  const annotation = firstProteinArchiveLabel(feature);
  if (!annotation) return { label: getFeatureLabel(feature) };
  return {
    label: `${feature.feature} ${shortQualifier(annotation, 22)}`,
    inspectionLabel: shortQualifier(annotation, 90)
  };
}

function makeFeatureMapSvg(records, layout = "linear", proteinAppearance = null) {
  const nucleotideRecords = records.filter((record) => record.sequence && record.molecule !== "protein");
  const recordsToDraw = nucleotideRecords.length > 0 ? nucleotideRecords : records.filter((record) => record.sequence);
  return renderSequenceMap({
    title: proteinAppearance ? "Linear protein feature map" : layout === "circular" ? "Circular feature map" : "Linear feature map",
    layout,
    ...(proteinAppearance ? { styles: proteinAppearance.styles } : {}),
    records: recordsToDraw.map((record) => ({
      title: record.archiveDisplayTitle ?? record.accession,
      length: record.sequence.length,
      topology: layout === "circular" && record.molecule !== "protein" ? "circular" : "linear",
      molecule: record.molecule,
      features: record.features
        .filter((feature) => feature.parsedLocation.supported && feature.parsedLocation.start && feature.parsedLocation.end)
        .map((feature) => ({
          start: feature.parsedLocation.start,
          end: feature.parsedLocation.end,
          parts: feature.parsedLocation.ranges,
          strand: proteinAppearance ? "" : feature.parsedLocation.strand,
          className: proteinAppearance?.feature(feature).className ?? getFeatureClass(feature.feature),
          ...(proteinAppearance ? proteinFeatureDisplay(feature) : { label: getFeatureLabel(feature) }),
          type: feature.feature
        }))
    }))
  });
}

function featureParts(feature) {
  return (feature.parsedLocation?.ranges ?? []).map((range) => ({
    start: range.start,
    end: range.end,
    strand: range.strand
  }));
}

function featureJoinedStart(feature) {
  const parts = featureParts(feature);
  return parts.length > 0 ? parts[0].start : feature.parsedLocation.start;
}

function featureJoinedEnd(feature) {
  const parts = featureParts(feature);
  return parts.length > 0 ? parts[parts.length - 1].end : feature.parsedLocation.end;
}

function featureJoinedLength(feature) {
  const parts = featureParts(feature);
  if (parts.length === 0) {
    return feature.parsedLocation.end - feature.parsedLocation.start + 1;
  }
  return parts.reduce((sum, part) => sum + Math.max(0, part.end - part.start + 1), 0);
}

function makeFeatureViewer(records, options = {}, proteinAppearance = null) {
  const isProtein = options.recordClass === "protein";
  const viewerRecords = records.flatMap((record, index) => record.sequence ? [{
    id: isProtein ? proteinArchiveViewerRecordId(index) : record.archiveRecordId ?? record.accession,
    title: record.archiveDisplayTitle ?? record.accession,
    sequence: record.sequence,
    length: record.sequence.length,
    topology: isProtein ? "linear" : record.topology,
    alphabet: isProtein ? "protein" : "dna-rna",
    tracks: [
      {
        id: isProtein ? "protein-features" : "annotated-features",
        type: "features",
        label: isProtein ? "Protein features" : "Annotated features",
        items: record.features
          .filter((feature) => feature.parsedLocation.supported && feature.parsedLocation.start && feature.parsedLocation.end)
          .map((feature) => {
            const display = proteinAppearance ? proteinFeatureDisplay(feature) : { label: getFeatureLabel(feature) };
            return {
              start: featureJoinedStart(feature),
              end: featureJoinedEnd(feature),
              parts: featureParts(feature),
              label: display.label,
              name: display.inspectionLabel || feature.gene || feature.locus_tag || feature.product || feature.feature,
              type: feature.feature,
              ...(isProtein ? { sourceFeatureId: feature.id, qualifiers: feature.qualifiers ?? {} } : {}),
              ...(proteinAppearance ? {
                featureType: proteinAppearance.type(feature),
                color: proteinAppearance.feature(feature).color
              } : {}),
              strand: isProtein ? "" : feature.parsedLocation.strand,
              length: featureJoinedLength(feature),
              location: feature.location
            };
          })
      }
    ]
  }] : []);
  const viewerOptions = {
    title: isProtein ? "Annotated protein sequence viewer" : "Annotated DNA record viewer",
    layout: isProtein ? "linear" : options.outputFormat === "interactive-circular-viewer" ? "circular" : "linear",
    alphabet: isProtein ? "protein" : "dna-rna",
    geneticCode: options.geneticCode || "1"
  };
  return isProtein
    ? attachProteinArchiveProvenance(makeProteinViewerData(viewerRecords, viewerOptions), records, options.archiveWarnings, options.archiveSelection)
    : makeDnaViewerData(viewerRecords, viewerOptions);
}

function makeFeatureTextMap(records) {
  return records.map((record) =>
    renderTextAnnotationMapFromItems([
      {
        title: record.archiveDisplayTitle ?? record.accession,
        sequence: record.sequence,
        items: record.features
          .filter((feature) => feature.parsedLocation.supported && feature.parsedLocation.start && feature.parsedLocation.end)
          .map((feature) => ({
            start: featureJoinedStart(feature),
            end: featureJoinedEnd(feature),
            parts: featureParts(feature),
            strand: feature.parsedLocation.strand,
            label: makeFeatureLabel(feature)
          }))
      }
    ], {
      width: 60,
      alphabet: record.molecule === "protein" ? "protein" : "dna-rna",
      showSecondStrand: record.molecule !== "protein"
    })
  ).join("\n\n");
}

function makeGenomeFigureOutput(records, format, context = {}) {
  const archiveSources = new Map(records.filter(record => record.archiveRecordId).map(record => [record.archiveRecordId, record]));
  const figureRecords = records.map(record => record.archiveRecordId
    ? { ...record, accession: record.archiveRecordId }
    : record);
  const prepared = makeGenomeFigureDataFromFlatfileRecords(figureRecords, {
    layout: genomeFigureLayoutForFormat(format),
    labelDensity: "medium"
  }, context);
  for (const record of prepared.figure.records) {
    const source = archiveSources.get(record.id);
    if (source) {
      record.accession = source.accession;
      record.title = source.archiveDisplayTitle ?? source.title;
    }
  }
  const omitted = archiveSources.size - prepared.figure.records.length;
  if (archiveSources.size && omitted > 0) {
    prepared.warnings.push(`Genome Figure omitted ${omitted} ${omitted === 1 ? "record" : "records"} without drawable DNA/RNA sequence.`);
  }
  if (prepared.figure.records.length === 0) {
    return {
      ...prepared,
      output: ""
    };
  }
  return {
    ...prepared,
    output: [
      "Genome figure prepared",
      `Records: ${prepared.recordsProcessed}`,
      `Bases: ${prepared.basesProcessed}`,
      `Features available in table stream: ${prepared.rows.length}`,
      "Use the editable figure panel to adjust theme, plots, feature layout, labels, and export PNG/SVG."
    ].join("\n")
  };
}

function makeProteinSequenceFigureOutput(records) {
  const figure = makeProteinSequenceFigureData(records);
  return {
    figure,
    output: [
      "Protein sequence figure prepared",
      `Records: ${figure.records.length}`,
      `Residues: ${figure.records.reduce((sum, record) => sum + record.sequence.length, 0)}`,
      "Use the figure controls to change residue labels, coloring, palette, annotations, and the displayed protein, then export the current view as PNG or SVG."
    ].join("\n")
  };
}

function featureTitle(record, feature) {
  const label = [
    record.accession,
    feature.feature,
    feature.gene || feature.locus_tag || feature.protein_id || shortQualifier(feature.product, 30),
    feature.location
  ].filter(Boolean).join(" | ");
  return label.replace(/\s+/g, " ").trim();
}

function extractProteinFeatureSequence(record, feature) {
  if (!feature.parsedLocation?.ranges?.length) {
    return "";
  }
  return feature.parsedLocation.ranges
    .map((range) => record.sequence.slice(range.start - 1, range.end))
    .join("")
    .toUpperCase();
}

function makeSelectedFeatureRecords(records) {
  return records.flatMap((record) =>
    record.features
      .filter((feature) => feature.parsedLocation.supported && feature.parsedLocation.start && feature.parsedLocation.end)
      .map((feature) => ({
        title: featureTitle(record, feature),
        sequence: record.molecule === "protein"
          ? extractProteinFeatureSequence(record, feature)
          : extractLocationSequence(record.sequence, feature.parsedLocation),
        sourceTitle: record.accession,
        featureId: feature.id
      }))
      .filter((featureRecord) => featureRecord.sequence)
  );
}

function getContextPositions(record, feature, flank) {
  const length = record.sequence.length;
  const ranges = [...(feature.parsedLocation?.ranges ?? [])].sort((left, right) => left.start - right.start);
  if (length === 0 || ranges.length === 0) {
    return [];
  }
  const first = ranges[0];
  const last = ranges[ranges.length - 1];
  const touchesOrigin = record.topology === "circular" &&
    ranges.length > 1 &&
    first.start <= Math.max(1, flank + 1) &&
    last.end >= Math.max(1, length - flank);

  const positions = [];
  if (touchesOrigin) {
    const start = Math.max(1, last.start - flank);
    const end = Math.min(length, first.end + flank);
    for (let position = start; position <= length; position += 1) {
      positions.push(position);
    }
    for (let position = 1; position <= end; position += 1) {
      positions.push(position);
    }
    return positions;
  }

  const start = Math.max(1, Math.min(...ranges.map((range) => range.start)) - flank);
  const end = Math.min(length, Math.max(...ranges.map((range) => range.end)) + flank);
  for (let position = start; position <= end; position += 1) {
    positions.push(position);
  }
  return positions;
}

function positionIsInRanges(position, ranges) {
  return ranges.some((range) => position >= range.start && position <= range.end);
}

function makeUppercaseContextRecords(records, featureKey, flank) {
  return records.flatMap((record) => {
    if (!record.sequence || record.molecule === "protein") {
      return [];
    }
    return record.features
      .filter((feature) => feature.feature.toLowerCase() === featureKey && feature.parsedLocation.supported)
      .map((feature) => {
        const ranges = feature.parsedLocation.ranges;
        const positions = getContextPositions(record, feature, flank);
        const sequence = positions.map((position) => {
          const base = record.sequence[position - 1] ?? "";
          return positionIsInRanges(position, ranges) ? base.toUpperCase() : base.toLowerCase();
        }).join("");
        return {
          title: `${record.accession} | ${feature.feature} | ${feature.gene || feature.locus_tag || feature.protein_id || feature.location} | ${feature.location} | flank=${flank}`,
          sequence,
          sourceTitle: record.accession,
          featureId: feature.id
        };
      })
      .filter((contextRecord) => contextRecord.sequence);
  });
}

function addGuardrailWarnings(warnings, input, records, filteredRecords, format) {
  if (String(input ?? "").length > 1_000_000) {
    warnings.push("Large annotated-record input detected; parsing is worker-backed, but map and FASTA outputs may still be large.");
  }
  const featureCount = records.reduce((sum, record) => sum + record.features.length, 0);
  if (featureCount > 2000) {
    warnings.push(`Parsed ${featureCount} features; use filters before generating maps or feature-derived FASTA for dense records.`);
  }
  const filteredFeatureCount = filteredRecords.reduce((sum, record) => sum + record.features.length, 0);
  if ((isSvgMapFormat(format) || isGenomeFigureFormat(format) || isProteinSequenceFigureFormat(format) || format === "text-map") && filteredFeatureCount > 500) {
    warnings.push(`Selected map or figure contains ${filteredFeatureCount} features; dense labels may be abbreviated, so use feature filters when a clearer visual is needed.`);
  }
}

function makeDownload(format, text, recordClass = "all") {
  const stem = recordClass === "protein" ? "annotated-protein-record-extractor" : "annotated-dna-record-extractor";
  if (format === "report") {
    return {
      output: text,
      download: { filename: `${stem}.txt`, mimeType: "text/plain;charset=utf-8" }
    };
  }
  if (format.endsWith("fasta")) {
    return {
      output: text,
      download: { filename: `${stem}.${format}.fasta`, mimeType: "text/x-fasta;charset=utf-8" }
    };
  }
  if (format === "text-map") {
    return {
      output: text,
      download: { filename: `${stem}.text-map.txt`, mimeType: "text/plain;charset=utf-8" }
    };
  }
  if (isSvgMapFormat(format)) {
    return {
      output: text,
      download: { filename: `${stem}.feature-map.svg`, mimeType: "image/svg+xml;charset=utf-8" }
    };
  }
  if (isGenomeFigureFormat(format)) {
    return {
      output: text,
      download: { filename: `${stem}.genome-figure-report.txt`, mimeType: "text/plain;charset=utf-8" }
    };
  }
  if (isProteinSequenceFigureFormat(format)) {
    return {
      output: text,
      download: { filename: `${stem}.protein-sequence-figure-report.txt`, mimeType: "text/plain;charset=utf-8" }
    };
  }
  if (format === "interactive-viewer" || format === "interactive-circular-viewer") {
    return {
      output: text,
      download: { filename: `${stem}.viewer.json`, mimeType: "application/json;charset=utf-8" }
    };
  }
  return {
    output: text,
    download: { filename: `${stem}.features.tsv`, mimeType: "text/tab-separated-values;charset=utf-8" }
  };
}

function filterParsedRecordsByClass(records, recordClass) {
  if (recordClass === "protein") {
    return records.filter((record) => record.molecule === "protein");
  }
  if (recordClass === "dna") {
    return records.filter((record) => record.molecule !== "protein");
  }
  return records;
}

function classWarning(recordClass) {
  return recordClass === "protein"
    ? "No UniProt or GenPept protein flatfile records were found."
    : recordClass === "dna"
      ? "No GenBank/DDBJ, EMBL, GFF3+FASTA, GTF+FASTA, or BED+FASTA nucleotide records were found."
      : "No GenBank/DDBJ, EMBL, GFF3+FASTA, GTF+FASTA, BED+FASTA, or UniProt flatfile records were found.";
}

function normalizeFormat(options, recordClass) {
  if (recordClass === "protein") return normalizeProteinArchiveOutput(options.outputFormat);
  const requestedFormat = options.outputFormat === "svg-map" ? "linear-svg-map" : options.outputFormat;
  const dnaFormats = new Set([
    "features-tsv",
    "whole-fasta",
    "cds-fasta",
    "protein-fasta",
    "selected-feature-fasta",
    "cds-uppercase-fasta",
    "gene-uppercase-fasta",
    "linear-svg-map",
    "circular-svg-map",
    "linear-genome-figure",
    "circular-genome-figure",
    "text-map",
    "interactive-viewer",
    "interactive-circular-viewer",
    "report"
  ]);
  const allowed = recordClass === "dna"
    ? dnaFormats : new Set([...dnaFormats, ...proteinArchiveOutputOption.choices.map(({ value }) => value)]);
  return allowed.has(requestedFormat) ? requestedFormat : "features-tsv";
}

const DNA_FLATFILE_FORMATS = {
  genbank: { label: "GenBank/DDBJ", detected: new Set(["GenBank/DDBJ", "GenBank"]) },
  ddbj: { label: "GenBank/DDBJ", detected: new Set(["GenBank/DDBJ", "GenBank"]) },
  embl: { label: "EMBL", detected: new Set(["EMBL"]) }
};

function checkDnaFlatfileFormat(parsed, options, recordClass) {
  if (recordClass !== "dna" || parsed.sourceFormat === "workflow records") return;
  const selected = Object.hasOwn(DNA_FLATFILE_FORMATS, options.inputFormat) && DNA_FLATFILE_FORMATS[options.inputFormat];
  if (!selected) return;
  if (!parsed.records.length) {
    throw new Error(`No ${selected.label} flatfile records were found. Check the input or choose Auto detect.`);
  }
  const mismatches = [...new Set(parsed.records.map(record => record.format))]
    .filter(format => !selected.detected.has(format));
  if (mismatches.length) {
    throw new Error(`Selected input format expects ${selected.label} flatfile records, but found ${mismatches.join(", ")}. Choose the matching format or Auto detect.`);
  }
}

function runAnnotatedRecordExtractor(input, options = {}, context = {}, recordClass = "all") {
  context.reportProgress?.({ phase: "parsing-input", progress: 0.05 });
  checkCancellation(context);
  if (recordClass === "dna") options = normalizeDnaArchiveOptions(options);
  const range = checkFeatureRange(options);
  const dnaSourceWarnings = recordClass === "dna" ? inspectDnaArchiveSource(input) : [];
  const proteinSource = recordClass === "protein" ? inspectProteinArchiveSource(input) : null;
  const parsed = parseBiologicalRecordInput(input, recordClass === "protein" ? {} : options);
  checkDnaFlatfileFormat(parsed, options, recordClass);
  const recordsForClass = filterParsedRecordsByClass(recordClass === "dna"
    ? parsed.records.map((record, index) => ({ ...record, sourceRecordNumber: index + 1, archiveRecordId: `dna-archive-record-${index + 1}` }))
    : parsed.records, recordClass);
  context.reportProgress?.({ phase: "building-records", progress: 0.25 });
  checkCancellation(context);
  const warnings = [...parsed.warnings, ...dnaSourceWarnings, ...(proteinSource?.warnings ?? [])];
  if (recordClass === "dna") {
    warnings.push(...diagnoseDnaArchiveRecords(input, parsed, recordsForClass));
    const counts = new Map();
    for (const record of recordsForClass) counts.set(record.accession, (counts.get(record.accession) ?? 0) + 1);
    const duplicates = [...counts].filter(([, count]) => count > 1);
    if (duplicates.length) {
      warnings.push(`Duplicate archive identifiers in ${duplicates.reduce((sum, [, count]) => sum + count, 0)} records. Records remain separate in source order; use the Source record column to distinguish them. Whole FASTA retains the original identifiers.`);
      for (const record of recordsForClass) {
        if (counts.get(record.accession) > 1) record.archiveDisplayTitle = `${record.accession} (record ${record.sourceRecordNumber})`;
      }
    }
  }
  if (proteinSource?.uniProtHeaderCount) {
    const parsedUniProtRecords = recordsForClass.filter(record => record.format === "UniProt");
    const unrecognizedRecords = proteinSource.uniProtHeaderCount - parsedUniProtRecords.length;
    if (unrecognizedRecords > 0) {
      warnings.push(`Could not interpret ${unrecognizedRecords} of ${proteinSource.uniProtHeaderCount} records with UniProt protein headers. The affected records are absent from the result; check the source format.`);
    }
    const parsedUniProtFeatureCount = parsedUniProtRecords.reduce((total, record) => total + record.features.length, 0);
    const unread = proteinSource.uniProtFeatureLines - parsedUniProtFeatureCount;
    if (unread > 0) {
      const scope = unrecognizedRecords > 0 ? " across the source archive (including skipped records)" : "";
      warnings.push(`Could not interpret ${unread} of ${proteinSource.uniProtFeatureLines} UniProt feature rows${scope}. The affected annotations are absent from the result; check their locations in the source record.`);
    }
  }
  if (recordsForClass.length === 0) {
    return makeToolResult({
      output: "",
      ...(recordClass === "protein" ? { processedUnitLabel: "residue" } : {}),
      warnings: warnings.length > 0 ? [...warnings, classWarning(recordClass)] : [classWarning(recordClass)],
      recordsProcessed: 0
    });
  }

  const normalizedOptions = recordClass === "protein" ? { ...options, recordClass, strandFilter: "all" } : { ...options, recordClass };
  const format = normalizeFormat(options, recordClass);
  const neededFormats = new Set([format]);
  if (recordClass === "dna") {
    const streamFormats = {
      primary: format, warnings: format, table: "features-tsv", featuresTsv: "features-tsv", report: "report",
      wholeSequenceRecords: "whole-fasta", wholeFasta: "whole-fasta", cdsSequenceRecords: "cds-fasta", cdsFasta: "cds-fasta",
      proteinRecords: "protein-fasta", proteinFasta: "protein-fasta", selectedFeatureFasta: "selected-feature-fasta",
      cdsContextFasta: "cds-uppercase-fasta", geneContextFasta: "gene-uppercase-fasta", textMap: "text-map",
      overview: isSvgMapFormat(format) ? format : "linear-svg-map",
      viewer: format === "interactive-circular-viewer" ? format : "interactive-viewer",
      figure: isGenomeFigureFormat(format) ? format : "linear-genome-figure"
    };
    const requested = options.requestedOutputStreams ?? [];
    if (!Array.isArray(requested) || requested.some(id => !Object.hasOwn(streamFormats, id))) {
      throw new Error("Invalid requested DNA archive output streams.");
    }
    for (const id of requested) neededFormats.add(streamFormats[id]);
  } else if (recordClass === "protein") {
    for (const requestedFormat of planProteinArchiveOutputs(format, options.requestedOutputStreams)) neededFormats.add(requestedFormat);
  }
  const needs = id => neededFormats.has(id);
  const svgFormat = [...neededFormats].find(isSvgMapFormat);
  const figureFormat = [...neededFormats].find(isGenomeFigureFormat);
  const viewerFormat = [...neededFormats].find(id => id === "interactive-viewer" || id === "interactive-circular-viewer");
  const skippedRecordsNotRecognizedAsProtein = recordClass === "protein" ? parsed.records.length - recordsForClass.length : 0;
  if (skippedRecordsNotRecognizedAsProtein > 0) {
    warnings.push(`Skipped ${skippedRecordsNotRecognizedAsProtein} ${skippedRecordsNotRecognizedAsProtein === 1 ? "record" : "records"} not recognized as protein archives.`);
  }
  const proteinOptionsUsed = recordClass === "protein" ? {
    outputFormat: format,
    inputFormat: "auto",
    detectedProteinFormats: [...new Set(recordsForClass.map((record) => record.format))].join(", "),
    skippedRecordsNotRecognizedAsProtein,
    featureFilter: [...parseFeatureFilter(options.featureFilter)].join(", "),
    qualifierName: String(options.qualifierName ?? "").trim(),
    qualifierValue: String(options.qualifierValue ?? "").trim().toLowerCase(),
    featureText: String(options.featureText ?? "").trim().toLowerCase()
  } : null;
  const filteredRecords = filterRecordFeatures(recordsForClass, normalizedOptions, range);
  addGuardrailWarnings(warnings, input, recordsForClass, filteredRecords, format);
  const allFeatureCount = recordsForClass.reduce((sum, record) => sum + record.features.length, 0);
  const featureTableColumns = recordClass === "protein" ? proteinArchiveFeatureColumns : recordClass === "dna" ? dnaArchiveFeatureColumns : flatfileFeatureColumns;
  const featureRows = recordClass === "protein"
    ? makeProteinArchiveFeatureRows(filteredRecords)
    : recordClass === "dna" ? makeDnaArchiveFeatureRows(filteredRecords) : flatfileRecordsToFeatureRows(filteredRecords);
  checkCancellation(context);
  const wholeRecords = recordClass === "protein" ? [] : flatfileRecordsToSequenceRecords(recordsForClass, "whole");
  checkCancellation(context);
  const cdsRecords = recordClass === "protein" ? [] : flatfileRecordsToSequenceRecords(recordsForClass, "cds-nucleotide");
  checkCancellation(context);
  const proteinRecords = flatfileRecordsToSequenceRecords(recordsForClass, "protein");
  checkCancellation(context);
  const selectedFeatureRecords = needs("selected-feature-fasta") ? makeSelectedFeatureRecords(filteredRecords) : [];
  checkCancellation(context);
  const flankLength = Math.max(0, Math.min(5000, Number.parseInt(options.contextFlankLength, 10) || 0));
  const cdsContextRecords = needs("cds-uppercase-fasta") ? makeUppercaseContextRecords(filteredRecords, "cds", flankLength) : [];
  checkCancellation(context);
  const geneContextRecords = needs("gene-uppercase-fasta") ? makeUppercaseContextRecords(filteredRecords, "gene", flankLength) : [];
  if (format === "selected-feature-fasta" && selectedFeatureRecords.length === 0) {
    warnings.push("No features had supported coordinates and sequence available for FASTA export.");
  }
  if (format === "cds-uppercase-fasta" && cdsContextRecords.length === 0) {
    warnings.push("No selected CDS features had supported nucleotide coordinates for CDS-as-uppercase output.");
  }
  if (format === "gene-uppercase-fasta" && geneContextRecords.length === 0) {
    warnings.push("No selected gene features had supported nucleotide coordinates for gene-as-uppercase output.");
  }
  context.reportProgress?.({ phase: "building-output", progress: 0.55 });
  checkCancellation(context);
  const lineWidth = Number.parseInt(options.lineWidth, 10) || 60;
  const featuresTsv = recordClass === "protein"
    ? proteinArchiveFeatureRowsToTsv(featureRows)
    : exportDelimitedTable(recordClass === "dna" ? featureTableColumns.map(({ id }) => ({ id, label: id })) : featureTsvColumns, featureRows, "\t");
  const wholeFasta = recordsToFasta(wholeRecords, lineWidth);
  const cdsFasta = recordsToFasta(cdsRecords, lineWidth);
  const proteinFasta = recordsToFasta(proteinRecords, lineWidth);
  const selectedFeatureFasta = recordsToFasta(selectedFeatureRecords, lineWidth);
  const cdsContextFasta = recordsToFasta(cdsContextRecords, lineWidth);
  const geneContextFasta = recordsToFasta(geneContextRecords, lineWidth);
  const contextRecordCount = cdsContextRecords.length + geneContextRecords.length;
  const report = makeReport(recordsForClass, featureRows, allFeatureCount, wholeRecords, cdsRecords, proteinRecords, contextRecordCount, recordClass);
  context.reportProgress?.({ phase: "rendering-selected-output", progress: 0.75 });
  checkCancellation(context);
  const textMap = needs("text-map") ? makeFeatureTextMap(filteredRecords) : "";
  checkCancellation(context);
  const proteinAppearance = recordClass === "protein" && (svgFormat || viewerFormat)
    ? makeProteinArchiveAppearance(recordsForClass) : null;
  if (proteinAppearance?.distinctTypes > proteinArchiveDistinctColorCount) {
    warnings.push(`This archive contains more than ${proteinArchiveDistinctColorCount} drawable annotation types. Types beyond the categorical palette share a neutral color; use the legend names to identify them.`);
  }
  const svgMap = svgFormat ? makeFeatureMapSvg(filteredRecords, mapLayoutForFormat(svgFormat), proteinAppearance) : "";
  checkCancellation(context);
  const archiveSelection = proteinOptionsUsed ? {
    featureFilter: proteinOptionsUsed.featureFilter,
    qualifierName: proteinOptionsUsed.qualifierName,
    qualifierValue: proteinOptionsUsed.qualifierValue,
    featureText: proteinOptionsUsed.featureText,
    rangeStart: range.start,
    rangeEnd: range.end
  } : null;
  const viewer = viewerFormat
    ? makeFeatureViewer(filteredRecords, { ...normalizedOptions, outputFormat: viewerFormat, ...(recordClass === "protein" ? { archiveWarnings: warnings, archiveSelection } : {}) }, proteinAppearance)
    : null;
  checkCancellation(context);
  const genomeFigure = figureFormat ? makeGenomeFigureOutput(filteredRecords, figureFormat, context) : null;
  if (genomeFigure) {
    warnings.push(...genomeFigure.warnings);
    if (genomeFigure.figure.records.length === 0) {
      warnings.push("No DNA sequence records were available for Genome Figure output.");
    }
  }
  const proteinFigure = needs("protein-sequence-figure")
    ? makeProteinSequenceFigureOutput(filteredRecords)
    : null;
  if (proteinFigure && proteinFigure.figure.records.length === 0) {
    warnings.push("No protein sequence records were available for Protein sequence figure output.");
  }
  checkCancellation(context);
  const selectedText = format === "whole-fasta"
    ? wholeFasta
    : format === "cds-fasta"
      ? cdsFasta
    : format === "protein-fasta"
      ? proteinFasta
    : format === "selected-feature-fasta"
      ? selectedFeatureFasta
    : format === "cds-uppercase-fasta"
      ? cdsContextFasta
    : format === "gene-uppercase-fasta"
      ? geneContextFasta
      : format === "text-map"
        ? textMap
      : isGenomeFigureFormat(format)
        ? genomeFigure.output
      : isProteinSequenceFigureFormat(format)
        ? proteinFigure.output
      : isSvgMapFormat(format)
        ? svgMap
      : format === "interactive-viewer" || format === "interactive-circular-viewer"
        ? JSON.stringify(viewer, null, 2)
        : format === "report"
          ? report
          : featuresTsv;
  const selected = makeDownload(format, selectedText, recordClass);
  context.reportProgress?.({ phase: "finalizing", progress: 0.92 });
  checkCancellation(context);

  return makeToolResult({
    output: selected.output,
    sequenceSearch: format === "text-map"
      ? {
          format: "labelled-blocks",
          alphabet: recordClass === "protein" ? "protein" : recordClass === "dna" ? "dna-rna" : "sequence"
        }
      : ["whole-fasta", "cds-fasta", "selected-feature-fasta", "cds-uppercase-fasta", "gene-uppercase-fasta"].includes(format)
        ? { format: "fasta", alphabet: recordClass === "protein" ? "protein" : "dna-rna" }
        : format === "protein-fasta"
          ? { format: "fasta", alphabet: "protein" }
          : undefined,
    download: selected.download,
    warnings,
    recordsProcessed: recordsForClass.length,
    basesProcessed: recordsForClass.reduce((sum, record) => sum + record.sequence.length, 0),
    ...(recordClass === "dna" ? {
      optionsUsedIsComplete: true,
      optionsUsed: {
        inputFormat: options.inputFormat,
        detectedFormats: [...new Set(recordsForClass.map(record => record.format))].join(", "),
        outputFormat: format,
        featureFilter: options.featureFilter,
        strandFilter: options.strandFilter,
        coordinateStart: range.start ?? "",
        coordinateEnd: range.end ?? "",
        qualifierName: options.qualifierName,
        qualifierValue: options.qualifierValue,
        featureText: options.featureText,
        ...([...neededFormats].some(output => output.endsWith("fasta")) ? { lineWidth } : {}),
        ...(needs("cds-uppercase-fasta") || needs("gene-uppercase-fasta") ? { contextFlankLength: flankLength } : {})
      },
      notes: ["Feature ranges select overlapping annotations using 1-based inclusive coordinates. Whole FASTA preserves all parsed nucleotide records in source order with their original identifiers and normalized letter case and line wrapping."]
    } : {}),
    ...(recordClass === "protein" ? {
      processedUnitLabel: "residue",
      optionsUsed: proteinOptionsUsed
    } : {}),
    streams: {
      ...(needs("report") ? { report: makeTextStream(report, "text/plain") } : {}),
      ...(needs("text-map") ? {
        textMap: makeTextStream(textMap, "text/plain", {
          format: "labelled-blocks",
          alphabet: recordClass === "protein" ? "protein" : recordClass === "dna" ? "dna-rna" : "sequence"
        })
      } : {}),
      ...(Boolean(svgFormat) ? { overview: makeTextStream(svgMap, "image/svg+xml") } : {}),
      ...(viewer ? { viewer: recordClass === "protein" ? makeProteinViewerStream(viewer) : makeDnaViewerStream(viewer) } : {}),
      ...(genomeFigure ? { figure: makeGenomeFigureStream(genomeFigure.figure) } : {}),
      ...(proteinFigure ? { proteinFigure: makeProteinSequenceFigureStream(proteinFigure.figure) } : {}),
      ...(needs("features-tsv") ? { featuresTsv: makeTextStream(featuresTsv, "text/tab-separated-values") } : {}),
      table: makeTableStream(featureTableColumns, featureRows, "flatfile-features"),
      ...(recordClass !== "protein" ? { wholeSequenceRecords: {
        kind: "sequence-records",
        alphabet: "dna-rna",
        schema: "flatfile-whole-sequences",
        records: wholeRecords
      } } : {}),
      ...(recordClass !== "protein" ? { cdsSequenceRecords: {
        kind: "sequence-records",
        alphabet: "dna-rna",
        schema: "flatfile-cds-sequences",
        records: cdsRecords
      } } : {}),
      proteinRecords: {
        kind: "sequence-records",
        alphabet: "protein",
        schema: "flatfile-protein-sequences",
        records: proteinRecords
      },
      ...(needs("whole-fasta") ? { wholeFasta: makeTextStream(wholeFasta, "text/x-fasta") } : {}),
      ...(needs("cds-fasta") ? { cdsFasta: makeTextStream(cdsFasta, "text/x-fasta") } : {}),
      ...(needs("protein-fasta") ? { proteinFasta: makeTextStream(proteinFasta, "text/x-fasta") } : {}),
      ...(needs("selected-feature-fasta") ? {
        selectedFeatureFasta: makeTextStream(
          selectedFeatureFasta,
          "text/x-fasta",
          recordClass === "protein" ? { format: "fasta", alphabet: "protein" } : null
        )
      } : {}),
      ...(needs("cds-uppercase-fasta") ? { cdsContextFasta: makeTextStream(cdsContextFasta, "text/x-fasta") } : {}),
      ...(needs("gene-uppercase-fasta") ? { geneContextFasta: makeTextStream(geneContextFasta, "text/x-fasta") } : {})
    },
    visual: isSvgMapFormat(format)
      ? { svg: svgMap }
      : viewerFormat === format && viewer
        ? { viewer }
      : figureFormat === format && genomeFigure
        ? { figure: genomeFigure.figure }
      : isProteinSequenceFigureFormat(format) && proteinFigure
        ? { proteinFigure: proteinFigure.figure }
        : undefined
  });
}

export function runRecordParserExtractor(input, options = {}, context = {}) {
  return runAnnotatedRecordExtractor(input, options, context, "all");
}

export function runAnnotatedDnaRecordExtractor(input, options = {}, context = {}) {
  return runAnnotatedRecordExtractor(input, options, context, "dna");
}

export function runAnnotatedProteinRecordExtractor(input, options = {}, context = {}) {
  return runAnnotatedRecordExtractor(input, options, context, "protein");
}

export async function runRecordParserExtractorWorker(input, options = {}, context = {}) {
  checkCancellation(context);
  await context.yieldIfNeeded?.();
  checkCancellation(context);
  const result = runRecordParserExtractor(input, options, context);
  await context.yieldIfNeeded?.();
  checkCancellation(context);
  context.reportProgress?.({ phase: "finished", progress: 1 });
  return result;
}

export async function runAnnotatedDnaRecordExtractorWorker(input, options = {}, context = {}) {
  checkCancellation(context);
  await context.yieldIfNeeded?.();
  checkCancellation(context);
  const result = runAnnotatedDnaRecordExtractor(input, options, context);
  await context.yieldIfNeeded?.();
  checkCancellation(context);
  context.reportProgress?.({ phase: "finished", progress: 1 });
  return result;
}

export async function runAnnotatedProteinRecordExtractorWorker(input, options = {}, context = {}) {
  checkCancellation(context);
  await context.yieldIfNeeded?.();
  checkCancellation(context);
  const result = runAnnotatedProteinRecordExtractor(input, options, context);
  await context.yieldIfNeeded?.();
  checkCancellation(context);
  context.reportProgress?.({ phase: "finished", progress: 1 });
  return result;
}
