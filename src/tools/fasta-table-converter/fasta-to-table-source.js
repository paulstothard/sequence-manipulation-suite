import { isGzipTextFile, readTextFile } from "../../core/compressed-text-reader.js";
import { parseFaiIndex, resolveIndexedFastaRegionInput } from "../../core/indexed-genomics/indexed-fasta-reader.js";

export const FASTA_TABLE_SOURCE_LIMITS = Object.freeze({
  fileBytes: 25 * 1024 * 1024,
  decodedBytes: 64 * 1024 * 1024,
  indexBytes: 16 * 1024 * 1024,
  records: 10_000,
  sequenceCharacters: 50_000_000,
  titleCharacters: 10_000,
  totalTitleCharacters: 5_000_000,
  outputCharacters: 20_000_000
});

export function checkFastaTableCancelled(context = {}) {
  context.throwIfCancelled?.();
  if (context.signal?.aborted) throw new DOMException("FASTA table conversion cancelled.", "AbortError");
}

export function fastaTableSourceLimit(options, key) {
  const requested = options.fastaTableLimits?.[key];
  const fixed = FASTA_TABLE_SOURCE_LIMITS[key];
  return Number.isSafeInteger(requested) && requested > 0 ? Math.min(requested, fixed) : fixed;
}

function checkBytes(file, limit, label) {
  if (file?.size > limit) throw new Error(`${label} exceeds ${limit.toLocaleString("en-US")} bytes. Use a smaller file.`);
}

export function fastaToTableSourceMode(options = {}) {
  if (["loaded", "paste", "paste-upload"].includes(options.sourceMode)) return "loaded";
  if (["indexed", "bgzf"].includes(options.sourceMode)) return options.sourceMode;
  if (options.gziFile?.slice) return "bgzf";
  if (options.fastaFile?.slice || options.faiFile?.text) return "indexed";
  return "loaded";
}

async function readBgzfBlockSize(file, start) {
  const failure = () => new Error("Indexed compressed FASTA requires BGZF, not ordinary gzip. Use Paste/upload for ordinary gzip FASTA.");
  const header = new Uint8Array(await file.slice(start, start + 12).arrayBuffer());
  if (header.length !== 12 || header[0] !== 0x1f || header[1] !== 0x8b || header[2] !== 8 || !(header[3] & 4)) throw failure();
  const size = header[10] | header[11] << 8;
  const extra = new Uint8Array(await file.slice(start + 12, start + 12 + size).arrayBuffer());
  if (extra.length !== size) throw failure();
  for (let offset = 0; offset + 4 <= extra.length;) {
    const length = extra[offset + 2] | extra[offset + 3] << 8;
    const start = offset + 4;
    if (start + length > extra.length) throw failure();
    if (extra[offset] === 0x42 && extra[offset + 1] === 0x43 && length === 2) {
      const blockBytes = (extra[start] | extra[start + 1] << 8) + 1;
      if (blockBytes < 12 + extra.length + 8 || blockBytes > file.size - start) throw failure();
      return blockBytes;
    }
    offset = start + length;
  }
  throw failure();
}

async function verifyGzi(gziFile, sourceBytes) {
  const bytes = await gziFile.arrayBuffer();
  const invalid = () => new Error("GZI file has invalid block offsets. Choose the matching .gzi index.");
  if (bytes.byteLength < 8 || (bytes.byteLength - 8) % 16) throw invalid();
  const view = new DataView(bytes);
  if (view.getBigUint64(0, true) !== BigInt((bytes.byteLength - 8) / 16)) throw invalid();
  const entries = [];
  let lastCompressed = 0n;
  let lastDecoded = 0n;
  for (let offset = 8; offset < bytes.byteLength; offset += 16) {
    const compressed = view.getBigUint64(offset, true);
    const decoded = view.getBigUint64(offset + 8, true);
    if (compressed <= lastCompressed || compressed >= BigInt(sourceBytes) || decoded <= lastDecoded) throw invalid();
    lastCompressed = compressed;
    lastDecoded = decoded;
    entries.push({ compressed, decoded });
  }
  return entries;
}

