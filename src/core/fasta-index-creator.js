export const fastaFaiIndexColumns = [
  { id: "record", label: "Record", type: "number" },
  { id: "name", label: "FASTA ID", type: "string" },
  { id: "length", label: "Length", type: "number" },
  { id: "offset", label: "Byte offset", type: "number" },
  { id: "line_bases", label: "Bases per line", type: "number" },
  { id: "line_width", label: "Bytes per line", type: "number" },
  { id: "title", label: "Full title", type: "string" }
];

export const FASTA_INDEX_HARD_LIMITS = Object.freeze({
  maxInputBytes: 64 * 1024 * 1024,
  maxRecords: 100_000
});

const WARNING_DETAILS_LIMIT = 25;

function* linesWithEndings(text) {
  const pattern = /([^\r\n]*)(\r\n|\n|\r|$)/g;
  for (let match; (match = pattern.exec(text)) !== null;) {
    const [, content, eol] = match;
    if (!content && !eol) return;
    yield { content, eol, end: pattern.lastIndex };
  }
}

export function fastaIndexByteLength(text) {
  // Avoid allocating an encoded copy just to count UTF-8 bytes.
  if (!/[^\x00-\x7f]/.test(text)) return text.length;
  let bytes = 0;
  for (const character of text) {
    const code = character.codePointAt(0);
    bytes += code <= 0x7f ? 1 : code <= 0x7ff ? 2 : code <= 0xffff ? 3 : 4;
  }
  return bytes;
}

export function checkFastaIndexCancellation(context) {
  context.throwIfCancelled?.();
  if (context.signal?.aborted) {
    throw new DOMException("FASTA indexing was cancelled.", "AbortError");
  }
}

export function checkFastaIndexHardByteLimit(bytes) {
  if (bytes > FASTA_INDEX_HARD_LIMITS.maxInputBytes) {
    throw new Error(`Input exceeds the fixed FASTA index creator limit of ${FASTA_INDEX_HARD_LIMITS.maxInputBytes} bytes (64 MiB).`);
  }
}

export function hasCompressedFastaIndexFilename(filename) {
  return /\.(gz|gzip|bgz|bgzf)$/i.test(String(filename ?? ""));
}

export const FASTA_INDEX_UNCOMPRESSED_ERROR =
  "This tool creates .fai indexes for uncompressed FASTA. Decompress ordinary .gz files first; BGZF FASTA also needs a .gzi sidecar.";

function makeLineEndingSummary(counts) {
  if (!counts.size) return "none at end of file";
  return [...counts.entries()].map(([label, count]) => `${label} (${count})`).join(", ");
}

function recordName(title) {
  return title.split(/\s+/)[0] ?? "";
}

function describeDuplicateNames(names) {
  const visible = names.slice(0, WARNING_DETAILS_LIMIT).join(", ");
  return names.length > WARNING_DETAILS_LIMIT
    ? `${visible}, and ${names.length - WARNING_DETAILS_LIMIT} more` : visible;
}

function rowFromRecord(record) {
  return {
    record: record.record,
    name: record.name,
    length: record.length,
    offset: record.offset,
    line_bases: record.firstLine.bases,
    line_width: record.firstLine.width,
    title: record.title
  };
}

export function makeFaiIndexText(rows) {
  return rows
    .map((row) => [
      row.name,
      row.length,
      row.offset,
      row.line_bases,
      row.line_width
    ].join("\t"))
    .join("\n") + (rows.length > 0 ? "\n" : "");
}

export function makeFastaIndexReport(result) {
  const duplicateText = result.duplicateNames.length > 0
    ? describeDuplicateNames(result.duplicateNames)
    : "none";
  return [
    "FASTA index creator",
    "",
    "Output: .fai index for uncompressed FASTA.",
    `Records indexed: ${result.rows.length}`,
    `Records omitted: ${result.recordCount - result.rows.length}`,
    `Total sequence characters: ${result.totalBases}`,
    `Input bytes: ${result.inputBytes}`,
    `Line endings: ${result.lineEndings}`,
    `Duplicate FASTA IDs: ${duplicateText}`,
    "",
    "Index policy:",
    "- Byte offsets are zero-based. Bases per line excludes the line ending; bytes per line includes it.",
    "- Keep the .fai with the exact FASTA used to create it. Sequence regions use separate sequence coordinates.",
    "- Ordinary .fa.gz files are not random-access indexed FASTA. Decompress them first, or use a BGZF-specific workflow that also creates a .gzi sidecar."
  ].join("\n") + "\n";
}

