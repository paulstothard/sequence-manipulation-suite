import { splitPairedAnnotationAndFasta } from "./paired-annotation-input.js";
import { parseGff3Attributes, encodeGff3Seqid } from "./gff3-fields.js";
import { parseUnsignedIntegerToken } from "./integer-token.js";
import { createBioWasmCli, requireBioWasmRuntime } from "./biowasm-runner.js";
import { parseSequenceInput } from "./fasta.js";
import { exportDelimitedTable } from "./table.js";
import { effectiveToolLimit } from "./tool-limit-policy.js";

export const GFFREAD_VERSION = "0.12.7";

export const gffGtfFeatureColumns = [
  { id: "record", label: "Record", type: "string" },
  { id: "feature", label: "Feature", type: "string" },
  { id: "start", label: "Start", type: "number" },
  { id: "end", label: "End", type: "number" },
  { id: "strand", label: "Strand", type: "string" },
  { id: "phase", label: "Phase", type: "string" },
  { id: "id", label: "ID", type: "string" },
  { id: "parent", label: "Parent", type: "string" },
  { id: "gene_id", label: "Gene ID", type: "string" },
  { id: "transcript_id", label: "Transcript ID", type: "string" },
  { id: "name", label: "Name", type: "string" },
  { id: "length", label: "Length", type: "number" },
  { id: "source", label: "Source", type: "string" }
];

const OUTPUT_FORMATS = new Set([
  "feature-table",
  "transcript-fasta",
  "cds-fasta",
  "protein-fasta",
  "gff3",
  "report"
]);
const INPUT_FORMATS = new Set(["auto", "gff3", "gtf"]);
let gffreadCliPromise = null;
let gffreadRunCounter = 0;

function outputFormatLabel(value) {
  if (value === "transcript-fasta") return "Transcript FASTA";
  if (value === "cds-fasta") return "CDS DNA/RNA FASTA";
  if (value === "protein-fasta") return "Protein FASTA";
  if (value === "gff3") return "Normalized GFF3";
  if (value === "report") return "Summary report";
  return "Feature table";
}