async function readBgzfText(file, entries, maxDecodedBytes, context) {
  if (typeof DecompressionStream !== "function") throw new Error("BGZF decompression is not available in this browser.");
  const decoder = new TextDecoder();
  const parts = [];
  let decoded = 0;
  let index = 0;
  const mismatch = () => new Error("GZI offsets do not agree with the BGZF blocks. Choose the matching .gzi index.");
  // Browsers do not all decode concatenated gzip members in a single stream.
  // Read valid BGZF members separately but keep one UTF-8 decoder across them.
  for (let offset = 0; offset < file.size;) {
    checkFastaTableCancelled(context);
    const entry = entries[index];
    if (entry && entry.compressed <= BigInt(offset)) {
      if (entry.compressed !== BigInt(offset) || entry.decoded !== BigInt(decoded)) throw mismatch();
      index++;
    }
    const blockBytes = await readBgzfBlockSize(file, offset);
    const stream = file.slice(offset, offset + blockBytes).stream().pipeThrough(new DecompressionStream("gzip"));
    const reader = stream.getReader();
    let memberDecoded = 0;
    let done = false;
    try {
      while (true) {
        checkFastaTableCancelled(context);
        const next = await reader.read();
        checkFastaTableCancelled(context);
        if (next.done) { done = true; break; }
        memberDecoded += next.value.byteLength;
        decoded += next.value.byteLength;
        if (memberDecoded > 65_536) throw new Error("A BGZF block exceeds 65,536 decoded bytes.");
        if (decoded > maxDecodedBytes) throw new Error(`Decoded FASTA text exceeds ${maxDecodedBytes.toLocaleString("en-US")} bytes.`);
        parts.push(decoder.decode(next.value, { stream: true }));
      }
    } finally {
      if (!done) void reader.cancel().catch(() => {});
      reader.releaseLock();
    }
    offset += blockBytes;
    context.reportProgress?.({ phase: "reading-fasta-for-indexed-table", progress: 0.1 + 0.45 * offset / Math.max(1, file.size), decodedBytes: decoded });
    await context.yieldIfNeeded?.();
  }
  if (index !== entries.length) throw mismatch();
  parts.push(decoder.decode());
  return parts.join("");
}

function checkPastedBytes(text, maxBytes) {
  const encoder = new TextEncoder();
  let bytes = 0;
  for (let start = 0; start < text.length;) {
    let end = Math.min(start + 65536, text.length);
    const last = text.charCodeAt(end - 1), next = text.charCodeAt(end);
    if (last >= 0xd800 && last <= 0xdbff && next >= 0xdc00 && next <= 0xdfff) end++;
    bytes += encoder.encode(text.slice(start, end)).byteLength;
    if (bytes > maxBytes) throw new Error(`Decoded FASTA text exceeds ${maxBytes.toLocaleString("en-US")} bytes.`);
    start = end;
  }
}

async function matchesGzipMagic(file) {
  const bytes = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  return bytes[0] === 0x1f && bytes[1] === 0x8b;
}