export async function buildFastaFaiIndex(input, options = {}, context = {}) {
  const text = String(input ?? "");
  checkFastaIndexCancellation(context);
  checkFastaIndexHardByteLimit(fastaIndexByteLength(text));
  if (!text.trim()) throw new Error("FASTA input is required to create an index.");
  if (hasCompressedFastaIndexFilename(options.inputFilename)) {
    throw new Error(FASTA_INDEX_UNCOMPRESSED_ERROR);
  }

  const rows = [];
  const warnings = [];
  const seenNames = new Set();
  const duplicateNames = new Set();
  const endingCounts = new Map();
  let extraWarnings = 0;
  let current = null;
  let byteOffset = 0;
  let totalBases = 0;
  let recordCount = 0;
  let lineNumber = 0;

  function addWarning(message) {
    if (warnings.length < WARNING_DETAILS_LIMIT) warnings.push(message);
    else extraWarnings += 1;
  }

  function finishRecord() {
    if (!current) return;
    if (!current.name) {
      addWarning(`Record ${current.record} has no FASTA ID and was omitted from the FAI index.`);
    } else if (!current.firstLine) {
      addWarning(`Record ${current.record} (${current.name}) has no sequence and was omitted from the FAI index.`);
    } else {
      if (current.lastLine.bases > current.firstLine.bases) {
        throw new Error(
          `Record ${current.record} (${current.name}) has a final sequence line longer than the first sequence line. Rewrap the FASTA before creating an index.`
        );
      }
      if (seenNames.has(current.name)) {
        duplicateNames.add(current.name);
      } else {
        seenNames.add(current.name);
        rows.push(rowFromRecord(current));
        totalBases += current.length;
      }
    }
    current = null;
  }

  for (const { content: rawContent, eol, end } of linesWithEndings(text)) {
    lineNumber += 1;
    checkFastaIndexCancellation(context);
    if (lineNumber % 1000 === 0) {
      context.reportProgress?.({ phase: "indexing-fasta", progress: end / text.length * 0.7 });
      await context.yieldIfNeeded?.();
      checkFastaIndexCancellation(context);
    }
    if (eol) {
      const label = eol === "\r\n" ? "CRLF" : eol === "\r" ? "CR" : "LF";
      endingCounts.set(label, (endingCounts.get(label) ?? 0) + 1);
    }

    const contentBytes = fastaIndexByteLength(rawContent);
    const lineBytes = contentBytes + eol.length;
    // A UTF-8 BOM is not part of the header, but its three bytes still precede
    // the first record in the file and must count toward every offset.
    const content = lineNumber === 1 ? rawContent.replace(/^\uFEFF/, "") : rawContent;

    if (content.startsWith(">")) {
      finishRecord();
      recordCount += 1;
      if (recordCount > FASTA_INDEX_HARD_LIMITS.maxRecords) {
        throw new Error(`Input exceeds the fixed FASTA index creator limit of ${FASTA_INDEX_HARD_LIMITS.maxRecords} records.`);
      }
      const title = content.slice(1).trim();
      current = {
        record: recordCount,
        title,
        name: recordName(title),
        length: 0,
        offset: null,
        firstLine: null,
        lastLine: null
      };
    } else if (!current) {
      if (content.trim()) addWarning(`Ignored non-FASTA text before the first header at input line ${lineNumber}.`);
    } else if (!content) {
      if (current.firstLine) {
        throw new Error(`Record ${current.record} (${current.name}) contains a blank sequence line at input line ${lineNumber}; blank lines break FASTA random-access indexing.`);
      }
    } else {
      if (contentBytes !== content.length) {
        throw new Error(`Record ${current.record} (${current.name}) contains a non-ASCII character in a sequence line at input line ${lineNumber}.`);
      }
      if (/\s/.test(content)) {
        throw new Error(`Record ${current.record} (${current.name}) contains whitespace in a sequence line at input line ${lineNumber}; remove spaces before creating an index.`);
      }

      const line = { lineNumber, bases: content.length, width: lineBytes };
      if (!current.firstLine) {
        current.firstLine = line;
        current.offset = byteOffset;
      } else if (current.lastLine.bases !== current.firstLine.bases || current.lastLine.width !== current.firstLine.width) {
        throw new Error(
          `Record ${current.record} (${current.name}) has inconsistent sequence line length before the final line at input line ${current.lastLine.lineNumber}. Rewrap the FASTA before creating an index.`
        );
      }
      current.lastLine = line;
      current.length += line.bases;
    }
    byteOffset += lineBytes;
  }

  checkFastaIndexCancellation(context);
  finishRecord();
  if (!rows.length) throw new Error("No FASTA records with both an ID and sequence were found.");
  if (extraWarnings) warnings.push(`${extraWarnings} additional input warning(s) omitted from this list.`);
  const duplicateList = [...duplicateNames];
  if (duplicateList.length) {
    warnings.push(`Duplicate FASTA IDs in the first title word: ${describeDuplicateNames(duplicateList)}. Indexed the first nonempty record for each ID; omitted later records with the same ID.`);
  }
  return {
    rows,
    recordCount,
    warnings,
    duplicateNames: duplicateList,
    totalBases,
    inputCharacters: text.length,
    inputBytes: byteOffset,
    lineEndings: makeLineEndingSummary(endingCounts),
    get faiText() { return makeFaiIndexText(rows); }
  };
}