function parseInteger(value, fallback, min, max) {
  if (value === Infinity) return Infinity;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export function normalizeGffGtfFeatureExtractorOptions(options = {}) {
  const inputFormat = INPUT_FORMATS.has(String(options.inputFormat ?? "auto"))
    ? String(options.inputFormat ?? "auto")
    : "auto";
  const outputFormat = OUTPUT_FORMATS.has(String(options.outputFormat ?? "feature-table"))
    ? String(options.outputFormat ?? "feature-table")
    : "feature-table";
  return {
    inputFormat,
    outputFormat,
    featureTypes: String(options.featureTypes ?? "").trim(),
    maxFeatures: effectiveToolLimit(options, "maxFeatures", parseInteger(options.maxFeatures, 50000, 1, 1000000)),
    maxOutputRecords: effectiveToolLimit(options, "maxOutputRecords", parseInteger(options.maxOutputRecords, 5000, 1, 1000000)),
    maxInputBases: effectiveToolLimit(options, "maxInputBases", parseInteger(options.maxInputBases, 20000000, 1000, 2000000000))
  };
}

function checkCancelled(context, counter = 0, interval = 1024) {
  if (counter % interval === 0) {
    context?.throwIfCancelled?.();
  }
}

export function splitGffGtfInput(input) {
  const parts = splitPairedAnnotationAndFasta(input);
  return { annotationText: parts.annotationPart.trim(), fastaText: parts.fastaPart.trim(), hasMarker: parts.hasMarker };
}

function normalizeRecordId(title) {
  return String(title ?? "").trim().split(/\s+/u)[0] || "sequence";
}

function detectAnnotationFormat(annotationText, requested = "auto") {
  if (requested !== "auto") return requested;
  for (const line of String(annotationText ?? "").split(/\r\n?|\n/u)) {
    if (/^##gff-version\s+3\b/u.test(line)) return "gff3";
    if (!line.trim() || line.startsWith("#")) continue;
    const attributes = line.split("\t")[8]?.trim() ?? "";
    if (/^[^\s;=]+\s*=/u.test(attributes)) return "gff3";
    if (/^[A-Za-z_][\w.-]*\s+[^\s=]/u.test(attributes)) return "gtf";
  }
  return "gff3";
}

function parseGtfAttributes(value, entries) {
  const source = value.trim();
  const attributes = Object.create(null);
  if (!source || source === ".") return attributes;
  const pattern = /([A-Za-z_][\w.-]*)\s+(?:"((?:[^"\\]|\\.)*)"|([^;\s"]+))\s*(?:;\s*|$)/uy;
  while (pattern.lastIndex < source.length) {
    const offset = pattern.lastIndex;
    const match = pattern.exec(source);
    if (!match) throw new Error(`invalid GTF attribute near column ${offset + 1}`);
    const decoded = match[2]?.replace(/\\(["\\])/gu, "$1") ?? match[3];
    entries.push([match[1], decoded]);
    attributes[match[1]] = decoded;
  }
  return attributes;
}

function parentList(attributes, format, type) {
  if (format === "gtf") {
    if (type.toLowerCase() === "gene") return [];
    const parent = /^(?:transcript|mRNA)$/iu.test(type) ? attributes.gene_id : attributes.transcript_id;
    return parent ? [parent] : [];
  }
  if (Array.isArray(attributes.Parent)) return attributes.Parent.filter(Boolean);
  return String(attributes.Parent ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function featureId(attributes, format, seqid, type, index) {
  if (format === "gtf") {
    if (type.toLowerCase() === "gene" && attributes.gene_id) return attributes.gene_id;
    if (/^(?:transcript|mRNA)$/iu.test(type) && attributes.transcript_id) return attributes.transcript_id;
    return attributes.exon_id || attributes.ID || `${seqid}:${type}:${index + 1}`;
  }
  return attributes.ID || attributes.Name || `${seqid}:${type}:${index + 1}`;
}

function featureNameFromAttributes(attributes, fallback = "") {
  return attributes.Name ||
    attributes.gene_name ||
    attributes.gene ||
    attributes.product ||
    attributes.locus_tag ||
    attributes.transcript_id ||
    attributes.gene_id ||
    fallback;
}

export function parseGffGtfAnnotation(annotationText, rawOptions = {}, context = {}) {
  const options = normalizeGffGtfFeatureExtractorOptions(rawOptions);
  annotationText = splitPairedAnnotationAndFasta(annotationText).annotationPart;
  const format = detectAnnotationFormat(annotationText, options.inputFormat);
  const warnings = [];
  const features = [];
  const typeFilter = featureTypeFilter(options.featureTypes);

  let lineNumber = 0;
  for (const line of String(annotationText ?? "").replace(/\r\n?/g, "\n").split("\n")) {
    lineNumber += 1;
    if (!line.trim() || line.startsWith("#")) continue;
    checkCancelled(context, lineNumber, 512);
    if (features.length >= options.maxFeatures) {
      warnings.push(`Only the first ${options.maxFeatures.toLocaleString()} annotation feature(s) were parsed.`);
      break;
    }
    const fields = line.split("\t");
    if (fields.length !== 9) {
      warnings.push(`Line ${lineNumber} was skipped because GFF/GTF requires exactly 9 tab-separated fields.`);
      continue;
    }
    const [rawSeqid, source, type, rawStart, rawEnd, score, strand, phase, rawAttributes] = fields;
    if (typeFilter.size && !typeFilter.has(type.toLowerCase())) {
      continue;
    }
    const start = parseUnsignedIntegerToken(rawStart);
    const end = parseUnsignedIntegerToken(rawEnd);
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end < start) {
      warnings.push(`Line ${lineNumber} was skipped because coordinates are not valid 1-based inclusive values.`);
      continue;
    }
    let seqid, attributes;
    const gtfEntries = [];
    try {
      seqid = format === "gff3" ? decodeURIComponent(rawSeqid) : rawSeqid;
      attributes = format === "gtf" ? parseGtfAttributes(rawAttributes, gtfEntries) : parseGff3Attributes(rawAttributes, { parentLists: true });
    } catch (error) {
      warnings.push(`Line ${lineNumber} was skipped because its ${format.toUpperCase()} ID or attributes are invalid: ${error.message}`);
      continue;
    }
    const parents = parentList(attributes, format, type);
    const id = featureId(attributes, format, seqid, type, features.length);
    const name = featureNameFromAttributes(attributes, id);
    features.push({
      seqid,
      source,
      type,
      start,
      end,
      score,
      strand: strand === "+" || strand === "-" ? strand : ".",
      phase,
      attributes,
      rawAttributes,
      rawStrand: strand,
      gtfEntries,
      id,
      parents,
      name,
      lineNumber
    });
  }

  return { format, features, warnings };
}

function featureTypeFilter(featureTypes) {
  return new Set(
    String(featureTypes ?? "")
      .split(",")
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean)
  );
}

function filterFeaturesByType(features, featureTypes) {
  const typeFilter = featureTypeFilter(featureTypes);
  if (typeFilter.size === 0) return features;
  return features.filter((feature) => typeFilter.has(String(feature.type ?? "").toLowerCase()));
}

function makeFeatureRows(features) {
  return features.map((feature) => ({
    record: feature.seqid,
    feature: feature.type,
    start: feature.start,
    end: feature.end,
    strand: feature.strand,
    phase: feature.phase,
    id: feature.id,
    parent: feature.parents.join(","),
    gene_id: feature.attributes.gene_id || feature.attributes.gene || "",
    transcript_id: feature.attributes.transcript_id || (["mRNA", "transcript"].includes(feature.type) ? feature.id : ""),
    name: feature.name,
    length: feature.end - feature.start + 1,
    source: feature.source
  }));
}

function encodeGff3Value(value) {
  return encodeURIComponent(String(value ?? "")).replaceAll("%20", " ");
}

function normalizeAnnotationRows(features, format, nativeGff3, filtered) {
  const rows = ["##gff-version 3"];
  const genes = new Set(features.filter(f => f.type.toLowerCase() === "gene").map(f => f.attributes.gene_id));
  const transcriptIds = new Set(features.filter(f => /^(?:mRNA|transcript)$/iu.test(f.type)).map(f => f.attributes.transcript_id));
  if (format === "gtf" && !filtered) {
    // Some GTF files contain only child rows. Keep gffread's inferred transcript
    // so their Parent references resolve in the unfiltered GFF3 download.
    for (const line of nativeGff3.split("\n")) {
      const fields = line.split("\t");
      if (fields.length !== 9 || !/^(?:mRNA|transcript)$/iu.test(fields[2])) continue;
      const id = parseGff3Attributes(fields[8]).ID;
      if (id && !transcriptIds.has(id)) {
        rows.push(line);
        transcriptIds.add(id);
      }
    }
  }
  for (const feature of features) {
    let attributes = feature.rawAttributes;
    if (format === "gtf") {
      const {gene_id, transcript_id} = feature.attributes;
      const type = feature.type.toLowerCase();
      const isTranscript = type === "transcript" || type === "mrna";
      const fields = new Map();
      for (const [key, value] of feature.gtfEntries) {
        if (!fields.has(key)) fields.set(key, []);
        fields.get(key).push(value);
      }
      if (type === "gene" && gene_id) fields.set("ID", [gene_id]);
      if (isTranscript && transcript_id) fields.set("ID", [transcript_id]);
      if (isTranscript && gene_id && genes.has(gene_id)) fields.set("Parent", [gene_id]);
      if (!isTranscript && type !== "gene" && transcript_id && (filtered || transcriptIds.has(transcript_id))) {
        fields.set("Parent", [transcript_id]);
      }
      attributes = Array.from(fields, ([key, values]) => key + "=" + values.map(encodeGff3Value).join(",")).join(";") || ".";
    }
    rows.push([encodeGff3Seqid(feature.seqid), feature.source, feature.type, feature.start,
      feature.end, feature.score, feature.rawStrand, feature.phase, attributes].join("\t"));
  }
  return rows.join("\n");
}

function groupTranscriptParts(features) {
  const transcripts = new Map();
  const ensure = (id, seed = {}) => {
    if (!id) return null;
    if (!transcripts.has(id)) {
      transcripts.set(id, {
        id,
        seqid: seed.seqid || "",
        strand: seed.strand || ".",
        name: seed.name || id,
        gene_id: seed.attributes?.gene_id || seed.parents?.[0] || "",
        transcript_id: seed.attributes?.transcript_id || id,
        exons: [],
        cds: [],
        transcriptFeature: null
      });
    }
    const transcript = transcripts.get(id);
    if (seed.seqid && !transcript.seqid) transcript.seqid = seed.seqid;
    if (seed.strand && seed.strand !== ".") transcript.strand = seed.strand;
    if (seed.name && transcript.name === id) transcript.name = seed.name;
    if (seed.attributes?.gene_id && !transcript.gene_id) transcript.gene_id = seed.attributes.gene_id;
    if (seed.attributes?.transcript_id && !transcript.transcript_id) transcript.transcript_id = seed.attributes.transcript_id;
    return transcript;
  };

  for (const feature of features) {
    const type = feature.type.toLowerCase();
    if (["mrna", "transcript"].includes(type)) {
      const transcript = ensure(feature.id, feature);
      transcript.transcriptFeature = feature;
      continue;
    }
    if (type === "exon" || type === "cds") {
      const parentIds = feature.parents.length > 0
        ? feature.parents
        : [feature.attributes.transcript_id || feature.id];
      for (const parentId of parentIds) {
        const transcript = ensure(parentId, feature);
        transcript[type === "exon" ? "exons" : "cds"].push(feature);
      }
    }
  }

  for (const transcript of transcripts.values()) {
    if (transcript.exons.length === 0 && transcript.transcriptFeature) {
      transcript.exons.push(transcript.transcriptFeature);
    }
  }

  return [...transcripts.values()].filter((transcript) => transcript.exons.length > 0 || transcript.cds.length > 0);
}

async function getGffreadCli() {
  if (!gffreadCliPromise) {
    gffreadCliPromise = createBioWasmCli({
      tool: "gffread",
      program: "gffread",
      version: GFFREAD_VERSION,
      assetPath: "../vendor/biowasm/gffread/0.12.7"
    });
  }
  return gffreadCliPromise;
}

function nextGffreadRunId() {
  gffreadRunCounter += 1;
  return `sms3_gffread_${Date.now()}_${gffreadRunCounter}`;
}

function collectGffreadWarnings(stderr) {
  return String(stderr ?? "")
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter(Boolean)
    .filter((line) => !/^FASTA index file .+\.fai created\.$/iu.test(line))
    .map((line) => `gffread reported: ${line}`);
}

async function runGffread(annotationText, fastaText, format, options, context = {}) {
  requireBioWasmRuntime("GFF/GTF Feature Extractor");
  const cli = await getGffreadCli();
  const runId = nextGffreadRunId();
  const extension = format === "gtf" ? "gtf" : "gff3";
  const annotationName = `${runId}_annotation.${extension}`;
  const fastaName = `${runId}_genome.fa`;
  const transcriptPath = `/shared/data/${runId}_transcripts.fa`;
  const cdsPath = `/shared/data/${runId}_cds.fa`;
  const proteinPath = `/shared/data/${runId}_proteins.fa`;
  const gff3Path = `/shared/data/${runId}_normalized.gff3`;

  context.reportProgress?.({ phase: "mounting-annotation-and-fasta", progress: 0.1 });
  const [annotationPath, fastaPath] = await cli.mount([
    { name: annotationName, data: new Blob([annotationText], { type: "text/plain" }) },
    { name: fastaName, data: new Blob([fastaText], { type: "text/plain" }) }
  ]);
  context.throwIfCancelled?.();

  const args = [
    annotationPath,
    "-g", fastaPath,
    "-w", transcriptPath,
    "-x", cdsPath,
    "-y", proteinPath,
    "-o", gff3Path
  ];
  const command = `gffread ${args.map((arg) => arg.startsWith("/shared/") ? arg.replace(/^\/shared\/data\//u, "") : arg).join(" ")}`;
  context.reportProgress?.({ phase: "running-gffread", progress: 0.52 });
  const result = await cli.exec("gffread", args);
  context.throwIfCancelled?.();
  const stderr = String(result?.stderr ?? "").trim();
  if ((result?.code && result.code !== 0) || /^Error:/im.test(stderr)) {
    throw new Error(stderr || `gffread exited with code ${result.code}.`);
  }

  context.reportProgress?.({ phase: "reading-gffread-output", progress: 0.82 });
  const [transcriptFasta, cdsFasta, proteinFasta, gff3] = await Promise.all([
    cli.cat(transcriptPath).catch(() => ""),
    cli.cat(cdsPath).catch(() => ""),
    cli.cat(proteinPath).catch(() => ""),
    cli.cat(gff3Path).catch(() => "")
  ]);

  return {
    engine: "gffread",
    engineLabel: `gffread ${GFFREAD_VERSION}`,
    command,
    transcriptFasta: String(transcriptFasta ?? "").trim(),
    cdsFasta: String(cdsFasta ?? "").trim(),
    proteinFasta: String(proteinFasta ?? "").trim(),
    gff3: String(gff3 ?? "").trim(),
    warnings: collectGffreadWarnings(stderr)
  };
}

export function enforceGffOutputRecordLimit(outputs, maxOutputRecords) {
  for (const [label, text] of [
    ["Transcript FASTA", outputs.transcriptFasta],
    ["CDS FASTA", outputs.cdsFasta],
    ["Protein FASTA", outputs.proteinFasta]
  ]) {
    const count = parseSequenceInput(text, "sequence").length;
    if (count > maxOutputRecords) {
      throw new Error(`${label} contains ${count.toLocaleString()} records, exceeding the ${maxOutputRecords.toLocaleString()} output-record limit.`);
    }
  }
}

function makeReport({
  format,
  parsedFeatureCount,
  featureRows,
  transcripts,
  fastaRecords,
  engineLabel,
  command,
  outputFormat,
  options
}) {
  const typeCounts = featureRows.reduce((counts, row) => {
    counts[row.feature] = (counts[row.feature] ?? 0) + 1;
    return counts;
  }, {});
  const topTypes = Object.entries(typeCounts)
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
    .slice(0, 8)
    .map(([type, count]) => `${type}: ${count.toLocaleString()}`)
    .join("; ") || "none";

  return [
    "GFF/GTF feature extractor report",
    "",
    `Input format: ${format.toUpperCase()}`,
    `Engine: ${engineLabel}`,
    command ? `Command: ${command}` : "",
    `FASTA records: ${fastaRecords.length.toLocaleString()}`,
    `Features parsed: ${parsedFeatureCount.toLocaleString()}`,
    `Feature table rows: ${featureRows.length.toLocaleString()}`,
    `Transcript groups: ${transcripts.length.toLocaleString()}`,
    `Output format: ${outputFormatLabel(outputFormat)}`,
    `Feature types: ${topTypes}`,
    "",
    "Settings",
    `Feature type filter: ${options.featureTypes || "none"}`,
    `Maximum parsed features: ${options.maxFeatures.toLocaleString()}`,
    `Maximum output records: ${options.maxOutputRecords.toLocaleString()}`,
    "",
    "Method",
    `Browser runs use the bundled local gffread ${GFFREAD_VERSION} runtime for transcript, CDS and protein extraction. Normalized GFF3 includes accepted annotation rows and inferred GTF transcripts.`,
    "Citation: Pertea G and Pertea M. GFF utilities: GffRead and GffCompare. F1000Research 2020;9:304."
  ].filter((line) => line !== "").join("\n");
}

export async function extractGffGtfFeatures(input, rawOptions = {}, context = {}) {
  const options = normalizeGffGtfFeatureExtractorOptions(rawOptions);
  const warnings = [];
  const { annotationText, fastaText } = splitGffGtfInput(input);
  if (!annotationText) {
    throw new Error("GFF/GTF Feature Extractor requires GFF3 or GTF annotation rows.");
  }
  if (!fastaText) {
    throw new Error("GFF/GTF Feature Extractor requires matching FASTA sequence records after the ##FASTA separator or in the matching FASTA input box.");
  }
  if (annotationText.length + fastaText.length > options.maxInputBases) {
    throw new Error(`Input is larger than the current ${options.maxInputBases.toLocaleString()} character limit for this tool.`);
  }

  context.reportProgress?.({ phase: "parsing-annotation", progress: 0.05 });
  const parsed = parseGffGtfAnnotation(annotationText, { ...options, featureTypes: "" }, context);
  warnings.push(...parsed.warnings);
  const tableFeatures = filterFeaturesByType(parsed.features, options.featureTypes);
  const featureRows = makeFeatureRows(tableFeatures);
  const fastaRecords = parseSequenceInput(fastaText, "sequence").map((record) => ({
    ...record,
    id: normalizeRecordId(record.title),
    sequence: String(record.sequence ?? "").toUpperCase()
  }));
  if (fastaRecords.length === 0) {
    throw new Error("No matching FASTA sequence records were found.");
  }
  const transcripts = groupTranscriptParts(parsed.features);
  // gffread matches literal seqids; it does not decode GFF3 percent escapes.
  // Use canonical escaped IDs in both backend inputs, leaving user records and
  // all bases/coordinates untouched. Stage only rows accepted by our parser so
  // a warned/skipped malformed row cannot reappear in the extraction output.
  const annotationLines = annotationText.replace(/\r\n?/g, "\n").split("\n");
  const backendAnnotation = parsed.features.map(feature => {
    const fields = annotationLines[feature.lineNumber - 1].split("\t");
    fields[0] = parsed.format === "gff3" ? encodeGff3Seqid(feature.seqid) : feature.seqid;
    return fields.join("\t");
  }).join("\n");
  const backendFasta = parsed.format === "gff3"
    ? fastaText.replace(/^(>[ \t]*)(\S+)/gm, (_, prefix, id) => prefix + encodeGff3Seqid(id))
    : fastaText;
  const biowasm = await runGffread(backendAnnotation, backendFasta, parsed.format, options, context);
  enforceGffOutputRecordLimit(biowasm, options.maxOutputRecords);
  const engine = biowasm.engine;
  const engineLabel = biowasm.engineLabel;
  const command = biowasm.command;
  const transcriptFasta = biowasm.transcriptFasta;
  const cdsFasta = biowasm.cdsFasta;
  const proteinFasta = biowasm.proteinFasta;
  const gff3 = normalizeAnnotationRows(tableFeatures, parsed.format, biowasm.gff3, Boolean(options.featureTypes));
  warnings.push(...biowasm.warnings);

  const report = makeReport({
    format: parsed.format,
    parsedFeatureCount: parsed.features.length,
    featureRows,
    transcripts,
    fastaRecords,
    engineLabel,
    command,
    outputFormat: options.outputFormat,
    options
  });

  return {
    options,
    format: parsed.format,
    engine,
    engineLabel,
    command,
    features: parsed.features,
    featureRows,
    transcripts,
    fastaRecords,
    transcriptFasta,
    cdsFasta,
    proteinFasta,
    gff3,
    report,
    warnings,
    recordsProcessed: featureRows.length,
    basesProcessed: fastaRecords.reduce((sum, record) => sum + record.sequence.length, 0)
  };
}

export function makeGffGtfFeatureTable(rows) {
  return exportDelimitedTable(gffGtfFeatureColumns, rows);
}