export async function resolveFastaToTableSource(input, options, context) {
  const mode = fastaToTableSourceMode(options);
  const maxDecodedBytes = fastaTableSourceLimit(options, "decodedBytes");
  if (mode === "loaded") {
    const fastaFile = options.loadedFastaFile?.stream ? options.loadedFastaFile : null;
    if (!fastaFile) {
      const text = String(input ?? "");
      checkPastedBytes(text, maxDecodedBytes);
      return { input: text, mode, label: "pasted FASTA", warnings: [] };
    }
    checkBytes(fastaFile, fastaTableSourceLimit(options, "fileBytes"), "Uploaded FASTA source");
    const compressed = isGzipTextFile(fastaFile) || await matchesGzipMagic(fastaFile);
    const text = await readTextFile(fastaFile, { compressed, maxDecodedBytes, signal: context.signal,
      onProgress: detail => context.reportProgress?.({ ...detail, phase: "reading-uploaded-fasta", progress: 0.2 }) });
    checkFastaTableCancelled(context);
    return { input: text, mode, label: compressed ? "uploaded FASTA.GZ" : "uploaded FASTA", fastaFile, warnings: [] };
  }
  const indexLimit = fastaTableSourceLimit(options, "indexBytes");
  checkBytes(options.faiFile, indexLimit, "FAI index");
  checkBytes(options.fastaFile, fastaTableSourceLimit(options, "fileBytes"), "Indexed FASTA source");
  if (mode === "bgzf") {
    if (!options.gziFile?.slice) throw new Error("Choose the matching .gzi index for BGZF FASTA mode.");
    checkBytes(options.gziFile, indexLimit, "GZI index");
  } else if (isGzipTextFile(options.fastaFile) || /\.(?:bgz|bgzf)$/i.test(options.fastaFile?.name || "")) {
    throw new Error("Choose BGZF FASTA + FAI + GZI for an indexed compressed FASTA. Use Paste/upload for ordinary gzip FASTA.");
  }
  // Uploaded files form one source. Only an entirely inline bundle can use
  // inline FASTA and FAI, never as substitutes for missing uploaded mates.
  const activeFiles = options.fastaFile?.slice || options.faiFile?.text ||
    (mode === "bgzf" && options.gziFile?.slice);
  const { fastaFile, faiText, gziFile } = await resolveIndexedFastaRegionInput(activeFiles ? "" : input,
    mode === "indexed" ? { ...options, gziFile: undefined } : options);
  checkBytes(fastaFile, fastaTableSourceLimit(options, "fileBytes"), "Indexed FASTA source");
  if (new TextEncoder().encode(faiText).byteLength > indexLimit) throw new Error("FAI index exceeds the current byte limit.");
  const fai = parseFaiIndex(faiText);
  if (fai.warnings.length) throw new Error(fai.warnings.join(" "));
  const recordLimit = fastaTableSourceLimit(options, "records");
  if (fai.records.size > recordLimit) throw new Error(`FAI record count exceeds ${recordLimit.toLocaleString("en-US")} records.`);
  const gziEntries = mode === "bgzf" ? await verifyGzi(gziFile, fastaFile.size) : null;
  checkFastaTableCancelled(context);
  // Whole-file conversion needs original headers, which are absent from FAI.
  // Read the source itself, checking the supplied index against resulting rows.
  const text = gziEntries ? await readBgzfText(fastaFile, gziEntries, maxDecodedBytes, context) : await readTextFile(fastaFile, {
    compressed: false, maxDecodedBytes, signal: context.signal,
    onProgress: detail => context.reportProgress?.({ ...detail, phase: "reading-fasta-for-indexed-table", progress: 0.2 })
  });
  checkFastaTableCancelled(context);
  return { input: text, mode, label: mode === "bgzf" ? "BGZF FASTA bundle" : "indexed FASTA bundle", fastaFile, fai, warnings: [] };
}

export function checkFastaTableIndexRows(rows, fai) {
  if (!fai) return;
  // A standard FAI can omit empty headed records; the table preserves them.
  const rowsWithIndex = rows.filter(row => row.length || fai.records.has(row.id));
  if (rowsWithIndex.length !== fai.records.size) {
    throw new Error("FASTA and FAI have different record counts. Choose the matching index for this source.");
  }
  for (const [i, entry] of [...fai.records.values()].entries()) {
    if (rowsWithIndex[i].id !== entry.name || rowsWithIndex[i].length !== entry.length) {
      throw new Error(`FASTA and FAI disagree on name, order or length at indexed record ${i + 1}. Choose the matching index for this source.`);
    }
  }
}
